// Dados de exemplo (não são os do Abner): conta corrente, 3 buckets, 2 FIIs, planilha de dezembro.
const item = (id, name, vale, pagamento, extra = {}) => ({ id, name, vale, pagamento, ...extra });
const items = [
  item('fac', 'Faculdade', 300, 0, { due: 10, paid_15: true }),
  item('int', 'Internet', 0, 100, { due: 22, fixed_id: 'fx-int' }),
  item('luz', 'Luz', 0, 150, { due: 10 }),
  item('net', 'Netflix', 0, 40, { due: 5, fixed_id: 'fx-net' }),
  item('tv', 'TV', 0, 120, { due: 15, fixed_id: 'fx-tv' })
];
const buckets = [
  { id: 'acc', name: 'Conta corrente', kind: 'account', percentage: 0, rate_type: 'custom', base_rate: 0 },
  { id: 'tes', name: 'Tesouro Selic', kind: 'normal', percentage: 35, rate_type: 'selic', base_rate: 14.25 },
  { id: 'cof', name: 'Cofrinho', kind: 'normal', percentage: 45, rate_type: 'cdi', base_rate: 14.15, cdi_percentage: 100 },
  { id: 'fii', name: 'FIIs e Ações', kind: 'stocks', percentage: 20, rate_type: 'custom', base_rate: 0 }
];
const records = [
  {
    id: 'r11',
    month: '2026-11',
    planned_total: 500,
    allocations: [
      { bucket_id: 'tes', amount: 175, date: '2026-11-30' },
      { bucket_id: 'cof', amount: 225, date: '2026-11-30' }
    ]
  },
  { id: 'r12', month: '2026-12', planned_total: 500, allocations: [{ bucket_id: 'cof', amount: 225, date: '2026-12-28' }] }
];
const stocks = [
  { id: 'mx', ticker: 'MXRF11', type: 'fii', contributions: [{ id: 'c1', kind: 'buy', quantity: 30, amount: 294, date: '2026-10-05' }], dividend_months: [] },
  { id: 'ga', ticker: 'GARE11', type: 'fii', contributions: [{ id: 'c2', kind: 'buy', quantity: 20, amount: 180, date: '2026-11-05' }], dividend_months: [] }
];
const withdrawals = [
  { id: 'w1', bucket_id: 'acc', amount: 20, date: '2026-12-30', type: 'gasto', category: 'transporte', note: 'Uber' },
  { id: 'w2', bucket_id: 'acc', amount: 35, date: '2026-12-29', type: 'gasto', category: 'comer fora', note: 'Lanche' },
  { id: 'w3', bucket_id: 'cof', amount: 100, date: '2026-12-10', type: 'gasto', category: 'emergência', note: '' }
];
const bill = (it, half, left) => ({
  key: `conta-2026-12-${it.id}-${half}`,
  name: it.name,
  half,
  value: half === 15 ? it.vale : it.pagamento,
  left,
  paid: (half === 15 ? it.vale : it.pagamento) - left,
  due: it.due,
  status: left ? 'aberta' : 'paga',
  item: it
});
export const facts = {
  month: '2026-12',
  today: '2026-12-31',
  hasAccount: true,
  balance: 1520.4,
  projected: 900,
  bills: [bill(items[0], 15, 0), bill(items[1], 30, 100), bill(items[2], 30, 150), bill(items[3], 30, 40), bill(items[4], 30, 120)],
  incomes: [{ date: '2026-12-31', amount: 1800, label: 'Salário líquido' }],
  income: { net: 3000, hasVale: true, vale: 1200, valeDay: 15, payRule: 'ultimo_dia', ferias: {} },
  keepPct: 20,
  keepMin: 100,
  accountPct: 0,
  plan: {
    monthly: 500,
    actual: 225,
    missing: 275,
    rows: [
      { id: 'tes', name: 'Tesouro Selic', planned: 175, actual: 0, percentage: 35 },
      { id: 'cof', name: 'Cofrinho', planned: 225, actual: 225, percentage: 45 },
      { id: 'fii', name: 'FIIs e Ações', planned: 100, actual: 0, percentage: 20 }
    ]
  },
  invested: 1500,
  buckets: buckets.map(b => ({ id: b.id, name: b.name, kind: b.kind, percentage: b.percentage, balance: 400, gain: 5, share: 25 })),
  stocks: stocks.map(s => ({ id: s.id, ticker: s.ticker, shares: s.contributions[0].quantity })),
  categories: [{ id: 'transporte', label: 'Transporte', value: 20, pct: 36 }],
  cdi: 14.15,
  net: {
    gross: 1500,
    net: 1490,
    tax: 10,
    items: [
      { id: 'tes', name: 'Tesouro Selic', kind: 'normal', gross: 400, net: 395 },
      { id: 'cof', name: 'Cofrinho', kind: 'normal', gross: 410.2, net: 405 }
    ]
  },
  raw: {
    data: {
      buckets,
      records,
      extras: [],
      withdrawals,
      stocks,
      goals: [{ id: 'g1', name: 'Reserva', target_amount: 10000 }],
      quotes: { MXRF11: { price: 9.8 }, GARE11: { price: 9.1 } }
    },
    expenses: [
      { id: 'e11', month: '2026-11', items: items.slice(0, 4), income_15: 1200, income_30: 1800 },
      { id: 'e12', month: '2026-12', items, income_15: 1200, income_30: 1800 }
    ],
    statement: [
      { id: 'w1', source: 'withdrawal', kind: 'gasto', category: 'transporte', date: '2026-12-30', amount: -20, label: 'Uber', row: withdrawals[0] },
      { id: 'w2', source: 'withdrawal', kind: 'gasto', category: 'comer fora', date: '2026-12-29', amount: -35, label: 'Lanche', row: withdrawals[1] },
      {
        id: 's1',
        source: 'extra',
        kind: 'vale',
        date: '2026-12-15',
        amount: 1200,
        label: 'Vale',
        row: { id: 's1', amount: 1200, date: '2026-12-15', origin: { kind: 'vale', key: 'vale-2026-12' } }
      }
    ],
    accountId: 'acc',
    accountYield: 0,
    budgets: { transporte: 100 },
    market: { selic: { value: 14.25, date: '2026-12-10' }, cdi: { value: 14.15, date: '2026-12-30' }, ipca: { value: 4.4, date: '2026-11-30' } },
    points: [
      { month: '2026-11', balance: 1200 },
      { month: '2026-12', balance: 1500 }
    ],
    fixed: [
      { id: 'fx-int', name: 'Internet', pagamento: 100, start: '2026-01' },
      { id: 'fx-net', name: 'Netflix', pagamento: 40, start: '2026-01' },
      { id: 'fx-tv', name: 'TV', pagamento: 120, start: '2026-10', parcels: 10, first: '2026-10' }
    ],
    lastBackup: '2026-12-30T10:00:00.000Z',
    lastCloudBackup: null,
    retirement: { age: 30, retireAge: 60 },
    cifraSettings: { uso: {} },
    perfil: { nome: 'Abner' },
    lembretes: { contas: false },
    irCodes: {}
  }
};
