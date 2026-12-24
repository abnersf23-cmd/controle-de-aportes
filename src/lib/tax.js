// Rendimento LÍQUIDO (depois de IR e IOF) e ganho REAL (depois da inflação).
//
// Por que existe: o saldo que o app mostra é o BRUTO. Se você resgatar hoje, o banco desconta:
//  - IOF, só sobre o rendimento, quando o dinheiro ficou menos de 30 dias (tabela regressiva
//    de 96% no 1º dia até 0% no 30º);
//  - Imposto de Renda, sobre o rendimento que sobrou depois do IOF, pela tabela regressiva da
//    renda fixa (CDB, Tesouro, cofrinhos): 22,5% até 180 dias, 20% até 360, 17,5% até 720 e
//    15% depois disso. A tabela continua valendo: a MP 1.303 (alíquota única de 17,5%) caiu
//    na Câmara em 08/10/2025.
//
// O prazo conta para CADA aporte, separado. Por isso o app guarda "lotes": cada aporte é um lote
// com a própria data. Saques consomem primeiro os lotes mais antigos (regra PEPS/FIFO, a mesma
// que o Tesouro Direto e os bancos usam no resgate parcial).
//
// Tudo aqui é estimativa: o banco arredonda no centavo e pode ter regra própria.
import { bucketContributions, dayCount, growthFor, round, toDate } from './finance';

const DAY = 24 * 3600 * 1000;
const dayNumber = d => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const daysHeld = (from, to) => dayNumber(toDate(to)) - dayNumber(toDate(from));

// ---------- Tabelas ----------
// Alíquota de IR pelo número de dias corridos entre a aplicação e o resgate.
export const IR_BRACKETS = [
  { upTo: 180, rate: 22.5 },
  { upTo: 360, rate: 20 },
  { upTo: 720, rate: 17.5 },
  { upTo: Infinity, rate: 15 }
];
export function irRate(days) {
  return IR_BRACKETS.find(b => days <= b.upTo).rate;
}

// IOF regressivo (Decreto 6.306/2007, anexo): % do RENDIMENTO que fica com o IOF, do dia 1 ao 29.
// No dia 30 em diante é zero. Resgate no mesmo dia não tem rendimento, então não importa.
export const IOF_TABLE = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3];
export function iofRate(days) {
  if (days >= 30) return 0;
  return IOF_TABLE[Math.max(1, days) - 1];
}

// Como o bucket é tributado:
//  - 'regressive': tabela regressiva + IOF (padrão da renda fixa: Tesouro, CDB, cofrinhos);
//  - 'exempt': isento de IR e IOF (LCI, LCA, poupança);
//  - 'none': o app não calcula (dólar, que tem regra de ganho de capital; conta corrente, cujo
//    rendimento o banco já credita; renda variável, que tem regra própria).
export const TAX_MODES = {
  regressive: 'Renda fixa: IR regressivo + IOF',
  exempt: 'Isento de IR (LCI, LCA, poupança)',
  none: 'Não calcular imposto'
};
export function taxMode(bucket = {}) {
  if (bucket.tax && TAX_MODES[bucket.tax]) return bucket.tax;
  if (bucket.kind === 'stocks' || bucket.kind === 'account' || bucket.rate_type === 'fed' || dayCount(bucket) === 'cycle30') return 'none';
  return 'regressive';
}

