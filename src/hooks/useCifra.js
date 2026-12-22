// Junta, num objeto só, os números que a Cifra usa. Tudo vem das mesmas funções das telas
// (conta corrente, plano de aporte, investimentos, categorias), nada é calculado de novo aqui.
import { useMemo } from 'react';
import useAccount from '@/hooks/useAccount';
import useAssistant from '@/hooks/useAssistant';
import useSetting from '@/hooks/useSetting';
import { investmentsOf } from '@/hooks/useInvestments';
import { learnedCategories, totalsByCategory } from '@/lib/categories';
import { monthKey } from '@/lib/dates';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';

export default function useCifraFacts(data) {
  const acc = useAccount(data);
  const assistant = useAssistant();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  return useMemo(() => {
    if (acc.loading || assistant.loading || !plan) return null;
    const month = monthKey();
    const monthly = Number(plan.monthly) || 0;
    const { buckets, records, extras, stocks } = data;
    const st = contributionPlan(buckets, { records, extras, stocks }, month, monthly);
    const inv = investmentsOf(data);
    const item = id => inv.list.find(x => x.b.id === id);
    const share = id => (inv.total > 0 && item(id) ? Math.round((Math.max(0, item(id).value) / inv.total) * 1000) / 10 : null);
    const items = assistant.current?.items || [];
    return {
      month,
      today: acc.today,
      hasAccount: !!acc.account,
      balance: acc.balance || 0,
      projected: acc.projected || 0,
      bills: acc.bills || [],
      incomes: acc.incomes || [],
      keepPct: assistant.settings.keepPct,
      keepMin: assistant.settings.keepMin,
      accountPct: Number(acc.account?.percentage) || 0,
      plan: { monthly, ...st },
      invested: inv.total,
      buckets: buckets.map(b => ({
        id: b.id,
        name: b.name,
        kind: b.kind,
        percentage: Number(b.percentage) || 0,
        protected: !!b.protected,
        balance: item(b.id)?.value ?? null,
        gain: item(b.id)?.gain ?? 0,
        share: share(b.id)
      })),
      categories: totalsByCategory(items, learnedCategories(assistant.records))
    };
  }, [acc, assistant, plan, data]);
}
