// Atualização automática do app desktop (electron-updater + GitHub Releases).
//
// Como funciona:
//  1. Ao abrir (e a cada 6 horas), o app pergunta ao GitHub se há versão nova. Só sai do
//     computador o pedido do arquivo latest.yml do repositório público; nenhum dado seu.
//  2. Se houver, baixa em segundo plano.
//  3. NÃO instala sozinho: a página mostra "Versão nova pronta". Ao clicar, a página monta o
//     backup completo e manda para cá; este processo grava o arquivo em
//     %APPDATA%\Controle de Aportes\backups-antes-de-atualizar\ e só então instala e reabre.
//     Sem backup gravado nos últimos 10 minutos, a instalação é recusada.
// Rotas (só a página do app chama, com o cabeçalho x-update: 1):
//   GET /__update/status · POST /__update/check · POST /__update/backup · POST /__update/install
import { app } from 'electron';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import updaterPkg from 'electron-updater';
import { BACKUP_DIR, backupFileName, filesToPrune, validBackup } from './updateBackup.js';

const { autoUpdater } = updaterPkg;
const CHECK_EVERY_MS = 6 * 3600 * 1000;
const BACKUP_VALID_MS = 10 * 60 * 1000;

const state = { status: 'idle', version: null, progress: 0, error: null, backupAt: null, backupFile: null };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export function initUpdater() {
  if (!app.isPackaged) {
    state.status = 'dev';
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false; // só instala depois do backup, pelo botão
  autoUpdater.on('checking-for-update', () => Object.assign(state, { status: 'checking', error: null }));
  autoUpdater.on('update-available', info => Object.assign(state, { status: 'downloading', version: info.version, progress: 0 }));
  autoUpdater.on('update-not-available', () => Object.assign(state, { status: 'none' }));
  autoUpdater.on('download-progress', p => Object.assign(state, { status: 'downloading', progress: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', info => Object.assign(state, { status: 'ready', version: info.version, progress: 100 }));
  autoUpdater.on('error', e => Object.assign(state, { status: 'error', error: String(e?.message || e).slice(0, 300) }));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, CHECK_EVERY_MS).unref?.();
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
      if (state.status !== 'dev') await autoUpdater.checkForUpdates().catch(e => Object.assign(state, { status: 'error', error: String(e?.message || e) }));
      return json(200, view());
    }
    if (route === 'backup' && request.method === 'POST') {
      const file = await saveBackup(await request.text());
      return json(200, { ok: true, file });
    }
    if (route === 'install' && request.method === 'POST') {
      if (state.status !== 'ready') return json(409, { error: 'Ainda não há atualização baixada.' });
      if (!state.backupAt || Date.now() - state.backupAt > BACKUP_VALID_MS) return json(409, { error: 'Faça o backup antes de atualizar.' });
      // Responde primeiro; instala logo depois (o app fecha, atualiza e abre de novo).
      setTimeout(() => autoUpdater.quitAndInstall(false, true), 300);
      return json(200, { ok: true });
    }
    return json(404, { error: 'Rota desconhecida' });
  } catch (e) {
    return json(400, { error: String(e?.message || e) });
  }
}
