// Partes da voz do Cifra que não dependem do Electron (testadas em vozPacote.test.js):
// o pacote que é baixado, o download com retomada e conferência do SHA-256, e o WAV.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';

// O pacote baixado é só o modelo (310 MB). Voz pm_santa, vocabulário e espeak-ng são pequenos
// e já vêm no instalador (vendor/voz). O SHA-256 é conferido depois de baixar e a cada vez que
// o app abre: arquivo diferente nunca é usado.
// Primeiro endereço: a Release própria do app (tag voz-kokoro-v1). Segundo: o original, publicado
// pelo autor do kokoro-onnx. O SHA-256 é o mesmo nos dois.
export const MODELO = {
  arquivo: 'kokoro-v1.0.onnx',
  bytes: 325532387,
  sha256: '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',
  urls: [
    'https://github.com/abnersf23-cmd/controle-de-aportes/releases/download/voz-kokoro-v1/kokoro-v1.0.onnx',
    'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx'
  ]
};

export const SAMPLE_RATE = 24000;
export const ESTILOS = 510; // linhas de estilo da voz (uma por quantidade de fonemas)
export const ESTILO_LEN = 256;
export const MAX_TOKENS = 500; // o modelo aceita até 510

export async function sha256File(file) {
  const h = createHash('sha256');
  await new Promise((resolve, reject) => {
    createReadStream(file)
      .on('data', d => h.update(d))
      .on('end', resolve)
      .on('error', reject);
  });
  return h.digest('hex');
}

const tamanho = file =>
  stat(file).then(
    s => s.size,
    () => 0
  );
const espera = ms => new Promise(r => setTimeout(r, ms));

// Baixa `item` para `destino`. Usa `destino.part` e continua de onde parou (Range). Tenta cada
// endereço até 3 vezes. No fim confere tamanho e SHA-256; errado, apaga e tenta de novo.
// fetchImpl: o fetch a usar (net.fetch no app). onProgress(bytes, total).
// Conexão muda (semDadosMs sem receber nada): larga essa conexão, avisa em onParado e tenta de
// novo continuando de onde parou. Uma tentativa que avançou não gasta tentativa (até um limite).
export async function baixar(
  item,
  destino,
  { fetchImpl = fetch, onProgress = () => {}, onParado = () => {}, signal, tentativas = 3, pausaMs = 1500, semDadosMs = 30000 } = {}
) {
  const part = `${destino}.part`;
  let ultimoErro = null;
  let reinicios = 0;
  for (const url of item.urls) {
    for (let t = 0; t < tentativas; t++) {
      if (signal?.aborted) throw new Error('Download cancelado');
      const ctl = new AbortController();
      const repassar = () => ctl.abort();
      signal?.addEventListener('abort', repassar, { once: true });
      let mudo = false;
      let relogio = null;
      const vigiar = () => {
        clearTimeout(relogio);
        relogio = setTimeout(() => {
          mudo = true;
          ctl.abort();
        }, semDadosMs);
      };
      let avancou = false;
      // Nem todo fetch solta a espera quando é abortado: a espera também acaba no corte.
      const corte = new Promise((_, rej) => ctl.signal.addEventListener('abort', () => rej(new Error('conexão cortada')), { once: true }));
      corte.catch(() => {});
      const comCorte = p => Promise.race([p, corte]);
      try {
        let inicio = await tamanho(part);
        if (inicio > item.bytes) {
          await rm(part, { force: true });
          inicio = 0;
        }
        if (inicio < item.bytes) {
          const headers = inicio > 0 ? { Range: `bytes=${inicio}-` } : {};
          vigiar();
          const res = await comCorte(fetchImpl(url, { headers, signal: ctl.signal }));
          if (res.status === 416) {
            await rm(part, { force: true });
            throw new Error('servidor recusou a retomada');
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          // Servidor que ignora o Range manda tudo de novo (200): recomeça o arquivo.
          if (inicio > 0 && res.status !== 206) inicio = 0;
          const out = createWriteStream(part, { flags: inicio > 0 ? 'a' : 'w' });
          let feito = inicio;
          try {
            const reader = res.body.getReader();
            for (;;) {
              const { done, value } = await comCorte(reader.read());
              if (done) break;
              vigiar();
              avancou = true;
              feito += value.byteLength;
              if (feito > item.bytes) throw new Error('arquivo maior que o esperado');
              if (!out.write(value)) await new Promise(r => out.once('drain', r));
              onProgress(feito, item.bytes);
            }
          } finally {
            await new Promise(r => out.end(r));
          }
        }
        if ((await tamanho(part)) !== item.bytes) throw new Error('download incompleto');
        const sha = await sha256File(part);
        if (sha !== item.sha256) {
          await rm(part, { force: true });
          throw new Error('arquivo baixado não confere (SHA-256 diferente)');
        }
        await rename(part, destino);
        return;
      } catch (e) {
        if (signal?.aborted) throw new Error('Download cancelado');
        ultimoErro = mudo ? new Error(`a conexão ficou ${Math.round(semDadosMs / 1000)} s sem mandar dados`) : e;
        if (mudo) onParado('parado, tentando de novo');
        // Avançou antes de parar: tenta de novo sem gastar tentativa (no máximo 20 vezes).
        if (avancou && reinicios < 20) {
          reinicios += 1;
          t -= 1;
        }
        await espera(pausaMs * (avancou ? 1 : t + 1));
      } finally {
        clearTimeout(relogio);
        signal?.removeEventListener('abort', repassar);
      }
    }
  }
  throw new Error(`Não consegui baixar a voz: ${ultimoErro?.message || ultimoErro}`);
}

// Fonemas → números que o modelo entende (o que não está no vocabulário é ignorado).
export function tokens(fonemas, vocab) {
  const out = [];
  for (const ch of fonemas) {
    const id = vocab[ch];
    if (id !== undefined) out.push(id);
  }
  return out.slice(0, MAX_TOKENS);
}

// Linha de estilo da voz para n fonemas (como o kokoro-onnx: n fonemas usam a linha n - 1).
export function estilo(voz, n) {
  const linha = Math.max(0, Math.min(n, ESTILOS) - 1);
  return voz.slice(linha * ESTILO_LEN, (linha + 1) * ESTILO_LEN);
}

// Áudio em float (-1..1) → WAV PCM 16 bits mono.
export function wav(amostras, sr = SAMPLE_RATE) {
  const n = amostras.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Number.isFinite(amostras[i]) ? Math.max(-1, Math.min(1, amostras[i])) : 0;
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

// Tira o silêncio do começo e do fim (o modelo deixa um pouco), mantendo uma folga curta.
export function aparar(amostras, limiar = 0.01, folga = Math.round(SAMPLE_RATE * 0.04)) {
  let a = 0;
  let b = amostras.length - 1;
  while (a < b && Math.abs(amostras[a]) < limiar) a++;
  while (b > a && Math.abs(amostras[b]) < limiar) b--;
  return amostras.slice(Math.max(0, a - folga), Math.min(amostras.length, b + 1 + folga));
}
