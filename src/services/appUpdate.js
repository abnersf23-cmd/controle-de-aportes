// Conversa da página com a atualização automática do app desktop (electron/updater.js).
// Fora do app desktop (navegador, npm run dev) devolve { desktop: false } e nada aparece.
import { exportBackup } from '@/db/backup';
import { folderStatus, getFolder, writeBackupToFolder } from '@/services/autoBackup';

const call = async (path, options = {}) => {
  const res = await fetch(`/__update/${path}`, { ...options, headers: { 'X-Update': '1', ...options.headers } });
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new Error('Só no app desktop.');
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Não consegui atualizar agora.');
  return body;
};

export async function updateStatus() {
  try {
    return { desktop: true, ...(await call('status')) };
  } catch {
    return { desktop: false };
  }
}
export const checkUpdate = () => call('check', { method: 'POST' });

// 1) backup completo gravado pelo app na pasta de dados; 2) se a pasta do backup automático
// estiver liberada, grava lá também; 3) instala e reabre. Devolve o caminho do backup.
export async function backupAndInstall() {
  const backup = await exportBackup();
  const { file } = await call('backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(backup) });
  try {
    if ((await folderStatus()) === 'granted') await writeBackupToFolder(await getFolder());
  } catch {
    /* a cópia na pasta é extra; o backup principal já foi gravado */
  }
  await call('install', { method: 'POST' });
  return file;
}
