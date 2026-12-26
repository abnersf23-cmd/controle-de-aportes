import { describe, expect, it } from 'vitest';
import { aiContext, badges, guessExpenseCategory, pageTip, parseAmount, parseIntent, planSplit, respond, watchList } from './cifra';
import { aporteCapacity } from './aporte';

const bill = (name, half, value, left, due, status = 'aberta') => ({
  key: `conta-2026-12-${name}-${half}`,
  name,
  half,
  value,
  left,
  paid: value - left,
  due,
  status,
  item: { id: name, name, vale: half === 15 ? value : 0, pagamento: half === 30 ? value : 0 }
});
const facts = {
  month: '2026-12',
  today: '2026-12-22',
  hasAccount: true,
  balance: 135.46,
  projected: -1372.85,
  bills: [bill('FACULDADE', 30, 400, 400, 10, 'atrasada'), bill('INTERNET', 30, 100, 100, 22, 'hoje'), bill('APPLE', 30, 20, 0, 5, 'paga')],
  incomes: [{ date: '2026-12-30', amount: 650, label: 'Salário líquido' }],
  keepPct: 20,
  keepMin: 100,
  accountPct: 0,
  plan: {
    monthly: 500,
    actual: 330.83,
    missing: 175,
    rows: [
      { id: 't', name: 'Tesouro', planned: 175, actual: 0, percentage: 35 },
      { id: 'c', name: 'Cofrinho', planned: 225, actual: 225, percentage: 45 }
    ]
  },
  invested: 1081.3,
  buckets: [
    { id: 'c', name: 'Cofrinho', kind: 'normal', percentage: 45, balance: 224.09 },
    { id: 't', name: 'Tesouro', kind: 'normal', percentage: 35, balance: 203.42, share: 18.8, gain: 1 },
    { id: 'f', name: 'FIIs e Ações', kind: 'stocks', percentage: 20, balance: 538.66, share: 49.8, gain: -23.82 }
  ],
  categories: [{ id: 'estudos', label: 'Estudos', value: 400, pct: 60 }]
};

describe('parseAmount', () => {
  it('lê valores em formatos brasileiros', () => {
    expect(parseAmount('gastei 20 no uber')).toBe(20);
    expect(parseAmount('R$ 1.234,56')).toBe(1234.56);
    expect(parseAmount('20,5')).toBe(20.5);
    expect(parseAmount('1.500')).toBe(1500);
    expect(parseAmount('muda para 40%')).toBe(null);
    expect(parseAmount('sem número')).toBe(null);
  });
});

describe('parseIntent', () => {
  it('reconhece gasto com descrição e categoria', () => {
    expect(parseIntent('gastei 20 no uber', facts)).toEqual({ type: 'gasto', amount: 20, note: 'Uber', category: 'transporte' });
    expect(parseIntent('comprei um lanche de 15,50', facts)).toMatchObject({ type: 'gasto', amount: 15.5, note: 'Lanche', category: 'comer fora' });
  });
  it('reconhece conta a pagar pelo nome, sem acento e minúscula', () => {
    expect(parseIntent('paguei a faculdade', facts)).toEqual({ type: 'pagar', key: 'conta-2026-12-FACULDADE-30', amount: null });
    expect(parseIntent('paguei 50 da internet', facts)).toEqual({ type: 'pagar', key: 'conta-2026-12-INTERNET-30', amount: 50 });
  });
  it('conta já paga não é proposta de novo: vira gasto se tiver valor', () => {
    expect(parseIntent('paguei a apple', facts).type).not.toBe('pagar');
  });
  it('mudar plano: valor e percentual', () => {
    expect(parseIntent('muda o plano para 600', facts)).toEqual({ type: 'plano-valor', monthly: 600 });
    expect(parseIntent('muda o tesouro para 40%', facts)).toEqual({ type: 'plano-pct', bucketId: 't', pct: 40 });
    expect(parseIntent('coloca 30% no plano', facts)).toEqual({ type: 'plano-pct', bucketId: null, pct: 30 });
  });
  it('perguntas comuns têm resposta pronta', () => {
    expect(parseIntent('quanto sobra no fim do mês?', facts).type).toBe('previsto');
    expect(parseIntent('O que vence?', facts).type).toBe('vencimentos');
    expect(parseIntent('quanto dá para aportar?', facts).type).toBe('capacidade');
    expect(parseIntent('e se eu aportar 300?', facts)).toEqual({ type: 'simular', value: 300 });
    expect(parseIntent('qual meu saldo', facts).type).toBe('saldo');
    expect(parseIntent('abre gastos', facts)).toEqual({ type: 'abrir', tab: 'gastos' });
    expect(parseIntent('ajuda', facts).type).toBe('ajuda');
  });
  it('pergunta aberta vai para a IA', () => {
    expect(parseIntent('vale a pena antecipar a parcela do santander?', facts).type).toBe('ia');
    expect(parseIntent('quanto sobra se eu cancelar a netflix?', facts).type).toBe('ia');
    expect(parseIntent('quando recebo o salário?', facts).type).toBe('salario-quando');
  });
});

