// Testes das funções novas do PR do Início limpo: próximos 7 dias, provento lançado à mão,
// ajudante do IR, retrospectiva e lembretes.
import { describe, expect, it } from 'vitest';
import { dayTag, nextDays } from './nextDays';
import { proventosCalendar, receivedEntry, reinvestHint } from './proventos';
import { irCsv, irReport, suggestCode } from './ir';
import { reviewYear, yearReview } from './retro';
import { checkedInMonth, dueReminders, pruneSent } from './reminders';

describe('Próximos 7 dias', () => {
  const today = '2026-12-29';
  const months = [
    {
      month: '2026-12',
      incomes: [{ key: 's', label: 'Salário', date: '2026-12-28', amount: 3000 }],
      bills: [
        { key: 'a', name: 'Internet', due: 29, left: 99.9, paid: 0, status: 'hoje' },
        { key: 'b', name: 'Luz', due: 20, left: 80, paid: 0, status: 'atrasada' },
        { key: 'c', name: 'Água', due: 30, left: 0, paid: 50, status: 'paga' }
      ]
    },
    {
      month: '2027-01',
      incomes: [],
      bills: [
        { key: 'd', name: 'Academia', due: 4, left: 89.9, paid: 0, status: 'aberta' },
        { key: 'e', name: 'Aluguel', due: 10, left: 900, paid: 0, status: 'aberta' }
      ]
    }
  ];
  it('junta o mês atual com o próximo e põe a atrasada primeiro', () => {
    const list = nextDays({ today, months });
    expect(list.map(i => i.label)).toEqual(['Luz', 'Internet', 'Academia']);
    expect(list[0]).toMatchObject({ kind: 'atrasada', date: today, amount: -80 });
    expect(list[2]).toMatchObject({ date: '2027-01-04', kind: 'vence' });
  });
  it('entrada de ontem não aparece; a de amanhã sim', () => {
    const list = nextDays({ today, months: [{ month: '2026-12', incomes: [{ label: 'Vale', date: '2026-12-30', amount: 500 }], bills: [] }] });
    expect(list).toEqual([expect.objectContaining({ label: 'Vale', kind: 'entra', amount: 500 })]);
    expect(nextDays({ today, months: [months[0]] }).some(i => i.label === 'Salário')).toBe(false);
  });
  it('rótulo do dia', () => {
    expect(dayTag('2026-12-29', today)).toBe('Hoje');
    expect(dayTag('2026-12-30', today)).toBe('Amanhã');
    expect(dayTag('2027-01-04', today)).toBe('04/01');
  });
});

describe('Recebi provento', () => {
  const fii = {
    ticker: 'MXRF11',
    type: 'fii',
    contributions: [{ kind: 'buy', quantity: 100, amount: 1000, date: '2026-06-01' }],
    received: [receivedEntry({ id: 'r1', date: '2026-12-15', perShare: 0.09, shares: 100 })]
  };
  const quotes = { MXRF11: { dividends: [{ date: '2026-12-01', amount: 0.1 }] } };
  it('o lançado à mão substitui a estimativa do Yahoo no mês', () => {
    const dez = proventosCalendar([fii], quotes, { now: new Date(2026, 11, 20) }).find(m => m.month === '2026-12');
    expect(dez.items).toHaveLength(1);
    expect(dez.items[0]).toMatchObject({ value: 9, status: 'recebido', manual: true });
  });
  it('sugere quantas cotas o provento compra', () => {
    expect(reinvestHint(9, 9.68, 7.4)).toEqual({ total: 16.4, price: 9.68, shares: 1, cost: 9.68, left: 6.72 });
    expect(reinvestHint(0, 9.68)).toBeNull();
  });
});

describe('Ajudante do IR', () => {
  const data = {
    buckets: [
      { id: 'acc', kind: 'account', name: 'Caixa', base_rate: 0 },
      { id: 'tes', name: 'Tesouro Selic', base_rate: 0 },
      { id: 'vazio', name: 'Cofrinho velho', base_rate: 0 },
      { id: 'fiis', kind: 'stocks', name: 'FIIs' }
    ],
    records: [],
    extras: [
      { id: 'e1', bucket_id: 'tes', amount: 1000, date: '2025-06-10' },
      { id: 'e2', bucket_id: 'tes', amount: 500, date: '2026-03-10' },
      { id: 'e3', bucket_id: 'acc', amount: 300, date: '2026-12-01' }
    ],
    withdrawals: [],
    stocks: [
      {
        id: 's1',
        ticker: 'MXRF11',
        type: 'fii',
        contributions: [
          { kind: 'buy', quantity: 50, amount: 500, date: '2025-05-01' },
          { kind: 'buy', quantity: 50, amount: 480, date: '2026-05-01' }
        ],
        received: [{ id: 'r', date: '2026-12-15', amount: 9 }]
      }
    ]
  };
  const r = irReport(data, 2026, { now: new Date(2027, 2, 1) });
  it('saldo em 31/12 dos dois anos, FII pelo custo, bucket zerado fica fora', () => {
    const tes = r.bens.find(b => b.id === 'tes');
    expect(tes).toMatchObject({ code: '04-02', start: 1000, end: 1500 });
    expect(r.bens.find(b => b.id === 's1')).toMatchObject({ code: '07-03', start: 500, end: 980 });
    expect(r.bens.find(b => b.id === 's1').text).toContain('100 cotas do FII MXRF11');
    expect(r.bens.find(b => b.id === 'acc')).toMatchObject({ code: '06-01', start: 0, end: 300 });
    expect(r.bens.some(b => b.id === 'vazio')).toBe(false);
  });
  it('provento do FII vai para Rendimentos isentos', () => {
    expect(r.rendimentos).toEqual([expect.objectContaining({ ficha: 'Rendimentos isentos', value: 9 })]);
  });
  it('código escolhido na tela vence o sugerido; CSV com ponto e vírgula', () => {
    const r2 = irReport(data, 2026, { codes: { tes: '04-01' }, now: new Date(2027, 2, 1) });
    expect(r2.bens.find(b => b.id === 'tes').code).toBe('04-01');
    const csv = irCsv(r2);
    expect(csv).toContain('"04-01";"Tesouro Selic";"1.000,00";"1.500,00"');
    expect(suggestCode({ stock: { type: 'acao' } })).toBe('03-01');
  });
});

