// Testes das correções do check-up de 29/12/2026 (bugs e inconsistências entre telas).
import { describe, expect, it } from 'vitest';
import { idleLots, withPlanIncome, billKey } from './account';
import { cycleBalance, goalProjection, projectionData, stockDividendsReceived } from './finance';
import { payMonth, proventosCalendar } from './proventos';
import { goalCurrent, goalGrossRate, goalsPanel, investedMonthly } from './goals';
import { defaultReserveIds } from './reserve';
import { monthClosing } from './closing';
import { sheetTotals } from './sheet';
import { monthLeftover } from './assistant';

const plan = { net: 3000, hasVale: true, vale: 1200, valeDay: 15, payRule: 'ultimo_dia', payDates: {}, skipped: [] };

describe('entrada vazia na planilha usa o salário da conta corrente', () => {
  const rec = { month: '2027-01', income_15: '', income_30: '', items: [{ id: 'a', name: 'Aluguel', vale: 500, pagamento: 800 }] };
  it('preenche só os campos vazios com o plano', () => {
    const r = withPlanIncome(rec, plan, '2026-12-01');
    expect([r.income_15, r.income_30]).toEqual([1200, 3000]);
    expect(sheetTotals(r).leftover).toBe(2900);
    expect(monthLeftover(r)).toBe(2900);
    const typed = withPlanIncome({ ...rec, income_30: 3500 }, plan, '2026-12-01');
    expect([typed.income_15, typed.income_30]).toEqual([1200, 3500]);
  });
  it('sem salário cadastrado ou antes da conta corrente, fica como está', () => {
    expect(withPlanIncome(rec, { net: 0, hasVale: false }, '2026-12-01')).toBe(rec);
    expect(withPlanIncome(rec, plan, '2027-02-10')).toBe(rec);
    expect(withPlanIncome(rec, plan, null)).toBe(rec);
  });
  it('respeita entrada apagada de propósito e a data de ativação', () => {
    const skip = withPlanIncome(rec, { ...plan, skipped: ['vale-2027-01'] }, '2026-12-01');
    expect([skip.income_15, skip.income_30]).toEqual([0, 3000]);
    const late = withPlanIncome(rec, plan, '2027-01-20');
    expect([late.income_15, late.income_30]).toEqual([0, 3000]);
  });
  it('o Fechamento usa a mesma entrada', () => {
    const acc = { id: 'acc', kind: 'account', name: 'Caixa', account_since: '2026-12-01' };
    const c = monthClosing({ month: '2027-01', expenses: [rec], buckets: [acc], incomePlan: plan, now: new Date(2027, 0, 20) });
    expect(c.sheet.income).toBe(4200);
    expect(c.sheet.leftover).toBe(2900);
  });
});

describe('Fechamento: falta pagar desconta o pagamento parcial', () => {
  it('parcial pela conta corrente abate', () => {
    const acc = { id: 'acc', kind: 'account', name: 'Caixa', percentage: 0 };
    const rec = { month: '2027-01', income_15: 1000, income_30: 2000, items: [{ id: 'a', name: 'Luz', vale: 0, pagamento: 300 }] };
    const w = [{ id: 'w1', bucket_id: 'acc', amount: 100, date: '2027-01-10', origin: { kind: 'conta', key: billKey('2027-01', 'a', 30) } }];
    const c = monthClosing({ month: '2027-01', expenses: [rec], buckets: [acc], withdrawals: w, now: new Date(2027, 0, 20) });
    expect(c.sheet.unpaid).toBe(200);
  });
});

