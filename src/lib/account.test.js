import { describe, expect, it } from 'vitest';
import {
  dailyBalance,
  filterStatement,
  paginate,
  idleLots,
  accountStatement,
  billKey,
  billStatus,
  calendarDays,
  monthBills,
  monthFlow,
  payDate,
  valeDate,
  pendingCredits,
  projectedEnd,
  scheduledIncomes,
  suggestAccount,
  INCOME_DEFAULTS,
  halfDue,
  loosePairs,
  STATEMENT_TYPES,
  lastDayPay,
  salaryDate
} from './account';

const plan = { net: 2100, hasVale: true, vale: 1400, valeDay: 15, payRule: 'fim_mes' };

describe('datas do salário', () => {
  it('fim do mês é dia 30, ou o último dia em fevereiro', () => {
    expect(payDate('2026-12')).toBe('2026-12-30'); // quarta
    expect(payDate('2027-04')).toBe('2027-04-30'); // sexta
    expect(payDate('2026-02')).toBe('2026-02-27'); // fevereiro: último dia (28/02/2026 é sábado → sexta 27)
  });
  it('vale no fim de semana ou feriado também entra no dia útil anterior', () => {
    expect(valeDate('2026-12')).toBe('2026-12-15'); // terça
    expect(valeDate('2027-05')).toBe('2027-05-14'); // 15/05 é sábado → sexta 14
    expect(valeDate('2027-08')).toBe('2027-08-13'); // 15/08 é domingo → sexta 13
    expect(valeDate('2026-11')).toBe('2026-11-13'); // 15/11 é domingo e feriado → sexta 13
    expect(valeDate('2026-12', 20)).toBe('2026-12-18'); // dia 20 combinado, cai no domingo → sexta 18
  });
  it('dia 30 em feriado também volta para o dia útil anterior', () => {
    expect(payDate('2028-02')).toBe('2028-02-25'); // 28 e 29/02/2028 são Carnaval → sexta 25
  });
  it('dia 30 no fim de semana: entra no dia útil ANTERIOR, nunca na segunda', () => {
    expect(payDate('2026-05')).toBe('2026-05-29'); // 30/05 é sábado → sexta 29
    expect(payDate('2026-08')).toBe('2026-08-28'); // 30/08 é domingo → sexta 28
    expect(payDate('2027-01')).toBe('2027-01-29'); // 30/01 é sábado → sexta 29
    expect(payDate('2027-02')).toBe('2027-02-26'); // 28/02 é domingo → sexta 26
  });
  it('5º dia útil pula fim de semana e feriado', () => {
    expect(payDate('2026-12', 'quinto_dia_util')).toBe('2026-12-07'); // 1/12 é terça
    expect(payDate('2027-01', 'quinto_dia_util')).toBe('2027-01-08'); // 1/1 é feriado
  });
});

describe('entradas programadas', () => {
  it('usa o plano quando o mês não tem valor', () => {
    expect(scheduledIncomes('2026-12', plan).map(i => [i.key, i.date, i.amount])).toEqual([
      ['vale-2026-12', '2026-12-15', 1400],
      ['salario-2026-12', '2026-12-30', 2100]
    ]);
  });
  it('mês atípico: o valor da planilha manda só naquele mês', () => {
    expect(scheduledIncomes('2026-12', plan, { income_30: 3150 })[1].amount).toBe(3150);
    expect(scheduledIncomes('2027-01', plan, { income_30: 0 })[1].amount).toBe(2100);
  });
  it('sem vale, só o salário', () => {
    expect(scheduledIncomes('2026-12', { ...plan, hasVale: false })).toHaveLength(1);
  });
});

