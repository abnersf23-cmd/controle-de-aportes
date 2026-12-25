// Painel de metas (R$ 10 mil, 100 mil, 500 mil e 1 milhão) com o patrimônio LÍQUIDO.
//
// Patrimônio líquido aqui = o que sobraria se você resgatasse tudo hoje:
//   renda fixa pelo valor depois de IR e IOF + FIIs e Ações a preço de mercado + conta corrente.
// A data prevista usa o plano de aporte mensal e a taxa média da carteira JÁ DESCONTADO o IR de
// longo prazo (15%), porque a meta é alcançada em anos. Tudo é simulação: taxa e aporte mudam.
import { isAccount } from './account';
import { bucketBalance, bucketContributions, milestones, MILESTONES, round, stockInvested, stockMarketValue, weightedAverageRate } from './finance';
import { netPosition } from './tax';

export const LONG_TERM_IR = 15;

export function portfolioNet({ buckets = [], records = [], extras = [], withdrawals = [], stocks = [], quotes = {} }, asOf = new Date()) {
  const items = [];
  for (const b of buckets) {
    // A conta corrente não entra: é o dinheiro das contas a pagar, não investimento (igual ao
    // "Investido" do menu).
    if (b.kind === 'stocks' || isAccount(b)) continue;
    if (b.rate_type === 'fed') {
      const bal = bucketBalance(b, records, extras, withdrawals, asOf);
      items.push({ b, gross: bal.balance, net: bal.balance, tax: 0 });
      continue;
    }
    const p = netPosition(b, bucketContributions(b.id, records, extras, withdrawals), asOf);
    items.push({ b, gross: p.gross, net: p.net, tax: round(p.iof + p.ir) });
  }
  const sb = buckets.find(b => b.kind === 'stocks');
  if (sb) {
    const value = round(stocks.reduce((s, st) => s + (stockMarketValue(st, quotes[st.ticker]) ?? stockInvested(st)), 0));
    items.push({ b: sb, gross: value, net: value, tax: 0 });
  }
  const gross = round(items.reduce((s, x) => s + x.gross, 0));
  const net = round(items.reduce((s, x) => s + x.net, 0));
  return { items, gross, net, tax: round(gross - net) };
}

const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);

// Uma linha por meta: progresso, quanto falta e quando chega (nominal e em dinheiro de hoje).
export function goalsPanel({ current = 0, monthly = 0, buckets = [], inflation = 0, extra = [], now = new Date() }) {
  const plan = buckets.filter(b => !isAccount(b) && Number(b.percentage) > 0);
  const gross = weightedAverageRate(plan);
  const rate = gross * (1 - LONG_TERM_IR / 100);
  const targets = [...new Set([...MILESTONES, ...extra.map(Number).filter(v => v > 0)])].sort((a, b) => a - b);
  const rows = milestones(current, monthly, rate, inflation, targets).map(m => ({
    ...m,
    reached: current >= m.target,
    progress: Math.min(100, (current / m.target) * 100),
    missing: round(Math.max(0, m.target - current)),
    date: m.months == null ? null : addMonths(now, m.months),
    dateReal: m.monthsReal == null ? null : addMonths(now, m.monthsReal)
  }));
  return { rows, grossRate: round(gross), netRate: round(rate), monthly, inflation };
}
