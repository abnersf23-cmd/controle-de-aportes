// "Pedir com voz": reconhecimento de fala do Cifra, no processo principal, sem internet.
// - Motor: electron/ouvirVosk.js (Vosk pt-BR). Para trocar de motor, só aquele arquivo muda.
// - Bibliotecas (libvosk e apoio) vêm no instalador (resources/ouvir); o modelo (≈ 31 MB) é
//   baixado uma vez, conferido pelo SHA-256 e aberto em userData/ouvir/modelo.
// - O microfone é da página (só abre quando a pessoa clica no 🎤 ou aperta Ctrl+Espaço);
//   aqui chegam só pedaços de áudio em memória. Nada de áudio é gravado em disco.
// - Qualquer falha: devolve o motivo e a página segue por texto, sem travar.
import { app, net } from 'electron';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log } from './cifraVoz.js';
import { abrirMotor } from './ouvirVosk.js';
import { baixar } from './vozPacote.js';
import { extrairZip } from './zipMini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const MODELO_OUVIR = {
  arquivo: 'vosk-model-small-pt-0.3.zip',
  bytes: 32453112,
  sha256: '6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7',
  urls: [
    'https://github.com/abnersf23-cmd/controle-de-aportes/releases/download/voz-vosk-pt-v1/vosk-model-small-pt-0.3.zip',
    'https://alphacephei.com/vosk/models/vosk-model-small-pt-0.3.zip'
  ]
};
// Palavras da escuta "curta" (confirmar uma ação por voz).
export const PALAVRAS_CURTAS = ['sim', 'não', 'pode', 'confirmo', 'cancela', 'cancelar', 'desfazer', 'desfaz'];
const MAX_ESCUTA_MS = 20000; // a página fecha em 15 s; isto é a trava do lado do computador
const MAX_BYTES_ESCUTA = 16000 * 2 * 20; // 20 s de áudio 16 kHz 16 bits

const pastaLib = () => (app.isPackaged ? path.join(process.resourcesPath, 'ouvir') : path.join(__dirname, '..', 'vendor', 'ouvir'));
const pastaDados = () => path.join(app.getPath('userData'), 'ouvir');
const pastaModelo = () => path.join(pastaDados(), 'modelo');
const marca = () => path.join(pastaModelo(), 'pronto.json');
const urlsModelo = () => {
  const teste = process.env.CIFRA_OUVIR_URL_TESTE;
  return teste && /^http:\/\/127\.0\.0\.1:\d+\//.test(teste) ? [teste] : MODELO_OUVIR.urls;
};

const state = { status: 'sem-pacote', progresso: 0, erro: null, bytes: MODELO_OUVIR.bytes };
let motor = null;
let carregando = null;
let baixando = null;
let controle = null;
const escutas = new Map(); // id -> { e, bytes, timer }
let proximoId = 1;
const erroCurto = e => String(e?.message || e).slice(0, 300);

async function modeloOk() {
  try {
    const m = JSON.parse(await readFile(marca(), 'utf8'));
    if (m.sha256 !== MODELO_OUVIR.sha256) return false;
    // O modelo pequeno pt guarda o final.mdl na raiz; outros modelos do Vosk, em am/.
    const existe = p => stat(path.join(pastaModelo(), ...p)).then(Boolean, () => false);
    return (await existe(['final.mdl'])) || existe(['am', 'final.mdl']);
  } catch {
    return false;
  }
}

export async function iniciarOuvir() {
  if (await modeloOk()) state.status = 'baixado';
}

async function carregar() {
  if (motor) return motor;
  if (!carregando) {
    carregando = (async () => {
      state.status = 'carregando';
      state.erro = null;
      if (!(await modeloOk())) throw new Error('reconhecimento de fala não baixado');
      motor = await abrirMotor({ pastaLib: pastaLib(), pastaModelo: pastaModelo() });
      state.status = 'pronto';
      log(`reconhecimento carregado (${motor.nome})`);
      return motor;
    })().catch(e => {
      carregando = null;
      motor = null;
      state.status = 'erro';
      state.erro = erroCurto(e);
      log(`reconhecimento falhou ao carregar: ${state.erro}`);
      throw e;
    });
  }
  return carregando;
}

