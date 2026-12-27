import { describe, expect, it } from 'vitest';
import { passiveGoal, passiveIncome, payMonth, proventosCalendar } from './proventos';

const fii = {
  ticker: 'MXRF11',
  type: 'fii',
  color: '#3B82F6',
  dividend_months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  contributions: [{ kind: 'buy', quantity: 100, amount: 1000, date: '2025-06-01' }]
};
const acao = {
  ticker: 'ITSA4',
  type: 'acao',
  color: '#EC4899',
  dividend_months: [3],
  contributions: [{ kind: 'buy', quantity: 10, amount: 100, date: '2025-06-01' }]
};
const months = (from, n, amount) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(2025, from - 1 + i, 28);
    return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-28`, amount };
  });
const quotes = { MXRF11: { dividends: months(1, 12, 0.1) }, ITSA4: { dividends: [{ date: '2025-03-10', amount: 0.5 }] } };
const now = new Date(2025, 11, 10); // 10/12/2025

describe('Proventos', () => {
  it('FII cai no mês seguinte à data-com; ação no mesmo mês', () => {
    expect(payMonth(fii, '2025-11-28')).toBe('2025-12');
    expect(payMonth(acao, '2025-03-10')).toBe('2025-03');
  });
  it('renda passiva = média dos últimos 12 meses com as cotas de hoje', () => {
    const p = passiveIncome([fii, acao], quotes, now);
    // MXRF11: 11 datas-com até hoje (a de 28/12 ainda não chegou): 100 × 0,10 × 11 ÷ 12 = 9,17
    // ITSA4: 10 cotas × 0,50 ÷ 12 = 0,42 → 9,59
    expect(p.monthly).toBe(9.59);
    expect(p.cost).toBe(1100);
  });
  it('calendário: garantido (data-com passou) e previsto pelo mesmo mês do ano passado', () => {
    const cal = proventosCalendar([fii], quotes, { now, back: 1, ahead: 3 });
    expect(cal.map(m => m.month)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    const dez = cal.find(m => m.month === '2025-12');
    expect(dez.items[0]).toMatchObject({ status: 'garantido', value: 10 });
    const jan = cal.find(m => m.month === '2026-01');
    expect(jan.items[0]).toMatchObject({ status: 'previsto', value: 10 });
    expect(cal.find(m => m.month === '2025-11').items[0]).toMatchObject({ status: 'recebido' });
  });
  it('sem cotas não prevê nada', () => {
    const cal = proventosCalendar([{ ...fii, contributions: [] }], quotes, { now, back: 0, ahead: 2 });
    expect(cal.every(m => m.total === 0)).toBe(true);
  });
});

describe('Meta "renda passiva cobre X"', () => {
  it('cobertura, quanto falta investir e data', () => {
    const g = passiveGoal({ income: 10, cost: 1000, target: 45, monthlyIn: 100, now });
    expect(g.covered).toBeCloseTo(22.22, 1);
    expect(g.missingIncome).toBe(35);
    expect(g.extraNeeded).toBe(3500); // 35 ÷ 1% ao mês
    expect(g.months).toBeGreaterThan(0);
    expect(g.date).toBeInstanceOf(Date);
  });
  it('meta batida', () => {
    expect(passiveGoal({ income: 50, cost: 5000, target: 45 })).toMatchObject({ reached: true, covered: 100 });
  });
  it('sem meta devolve null', () => {
    expect(passiveGoal({ income: 10, cost: 100, target: 0 })).toBeNull();
  });
});
