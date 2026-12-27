import { describe, expect, it } from 'vitest';
import { CALC_TOOLS, anteciparOuInvestir, anualParaMensal, aporteParaMeta, jurosCompostos, mesesAteMeta, parcela, runCalcTool } from './cifraCalc.js';

describe('calculadora da Cifra', () => {
  it('juros compostos', () => {
    expect(jurosCompostos({ inicial: 1000, taxaMes: 1, meses: 12 }).final).toBe(1126.83);
    expect(jurosCompostos({ mensal: 100, taxaMes: 0, meses: 10 })).toMatchObject({ final: 1000, juros: 0 });
  });
  it('taxa anual para mensal', () => {
    expect(anualParaMensal(12)).toBeCloseTo(0.9489, 4);
  });
  it('meses até a meta e nunca chega', () => {
    expect(mesesAteMeta({ mensal: 500, taxaMes: 0, meta: 5000 }).meses).toBe(10);
    expect(mesesAteMeta({ inicial: 100, meta: 5000 }).meses).toBeNull();
  });
  it('aporte para a meta', () => {
    const r = aporteParaMeta({ meta: 1200, taxaMes: 0, meses: 12 });
    expect(r.mensal).toBe(100);
  });
  it('parcela Price', () => {
    expect(parcela({ valor: 3000, taxaMes: 2, n: 10 }).parcela).toBe(333.98);
    expect(parcela({ valor: 1000, taxaMes: 0, n: 4 })).toMatchObject({ parcela: 250, juros: 0 });
  });
  it('antecipar x investir', () => {
    expect(anteciparOuInvestir({ parcela: 500, restantes: 12, taxaDividaMes: 3, taxaInvestMes: 0.9 }).melhor).toBe('antecipar');
    expect(anteciparOuInvestir({ parcela: 500, restantes: 12, taxaDividaMes: 0, taxaInvestMes: 0.9 }).melhor).toBe('investir');
  });
  it('ferramentas da IA batem com as funções', () => {
    expect(CALC_TOOLS.map(t => t.name)).toEqual([
      'juros_compostos',
      'meses_ate_meta',
      'aporte_para_meta',
      'parcela',
      'antecipar_ou_investir',
      'converter_taxa'
    ]);
    expect(runCalcTool('parcela', { valor: 3000, taxa_mes: 2, n: 10 }).parcela).toBe(333.98);
    expect(() => runCalcTool('nada', {})).toThrow(/desconhecida/);
  });
});
