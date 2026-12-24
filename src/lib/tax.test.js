import { describe, expect, it } from 'vitest';
import { inflationFactor, iofRate, irRate, netPosition, nextTaxDrop, realGain, taxLots, taxMode, withdrawalTax } from './tax';
import { realBalance } from './finance';

const cdb = { id: 'b', rate_type: 'custom', base_rate: 12, rate_history: [{ rate: 12, start_date: '2025-01-01' }] };

describe('tabelas', () => {
  it('IR regressivo por faixa de dias', () => {
    expect(irRate(1)).toBe(22.5);
    expect(irRate(180)).toBe(22.5);
    expect(irRate(181)).toBe(20);
    expect(irRate(360)).toBe(20);
    expect(irRate(361)).toBe(17.5);
    expect(irRate(720)).toBe(17.5);
    expect(irRate(721)).toBe(15);
  });
  it('IOF regressivo nos 30 primeiros dias', () => {
    expect(iofRate(1)).toBe(96);
    expect(iofRate(15)).toBe(50);
    expect(iofRate(29)).toBe(3);
    expect(iofRate(30)).toBe(0);
    expect(iofRate(400)).toBe(0);
  });
  it('modo de imposto padrão por tipo de bucket', () => {
    expect(taxMode(cdb)).toBe('regressive');
    expect(taxMode({ rate_type: 'fed' })).toBe('none');
    expect(taxMode({ kind: 'account' })).toBe('none');
    expect(taxMode({ kind: 'stocks' })).toBe('none');
    expect(taxMode({ rate_type: 'cdi', tax: 'exempt' })).toBe('exempt');
  });
});

describe('lotes e líquido', () => {
  const contribs = [
    { date: '2025-01-02', amount: 1000 },
    { date: '2025-06-02', amount: 500 },
    { date: '2025-07-01', amount: -300 }
  ];
  it('soma dos lotes bate com o saldo bruto do app', () => {
    const asOf = '2025-12-01';
    const lots = taxLots(cdb, contribs, asOf);
    const gross = lots.reduce((s, l) => s + l.gross, 0);
    expect(gross).toBeCloseTo(realBalance(cdb, contribs, asOf).balance, 1);
  });
  it('saque consome primeiro o lote mais antigo (PEPS)', () => {
    const lots = taxLots(cdb, contribs, '2025-12-01');
    expect(lots).toHaveLength(2);
    expect(lots[0].date).toBe('2025-01-02');
    expect(lots[0].principal).toBeLessThan(1000);
    expect(lots[0].principal).toBeGreaterThan(700);
    expect(lots[1].principal).toBe(500);
  });
  it('líquido = bruto − IOF − IR, com a alíquota de cada lote', () => {
    const p = netPosition(cdb, [{ date: '2025-01-02', amount: 1000 }], '2025-05-02');
    expect(p.iof).toBe(0);
    expect(p.ir).toBeCloseTo(p.gain * 0.225, 2);
    expect(p.net).toBeCloseTo(p.gross - p.ir, 2);
    const p2 = netPosition(cdb, [{ date: '2025-01-02', amount: 1000 }], '2027-02-02');
    expect(p2.ir).toBeCloseTo(p2.gain * 0.15, 2);
  });
  it('IOF entra antes de 30 dias e o IR incide sobre o que sobra', () => {
    const p = netPosition(cdb, [{ date: '2025-03-03', amount: 1000 }], '2025-03-13');
    const iof = (p.gain * iofRate(10)) / 100;
    expect(p.iof).toBeCloseTo(iof, 2);
    expect(p.ir).toBeCloseTo((p.gain - iof) * 0.225, 2);
  });
  it('isento não desconta nada', () => {
    const p = netPosition({ ...cdb, tax: 'exempt' }, [{ date: '2025-01-02', amount: 1000 }], '2025-05-02');
    expect(p.net).toBe(p.gross);
  });
  it('avisa a próxima queda de alíquota', () => {
    const lots = taxLots(cdb, [{ date: '2025-01-02', amount: 1000 }], '2025-06-20');
    const drop = nextTaxDrop(lots, 'regressive', '2025-06-20');
    expect(drop.kind).toBe('ir');
    expect(drop.from).toBe(22.5);
    expect(drop.to).toBe(20);
    expect(drop.date).toBe('2025-07-02');
    expect(drop.saving).toBeGreaterThan(0);
  });
  it('imposto de um saque parcial', () => {
    const c = [{ date: '2025-01-02', amount: 1000 }];
    const full = netPosition(cdb, c, '2025-05-02');
    const half = withdrawalTax(cdb, c, full.gross / 2, '2025-05-02');
    expect(half.ir).toBeCloseTo(full.ir / 2, 2);
  });
});

describe('inflação', () => {
  it('usa o IPCA de cada mês, proporcional aos dias', () => {
    const monthly = [
      { date: '2025-01-01', value: 1 },
      { date: '2025-02-01', value: 1 }
    ];
    expect(inflationFactor('2025-01-01', '2025-03-01', monthly).factor).toBeCloseTo(1.0201, 4);
    const half = inflationFactor('2025-01-01', '2025-01-16', monthly);
    expect(half.factor).toBeCloseTo(Math.pow(1.01, 15 / 31), 6);
    expect(half.estimated).toBe(false);
  });
  it('mês sem IPCA divulgado usa a média de 12 meses e marca estimativa', () => {
    const f = inflationFactor('2025-01-01', '2025-02-01', [], 12.6825);
    expect(f.factor).toBeCloseTo(1.01, 3);
    expect(f.estimated).toBe(true);
  });
  it('ganho real = líquido − aplicado corrigido pela inflação', () => {
    const p = netPosition(cdb, [{ date: '2025-01-02', amount: 1000 }], '2026-01-02');
    const r = realGain(p, { monthly: [], ipca12m: 5, asOf: '2026-01-02' });
    expect(r.keepUp).toBeCloseTo(1050, 0);
    expect(r.real).toBeCloseTo(p.net - r.keepUp, 2);
  });
});

describe('saque maior que o saldo', () => {
  it('o buraco é coberto pelo próximo aporte e o bruto bate com o saldo do app', () => {
    const contribs = [
      { date: '2025-01-02', amount: 100 },
      { date: '2025-01-10', amount: -102 },
      { date: '2025-02-03', amount: 300 }
    ];
    const lots = taxLots(cdb, contribs, '2025-06-02');
    expect(lots).toHaveLength(1);
    expect(lots.reduce((s, l) => s + l.gross, 0)).toBeCloseTo(realBalance(cdb, contribs, '2025-06-02').balance, 1);
  });
});