describe('lançamento automático', () => {
  it('lança só o que já venceu desde a ativação, uma vez só', () => {
    const r = pendingCredits({ plan, since: '2026-12-07', today: '2026-12-20', expenses: [], existing: [] });
    expect(r.create.map(c => c.key)).toEqual(['vale-2026-12']);
    const again = pendingCredits({ plan, since: '2026-12-07', today: '2026-12-20', existing: [{ id: 'x', amount: 1400, origin: { key: 'vale-2026-12' } }] });
    expect(again.create).toEqual([]);
  });
  it('app fechado por dias: lança com a data certa ao abrir', () => {
    const r = pendingCredits({ plan, since: '2026-12-07', today: '2027-01-03', existing: [] });
    expect(r.create.map(c => c.date)).toEqual(['2026-12-15', '2026-12-30']);
  });
  it('não lança antes da ativação nem o que você apagou', () => {
    const r = pendingCredits({ plan: { ...plan, skipped: ['vale-2026-12'] }, since: '2026-12-20', today: '2026-12-31', existing: [] });
    expect(r.create.map(c => c.key)).toEqual(['salario-2026-12']);
  });
  it('corrigiu o mês depois: atualiza o valor', () => {
    const r = pendingCredits({
      plan,
      since: '2026-12-01',
      today: '2026-12-31',
      expenses: [{ month: '2026-12', income_30: 3000 }],
      existing: [
        { id: 'a', amount: 1400, origin: { key: 'vale-2026-12' } },
        { id: 'b', amount: 2100, origin: { key: 'salario-2026-12' } }
      ]
    });
    expect(r.update).toEqual([{ id: 'b', amount: 3000 }]);
  });
});

describe('contas da planilha', () => {
  const record = {
    month: '2026-12',
    items: [
      { id: 'i1', name: 'Internet', vale: 99.9, due: 10 },
      { id: 'i2', name: 'Aluguel', pagamento: 900, due: 30 },
      { id: 'i3', name: 'Mercado', vale: 350, pagamento: 300, paid_15: true }
    ]
  };
  it('soma os pagamentos parciais', () => {
    const w = [{ amount: 500, origin: { key: billKey('2026-12', 'i2', 30) } }];
    const bills = monthBills(record, w, 12);
    const aluguel = bills.find(b => b.name === 'Aluguel');
    expect([aluguel.paid, aluguel.left, aluguel.status]).toEqual([500, 400, 'parcial']);
    expect(bills.find(b => b.name === 'Internet').status).toBe('atrasada');
    expect(bills.filter(b => b.name === 'Mercado').map(b => b.status)).toEqual(['paga', 'aberta']);
  });
  it('situação no dia do vencimento', () => {
    expect(billStatus({ value: 10, paid: 0, due: 7, todayDay: 7 })).toBe('hoje');
    expect(billStatus({ value: 10, paid: 10, due: 1, todayDay: 7 })).toBe('paga');
  });
  it('calendário começa no dia da semana certo e marca vencimentos', () => {
    const cells = calendarDays('2026-12', { bills: monthBills(record, [], 12) });
    expect(cells.slice(0, 2)).toEqual([null, null]); // 1/12/2026 é terça
    expect(cells.find(c => c?.day === 10).late).toBe(true);
    expect(cells.find(c => c?.day === 25).weekend).toBe(true); // Natal
  });
});

describe('extrato e migração do Caixa', () => {
  const account = { id: 'cx', kind: 'account' };
  const data = {
    buckets: [account, { id: 'pp', name: 'PicPay' }],
    records: [{ id: 'r1', month: '2026-11', allocations: [{ bucket_id: 'cx', amount: 240, date: '2026-11-01' }] }],
    extras: [
      { id: 'e1', bucket_id: 'pp', amount: 150, date: '2026-11-20' },
      { id: 'e2', bucket_id: 'cx', amount: 2100, date: '2026-12-30', origin: { kind: 'salario', key: 'salario-2026-12' }, note: 'Salário líquido' }
    ],
    withdrawals: [
      { id: 'w1', bucket_id: 'cx', amount: 150, date: '2026-11-20', category: 'investimento' },
      { id: 'w2', bucket_id: 'cx', amount: 1.5, date: '2026-11-22', category: 'outros', note: 'correção de rendimento' },
      { id: 'w3', bucket_id: 'cx', amount: 80, date: '2026-11-21', category: 'investimento' },
      { id: 'w4', bucket_id: 'cx', amount: 99.9, date: '2026-12-10', origin: { kind: 'conta', key: 'conta-x' }, note: 'Internet' }
    ],
    stocks: []
  };
  const st = accountStatement(account, data);
  it('saque que bate com aporte vira "Aporte em ..." (uma saída só)', () => {
    const w1 = st.find(r => r.id === 'w1');
    expect([w1.transferTo, w1.review, w1.amount]).toEqual(['PicPay', null, -150]);
  });
  it('marca correção de rendimento e saque sem par para revisar', () => {
    expect(st.find(r => r.id === 'w2').review).toBe('rendimento');
    expect(st.find(r => r.id === 'w3').review).toBe('sem_par');
    expect(st.find(r => r.id === 'w4').review).toBe(null);
  });
  it('entrou e saiu no mês', () => {
    expect(monthFlow(st, '2026-12')).toEqual({ in: 2100, out: 99.9, adjust: 0 });
  });
  it('saldo previsto no fim do mês', () => {
    expect(projectedEnd({ balance: 1000, today: '2026-12-20', incomes: [{ date: '2026-12-30', amount: 2100 }], bills: [{ left: 900 }, { left: 0 }] })).toBe(
      2200
    );
  });
  it('sugere o bucket Caixa para virar a conta', () => {
    expect(
      suggestAccount([
        { id: 'a', name: 'Tesouro Selic' },
        { id: 'b', name: 'Caixa' }
      ]).id
    ).toBe('b');
  });
});

