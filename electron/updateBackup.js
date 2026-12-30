// Funções puras do backup que o app grava ANTES de instalar uma atualização.
// O backup é o mesmo JSON do "Baixar backup" (a página monta e manda para cá), gravado na pasta
// de dados do app: %APPDATA%\controle-aportes-local\backups-antes-de-atualizar\.
export const BACKUP_DIR = 'backups-antes-de-atualizar';
export const KEEP = 10;
export const MAX_BYTES = 50 * 1024 * 1024;

const pad = n => String(n).padStart(2, '0');
const clean = v => String(v || '').replace(/[^0-9A-Za-z.-]/g, '');

export function backupFileName(fromVersion, toVersion, now = new Date()) {
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `backup-antes-de-atualizar_${stamp}_v${clean(fromVersion)}-para-v${clean(toVersion)}.json`;
}

// Os arquivos a apagar para sobrar só os `keep` mais novos (o nome começa com a data, então a
// ordem alfabética é a ordem do tempo).
export function filesToPrune(names = [], keep = KEEP) {
  const ours = names.filter(n => n.startsWith('backup-antes-de-atualizar_') && n.endsWith('.json')).sort();
  return ours.slice(0, Math.max(0, ours.length - keep));
}

// Confere que o que chegou é mesmo um backup do app (e não qualquer coisa).
export function validBackup(text) {
  if (typeof text !== 'string' || !text.length || text.length > MAX_BYTES) return false;
  try {
    const json = JSON.parse(text);
    return json?.format === 'controle-aportes-backup' && typeof json.data === 'object' && Array.isArray(json.settings);
  } catch {
    return false;
  }
}
