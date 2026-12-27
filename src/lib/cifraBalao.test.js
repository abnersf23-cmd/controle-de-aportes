import { describe, expect, it } from 'vitest';
import { balloonState, tipSignature } from './cifraBalao';

describe('Balão da Cifra', () => {
  it('a assinatura ignora os números', () => {
    const a = tipSignature('inicio', { tip: { text: 'Saldo R$ 100,00, faltam 3 contas.', mood: 'calma' } });
    const b = tipSignature('inicio', { tip: { text: 'Saldo R$ 98,50, faltam 2 contas.', mood: 'calma' } });
    const c = tipSignature('inicio', { tip: { text: '1 conta atrasada.', mood: 'alerta' } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
  it('sempre aberto: some só se você ocultou esta dica', () => {
    expect(balloonState({ mode: 'aberto', sig: 'x' })).toBe('inteira');
    expect(balloonState({ mode: 'aberto', sig: 'x', hidden: 'x' })).toBe('sinal');
    expect(balloonState({ mode: 'aberto', sig: 'y', hidden: 'x' })).toBe('inteira');
  });
  it('discreto: pontinho quando é novidade; clicar abre', () => {
    expect(balloonState({ mode: 'discreto', sig: 'x', seen: 'w' })).toBe('sinal-novo');
    expect(balloonState({ mode: 'discreto', sig: 'x', seen: 'x' })).toBe('sinal');
    expect(balloonState({ mode: 'discreto', sig: 'x', seen: 'x', open: true })).toBe('inteira');
  });
});
