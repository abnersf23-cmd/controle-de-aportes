import { describe, expect, it } from 'vitest';
import { amountsIn, answerKey, calcAnswer, focusSections, parseCalc, parseGlossary, parseRate, pedeAnalise, suggest, triage } from './cifraTriagem';
import { parseIntent } from './cifra';
import { nameKey } from './text';

const facts = { cdi: 14.9, goals: { netRate: 11.4 } };

describe('triagem do Cifra: calculadora', () => {
  it('lê taxas, prazos e valores', () => {
    expect(parseRate(nameKey('a 1% ao mês'))).toMatchObject({ mes: 1 });
    expect(parseRate(nameKey('a 12% ao ano')).mes).toBeCloseTo(0.9489, 3);
    expect(parseRate(nameKey('110% do CDI'), facts).label).toMatch(/do CDI/);
    expect(parseRate(nameKey('100% do CDI'), {})).toEqual({ missingCdi: true });
    expect(amountsIn(nameKey('guardando 200 por mês até 5 mil')).map(a => a.value)).toEqual([200, 5000]);
  });
  it('quanto rende', () => {
    const i = parseCalc('quanto rende 1000 em 12 meses a 1%?', facts);
    expect(i).toMatchObject({ kind: 'rende', inicial: 1000, meses: 12 });
    expect(calcAnswer(i, facts).text).toMatch(/R\$\s?1\.126,83/);
  });
  it('tempo até a meta, sem taxa usa a da carteira e avisa', () => {
    const i = parseCalc('guardando 200 por mês, quando chego em 5 mil?', facts);
    expect(i).toMatchObject({ kind: 'tempo-meta', mensal: 200, meta: 5000 });
    expect(calcAnswer(i, facts).text).toMatch(/Taxa usada: 11,4% a\.a\./);
  });
  it('usa o investido de hoje quando a frase fala do patrimônio', () => {
    const i = parseCalc('quanto meu patrimônio vai ter em 5 anos aportando 500 por mês?', { ...facts, invested: 8000 });
    expect(i).toMatchObject({ kind: 'rende', inicial: 8000, mensal: 500, meses: 60 });
    expect(calcAnswer(i, { ...facts, invested: 8000 }).text).toMatch(/seu investido hoje/);
  });
  it('aporte para meta e parcela', () => {
    expect(parseCalc('quanto preciso guardar por mês para ter 10 mil em 2 anos?', facts)).toMatchObject({ kind: 'aporte-meta', meta: 10000, meses: 24 });
    const p = parseCalc('parcela de 3000 em 10x a 2% ao mês', facts);
    expect(p).toMatchObject({ kind: 'parcela', valor: 3000, n: 10 });
    expect(calcAnswer(p, facts).text).toMatch(/parcela de R\$\s?333,98/);
  });
  it('frases de ação e perguntas prontas não viram conta', () => {
    expect(parseCalc('gastei 300 em 3x no mercado', facts)).toBeNull();
    expect(parseCalc('muda o plano para 600', facts)).toBeNull();
    expect(parseCalc('quando chego em 10 mil?', facts)).toBeNull();
    expect(parseCalc('e se eu aportar 300?', facts)).toBeNull();
  });
  it('glossário só para pergunta de conceito', () => {
    expect(parseGlossary('o que é CDI?').text).toMatch(/CDI/);
    expect(parseGlossary('o que é tesouro selic?').text).toMatch(/^Tesouro Selic/);
    expect(parseGlossary('o que é melhor, CDB ou Tesouro?')).toBeNull();
    expect(parseGlossary('qual meu saldo?')).toBeNull();
  });
});

describe('triagem do Cifra: quando usar a IA', () => {
  it('pergunta de análise vai para a IA com esforço alto', () => {
    expect(triage('vale a pena antecipar as parcelas do consignado?')).toEqual({ nivel: 'ia', esforco: 'alto' });
    expect(triage('qual a melhor estratégia para quitar minhas dívidas?').esforco).toBe('alto');
  });
  it('pergunta de análise sobre um número pronto vai para a IA', () => {
    const q = 'como diversificar minha carteira com pouco dinheiro?';
    expect(parseIntent(q, {}).type).toBe('patrimonio');
    expect(pedeAnalise(q, parseIntent(q, {}))).toBe(true);
    expect(triage(q)).toMatchObject({ nivel: 'ia', esforco: 'alto' });
    expect(pedeAnalise('quanto tenho investido?', parseIntent('quanto tenho investido?', {}))).toBe(false);
    expect(pedeAnalise('gastei 20 no uber', parseIntent('gastei 20 no uber', {}))).toBe(false);
  });
  it('dúvida livre mais longa vai com esforço médio', () => {
    expect(triage('me conta como funciona o rendimento de um título que paga juros semestrais')).toEqual({ nivel: 'ia', esforco: 'medio' });
  });
  it('pergunta curta ou com erro de digitação vira "você quis dizer?"', () => {
    const t = triage('saldoo da contaa');
    expect(t.nivel).toBe('sugestao');
    expect(t.sugestoes[0][0]).toBe('Saldo da conta');
    expect(triage('dividendos').sugestoes.map(s => s[0])).toContain('Proventos');
  });
  it('as sugestões são perguntas que o Cifra responde sem IA', () => {
    for (const [, ask] of suggest('saldo sobra vence aporte patrimonio gasto salario meta reserva proventos resumo', 30))
      expect(parseIntent(ask, {}).type).not.toBe('ia');
  });
  it('manda só as seções que importam', () => {
    expect(focusSections('vale a pena antecipar a parcela?')).toContain('contas_do_mes');
    expect(focusSections('como diversificar a carteira?')).toEqual(['plano_de_aporte', 'investimentos']);
    expect(focusSections('oi tudo bem com você hoje')).toEqual(['conta_corrente', 'investimentos']);
  });
  it('mesma pergunta + mesmos números = mesma chave', () => {
    const ctx = { hoje: '2026-12-27', a: 1 };
    expect(answerKey('Vale a pena?', ctx)).toBe(answerKey('vale a pena', ctx));
    expect(answerKey('vale a pena', ctx)).not.toBe(answerKey('vale a pena', { ...ctx, a: 2 }));
  });
});
