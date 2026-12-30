// Voz do Cifra, do lado do computador (processo principal do Electron).
//
// - Voz Kokoro "pm_santa" (português do Brasil), gerada aqui mesmo, sem internet e sem tokens.
//   Fonemas: espeak-ng (electron/vozFonemas.js). Modelo: onnxruntime-node.
// - NUNCA usa a voz do Windows, nem como reserva: se qualquer coisa falhar, a resposta é um erro
//   e a página fica em silêncio (só texto). O motivo vai para %APPDATA%\controle-aportes-local\voz.log.
// - O modelo (310 MB) não vem no instalador: é baixado uma vez quando você liga a voz em
//   Configurações > Cifra > Voz, conferido pelo SHA-256 e guardado em %APPDATA%\controle-aportes-local\voz\.
// - A geração roda num processo separado (vozWorker.js), uma frase por vez: o app não trava.
//
// Rotas (só a página do app chama, com o cabeçalho x-cifra: 1):
//   GET /__voz/status · POST /__voz/baixar · POST /__voz/cancelar · POST /__voz/preparar
//   POST /__voz/falar { texto, velocidade, vez } → audio/wav · POST /__voz/parar { vez }
//   POST /__voz/apagar · POST /__voz/log { msg }
import { app, net, utilityProcess } from 'electron';
import { appendFile, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELO, baixar, sha256File } from './vozPacote.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_MAX_BYTES = 200 * 1024;
const TIMEOUT_CARGA_MS = 60000;
const TIMEOUT_FRASE_MS = 30000;
const MAX_TEXTO = 400; // a página manda uma frase por vez; isto é só uma trava

// Arquivos pequenos que vêm no instalador (fora do asar, em resources/voz).
const pastaFixa = () => (app.isPackaged ? path.join(process.resourcesPath, 'voz') : path.join(__dirname, '..', 'vendor', 'voz'));
const pastaModelo = () => path.join(app.getPath('userData'), 'voz');
const arquivoModelo = () => path.join(pastaModelo(), MODELO.arquivo);
// Endereço do pacote só para teste local (servidor em 127.0.0.1). Endereços de fora são ignorados.
const urlsModelo = () => {
  const teste = process.env.CIFRA_VOZ_URL_TESTE;
  return teste && /^http:\/\/127\.0\.0\.1:\d+\//.test(teste) ? [teste] : MODELO.urls;
};

const state = { status: 'sem-pacote', progresso: 0, erro: null, bytes: MODELO.bytes };
let motor = null; // { filho }: o processo da voz já carregado
let carregando = null;
let baixando = null;
let controle = null;
let fila = Promise.resolve();
let vezAtual = 0;

export async function log(linha) {
  try {
    const file = path.join(app.getPath('userData'), 'voz.log');
    const size = await stat(file).then(
      s => s.size,
      () => 0
    );
    const text = `${new Date().toISOString()} [v${app.getVersion()}] ${linha}\n`;
    if (size > LOG_MAX_BYTES) await writeFile(file, text, 'utf8');
    else await appendFile(file, text, 'utf8');
  } catch {
    /* o registro nunca pode atrapalhar o app */
  }
}

const comTempo = (p, ms, msg) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new Error(msg)), ms)))]).finally(() => clearTimeout(t));
};
const erroCurto = e => String(e?.message || e).slice(0, 300);

async function modeloOk() {
  const s = await stat(arquivoModelo()).catch(() => null);
  return Boolean(s && s.size === MODELO.bytes);
}

// Situação na abertura: tem pacote baixado? (o SHA-256 é conferido ao carregar)
export async function iniciarVoz() {
  if (await modeloOk()) state.status = 'baixado';
}

// Motor da voz num processo separado (vozWorker.js): o app nunca para enquanto o Cifra fala.
// 2 threads e prioridade abaixo do normal, para a tela e o Cifra 3D continuarem leves.
// Se o processo cair, a fala atual falha (silêncio) e o próximo pedido abre outro.
const THREADS = Math.max(1, Math.min(2, os.cpus().length - 1));
let pedidos = new Map();
let proximoId = 1;

