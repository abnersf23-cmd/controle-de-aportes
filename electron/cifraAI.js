// IA do Cifra, do lado do computador (processo principal do Electron).
//
// Por que aqui: a chave da API nunca pode ficar na página (qualquer XSS a leria). A página
// só manda a pergunta e um resumo de números já calculados pelo app; este arquivo guarda a
// chave cifrada pelo Windows (safeStorage) e faz a chamada à Anthropic.
//
// Só é chamado quando a triagem do Cifra (src/lib/cifraTriagem.js) decide que a pergunta
// precisa mesmo de IA. Nada aqui grava dados do app: a IA só responde em texto.
//
// Economia de tokens (Fase 2):
// - Vai no pedido só a parte do resumo que tem a ver com a pergunta (`focus`); o resto a IA
//   busca com a ferramenta consultar_dados, e só se precisar.
// - Contas: a IA pede às ferramentas de cálculo (electron/cifraCalc.js) em vez de fazer de cabeça.
// - Ferramentas + instruções são sempre iguais e ficam no cache da Anthropic (custa ~10% a partir
//   da 2ª pergunta em 5 minutos).
// - Dois níveis de esforço fixos: 'medio' (dúvida livre) e 'alto' (análise). Mesmo modelo.
// - No máximo MAX_ROUNDS idas e voltas com ferramentas, e para antes se passar do limite em US$.
import Anthropic from '@anthropic-ai/sdk';
import { CALC_TOOLS, runCalcTool } from './cifraCalc.js';

export const MODEL = 'claude-opus-5-6';
// Preço por milhão de tokens (US$), para o app somar o gasto do mês. Fonte: página oficial de preços.
// Cache: gravar custa 1,25x a entrada; ler custa 0,1x.
export const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.4 };
export const MAX_QUESTION = 1000;
export const MAX_CONTEXT_BYTES = 60 * 1024;
export const MAX_ROUNDS = 4;
export const EFFORT = { medio: 'medium', alto: 'high' };
const KEY_RE = /^sk-ant-[A-Za-z0-9_-]{20,}$/;

import { COMANDOS } from './cifraComandos.js';

export const SYSTEM_PROMPT = `Você é o Cifra, o assistente financeiro dentro do app "Controle de Aportes" do Abner, estudante que organiza o próprio dinheiro.
Responda sempre em português do Brasil, de forma curta e clara (no máximo uns 6 a 8 linhas), como um CFO pessoal que fala simples. Fale de você no masculino (você é o Cifra).

Regras:
- Use só os números do resumo em JSON que vem junto com a pergunta, ou os que você buscar com consultar_dados. Eles foram calculados pelo próprio app. Não invente valores, cotações, taxas ou datas.
- Se faltar um dado no resumo, busque a seção com consultar_dados antes de responder. Se não existir em nenhuma seção, diga qual dado falta em vez de supor.
- Toda conta que não seja uma soma ou subtração simples (juros, prazo até meta, parcela, conversão de taxa, antecipar dívida) faça com as ferramentas de cálculo, nunca de cabeça. Mostre o resultado da conta em uma linha.
- Separe fato (número do app), estimativa e simulação quando misturar os três.
- Você NÃO grava nada no app. Se a pessoa quiser registrar algo, responda com a frase exata de um dos comandos abaixo (só troque o valor e o nome). Nunca invente um comando que não está na lista; se não houver comando para o pedido, diga em qual tela fazer.
${COMANDOS.map(([oQue, ex]) => `  • ${oQue}: "${ex}"`).join('\n')}
- Não dê recomendação de compra de um ativo específico como certeza; fale de prós, contras e riscos.
- Valores em reais no formato R$ 1.234,56.`;