describe('Retrospectiva', () => {
  const ev = (month, amount, asset = 'b') => ({ month, date: `${month}-10`, amount, asset });
  const points = [
    { month: '2025-12', balance: 300, flow: 300, events: [ev('2025-12', 300)] },
    ...Array.from({ length: 12 }, (_, i) => {
      const m = `2026-${String(i + 1).padStart(2, '0')}`;
      const evs = i === 0 ? [] : [ev(m, 600), ev(m, 3000, 'acc')];
      return { month: m, balance: 300 + i * 650, flow: i === 0 ? 0 : 600, events: evs };
    })
  ];
  const expenses = [
    {
      month: '2026-03',
      items: [
        { name: 'Luz', pagamento: 100 },
        { name: 'Mãe', pagamento: 300, category: 'familia' }
      ]
    }
  ];
  const quick = [{ date: '2026-04-02', amount: 50, category: 'lazer' }];
  const r = yearReview({ year: 2026, points, accountId: 'acc', expenses, quick, reserve: { start: 100, end: 2000 }, now: new Date(2026, 11, 30) });
  it('soma os aportes sem contar a conta corrente e conta os meses seguidos', () => {
    expect(r.total).toBe(6600);
    expect(r.monthsWith).toBe(11);
    expect(r.streak).toMatchObject({ best: 11, from: '2026-02' });
  });
  it('rendeu = saldo final − inicial − dinheiro novo', () => {
    expect(r.start).toBe(300);
    expect(r.end).toBe(300 + 11 * 650);
    expect(r.earned).toBe(7450 - 300 - 6600);
  });
  it('maior gasto por categoria junta planilha e gastos rápidos', () => {
    expect(r.topCategory).toMatchObject({ id: 'familia', value: 300 });
    expect(r.categories.find(c => c.id === 'rapido:lazer')).toMatchObject({ label: 'Lazer', value: 50 });
    expect(r.reserve.growth).toBe(1900);
  });
  it('em janeiro a tela abre no ano que fechou', () => {
    expect(reviewYear(new Date(2027, 0, 5))).toBe(2026);
    expect(reviewYear(new Date(2026, 11, 30))).toBe(2026);
  });
});

describe('Lembretes', () => {
  const months = [
    {
      month: '2026-12',
      bills: [
        { name: 'Internet', due: 29, left: 99.9 },
        { name: 'Celular', due: 30, left: 55 },
        { name: 'Luz', due: 10, left: 80 }
      ],
      incomes: [{ key: 's', label: 'Salário', date: '2026-12-29', amount: 3000 }]
    }
  ];
  it('nada antes do horário escolhido', () => {
    expect(dueReminders({ months, now: new Date(2026, 11, 29, 8, 0) })).toEqual([]);
  });
  it('conta de hoje, atrasada e salário; véspera só se ligar', () => {
    const list = dueReminders({ months, now: new Date(2026, 11, 29, 9, 5) });
    expect(list.map(r => r.title)).toEqual(['Internet vence hoje', 'Luz está atrasada', 'Salário cai hoje']);
    const withEve = dueReminders({ months, settings: { vespera: true }, now: new Date(2026, 11, 29, 9, 5) });
    expect(withEve.some(r => r.title === 'Celular vence amanhã')).toBe(true);
  });
  it('não repete o que já foi enviado e lembra da conferência até o dia 5', () => {
    const now = new Date(2027, 0, 2, 10, 0);
    const first = dueReminders({ months: [], now });
    expect(first.map(r => r.key)).toEqual(['conferencia-2027-01']);
    expect(dueReminders({ months: [], now, sent: { 'conferencia-2027-01': '2027-01-01' } })).toEqual([]);
    expect(dueReminders({ months: [], now, checkedThisMonth: true })).toEqual([]);
    expect(checkedInMonth([{ bank_checks: [{ date: '2027-01-02' }] }], '2027-01')).toBe(true);
  });
  it('limpa enviados antigos', () => {
    expect(pruneSent({ a: '2026-10-01', b: '2026-12-20' }, new Date(2026, 11, 29))).toEqual({ b: '2026-12-20' });
  });
});