describe('proventos: a data do Yahoo é a data EX', () => {
  const fii = { ticker: 'MXRF11', type: 'fii', contributions: [{ date: '2026-11-03', quantity: 10, amount: 95 }] };
  const ev = [{ date: '2026-11-03', amount: 0.1 }];
  it('compra feita na data ex não recebe; a de antes recebe', () => {
    expect(stockDividendsReceived(fii, ev)).toBe(0);
    expect(stockDividendsReceived({ ...fii, contributions: [{ date: '2026-10-30', quantity: 10, amount: 95 }] }, ev)).toBe(1);
  });
  it('FII com data ex até o dia 20 paga no mesmo mês; depois, no seguinte', () => {
    expect(payMonth(fii, '2026-11-03')).toBe('2026-11');
    expect(payMonth(fii, '2026-11-24')).toBe('2026-12');
    expect(payMonth({ type: 'acao' }, '2026-11-24')).toBe('2026-11');
  });
  it('calendário põe o MXRF11 no mês do pagamento', () => {
    const st = { ...fii, contributions: [{ date: '2026-10-01', quantity: 10, amount: 95 }] };
    const cal = proventosCalendar([st], { MXRF11: { dividends: ev } }, { now: new Date(2026, 11, 29) });
    expect(cal.find(m => m.month === '2026-11').received).toBe(1);
    expect(cal.find(m => m.month === '2026-12').received).toBe(0);
  });
});

describe('30 dias parado: a lista e o saldo creditam no mesmo dia', () => {
  const bucket = { id: 'c', rate_type: 'custom', base_rate: 15, day_count: 'cycle30', rate_history: [{ rate: 15, start_date: '2026-01-01' }] };
  it('crédito no dia útil seguinte ao 30º dia', () => {
    const lots = idleLots([{ date: '2026-11-02', amount: 1000 }], '2026-12-02');
    expect(lots[0].credit).toBe('2026-12-03');
    expect(cycleBalance(bucket, [{ date: '2026-11-02', amount: 1000 }], '2026-12-02').yield).toBe(0);
    expect(cycleBalance(bucket, [{ date: '2026-11-02', amount: 1000 }], '2026-12-03').yield).toBeGreaterThan(0);
  });
  it('depois do 1º crédito mostra o próximo ciclo', () => {
    expect(idleLots([{ date: '2026-11-02', amount: 1000 }], '2026-12-10')[0].credit).toBe('2027-01-04');
  });
});

describe('um só cálculo de meta', () => {
  const buckets = [
    { id: 'acc', kind: 'account', name: 'Caixa', percentage: 20, base_rate: 0 },
    { id: 'pic', name: 'PicPay', percentage: 50, base_rate: 14 },
    { id: 'fii', kind: 'stocks', name: 'FIIs', percentage: 30, base_rate: 0 }
  ];
  it('a parte da conta corrente não entra no aporte da meta', () => {
    expect(investedMonthly(buckets, 600)).toBe(480);
  });
  it('taxa sem a conta corrente e com o retorno esperado de FIIs', () => {
    expect(goalGrossRate(buckets, 12)).toBeCloseTo((14 * 50 + 12 * 30) / 80, 6);
  });
  it('bruto x líquido', () => {
    const net = { net: 900 };
    expect(goalCurrent('bruto', { invested: 1000, net })).toBe(1000);
    expect(goalCurrent('liquido', { invested: 1000, net })).toBe(900);
    const b = goalsPanel({ current: 1000, monthly: 600, buckets, basis: 'bruto', stockReturn: 12 });
    const l = goalsPanel({ current: 900, monthly: 600, buckets, basis: 'liquido', stockReturn: 12 });
    expect(b.rate).toBeGreaterThan(l.rate);
    expect(l.netRate).toBe(b.netRate);
    expect(b.monthly).toBe(480);
  });
  it('gráfico da Projeção e "quando chego" batem no mesmo mês', () => {
    const inv = buckets.filter(x => x.kind !== 'account');
    const rows = projectionData(inv, 1000, 60, { start: { pic: 5000 } });
    const months = goalProjection(5000, 800, goalGrossRate(buckets, 0), 10000);
    const first = rows.findIndex(r => r.Total >= 10000) + 1;
    expect(Math.abs(first - months)).toBeLessThanOrEqual(1);
  });
});

describe('reserva de emergência sem a conta corrente', () => {
  it('a conta (que continua com o nome Caixa) fica de fora', () => {
    const ids = defaultReserveIds([
      { id: 'acc', kind: 'account', name: 'Caixa' },
      { id: 'pic', name: 'Cofrinho PicPay' },
      { id: 'sel', name: 'Tesouro Selic' }
    ]);
    expect(ids).toEqual(['pic']);
  });
});