function iniciarDownload() {
  if (baixando) return baixando;
  controle = new AbortController();
  state.status = 'baixando';
  state.progresso = 0;
  state.erro = null;
  baixando = (async () => {
    log('baixando o reconhecimento de fala');
    await mkdir(pastaDados(), { recursive: true });
    const zip = path.join(pastaDados(), MODELO_OUVIR.arquivo);
    await baixar({ ...MODELO_OUVIR, urls: urlsModelo() }, zip, {
      fetchImpl: (u, o) => net.fetch(u, o),
      signal: controle.signal,
      onProgress: (b, t) => {
        state.progresso = Math.floor((b / t) * 100);
        state.aviso = null;
      },
      onParado: msg => {
        state.aviso = msg;
        log(`download do reconhecimento ${msg}`);
      }
    });
    // Abre o zip numa pasta nova e só depois troca (um download pela metade nunca vira "pronto").
    const nova = `${pastaModelo()}.novo`;
    await rm(nova, { recursive: true, force: true });
    const n = await extrairZip(zip, nova, { tirarPrefixo: true });
    await writeFile(path.join(nova, 'pronto.json'), JSON.stringify({ sha256: MODELO_OUVIR.sha256, arquivos: n, em: new Date().toISOString() }));
    await rm(pastaModelo(), { recursive: true, force: true });
    await rename(nova, pastaModelo());
    await rm(zip, { force: true });
    state.status = 'baixado';
    state.progresso = 100;
    log('reconhecimento de fala baixado e conferido');
  })()
    .catch(e => {
      state.status = 'erro';
      state.erro = /cancelado/i.test(String(e?.message))
        ? 'Download pausado. Clique em Baixar para continuar de onde parou.'
        : erroCurto(e).replace('baixar a voz', 'baixar o reconhecimento');
      log(`download do reconhecimento parou: ${erroCurto(e)}`);
    })
    .finally(() => {
      baixando = null;
      controle = null;
    });
  return baixando;
}

function fecharEscuta(id) {
  const x = escutas.get(id);
  if (!x) return null;
  clearTimeout(x.timer);
  escutas.delete(id);
  return x;
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function ouvirRoute(request, url) {
  if (request.headers.get('x-cifra') !== '1') return json(403, { error: 'proibido' });
  const rota = url.pathname.replace('/__ouvir/', '');
  try {
    if (rota === 'status' && request.method === 'GET') return json(200, { ...state, desktop: true, temPacote: await modeloOk() });
    if (request.method !== 'POST') return json(405, { error: 'método não aceito' });
    if (rota === 'baixar') {
      if (!(await modeloOk())) iniciarDownload();
      return json(200, { ...state });
    }
    if (rota === 'cancelar') {
      controle?.abort();
      return json(200, { ok: true });
    }
    if (rota === 'apagar') {
      controle?.abort();
      for (const id of [...escutas.keys()]) fecharEscuta(id)?.e.cancelar();
      motor = null;
      carregando = null;
      await rm(pastaDados(), { recursive: true, force: true });
      state.status = 'sem-pacote';
      state.progresso = 0;
      state.erro = null;
      return json(200, { ok: true });
    }
    if (rota === 'preparar') {
      await carregar();
      return json(200, { ok: true });
    }
    if (rota === 'iniciar') {
      const { modo } = await request.json().catch(() => ({}));
      const m = await carregar();
      // Uma escuta por vez: abrir outra fecha a anterior.
      for (const id of [...escutas.keys()]) fecharEscuta(id)?.e.cancelar();
      const id = proximoId++;
      const e = m.novaEscuta({ palavras: modo === 'curto' ? PALAVRAS_CURTAS : null });
      const timer = setTimeout(() => fecharEscuta(id)?.e.cancelar(), MAX_ESCUTA_MS);
      escutas.set(id, { e, bytes: 0, timer });
      return json(200, { id });
    }
    const id = Number(url.searchParams.get('id'));
    if (rota === 'pedaco') {
      const x = escutas.get(id);
      if (!x) return json(410, { error: 'escuta encerrada' });
      const buf = Buffer.from(await request.arrayBuffer());
      x.bytes += buf.length;
      if (x.bytes > MAX_BYTES_ESCUTA) {
        fecharEscuta(id)?.e.cancelar();
        return json(413, { error: 'fala longa demais' });
      }
      x.e.aceitar(buf);
      return json(200, { ok: true });
    }
    if (rota === 'fim') {
      const x = fecharEscuta(id);
      if (!x) return json(410, { error: 'escuta encerrada' });
      return json(200, { texto: await x.e.fim() });
    }
    if (rota === 'descartar') {
      fecharEscuta(id)?.e.cancelar();
      return json(200, { ok: true });
    }
    return json(404, { error: 'rota desconhecida' });
  } catch (e) {
    log(`erro no reconhecimento (${rota}): ${erroCurto(e)}`);
    return json(500, { error: erroCurto(e) });
  }
}
