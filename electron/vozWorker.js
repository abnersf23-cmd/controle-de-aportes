// Processo separado que gera a voz do Cifra (utilityProcess do Electron).
//
// Por que separado: o onnxruntime-node roda a geração inteira de uma vez, sem soltar o processo
// (3 a 8 s por frase neste PC). No processo principal isso parava o app todo enquanto o Cifra
// falava. Aqui só este processo fica ocupado; se ele cair, o Cifra fica em silêncio e o
// processo é aberto de novo na próxima fala (nunca usa a voz do Windows).
//
// Mensagens (process.parentPort):
//   recebe { tipo: 'carregar', pastaFixa, arquivoModelo, threads } → { tipo: 'pronto' } | { tipo: 'erro', erro }
//   recebe { tipo: 'gerar', id, texto, velocidade } → { tipo: 'audio', id, wav } (wav: Uint8Array ou null) | { tipo: 'erro', id, erro }
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { aparar, estilo, SAMPLE_RATE, tokens, wav } from './vozPacote.js';

let motor = null;
const porta = process.parentPort;
const erroCurto = e => String(e?.message || e).slice(0, 300);

async function carregar({ pastaFixa, arquivoModelo, threads }) {
  const [{ default: ort }, fon] = await Promise.all([import('onnxruntime-node'), import('./vozFonemas.js')]);
  fon.iniciarEspeak(pastaFixa);
  fon.fonemizar('teste');
  const vocab = JSON.parse(await readFile(path.join(pastaFixa, 'vocab.json'), 'utf8'));
  const b = await readFile(path.join(pastaFixa, 'pm_santa.f32'));
  const voz = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  if (voz.length !== 510 * 256) throw new Error('arquivo da voz pm_santa inválido');
  const sessao = await ort.InferenceSession.create(arquivoModelo, { intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: 'all' });
  motor = { ort, sessao, vocab, voz, fonemizar: fon.fonemizar };
}

async function gerar(texto, velocidade) {
  const m = motor;
  if (!m) throw new Error('voz não carregada');
  const ids = tokens(m.fonemizar(texto), m.vocab);
  if (!ids.length) return null;
  const entrada = BigInt64Array.from([0, ...ids, 0].map(BigInt));
  const r = await m.sessao.run({
    tokens: new m.ort.Tensor('int64', entrada, [1, entrada.length]),
    style: new m.ort.Tensor('float32', estilo(m.voz, ids.length), [1, 256]),
    speed: new m.ort.Tensor('float32', Float32Array.from([velocidade]), [1])
  });
  const audio = r[m.sessao.outputNames[0]].data;
  for (let i = 0; i < audio.length; i += 97) if (!Number.isFinite(audio[i])) throw new Error('áudio inválido');
  return new Uint8Array(wav(aparar(audio), SAMPLE_RATE));
}

porta.on('message', async ({ data }) => {
  if (data?.tipo === 'carregar') {
    try {
      await carregar(data);
      porta.postMessage({ tipo: 'pronto' });
    } catch (e) {
      porta.postMessage({ tipo: 'erro', erro: erroCurto(e) });
    }
  } else if (data?.tipo === 'gerar') {
    try {
      porta.postMessage({ tipo: 'audio', id: data.id, wav: await gerar(String(data.texto || ''), Number(data.velocidade) || 1) });
    } catch (e) {
      porta.postMessage({ tipo: 'erro', id: data.id, erro: erroCurto(e) });
    }
  }
});
