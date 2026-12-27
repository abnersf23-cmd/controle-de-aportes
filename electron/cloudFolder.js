// Backup na pasta do Google Drive gravado pelo próprio app (Node), não pelo navegador.
//
// Por quê: a API de pastas do navegador (File System Access) recusa criar arquivo na unidade
// virtual do Google Drive para computador (G:\Meu Drive): "The request is not allowed by the user
// agent or the platform". O Node grava em qualquer unidade do Windows.
//
// O conteúdo chega aqui JÁ criptografado pela página (lib/crypto.js): este arquivo nunca vê a
// senha nem os dados abertos. Só aceita nomes de backup protegido, então a página não consegue
// gravar nem apagar outro arquivo da pasta.
import { readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const KEEP = 30;
export const ENCRYPTED_FORMAT = 'controle-aportes-backup-criptografado'; // igual a src/lib/crypto.js
export const MAX_BYTES = 50 * 1024 * 1024;
const NAME_RE = /^backup-controle-aportes-\d{4}-\d{2}-\d{2}-protegido\.json$/;

export const isBackupName = name => typeof name === 'string' && NAME_RE.test(name);

// Os nomes que sobram além dos KEEP mais novos (a data no nome ordena do mais velho ao mais novo).
export const toPrune = (names, keep = KEEP) => names.filter(isBackupName).sort().reverse().slice(keep);

// Confere se o conteúdo parece o arquivo criptografado do app (nunca grava backup aberto).
export function isEncryptedBackup(content) {
  if (typeof content !== 'string' || content.length > MAX_BYTES) return false;
  try {
    const parsed = JSON.parse(content);
    return Boolean(
      parsed && typeof parsed === 'object' && parsed.format === ENCRYPTED_FORMAT && parsed.cipher?.name === 'AES-GCM' && typeof parsed.data === 'string'
    );
  } catch {
    return false;
  }
}

// Erro do Windows → frase que dá para entender.
export function friendlyFsError(e) {
  const code = e?.code;
  if (code === 'ENOENT') return 'A pasta não existe mais. Confira se o Google Drive está aberto ou escolha a pasta de novo.';
  if (code === 'EACCES' || code === 'EPERM') return 'O Windows não deixou gravar nessa pasta. Escolha outra pasta dentro do Google Drive.';
  if (code === 'ENOSPC') return 'Sem espaço para gravar o backup nessa unidade.';
  return `Não consegui gravar na pasta (${code || e?.message || 'erro desconhecido'}).`;
}

// Grava e apaga um arquivo de teste: a pasta só é aceita se der para gravar nela de verdade.
export async function testFolder(dir) {
  const probe = path.join(dir, '.teste-controle-aportes.tmp');
  try {
    await writeFile(probe, 'ok');
    await rm(probe, { force: true });
  } catch (e) {
    throw new Error(friendlyFsError(e));
  }
}

export async function writeBackupFile(dir, name, content) {
  if (!isBackupName(name)) throw new Error('Nome de arquivo inválido.');
  if (!isEncryptedBackup(content)) throw new Error('O app só grava backup criptografado nessa pasta.');
  try {
    await writeFile(path.join(dir, name), content, 'utf8');
  } catch (e) {
    throw new Error(friendlyFsError(e));
  }
  const names = await readdir(dir).catch(() => []);
  for (const old of toPrune(names)) await rm(path.join(dir, old), { force: true }).catch(() => {});
}
