// Painel de metas (R$ 10 mil, 100 mil, 500 mil e 1 milhão) com o patrimônio LÍQUIDO.
//
// Patrimônio líquido aqui = o que sobraria se você resgatasse tudo hoje:
//   renda fixa pelo valor depois de IR e IOF + FIIs e Ações a preço de mercado (sem a conta corrente).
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
    if (b.kind === 'stocks' || isAccount(b) || b.archived) continue;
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

// ---------- Um só cálculo de meta para todas as telas ----------
// Antes, "quando chego aos R$ 10 mil" saía diferente na Projeção, no painel de metas, no card da
// meta e no "Rumo aos" do Início: cada um usava outro patrimônio (com ou sem conta corrente, ações
// pelo custo ou pela cotação, bruto ou líquido), outra taxa e outro aporte. Agora todos usam:
//  - patrimônio: o investido (sem a conta corrente, ações pela cotação, igual ao menu), BRUTO ou
//    LÍQUIDO de IR e IOF, conforme a escolha guardada em `GOAL_BASIS_KEY` (padrão: bruto);
//  - taxa: média dos investimentos do plano de aporte, pesada pelo % de cada um, com o retorno
//    esperado de FIIs e Ações da Projeção; no líquido, menos o IR de longo prazo (15%);
//  - aporte: o do plano de aporte (Análises > Plano). A Projeção deixa você mudar no controle.
export const GOAL_BASIS_KEY = 'goalBasis';
export const GOAL_BASIS_DEFAULTS = { basis: 'bruto' };
export const GOAL_BASES = { bruto: 'Bruto', liquido: 'Líquido de IR' };
export const goalBasisOf = setting => (setting?.basis === 'liquido' ? 'liquido' : 'bruto');

// Patrimônio que conta para a meta. `invested` = investmentsOf(data).total; `net` = portfolioNet(data).
export function goalCurrent(basis, { invested = 0, net = null } = {}) {
  if (basis === 'liquido' && net) return round(Number(net.net) || 0);
  return round(Number(invested) || 0);
}

// Taxa bruta da meta: média dos buckets do plano (sem a conta corrente), com o retorno esperado de
// FIIs e Ações (`stockReturn`, % a.a.) no lugar da taxa cadastrada do bucket de ações, se informado.
export function goalGrossRate(buckets = [], stockReturn = null) {
  const plan = buckets.filter(b => !isAccount(b) && !b.archived && Number(b.percentage) > 0);
  const sb = plan.find(b => b.kind === 'stocks');
  const rates = sb && stockReturn != null && stockReturn !== '' ? { [sb.id]: Number(stockReturn) || 0 } : {};
  return weightedAverageRate(plan, rates);
}

// Uma linha por meta: progresso, quanto falta e quando chega (nominal e em dinheiro de hoje).
// Parte do aporte mensal que de fato vai para investimentos: a parte da conta corrente no plano
// fica na conta e não conta para a meta.
export function investedMonthly(buckets = [], monthly = 0) {
  const accountPct = buckets.filter(isAccount).reduce((s, b) => s + (Number(b.percentage) || 0), 0);
  return round(((Number(monthly) || 0) * Math.max(0, 100 - accountPct)) / 100);
}

export function goalsPanel({
  current = 0,
  monthly: planMonthly = 0,
  buckets = [],
  inflation = 0,
  extra = [],
  now = new Date(),
  basis = 'liquido',
  stockReturn = null
}) {
  const monthly = investedMonthly(buckets, planMonthly);
  const gross = goalGrossRate(buckets, stockReturn);
  const rate = basis === 'liquido' ? gross * (1 - LONG_TERM_IR / 100) : gross;
  const targets = [...new Set([...MILESTONES, ...extra.map(Number).filter(v => v > 0)])].sort((a, b) => a - b);
  const rows = milestones(current, monthly, rate, inflation, targets).map(m => ({
    ...m,
    reached: current >= m.target,
    progress: Math.min(100, (current / m.target) * 100),
    missing: round(Math.max(0, m.target - current)),
    date: m.months == null ? null : addMonths(now, m.months),
    dateReal: m.monthsReal == null ? null : addMonths(now, m.monthsReal)
  }));
  return {
    rows,
    grossRate: round(gross),
    netRate: round(gross * (1 - LONG_TERM_IR / 100)),
    rate: round(rate),
    basis,
    monthly,
    planMonthly: Number(planMonthly) || 0,
    inflation,
    current: round(current)
  };
}
