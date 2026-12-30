import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODELO, aparar, baixar, estilo, tokens, wav } from './vozPacote.js';

const DADOS = Buffer.from(Array.from({ length: 200000 }, (_, i) => (i * 31) % 251));
const SHA = createHash('sha256').update(DADOS).digest('hex');
const item = url => ({ arquivo: 'm.onnx', bytes: DADOS.length, sha256: SHA, urls: [url] });

let server;
let base;
let modo = 'ok';
let pedidos = [];
const abertas = [];
beforeAll(async () => {
  server = http.createServer((req, res) => {
    pedidos.push(req.headers.range || '');
    if (modo === 'fora') {
      res.writeHead(503);
      return res.end();
    }
    const corpo = modo === 'corrompido' ? Buffer.from(DADOS).fill(7, 0, 10) : DADOS;
    const m = /bytes=(\d+)-/.exec(req.headers.range || '');
    if (m && modo !== 'semRange') {
      const ini = Number(m[1]);
      res.writeHead(206, { 'Content-Length': corpo.length - ini });
      return res.end(corpo.subarray(ini));
    }
    // "corta": manda só metade e derruba a conexão (download interrompido).
    if (modo === 'corta') {
      res.writeHead(200, { 'Content-Length': corpo.length });
      res.write(corpo.subarray(0, 80000));
      modo = 'ok';
      return setTimeout(() => res.destroy(), 20);
    }
    // "mudo": manda um pedaço e fica com a conexão aberta sem mandar mais nada (o caso do GitHub).
    if (modo === 'mudo') {
      res.writeHead(200, { 'Content-Length': corpo.length });
      res.write(corpo.subarray(0, 80000));
      modo = 'ok';
      abertas.push(res);
      return undefined;
    }
    res.writeHead(200, { 'Content-Length': corpo.length });
    res.end(corpo);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/m.onnx`;
});
afterAll(() => {
  abertas.forEach(r => r.destroy());
  return new Promise(r => server.close(r));
});

async function pasta() {
  return mkdtemp(path.join(os.tmpdir(), 'voz-'));
}
const opts = { pausaMs: 5 };

describe('pacote da voz: download', () => {
  it('baixa, confere o SHA-256 e renomeia', async () => {
    const dir = await pasta();
    modo = 'ok';
    const prog = [];
    await baixar(item(base), path.join(dir, 'm.onnx'), { ...opts, onProgress: f => prog.push(f) });
    expect(Buffer.compare(await readFile(path.join(dir, 'm.onnx')), DADOS)).toBe(0);
    expect(prog.at(-1)).toBe(DADOS.length);
    await rm(dir, { recursive: true, force: true });
  });

  it('download interrompido: continua de onde parou (Range)', async () => {
    const dir = await pasta();
    modo = 'corta';
    pedidos = [];
    await baixar(item(base), path.join(dir, 'm.onnx'), opts);
    expect(Buffer.compare(await readFile(path.join(dir, 'm.onnx')), DADOS)).toBe(0);
    expect(pedidos.some(r => /^bytes=\d+-$/.test(r) && r !== 'bytes=0-')).toBe(true);
    await rm(dir, { recursive: true, force: true });
  });

  it('servidor que ignora o Range: recomeça do zero e fica certo', async () => {
    const dir = await pasta();
    await writeFile(path.join(dir, 'm.onnx.part'), DADOS.subarray(0, 5000));
    modo = 'semRange';
    await baixar(item(base), path.join(dir, 'm.onnx'), opts);
    expect(Buffer.compare(await readFile(path.join(dir, 'm.onnx')), DADOS)).toBe(0);
    await rm(dir, { recursive: true, force: true });
  });

  it('SHA-256 errado: não aceita o arquivo e não deixa nada para trás', async () => {
    const dir = await pasta();
    modo = 'corrompido';
    await expect(baixar(item(base), path.join(dir, 'm.onnx'), { ...opts, tentativas: 2 })).rejects.toThrow(/SHA-256/);
    await expect(stat(path.join(dir, 'm.onnx'))).rejects.toThrow();
    await expect(stat(path.join(dir, 'm.onnx.part'))).rejects.toThrow();
    await rm(dir, { recursive: true, force: true });
  });

  it('sem internet / servidor fora: erro claro', async () => {
    const dir = await pasta();
    modo = 'fora';
    await expect(baixar(item(base), path.join(dir, 'm.onnx'), { ...opts, tentativas: 2 })).rejects.toThrow(/Não consegui baixar a voz: HTTP 503/);
    await rm(dir, { recursive: true, force: true });
  });

  it('cancelar para o download', async () => {
    const dir = await pasta();
    modo = 'ok';
    const ctl = new AbortController();
    ctl.abort();
    await expect(baixar(item(base), path.join(dir, 'm.onnx'), { ...opts, signal: ctl.signal })).rejects.toThrow(/cancelado/);
    await rm(dir, { recursive: true, force: true });
  });

  it('o pacote real tem endereço, tamanho e SHA-256', () => {
    expect(MODELO.urls.length).toBeGreaterThan(0);
    expect(MODELO.urls.every(u => u.startsWith('https://github.com/'))).toBe(true);
    expect(MODELO.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(MODELO.bytes).toBeGreaterThan(300e6);
  });
});

describe('pacote da voz: modelo', () => {
  it('fonemas viram tokens (o resto é ignorado) e respeita o limite', () => {
    expect(tokens('ab?z', { a: 1, b: 2, z: 3 })).toEqual([1, 2, 3]);
    expect(tokens('a'.repeat(700), { a: 1 }).length).toBe(500);
  });

  it('escolhe a linha de estilo pelo número de fonemas', () => {
    const voz = new Float32Array(510 * 256).map((_, i) => Math.floor(i / 256));
    expect(estilo(voz, 1)[0]).toBe(0);
    expect(estilo(voz, 10)[0]).toBe(9);
    expect(estilo(voz, 9999)[0]).toBe(509);
    expect(estilo(voz, 0)[0]).toBe(0);
  });

  it('WAV 16 bits mono 24 kHz e sem NaN', () => {
    const w = wav(Float32Array.from([0, 0.5, -1, 2, NaN]));
    expect(w.toString('ascii', 0, 4)).toBe('RIFF');
    expect(w.readUInt32LE(24)).toBe(24000);
    expect(w.length).toBe(44 + 10);
    expect(w.readInt16LE(44 + 2 * 3)).toBe(32767);
    expect(w.readInt16LE(44 + 2 * 4)).toBe(0);
  });

  it('apara o silêncio das pontas', () => {
    const a = new Float32Array(24000 * 2);
    a.fill(0.3, 24000, 24000 + 2400);
    const b = aparar(a);
    expect(b.length).toBeLessThan(a.length / 4);
    expect(b.length).toBeGreaterThanOrEqual(2400);
  });
});

describe('pacote da voz: conexão muda', () => {
  it('sem dados por um tempo: avisa, larga a conexão e continua de onde parou', async () => {
    const dir = await pasta();
    modo = 'mudo';
    pedidos = [];
    const avisos = [];
    await baixar(item(base), path.join(dir, 'm.onnx'), { ...opts, semDadosMs: 300, onParado: m => avisos.push(m) });
    expect(Buffer.compare(await readFile(path.join(dir, 'm.onnx')), DADOS)).toBe(0);
    expect(avisos).toEqual(['parado, tentando de novo']);
    expect(pedidos).toEqual(['', 'bytes=80000-']);
    await rm(dir, { recursive: true, force: true });
  });

  it('servidor que trava sempre: desiste com o motivo, sem ficar esperando para sempre', async () => {
    const dir = await pasta();
    const mudo = () => Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise(() => {}) }) } });
    const t0 = Date.now();
    await expect(baixar(item(base), path.join(dir, 'm.onnx'), { ...opts, tentativas: 2, semDadosMs: 100, fetchImpl: mudo })).rejects.toThrow(
      /sem mandar dados/
    );
    expect(Date.now() - t0).toBeLessThan(3000);
    await rm(dir, { recursive: true, force: true });
  });
});