const DATA_TOOL = {
  name: 'consultar_dados',
  description:
    'Busca uma seção do resumo do app que não veio no pedido. Seções: conta_corrente, contas_do_mes, gastos_por_categoria, plano_de_aporte, investimentos, se_resgatar_tudo_hoje, metas, ipca_12_meses, regras.',
  input_schema: {
    type: 'object',
    properties: {
      secao: {
        type: 'string',
        enum: [
          'conta_corrente',
          'contas_do_mes',
          'gastos_por_categoria',
          'plano_de_aporte',
          'investimentos',
          'se_resgatar_tudo_hoje',
          'metas',
          'ipca_12_meses',
          'regras'
        ]
      }
    },
    required: ['secao'],
    additionalProperties: false
  }
};
// Ordem fixa (o cache depende disso). strict: a entrada sempre bate com o esquema.
export const TOOLS = [DATA_TOOL, ...CALC_TOOLS].map(t => ({ ...t, strict: true }));
// O breakpoint de cache fica no fim das instruções: cobre ferramentas + instruções.
const SYSTEM = [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }];

export const isValidKey = key => KEY_RE.test(String(key || '').trim());

// Partes do resumo que sempre vão: data, tela e a visão geral.
const ALWAYS = ['hoje', 'tela_aberta', 'visao_geral'];

// Valida o pedido que veio da página. Devolve { question, context, focus, history, effort, maxUsd } ou lança erro.
export function parseAskBody(body) {
  const question = String(body?.question || '').trim();
  if (!question) throw new Error('Pergunta vazia.');
  if (question.length > MAX_QUESTION) throw new Error('Pergunta longa demais.');
  const context = body?.context && typeof body.context === 'object' && !Array.isArray(body.context) ? body.context : {};
  if (Buffer.byteLength(JSON.stringify(context), 'utf8') > MAX_CONTEXT_BYTES) throw new Error('Resumo grande demais.');
  const focus = (Array.isArray(body?.focus) ? body.focus : Object.keys(context)).filter(k => typeof k === 'string' && k in context);
  const effort = body?.esforco === 'alto' ? 'alto' : 'medio';
  const maxUsd = Number(body?.maxUsd) > 0 ? Number(body.maxUsd) : null;
  // Últimas trocas da conversa (só texto), para a IA entender "e no mês que vem?".
  const history = (Array.isArray(body?.history) ? body.history : [])
    .slice(-4)
    .filter(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role, content: m.text.slice(0, 1200) }));
  // A API exige começar com "user" e alternar papéis.
  while (history.length && history[0].role !== 'user') history.shift();
  const alternated = history.filter((m, i) => i === 0 || m.role !== history[i - 1].role);
  if (alternated.length && alternated[alternated.length - 1].role === 'user') alternated.pop();
  return { question, context, focus, history: alternated, effort, maxUsd };
}

// Só as seções em foco (mais as que sempre vão), em JSON compacto.
export function focusedContext(context, focus) {
  const keys = [...new Set([...ALWAYS, ...focus])].filter(k => k in context);
  return JSON.stringify(Object.fromEntries(keys.map(k => [k, context[k]])));
}

export function buildMessages({ question, context, focus, history }) {
  const rest = Object.keys(context).filter(k => !ALWAYS.includes(k) && !focus.includes(k));
  const more = rest.length ? `\n(Outras seções disponíveis com consultar_dados: ${rest.join(', ')}.)` : '';
  return [...history, { role: 'user', content: `Resumo do app (JSON):\n${focusedContext(context, focus)}${more}\n\nPergunta: ${question}` }];
}

export const costOf = usage => {
  const fresh = usage?.input_tokens || 0;
  const write = usage?.cache_creation_input_tokens || 0;
  const read = usage?.cache_read_input_tokens || 0;
  const output = usage?.output_tokens || 0;
  const usd = (fresh * PRICE.input + write * PRICE.cacheWrite + read * PRICE.cacheRead + output * PRICE.output) / 1e6;
  return { input: fresh + write + read, cached: read, output, usd: Math.round(usd * 10000) / 10000 };
};
const addCost = (a, b) => ({
  input: a.input + b.input,
  cached: a.cached + b.cached,
  output: a.output + b.output,
  usd: Math.round((a.usd + b.usd) * 10000) / 10000
});