// ---------- Lotes ----------
// Monta os lotes que ainda estão no bucket em `asOf`: cada um com o valor aplicado que sobrou
// (principal), a data e quanto vale hoje (bruto). `priceFactor` multiplica o bruto (usado na
// marcação a mercado do Tesouro).
export function taxLots(bucket, contributions = [], asOf = new Date(), priceFactor = 1) {
  const end = toDate(asOf);
  const contribs = contributions
    .filter(c => toDate(c.date) <= end)
    .map(c => ({ date: String(c.date).slice(0, 10), amount: Number(c.amount) || 0 }))
    .sort((a, b) => toDate(a.date) - toDate(b.date));
  if (!contribs.length) return [];
  const growth = growthFor(bucket, toDate(contribs[0].date), end);
  const lots = [];
  // Saque maior que o saldo (o app aceita folga de R$ 1) deixa um "buraco", medido no valor de
  // `asOf`; o próximo aporte cobre esse buraco primeiro. Assim a soma dos lotes bate com o saldo.
  let deficit = 0;
  for (const c of contribs) {
    if (c.amount > 0) {
      const lot = { date: c.date, principal: c.amount };
      if (deficit > 0) {
        const value = c.amount * growth(c.date, 1);
        if (value <= deficit) {
          deficit -= value;
          continue;
        }
        lot.principal *= 1 - deficit / value;
        deficit = 0;
      }
      lots.push(lot);
      continue;
    }
    // Saque: tira dos lotes mais antigos, pelo valor que cada um tinha NA DATA do saque.
    let left = -c.amount;
    const atWithdrawal = growth(c.date, -1);
    while (left > 0.0001 && lots.length) {
      const lot = lots[0];
      const value = (lot.principal * growth(lot.date, 1)) / atWithdrawal;
      if (value <= left + 0.0001) {
        left -= value;
        lots.shift();
      } else {
        lot.principal *= 1 - left / value;
        left = 0;
      }
    }
    if (left > 0.0001) deficit += left * atWithdrawal;
  }
  return lots
    .filter(l => l.principal >= 0.005)
    .map(l => {
      const gross = l.principal * growth(l.date, 1) * priceFactor;
      return { date: l.date, principal: l.principal, gross, days: daysHeld(l.date, end) };
    });
}

// Imposto de um lote se resgatado com `days` dias.
function lotTax(lot, mode, days = lot.days) {
  const gain = lot.gross - lot.principal;
  if (mode !== 'regressive' || gain <= 0) return { iof: 0, ir: 0, gain };
  const iof = (gain * iofRate(days)) / 100;
  const ir = ((gain - iof) * irRate(days)) / 100;
  return { iof, ir, gain };
}

// Resumo do bucket se você resgatasse TUDO em `asOf`.
// Devolve bruto, quanto sobrou do valor aplicado, IOF, IR, líquido e a próxima queda de alíquota.
export function netPosition(bucket, contributions = [], asOf = new Date(), { priceFactor = 1 } = {}) {
  const mode = taxMode(bucket);
  const lots = taxLots(bucket, contributions, asOf, priceFactor);
  let gross = 0,
    principal = 0,
    iof = 0,
    ir = 0;
  for (const lot of lots) {
    const t = lotTax(lot, mode);
    gross += lot.gross;
    principal += lot.principal;
    iof += t.iof;
    ir += t.ir;
  }
  const net = gross - iof - ir;
  return {
    mode,
    lots,
    gross: round(gross),
    principal: round(principal),
    gain: round(gross - principal),
    iof: round(iof),
    ir: round(ir),
    net: round(net),
    netGain: round(net - principal),
    // Alíquota efetiva sobre o rendimento (quanto do ganho vai embora em imposto).
    taxShare: gross - principal > 0 ? round(((iof + ir) / (gross - principal)) * 100) : 0,
    nextDrop: mode === 'regressive' ? nextTaxDrop(lots, mode, asOf) : null
  };
}

// Próxima data em que o imposto de algum lote cai (fim do IOF no 30º dia ou nova faixa do IR),
// e quanto você economiza esperando até lá (com o rendimento de hoje, sem contar o que ainda vai render).
export function nextTaxDrop(lots = [], mode = 'regressive', asOf = new Date()) {
  const end = toDate(asOf);
  const steps = [30, 181, 361, 721];
  let best = null;
  for (const lot of lots) {
    if (lot.gross - lot.principal <= 0) continue;
    const step = steps.find(s => s > lot.days);
    if (!step) continue;
    const date = addDays(toDate(lot.date), step);
    const now = lotTax(lot, mode);
    const later = lotTax(lot, mode, step);
    const saving = now.iof + now.ir - (later.iof + later.ir);
    if (saving < 0.01) continue; // menos de 1 centavo: não vale o aviso
    const kind = lot.days < 30 ? 'iof' : 'ir';
    const candidate = {
      date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
      inDays: dayNumber(date) - dayNumber(end),
      kind,
      from: kind === 'iof' ? iofRate(lot.days) : irRate(lot.days),
      to: kind === 'iof' ? 0 : irRate(step),
      saving
    };
    if (!best || candidate.inDays < best.inDays) best = candidate;
    else if (candidate.inDays === best.inDays) best.saving += candidate.saving;
  }
  return best ? { ...best, saving: round(best.saving) } : null;
}

