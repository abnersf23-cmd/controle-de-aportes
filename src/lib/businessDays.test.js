import { describe, expect, it } from 'vitest';
import { businessDaysBetween, easter, holidays, isBusinessDay, nextBusinessDay } from './businessDays';
import { bucketBalance, dollarRealBalance, effectiveRate, rateHistory, rateHistoryAfterEdit, realBalance, round } from './finance';

const d = (y, m, day) => new Date(y, m - 1, day);

describe('calendário de dias úteis', () => {
  it('Páscoa e feriados móveis de 2026', () => {
    expect(easter(2026)).toEqual(d(2026, 4, 5));
    const h = holidays(2026);
    ['2026-02-16', '2026-02-17', '2026-04-03', '2026-06-04', '2026-11-20', '2026-11-02', '2026-11-15'].forEach(k => expect(h.has(k)).toBe(true));
  });
  it('fim de semana e feriado não são dias úteis', () => {
    expect(isBusinessDay(d(2026, 11, 27))).toBe(true); // sexta
    expect(isBusinessDay(d(2026, 11, 28))).toBe(false); // sábado
    expect(isBusinessDay(d(2026, 11, 20))).toBe(false); // Consciência Negra
  });
  it('próximo dia útil e contagem no intervalo (a, b]', () => {
    expect(nextBusinessDay(d(2026, 11, 1))).toEqual(d(2026, 11, 3)); // domingo, e 02/11 é Finados
    expect(businessDaysBetween(d(2026, 11, 27), d(2026, 11, 29))).toBe(0);
    expect(businessDaysBetween(d(2026, 11, 27), d(2026, 11, 30))).toBe(1);
  });
});

describe('rendimento em dias úteis', () => {
  const picpay = { id: 'p', rate_type: 'custom', base_rate: 16.52, rate_history: [{ rate: 16.52, start_date: '2026-08-31' }] };
  const aporte = { bucket_id: 'p', date: '2026-11-27', amount: 425.08 };

  it('caso real: aporte na sexta 27/11 não rende no sábado nem no domingo', () => {
    expect(bucketBalance(picpay, [], [aporte], [], '2026-11-28').balance).toBe(425.08);
    expect(bucketBalance(picpay, [], [aporte], [], '2026-11-29').balance).toBe(425.08);
    expect(bucketBalance(picpay, [], [aporte], [], '2026-11-30').balance).toBe(round(425.08 * Math.pow(1.1652, 1 / 252)));
  });
  it('saque no sábado zera o bucket: o valor sacado não leva o rendimento da sexta', () => {
    const saque = { bucket_id: 'p', date: '2026-11-28', amount: 425.08 };
    for (const day of ['2026-11-28', '2026-11-30', '2026-12-15']) expect(bucketBalance(picpay, [], [aporte], [saque], day).balance).toBe(0);
  });
  it('saque na segunda leva o rendimento da sexta (o dinheiro ficou até a virada)', () => {
    const saque = { bucket_id: 'p', date: '2026-11-30', amount: 100 };
    const r = bucketBalance(picpay, [], [aporte], [saque], '2026-11-30');
    expect(r.balance).toBe(round(425.08 * Math.pow(1.1652, 1 / 252) - 100));
  });
  it('saque parcial: só o que sobrou continua rendendo', () => {
    const b = { rate_history: [{ rate: 14, start_date: '2026-01-01' }] };
    const c = [
      { date: '2026-11-23', amount: 1000 },
      { date: '2026-11-24', amount: -400 }
    ];
    const r = realBalance(b, c, '2026-11-25');
    const f = Math.pow(1.14, 1 / 252);
    expect(r.balance).toBe(round(1000 * f * f - 400 * f));
  });
  it('aporte no sábado só começa a render depois do primeiro dia útil', () => {
    const b = { rate_history: [{ rate: 14, start_date: '2026-01-01' }] };
    const c = [{ date: '2026-11-28', amount: 1000 }];
    expect(realBalance(b, c, '2026-11-30').balance).toBe(1000); // segunda: ainda não rendeu
    expect(realBalance(b, c, '2026-12-01').balance).toBe(round(1000 * Math.pow(1.14, 1 / 252)));
  });
  it('um ano de dias úteis rende exatamente a taxa anual', () => {
    const b = { rate_history: [{ rate: 14, start_date: '2020-01-01' }] };
    // 2027-01-04 (seg) até 2028-01-03 (seg): o fator é (1,14)^(dias úteis/252)
    const r = realBalance(b, [{ date: '2027-01-04', amount: 1000 }], '2028-01-03');
    const n = businessDaysBetween(d(2027, 1, 4), d(2028, 1, 3));
    expect(r.balance).toBe(round(1000 * Math.pow(1.14, n / 252)));
    expect(Math.abs(n - 252)).toBeLessThan(5);
  });
  it('virada de mês e troca de taxa: cada dia útil usa a taxa do dia anterior', () => {
    const b = {
      rate_history: [
        { rate: 14, start_date: '2026-01-01' },
        { rate: 12, start_date: '2026-12-01' }
      ]
    };
    // 30/11 (seg) → 02/12 (qua): crédito de 01/12 com 14% (taxa de 30/11), de 02/12 com 12%
    const r = realBalance(b, [{ date: '2026-11-30', amount: 1000 }], '2026-12-02');
    expect(r.balance).toBe(round(1000 * Math.pow(1.14, 1 / 252) * Math.pow(1.12, 1 / 252)));
  });
});

describe('dólar continua em dias corridos', () => {
  it('rende também no fim de semana, com a taxa efetiva', () => {
    const b = { rate_type: 'fed', rate_history: [{ rate: 3.65, start_date: '2026-01-01' }] };
    const r = dollarRealBalance(b, [{ date: '2026-11-27', amount: 500, dollar_rate: 5 }], 5, '2026-11-29');
    expect(r.usdBalance).toBe(round(100 * Math.pow(1.0365, 2 / 365)));
  });
  it('dá para trocar para dias úteis no bucket', () => {
    const b = { rate_type: 'fed', day_count: 'business', rate_history: [{ rate: 3.65, start_date: '2026-01-01' }] };
    const r = dollarRealBalance(b, [{ date: '2026-11-27', amount: 500, dollar_rate: 5 }], 5, '2026-11-29');
    expect(r.usdBalance).toBe(100);
  });
});

describe('% do CDI antigo no histórico', () => {
  const bucket = {
    rate_type: 'cdi',
    base_rate: 13.65,
    cdi_percentage: 121,
    rate_history: [
      { rate: 16.82, start_date: '2026-08-31' },
      { rate: 16.52, start_date: '2026-10-29' }
    ]
  };
  it('linhas gravadas como CDI × % são recalculadas pelo fator diário', () => {
    const h = rateHistory(bucket);
    expect(h.map(x => x.rate)).toEqual([effectiveRate({ ...bucket, base_rate: 13.9 }), 16.74]);
  });
  it('linhas novas (cdi_daily) ficam como estão, e editar sem mudar a taxa não cria linha', () => {
    const b = { ...bucket, rate_history: [{ rate: 16.74, start_date: '2026-10-29', cdi_daily: true }] };
    expect(rateHistory(b)[0].rate).toBe(16.74);
    expect(rateHistoryAfterEdit(b, { base_rate: 13.65 }, '2026-11-30')).toBeNull();
    expect(rateHistoryAfterEdit(b, { base_rate: 14.15 }, '2026-11-30').at(-1)).toMatchObject({ start_date: '2026-11-30', cdi_daily: true });
  });
});
