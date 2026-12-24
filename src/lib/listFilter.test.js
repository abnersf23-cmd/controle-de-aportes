import { describe, expect, it } from 'vitest';
import { filterList, periodStart } from './listFilter';

const items = [
  { date: '2026-12-20', type: 'saque', note: 'Mãe' },
  { date: '2026-11-02', type: 'avulso', note: 'aporte extra' },
  { date: '2025-10-01', type: 'mensal', note: '' }
];
const get = { getDate: i => i.date, getText: i => `${i.type} ${i.note}`, getType: i => i.type };
const today = new Date(2026, 11, 24);

describe('filtro das listas', () => {
  it('início de cada período', () => {
    expect(periodStart('mes', today)).toBe('2026-12-01');
    expect(periodStart('3m', today)).toBe('2026-10-01');
    expect(periodStart('12m', today)).toBe('2026-01-01');
    expect(periodStart('tudo', today)).toBe('');
  });
  it('filtra por tipo, período e texto (sem acento e sem maiúscula)', () => {
    expect(filterList(items, { type: 'saque', today }, get)).toHaveLength(1);
    expect(filterList(items, { period: '3m', today }, get)).toHaveLength(2);
    expect(filterList(items, { query: 'MAE', today }, get)[0].note).toBe('Mãe');
    expect(filterList(items, { today }, get)).toHaveLength(3);
  });
});