// Imposto de um saque PARCIAL hoje (para mostrar antes de você confirmar o saque).
export function withdrawalTax(bucket, contributions = [], amount = 0, asOf = new Date()) {
  const mode = taxMode(bucket);
  const lots = taxLots(bucket, contributions, asOf);
  let left = Number(amount) || 0,
    iof = 0,
    ir = 0;
  for (const lot of lots) {
    if (left <= 0) break;
    const share = Math.min(1, left / lot.gross);
    const t = lotTax(lot, mode);
    iof += t.iof * share;
    ir += t.ir * share;
    left -= lot.gross * share;
  }
  return { mode, iof: round(iof), ir: round(ir), net: round((Number(amount) || 0) - iof - ir) };
}

// ---------- Inflação ----------
// Fator de inflação (IPCA) entre duas datas. `monthly` = [{ date: 'AAAA-MM-01', value: % do mês }]
// (série 433 do Banco Central). Mês sem número oficial ainda (o IBGE divulga o IPCA do mês
// seguinte) usa a média mensal dos últimos 12 meses (`fallback12m`, em % ao ano): é estimativa.
// Cada mês conta proporcional aos dias que o dinheiro ficou nele.
export function inflationFactor(from, to, monthly = [], fallback12m = 0) {
  const a = toDate(from);
  const b = toDate(to);
  if (b <= a) return { factor: 1, estimated: false };
  const byMonth = new Map(monthly.map(m => [String(m.date).slice(0, 7), Number(m.value)]));
  const fallback = (Math.pow(1 + (Number(fallback12m) || 0) / 100, 1 / 12) - 1) * 100;
  let factor = 1;
  let estimated = false;
  let cur = new Date(a.getFullYear(), a.getMonth(), 1);
  while (cur < b) {
    const next = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    const start = a > cur ? a : cur;
    const stop = b < next ? b : next;
    const share = (dayNumber(stop) - dayNumber(start)) / (dayNumber(next) - dayNumber(cur));
    const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`;
    let rate = byMonth.get(key);
    if (rate == null || !Number.isFinite(rate)) {
      rate = fallback;
      estimated = true;
    }
    factor *= Math.pow(1 + rate / 100, share);
    cur = next;
  }
  return { factor, estimated };
}

// Ganho REAL: o líquido menos o que a inflação comeu de cada lote desde a data dele.
// Devolve quanto o dinheiro aplicado precisaria valer só para manter o poder de compra
// (`keepUp`), o ganho real em R$ e se usou estimativa para algum mês.
export function realGain(position, { monthly = [], ipca12m = 0, asOf = new Date() } = {}) {
  if (!position?.lots?.length) return { keepUp: 0, real: 0, inflation: 0, estimated: false };
  let keepUp = 0;
  let estimated = false;
  for (const lot of position.lots) {
    const f = inflationFactor(lot.date, asOf, monthly, ipca12m);
    keepUp += lot.principal * f.factor;
    estimated = estimated || f.estimated;
  }
  return {
    keepUp: round(keepUp),
    inflation: round(keepUp - position.principal),
    real: round(position.net - keepUp),
    estimated
  };
}

// Atalho: posição líquida de um bucket direto dos dados do app.
export function bucketNet(bucket, { records = [], extras = [], withdrawals = [] } = {}, asOf = new Date(), opts) {
  return netPosition(bucket, bucketContributions(bucket.id, records, extras, withdrawals), asOf, opts);
}
