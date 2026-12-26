import { describe, expect, it } from 'vitest';
import { climate, fatFor, resolveFace } from './cifraLook';
import { MOODS, OUTFITS, pigSvg } from './cifraArt';

describe('porquinho engorda com o patrimônio', () => {
  it('cresce 4% a cada meta, até 16%', () => {
    expect(fatFor(0)).toBe(1);
    expect(fatFor(9999)).toBe(1);
    expect(fatFor(10000)).toBeCloseTo(1.04);
    expect(fatFor(60000)).toBeCloseTo(1.12);
    expect(fatFor(5e6)).toBeCloseTo(1.16);
  });
});

describe('clima do mês', () => {
  it('suor com mês negativo; animado com salário em até 2 dias', () => {
    expect(climate({ hasAccount: true, projected: -10, today: '2026-12-26', incomes: [] })).toBe('suor');
    expect(climate({ hasAccount: true, projected: 10, today: '2026-12-26', incomes: [{ date: '2026-12-28' }] })).toBe('animado');
    expect(climate({ hasAccount: true, projected: 10, today: '2026-12-26', incomes: [{ date: '2026-12-30' }] })).toBe(null);
    expect(climate(null)).toBe(null);
  });
});

describe('qual cara a Cifra faz', () => {
  it('aviso de aporte e gasto vence o humor da tela', () => {
    expect(resolveFace('alerta', { event: { type: 'aporte' } })).toMatchObject({ mood: 'feliz', effect: 'aporte' });
    expect(resolveFace('calma', { event: { type: 'gasto' } })).toMatchObject({ mood: 'ai', effect: 'gasto' });
    expect(resolveFace('calma', { event: { type: 'meta' } }).mood).toBe('comemorando');
  });
  it('calma vira cochilo, olhar ou feliz', () => {
    expect(resolveFace('calma', { sleeping: true }).mood).toBe('dormindo');
    expect(resolveFace('calma', { looking: true }).mood).toBe('olhando');
    expect(resolveFace('calma', {}).mood).toBe('feliz');
  });
  it('alerta do mês negativo vira gotinha de suor, mas não se tiver ação esperando ok', () => {
    expect(resolveFace('alerta', { climate: 'suor' }).mood).toBe('suor');
    expect(resolveFace('alerta', { climate: 'suor', pending: true }).mood).toBe('alerta');
  });
});

describe('desenho', () => {
  it('gera SVG para todos os humores e roupas, sem texto de fora', () => {
    for (const m of MOODS) expect(pigSvg({ mood: m, u: 't' })).toContain('url(#tb)');
    for (const o of Object.keys(OUTFITS)) expect(pigSvg({ mood: 'feliz', u: 't', outfit: o }).length).toBeGreaterThan(500);
    expect(pigSvg({ mood: 'feliz', outfit: 'app', years: 2 })).toContain('2 anos');
    expect(pigSvg({ mood: 'feliz', effect: 'aporte' })).toContain('cf-coin-in');
  });
});
