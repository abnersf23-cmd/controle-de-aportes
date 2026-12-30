import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TextoCifra, { blocos } from './TextoCifra';

describe('texto da IA com markdown básico', () => {
  it('negrito e lista viram elementos, sem ** na tela', () => {
    const html = renderToStaticMarkup(
      <TextoCifra texto={'Você tem **R$ 900,00** no cofrinho.\n\n- Aporte: **R$ 86**\n- Meta: 10 mil\n1. primeiro\n2. segundo'} />
    );
    expect(html).toContain('<strong>R$ 900,00</strong>');
    expect(html).toContain('<ul');
    expect(html).toContain('<li>Aporte: <strong>R$ 86</strong></li>');
    expect(html).toContain('<ol');
    expect(html).not.toContain('**');
  });
  it('HTML no texto continua texto (nada vira código)', () => {
    const html = renderToStaticMarkup(<TextoCifra texto={'<img src=x onerror=alert(1)> **oi**'} />);
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
  });
  it('texto simples fica igual', () => {
    expect(blocos('Sua conta tem R$ 10,00 hoje.')).toEqual([{ tipo: 'p', linhas: ['Sua conta tem R$ 10,00 hoje.'] }]);
  });
});
