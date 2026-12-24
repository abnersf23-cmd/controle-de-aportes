import { describe, expect, it } from 'vitest';
import { parseIntent, parseTarget, respond as raw } from './cifra';

// brl() usa espaço fino (não separável); troca por espaço comum para comparar.
const respond = (i, f) => {
  const r = raw(i, f);
  return { ...r, text: r.text.replace(/\u00a0/g, ' ') };
};

const facts = {
  hasAccount: true,
  ipca12m: 4.82,
  net: {
    gross: 1567.75,
    net: 1566.46,
    tax: 1.29,
    items: [
      {
        id: 1,
        name: 'Tesouro Selic',
        kind: 'fixed',
        mode: 'regressive',
        gross: 409.65,
        net: 408.24,
        tax: 1.4,
        iof: 0.51,
        ir: 0.89,
        gain: 4.65,
        netGain: 3.24,
        nextDrop: { date: '2027-01-14', inDays: 21, kind: 'iof', from: 3, to: 0, saving: 0.4 },
        real: 1.1,
        inflation: 2.14,
        estimated: true,
        check: null
      },
      {
        id: 2,
        name: 'Cofrinho',
        kind: 'fixed',
        mode: 'regressive',
        gross: 300.28,
        net: 300,
        tax: 0.28,
        iof: 0,
        ir: 0.28,
        gain: 2,
        netGain: 1.72,
        nextDrop: null,
        real: -0.5,
        inflation: 2.22,
        estimated: false,
        check: { date: '2026-12-24', diff: 0, status: 'ok' }
      },
      { id: 3, name: 'Caixa', kind: 'account', mode: 'none', gross: 333.73, net: 333.73, tax: 0, check: null }
    ]
  },
  goals: {
    monthly: 460,
    netRate: 10.49,
    rows: [
      { target: 10000, reached: false, progress: 15.7, missing: 8433.54, date: new Date(2028, 4, 1), dateReal: new Date(2028, 6, 1) },
      { target: 100000, reached: false, progress: 1.6, missing: 98433.54, date: null }
    ]
  }
};

describe('Cifra: líquido, real, metas e banco', () => {
  it('entende as frases', () => {
    expect(parseIntent('quanto rendi líquido?', facts).type).toBe('liquido');
    expect(parseIntent('quanto de imposto se eu sacar tudo', facts).type).toBe('liquido');
    expect(parseIntent('imposto do tesouro selic', facts)).toEqual({ type: 'liquido', bucketId: 1 });
    expect(parseIntent('tive ganho real acima da inflação?', facts).type).toBe('real');
    expect(parseIntent('quando chego em 10 mil?', facts)).toEqual({ type: 'metas', target: 10000 });
    expect(parseIntent('e o 1 milhão?', facts)).toEqual({ type: 'metas', target: 1e6 });
    expect(parseIntent('o cofrinho bate com o banco?', facts)).toEqual({ type: 'conferir', bucketId: 2 });
    // não atrapalha o que já existia
    expect(parseIntent('muda o plano para 600', facts).type).toBe('plano-valor');
    expect(parseIntent('gastei 20 no uber', facts).type).toBe('gasto');
  });
  it('lê metas', () => {
    expect(parseTarget('100k')).toBe(100000);
    expect(parseTarget('500 mil')).toBe(500000);
  });
  it('responde com os números do app', () => {
    const all = respond({ type: 'liquido', bucketId: null }, facts).text;
    expect(all).toContain('R$ 1.566,46');
    expect(all).toContain('O IOF zera em 14/01');
    expect(respond({ type: 'liquido', bucketId: 1 }, facts).text).toContain('líquido R$ 408,24');
    expect(respond({ type: 'real', bucketId: 2 }, facts).mood).toBe('alerta');
    const goal = respond({ type: 'metas', target: 10000 }, facts);
    expect(goal.text).toContain('mai/2028');
    expect(goal.goTo).toBe('carteira/metas');
    expect(respond({ type: 'metas', target: 100000 }, facts).text).toContain('não dá para prever');
    expect(respond({ type: 'conferir', bucketId: 2 }, facts).text).toContain('bateu');
    expect(respond({ type: 'conferir', bucketId: null }, facts).text).toContain('Tesouro Selic: ainda não conferido');
  });
});
