// Voz do Cifra na página: pede cada frase ao processo principal (electron/cifraVoz.js), toca com
// o Web Audio e mexe a boca do Cifra (lib/vozNivel.js) conforme o volume.
// Regras: nunca usa a voz do Windows (speechSynthesis) nem outra voz; qualquer falha = silêncio.
// Uma fala nova interrompe a anterior. A 1ª frase já toca enquanto a próxima é gerada.
import { frasesParaFala } from '@/lib/vozTexto';
import { definirFalando, definirNivel } from '@/lib/vozNivel';

const H = { 'X-Cifra': '1', 'Content-Type': 'application/json' };
const TIMEOUT_FRASE_MS = 35000;
const PAUSA_S = 0.16;

async function chamar(rota, { method = 'POST', body, timeout = 10000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    return await fetch(`/__voz/${rota}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function chamarJson(rota, opts) {
  const res = await chamar(rota, opts);
  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('A voz só funciona no app desktop.');
  return res.json();
}

// Situação do pacote: { desktop, status: sem-pacote|baixando|baixado|carregando|pronto|erro, progresso, erro }
export async function statusVoz() {
  try {
    return await chamarJson('status', { method: 'GET', timeout: 5000 });
  } catch {
    return { desktop: false, status: 'indisponivel' };
  }
}
export const baixarVoz = () => chamarJson('baixar');
export const cancelarDownloadVoz = () => chamarJson('cancelar');
export const apagarVoz = () => chamarJson('apagar');
// Carrega o modelo em segundo plano (ao abrir o app com a voz ligada). Nunca lança erro.
export const prepararVoz = () => chamarJson('preparar').catch(() => null);

function registrar(msg) {
  chamar('log', { body: { msg: String(msg).slice(0, 300) } }).catch(() => {});
}

// ---------- Tocar ----------
let ctx = null;
let analisador = null;
let fontes = [];
let vez = 0;
let raf = 0;
let fimPrevisto = 0;
let medindo = false;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('sem Web Audio');
    ctx = new AC();
    analisador = ctx.createAnalyser();
    analisador.fftSize = 512;
    analisador.connect(ctx.destination);
  }
  return ctx;
}

function medir() {
  cancelAnimationFrame(raf);
  medindo = true;
  const dados = new Uint8Array(analisador.fftSize);
  const passo = () => {
    if (!ctx) return;
    analisador.getByteTimeDomainData(dados);
    let soma = 0;
    for (let i = 0; i < dados.length; i++) {
      const v = (dados[i] - 128) / 128;
      soma += v * v;
    }
    definirNivel(Math.min(1, Math.sqrt(soma / dados.length) * 5));
    if (ctx.currentTime > fimPrevisto + 0.15) {
      medindo = false;
      definirFalando(false);
      return;
    }
    raf = requestAnimationFrame(passo);
  };
  raf = requestAnimationFrame(passo);
}

// Para tudo o que está tocando (e avisa o computador para não gerar o resto).
export function pararVoz() {
  vez += 1;
  for (const f of fontes) {
    try {
      f.stop();
    } catch {
      /* já tinha parado */
    }
  }
  fontes = [];
  fimPrevisto = 0;
  medindo = false;
  cancelAnimationFrame(raf);
  definirFalando(false);
  // Só avisa o computador se já pediu alguma fala (no navegador comum, nem chama).
  if (ctx) chamar('parar', { body: { vez } }).catch(() => {});
}

// Fala o texto. Devolve true se tocou alguma coisa. Nunca lança erro.
export async function falarVoz(texto, { velocidade = 1 } = {}) {
  const frases = frasesParaFala(texto);
  if (!frases.length) return false;
  pararVoz();
  const minha = vez;
  let tocou = false;
  try {
    const ac = audio();
    if (ac.state === 'suspended') await ac.resume().catch(() => {});
    let inicio = ac.currentTime + 0.05;
    for (const frase of frases) {
      if (minha !== vez) break;
      const res = await chamar('falar', { body: { texto: frase, velocidade, vez: minha }, timeout: TIMEOUT_FRASE_MS });
      if (minha !== vez) break;
      if (res.status === 204 || res.status === 205) continue;
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${res.status}`);
      }
      const buf = await ac.decodeAudioData(await res.arrayBuffer());
      if (minha !== vez) break;
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(analisador);
      inicio = Math.max(inicio, ac.currentTime + 0.02);
      src.start(inicio);
      fontes.push(src);
      src.onended = () => {
        fontes = fontes.filter(f => f !== src);
      };
      fimPrevisto = inicio + buf.duration;
      inicio += buf.duration + PAUSA_S;
      tocou = true;
      definirFalando(true);
      if (!medindo) medir();
    }
    return tocou;
  } catch (e) {
    // Silêncio: o texto já está na tela. Nada de voz do Windows.
    if (minha === vez) {
      registrar(`fala falhou: ${e?.message || e}`);
      pararVoz();
    }
    return false;
  }
}