describe('saldo dia a dia e lotes parados', () => {
  const st = [
    { date: '2026-12-01', amount: 1000 },
    { date: '2026-12-03', amount: -200 },
    { date: '2026-12-05', amount: -100 }
  ];
  it('real até hoje e previsto depois', () => {
    const r = dailyBalance({
      statement: st,
      month: '2026-12',
      today: '2026-12-05',
      balance: 700,
      incomes: [{ date: '2026-12-30', amount: 3000 }],
      bills: [
        { due: 10, left: 150 },
        { due: null, left: 50 }
      ]
    });
    expect(r.days).toHaveLength(31);
    expect(r.real.map(x => x.balance)).toEqual([1000, 1000, 800, 800, 700]);
    expect(r.planned.find(x => x.date === '2026-12-10').balance).toBe(550);
    expect(r.planned.at(-1).balance).toBe(3500);
  });
  it('saídas consomem os lotes mais antigos primeiro', () => {
    const lots = idleLots([...st, { date: '2026-12-04', amount: 500 }], '2026-12-07');
    expect(lots.map(l => [l.date, l.value, l.days])).toEqual([
      ['2026-12-04', 500, 3],
      ['2026-12-01', 700, 6]
    ]);
    // 30º dia = 31/12; o crédito cai no dia útil seguinte (04/01, depois do feriado de 1º/01).
    expect(lots[1].credit).toBe('2027-01-04');
  });
});

describe('ajustes, filtros e páginas do extrato', () => {
  const st = [
    { id: 1, date: '2026-12-10', amount: -99.9, kind: 'conta', label: 'Internet' },
    { id: 2, date: '2026-12-05', amount: 80, kind: 'deposito', label: 'Pix do João', row: { note: 'Pix do João' } },
    { id: 3, date: '2026-12-01', amount: 1.45, kind: 'ajuste', label: 'Ajuste de saldo' },
    { id: 4, date: '2026-11-30', amount: 1941, kind: 'salario', label: 'Salário líquido' },
    { id: 5, date: '2026-11-20', amount: -42.1, kind: 'gasto', label: 'Farmácia', category: 'saúde' },
    { id: 6, date: '2026-11-15', amount: -1.75, kind: 'ajuste', label: 'Ajuste de saldo' }
  ];
  it('ajuste fica fora do entrou/saiu do mês', () => {
    expect(monthFlow(st, '2026-12')).toEqual({ in: 80, out: 99.9, adjust: 1.45 });
    expect(monthFlow(st, '2026-11')).toEqual({ in: 1941, out: 42.1, adjust: -1.75 });
  });
  it('filtra por período, tipo e busca (sem acento)', () => {
    expect(filterStatement(st, { from: '2026-12-01', to: '2026-12-31' }).map(r => r.id)).toEqual([1, 2, 3]);
    expect(filterStatement(st, { type: 'entradas' }).map(r => r.id)).toEqual([2, 4]);
    expect(filterStatement(st, { type: 'ajustes' }).map(r => r.id)).toEqual([3, 6]);
    expect(filterStatement(st, { type: 'gastos' }).map(r => r.id)).toEqual([5]);
    expect(filterStatement(st, { type: 'deposito' }).map(r => r.id)).toEqual([2]);
    expect(filterStatement(st, { query: 'FARMACIA' }).map(r => r.id)).toEqual([5]);
    expect(filterStatement(st, { query: 'joão' }).map(r => r.id)).toEqual([2]);
  });
  it('pagina e corrige página fora do fim', () => {
    const list = Array.from({ length: 23 }, (_, i) => i);
    expect(paginate(list, 1, 10)).toMatchObject({ page: 1, pages: 3, from: 1, to: 10, total: 23 });
    expect(paginate(list, 3, 10).items).toEqual([20, 21, 22]);
    expect(paginate(list, 9, 10).page).toBe(3);
    expect(paginate([], 1, 10)).toMatchObject({ page: 1, pages: 1, from: 0, total: 0 });
  });
});

