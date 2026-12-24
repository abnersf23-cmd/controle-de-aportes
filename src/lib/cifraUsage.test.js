import { describe, expect, it } from 'vitest';
import { CIFRA_DEFAULTS, addUsage, canUseAI, monthUsage } from './cifraUsage';

describe('teto da IA', () => {
  it('desligada por padrão, teto de US$ 4', () => {
    expect(CIFRA_DEFAULTS.tetoUsd).toBe(4);
    expect(canUseAI(CIFRA_DEFAULTS, '2026-12')).toEqual({ ok: false, reason: 'off' });
  });
  it('para antes de passar do teto', () => {
    const s = { ...CIFRA_DEFAULTS, ia: true, uso: { '2026-12': { n: 50, usd: 3.9 } } };
    expect(canUseAI(s, '2026-12')).toEqual({ ok: false, reason: 'teto' });
    expect(canUseAI(s, '2027-01').ok).toBe(true);
  });
  it('soma o gasto do mês e guarda só 12 meses', () => {
    let uso = {};
    for (let m = 1; m <= 13; m++)
      uso = addUsage({ uso }, `2026-${String(m).padStart(2, '0')}`.replace('2026-13', '2027-01'), { usd: 0.03, input: 100, output: 50 });
    expect(Object.keys(uso)).toHaveLength(12);
    uso = addUsage({ uso }, '2027-01', { usd: 0.02 });
    expect(monthUsage({ uso }, '2027-01')).toMatchObject({ n: 2, usd: 0.05, input: 100, output: 50 });
  });
});
