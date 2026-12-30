// "Pedir com voz" na página: abre o microfone SÓ quando você pede (🎤 do Cifra ou Ctrl+Espaço),
// manda o áudio em pedaços para o processo principal (electron/cifraOuvir.js), que transforma
// em texto sem internet. O microfone fecha sozinho quando você para de falar, quando clica de
// novo ou em 15 s. Nada de áudio é gravado em disco: os pedaços só passam pela memória.
// Qualquer falha devolve { erro } com o motivo, e o Cifra segue por texto.
import { pararVoz } from './cifraVoz';

const H = { 'X-Cifra': '1' };
export const MAX_ESCUTA_MS = 15000;
const SILENCIO_FIM_MS = 1200; // depois de falar, 1,2 s calado = terminou
const SEM_FALA_MS = 6000; // abriu e ninguém falou: fecha
const LIMIAR = 0.018; // volume (RMS) que conta como fala
const PEDACO_MS = 250;

async function chamar(rota, { method = 'POST', body, timeout = 10000, tipo } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    return await fetch(`/__ouvir/${rota}`, {
      method,
      headers: tipo ? { ...H, 'Content-Type': tipo } : H,
      body,
      signal: ctl.signal
    });
  } finally {
    clearTimeout(t);
  }
}
async function chamarJson(rota, opts) {
  const res = await chamar(rota, opts);
  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('O microfone do Cifra só funciona no app desktop.');
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}

export async function statusOuvir() {
  try {
    return await chamarJson('status', { method: 'GET', timeout: 5000 });
  } catch {
    return { desktop: false, status: 'indisponivel', temPacote: false };
  }
}
export const baixarOuvir = () => chamarJson('baixar');
export const cancelarDownloadOuvir = () => chamarJson('cancelar');
export const apagarOuvir = () => chamarJson('apagar');
export const prepararOuvir = () => chamarJson('preparar', { timeout: 30000 }).catch(() => null);

// ---------- Estado para a tela ("Ouvindo…", volume) ----------
const ouvintes = new Set();
let estado = { fase: 'parado', nivel: 0 };
const mudar = patch => {
  estado = { ...estado, ...patch };
  ouvintes.forEach(f => f(estado));
};
export const estadoOuvir = () => estado;
export function aoMudarOuvir(f) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

// Converte o áudio do microfone (ex.: 48 kHz float) para 16 kHz, 16 bits.
export function para16k(float32, taxa) {
  const passo = taxa / 16000;
  const n = Math.floor(float32.length / passo);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    // média do trecho (filtro simples para não "embolar" agudos)
    const a = Math.floor(i * passo);
    const b = Math.min(float32.length, Math.floor((i + 1) * passo));
    let s = 0;
    for (let k = a; k < b; k++) s += float32[k];
    const v = b > a ? s / (b - a) : float32[a] || 0;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }
  return out;
}

const motivo = e => {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError')
    return 'O microfone foi bloqueado. Libere o microfone para apps em Configurações do Windows > Privacidade > Microfone.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Nenhum microfone encontrado. Conecte um microfone e tente de novo.';
  if (n === 'NotReadableError') return 'O microfone está sendo usado por outro programa.';
  return String(e?.message || e || 'erro desconhecido').slice(0, 200);
};

let atual = null; // { terminar(), cancelar() }

// Para de ouvir agora (o clique de novo no 🎤): manda o que já ouviu para virar texto.
export function pararOuvir() {
  atual?.terminar();
}
export function cancelarOuvir() {
  atual?.cancelar();
}

