import { describe, expect, it } from 'vitest';
import { businessDaysBetween } from './businessDays';
import { bucketBalance, cycleBalance, realBalance } from './finance';

// Conta PicPay: 102% do CDI, só rende o que fica 30 dias parado.
const conta = { id: 'cc', rate_type: 'custom', day_count: 'cycle30', rate_history: [{ rate: 14, start_date: '2026-01-01' }] };
const fator = (a, b) => Math.pow(1.14, businessDaysBetween(a, b) / 252);
const trunc = v => Math.floor(v * 100) / 100;

describe('cycleBalance (rende só após 30 dias parado)', () => {
  // 01/12/2026 (terça) + 30 dias = 31/12; crédito no dia útil seguinte: 04/01/2027 (01/01 é feriado).
  const rendimento = trunc(1000 * (fator(new Date(2026, 11, 1), new Date(2026, 11, 31)) - 1));

  it('não rende nada antes de completar 30 dias', () => {
    const c = [{ date: '2026-12-01', amount: 1000 }];
    expect(cycleBalance(conta, c, '2026-12-30').balance).toBe(1000);
    expect(cycleBalance(conta, c, '2026-12-31')).toMatchObject({ balance: 1000, yield: 0, pending: rendimento });
  });

  it('credita no dia útil seguinte ao 30º dia, truncado no centavo', () => {
    const c = [{ date: '2026-12-01', amount: 1000 }];
    expect(rendimento).toBeGreaterThan(10);
    expect(cycleBalance(conta, c, '2027-01-01').balance).toBe(1000);
    expect(cycleBalance(conta, c, '2027-01-04')).toMatchObject({ balance: 1000 + rendimento, yield: rendimento, pending: 0 });
  });

  it('dinheiro gasto antes de 30 dias não rende', () => {
    const c = [
      { date: '2026-12-01', amount: 1000 },
      { date: '2026-12-10', amount: -1000 }
    ];
    expect(cycleBalance(conta, c, '2027-02-01').balance).toBe(0);
  });

  it('saque parcial: só o que ficou rende', () => {
    const c = [
      { date: '2026-12-01', amount: 1000 },
      { date: '2026-12-10', amount: -400 }
    ];
    const y = trunc(600 * (fator(new Date(2026, 11, 1), new Date(2026, 11, 31)) - 1));
    expect(cycleBalance(conta, c, '2027-01-04')).toMatchObject({ balance: 600 + y, yield: y });
  });

  it('saque tira primeiro o dinheiro mais antigo', () => {
    const c = [
      { date: '2026-12-01', amount: 500 },
      { date: '2026-12-11', amount: 500 },
      { date: '2026-12-21', amount: -500 }
    ];
    // Sobra o lote de 11/12, que fecha o ciclo em 10/01/2027 (domingo) e é creditado em 11/01.
    const y = trunc(500 * (fator(new Date(2026, 11, 11), new Date(2027, 0, 10)) - 1));
    expect(cycleBalance(conta, c, '2027-01-08').balance).toBe(500);
    expect(cycleBalance(conta, c, '2027-01-11')).toMatchObject({ balance: 500 + y, yield: y });
  });

  it('dinheiro parado continua rendendo em ciclos seguidos', () => {
    const c = [{ date: '2026-12-01', amount: 1000 }];
    const r = cycleBalance(conta, c, '2027-03-01');
    expect(r.yield).toBeGreaterThan(2 * rendimento * 0.9);
  });

  it('realBalance e bucketBalance usam o ciclo quando o bucket está nesse modo', () => {
    const c = [{ date: '2026-12-01', amount: 1000 }];
    expect(realBalance(conta, c, '2027-01-04').balance).toBe(1000 + rendimento);
    expect(bucketBalance(conta, [], [{ bucket_id: 'cc', date: '2026-12-01', amount: 1000 }], [], '2026-12-20').balance).toBe(1000);
  });
});
