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
    expect(parseIntent('quando recebo o salário?', facts).type).toBe('entradas');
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
