import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ENCRYPTED_FORMAT, friendlyFsError, isBackupName, isEncryptedBackup, testFolder, toPrune, writeBackupFile } from './cloudFolder.js';
import { ENCRYPTED_FORMAT as APP_FORMAT } from '../src/lib/crypto.js';

const enc = JSON.stringify({ format: ENCRYPTED_FORMAT, version: 1, cipher: { name: 'AES-GCM', iv: 'x' }, data: 'abc' });
const nameOf = d => `backup-controle-aportes-${d}-protegido.json`;

describe('cloudFolder', () => {
  let dir;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'nuvem-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('usa o mesmo formato do lib/crypto.js', () => expect(ENCRYPTED_FORMAT).toBe(APP_FORMAT));

  it('só aceita nomes de backup protegido', () => {
    expect(isBackupName(nameOf('2026-12-27'))).toBe(true);
    expect(isBackupName('backup-controle-aportes-2026-12-27.json')).toBe(false);
    expect(isBackupName('../outro/' + nameOf('2026-12-27'))).toBe(false);
    expect(isBackupName('notas.txt')).toBe(false);
  });

  it('recusa conteúdo que não está criptografado', () => {
    expect(isEncryptedBackup(enc)).toBe(true);
    expect(isEncryptedBackup(JSON.stringify({ version: 2, tables: {} }))).toBe(false);
    expect(isEncryptedBackup('não é json')).toBe(false);
  });

  it('grava o arquivo, guarda os 30 mais novos e não mexe em outros arquivos', async () => {
    for (let i = 1; i <= 31; i++) await writeFile(path.join(dir, nameOf(`2026-11-${String(i).padStart(2, '0')}`.replace('2026-11-31', '2026-10-31'))), enc);
    await writeFile(path.join(dir, 'minha-planilha.xlsx'), 'x');
    await writeBackupFile(dir, nameOf('2026-12-27'), enc);
    const files = await readdir(dir);
    expect(files).toContain('minha-planilha.xlsx');
    expect(files).toContain(nameOf('2026-12-27'));
    expect(files.filter(isBackupName)).toHaveLength(30);
    expect(files).not.toContain(nameOf('2026-10-31'));
    expect(files).not.toContain(nameOf('2026-11-01'));
    expect(await readFile(path.join(dir, nameOf('2026-12-27')), 'utf8')).toBe(enc);
  });

  it('recusa gravar backup aberto ou com nome estranho', async () => {
    await expect(writeBackupFile(dir, nameOf('2026-12-27'), '{"tables":{}}')).rejects.toThrow(/criptografado/);
    await expect(writeBackupFile(dir, 'x.json', enc)).rejects.toThrow(/inválido/);
    expect(await readdir(dir)).toEqual([]);
  });

  it('testa a pasta gravando e apagando um arquivo, e explica o erro', async () => {
    await testFolder(dir);
    expect(await readdir(dir)).toEqual([]);
    await expect(testFolder(path.join(dir, 'nao-existe'))).rejects.toThrow(/não existe/);
    expect(friendlyFsError({ code: 'EPERM' })).toMatch(/Windows não deixou/);
  });

  it('toPrune devolve só os mais velhos além do limite', () => {
    expect(toPrune([nameOf('2026-01-01'), nameOf('2026-01-03'), nameOf('2026-01-02'), 'x'], 2)).toEqual([nameOf('2026-01-01')]);
  });
});
