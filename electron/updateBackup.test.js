import { describe, expect, it } from 'vitest';
import { backupFileName, filesToPrune, validBackup } from './updateBackup.js';

describe('backup antes de atualizar', () => {
  it('nome do arquivo tem data, hora e as duas versões', () => {
    expect(backupFileName('1.0.0', '1.1.12', new Date(2026, 11, 24, 18, 5, 9))).toBe('backup-antes-de-atualizar_2026-12-24_180509_v1.0.0-para-v1.1.12.json');
    expect(backupFileName('1.0.0', '../x', new Date(2026, 0, 1))).not.toContain('/');
  });
  it('mantém só os 10 mais novos', () => {
    const names = Array.from({ length: 12 }, (_, i) => `backup-antes-de-atualizar_2026-12-${String(i + 10)}_000000_v1-para-v2.json`);
    expect(filesToPrune([...names, 'outro.json'])).toEqual(names.slice(0, 2));
    expect(filesToPrune(names.slice(0, 3))).toEqual([]);
  });
  it('só aceita backup do app', () => {
    expect(validBackup(JSON.stringify({ format: 'controle-aportes-backup', data: {}, settings: [] }))).toBe(true);
    expect(validBackup('{"format":"outro"}')).toBe(false);
    expect(validBackup('não é json')).toBe(false);
  });
});
