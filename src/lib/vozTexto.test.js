import { describe, expect, it } from 'vitest';
import { extenso, frasesParaFala, reais, textoParaFala } from './vozTexto';

describe('voz do Cifra: números por extenso', () => {
  it('inteiros', () => {
    expect(extenso(0)).toBe('zero');
    expect(extenso(1)).toBe('um');
    expect(extenso(16)).toBe('dezesseis');
    expect(extenso(21)).toBe('vinte e um');
    expect(extenso(100)).toBe('cem');
    expect(extenso(101)).toBe('cento e um');
    expect(extenso(1000)).toBe('mil');
    expect(extenso(1200)).toBe('mil e duzentos');
    expect(extenso(2050)).toBe('dois mil e cinquenta');
    expect(extenso(2184)).toBe('dois mil, cento e oitenta e quatro');
    expect(extenso(4169)).toBe('quatro mil, cento e sessenta e nove');
    expect(extenso(20000)).toBe('vinte mil');
    expect(extenso(1000000)).toBe('um milhão');
    expect(extenso(1500000)).toBe('um milhão e quinhentos mil');
    expect(extenso(2026)).toBe('dois mil e vinte e seis');
  });

  it('reais e centavos', () => {
    expect(reais(2184.37)).toBe('dois mil, cento e oitenta e quatro reais e trinta e sete centavos');
    expect(reais(1)).toBe('um real');
    expect(reais(0.5)).toBe('cinquenta centavos');
    expect(reais(0.01)).toBe('um centavo');
    expect(reais(0)).toBe('zero real');
    expect(reais(2000000)).toBe('dois milhões de reais');
    expect(reais(-50)).toBe('menos cinquenta reais');
  });
});

describe('voz do Cifra: texto para fala', () => {
  it('valores em R$', () => {
    expect(textoParaFala('Você tem R$ 2.184,37 na conta.')).toBe('Você tem dois mil, cento e oitenta e quatro reais e trinta e sete centavos na conta.');
    expect(textoParaFala('Lancei R$ 32,50 em comer fora.')).toBe('Lancei trinta e dois reais e cinquenta centavos em comer fora.');
    expect(textoParaFala('Sobra R$ 300')).toBe('Sobra trezentos reais');
    expect(textoParaFala('Saldo: -R$ 45,10')).toBe('Saldo: menos quarenta e cinco reais e dez centavos');
    expect(textoParaFala('R$ 1,2 mil')).toBe('mil e duzentos reais');
    expect(textoParaFala('teto de US$ 4,00')).toBe('teto de quatro dólares');
  });

  it('percentuais, datas, horas, vezes e ordinais', () => {
    expect(textoParaFala('Rendeu 12,5% no ano')).toBe('Rendeu doze vírgula cinco por cento no ano');
    expect(textoParaFala('A meta está em 100%.')).toBe('A meta está em cem por cento.');
    expect(textoParaFala('Tesouro em 40%')).toBe('Tesouro em quarenta por cento');
    expect(textoParaFala('Vence em 30/12/2026.')).toBe('Vence em trinta de dezembro de dois mil e vinte e seis.');
    expect(textoParaFala('Cai dia 01/01')).toBe('Cai dia primeiro de janeiro');
    expect(textoParaFala('2026-12-28')).toBe('vinte e oito de dezembro de dois mil e vinte e seis');
    expect(textoParaFala('às 14h30')).toBe('às catorze horas e trinta');
    expect(textoParaFala('parcela em 10x')).toBe('parcela em dez vezes');
    expect(textoParaFala('o 2º mês')).toBe('o segundo mês');
  });

  it('números soltos', () => {
    expect(textoParaFala('Faltam 12 meses')).toBe('Faltam doze meses');
    expect(textoParaFala('cresceu 1,5 ponto')).toBe('cresceu um vírgula cinco ponto');
    expect(textoParaFala('20.000 de meta')).toBe('vinte mil de meta');
  });

  it('tira emojis, markdown e símbolos', () => {
    expect(textoParaFala('Parabéns! 🎉🚀 Você chegou lá ✅')).toBe('Parabéns! Você chegou lá');
    expect(textoParaFala('**Atenção**: gasto alto → corte o lazer')).toBe('Atenção: gasto alto, corte o lazer');
    expect(textoParaFala('- item um\n- item dois')).toBe('item um item dois');
    expect(textoParaFala('veja https://exemplo.com agora')).toBe('veja agora');
    expect(textoParaFala('')).toBe('');
    expect(textoParaFala(null)).toBe('');
  });
});

describe('voz do Cifra: frases', () => {
  it('divide por frases e corta frase longa', () => {
    expect(frasesParaFala('Oi, Abner! Eu sou o Cifra. Tudo certo?')).toEqual(['Oi, Abner!', 'Eu sou o Cifra.', 'Tudo certo?']);
    const longa = `Neste mês você gastou ${Array.from({ length: 30 }, (_, i) => `item ${i + 1}`).join(', ')}.`;
    const partes = frasesParaFala(longa, 200);
    expect(partes.length).toBeGreaterThan(1);
    expect(partes.every(p => p.length <= 200)).toBe(true);
  });

  it('nada para falar vira lista vazia', () => {
    expect(frasesParaFala('🎉 ✅')).toEqual([]);
    expect(frasesParaFala('   ')).toEqual([]);
  });
});
