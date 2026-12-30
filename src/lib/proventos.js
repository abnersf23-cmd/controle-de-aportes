// Calendário de proventos e meta "renda passiva cobre X". Funções puras.
//
// De onde vêm os números: a cotação do Yahoo traz, para cada FII/ação, a lista de proventos
// por cota ({ date, amount }) com a DATA EX (o primeiro dia em que a cota já é negociada SEM o
// provento). Quem tinha a cota no fim do pregão ANTERIOR (a data-com) recebe; quem compra na
// própria data ex não recebe.
// - Recebido: cotas que você tinha ANTES da data ex × valor por cota (igual à tela FIIs e Ações).
// - Previsto: cotas de HOJE × o que o ativo pagou no mesmo mês do ano passado. Se ele não pagou
//   naquele mês mas o mês está marcado no "Calendário de dividendos" do ativo, usa a média dos
//   proventos dos últimos 12 meses. É estimativa: o valor muda todo mês.
// - Mês do pagamento: FII paga poucos dias úteis depois da data-com. Com data ex até o dia 20, o
//   pagamento cai no mesmo mês (ex.: MXRF11, data-com no último dia útil, data ex no 1º dia útil,
//   paga por volta do dia 15); data ex depois do dia 20, no mês seguinte. Ação fica no mês da data
//   ex, porque cada empresa paga num prazo diferente.
// Valores brutos (JCP de ações tem 15% de IR na fonte; rendimento de FII é isento para pessoa física).
import { round, stockInvested, stockQuantity, toDate } from './finance';

const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const shift = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return keyOf(new Date(y, m - 1 + n, 1));
};
const signed = c => (c.kind === 'sell' ? -1 : 1) * (Number(c.quantity) || 0);
const heldOn = (stock, date) =>
  Math.max(
    0,
    (stock.contributions || []).filter(c => c.quantity && toDate(c.date) < toDate(date)).reduce((s, c) => s + signed(c), 0)
  );
// Mês em que o dinheiro cai, a partir da data ex.
export const FII_SAME_MONTH_UNTIL = 20;
export const payMonth = (stock, exDate) => {
  const key = String(exDate);
  const late = stock.type === 'fii' && Number(key.slice(8, 10)) > FII_SAME_MONTH_UNTIL;
  return shift(key.slice(0, 7), late ? 1 : 0);
};

// Proventos por cota dos últimos 12 meses (data ex), do mais antigo ao mais novo.
function lastYearEvents(quote, now) {
  const end = toDate(now);
  const start = new Date(end.getFullYear() - 1, end.getMonth(), end.getDate());
  return (quote?.dividends || []).filter(ev => {
    const d = toDate(ev.date);
    return d > start && d <= end && Number(ev.amount) > 0;
  });
}

// Renda passiva de hoje: média por mês dos proventos dos últimos 12 meses com as cotas de hoje.
export function passiveIncome(stocks = [], quotes = {}, now = new Date()) {
  const items = stocks
    .map(st => {
      const qty = stockQuantity(st);
      const evs = lastYearEvents(quotes[st.ticker], now);
      const perShare = evs.reduce((s, ev) => s + Number(ev.amount), 0);
      return { ticker: st.ticker, name: st.name, color: st.color, type: st.type, qty, perShare12m: perShare, monthly: round((qty * perShare) / 12) };
    })
    .filter(x => x.qty > 0);
  const monthly = round(items.reduce((s, x) => s + x.monthly, 0));
  const cost = round(stocks.reduce((s, st) => s + (stockQuantity(st) > 0 ? stockInvested(st) : 0), 0));
  return { monthly, yearly: round(monthly * 12), cost, yieldMonthly: cost > 0 ? monthly / cost : 0, items };
}

// Proventos que você lançou à mão (botão "Recebi provento"), guardados no próprio ativo.
export const receivedOf = stock =>
  (stock?.received || []).filter(r => r?.date && Number(r.amount) > 0).map(r => ({ ...r, date: String(r.date).slice(0, 10), amount: Number(r.amount) }));

// Um provento lançado à mão: valor por cota × cotas. Devolve o registro que vai para stock.received.
export function receivedEntry({ id, date, perShare, shares }) {
  const p = Number(perShare) || 0;
  const q = Number(shares) || 0;
  return { id, date, perShare: p, shares: q, amount: round(p * q) };
}

// Quantas cotas o provento compra de volta (com uma sobra que você queira somar).
export function reinvestHint(amount, price, extra = 0) {
  const total = round((Number(amount) || 0) + (Number(extra) || 0));
  const p = Number(price) || 0;
  if (!(p > 0) || !(total > 0)) return null;
  const shares = Math.floor(total / p);
  return { total, price: p, shares, cost: round(shares * p), left: round(total - shares * p) };
}

