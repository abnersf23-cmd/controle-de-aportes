import { describe, expect, it } from 'vitest';
import { corrigirFala, falaParaTexto, respostaCurta } from './vozNumeros';

describe('falaParaTexto: números falados viram algarismos', () => {
  it.each([
    ['gastei trinta e dois e cinquenta no almoço', 'gastei 32,50 no almoço'],
    ['quanto falta para a meta de vinte mil', 'quanto falta para a meta de 20000'],
    ['gastei vinte reais no uber', 'gastei 20 no uber'],
    ['paguei cento e vinte e três reais e quarenta centavos', 'paguei 123,40'],
    ['paguei mil duzentos e cinquenta na faculdade', 'paguei 1250 na faculdade'],
    ['dois mil e vinte e seis', '2026'],
    ['um milhão', '1000000'],
    ['quanto rende mil em doze meses a um por cento', 'quanto rende 1000 em 12 meses a 1%'],
    ['parcela de três mil em dez vezes', 'parcela de 3000 em 10 vezes'],
    ['taxa de dez vírgula cinco', 'taxa de 10,5'],
    ['gastei cinco e noventa e nove no café', 'gastei 5,99 no café'],
    ['cem reais', '100'],
    ['rende cento e dez por cento do cdi', 'rende 110% do cdi'],
    ['quanto tenho na conta', 'quanto tenho na conta'],
    ['lancei um gasto de quinze', 'lancei um gasto de 15'],
    ['Gastei Trinta E Dois E Cinquenta', 'Gastei 32,50'],
    ['', '']
  ])('%s', (fala, esperado) => expect(falaParaTexto(fala)).toBe(esperado));
});

describe('respostaCurta: sim / não / desfazer por voz', () => {
  it.each([
    ['sim', 'sim'],
    ['Sim, pode', 'sim'],
    ['confirmo', 'sim'],
    ['não', 'nao'],
    ['cancela', 'nao'],
    ['desfazer', 'desfazer'],
    ['desfaz isso', 'desfazer'],
    ['quanto tenho na conta', null]
  ])('%s', (fala, esperado) => expect(respostaCurta(fala)).toBe(esperado));
});

describe('corrigirFala: erros típicos do reconhecedor', () => {
  it.each([
    ['quanto tempo na conta', 'quanto tenho na conta'],
    ['gastei trinta e dois cinquenta no almoço', 'gastei 32,50 no almoço'],
    ['enquanto falta para a meta de vinte mil', 'quanto falta para a meta de 20000'],
    ['Castei 32 e 50 no almoço.', 'gastei 32,50 no almoço'],
    ['Quanto falta para a meta de 20 mil?', 'Quanto falta para a meta de 20000'],
    ['tem versão nova', 'tem versão nova'],
    ['parcela de doze meses', 'parcela de 12 meses'],
    ['a porta e 86 no cofre', 'aportei 86 no cofrinho'],
    ['a porta e oitenta e seis no cofrinho', 'aportei 86 no cofrinho'],
    ['porta e 86 no cofrinho', 'aportei 86 no cofrinho'],
    ['a porta da geladeira', 'a porta da geladeira']
  ])('%s', (fala, esperado) => expect(corrigirFala(fala)).toBe(esperado));
});
