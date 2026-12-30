import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { extrairZip, lerZip } from './zipMini.js';

// Monta um .zip mínimo (deflate ou guardado) para testar sem arquivo externo.
function montarZip(arquivos) {
  const locais = [];
  const centrais = [];
  let pos = 0;
  for (const { nome, dados, guardar } of arquivos) {
    const nomeB = Buffer.from(nome);
    const comp = guardar ? dados : deflateRawSync(dados);
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0);
    loc.writeUInt16LE(guardar ? 0 : 8, 8);
    loc.writeUInt32LE(comp.length, 18);
    loc.writeUInt32LE(dados.length, 22);
    loc.writeUInt16LE(nomeB.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(guardar ? 0 : 8, 10);
    cen.writeUInt32LE(comp.length, 20);
    cen.writeUInt32LE(dados.length, 24);
    cen.writeUInt16LE(nomeB.length, 28);
    cen.writeUInt32LE(pos, 42);
    locais.push(loc, nomeB, comp);
    centrais.push(cen, nomeB);
    pos += 30 + nomeB.length + comp.length;
  }
  const dir = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(dir.length, 12);
  fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...locais, dir, fim]);
}

describe('zipMini (abrir o modelo de reconhecimento)', () => {
  const grande = Buffer.from('fonema '.repeat(5000));
  it('lê arquivos com deflate e guardados', () => {
    const zip = montarZip([
      { nome: 'modelo/am/final.mdl', dados: grande },
      { nome: 'modelo/conf/model.conf', dados: Buffer.from('--x=1'), guardar: true }
    ]);
    const itens = lerZip(zip);
    expect(itens.map(i => i.nome)).toEqual(['modelo/am/final.mdl', 'modelo/conf/model.conf']);
    expect(Buffer.compare(itens[0].dados, grande)).toBe(0);
    expect(itens[1].dados.toString()).toBe('--x=1');
  });

  it('extrai tirando a 1ª pasta', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zip-'));
    const arq = path.join(dir, 'm.zip');
    await writeFile(arq, montarZip([{ nome: 'vosk-model-small-pt-0.3/am/final.mdl', dados: grande }]));
    expect(await extrairZip(arq, path.join(dir, 'out'), { tirarPrefixo: true })).toBe(1);
    expect(Buffer.compare(await readFile(path.join(dir, 'out', 'am', 'final.mdl')), grande)).toBe(0);
    await rm(dir, { recursive: true, force: true });
  });

  it('recusa zip que tenta sair da pasta (../)', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zip-'));
    const arq = path.join(dir, 'm.zip');
    await writeFile(arq, montarZip([{ nome: '../../fora.txt', dados: Buffer.from('x') }]));
    await expect(extrairZip(arq, path.join(dir, 'out'))).rejects.toThrow(/inseguro/);
    await rm(dir, { recursive: true, force: true });
  });

  it('recusa arquivo que não é zip', () => {
    expect(() => lerZip(Buffer.from('não sou um zip, sou texto qualquer'))).toThrow(/zip inválido/);
  });
});