describe('respond', () => {
  it('capacidade usa a mesma conta da aba Aportes (previsto abaixo do colchão = não aportar)', () => {
    const cap = aporteCapacity({ projected: facts.projected, keepPct: 20, keepMin: 100 });
    expect(cap.max).toBe(0);
    const r = respond({ type: 'capacidade' }, facts);
    expect(r.text).toMatch(/não sobra para aportar/);
    expect(r.mood).toBe('alerta');
  });
  it('gasto vira proposta com Confirmar, sem gravar', () => {
    const r = respond({ type: 'gasto', amount: 20, note: 'Uber', category: 'transporte' }, facts);
    expect(r.action).toMatchObject({ kind: 'gasto', amount: 20, note: 'Uber', category: 'transporte' });
    expect(r.action.details.join(' ')).toMatch(/115,46/);
  });
  it('mudar % mostra R$ de cada parte e soma 100%', () => {
    const r = respond({ type: 'plano-pct', bucketId: 't', pct: 40 }, facts);
    const sum = Object.values(r.action.percentages).reduce((s, v) => s + v, 0);
    expect(Math.round(sum * 100) / 100).toBe(100);
    expect(r.action.percentages.t).toBe(40);
    expect(r.action.details[0]).toMatch(/Tesouro 40% = R\$\s?200,00/);
  });
  it('sem conta corrente, pede para ativar', () => {
    expect(respond({ type: 'saldo' }, { ...facts, hasAccount: false }).goTo).toBe('conta');
  });
  it('pergunta aberta: sem resposta pronta', () => {
    expect(respond({ type: 'ia' }, facts)).toBe(null);
  });
});

describe('watchList e pageTip', () => {
  it('avisa conta atrasada, conta de hoje e previsto negativo', () => {
    const w = watchList(facts).map(x => x.text);
    expect(w[0]).toMatch(/atrasada: FACULDADE/);
    expect(w[1]).toMatch(/Vence hoje: INTERNET/);
    expect(w.some(t => /negativo/.test(t))).toBe(true);
    expect(w.length).toBeLessThanOrEqual(4);
  });
  it('faixa do topo por tela', () => {
    expect(pageTip('inicio', facts).text).toMatch(/Pelo previsto, dezembro fecha em .*1.372,85, e falta aportar R\$\s?175,00 no Tesouro/);
    expect(pageTip('gastos', facts).text).toMatch(/Faltam R\$\s?500,00 em 2 contas, 1 atrasada/);
    expect(pageTip('simuladores', facts)).toBe(null);
  });
});

describe('outros', () => {
  it('categorias do gasto rápido', () => {
    expect(guessExpenseCategory('ifood')).toBe('comer fora');
    expect(guessExpenseCategory('nada a ver')).toBe('outros');
  });
  it('divisão do plano em R$', () => {
    expect(planSplit(facts.buckets, 500).map(r => r.amount)).toEqual([225, 175, 100]);
  });
  it('resumo da IA só com números já calculados', () => {
    const c = aiContext(facts, 'inicio');
    expect(c.conta_corrente.previsto_fim_do_mes).toBe(-1372.85);
    expect(c.conta_corrente.da_para_aportar_ate).toBe(0);
    expect(c.contas_do_mes).toHaveLength(3);
  });
});

describe('selos dos cards e explicações', () => {
  it('mostra os selos da prévia v3 a partir dos números', () => {
    const b = badges(facts);
    expect(b.previsto.text).toBe('Cifra: por quê?');
    expect(b.rendimento.text).toBe('Cifra: por que negativo?');
    expect(b['aporte-mes'].text).toBe('Cifra: Tesouro fica para o próximo mês');
    expect(b.f.text).toMatch(/49,8% da carteira, plano 20%/);
    expect(b['conta-2026-12-FACULDADE-30'].text).toBe('Cifra: maior conta em aberto');
    expect(b.t).toBeUndefined();
  });
  it('cada selo tem resposta pronta (sem IA)', () => {
    for (const x of Object.values(badges(facts))) expect(respond(parseIntent(x.ask, facts), facts)).not.toBe(null);
  });
  it('explica rendimento negativo e carteira fora do plano', () => {
    expect(respond(parseIntent('por que o rendimento está negativo?', facts), facts).text).toMatch(/FIIs e Ações está em −R\$\s?23,82/);
    const r = respond(parseIntent('por que FIIs e Ações está acima do plano?', facts), facts);
    expect(r.glow).toBe('f');
    expect(r.text).toMatch(/49,8% da carteira/);
  });
});