describe('vencimento de cada metade (conta paga no vale e no salário)', () => {
  const plan = { ...INCOME_DEFAULTS, payRule: 'fim_mes', valeDay: 15 };
  it('o dia da conta vale para a metade dele; a outra vence quando o dinheiro dela entra', () => {
    const record = { month: '2026-12', items: [{ id: 'f', name: 'FACULDADE', vale: 250.14, pagamento: 178.74, due: 7 }] };
    const bills = monthBills(record, [], 24, plan);
    const vale = bills.find(b => b.half === 15);
    const pag = bills.find(b => b.half === 30);
    expect(vale.due).toBe(7);
    expect(pag.due).toBe(30);
    expect(pag.status).toBe('aberta'); // antes: 'atrasada'
  });
  it('conta só numa metade continua com o próprio dia', () => {
    const record = { month: '2026-12', items: [{ id: 'r', name: 'RAÇÃO', vale: 0, pagamento: 108, due: 10 }] };
    expect(monthBills(record, [], 24, plan)[0].due).toBe(10);
  });
  it('dia depois do 15 é da metade do salário; a do vale vence no dia do vale', () => {
    expect(halfDue({ vale: 10, pagamento: 10, due: 20 }, 15, { month: '2026-12', plan })).toBe(15);
    expect(halfDue({ vale: 10, pagamento: 10, due: 20 }, 30, { month: '2026-12', plan })).toBe(20);
  });
});

describe('revisar: resgate em duas partes e aporte antigo', () => {
  const account = { id: 'acc', kind: 'account', name: 'Caixa' };
  const pre = { id: 'pre', name: 'Prefixado 2029', rate_type: 'custom' };
  it('acha saque no bucket + depósito manual na conta com o mesmo valor', () => {
    const extras = [{ id: 'd', bucket_id: 'acc', amount: 115.65, date: '2026-12-21', origin: { kind: 'deposito', key: 'deposito-d' } }];
    const withdrawals = [{ id: 'w', bucket_id: 'pre', amount: 115.65, date: '2026-12-22', type: 'gasto', category: 'investimento' }];
    const pairs = loosePairs(account, { buckets: [account, pre], extras, withdrawals });
    expect(pairs.map(p => [p.deposit.id, p.withdrawal.id])).toEqual([['d', 'w']]);
    expect(loosePairs(account, { buckets: [account, pre], extras, withdrawals: [{ ...withdrawals[0], date: '2026-12-28' }] })).toEqual([]);
  });
  it('saque antigo "para investir" sem par pode virar aporte e sai dos gastos', () => {
    const w = { id: 'x', bucket_id: 'acc', amount: 205, date: '2026-11-18', type: 'saque', category: 'investimento', note: 'nubank tesouro', reviewed: true };
    const [row] = accountStatement(account, { buckets: [account], withdrawals: [w] });
    expect(row.maybeTransfer).toBe(true);
    const [after] = accountStatement(account, { buckets: [account], withdrawals: [{ ...w, transfer_to: 'investimento' }] });
    expect(after.transferTo).toBe('investimento');
    expect(after.maybeTransfer).toBe(false);
    expect(STATEMENT_TYPES.gastos(after)).toBe(false);
  });
});

