// Saldo de hoje de cada investimento (sem a conta corrente): buckets pelo rendimento calculado e
// FIIs e Ações a preço de mercado (ou pelo custo, sem cotação). Usado no Início e em Investimentos.
import { useMemo } from 'react';
import { isAccount } from '@/lib/account';
import { bucketBalance, round, stockInvested, stockMarketValue } from '@/lib/finance';

export function investmentsOf({ buckets, records, extras, withdrawals, stocks, quotes = {} }) {
  {
    const list = buckets
      .filter(b => !isAccount(b) && b.kind !== 'stocks' && !b.archived)
      .map(b => {
        const bal = bucketBalance(b, records, extras, withdrawals);
        return { b, value: bal.balance, gain: round((bal.yield || 0) + (bal.exchange || 0)) };
      });
    const sb = buckets.find(b => b.kind === 'stocks' && !b.archived);
    if (sb) {
      const value = round(stocks.reduce((s, st) => s + (stockMarketValue(st, quotes[st.ticker]) ?? stockInvested(st)), 0));
      const cost = round(stocks.reduce((s, st) => s + stockInvested(st), 0));
      list.push({ b: sb, value, gain: round(value - cost), stocks: true });
    }
    const total = round(list.reduce((s, x) => s + x.value, 0));
    const gain = round(list.reduce((s, x) => s + x.gain, 0));
    return { list, total, gain };
  }
}

export default function useInvestments({ buckets, records, extras, withdrawals, stocks, quotes }) {
  return useMemo(() => investmentsOf({ buckets, records, extras, withdrawals, stocks, quotes }), [buckets, records, extras, withdrawals, stocks, quotes]);
}
