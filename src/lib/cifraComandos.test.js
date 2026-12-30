// Varredura dos comandos do Cifra: frases naturais, com erro de digitação, valor por extenso e
// ordem trocada. E o contrário: perguntas e frases parecidas que NÃO podem virar lançamento.
import { describe, expect, it } from 'vitest';
import { COMANDOS, HELP_TEXT, parseIntent, respond } from './cifra';
import { SYSTEM_PROMPT } from '../../electron/cifraAI.js';
import { corrigirFrase, distancia } from './cifraFuzzy';

const facts = {
  hasAccount: true,
  balance: 1000,
  plan: { monthly: 600 },
  buckets: [
    { id: 'b1', name: 'Cofrinho PicPay', kind: 'normal', percentage: 45, balance: 900 },
    { id: 'b2', name: 'Tesouro Selic', kind: 'normal', percentage: 35, balance: 3000 },
    { id: 'b3', name: 'Dólar (Wise Rende+)', kind: 'normal', percentage: 0, balance: 50 },
    { id: 'b4', name: 'Prefixado 2029', kind: 'normal', percentage: 0, balance: 0 },
    { id: 'b5', name: 'FIIs e Ações', kind: 'stocks', percentage: 20, balance: 800 },
    { id: 'b6', name: 'Caixa', kind: 'account', percentage: 0, balance: 1000 }
  ],
  bills: [
    { key: 'k1', name: 'Faculdade', left: 450, half: 30, item: {} },
    { key: 'k2', name: 'Internet', left: 100, half: 15, item: {} }
  ],
  stocks: [
    { id: 's1', ticker: 'MXRF11', shares: 125 },
    { id: 's2', ticker: 'ITSA4', shares: 40 }
  ]
};
const acao = frase => respond(parseIntent(frase, facts), facts)?.action;

describe('distância de digitação', () => {
  it.each([
    ['aporeti', 'aportei', 1],
    ['aprotei', 'aportei', 1],
    ['gstei', 'gastei', 1],
    ['cofirnho', 'cofrinho', 1],
    ['cofinho', 'cofrinho', 1],
    ['facudade', 'faculdade', 1],
    ['saqeui', 'saquei', 1],
    ['abc', 'xyz', 3]
  ])('%s → %s = %i', (a, b, d) => expect(distancia(a, b)).toBe(d));
});

describe('aporte num bucket', () => {
  it.each([
    ['aportei 86,00 no cofrinho', 'b1', 86],
    ['aportei 86 no cofrinho', 'b1', 86],
    ['aporeti os 86,00 no cofrinho', 'b1', 86],
    ['aprotei 86 no cofirnho', 'b1', 86],
    ['aportie 86 no cofinho', 'b1', 86],
    ['Aportei R$86 no Cofrinho PicPay', 'b1', 86],
    ['aportei oitenta e seis no cofrinho', 'b1', 86],
    ['no cofrinho aportei 86', 'b1', 86],
    ['aporte de 86 no Tesouro', 'b2', 86],
    ['guardei 100 no cofrinho picpay', 'b1', 100],
    ['apliquei 200 no tesouro selic', 'b2', 200],
    ['investi R$ 300 no tesouro', 'b2', 300],
    ['coloquei 1.250,50 no prefixado', 'b4', 1250.5]
  ])('%s', (frase, bucketId, amount) => {
    expect(acao(frase)).toMatchObject({ kind: 'aporte', bucketId, amount, fromAccount: true });
  });
  it('sem bucket: pergunta qual, com as opções (nada gravado)', () => {
    const r = respond(parseIntent('guardei 50', facts), facts);
    expect(r.action).toBeUndefined();
    expect(r.sugestoes.map(s => s[0])).toEqual(['Cofrinho PicPay', 'Tesouro Selic', 'Dólar (Wise Rende+)', 'Prefixado 2029']);
    expect(r.sugestoes[0][1]).toBe('aportei 50 no Cofrinho PicPay');
  });
  it('FIIs e ações: manda para a tela de Ações', () => {
    const r = respond(parseIntent('aportei 100 em fiis e acoes', facts), facts);
    expect(r.action).toBeUndefined();
    expect(r.goTo).toBe('acoes');
  });
  it('corrigido: diz o que entendeu antes do Confirmar', () => {
    const r = respond(parseIntent('aporeti os 86,00 no cofrinho', facts), facts);
    expect(r.text).toMatch(/^Entendi: "aportei os 86,00 no cofrinho"\. Lanço este aporte\?/);
  });
});

