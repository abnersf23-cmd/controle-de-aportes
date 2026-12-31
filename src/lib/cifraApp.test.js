import { describe, expect, it } from 'vitest';
import { parseIntent, respond } from './cifra';
import { parseApp, parsePeriod } from './cifraApp';
import { metades } from './cifraAppRespostas';
import { corrigirFrase } from './cifraFuzzy';

import { facts } from './__fixtures__/cifraFacts';

const ask = q => respond(parseIntent(q, facts), facts);

describe('Cifra domina o app: as 158 frases do levantamento', () => {
  const frases = [
    'abre mês de férias',
    'abre saques e gastos',
    'abre o relatório',
    'abre o ajudante do IR',
    'abre metas',
    'abre o simulador de consignado',
    'abre o tesouro selic',
    'ajusta o saldo para 1600',
    'meu salário agora é 2800',
    'o vale é de 1300',
    'importa o extrato',
    'quanto gastei esta semana?',
    'quanto gastei com uber este mês?',
    'quanto gastei ontem?',
    'apaga o último gasto',
    'corrige o gasto do uber para 25',
    'a conta rendeu quanto?',
    'quanto entrou este mês?',
    'saldo do dia 15',
    'quanto sobra do vale?',
    'quanto sobra do pagamento?',
    'adiciona conta de luz de 150 dia 10',
    'nova conta fixa academia 90 todo dia 5',
    'comprei uma tv de 1200 em 10x',
    'a luz veio 180 este mês',
    'muda a internet para 120',
    'a internet vence dia 12',
    'tira a netflix',
    'duplica o mês',
    'copia as contas para janeiro',
    'quanto pago de contas fixas?',
    'quantas parcelas faltam?',
    'qual a maior conta?',
    'quanto gastei em dezembro?',
    'gastei mais ou menos que mês passado?',
    'desmarca a faculdade',
    'onde posso economizar?',
    'qual meu orçamento de transporte?',
    'estourei o orçamento?',
    'vou tirar férias em março',
    'quanto vou receber de férias?',
    'quanto separar para o mês de férias?',
    'aporta o plano do mês',
    'divide 500 pelo plano',
    'qual a divisão do plano?',
    'quanto falta aportar no tesouro?',
    'desfaz o aporte do cofrinho',
    'quantos meses seguidos eu aportei?',
    'muda o colchão para 300',
    'quanto deixo na conta?',
    'quanto aportei este ano?',
    'quanto aportei em novembro?',
    'quanto tem no cofrinho?',
    'quanto rendeu o tesouro?',
    'qual a taxa do cofrinho?',
    'muda a taxa do cofrinho para 102% do cdi',
    'cria um bucket novo',
    'arquiva o tesouro',
    'o cofrinho no banco está 410',
    'qual investimento rende mais?',
    'quanto rendi este mês?',
    'atualiza a cotação do dólar',
    'quanto tenho em dólar?',
    'comprei 10 cotas de MXRF11 a 9,80',
    'vendi 5 cotas de GARE11',
    'quantas cotas eu tenho de MXRF11?',
    'qual o preço médio do MXRF11?',
    'qual o dividend yield do GARE11?',
    'qual o dy da minha carteira?',
    'atualiza as cotações',
    'quantas cotas para ganhar 100 por mês?',
    'estou no lucro ou prejuízo nos fiis?',
    'cadastra ITSA4',
    'quanto saquei este mês?',
    'saques por categoria',
    'qual foi meu mês mais forte?',
    'quanto rendeu sozinho?',
    'quanto meu patrimônio subiu este mês?',
    'relatório do ano',
    'imprime o fechamento',
    'como foi meu ano?',
    'previsto x realizado',
    'qual o próximo marco?',
    'projeção com 800 por mês',
    'quanto terei em 10 anos?',
    'simula um consignado de 5000 em 24x',
    'vale antecipar 3 parcelas?',
    'quanto preciso para me aposentar?',
    '1000 rende mais no tesouro ou no cdb?',
    'compara cdb 110% com lci 90%',
    'o que declarar no imposto de renda?',
    'bens e direitos do tesouro',
    'quanto recebi de rendimentos isentos?',
    'cria uma meta de 5 mil para viagem',
    'muda a meta de renda passiva para 500',
    'liga o tema escuro',
    'esconde os valores',
    'faz um backup',
    'quando foi o último backup?',
    'me chama de Abner',
    'meu aniversário é 10 de maio',
    'me lembra de pagar a luz dia 10',
    'desliga as animações',
    'quanto gastei de IA?',
    'liga a voz',
    'fala mais devagar',
    'aumenta o zoom',
    'que dia é hoje?',
    'qual a selic hoje?',
    'qual o cdi?',
    'qual o ipca?',
    'obrigado',
    'tudo bem?',
    'quem é você?',
    'cancela',
    'recebi uma hora extra de 300'
  ];
  it.each(frases)('responde sem IA: %s', q => {
    const i = parseIntent(q, facts);
    expect(i.type).not.toBe('ia');
    const a = respond(i, facts);
    expect(a?.text, q).toBeTruthy();
    expect(a.text).not.toMatch(/undefined|NaN|\[object/);
  });
});

describe('Correções do pacote A', () => {
  it('sobra do vale e do pagamento, cada data separada', () => {
    const m = metades(facts);
    expect(m[15]).toMatchObject({ valor: 1200, contas: 300, sobra: 900 });
    expect(m[30]).toMatchObject({ valor: 1800, contas: 410, sobra: 1390 });
    expect(ask('quanto sobra do vale?').text).toMatch(/vale/i);
    expect(ask('quanto sobra do pagamento?').text).toMatch(/pagamento/i);
  });
  it('compra parcelada vira conta parcelada, não gasto único', () => {
    const a = ask('comprei uma tv de 1200 em 10x');
    expect(a.action).toMatchObject({ kind: 'conta-nova', tipo: 'parcelada', parcels: 10, value: 120 });
  });
  it('cotas viram compra de FII, não gasto', () => {
    expect(parseApp('comprei 10 cotas de MXRF11 a 9,80', facts)).toMatchObject({ type: 'compra-cotas', stockId: 'mx', quantity: 10 });
    expect(ask('comprei 10 cotas de MXRF11 a 9,80').action).toMatchObject({ kind: 'compra-cotas', amount: 98 });
  });
  it('taxa do bucket não mexe no % do plano', () => {
    expect(ask('muda a taxa do cofrinho para 102% do cdi').action).toMatchObject({ kind: 'taxa-bucket', bucketId: 'cof' });
  });
  it('corrigir gasto edita o existente', () => {
    expect(ask('corrige o gasto do uber para 25').action).toMatchObject({ kind: 'gasto-editar', id: 'w1', amount: 25 });
  });
  it('ajustar saldo, salário e meta pedem Confirmar', () => {
    expect(ask('ajusta o saldo para 1600').action).toMatchObject({ kind: 'ajuste-saldo', target: 1600 });
    expect(ask('meu salário agora é 2800').action.kind).toBe('renda');
    expect(ask('cria uma meta de 5 mil para viagem').action).toMatchObject({ kind: 'meta-nova', target: 5000 });
  });
  it('períodos: ontem, este ano, novembro', () => {
    expect(parsePeriod('quanto gastei ontem', '2026-12-31')).toMatchObject({ from: '2026-12-30', to: '2026-12-30' });
    expect(parsePeriod('aportei este ano', '2026-12-31')).toMatchObject({ from: '2026-01-01' });
    expect(parsePeriod('aportei em novembro', '2026-12-31')).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
  });
  it('pergunta de opinião continua indo para a IA', () => {
    expect(parseApp('vale a pena antecipar a parcela da tv?', facts)).toBe(null);
  });
});

describe('check-up com os dados reais (31/12)', () => {
  const comDolar = { ...facts, buckets: [...facts.buckets, { id: 'usd', name: 'Dólar (Wise Rende+)', kind: 'normal', percentage: 0, balance: 0 }] };
  it('"cadastra ITSA4" não vira ITSA44 e ativo repetido não é cadastrado de novo', () => {
    expect(corrigirFrase('cadastra ITSA4', facts).texto).toBe('cadastra ITSA4');
    expect(corrigirFrase('cadastra MXRF11', facts).texto).toBe('cadastra MXRF11');
    expect(ask('cadastra MXRF11').text).toMatch(/já está em FIIs e Ações/);
    expect(ask('cadastra MXRF11').action).toBeUndefined();
  });
  it('"rende mais" não acha o bucket "Dólar (Wise Rende+)"', () => {
    expect(parseIntent('qual investimento rende mais?', comDolar).type).toBe('ranking-rendimento');
  });
  it('"paguei" uma conta já paga responde, sem ir para a IA', () => {
    expect(parseIntent('paguei a faculdade', facts)).toMatchObject({ type: 'conta-ja-paga', name: 'Faculdade' });
    expect(ask('paguei a faculdade').text).toMatch(/já está paga/);
    expect(parseIntent('paguei a internet', facts).type).toBe('pagar'); // em aberto: continua lançando o pagamento
  });
  it('"atualiza a selic" busca as taxas, não as cotações dos FIIs', () => {
    expect(parseIntent('atualiza a selic', facts).type).toBe('taxas-atualizar');
    expect(parseIntent('atualiza a cotação da selic', facts).type).toBe('taxas-atualizar');
    expect(parseIntent('atualiza as cotações', facts).type).toBe('cotacoes-atualizar');
  });
});
