// Toda a matemática financeira do app.
// Portado do app original no Base44 (src/lib/finance.js) mantendo as mesmas fórmulas,
// para que os saldos batam com os que você já via. Funções puras: recebem dados e
// devolvem resultados, sem acessar banco nem tela, o que facilita testar.
import { monthKey as localMonthKey, today as localToday } from './dates';
import { isBusinessDay, nextBusinessDay } from './businessDays';

// Converte datas do app para Date no fuso LOCAL.
// "2026-10-01" com new Date() vira meia-noite em UTC = 21h do dia 30/09 no Brasil,
// o que jogava um aporte de outubro para dentro do saldo de setembro.
// Aqui, datas só com dia (AAAA-MM-DD) viram meia-noite no horário do computador.
export function toDate(value) {
  if (value instanceof Date) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
}
const byDate = key => (a, b) => toDate(a[key]) - toDate(b[key]);
const DAY = 86400000;
// Número do dia no calendário (ignora a hora). Usar Date.UTC evita erro no horário de verão.
const dayNumber = d => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);

export const brl = (value = 0) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
export const usd = (value = 0) => `US$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const pct = value => `${Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
export const monthKey = () => localMonthKey();
export const dateLabel = d => (d ? toDate(String(d).slice(0, 10)).toLocaleDateString('pt-BR') : '—');
export const monthLabel = month => {
  const [year, value] = month.split('-');
  const text = new Date(Number(year), Number(value) - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
export const daysSince = date => {
  if (!date) return null;
  return Math.floor((Date.now() - toDate(date).getTime()) / DAY);
};
export const colors = ['#8B5CF6', '#F97316', '#EC4899', '#06B6D4', '#6366F1', '#84CC16'];

export function bucketCategory(name = '') {
  const value = String(name).toLowerCase();
  if (/caixa/.test(value)) return 'Caixa';
  if (/tesouro|selic|prefixado|ipca/.test(value)) return 'Tesouro Direto';
  if (/d[oó]lar|dolar|wise|rende|euro|estrangeir/.test(value)) return 'Moeda Estrangeira';
  if (/cofrinho|picpay|nubank|inter/.test(value)) return 'Cofrinhos';
  return 'Outros';
}

// Valor em R$ de um saque/gasto: em buckets de dólar o valor é guardado em US$.
export const withdrawalBrl = w => (w.dollar_rate != null ? Number(w.amount) * Number(w.dollar_rate) : Number(w.amount));

// ---------- Rebalanceamento de percentuais ----------
const closeToTarget = (items, target) => {
  const rounded = items.map(item => ({ ...item, percentage: round(item.percentage) }));
  const difference = round(target - rounded.reduce((sum, item) => sum + item.percentage, 0));
  return rounded.map((item, index) => (index === rounded.length - 1 ? { ...item, percentage: round(item.percentage + difference) } : item));
};
export function rebalanceForAdd(buckets, percentage) {
  const editable = buckets.filter(bucket => !bucket.protected);
  const total = editable.reduce((sum, bucket) => sum + bucket.percentage, 0);
  if (percentage <= 0 || percentage >= total) throw new Error('O percentual deve ser menor que o total disponível nos buckets não protegidos.');
  const adjusted = closeToTarget(
    editable.map(bucket => ({ ...bucket, percentage: (bucket.percentage * (total - percentage)) / total })),
    total - percentage
  );
  return buckets.map(bucket => (bucket.protected ? bucket : adjusted.find(item => item.id === bucket.id)));
}
export function rebalanceForDelete(buckets, removed) {
  const remaining = buckets.filter(bucket => bucket.id !== removed.id);
  const editable = remaining.filter(bucket => !bucket.protected);
  const total = editable.reduce((sum, bucket) => sum + bucket.percentage, 0);
  if (!editable.length) throw new Error('Mantenha ao menos um bucket não protegido.');
  // Se os que ficam estão todos em 0%, dividir pelo total daria divisão por zero (NaN):
  // nesse caso o % do excluído é dividido em partes iguais.
  const share = bucket => (total > 0 ? (removed.percentage * bucket.percentage) / total : removed.percentage / editable.length);
  const adjusted = closeToTarget(
    editable.map(bucket => ({ ...bucket, percentage: bucket.percentage + share(bucket) })),
    total + removed.percentage
  );
  return remaining.map(bucket => (bucket.protected ? bucket : adjusted.find(item => item.id === bucket.id)));
}
// Muda o % de um bucket e redistribui a diferença proporcionalmente entre os outros
// NÃO protegidos. O protegido mantém o % dele (igual ao adicionar e ao excluir).
export function rebalanceForEdit(buckets, id, target) {
  const others = buckets.filter(b => b.id !== id);
  const editable = others.filter(b => !b.protected);
  const fixedTotal = others.filter(b => b.protected).reduce((s, b) => s + Number(b.percentage), 0);
  const remainder = round(100 - target - fixedTotal);
  if (target <= 0 || target >= 100 || !editable.length || remainder < 0)
    throw new Error('Informe um percentual entre 0 e 100 que caiba ao lado do bucket protegido, e mantenha outros buckets para redistribuir.');
  const editableTotal = editable.reduce((s, b) => s + Number(b.percentage), 0);
  const adjusted = editable.map(b => ({
    id: b.id,
    percentage: round(editableTotal > 0 ? (Number(b.percentage) * remainder) / editableTotal : remainder / editable.length)
  }));
  adjusted[adjusted.length - 1].percentage = round(
    adjusted[adjusted.length - 1].percentage + round(remainder - adjusted.reduce((s, b) => s + b.percentage, 0))
  );
  return adjusted;
}

// ---------- Taxas ----------
export function effectiveRate(bucket = {}) {
  const type = bucket.rate_type || 'custom';
  const base = Number(bucket.base_rate || 0);
  if (type === 'fed') return round(Math.max(0, base - Number(bucket.management_fee ?? 0.4)));
  if (type === 'cdi') return cdiAnnualRate(base, bucket.cdi_percentage ?? 100);
  return round(base);
}
// Taxa anual de um "% do CDI". O banco aplica o percentual sobre o CDI de CADA DIA ÚTIL, não sobre a
// taxa anual: 121% de 13,65% a.a. = 16,74% a.a. (antes o app fazia 13,65 × 1,21 = 16,52%).
export function cdiAnnualRate(cdi, percentage = 100) {
  const daily = (Math.pow(1 + (Number(cdi) || 0) / 100, 1 / 252) - 1) * ((Number(percentage) || 0) / 100);
  return round((Math.pow(1 + daily, 252) - 1) * 100);
}
// Linha do histórico de taxas. Em "% do CDI" marca que a taxa já foi calculada pelo fator diário.
export const rateEntry = (bucket, start_date) => ({
  rate: effectiveRate(bucket),
  start_date,
  ...((bucket.rate_type || 'custom') === 'cdi' ? { cdi_daily: true } : {})
});
// Linhas antigas de "% do CDI" (antes de 2026-11-30) guardavam CDI × %. Recalcula pelo fator diário,
// usando o % do CDI do bucket para descobrir o CDI daquela época.
function fixLegacyCdi(bucket, h) {
  if ((bucket.rate_type || 'custom') !== 'cdi' || h.cdi_daily) return h;
  const percentage = Number(h.cdi_percentage ?? bucket.cdi_percentage ?? 100);
  if (!percentage) return h;
  // O CDI tem 2 casas: 16,52 / 1,21 = 13,6529… → 13,65.
  return { ...h, rate: cdiAnnualRate(round((Number(h.rate) * 100) / percentage), percentage), cdi_daily: true };
}
export function rateHistory(bucket = {}) {
  const history = Array.isArray(bucket.rate_history) ? bucket.rate_history : [];
  if (history.length) return history.map(h => fixLegacyCdi(bucket, h)).sort(byDate('start_date'));
  const start = (bucket.created_date || localToday()).slice(0, 10);
  return [rateEntry(bucket, start)];
}

// Histórico de taxas depois de editar o bucket (lápis). A taxa nova vale a partir de `start`
// (hoje), como no botão "Taxa". Antes o app trocava a taxa da última linha do histórico, e o
// rendimento do passado era recalculado com a taxa nova. Devolve null se a taxa não mudou.
export function rateHistoryAfterEdit(current = {}, data = {}, start = localToday()) {
  const eff = effectiveRate({ ...current, ...data });
  const history = rateHistory(current);
  const last = history[history.length - 1];
  if (round(eff) === round(last.rate)) return null;
  return [...history.filter(h => h.start_date !== start), rateEntry({ ...current, ...data }, start)].sort(byDate('start_date'));
}

// ---------- Saldos dos buckets ----------
// Data em que o aporte mensal ("Aportei") entrou no bucket.
// Desde 2026-11 cada aporte guarda o dia real em `date`; os antigos só tinham o mês,
// então para eles continuamos usando o dia 01 (o mesmo comportamento de antes).
export const allocationDate = (record, allocation) => allocation?.date || `${record.month}-01`;

// Junta aportes mensais, avulsos e saques (negativos) de um bucket, em ordem de data.
export function bucketContributions(bucketId, records = [], extras = [], withdrawals = []) {
  const monthly = records.flatMap(r =>
    (r.allocations || [])
      .filter(a => a.bucket_id === bucketId)
      .map(a => ({ date: allocationDate(r, a), amount: Number(a.amount) || 0, dollar_rate: a.dollar_rate }))
  );
  const avulsos = extras.filter(e => e.bucket_id === bucketId).map(e => ({ date: e.date, amount: Number(e.amount) || 0, dollar_rate: e.dollar_rate }));
  const saques = withdrawals.filter(w => w.bucket_id === bucketId).map(w => ({ date: w.date, amount: -withdrawalBrl(w), dollar_rate: w.dollar_rate }));
  return [...monthly, ...avulsos, ...saques].sort(byDate('date'));
}

// ---------- Rendimento ----------
// Como o bucket conta os dias de rendimento:
//  - 'business' (dias úteis): CDI, Selic, Tesouro, CDB, cofrinhos. Rende 1/252 da taxa anual por dia útil;
//    sábado, domingo e feriado nacional não rendem.
//  - 'calendar' (dias corridos): rende 1/365 da taxa anual todo dia. Padrão do dólar (Wise Rende+).
export const DAY_COUNTS = {
  business: 'Dias úteis (CDI, Selic, Tesouro, CDB)',
  calendar: 'Todo dia, inclusive fim de semana',
  cycle30: 'Só após 30 dias parado (saldo da conta PicPay)'
};
export const dayCount = (bucket = {}) => bucket.day_count || (bucket.rate_type === 'fed' ? 'calendar' : 'business');

// Fator de crescimento do bucket entre o primeiro movimento e `end`, dia a dia.
// A taxa é ANUAL EFETIVA: o fator de um dia é (1 + taxa)^(1/252) ou (1 + taxa)^(1/365), e um ano
// inteiro rende exatamente a taxa. Antes o app usava (1 + taxa/365) por dia, e 16,52% a.a. virava 17,96%.
// O rendimento de um dia é creditado NA VIRADA para ele, sobre o dinheiro que estava lá antes dos
// movimentos do dia, com a taxa do dia anterior.
// Devolve growth(data, valor) = quanto 1 real lançado nessa data vale em `end`.
//  - aporte em fim de semana ou feriado só começa a render no próximo dia útil;
//  - saque em fim de semana ou feriado sai ANTES do crédito do próximo dia útil (não leva rendimento).
export function growthFor(bucket, start, end) {
  const history = rateHistory(bucket);
  const business = dayCount(bucket) === 'business';
  const perYear = business ? 252 : 365;
  const rateAt = d => {
    let rate = history[0].rate;
    for (const h of history) if (toDate(h.start_date) <= d) rate = h.rate;
    return rate;
  };
  const index = new Map();
  let day = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let value = 1;
  index.set(dayNumber(day), value);
  while (day < last) {
    const prev = day;
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    if (!business || isBusinessDay(day)) value *= Math.pow(1 + rateAt(prev) / 100, 1 / perYear);
    index.set(dayNumber(day), value);
  }
  const at = d => index.get(dayNumber(d)) ?? value; // depois de `end` não rende mais
  return (date, amount) => {
    const d = toDate(date);
    const from = business && amount > 0 ? nextBusinessDay(d) : d;
    return dayNumber(from) > dayNumber(last) ? 1 : value / at(from);
  };
}

// Saldo de um bucket em reais: cada movimento cresce da data dele até `asOf`.
export function realBalance(bucket, contributions = [], asOf = new Date()) {
  if (dayCount(bucket) === 'cycle30') return cycleBalance(bucket, contributions, asOf);
  const asOfDate = toDate(asOf);
  const contribs = contributions.filter(c => toDate(c.date) <= asOfDate).map(c => ({ date: toDate(c.date), amount: Number(c.amount) || 0 }));
  const contributed = round(contribs.reduce((sum, c) => sum + c.amount, 0));
  if (!contribs.length) return { balance: 0, contributed: 0, yield: 0 };
  const first = contribs.reduce((min, c) => (c.date < min ? c.date : min), contribs[0].date);
  const growth = growthFor(bucket, first, asOfDate);
  const balance = contribs.reduce((sum, c) => sum + c.amount * growth(c.date, c.amount), 0);
  return { balance: round(balance), contributed, yield: round(balance - contributed) };
}

// Conta que só rende em ciclos de 30 dias (saldo da conta PicPay, 102% do CDI):
//  - cada entrada abre um ciclo de 30 dias corridos;
//  - no 30º dia o banco calcula o rendimento do ciclo (taxa anual em dias úteis, base 252) e
//    credita no dia útil seguinte; o dinheiro (e o rendimento creditado) começa um novo ciclo;
//  - o que sai antes do fim do ciclo não rende nada naquele ciclo. Os saques consomem primeiro o
//    dinheiro mais antigo (regra conservadora: rende só o que ficou parado o ciclo inteiro);
//  - o rendimento de cada ciclo é truncado no centavo, como o banco credita.
// Devolve { balance, contributed, yield, pending }, onde `pending` é o rendimento já calculado
// mas ainda não creditado (o banco paga no dia útil seguinte ao 30º dia).
export const CYCLE_DAYS = 30;
export function cycleBalance(bucket, contributions = [], asOf = new Date()) {
  const asOfDate = toDate(asOf);
  const end = new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate());
  const contribs = contributions
    .filter(c => toDate(c.date) <= asOfDate)
    .map(c => ({ date: toDate(c.date), amount: Number(c.amount) || 0 }))
    .sort((a, b) => a.date - b.date);
  const contributed = round(contribs.reduce((sum, c) => sum + c.amount, 0));
  if (!contribs.length) return { balance: 0, contributed: 0, yield: 0, pending: 0 };
  const history = rateHistory(bucket);
  const rateAt = d => {
    let rate = history[0].rate;
    for (const h of history) if (toDate(h.start_date) <= d) rate = h.rate;
    return rate;
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  // Fator do ciclo: produto dos fatores diários dos dias úteis em (início, início + 30].
  const cycleFactor = start => {
    let f = 1;
    for (let d = addDays(start, 1); d <= addDays(start, CYCLE_DAYS); d = addDays(d, 1))
      if (isBusinessDay(d)) f *= Math.pow(1 + rateAt(addDays(d, -1)) / 100, 1 / 252);
    return f;
  };
  let lots = []; // { amount, start } em ordem de início
  const credits = []; // { date, amount } rendimento calculado, a creditar
  let earned = 0;
  const startDay = new Date(contribs[0].date.getFullYear(), contribs[0].date.getMonth(), contribs[0].date.getDate());
  let i = 0;
  for (let day = startDay; day <= end; day = addDays(day, 1)) {
    const key = dayNumber(day);
    // 1) crédito do rendimento de ciclos que fecharam
    for (const c of credits.filter(c => dayNumber(c.date) === key)) {
      lots.push({ amount: c.amount, start: day });
      earned += c.amount;
    }
    // 2) ciclos que completam 30 dias hoje: calcula o rendimento e reinicia o ciclo
    for (const lot of lots) {
      if (lot.amount <= 0 || dayNumber(addDays(lot.start, CYCLE_DAYS)) !== key) continue;
      const y = Math.floor(lot.amount * (cycleFactor(lot.start) - 1) * 100) / 100;
      if (y > 0) credits.push({ date: nextBusinessDay(addDays(day, 1)), amount: y });
      lot.start = day;
    }
    // 3) movimentos do dia
    for (; i < contribs.length && dayNumber(contribs[i].date) === key; i++) {
      const c = contribs[i];
      if (c.amount > 0) {
        let left = c.amount;
        for (const lot of lots.filter(l => l.amount < 0)) {
          const cover = Math.min(-lot.amount, left);
          lot.amount += cover;
          left -= cover;
        }
        if (left > 0) lots.push({ amount: left, start: day });
      } else {
        let out = -c.amount;
        for (const lot of lots) {
          if (out <= 0) break;
          const take = Math.min(lot.amount, out);
          lot.amount -= take;
          out -= take;
        }
        if (out > 0) lots.push({ amount: -out, start: day }); // saldo negativo não rende
      }
    }
    lots = lots.filter(l => Math.abs(l.amount) >= 0.005).sort((a, b) => a.start - b.start);
  }
  const pending = credits.filter(c => dayNumber(c.date) > dayNumber(end)).reduce((s, c) => s + c.amount, 0);
  const balance = contributed + earned;
  return { balance: round(balance), contributed, yield: round(earned), pending: round(pending) };
}

// Bucket em dólar: cada aporte vira US$ pela cotação do dia, rende em US$,
// e separamos o rendimento do ativo da variação cambial.
export function dollarRealBalance(bucket, contributions = [], currentRate, asOf = new Date()) {
  const asOfDate = toDate(asOf);
  const contribs = contributions.filter(c => toDate(c.date) <= asOfDate);
  const contributed = round(contribs.reduce((s, c) => s + Number(c.amount || 0), 0));
  if (!contribs.length) return { balance: 0, contributed: 0, yield: 0, exchange: 0, usdBalance: 0, usdContributed: 0, usdYield: 0, usdExchange: 0 };
  // Sem cotação atual, usa a do primeiro lançamento que tiver cotação (antes caía em US$ 1 = R$ 1).
  const rate = Number(currentRate) || Number(contribs.find(c => Number(c.dollar_rate) > 0)?.dollar_rate) || 1;
  let usdBalance = 0,
    usdContributed = 0,
    yieldBRL = 0,
    exchangeBRL = 0;
  const first = contribs.reduce((min, c) => (toDate(c.date) < min ? toDate(c.date) : min), toDate(contribs[0].date));
  const growth = growthFor(bucket, first, asOfDate);
  for (const c of contribs) {
    const entryRate = Number(c.dollar_rate) || rate;
    const usdAmount = Number(c.amount) / entryRate;
    const compoundedUSD = usdAmount * growth(c.date, usdAmount);
    usdBalance += compoundedUSD;
    usdContributed += usdAmount;
    yieldBRL += (compoundedUSD - usdAmount) * entryRate;
    exchangeBRL += compoundedUSD * (rate - entryRate);
  }
  return {
    balance: round(usdBalance * rate),
    contributed,
    yield: round(yieldBRL),
    exchange: round(exchangeBRL),
    usdBalance: round(usdBalance),
    usdContributed: round(usdContributed),
    usdYield: round(usdBalance - usdContributed),
    usdExchange: round(exchangeBRL / rate)
  };
}

export function bucketBalance(bucket, records, extras, withdrawals, asOf = new Date()) {
  const contribs = bucketContributions(bucket.id, records, extras, withdrawals);
  const bal =
    bucket.rate_type === 'fed'
      ? dollarRealBalance(bucket, contribs, bucket.current_dollar_rate || bucket.last_dollar_rate, asOf)
      : realBalance(bucket, contribs, asOf);
  return dropResidue(bucket, bal);
}
// Resíduo de arredondamento: quando o dinheiro foi gasto inteiro, as conversões (câmbio, juros
// de centavos) deixam ±US$ 0,01 ou −R$ 0,02. Abaixo de 5 centavos isso aparece como zero
// (no dólar, para os dois lados; nos outros, só o resíduo negativo).
export const RESIDUE = 0.05;
function dropResidue(bucket, bal) {
  if (bucket.rate_type === 'fed') {
    if (bal.usdBalance !== 0 && Math.abs(bal.usdBalance) < RESIDUE) return { ...bal, balance: 0, usdBalance: 0, residue: bal.usdBalance };
    return bal;
  }
  if (bal.balance < 0 && bal.balance > -RESIDUE) return { ...bal, balance: 0, residue: bal.balance };
  return bal;
}

// Confere se um saque cabe no saldo do bucket NA DATA dele. Devolve a mensagem de erro, ou null.
// Sem isso o saldo ficava negativo e "rendia" juros negativos. Folga de 1 (R$ ou US$) para
// diferenças de centavos entre o app e o banco.
export function withdrawalOverdraft(bucket, withdrawal, { records = [], extras = [], withdrawals = [] } = {}) {
  if (!withdrawal?.date) return null;
  const bal = bucketBalance(bucket, records, extras, withdrawals, withdrawal.date);
  const isDollar = bucket.rate_type === 'fed';
  const available = isDollar ? bal.usdBalance || 0 : bal.balance;
  const amount = Number(withdrawal.amount) || 0;
  if (amount <= available + 1) return null;
  const fmt = isDollar ? usd : brl;
  return `O saque de ${fmt(amount)} é maior que o saldo de ${bucket.name} em ${dateLabel(withdrawal.date)} (${fmt(available)}). Confira o valor, a data ou a taxa do bucket.`;
}

// Bucket arquivado: some das listas (Investimentos, abas, Ativos), mas o histórico continua.
// Só dá para arquivar com 0% no plano e saldo zerado (até o resíduo de 5 centavos).
export const isArchivedBucket = b => !!b?.archived;
export const canArchive = (b, balance = 0) =>
  !!b && b.kind !== 'stocks' && b.kind !== 'account' && !b.protected && !(Number(b.percentage) > 0) && Math.abs(Number(balance) || 0) < RESIDUE;

// Separa os buckets da tela inicial em visíveis e ocultos. Um bucket fica oculto
// quando o saldo é zero, a não ser que você esteja distribuindo um aporte (total > 0)
// e ele tenha percentual — aí ele aparece para você poder marcar o aporte nele.
export function splitZeroBuckets(items = [], total = 0) {
  const isZero = ({ bal }) => Math.abs(bal?.balance || 0) < 0.005;
  const keep = item => !isZero(item) || (total > 0 && Number(item.b.percentage) > 0);
  return { visible: items.filter(keep), hidden: items.filter(i => !keep(i)) };
}

// ---------- Projeção ----------
export const monthlyEquivalent = annual => (Math.pow(1 + (Number(annual) || 0) / 100, 1 / 12) - 1) * 100;
// Taxa REAL: quanto o dinheiro cresce acima da inflação (equação de Fisher).
// (1 + nominal) / (1 + inflação) − 1. Ex.: 14% de juros com 4,5% de inflação = 9,09% reais, não 9,5%.
export const realRate = (nominal, inflation = 0) => ((1 + (Number(nominal) || 0) / 100) / (1 + (Number(inflation) || 0) / 100) - 1) * 100;
// Traz um valor do futuro para o poder de compra de hoje.
export const toTodayMoney = (value, inflation, months) => value / Math.pow(1 + (Number(inflation) || 0) / 100, months / 12);

// opções: start = saldo inicial por bucket ({ id: valor }), rates = taxa anual por bucket que
// substitui a taxa cadastrada (ex.: retorno esperado de FIIs e ações), inflation = % a.a. para
// calcular também o total no poder de compra de hoje.
export function projectionData(buckets, monthly, months = 12, { start = {}, rates = {}, inflation = 0 } = {}) {
  const balances = Object.fromEntries(buckets.map(bucket => [bucket.id, Number(start[bucket.id]) || 0]));
  const dollarRate = buckets.find(b => b.rate_type === 'fed')?.current_dollar_rate || 1;
  return Array.from({ length: months }, (_, index) => {
    const row = { month: `Mês ${index + 1}` };
    buckets.forEach(bucket => {
      const mRate = monthlyEquivalent(rates[bucket.id] ?? effectiveRate(bucket));
      // Rende o mês e o aporte entra no fim dele: a mesma convenção das metas (goalProjection),
      // para o gráfico e o "quando chego" baterem no mesmo mês.
      balances[bucket.id] = balances[bucket.id] * (1 + mRate / 100) + (monthly * bucket.percentage) / 100;
      row[bucket.name] = round(balances[bucket.id]);
      if (bucket.rate_type === 'fed') row[`${bucket.name} (USD)`] = round(balances[bucket.id] / dollarRate);
    });
    row.Total = round(Object.values(balances).reduce((sum, value) => sum + value, 0));
    if (inflation) row['Total em valor de hoje'] = round(toTodayMoney(row.Total, inflation, index + 1));
    return row;
  });
}

// ---------- Ações e FIIs ----------
const signedAmount = c => (c.kind === 'sell' ? -1 : 1) * (Number(c.amount) || 0);
const signedQuantity = c => (c.kind === 'sell' ? -1 : 1) * (Number(c.quantity) || 0);

export function stockNetAmount(stock = {}) {
  return round((stock.contributions || []).reduce((sum, c) => sum + signedAmount(c), 0));
}
export function stockTotal(stocks = []) {
  return round(stocks.reduce((sum, s) => sum + stockNetAmount(s), 0));
}
export function stockTotalAsOf(stocks = [], asOf = new Date()) {
  const d = toDate(asOf);
  return round(stocks.reduce((sum, s) => sum + (s.contributions || []).filter(c => toDate(c.date) <= d).reduce((a, c) => a + signedAmount(c), 0), 0));
}
export function stockMonthTotal(stocks = [], month) {
  return round(
    stocks.reduce((sum, s) => sum + (s.contributions || []).filter(c => (c.date || '').slice(0, 7) === month).reduce((a, c) => a + signedAmount(c), 0), 0)
  );
}
// Custo da posição atual pelo preço médio (vendas tiram custo proporcional).
// Com `asOf`, considera só as operações até essa data.
export function stockInvested(stock, asOf = null) {
  const limit = asOf ? toDate(asOf) : null;
  const items = [...(stock.contributions || [])].filter(c => !limit || toDate(c.date) <= limit).sort(byDate('date'));
  let quantity = 0,
    cost = 0;
  for (const c of items) {
    const qty = Number(c.quantity) || 0,
      amount = Number(c.amount) || 0;
    if (c.kind === 'sell') {
      const sold = Math.min(qty, quantity);
      cost -= quantity > 0 ? (cost / quantity) * sold : 0;
      quantity -= sold;
    } else {
      quantity += qty;
      cost += amount;
    }
  }
  return round(Math.max(0, cost));
}
// Quanto as ações valem no patrimônio "pelo valor aportado": o CUSTO das cotas que você ainda tem.
// Antes o app somava compras − valor recebido nas vendas, e o lucro de uma venda sumia do
// patrimônio (comprar por R$ 1.000 e vender por R$ 1.500 deixava as ações em −R$ 500).
export function stockCost(stocks = []) {
  return round(stocks.reduce((sum, s) => sum + stockInvested(s), 0));
}
export function stockCostAsOf(stocks = [], asOf = new Date()) {
  return round(stocks.reduce((sum, s) => sum + stockInvested(s, asOf), 0));
}
export function stockQuantity(stock) {
  return round((stock.contributions || []).reduce((s, c) => s + signedQuantity(c), 0));
}
export function stockAveragePrice(stock) {
  const q = stockQuantity(stock);
  return q > 0 ? round(stockInvested(stock) / q) : 0;
}
export function stockDividendsReceived(stock, dividendEvents = []) {
  const contribs = stock.contributions || [];
  return round(
    dividendEvents.reduce((sum, ev) => {
      const d = toDate(ev.date);
      // A data do provento é a data EX: quem compra nela já não recebe. Contam as cotas de antes.
      const held = contribs.filter(c => c.quantity && toDate(c.date) < d).reduce((a, c) => a + signedQuantity(c), 0);
      return sum + Math.max(0, held) * (Number(ev.amount) || 0);
    }, 0)
  );
}
export function stockMarketValue(stock, quote) {
  const q = stockQuantity(stock);
  return quote?.price != null && q > 0 ? round(q * quote.price) : null;
}

// ---------- Patrimônio ----------
// Ações entram pelo valor aportado (custo médio das cotas que você tem), não pelo valor de mercado.
export function totalBalance(buckets, records, extras, withdrawals, asOf = new Date(), stocks = []) {
  const bucketTotal = buckets.filter(b => b.kind !== 'stocks').reduce((sum, b) => sum + bucketBalance(b, records, extras, withdrawals, asOf).balance, 0);
  return bucketTotal + stockCostAsOf(stocks, asOf);
}
// Taxa média da carteira, pesada pelo % de cada bucket. `rates` substitui a taxa de algum bucket.
export function weightedAverageRate(buckets = [], rates = {}) {
  const totalPct = buckets.reduce((s, b) => s + Number(b.percentage || 0), 0);
  if (!totalPct) return 0;
  return buckets.reduce((s, b) => s + (rates[b.id] ?? effectiveRate(b)) * Number(b.percentage || 0), 0) / totalPct;
}
export function goalProjection(currentBalance, monthlyContribution, annualRate, target) {
  if (target <= 0 || currentBalance >= target) return 0;
  const mRate = monthlyEquivalent(annualRate) / 100;
  let balance = currentBalance,
    months = 0;
  while (balance < target && months < 600) {
    balance = balance * (1 + mRate) + (monthlyContribution || 0);
    months++;
  }
  return months >= 600 ? null : months;
}
// Metas de patrimônio: em quantos meses cada valor é atingido.
// months = valor "de nota" (nominal). monthsReal = valor com o poder de compra de hoje: usa a taxa
// real e supõe que o aporte sobe junto com a inflação (assim ele vale o mesmo todo ano).
export const MILESTONES = [10000, 100000, 500000, 1000000];
export function milestones(currentBalance, monthly, annualRate, inflation = 0, targets = MILESTONES) {
  const real = realRate(annualRate, inflation);
  return targets.map(target => ({
    target,
    months: goalProjection(currentBalance, monthly, annualRate, target),
    monthsReal: goalProjection(currentBalance, monthly, real, target)
  }));
}
