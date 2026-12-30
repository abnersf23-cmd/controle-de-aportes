// Configurações e gasto da IA do Cifra (guardados em settings 'cifra', que entra no backup;
// a chave da API NÃO fica aqui: ela mora cifrada no processo principal do app desktop).
export const CIFRA_KEY = 'cifra';
// tetoUsd: o mesmo limite que o Abner pôs no painel da Anthropic (US$ 4/mês).
// balao: 'aberto' (a dica aparece inteira) ou 'discreto' (o Cifra só mostra um sinal quando tem
// algo novo; você clica para ler). ocultas/vistas: por tela, a "assinatura" da dica que você
// ocultou ou já leu (lib/cifraBalao.js).
// voz: o Cifra responde falando (voz Kokoro pm_santa, gerada no computador); vozVelocidade: 0.8 a 1.3.
export const CIFRA_DEFAULTS = {
  ia: false,
  tetoUsd: 4,
  faixa: true,
  viva: true,
  balao: 'aberto',
  ocultas: {},
  vistas: {},
  uso: {},
  voz: false,
  vozVelocidade: 1
};
// Folga para não estourar o teto com a próxima pergunta (uma pergunta grande custa ~US$ 0,10).
export const NEXT_QUESTION_USD = 0.15;

export const monthUsage = (settings, month) => ({ n: 0, usd: 0, input: 0, output: 0, gratis: 0, ...(settings?.uso?.[month] || {}) });

// Pode chamar a IA agora? Devolve { ok, reason }.
export function canUseAI(settings, month) {
  if (!settings?.ia) return { ok: false, reason: 'off' };
  const used = monthUsage(settings, month);
  const teto = Number(settings.tetoUsd) || 0;
  if (teto > 0 && used.usd + NEXT_QUESTION_USD > teto) return { ok: false, reason: 'teto' };
  return { ok: true };
}

// Soma uma pergunta ao gasto do mês. Guarda só os últimos 12 meses.
export function addUsage(settings, month, usage = {}) {
  const cur = monthUsage(settings, month);
  const next = {
    ...cur,
    n: cur.n + 1,
    usd: Math.round((cur.usd + Math.max(0, Number(usage.usd) || 0)) * 10000) / 10000,
    input: cur.input + (Number(usage.input) || 0),
    output: cur.output + (Number(usage.output) || 0)
  };
  const uso = { ...(settings?.uso || {}), [month]: next };
  const keep = Object.keys(uso).sort().slice(-12);
  return Object.fromEntries(keep.map(k => [k, uso[k]]));
}

// Conta uma pergunta resolvida sem IA (resposta pronta, calculadora ou repetida). Só para mostrar
// em Configurações > Cifra quanto a triagem economizou.
export function addFree(settings, month) {
  const cur = monthUsage(settings, month);
  const uso = { ...(settings?.uso || {}), [month]: { ...cur, gratis: cur.gratis + 1 } };
  const keep = Object.keys(uso).sort().slice(-12);
  return Object.fromEntries(keep.map(k => [k, uso[k]]));
}

// Aviso do teto, mostrado junto da resposta da IA que cruzou a linha:
// aos 80% (avisa antes) e quando a próxima pergunta difícil já não cabe (avisa que parou).
export const TETO_ALERTA = 0.8;
const fmtUsd = v => `US$ ${(Math.round((Number(v) || 0) * 100) / 100).toFixed(2).replace('.', ',')}`;
export function tetoNotice(before, after, month) {
  const teto = Number(after?.tetoUsd) || 0;
  if (!(teto > 0)) return null;
  const was = monthUsage(before, month).usd;
  const now = monthUsage(after, month).usd;
  const blockedBefore = was + NEXT_QUESTION_USD > teto;
  const blockedNow = now + NEXT_QUESTION_USD > teto;
  if (blockedNow && !blockedBefore)
    return `Atingi o teto de ${fmtUsd(teto)} da IA deste mês (${fmtUsd(now)} usados). A partir de agora não consigo mais responder perguntas difíceis até o mês virar, a não ser que você aumente o teto em Configurações > Cifra. As perguntas do app e a calculadora continuam funcionando de graça.`;
  if (now >= teto * TETO_ALERTA && was < teto * TETO_ALERTA)
    return `Aviso: já usei ${fmtUsd(now)} dos ${fmtUsd(teto)} do teto da IA deste mês (${Math.round((now / teto) * 100)}%). Quando chegar no teto, eu paro as perguntas difíceis e sigo só com as grátis.`;
  return null;
}