function abrirProcesso() {
  const filho = utilityProcess.fork(path.join(__dirname, 'vozWorker.js'), [], { serviceName: 'Voz do Cifra', stdio: 'ignore' });
  filho.on('spawn', () => {
    try {
      os.setPriority(filho.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      /* sem permissão para mudar a prioridade: segue normal */
    }
  });
  filho.on('message', msg => {
    if (msg?.tipo === 'audio' || (msg?.tipo === 'erro' && msg.id)) {
      const p = pedidos.get(msg.id);
      pedidos.delete(msg.id);
      if (msg.tipo === 'audio') p?.resolve(msg.wav ? Buffer.from(msg.wav) : null);
      else p?.reject(new Error(msg.erro));
    } else pedidos.get('carga')?.[msg?.tipo === 'pronto' ? 'resolve' : 'reject'](msg?.tipo === 'pronto' ? null : new Error(msg?.erro));
  });
  filho.on('exit', codigo => {
    if (motor?.filho === filho) motor = null;
    carregando = null;
    for (const p of pedidos.values()) p.reject(new Error(`o processo da voz fechou (código ${codigo})`));
    pedidos = new Map();
    if (state.status === 'pronto') state.status = 'baixado';
    log(`processo da voz fechou (código ${codigo})`);
  });
  return filho;
}
const esperar = (id, ms, msg) => comTempo(new Promise((resolve, reject) => pedidos.set(id, { resolve, reject })), ms, msg).finally(() => pedidos.delete(id));

async function carregar() {
  if (motor) return motor;
  if (!carregando) {
    carregando = (async () => {
      state.status = 'carregando';
      state.erro = null;
      if (!(await modeloOk())) throw new Error('pacote da voz não baixado');
      const sha = await sha256File(arquivoModelo());
      if (sha !== MODELO.sha256) {
        await rm(arquivoModelo(), { force: true });
        throw new Error('pacote da voz corrompido (SHA-256 diferente); apaguei para baixar de novo');
      }
      const filho = abrirProcesso();
      const pronto = esperar('carga', TIMEOUT_CARGA_MS, 'a voz demorou demais para carregar');
      filho.postMessage({ tipo: 'carregar', pastaFixa: pastaFixa(), arquivoModelo: arquivoModelo(), threads: THREADS });
      try {
        await pronto;
      } catch (e) {
        filho.kill();
        throw e;
      }
      motor = { filho };
      state.status = 'pronto';
      log(`voz carregada em processo separado (${THREADS} threads, prioridade baixa)`);
      return motor;
    })().catch(async e => {
      carregando = null;
      motor = null;
      state.status = (await modeloOk()) ? 'erro' : 'sem-pacote';
      state.erro = erroCurto(e);
      log(`falha ao carregar: ${state.erro}`);
      throw e;
    });
  }
  return carregando;
}

async function gerar(texto, velocidade) {
  const m = await carregar();
  const id = proximoId++;
  const pronto = esperar(id, TIMEOUT_FRASE_MS, 'a frase demorou demais');
  m.filho.postMessage({ tipo: 'gerar', id, texto, velocidade });
  try {
    return await pronto;
  } catch (e) {
    // Travou ou caiu: fecha o processo (o próximo pedido abre outro).
    if (/demorou/.test(e.message)) m.filho.kill();
    throw e;
  }
}

// Fecha o processo da voz junto com o app.
export function fecharVoz() {
  motor?.filho.kill();
  motor = null;
}

function iniciarDownload() {
  if (baixando) return;
  controle = new AbortController();
  Object.assign(state, { status: 'baixando', progresso: 0, erro: null, aviso: null });
  log('baixando o pacote da voz');
  baixando = mkdir(pastaModelo(), { recursive: true })
    .then(() =>
      baixar({ ...MODELO, urls: urlsModelo() }, arquivoModelo(), {
        fetchImpl: (u, o) => net.fetch(u, o),
        signal: controle.signal,
        onProgress: (feito, total) => {
          state.progresso = Math.round((feito / total) * 1000) / 10;
          state.aviso = null;
        },
        onParado: msg => {
          state.aviso = msg;
          log(`download da voz ${msg}`);
        }
      })
    )
    .then(() => {
      state.status = 'baixado';
      state.progresso = 100;
      log('pacote baixado e conferido');
      return carregar().catch(() => {});
    })
    .catch(e => {
      state.status = controle?.signal.aborted ? 'sem-pacote' : 'erro';
      state.erro = controle?.signal.aborted ? null : erroCurto(e);
      log(`download parou: ${erroCurto(e)}`);
    })
    .finally(() => {
      baixando = null;
      controle = null;
    });
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function lerJson(request) {
  const body = await request.text();
  if (body.length > 8 * 1024) throw new Error('Pedido grande demais');
  return JSON.parse(body || '{}');
}

export async function vozRoute(request, url) {
  if (request.headers.get('x-cifra') !== '1') return json(403, { error: 'Proibido' });
  const rota = url.pathname.slice('/__voz/'.length);
  try {
    if (rota === 'status' && request.method === 'GET') return json(200, { ...state, desktop: true, temPacote: await modeloOk() });
    if (request.method !== 'POST') return json(405, { error: 'Método não permitido' });
    if (rota === 'baixar') {
      if (await modeloOk()) {
        state.status = motor ? 'pronto' : 'baixado';
        carregar().catch(() => {});
      } else iniciarDownload();
      return json(200, state);
    }
    if (rota === 'cancelar') {
      controle?.abort();
      return json(200, state);
    }
    if (rota === 'preparar') {
      // Carrega em segundo plano; a página não espera.
      if (await modeloOk()) carregar().catch(() => {});
      return json(200, state);
    }
    if (rota === 'apagar') {
      controle?.abort();
      fecharVoz();
      carregando = null;
      await rm(pastaModelo(), { recursive: true, force: true });
      Object.assign(state, { status: 'sem-pacote', progresso: 0, erro: null });
      log('pacote da voz apagado');
      return json(200, state);
    }
    if (rota === 'parar') {
      const { vez } = await lerJson(request);
      vezAtual = Math.max(vezAtual, Number(vez) || 0);
      return json(200, { ok: true });
    }
    if (rota === 'log') {
      const { msg } = await lerJson(request);
      log(`página: ${String(msg || '').slice(0, 300)}`);
      return json(200, { ok: true });
    }
    if (rota === 'falar') {
      const { texto, velocidade, vez } = await lerJson(request);
      const t = String(texto || '')
        .slice(0, MAX_TEXTO)
        .trim();
      const v = Math.min(1.5, Math.max(0.7, Number(velocidade) || 1));
      const minha = Number(vez) || 0;
      if (!t) return new Response(null, { status: 204 });
      if (!(await modeloOk())) return json(409, { error: 'pacote da voz não baixado' });
      // Uma frase por vez; pedido de uma fala que já foi interrompida nem roda.
      const job = fila.then(async () => {
        if (minha < vezAtual) return 'cancelada';
        return comTempo(gerar(t, v), TIMEOUT_FRASE_MS, 'a frase demorou demais');
      });
      fila = job.catch(() => {});
      try {
        const out = await job;
        if (out === 'cancelada') return new Response(null, { status: 205 });
        if (!out) return new Response(null, { status: 204 });
        return new Response(out, { status: 200, headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
      } catch (e) {
        log(`frase falhou: ${erroCurto(e)}`);
        return json(500, { error: erroCurto(e) });
      }
    }
    return json(404, { error: 'Rota desconhecida' });
  } catch (e) {
    log(`erro na rota ${rota}: ${erroCurto(e)}`);
    return json(400, { error: erroCurto(e) });
  }
}
