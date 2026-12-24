// Marcação a mercado do Tesouro Direto.
//
// O saldo do app cresce pela taxa CONTRATADA: é o que você recebe se levar o título até o
// vencimento. Se vender antes, o Tesouro recompra pelo preço de HOJE, calculado com a taxa de
// mercado do dia. Taxa de mercado maior que a contratada = título vale menos (e vice-versa).
//
// Conta usada (a mesma lógica do preço do Tesouro):
//   valor de venda = saldo pela taxa contratada × ((1 + contratada) / (1 + mercado)) ^ (dias úteis até o vencimento / 252)
// Para cada tipo de título a "taxa" é:
//   - Prefixado: a taxa nominal (ex.: 13,92% a.a.);
//   - IPCA+: só a parte real (ex.: 7,5% a.a.); a inflação é igual nos dois lados e se cancela;
//   - Selic: só o ágio/deságio sobre a Selic (ex.: 0,05% a.a.), por isso a diferença é pequena.
import { businessDaysBetween } from './businessDays';
import { round, toDate } from './finance';

export const BOND_KINDS = {
  selic: 'Tesouro Selic (taxa = ágio sobre a Selic)',
  prefixado: 'Tesouro Prefixado (taxa nominal)',
  ipca: 'Tesouro IPCA+ (só a taxa real)'
};

// Dados do título guardados no bucket: { kind, maturity, contract_rate, market_rate, market_date }.
export const bondReady = bond =>
  !!(bond?.maturity && bond.contract_rate !== '' && bond.contract_rate != null && bond.market_rate !== '' && bond.market_rate != null);

export function bondPriceFactor(bond, asOf = new Date()) {
  if (!bondReady(bond)) return null;
  const today = toDate(asOf);
  const maturity = toDate(bond.maturity);
  if (maturity <= today) return { factor: 1, businessDays: 0 };
  const du = businessDaysBetween(today, maturity);
  const c = Number(bond.contract_rate) / 100;
  const m = Number(bond.market_rate) / 100;
  return { factor: Math.pow((1 + c) / (1 + m), du / 252), businessDays: du };
}

// Valor de venda antecipada a partir do saldo bruto pela taxa contratada.
export function markToMarket(bond, grossAtContract, asOf = new Date()) {
  const p = bondPriceFactor(bond, asOf);
  if (!p) return null;
  const value = grossAtContract * p.factor;
  return {
    value: round(value),
    diff: round(value - grossAtContract),
    businessDays: p.businessDays,
    factor: p.factor,
    stale: bond.market_date ? Math.round((toDate(asOf) - toDate(bond.market_date)) / 86400000) > 7 : true
  };
}