describe('gasto, depósito, saque, transferência, provento, conta paga', () => {
  it.each([
    ['gastei 20 no uber', { kind: 'gasto', amount: 20, category: 'transporte' }],
    ['gstei 20 no uber', { kind: 'gasto', amount: 20 }],
    ['gatsei 15 no mercado', { kind: 'gasto', amount: 15 }],
    ['gastei vinte reais no uber', { kind: 'gasto', amount: 20 }],
    ['uber 20', { kind: 'gasto', amount: 20, category: 'transporte' }],
    ['depositei 100 na conta', { kind: 'deposito', amount: 100 }],
    ['entrou 100 na conta', { kind: 'deposito', amount: 100 }],
    ['recebi 100 de pix', { kind: 'deposito', amount: 100, category: 'Pix recebido' }],
    ['caiu 250 na conta', { kind: 'deposito', amount: 250 }],
    ['saquei 200 do cofrinho', { kind: 'saque', bucketId: 'b1', amount: 200, toAccount: true }],
    ['resgatei 200 do tesouro', { kind: 'saque', bucketId: 'b2', amount: 200 }],
    ['saqeui 200 do tesouro', { kind: 'saque', bucketId: 'b2', amount: 200 }],
    ['tirei 50 do cofrinho', { kind: 'saque', bucketId: 'b1', amount: 50 }],
    ['transferi 100 do cofrinho para a conta', { kind: 'transferir', de: 'b1', para: 'conta', amount: 100 }],
    ['passei 100 do cofrinho pro tesouro', { kind: 'transferir', de: 'b1', para: 'b2', amount: 100 }],
    ['recebi 12,50 de MXRF11', { kind: 'provento', stockId: 's1', shares: 125, perShare: 0.1 }],
    ['caiu 12,50 de dividendo do mxrf11', { kind: 'provento', stockId: 's1' }],
    ['paguei a faculdade', { kind: 'pagar', key: 'k1' }],
    ['paguei a facudade', { kind: 'pagar', key: 'k1' }],
    ['pagei a internet', { kind: 'pagar', key: 'k2' }],
    ['aporte mensal de 800', { kind: 'plano-valor', monthly: 800 }]
  ])('%s', (frase, esperado) => expect(acao(frase)).toMatchObject(esperado));

  it('saque maior que o saldo do bucket: não propõe', () => {
    const r = respond(parseIntent('saquei 5000 do cofrinho', facts), facts);
    expect(r.action).toBeUndefined();
    expect(r.text).toMatch(/não dá para sacar/);
  });
  it('sem conta corrente: depósito pede para ativar', () => {
    const r = respond(parseIntent('depositei 100 na conta', facts), { ...facts, hasAccount: false });
    expect(r.action).toBeUndefined();
    expect(r.goTo).toBe('conta');
  });
});

describe('não pode virar lançamento', () => {
  it.each([
    'quanto posso aportar?',
    'e se eu aportar 300?',
    'quanto aportei esse mês',
    'quanto tenho no cofrinho',
    'quanto rende 1000 no tesouro em 12 meses',
    'se eu resgatar 500 do tesouro quanto fico',
    'devo aportar 200 no tesouro ou no cofrinho?',
    'vale a pena tirar 100 do cofrinho?',
    'qual o saldo da conta',
    'a porta da geladeira custa 300 reais?',
    'meu salário cai dia 28',
    'quando chego em 10 mil?',
    'oi',
    'obrigado'
  ])('%s', frase => {
    const kind = acao(frase)?.kind;
    expect(['aporte', 'deposito', 'saque', 'transferir', 'provento', 'gasto']).not.toContain(kind);
  });
  it('não "corrige" palavra comum para comando', () => {
    expect(corrigirFrase('quero saber como estou', facts).trocas).toEqual([]);
    expect(parseIntent('obrigado pela ajuda', facts).corrigido).toBeUndefined();
  });
});

describe('a IA conhece os comandos reais', () => {
  it('a lista de comandos vai no contexto da IA e na ajuda', () => {
    const ctx = SYSTEM_PROMPT;
    for (const [, exemplo] of COMANDOS) expect(ctx).toContain(exemplo);
    expect(HELP_TEXT).toContain('aportei 86 no cofrinho');
  });
});
