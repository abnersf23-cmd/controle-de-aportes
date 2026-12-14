import { describe, expect, it } from 'vitest';
import { aporteCapacity, simulateAporte, streak } from './aporte';

describe('quanto dá para aportar', () => {
  it('desconta o colchão e a parte que fica na conta', () => {
    // 1.464,56 previsto; colchão = máx(20% = 292,91, 150) = 292,91; sai 1.171,65; ÷ 0,9 = 1.301,83 → 1.300
    const c = aporteCapacity({ projected: 1464.56, keepPct: 20, keepMin: 150, accountPct: 10 });
    expect(c.cushion).toBe(292.91);
    expect(c.canLeave).toBe(1171.65);
    expect(c.max).toBe(1300);
  });
  it('usa o mínimo quando ele é maior e nunca passa do previsto', () => {
    expect(aporteCapacity({ projected: 300, keepPct: 20, keepMin: 150 }).cushion).toBe(150);
    expect(aporteCapacity({ projected: 100, keepPct: 20, keepMin: 150 }).max).toBe(0);
    expect(aporteCapacity({ projected: -50 }).max).toBe(0);
  });
});

describe('simulador de aporte', () => {
  const buckets = [
    { id: 'a', name: 'Reserva', percentage: 40 },
    { id: 'b', name: 'Tesouro', percentage: 50 },
    { id: 'c', name: 'Conta', percentage: 10, kind: 'account' }
  ];
  it('divide pelo plano e calcula o fim do mês', () => {
    const s = simulateAporte({ value: 500, projected: 1464.56, cushion: 292.91, accountPct: 10, buckets, invested: 8420, done: 344, plan: 460 });
    expect(s.leaves).toBe(450);
    expect(s.end).toBe(1014.56);
    expect(s.invested).toBe(8870);
    expect(s.split.map(x => x.amount)).toEqual([200, 250, 50]);
    expect(s.split[2].stays).toBe(true);
    expect(s.tone).toBe('good');
    expect(s.message).toContain('completa o plano');
  });
  it('avisa quando fura o colchão ou fica negativo', () => {
    expect(simulateAporte({ value: 1400, projected: 1464.56, cushion: 292.91, accountPct: 10, buckets }).tone).toBe('warn');
    expect(simulateAporte({ value: 2000, projected: 1464.56, cushion: 292.91, accountPct: 10, buckets }).tone).toBe('bad');
    expect(simulateAporte({ value: 0 }).tone).toBe('neutral');
  });
  it('avisa quanto falta do plano', () => {
    expect(simulateAporte({ value: 50, projected: 1000, cushion: 100, done: 100, plan: 460 }).message).toContain('faltariam');
  });
});

describe('meses seguidos aportando', () => {
  it('conta para trás e pula o mês atual sem aporte', () => {
    expect(streak({ '2026-09': 1, '2026-10': 1, '2026-11': 1 }, '2026-12')).toBe(3);
    expect(streak({ '2026-10': 1, '2026-11': 1, '2026-12': 5 }, '2026-12')).toBe(3);
    expect(streak({ '2026-10': 1, '2026-12': 5 }, '2026-12')).toBe(1);
    expect(streak({}, '2026-12')).toBe(0);
  });
});
