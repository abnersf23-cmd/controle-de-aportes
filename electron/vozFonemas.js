// Fonemas em português do Brasil para a voz do Cifra, com a espeak-ng.dll (vendor/voz) chamada
// pelo koffi. É o mesmo espeak-ng que o kokoro-onnx usa no Python: os fonemas saem iguais.
// Só carrega quando a voz é usada (import dinâmico em cifraVoz.js).
import path from 'node:path';
import koffi from 'koffi';

// Pontuação que o modelo usa para pausas e entonação. O espeak não devolve pontuação, então o
// texto é cortado nela e ela volta entre os pedaços (como o phonemizer do Python faz).
const PONTUACAO = /([,.!?;:¡¿—…"]+)/;
const SO_PONTUACAO = /^[,.!?;:¡¿—…"]+$/;

let api = null;

// dir: a pasta que contém espeak-ng.dll e espeak-ng-data/.
export function iniciarEspeak(dir) {
  if (api) return;
  const lib = koffi.load(path.join(dir, 'espeak-ng.dll'));
  const init = lib.func('int espeak_Initialize(int output, int buflength, const char *path, int options)');
  const setVoice = lib.func('int espeak_SetVoiceByName(const char *name)');
  const toPhonemes = lib.func('const char *espeak_TextToPhonemes(_Inout_ void **textptr, int textmode, int phonememode)');
  // 2 = AUDIO_OUTPUT_SYNCHRONOUS (o espeak não toca nada; só devolve fonemas).
  if (init(2, 0, dir, 0) <= 0) throw new Error('espeak-ng não iniciou');
  if (setVoice('pt-br') !== 0) throw new Error('espeak-ng sem a voz pt-br');
  api = { toPhonemes };
}

function trecho(txt) {
  const bytes = Buffer.from(`${txt}\0`, 'utf8');
  const ptr = [koffi.as(bytes, 'void *')];
  const partes = [];
  // textmode 1 = UTF-8; phonememode 2 = IPA. Cada chamada devolve uma oração e anda o ponteiro.
  for (let i = 0; i < 500 && ptr[0]; i++) {
    const r = api.toPhonemes(ptr, 1, 0x02);
    if (r) partes.push(r);
  }
  return partes.join(' ').trim();
}

export function fonemizar(texto) {
  if (!api) throw new Error('espeak-ng não foi iniciado');
  let out = '';
  for (const p of String(texto).trim().split(PONTUACAO)) {
    if (!p) continue;
    if (SO_PONTUACAO.test(p)) out = `${out.trimEnd()}${p} `;
    else if (p.trim()) out += `${trecho(p.trim())} `;
  }
  // "(en)" e afins: o espeak marca troca de idioma; o modelo não usa.
  return out
    .replace(/\([a-z-]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