describe('salário no último dia do mês (portabilidade)', () => {
  it('cai no último dia, e segunda, sábado ou domingo viram a sexta antes', () => {
    expect(lastDayPay('2026-11')).toMatchObject({ date: '2026-11-27', doubt: false }); // 30/11 segunda → sexta 27
    expect(lastDayPay('2027-01')).toMatchObject({ date: '2027-01-29', doubt: false }); // 31/01 domingo
    expect(lastDayPay('2027-02')).toMatchObject({ date: '2027-02-26', doubt: false }); // 28/02 domingo
    expect(lastDayPay('2027-03')).toMatchObject({ date: '2027-03-31', doubt: false }); // quarta
    expect(lastDayPay('2027-05')).toMatchObject({ date: '2027-05-28', doubt: false }); // 31/05 segunda
    expect(lastDayPay('2027-07')).toMatchObject({ date: '2027-07-30', doubt: false }); // 31/07 sábado
  });
  it('marca dúvida em 31/12 (sem banco), último dia feriado ou sexta feriado', () => {
    expect(lastDayPay('2027-12')).toMatchObject({ date: '2027-12-30', doubt: true, reason: 'sem-banco' });
    expect(lastDayPay('2026-12')).toMatchObject({ date: '2026-12-30', doubt: true, reason: 'sem-banco' });
    // 29/02/2028 é terça de Carnaval (e 28 é segunda de Carnaval) → proposta sexta 25.
    expect(lastDayPay('2028-02')).toMatchObject({ date: '2028-02-25', doubt: true, reason: 'feriado' });
    // 31/03/2059 é segunda e a sexta 28/03 é Sexta-feira Santa → proposta quinta 27, nunca a segunda.
    expect(lastDayPay('2059-03')).toMatchObject({ date: '2059-03-27', doubt: true, reason: 'sexta-feriado', friday: '2059-03-28' });
  });
  it('data trocada só num mês manda naquele mês e não mexe nos outros', () => {
    const plan = { ...INCOME_DEFAULTS, net: 666.9, payRule: 'ultimo_dia', payDates: { '2026-12': '2026-12-28' } };
    expect(salaryDate('2026-12', plan)).toMatchObject({ date: '2026-12-28', fixed: true, doubt: false });
    expect(salaryDate('2027-01', plan)).toMatchObject({ date: '2027-01-29', fixed: false });
    expect(scheduledIncomes('2026-12', plan)[0]).toMatchObject({ key: 'salario-2026-12', date: '2026-12-28', fixed: true });
    expect(payDate('2027-05', 'ultimo_dia')).toBe('2027-05-28');
  });
  it('mudar a data move o mesmo lançamento, sem duplicar', () => {
    const plan = { ...INCOME_DEFAULTS, net: 666.9, payRule: 'ultimo_dia', payDates: { '2026-12': '2026-12-28' } };
    const existing = [{ id: 's1', amount: 666.9, date: '2026-12-30', origin: { key: 'salario-2026-12' } }];
    const r = pendingCredits({ plan, since: '2026-12-07', today: '2026-12-31', existing });
    expect(r.create).toEqual([]);
    expect(r.update).toEqual([{ id: 's1', amount: 666.9, date: '2026-12-28', oldDate: '2026-12-30' }]);
  });
  it('se a data nova ainda não chegou, o lançamento sai e volta no dia certo', () => {
    const plan = { ...INCOME_DEFAULTS, net: 666.9, payRule: 'ultimo_dia', payDates: { '2026-12': '2026-12-30' } };
    const existing = [{ id: 's1', amount: 666.9, date: '2026-12-28', origin: { key: 'salario-2026-12' } }];
    const r = pendingCredits({ plan, since: '2026-12-07', today: '2026-12-28', existing });
    expect(r.remove).toEqual([{ id: 's1', date: '2026-12-28' }]);
    expect(r.create).toEqual([]);
  });
  it('meses passados não mudam de data', () => {
    const plan = { ...INCOME_DEFAULTS, net: 666.9, payRule: 'ultimo_dia' };
    const existing = [{ id: 'n', amount: 666.9, date: '2026-11-30', origin: { key: 'salario-2026-11' } }];
    const r = pendingCredits({ plan, since: '2026-11-01', today: '2026-12-26', existing });
    expect(r.update).toEqual([]);
    expect(r.remove).toEqual([]);
  });
});