// Calendário: os últimos `back` meses (recebido) e os próximos `ahead` meses (previsto), por mês de pagamento.
// Devolve [{ month, total, received, expected, items: [{ ticker, value, status: 'recebido'|'previsto', basis }] }].
export function proventosCalendar(stocks = [], quotes = {}, { now = new Date(), back = 3, ahead = 12 } = {}) {
  const current = keyOf(toDate(now));
  const months = Array.from({ length: back + ahead }, (_, i) => shift(current, i - back));
  const byMonth = Object.fromEntries(months.map(m => [m, []]));
  for (const st of stocks) {
    const evs = (quotes[st.ticker]?.dividends || []).filter(ev => Number(ev.amount) > 0);
    // Lançados por você ("Recebi provento"): valor e data reais do extrato. No mês em que você
    // lançou, eles substituem a estimativa do Yahoo daquele ativo.
    const manual = receivedOf(st);
    const manualMonths = new Set(manual.map(r => r.date.slice(0, 7)));
    // Recebidos (ou já garantidos: a data ex passou e você tinha a cota antes dela).
    const paidMonths = new Set(manualMonths);
    for (const r of manual) {
      const m = r.date.slice(0, 7);
      if (byMonth[m])
        byMonth[m].push({
          ticker: st.ticker,
          color: st.color,
          value: round(r.amount),
          status: 'recebido',
          manual: true,
          basis: `lançado por você · pago em ${r.date.slice(8, 10)}/${r.date.slice(5, 7)}`
        });
    }
    for (const ev of evs) {
      if (toDate(ev.date) > toDate(now)) continue;
      const m = payMonth(st, ev.date);
      paidMonths.add(m);
      if (!byMonth[m] || manualMonths.has(m)) continue;
      const value = round(heldOn(st, ev.date) * Number(ev.amount));
      if (value > 0)
        byMonth[m].push({
          ticker: st.ticker,
          color: st.color,
          value,
          status: m < current ? 'recebido' : 'garantido',
          basis: `data ex ${String(ev.date).slice(8, 10)}/${String(ev.date).slice(5, 7)}`
        });
    }
    // Previstos: meses de pagamento que ainda não têm data ex conhecida.
    const qty = stockQuantity(st);
    if (qty <= 0) continue;
    const year = lastYearEvents(quotes[st.ticker], now);
    const avg = year.length ? year.reduce((s, ev) => s + Number(ev.amount), 0) / year.length : 0;
    const marked = new Set((st.dividend_months || []).map(Number));
    for (const m of months) {
      if (m < current || paidMonths.has(m)) continue;
      // O que caiu neste mesmo mês de pagamento no ano passado.
      const sameLastYear = year.filter(ev => payMonth(st, ev.date).slice(5, 7) === m.slice(5, 7));
      let perShare = 0,
        basis = '';
      if (sameLastYear.length) {
        perShare = sameLastYear.reduce((s, ev) => s + Number(ev.amount), 0);
        basis = 'igual ao mesmo mês do ano passado';
      } else if (marked.has(Number(m.slice(5, 7))) && avg > 0) {
        perShare = avg;
        basis = 'média dos últimos 12 meses';
      }
      const value = round(qty * perShare);
      if (value > 0) byMonth[m].push({ ticker: st.ticker, color: st.color, value, status: 'previsto', basis });
    }
  }
  return months.map(month => {
    const items = byMonth[month].sort((a, b) => b.value - a.value);
    const received = round(items.filter(i => i.status !== 'previsto').reduce((s, i) => s + i.value, 0));
    const expected = round(items.filter(i => i.status === 'previsto').reduce((s, i) => s + i.value, 0));
    return { month, past: month < current, current: month === current, total: round(received + expected), received, expected, items };
  });
}

// Meta "renda passiva cobre X". `income`: renda passiva por mês hoje; `cost`: quanto você pagou
// pelas cotas; `monthlyIn`: quanto do plano de aporte vai para FIIs e ações por mês.
// Conta: rendimento por mês sobre o que você pagou (yield on cost) = income ÷ cost.
// Para cobrir X falta investir (X − income) ÷ yield. A data supõe que você reinveste os proventos
// e segue o plano, com o mesmo yield de hoje (estimativa, não promessa).
export function passiveGoal({ income = 0, cost = 0, target = 0, monthlyIn = 0, now = new Date(), maxMonths = 600 }) {
  const t = Number(target) || 0;
  const inc = Number(income) || 0;
  if (!(t > 0)) return null;
  const covered = Math.min(100, round((inc / t) * 100));
  const y = cost > 0 ? inc / cost : 0;
  if (inc >= t) return { target: t, income: inc, covered: 100, reached: true, missingIncome: 0, extraNeeded: 0, months: 0, date: null, yieldMonthly: y };
  const missingIncome = round(t - inc);
  const extraNeeded = y > 0 ? round(missingIncome / y) : null;
  let months = null;
  if (y > 0 && (monthlyIn > 0 || inc > 0)) {
    let capital = cost,
      cur = inc;
    for (let n = 1; n <= maxMonths; n++) {
      capital += (Number(monthlyIn) || 0) + cur;
      cur = capital * y;
      if (cur >= t) {
        months = n;
        break;
      }
    }
  }
  const base = toDate(now);
  return {
    target: t,
    income: inc,
    covered,
    reached: false,
    missingIncome,
    extraNeeded,
    yieldMonthly: y,
    months,
    date: months == null ? null : new Date(base.getFullYear(), base.getMonth() + months, 1)
  };
}