// Texto final da resposta (ignora blocos de raciocínio e de troca de modelo).
export function replyText(message) {
  if (message?.stop_reason === 'refusal') return 'Não consigo responder essa pergunta. Tente perguntar de outro jeito.';
  const text = (message?.content || [])
    .filter(b => b.type === 'text')
    .map(b => b.text)
    .join('\n')
    .trim();
  if (!text) return 'Fiquei sem resposta desta vez. Tente de novo.';
  return message?.stop_reason === 'max_tokens' ? `${text}\n\n(resposta cortada por ser longa)` : text;
}

// Executa as ferramentas pedidas e devolve os tool_result (todos numa mensagem só).
export function runTools(message, context) {
  return (message.content || [])
    .filter(b => b.type === 'tool_use')
    .map(b => {
      try {
        const out =
          b.name === 'consultar_dados'
            ? b.input?.secao in context
              ? context[b.input.secao]
              : { erro: 'Essa seção não existe no resumo.' }
            : runCalcTool(b.name, b.input || {});
        return { type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out ?? null) };
      } catch (e) {
        return { type: 'tool_result', tool_use_id: b.id, content: String(e?.message || e), is_error: true };
      }
    });
}

// Chama a API. `client` pode ser trocado nos testes.
// Devolve { text, model, usage: { input, cached, output, usd }, rounds, tools: [nomes usados] }.
export async function ask({ apiKey, body, client }) {
  const parsed = parseAskBody(body);
  const anthropic = client || new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
  const messages = buildMessages(parsed);
  let usage = { input: 0, cached: 0, output: 0, usd: 0 };
  const used = [];
  let message;
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    message = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      thinking: { type: 'adaptive' },
      output_config: { effort: EFFORT[parsed.effort] },
      // Se o modelo recusar por engano, a própria API tenta de novo em outro modelo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      tools: TOOLS,
      system: SYSTEM,
      messages
    });
    usage = addCost(usage, costOf(message.usage));
    if (message.stop_reason === 'schema_enforcement_failed') {
      return { text: 'Não consegui montar a conta desta vez. Tente perguntar de novo.', model: message.model, usage, rounds: round, tools: used };
    }
    if (message.stop_reason !== 'tool_use') return { text: replyText(message), model: message.model, usage, rounds: round, tools: used };
    // Passou do limite em US$ para esta pergunta: para aqui em vez de continuar gastando.
    if (parsed.maxUsd != null && usage.usd >= parsed.maxUsd) {
      return {
        text: 'Parei no meio para não passar do teto de gasto da IA. Tente uma pergunta mais direta.',
        model: message.model,
        usage,
        rounds: round,
        tools: used
      };
    }
    const results = runTools(message, parsed.context);
    used.push(...message.content.filter(b => b.type === 'tool_use').map(b => b.name));
    messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: results });
  }
  return { text: 'A pergunta ficou longa demais para mim. Tente dividir em partes.', model: message?.model, usage, rounds: MAX_ROUNDS, tools: used };
}

// Mensagem amigável para erros da API.
export function friendlyError(e) {
  const status = e?.status;
  if (status === 401) return 'A chave da API não foi aceita. Confira em Configurações > Cifra.';
  if (status === 402 || /credit|billing|balance/i.test(e?.message || '')) return 'Sem crédito na conta da Anthropic (ou o limite do mês foi atingido).';
  if (status === 429) return 'Muitas perguntas em pouco tempo. Espere um minuto.';
  if (status >= 500) return 'A IA está fora do ar agora. Tente mais tarde.';
  if (/timed? ?out|ETIMEDOUT|ENOTFOUND|ECONNRESET|fetch failed/i.test(e?.message || '')) return 'Sem conexão com a IA. Confira a internet.';
  return 'Não consegui falar com a IA agora.';
}
