import { describe, expect, it, vi } from 'vitest';
import { MODEL, ask, buildMessages, costOf, friendlyError, isValidKey, parseAskBody, replyText } from './cifraAI.js';

describe('cifraAI (processo principal)', () => {
  it('valida a chave', () => {
    expect(isValidKey('sk-ant-api03-abcdefghijklmnopqrstuvwxyz')).toBe(true);
    expect(isValidKey('minha-chave')).toBe(false);
  });
  it('valida o pedido e arruma o histórico', () => {
    expect(() => parseAskBody({ question: '' })).toThrow(/vazia/);
    expect(() => parseAskBody({ question: 'x'.repeat(1001) })).toThrow(/longa/);
    const p = parseAskBody({
      question: 'e no mês que vem?',
      context: { saldo: 10 },
      history: [
        { role: 'assistant', text: 'oi' },
        { role: 'user', text: 'quanto sobra?' },
        { role: 'assistant', text: 'R$ 10' },
        { role: 'user', text: 'pendente' }
      ]
    });
    expect(p.history).toEqual([
      { role: 'user', content: 'quanto sobra?' },
      { role: 'assistant', content: 'R$ 10' }
    ]);
    const msgs = buildMessages(p);
    expect(msgs.at(-1).role).toBe('user');
    expect(msgs.at(-1).content).toMatch(/"saldo":10/);
  });
  it('calcula o custo pelos tokens', () => {
    expect(costOf({ input_tokens: 3000, output_tokens: 1000 })).toEqual({ input: 3000, output: 1000, usd: 0.032 });
  });
  it('lê só o texto e trata recusa', () => {
    expect(
      replyText({
        stop_reason: 'end_turn',
        content: [
          { type: 'thinking', thinking: '' },
          { type: 'text', text: 'Olá' }
        ]
      })
    ).toBe('Olá');
    expect(replyText({ stop_reason: 'refusal', content: [] })).toMatch(/Não consigo/);
  });
  it('chama a API com o modelo, raciocínio adaptativo e fallback', async () => {
    const create = vi
      .fn()
      .mockResolvedValue({
        model: MODEL,
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Resposta' }],
        usage: { input_tokens: 10, output_tokens: 5 }
      });
    const res = await ask({ body: { question: 'oi?', context: {} }, client: { beta: { messages: { create } } } });
    expect(res.text).toBe('Resposta');
    const args = create.mock.calls[0][0];
    expect(args).toMatchObject({ model: 'claude-opus-5-6', thinking: { type: 'adaptive' }, fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'] });
    expect(args).not.toHaveProperty('temperature');
  });
  it('erros amigáveis', () => {
    expect(friendlyError({ status: 401 })).toMatch(/chave/);
    expect(friendlyError({ status: 429 })).toMatch(/minuto/);
  });
});
