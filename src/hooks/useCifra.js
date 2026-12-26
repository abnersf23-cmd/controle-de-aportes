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
import { bucketContributions } from '@/lib/finance';
import { goalsPanel, portfolioNet } from '@/lib/goals';
import { netPosition, realGain, taxMode } from '@/lib/tax';
import { lastCheck } from '@/lib/bankCheck';

export default function useCifraFacts(data) {
  const acc = useAccount(data);
  const assistant = useAssistant();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const [market] = useSetting('marketRates', null);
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
    // Líquido, ganho real e conferência com o banco: as mesmas contas da página de cada bucket
    // e do painel de metas (lib/tax, lib/goals, lib/bankCheck).
    const rates = market || {};
    const ipca12m = Number(rates.ipca?.value) || 0;
    const port = portfolioNet(data);
    const netItems = port.items.map(({ b, gross, net, tax }) => {
      const fixed = b.kind !== 'stocks' && b.rate_type !== 'fed' && b.kind !== 'account';
      const pos = fixed ? netPosition(b, bucketContributions(b.id, data.records, data.extras, data.withdrawals)) : null;
      const real = pos?.lots?.length ? realGain(pos, { monthly: rates.ipcaMonthly || [], ipca12m }) : null;
      return {
        id: b.id,
        name: b.name,
        kind: b.kind,
        mode: fixed ? taxMode(b) : 'none',
        gross,
        net,
        tax,
        iof: pos?.iof || 0,
        ir: pos?.ir || 0,
        gain: pos?.gain || 0,
        netGain: pos?.netGain || 0,
        nextDrop: pos?.nextDrop || null,
        real: real?.real ?? null,
        inflation: real?.inflation ?? null,
        estimated: !!real?.estimated,
        check: lastCheck(b)
      };
    });
    const goalPanel = goalsPanel({ current: port.net, monthly, buckets, inflation: ipca12m, extra: (data.goals || []).map(g => g.target_amount) });
    return {
      month,
      today: acc.today,
      hasAccount: !!acc.account,
      balance: acc.balance || 0,
      projected: acc.projected || 0,
      bills: acc.bills || [],
      incomes: acc.incomes || [],
      income: acc.plan || null,
      // Depósito manual deste mês com o valor do salário: pode ser o salário lançado à mão.
      manualSalary: (() => {
        const net = (acc.incomes || []).find(i => i.kind === 'salario')?.amount;
        if (!net) return null;
        const r = (acc.statement || []).find(x => x.kind === 'deposito' && String(x.date || '').startsWith(month) && Math.abs(Number(x.amount) - net) < 0.01);
        return r ? { date: r.date, amount: Number(r.amount) } : null;
      })(),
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
      categories: totalsByCategory(items, learnedCategories(assistant.records)),
      net: { gross: port.gross, net: port.net, tax: port.tax, items: netItems },
      ipca12m,
      goals: goalPanel
    };
  }, [acc, assistant, plan, market, data]);
}
