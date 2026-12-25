// Tudo que as telas precisam saber da conta corrente, calculado a partir dos dados do app.
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { INCOME_DEFAULTS, INCOME_KEY, accountStatement, findAccount, loosePairs, monthBills, monthFlow, projectedEnd, scheduledIncomes } from '@/lib/account';
import { bucketBalance } from '@/lib/finance';
import { monthKey, today as todayKey } from '@/lib/dates';

// `month`: o mês mostrado (padrão: o atual). Para meses passados as contas em aberto contam
// como atrasadas; para meses futuros, nenhuma está atrasada.
export default function useAccount(data, month = monthKey()) {
  const plan = useLiveQuery(async () => ({ ...INCOME_DEFAULTS, ...((await db.settings.get(INCOME_KEY))?.value || {}) }), []);
  const record = useLiveQuery(() => db.expenses.where('month').equals(month).first(), [month]);
  const account = findAccount(data.buckets);
  const today = todayKey();
  return useMemo(() => {
    const thisMonth = monthKey();
    const todayDay = month === thisMonth ? Number(today.slice(8)) : month < thisMonth ? 99 : null;
    const accountWithdrawals = account ? data.withdrawals.filter(w => w.bucket_id === account.id) : [];
    const bills = monthBills(record ? { ...record, month } : null, accountWithdrawals, todayDay, plan || INCOME_DEFAULTS);
    const incomes = scheduledIncomes(month, plan || INCOME_DEFAULTS, record);
    if (!account) return { account: null, plan: plan || INCOME_DEFAULTS, bills, incomes, record, month, today, loading: plan === undefined };
    const statement = accountStatement(account, data);
    const bal = bucketBalance(account, data.records, data.extras, data.withdrawals);
    const flow = monthFlow(statement, month);
    return {
      account,
      plan: plan || INCOME_DEFAULTS,
      record,
      month,
      today,
      bills,
      incomes,
      statement,
      balance: bal.balance,
      yield: bal.yield || 0,
      pending: bal.pending || 0,
      flow,
      projected: projectedEnd({ balance: bal.balance, incomes: month === thisMonth ? incomes : [], today, bills: month === thisMonth ? bills : [] }),
      toReview: statement.filter(r => r.review || r.maybeTransfer),
      loosePairs: loosePairs(account, data),
      loading: plan === undefined
    };
  }, [account, data, plan, record, month, today]);
}
