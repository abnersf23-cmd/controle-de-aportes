import { describe, expect, it } from 'vitest';
import { TEMAS, activeTheme, easter, lastFriday, nextOccurrence, nthSunday } from './temas';

const D = (y, m, d) => new Date(y, m - 1, d);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const at = (y, m, d, o) => activeTheme(D(y, m, d), o)?.id || null;

describe('datas móveis', () => {
  it('Páscoa (conferido com calendários publicados)', () => {
    expect(ymd(easter(2025))).toBe('2025-04-20');
    expect(ymd(easter(2026))).toBe('2026-04-05');
    expect(ymd(easter(2027))).toBe('2027-03-28');
  });
  it('Dia das Mães, Dia dos Pais e Black Friday', () => {
    expect(ymd(nthSunday(2027, 5, 2))).toBe('2027-05-09');
    expect(ymd(nthSunday(2027, 8, 2))).toBe('2027-08-08');
    expect(ymd(lastFriday(2026, 11))).toBe('2026-11-27');
    expect(ymd(lastFriday(2027, 11))).toBe('2027-11-26');
  });
});

describe('qual tema vale no dia', () => {
  it('datas fixas e de mês inteiro', () => {
    expect(at(2026, 12, 26)).toBe('natal');
    expect(at(2026, 12, 27)).toBe('anonovo');
    expect(at(2027, 1, 2)).toBe('anonovo');
    expect(at(2027, 1, 3)).toBe(null);
    expect(at(2027, 6, 5)).toBe('junina');
    expect(at(2027, 6, 11)).toBe('namorados'); // passa na frente da Festa Junina
    expect(at(2027, 9, 7)).toBe('independencia');
    expect(at(2027, 10, 12)).toBe('criancas');
  });
  it('Carnaval 2027 vai da sexta 05/02 à Quarta de Cinzas 10/02', () => {
    expect(at(2027, 2, 4)).toBe(null);
    expect(at(2027, 2, 5)).toBe('carnaval');
    expect(at(2027, 2, 10)).toBe('carnaval');
    expect(at(2027, 2, 11)).toBe(null);
  });
  it('Halloween só se ligado', () => {
    expect(at(2027, 10, 31)).toBe(null);
    expect(at(2027, 10, 31, { halloween: true })).toBe('halloween');
  });
  it('aniversário vale a semana toda e passa na frente de tudo', () => {
    expect(at(2027, 12, 10, { aniversario: '12-12' })).toBe('niver');
    expect(at(2027, 12, 15, { aniversario: '12-12' })).toBe('niver');
    expect(at(2027, 12, 16, { aniversario: '12-12' })).toBe('natal');
    // Virada de ano: aniversário em 01/01 já aparece em 29/12.
    expect(at(2027, 12, 29, { aniversario: '01-01' })).toBe('niver');
    const t = activeTheme(D(2027, 3, 15), { aniversario: '03-15', nome: 'Ana' });
    expect(t.titulo).toBe('Feliz aniversário, Ana!');
  });
  it('aniversário da Cifra conta os anos e não aparece no próprio dia em que ela chegou', () => {
    expect(at(2026, 12, 26, { instalado: '2026-12-26' })).toBe('natal');
    const t = activeTheme(D(2027, 12, 27), { instalado: '2026-12-26' });
    expect(t.id).toBe('app');
    expect(t.anos).toBe(1);
    expect(t.nome).toBe('Aniversário da Cifra');
    expect(t.titulo).toBe('A Cifra faz 1 ano!');
    expect(at(2027, 12, 29, { instalado: '2026-12-26' })).toBe('anonovo');
  });
});

describe('próxima vez', () => {
  it('mostra o intervalo e se já está valendo', () => {
    const natal = TEMAS.find(t => t.id === 'natal');
    expect(nextOccurrence(natal, D(2026, 12, 26)).agora).toBe(true);
    const pascoa = TEMAS.find(t => t.id === 'pascoa');
    const n = nextOccurrence(pascoa, D(2026, 12, 26));
    expect(ymd(n.inicio)).toBe('2027-03-22');
    expect(ymd(n.fim)).toBe('2027-03-28');
  });
});
