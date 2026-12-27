// Conversa da página com a IA da Cifra. Quem guarda a chave e chama a Anthropic é o
// processo principal do app desktop (electron/main.js > /__cifra/...). A página nunca vê a chave.
const call = async (path, options = {}) => {
  let res;
  try {
    res = await fetch(`/__cifra/${path}`, { ...options, headers: { 'X-Cifra': '1', 'Content-Type': 'application/json', ...options.headers } });
  } catch {
    throw new Error('A IA da Cifra só funciona no app desktop.');
  }
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new Error('A IA da Cifra só funciona no app desktop.');
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Não consegui falar com a IA agora.');
  return body;
};

// { hasKey, source: 'salva' | 'env' | null, canSave }. Fora do app desktop: { desktop: false }.
export async function aiStatus() {
  try {
    return { desktop: true, ...(await call('status')) };
  } catch {
    return { desktop: false, hasKey: false };
  }
}
export const saveKey = key => call('chave', { method: 'POST', body: JSON.stringify({ key }) });
export const removeKey = () => call('chave', { method: 'POST', body: JSON.stringify({ key: '' }) });
// focus: seções do resumo que vão já no pedido (o resto a IA busca se precisar).
// esforco: 'medio' | 'alto' (decidido pela triagem). maxUsd: quanto ainda cabe no teto do mês.
// Devolve { text, model, usage: { input, cached, output, usd }, rounds, tools }.
export const askAI = ({ question, context, focus, history, esforco, maxUsd }) =>
  call('perguntar', { method: 'POST', body: JSON.stringify({ question, context, focus, history, esforco, maxUsd }) });
