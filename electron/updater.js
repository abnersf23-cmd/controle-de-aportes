// Atualização automática do app desktop (electron-updater + GitHub Releases).
//
// Como funciona:
//  1. Ao abrir, a cada hora e quando você volta para a janela (no máximo a cada 10 minutos),
//     o app pergunta ao GitHub se há versão nova. Só sai do computador o pedido do arquivo
//     latest.yml do repositório público; nenhum dado seu.
//     O pedido vai direto em releases/latest/download/latest.yml (provedor "generic"). O
//     provedor "github" padrão lia antes a lista releases.atom, que demora alguns minutos
//     para mostrar uma versão nova (a 1.1.24 levou ~7 min para aparecer).
//     Cada passo fica anotado em %APPDATA%\controle-aportes-local\atualizacao.log.
//  2. Se houver, baixa em segundo plano.
//  3. NÃO instala sozinho: a página mostra "Versão nova pronta". Ao clicar, a página monta o
//     backup completo e manda para cá; este processo grava o arquivo em
//     %APPDATA%\controle-aportes-local\backups-antes-de-atualizar\ e só então instala e reabre.
//     Sem backup gravado nos últimos 10 minutos, a instalação é recusada.
// Rotas (só a página do app chama, com o cabeçalho x-update: 1):
//   GET /__update/status · POST /__update/check · POST /__update/backup · POST /__update/install
import { app } from 'electron';
import { appendFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import updaterPkg from 'electron-updater';
import { BACKUP_DIR, backupFileName, filesToPrune, validBackup } from './updateBackup.js';

const { autoUpdater } = updaterPkg;
export const FEED_URL = 'https://github.com/abnersf23-cmd/controle-de-aportes/releases/latest/download';
const CHECK_EVERY_MS = 3600 * 1000;
const FOCUS_MIN_GAP_MS = 10 * 60 * 1000;
const BACKUP_VALID_MS = 10 * 60 * 1000;
const LOG_MAX_BYTES = 200 * 1024;

const state = { status: 'idle', version: null, progress: 0, error: null, backupAt: null, backupFile: null, lastCheck: null };

// Registro simples, para descobrir por que uma atualização não apareceu. Passa de 200 KB, recomeça.
async function log(line) {
  try {
    const file = path.join(app.getPath('userData'), 'atualizacao.log');
    const size = await stat(file)
      .then(s => s.size)
      .catch(() => 0);
    const text = `${new Date().toISOString()} [v${app.getVersion()}] ${line}\n`;
    if (size > LOG_MAX_BYTES) await writeFile(file, text, 'utf8');
    else await appendFile(file, text, 'utf8');
  } catch {
    /* o registro nunca pode atrapalhar o app */
  }
}

// Uma procura por vez; o resultado chega pelos eventos do autoUpdater.
let checking = null;
export function checkNow(reason = 'manual') {
  if (state.status === 'dev') return Promise.resolve();
  if (['downloading', 'ready'].includes(state.status)) return Promise.resolve(); // já achou; não começa de novo
  if (checking) return checking;
  state.lastCheck = Date.now();
  log(`procurando (${reason})`);
  checking = autoUpdater
    .checkForUpdates()
    .catch(e => {
      Object.assign(state, { status: 'error', error: String(e?.message || e).slice(0, 300) });
      log(`erro ao procurar: ${state.error}`);
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}
// Ao voltar para a janela: procura se a última procura foi há mais de 10 minutos.
export function checkOnFocus() {
  if (!state.lastCheck || Date.now() - state.lastCheck > FOCUS_MIN_GAP_MS) checkNow('janela');
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export function initUpdater() {
  if (!app.isPackaged) {
    state.status = 'dev';
    return;
  }
  autoUpdater.setFeedURL({ provider: 'generic', url: FEED_URL });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false; // só instala depois do backup, pelo botão
  autoUpdater.on('checking-for-update', () => Object.assign(state, { status: 'checking', error: null }));
  autoUpdater.on('update-available', info => {
    Object.assign(state, { status: 'downloading', version: info.version, progress: 0 });
    log(`versão nova ${info.version}: baixando`);
  });
  autoUpdater.on('update-not-available', () => {
    Object.assign(state, { status: 'none' });
    log('nenhuma versão nova');
  });
  let lastLogged = -1;
  autoUpdater.on('download-progress', p => {
    const progress = Math.round(p.percent || 0);
    Object.assign(state, { status: 'downloading', progress });
    if (progress >= lastLogged + 25) {
      lastLogged = progress;
      log(`baixando ${progress}%`);
    }
  });
  autoUpdater.on('update-downloaded', info => {
    Object.assign(state, { status: 'ready', version: info.version, progress: 100 });
    log(`versão ${info.version} pronta para instalar`);
  });
  autoUpdater.on('error', e => {
    // Erro no meio do download: volta a procurar na próxima vez (não fica preso em "baixando").
    Object.assign(state, { status: 'error', error: String(e?.message || e).slice(0, 300) });
    log(`erro: ${state.error}`);
  });
  checkNow('abrir');
  setInterval(() => checkNow('a cada hora'), CHECK_EVERY_MS).unref?.();
}

async function saveBackup(text) {
  if (!validBackup(text)) throw new Error('O backup recebido não é válido.');
  const dir = path.join(app.getPath('userData'), BACKUP_DIR);
  await mkdir(dir, { recursive: true });
  const name = backupFileName(app.getVersion(), state.version || 'nova');
  await writeFile(path.join(dir, name), text, 'utf8');
  for (const old of filesToPrune(await readdir(dir))) await rm(path.join(dir, old), { force: true });
  Object.assign(state, { backupAt: Date.now(), backupFile: path.join(dir, name) });
  return state.backupFile;
}

export async function updateRoute(request, url) {
  if (request.headers.get('x-update') !== '1') return json(403, { error: 'Proibido' });
  const route = url.pathname.slice('/__update/'.length);
  const view = () => ({ ...state, current: app.getVersion() });
  try {
    if (route === 'status' && request.method === 'GET') return json(200, view());
    if (route === 'check' && request.method === 'POST') {
      await checkNow('botão');
      return json(200, view());
    }
    if (route === 'backup' && request.method === 'POST') {
      const file = await saveBackup(await request.text());
      return json(200, { ok: true, file });
    }
    if (route === 'install' && request.method === 'POST') {
      if (state.status !== 'ready') return json(409, { error: 'Ainda não há atualização baixada.' });
      if (!state.backupAt || Date.now() - state.backupAt > BACKUP_VALID_MS) return json(409, { error: 'Faça o backup antes de atualizar.' });
      log(`instalando ${state.version} (backup em ${state.backupFile})`);
      // Responde primeiro; instala logo depois (o app fecha, atualiza e abre de novo).
      setTimeout(() => autoUpdater.quitAndInstall(false, true), 300);
      return json(200, { ok: true });
    }
    return json(404, { error: 'Rota desconhecida' });
  } catch (e) {
    return json(400, { error: String(e?.message || e) });
  }
}
