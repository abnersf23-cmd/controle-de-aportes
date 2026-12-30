// Fechamento do mês: junta planilha de gastos, aportes, saques e patrimônio de um mês
// e compara com o mês anterior. Função pura: recebe os dados, devolve números.
import { round, stockMonthTotal, totalBalance, withdrawalBrl } from './finance';
import { budgetStatus, totalsByCategory } from './categories';
import { monthBills, monthLeftover } from './assistant';
import { contributionPlan } from './plan';
import { addMonths } from './dates';
import { monthBills as billRows, withPlanIncome } from './account';

const inMonth = (date, month) => String(date || '').slice(0, 7) === month;
const num = v => Number(v) || 0;
// Último instante do mês; se o mês ainda não acabou, "agora".
const monthEnd = (month, now = new Date()) => {
  const [y, m] = month.split('-').map(Number);
  const end = new Date(y, m, 0, 23, 59, 59);
  return end > now ? now : end;
};

export function monthClosing({
  month,
  expenses = [],
  learned = {},
  budgets = {},
  buckets: allBuckets = [],
  records = [],
  extras: allExtras = [],
  withdrawals: allWithdrawals = [],
  stocks = [],
  monthly = 0,
  incomePlan = null,
  now = new Date()
}) {
  // A conta corrente fica de fora: salário e vale não são aporte, e conta paga não é
  // "retirado dos investimentos". O patrimônio daqui é o investido (igual à barra lateral).
  const accountIds = new Set(allBuckets.filter(b => b.kind === 'account').map(b => b.id));
  const buckets = allBuckets.filter(b => !accountIds.has(b.id));
  const extras = allExtras.filter(e => !accountIds.has(e.bucket_id));
  const withdrawals = allWithdrawals.filter(w => !accountIds.has(w.bucket_id));
  const prevMonth = addMonths(month, -1);
  // Entrada vazia na planilha = o salário/vale que a conta corrente lança (o "(padrão)" do campo).
  // Sem conta corrente: null (nada é lançado sozinho). Conta antiga sem a data: vale para todos os meses.
  const accountBucket = allBuckets.find(b => b.kind === 'account');
  const since = accountBucket ? accountBucket.account_since || '0000-01-01' : null;
  const sheet = withPlanIncome(expenses.find(r => r.month === month) || null, incomePlan, since);
  const prevSheet = withPlanIncome(expenses.find(r => r.month === prevMonth) || null, incomePlan, since);
  const items = sheet?.items || [];

  // Planilha de gastos
  const income = round(num(sheet?.income_15) + num(sheet?.income_30));
  const bills = monthBills(sheet);
  // Falta pagar: o que falta de cada conta, já descontando o pagamento PARCIAL feito pela conta
  // corrente (igual a Gastos mensais e à Conta corrente). Antes só o ✓ contava.
  const accountOut = allWithdrawals.filter(w => accountIds.has(w.bucket_id));
  const unpaid = round(billRows(sheet ? { ...sheet, month } : null, accountOut).reduce((s, b) => s + Math.max(0, b.left), 0));
  const prevTotals = Object.fromEntries(totalsByCategory(prevSheet?.items || [], learned).map(c => [c.id, c.value]));
  const categories = budgetStatus(totalsByCategory(items, learned), budgets).map(c => ({
    ...c,
    prev: prevTotals[c.id] || 0,
    delta: round(c.value - (prevTotals[c.id] || 0))
  }));

  // Aportes e saques
  const plan = contributionPlan(buckets, { records, extras, stocks }, month, monthly);
  const fixedIds = new Set(buckets.filter(b => b.kind !== 'stocks').map(b => b.id));
  const record = records.find(r => r.month === month);
  const contributed = round(
    (record?.allocations || []).filter(a => fixedIds.has(a.bucket_id)).reduce((s, a) => s + num(a.amount), 0) +
      extras.filter(e => fixedIds.has(e.bucket_id) && inMonth(e.date, month)).reduce((s, e) => s + num(e.amount), 0) +
      stockMonthTotal(stocks, month)
  );
  // Ajuste de saldo da conta corrente é correção, não saque nem gasto.
  const outs = withdrawals.filter(w => inMonth(w.date, month) && w.origin?.kind !== 'ajuste');
  const withdrawn = round(outs.reduce((s, w) => s + withdrawalBrl(w), 0));

  // Patrimônio: fim do mês anterior → fim deste mês. O que não veio de aporte nem de saque é rendimento.
  const start = round(totalBalance(buckets, records, extras, withdrawals, monthEnd(prevMonth, now), stocks));
  const end = round(totalBalance(buckets, records, extras, withdrawals, monthEnd(month, now), stocks));
  const change = round(end - start);
  const earned = round(change - contributed + withdrawn);

  return {
    month,
    prevMonth,
    closed: monthEnd(month, now) < now,
    sheet: {
      income,
      bills,
      leftover: monthLeftover(sheet),
      unpaid,
      prevBills: monthBills(prevSheet),
      billsDelta: round(bills - monthBills(prevSheet)),
      savingsRate: income > 0 ? round((plan.actual / income) * 100) : null
    },
    categories,
    over: categories.filter(c => c.level === 'over'),
    plan,
    contributed,
    withdrawn,
    withdrawals: outs,
    patrimony: { start, end, change, earned, changePct: start > 0 ? round((change / start) * 100) : null }
  };
}
