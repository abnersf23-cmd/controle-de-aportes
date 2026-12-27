import { describe, expect, it, vi } from 'vitest';
import { MODEL, TOOLS, ask, buildMessages, costOf, friendlyError, isValidKey, parseAskBody, replyText } from './cifraAI.js';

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
  it('manda só as seções em foco e avisa quais dá para buscar', () => {
    const p = parseAskBody({
      question: 'e o plano?',
      context: { hoje: 'x', visao_geral: { a: 1 }, plano_de_aporte: { v: 1 }, metas: { m: 1 } },
      focus: ['plano_de_aporte']
    });
    const text = buildMessages(p).at(-1).content;
    expect(text).toMatch(/plano_de_aporte/);
    expect(text).toMatch(/visao_geral/);
    expect(text).not.toMatch(/"metas"/);
    expect(text).toMatch(/consultar_dados: metas/);
  });
  it('calcula o custo pelos tokens', () => {
    expect(costOf({ input_tokens: 3000, output_tokens: 1000 })).toEqual({ input: 3000, cached: 0, output: 1000, usd: 0.032 });
    // Ler do cache custa 10% da entrada.
    expect(costOf({ input_tokens: 0, cache_read_input_tokens: 10000, output_tokens: 0 }).usd).toBe(0.004);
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
    const create = vi.fn().mockResolvedValue({
      model: MODEL,
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'Resposta' }],
      usage: { input_tokens: 10, output_tokens: 5 }
    });
    const res = await ask({ body: { question: 'oi?', context: {} }, client: { beta: { messages: { create } } } });
    expect(res.text).toBe('Resposta');
    const args = create.mock.calls[0][0];
    expect(args).toMatchObject({
      model: 'claude-opus-5-6',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      fallbacks: 'default',
      betas: ['server-side-fallback-2026-07-01']
    });
    expect(args).not.toHaveProperty('temperature');
    // Instruções em cache (cobre ferramentas + instruções).
    expect(args.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(args.tools).toBe(TOOLS);
  });
  it('roda as ferramentas e soma o custo das voltas', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        model: MODEL,
        stop_reason: 'tool_use',
        content: [
          { type: 'tool_use', id: 't1', name: 'parcela', input: { valor: 3000, taxa_mes: 2, n: 10 } },
          { type: 'tool_use', id: 't2', name: 'consultar_dados', input: { secao: 'metas' } }
        ],
        usage: { input_tokens: 1000, output_tokens: 100 }
      })
      .mockResolvedValueOnce({
        model: MODEL,
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Parcela de R$ 333,98.' }],
        usage: { input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 50 }
      });
    const res = await ask({
      body: { question: 'vale a pena parcelar 3000 em 10x a 2%?', context: { metas: { linhas: [1] } }, focus: [], esforco: 'alto' },
      client: { beta: { messages: { create } } }
    });
    expect(res.text).toMatch(/333,98/);
    expect(res.tools).toEqual(['parcela', 'consultar_dados']);
    expect(res.rounds).toBe(2);
    expect(create.mock.calls[0][0].output_config.effort).toBe('high');
    const second = create.mock.calls[1][0].messages;
    const results = second.at(-1).content;
    expect(JSON.parse(results[0].content).parcela).toBe(333.98);
    expect(JSON.parse(results[1].content)).toEqual({ linhas: [1] });
    expect(res.usage.usd).toBe(Math.round(((1000 * 4 + 100 * 20 + 1000 * 0.4 + 50 * 20) / 1e6) * 10000) / 10000);
  });
  it('para no limite de gasto da pergunta', async () => {
    const create = vi.fn().mockResolvedValue({
      model: MODEL,
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id: 't1', name: 'converter_taxa', input: { taxa: 12, de: 'ano' } }],
      usage: { input_tokens: 50000, output_tokens: 1000 }
    });
    const res = await ask({ body: { question: 'x?', context: {}, maxUsd: 0.1 }, client: { beta: { messages: { create } } } });
    expect(create).toHaveBeenCalledTimes(1);
    expect(res.text).toMatch(/teto/);
  });
  it('erros amigáveis', () => {
    expect(friendlyError({ status: 401 })).toMatch(/chave/);
    expect(friendlyError({ status: 429 })).toMatch(/minuto/);
  });
});
