// IA da Cifra, do lado do computador (processo principal do Electron).
//
// Por que aqui: a chave da API nunca pode ficar na página (qualquer XSS a leria). A página
// só manda a pergunta e um resumo de números já calculados pelo app; este arquivo guarda a
// chave cifrada pelo Windows (safeStorage) e faz a chamada à Anthropic.
//
// Só é chamado quando a Cifra não tem resposta pronta (ver src/lib/cifra.js). Nada aqui
// grava dados do app: a IA só responde em texto.
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = 'claude-opus-5-6';
// Preço por milhão de tokens (US$), para o app somar o gasto do mês. Fonte: página oficial de preços.
export const PRICE = { input: 4, output: 20 };
export const MAX_QUESTION = 1000;
export const MAX_CONTEXT_BYTES = 60 * 1024;
const KEY_RE = /^sk-ant-[A-Za-z0-9_-]{20,}$/;

export const SYSTEM_PROMPT = `Você é a Cifra, a assistente financeira dentro do app "Controle de Aportes" do Abner, estudante que organiza o próprio dinheiro.
Responda sempre em português do Brasil, de forma curta e clara (no máximo uns 6 a 8 linhas), como uma CFO pessoal que fala simples.

Regras:
- Use só os números do resumo em JSON que vem junto com a pergunta. Eles foram calculados pelo próprio app. Não invente valores, cotações, taxas ou datas que não estejam lá.
- Se precisar de um dado que não está no resumo, diga qual falta em vez de supor.
- Contas simples sobre esses números são permitidas; mostre a conta em uma linha quando fizer uma.
- Você NÃO grava nada no app. Se a pessoa quiser registrar algo, diga a frase que ela pode digitar na barra da Cifra, como "gastei 20 no uber", "paguei a internet", "muda o plano para 600" ou "muda o Tesouro para 40%".
- Não dê recomendação de compra de um ativo específico como certeza; fale de prós, contras e riscos.
- Valores em reais no formato R$ 1.234,56.`;

export const isValidKey = key => KEY_RE.test(String(key || '').trim());

// Valida o pedido que veio da página. Devolve { question, context, history } ou lança erro.
export function parseAskBody(body) {
  const question = String(body?.question || '').trim();
  if (!question) throw new Error('Pergunta vazia.');
  if (question.length > MAX_QUESTION) throw new Error('Pergunta longa demais.');
  const context = body?.context && typeof body.context === 'object' ? body.context : {};
  const json = JSON.stringify(context);
  if (Buffer.byteLength(json, 'utf8') > MAX_CONTEXT_BYTES) throw new Error('Resumo grande demais.');
  // Últimas trocas da conversa (só texto), para a IA entender "e no mês que vem?".
  const history = (Array.isArray(body?.history) ? body.history : [])
    .slice(-6)
    .filter(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ role: m.role, content: m.text.slice(0, 2000) }));
  // A API exige começar com "user" e alternar papéis.
  while (history.length && history[0].role !== 'user') history.shift();
  const alternated = history.filter((m, i) => i === 0 || m.role !== history[i - 1].role);
  if (alternated.length && alternated[alternated.length - 1].role === 'user') alternated.pop();
  return { question, context: json, history: alternated };
}

export function buildMessages({ question, context, history }) {
  return [...history, { role: 'user', content: `Resumo do app (JSON):\n${context}\n\nPergunta: ${question}` }];
}

export const costOf = usage => {
  const input = (usage?.input_tokens || 0) + (usage?.cache_creation_input_tokens || 0) + (usage?.cache_read_input_tokens || 0);
  const output = usage?.output_tokens || 0;
  return { input, output, usd: Math.round(((input * PRICE.input + output * PRICE.output) / 1e6) * 10000) / 10000 };
};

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

// Chama a API. `client` pode ser trocado nos testes.
export async function ask({ apiKey, body, client }) {
  const parsed = parseAskBody(body);
  const anthropic = client || new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
  const message = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high' },
    // Se o modelo recusar por engano, a própria API tenta de novo em outro modelo.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    messages: buildMessages(parsed)
  });
  return { text: replyText(message), model: message.model, usage: costOf(message.usage) };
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
