// Backup automático com senha numa pasta do Google Drive (ou OneDrive, Dropbox...).
//
// Como funciona: o "Google Drive para computador" cria uma pasta no PC (ex.: G:\Meu Drive) que
// ele mesmo sobe para a nuvem. Você escolhe uma subpasta dela uma vez; a cada mudança nos dados
// o app grava ali backup-controle-aportes-AAAA-MM-DD-protegido.json, SEMPRE criptografado
// (AES-256, ver lib/crypto.js) e guarda os 30 mais novos. O app não faz login no Google.
//
// A senha: no app desktop fica guardada cifrada pelo Windows (electron/main.js > /__backup/senha);
// no navegador fica só na memória até fechar o app (precisa digitar de novo ao abrir).
import { db } from '@/db/database';
import { exportBackup } from '@/db/backup';
import { encryptJson } from '@/lib/crypto';
import { today } from '@/lib/dates';

const KEY = 'cloudBackupDir';
const LAST = 'lastCloudBackup';
const PREFIX = 'backup-controle-aportes-';
const SUFFIX = '-protegido.json';
const KEEP = 30;
let memoryPassword = null;

const call = async (query = '', options = {}) => {
  const res = await fetch(`/__backup/senha${query}`, { ...options, headers: { 'X-Cifra': '1', 'Content-Type': 'application/json', ...options.headers } });
  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('fora do app desktop');
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Não consegui guardar a senha.');
  return body;
};

// { desktop, has } — se já existe uma senha guardada.
export async function passwordStatus() {
  try {
    const r = await call();
    return { desktop: true, has: Boolean(r.has), canSave: r.canSave !== false };
  } catch {
    return { desktop: false, has: Boolean(memoryPassword), canSave: false };
  }
}
export async function savePassword(password) {
  try {
    await call('', { method: 'POST', body: JSON.stringify({ password }) });
    memoryPassword = null;
    return { desktop: true };
  } catch (e) {
    if (e.message !== 'fora do app desktop') throw e;
    memoryPassword = password || null;
    return { desktop: false };
  }
}
async function readPassword() {
  if (memoryPassword) return memoryPassword;
  try {
    return (await call('?ler=1')).password || null;
  } catch {
    return null;
  }
}

// ---------- Onde gravar ----------
// App desktop: a pasta é escolhida na janela do Windows e quem grava é o processo principal
// (Node), porque a API de pastas do navegador recusa a unidade virtual do Google Drive (G:).
// Navegador: continua com a API de pastas (showDirectoryPicker).
let nativeCache = null;
async function native() {
  if (nativeCache !== null) return nativeCache;
  try {
    const res = await fetch('/__backup/pasta', { headers: { 'X-Cifra': '1' } });
    nativeCache = res.ok && (res.headers.get('content-type') || '').includes('application/json');
  } catch {
    nativeCache = false;
  }
  return nativeCache;
}
const folderCall = async (path, options = {}) => {
  const res = await fetch(path, { ...options, headers: { 'X-Cifra': '1', 'Content-Type': 'application/json', ...options.headers } });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Não consegui gravar o backup na pasta.');
  return body;
};

// Pasta atual: { name } (ou o handle do navegador) — null se não escolheu.
export async function getCloudFolder() {
  if (await native()) {
    const r = await folderCall('/__backup/pasta');
    return r.path ? { name: r.name, path: r.path, native: true } : null;
  }
  return (await db.settings.get(KEY))?.value || null;
}
export const lastCloudBackup = async () => (await db.settings.get(LAST))?.value || null;

// 'off' | 'granted' | 'prompt' | 'denied' (permissão da pasta, igual ao backup local).
export async function cloudFolderStatus() {
  const dir = await getCloudFolder();
  if (!dir) return 'off';
  if (dir.native) return 'granted';
  try {
    return await dir.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'denied';
  }
}

// Escolhe a pasta e grava o primeiro backup. Se a gravação falhar, a pasta NÃO fica salva.
// Devolve o nome da pasta, ou null se você cancelou.
export async function chooseCloudFolder() {
  if (await native()) {
    if (!(await readPassword())) throw new Error('Defina a senha do backup na nuvem antes.');
    const r = await folderCall('/__backup/pasta', { method: 'POST' });
    if (r.canceled) return null;
    const dir = { name: r.name, path: r.path, native: true };
    try {
      await writeCloudBackup(dir);
    } catch (e) {
      await folderCall('/__backup/pasta', { method: 'DELETE' }).catch(() => {});
      throw e;
    }
    await db.settings.delete(KEY); // sobra da versão que usava a API do navegador
    return dir.name;
  }
  const dir = await window.showDirectoryPicker({ id: 'backup-nuvem', mode: 'readwrite' });
  await writeCloudBackup(dir);
  await db.settings.put({ key: KEY, value: dir });
  return dir.name;
}
export async function reactivateCloud() {
  const dir = await getCloudFolder();
  if (!dir) return false;
  if (dir.native) return true;
  const ok = (await dir.requestPermission({ mode: 'readwrite' })) === 'granted';
  if (ok) await writeCloudBackup(dir);
  return ok;
}
export async function disableCloud() {
  if (await native()) await folderCall('/__backup/pasta', { method: 'DELETE' });
  await db.settings.bulkDelete([KEY, LAST]);
}

export async function writeCloudBackup(dir) {
  const password = await readPassword();
  if (!password) throw new Error('Defina a senha do backup na nuvem antes.');
  const name = `${PREFIX}${today()}${SUFFIX}`;
  const content = JSON.stringify(await encryptJson(await exportBackup(), password), null, 2);
  if (dir?.native) {
    await folderCall('/__backup/arquivo', { method: 'POST', body: JSON.stringify({ name, content }) });
  } else {
    const handle = await dir.getFileHandle(name, { create: true });
    const w = await handle.createWritable();
    await w.write(content);
    await w.close();
    await prune(dir);
  }
  await db.settings.put({ key: LAST, value: new Date().toISOString() });
}

async function prune(dir) {
  const names = [];
  for await (const [name, h] of dir.entries()) if (h.kind === 'file' && name.startsWith(PREFIX) && name.endsWith(SUFFIX)) names.push(name);
  names.sort().reverse();
  for (const name of names.slice(KEEP)) await dir.removeEntry(name).catch(() => {});
}

// Grava se a pasta estiver autorizada e houver senha. Nunca grava sem criptografia.
export async function cloudBackupIfPossible() {
  const dir = await getCloudFolder();
  if (!dir || (await cloudFolderStatus()) !== 'granted') return false;
  if (!(await readPassword())) return false;
  await writeCloudBackup(dir);
  return true;
}
