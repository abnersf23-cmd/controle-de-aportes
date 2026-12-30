// Extrai um .zip comum (método "guardado" ou "deflate") sem dependência nova: só node:zlib.
// Usado para abrir o modelo de reconhecimento de fala baixado (≈ 31 MB). Recusa caminhos
// que saiam da pasta de destino (../) e arquivos com tamanho que não bate.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

function fimDoDiretorio(b) {
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) return i;
  throw new Error('zip inválido (sem diretório central)');
}

// Lista os arquivos: [{ nome, dados: Buffer }]. `filtro(nome)` escolhe o que extrair.
export function lerZip(b, filtro = () => true) {
  const eocd = fimDoDiretorio(b);
  const total = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  const out = [];
  for (let n = 0; n < total; n++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('zip inválido (diretório central)');
    const metodo = b.readUInt16LE(p + 10);
    const comprimido = b.readUInt32LE(p + 20);
    const tamanho = b.readUInt32LE(p + 24);
    const lenNome = b.readUInt16LE(p + 28);
    const lenExtra = b.readUInt16LE(p + 30);
    const lenComent = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nome = b.toString('utf8', p + 46, p + 46 + lenNome).replace(/\\/g, '/');
    p += 46 + lenNome + lenExtra + lenComent;
    if (nome.endsWith('/') || !filtro(nome)) continue;
    if (b.readUInt32LE(local) !== 0x04034b50) throw new Error('zip inválido (cabeçalho local)');
    const ini = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const bruto = b.subarray(ini, ini + comprimido);
    let dados;
    if (metodo === 0) dados = Buffer.from(bruto);
    else if (metodo === 8) dados = inflateRawSync(bruto);
    else throw new Error(`zip com compressão não suportada (${metodo})`);
    if (dados.length !== tamanho) throw new Error(`arquivo do zip com tamanho errado: ${nome}`);
    out.push({ nome, dados });
  }
  return out;
}

// Extrai `arquivoZip` em `destino`. `tirarPrefixo` remove a 1ª pasta (ex.: "vosk-model-small-pt-0.3/").
export async function extrairZip(arquivoZip, destino, { tirarPrefixo = false } = {}) {
  const raiz = path.resolve(destino);
  const itens = lerZip(await readFile(arquivoZip));
  let n = 0;
  for (const { nome, dados } of itens) {
    const rel = tirarPrefixo ? nome.split('/').slice(1).join('/') : nome;
    if (!rel) continue;
    const alvo = path.resolve(raiz, rel);
    if (alvo !== raiz && !alvo.startsWith(raiz + path.sep)) throw new Error(`caminho inseguro no zip: ${nome}`);
    await mkdir(path.dirname(alvo), { recursive: true });
    await writeFile(alvo, dados);
    n += 1;
  }
  return n;
}
