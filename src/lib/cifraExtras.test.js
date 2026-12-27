import { describe, expect, it } from 'vitest';
import { parseIntent, respond } from './cifra';
import { freeToSpend, reserveLevel } from './cifraExtras';
import { TEMAS, NIVER, APP_NIVER } from './temas';

const base = {
  month: '2026-12',
  today: '2026-12-10',
  hasAccount: true,
  balance: 1500,
  projected: 1500,
  bills: [],
  incomes: [],
  keepPct: 20,
  keepMin: 100,
  accountPct: 0,
  plan: { monthly: 600, actual: 400, missing: 200, rows: [] },
  buckets: []
};

describe('Cifra: frases dos temas', () => {
  it('reconhece presente, Black Friday e "dá para comprar"', () => {
    expect(parseIntent('quanto posso gastar no presente do dia das mães?', base)).toMatchObject({ type: 'livre', motivo: 'o presente do Dia das Mães' });
    expect(parseIntent('quanto posso gastar no presente do dia dos pais?', base)).toMatchObject({ type: 'livre', motivo: 'o presente do Dia dos Pais' });
    expect(parseIntent('quanto posso gastar no dia dos namorados?', base)).toMatchObject({ type: 'livre', motivo: 'o Dia dos Namorados' });
    expect(parseIntent('dá para comprar um fone de 300?', base)).toMatchObject({ type: 'livre', amount: 300 });
    expect(parseIntent('quanto posso gastar na black friday?', base)).toMatchObject({ type: 'livre', motivo: 'a Black Friday' });
  });
  it('gasto feito continua sendo lançamento, não pergunta', () => {
    expect(parseIntent('gastei 150 no presente', base)).toMatchObject({ type: 'gasto', amount: 150 });
  });
  it('reconhece crescimento, metas do ano, resumo, proventos, renda passiva e reserva', () => {
    expect(parseIntent('quanto meu patrimônio cresceu?', base).type).toBe('crescimento');
    expect(parseIntent('revisar minhas metas para o ano novo', base).type).toBe('revisar-metas');
    expect(parseIntent('resumo do mês', base)).toMatchObject({ type: 'resumo', previous: false });
    expect(parseIntent('como foi o mês passado?', base)).toMatchObject({ type: 'resumo', previous: true });
    expect(parseIntent('quanto meus investimentos renderam neste mês?', base)).toMatchObject({ type: 'resumo', focus: 'rendeu' });
    expect(parseIntent('quanto vou receber de proventos?', base).type).toBe('proventos');
    expect(parseIntent('minha renda passiva cobre a meta?', base).type).toBe('renda-passiva');
    expect(parseIntent('como está minha reserva?', base).type).toBe('reserva');
  });
  it('todo tema tem uma ação que a Cifra sabe responder sem IA', () => {
    for (const t of [...TEMAS, NIVER, APP_NIVER]) {
      expect(t.acao, t.id).toHaveLength(2);
      expect(parseIntent(t.acao[1], base).type, t.id).not.toBe('ia');
    }
  });
});

describe('Quanto dá para gastar', () => {
  it('desconta colchão e o aporte que falta', () => {
    // 1500 − colchão 300 (20%) − falta 200 = 1000
    expect(freeToSpend(base)).toMatchObject({ cushion: 300, planLeft: 200, free: 1000 });
  });
  it('responde sim, "só adiando o aporte", apertado e não', () => {
    expect(respond(parseIntent('dá para comprar um fone de 300?', base), base)).toMatchObject({ mood: 'feliz' });
    expect(respond(parseIntent('dá para comprar algo de 1100?', base), base).text).toMatch(/adiando parte do aporte/);
    expect(respond(parseIntent('dá para comprar algo de 1400?', base), base).text).toMatch(/Apertado/);
    expect(respond(parseIntent('dá para comprar algo de 2000?', base), base).text).toMatch(/Não dá/);
  });
  it('sem valor, diz o máximo com a conta passo a passo', () => {
    const r = respond(parseIntent('quanto posso gastar no presente do dia das mães?', base), base);
    expect(r.text).toMatch(/até R\$\s?1\.000,00 para o presente do Dia das Mães/);
    expect(r.text).toMatch(/previsto no fim do mês/);
  });
  it('sem conta corrente pede para ativar', () => {
    expect(respond({ type: 'livre' }, { ...base, hasAccount: false })).toMatchObject({ goTo: 'conta' });
  });
});

describe('Termômetro da reserva', () => {
  it('níveis por meses cobertos', () => {
    expect(reserveLevel(0.5, 6).id).toBe('perigo');
    expect(reserveLevel(2, 6).id).toBe('atencao');
    expect(reserveLevel(4, 6).id).toBe('quase');
    expect(reserveLevel(6, 6).id).toBe('protegido');
    expect(reserveLevel(3, 3).id).toBe('protegido');
  });
  it('a Cifra explica o termômetro', () => {
    const f = { ...base, reserve: { balance: 2000, average: 1000, months: 6, covered: 2, target: 6000, missing: 4000, monthsToGoal: 20 } };
    expect(respond({ type: 'reserva' }, f).text).toMatch(/Atenção.*cobrem 2 meses/);
  });
});

describe('Resumo do mês e crescimento', () => {
  it('usa os números do Fechamento', () => {
    const closing = {
      month: '2026-12',
      closed: false,
      sheet: { bills: 2000, billsDelta: -100, savingsRate: 15 },
      contributed: 500,
      withdrawn: 0,
      plan: { monthly: 600, actual: 500 },
      over: [],
      patrimony: { change: 560, earned: 60, changePct: 5 }
    };
    const r = respond({ type: 'resumo' }, { ...base, closing });
    expect(r.text).toMatch(/Parcial de dezembro/);
    expect(r.text).toMatch(/rendeu R\$\s?60,00/);
    expect(r.goTo).toBe('fechamento');
  });
  it('crescimento desde o primeiro mês', () => {
    const r = respond({ type: 'crescimento' }, { ...base, growth: { from: '2025-01', start: 100, now: 5100, growth: 5000, invested: 4800, gain: 300 } });
    expect(r.text).toMatch(/Desde jan\/2025.*\+R\$\s?5\.000,00/);
  });
});