describe('Cifra e o dia do salário (sem IA)', () => {
  const income = { net: 666.9, hasVale: true, vale: 1203, valeDay: 15, payRule: 'ultimo_dia', payDates: {}, skipped: [] };
  const f = {
    hasAccount: true,
    month: '2026-12',
    today: '2026-12-26',
    income,
    incomes: [{ kind: 'salario', key: 'salario-2026-12', date: '2026-12-30', amount: 666.9, doubt: true }]
  };

  it('entende o pedido do jeito que o Abner escreveu', () => {
    expect(parseIntent('não é para entrar dia 30 somente dia 28', f)).toMatchObject({ type: 'salario-data', month: '2026-12', day: 28 });
    expect(parseIntent('este mês o salário cai dia 28', f)).toMatchObject({ type: 'salario-data', day: 28 });
    expect(parseIntent('este mês caiu sábado', f)).toMatchObject({ type: 'salario-data', weekday: 6 });
    expect(parseIntent('em janeiro o salário cai dia 29', f)).toMatchObject({ type: 'salario-data', month: '2027-01', day: 29 });
    expect(parseIntent('meu salário cai sempre dia 28', f)).toMatchObject({ type: 'salario-sempre', day: 28 });
    expect(parseIntent('meu salário cai no último dia do mês', f)).toEqual({ type: 'salario-regra', payRule: 'ultimo_dia' });
    expect(parseIntent('salário no 5º dia útil', f)).toEqual({ type: 'salario-regra', payRule: 'quinto_dia_util' });
    expect(parseIntent('quando cai meu salário?', f)).toEqual({ type: 'salario-quando' });
    expect(parseIntent('o vale cai dia 20', f)).toEqual({ type: 'vale-dia', day: 20 });
  });

  it('não confunde com outras frases', () => {
    expect(parseIntent('quanto sobra no fim do mês?', f).type).toBe('previsto');
    expect(parseIntent('gastei 28 no uber', f).type).toBe('gasto');
    expect(parseIntent('quando cai o vale?', f).type).toBe('entradas');
  });

  it('troca só este mês, com Confirmar, sem contar em dobro', () => {
    const r = respond(parseIntent('não é para entrar dia 30 somente dia 28', f), f);
    expect(r.action).toMatchObject({ kind: 'salario-data', month: '2026-12', date: '2026-12-28' });
    expect(r.text).toContain('segunda 28/12');
    expect(r.action.details.join(' ')).toContain('não conta duas vezes');
  });

  it('avisa se já tem um depósito manual com o valor do salário', () => {
    const r = respond(parseIntent('este mês o salário cai dia 28', f), { ...f, manualSalary: { date: '2026-12-20', amount: 666.9 } });
    expect(r.action.details.join(' ')).toContain('depósito manual');
  });

  it('no mês duvidoso pergunta e propõe a data da regra', () => {
    const r = respond({ type: 'salario-quando' }, f);
    expect(r.text).toContain('31/12');
    expect(watchList(f).some(w => w.say)).toBe(false); // 4 dias antes: ainda não pergunta
    const g = { ...f, today: '2026-12-27' };
    expect(r.action).toMatchObject({ kind: 'salario-data', date: '2026-12-30' });
    expect(watchList(g)[0]).toMatchObject({ say: 'quando cai meu salário?' });
    // Depois de responder (data fixa), não pergunta mais.
    expect(watchList({ ...g, incomes: [{ ...f.incomes[0], fixed: true }] }).some(w => w.say)).toBe(false);
  });

  it('mês sem dúvida só responde a data', () => {
    const g = { ...f, month: '2027-05', today: '2027-05-20', incomes: [{ kind: 'salario', date: '2027-05-28', amount: 666.9 }] };
    const r = respond({ type: 'salario-quando' }, g);
    expect(r.action).toBeUndefined();
    expect(r.text).toContain('sexta 28/05');
  });

  it('muda a regra e o dia do vale com Confirmar', () => {
    const r = respond({ type: 'salario-regra', payRule: 'quinto_dia_util' }, f);
    expect(r.action).toMatchObject({ kind: 'salario-regra', payRule: 'quinto_dia_util' });
    expect(respond({ type: 'salario-regra', payRule: 'ultimo_dia' }, f).action).toBeUndefined();
    expect(respond({ type: 'vale-dia', day: 20 }, f).action).toMatchObject({ kind: 'vale-dia', valeDay: 20 });
  });
});

describe('Cifra e a versão do app (sem IA)', () => {
  it('entende as perguntas e o pedido de atualizar', () => {
    expect(parseIntent('tem versão nova?').type).toBe('versao');
    expect(parseIntent('qual a versão do app?').type).toBe('versao');
    expect(parseIntent('atualiza o app').type).toBe('versao-atualizar');
    expect(parseIntent('atualiza a cotação da selic').type).not.toMatch(/^versao/);
  });
  it('responde pela situação do atualizador e só instala com Confirmar', () => {
    expect(respond({ type: 'versao' }, { update: { desktop: true, status: 'none', current: '1.1.24' } }).text).toContain('mais nova (1.1.24)');
    expect(respond({ type: 'versao' }, { update: { desktop: true, status: 'downloading', version: '1.1.25', progress: 40 } }).text).toContain('40%');
    const ready = respond({ type: 'versao-atualizar' }, { update: { desktop: true, status: 'ready', version: '1.1.25', current: '1.1.24' } });
    expect(ready.action).toMatchObject({ kind: 'atualizar' });
    expect(respond({ type: 'versao' }, { update: { desktop: false } }).action).toBeUndefined();
  });
});