// Ouve uma fala. modo: 'livre' (pergunta/pedido) ou 'curto' (sim / não / desfazer).
// Devolve { texto } (pode vir vazio) ou { erro }.
export async function ouvir({ modo = 'livre' } = {}) {
  if (atual) {
    atual.terminar();
    return { texto: '' };
  }
  pararVoz(); // o Cifra se cala para não ouvir a própria voz
  mudar({ fase: 'abrindo', nivel: 0 });
  let stream = null;
  let ctx = null;
  let id = null;
  let fila = Promise.resolve();
  let pendente = [];
  let pendenteN = 0;
  let falou = false;
  let ultimoSom = 0;
  let encerrado = false;
  let resolver;
  const fim = new Promise(r => (resolver = r));
  const inicio = performance.now();

  const fecharMic = () => {
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    ctx?.close().catch(() => {});
    ctx = null;
  };
  const enviar = () => {
    if (!pendenteN || id == null) return;
    const junto = new Int16Array(pendenteN);
    let o = 0;
    for (const p of pendente) {
      junto.set(p, o);
      o += p.length;
    }
    pendente = [];
    pendenteN = 0;
    const meuId = id;
    fila = fila.then(() => chamar(`pedaco?id=${meuId}`, { body: junto.buffer, tipo: 'application/octet-stream' }).catch(() => {}));
  };
  const encerrar = async cancelado => {
    if (encerrado) return;
    encerrado = true;
    clearInterval(relogio);
    fecharMic(); // microfone fecha primeiro, sempre
    if (cancelado || id == null) {
      if (id != null) chamar(`descartar?id=${id}`).catch(() => {});
      return resolver({ texto: '' });
    }
    mudar({ fase: 'entendendo', nivel: 0 });
    enviar();
    try {
      await fila;
      const r = await chamarJson(`fim?id=${id}`, { timeout: 15000 });
      resolver({ texto: String(r.texto || '').trim() });
    } catch (e) {
      resolver({ erro: motivo(e) });
    }
  };
  let relogio = null;
  atual = { terminar: () => encerrar(false), cancelar: () => encerrar(true) };

  try {
    const st = await statusOuvir();
    if (!st.desktop) throw new Error('O microfone do Cifra só funciona no app desktop.');
    if (!st.temPacote) throw new Error('O reconhecimento de fala não foi baixado. Baixe em Configurações > Cifra > Voz.');
    const abertura = await chamarJson('iniciar', { body: JSON.stringify({ modo }), tipo: 'application/json', timeout: 30000 });
    id = abertura.id;
    if (encerrado) throw new Error('fechado');
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    if (encerrado) throw new Error('fechado');
    const AC = window.AudioContext || window.webkitAudioContext;
    // 16 kHz direto: o próprio Chromium converte do microfone, com filtro melhor que o nosso.
    try {
      ctx = new AC({ sampleRate: 16000 });
    } catch {
      ctx = new AC();
    }
    const fonte = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const mudo = ctx.createGain();
    mudo.gain.value = 0; // o processador precisa estar ligado à saída, mas sem som
    fonte.connect(proc);
    proc.connect(mudo);
    mudo.connect(ctx.destination);
    const taxa = ctx.sampleRate;
    const porPedaco = (16000 * PEDACO_MS) / 1000;
    proc.onaudioprocess = ev => {
      if (encerrado) return;
      const f = ev.inputBuffer.getChannelData(0);
      let s = 0;
      for (let i = 0; i < f.length; i++) s += f[i] * f[i];
      const rms = Math.sqrt(s / f.length);
      mudar({ nivel: Math.min(1, rms * 8) });
      if (rms > LIMIAR) {
        falou = true;
        ultimoSom = performance.now();
      }
      const p = para16k(f, taxa);
      pendente.push(p);
      pendenteN += p.length;
      if (pendenteN >= porPedaco) enviar();
    };
    mudar({ fase: 'ouvindo' });
    relogio = setInterval(() => {
      const agora = performance.now();
      if (agora - inicio > MAX_ESCUTA_MS) encerrar(false);
      else if (falou && agora - ultimoSom > SILENCIO_FIM_MS) encerrar(false);
      else if (!falou && agora - inicio > SEM_FALA_MS) encerrar(false);
    }, 100);
  } catch (e) {
    encerrado = true;
    clearInterval(relogio);
    fecharMic();
    if (id != null) chamar(`descartar?id=${id}`).catch(() => {});
    resolver({ erro: motivo(e) });
  }
  const r = await fim;
  atual = null;
  mudar({ fase: 'parado', nivel: 0 });
  return r;
}
