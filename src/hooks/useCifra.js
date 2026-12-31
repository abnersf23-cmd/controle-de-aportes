// Junta, num objeto só, os números que o Cifra usa. Tudo vem das mesmas funções das telas
// (conta corrente, plano de aporte, investimentos, categorias), nada é calculado de novo aqui.
import { useMemo } from 'react';
import useAccount from '@/hooks/useAccount';
import useAssistant from '@/hooks/useAssistant';
import useSetting from '@/hooks/useSetting';
import { investmentsOf } from '@/hooks/useInvestments';
import { learnedCategories, totalsByCategory } from '@/lib/categories';
import { monthKey } from '@/lib/dates';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';
import { bucketContributions, stockQuantity } from '@/lib/finance';
import { goalCurrent, goalsPanel, portfolioNet } from '@/lib/goals';
import useGoalBasis from '@/hooks/useGoalBasis';
import { netPosition, realGain, taxMode } from '@/lib/tax';
import { lastCheck } from '@/lib/bankCheck';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { addMonths } from '@/lib/dates';
import { monthClosing } from '@/lib/closing';
import { SNAPSHOT_KEY, buildTimeline, computedBalances, contributionEvents, monthRange, timelineSummary, trimEmptyStart } from '@/lib/history';
import { passiveGoal, passiveIncome, proventosCalendar } from '@/lib/proventos';
import { reserveSummary } from '@/lib/reserve';
import { round } from '@/lib/finance';
import { vacationReminders } from '@/lib/ferias';
import { REMINDERS_KEY, REMINDER_DEFAULTS } from '@/lib/reminders';
import { IR_CODES_KEY } from '@/lib/ir';

export const RENDA_PASSIVA_KEY = 'rendaPassiva';
// Linha do tempo do patrimônio investido (sem a conta corrente), igual ao gráfico do Início.
export function investedTimeline(data, month, snapshots = {}, accountId = null) {
  const { buckets, records, extras, withdrawals, stocks } = data;
  const evs = contributionEvents({ buckets, records, extras, withdrawals, stocks });
  if (!evs.length) return [];
  const months = monthRange(evs[0].month, month);
  const computed = computedBalances(months, { buckets, records, extras, withdrawals, stocks });
  const total = trimEmptyStart(buildTimeline({ months, computed, events: evs, snapshots }));
  if (!accountId) return total;
  const byMonth = Object.fromEntries(buildTimeline({ months, computed, events: evs, snapshots, asset: accountId }).map(p => [p.month, p]));
  return total.map(p => {
    const balance = round(p.balance - (byMonth[p.month]?.balance || 0));
    const invested = round(p.invested - (byMonth[p.month]?.invested || 0));
    // `flow` (o que entrou no mês) também sem a conta corrente: salário não é aporte.
    const flow = round(p.flow - (byMonth[p.month]?.flow || 0));
    return { ...p, balance, invested, flow, gain: round(balance - invested) };
  });
}
// Quanto do plano de aporte vai para FIIs e ações por mês.
export const stocksMonthly = (buckets = [], monthly = 0) =>
  round(((Number(monthly) || 0) * buckets.filter(b => b.kind === 'stocks').reduce((s, b) => s + (Number(b.percentage) || 0), 0)) / 100);
const GOALS_STEP = 100;

export default function useCifraFacts(data) {
  const acc = useAccount(data);
  const assistant = useAssistant();
  const goalCfg = useGoalBasis();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const [market] = useSetting('marketRates', null);
  const [budgets] = useSetting('budgets', {});
  const [renda] = useSetting(RENDA_PASSIVA_KEY, { target: 0, label: '' });
  const snapshots = useLiveQuery(async () => (await db.settings.get(SNAPSHOT_KEY))?.value || {}, []);
  // O que o Cifra lê das outras telas (planilha fixa, backup, simuladores, perfil, lembretes, IR).
  const extra = useLiveQuery(async () => {
    const get = async k => (await db.settings.get(k))?.value ?? null;
    return {
      fixed: await db.fixed.toArray(),
      lastBackup: await get('lastBackup'),
      lastCloudBackup: await get('lastCloudBackup'),
      retirement: (await get('retirement')) || {},
      cifraSettings: (await get('cifra')) || {},
      perfil: (await get('perfil')) || {},
      lembretes: { ...REMINDER_DEFAULTS, ...((await get(REMINDERS_KEY)) || {}) },
      irCodes: (await get(IR_CODES_KEY)) || {}
    };
  }, []);
  return useMemo(() => {
    if (acc.loading || assistant.loading || goalCfg.loading || !plan || !budgets || !renda || !snapshots || !extra) return null;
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
    // Mesmo cálculo de meta das telas (lib/goals): bruto ou líquido, retorno de FIIs e inflação da Projeção.
    const goalArgs = {
      current: goalCurrent(goalCfg.basis, { invested: inv.total, net: port }),
      monthly,
      buckets,
      inflation: goalCfg.inflation,
      extra: (data.goals || []).map(g => g.target_amount),
      basis: goalCfg.basis,
      stockReturn: goalCfg.stockReturn
    };
    const goalPanel = goalsPanel(goalArgs);
    // Crescimento do patrimônio investido (Evolução) e resumo do mês (Fechamento).
    const points = investedTimeline(data, month, snapshots, acc.account?.id || null);
    const growth = timelineSummary(points);
    const prevPoint = points.length > 1 ? points[points.length - 2] : null;
    const closingOf = m =>
      monthClosing({
        month: m,
        expenses: assistant.records,
        learned: learnedCategories(assistant.records),
        budgets,
        buckets,
        records,
        extras,
        withdrawals: data.withdrawals,
        stocks,
        monthly,
        incomePlan: acc.plan
      });
    // Proventos e renda passiva.
    const quotes = data.quotes || {};
    const passive = passiveIncome(stocks, quotes);
    const rendaGoal =
      Number(renda.target) > 0
        ? passiveGoal({ income: passive.monthly, cost: passive.cost, target: renda.target, monthlyIn: stocksMonthly(buckets, monthly) })
        : null;
    const reserve = reserveSummary({
      buckets,
      records,
      extras,
      withdrawals: data.withdrawals,
      settings: assistant.settings,
      average: assistant.bills.average,
      contribution: assistant.suggestion.contribution
    });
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
      // FIIs e ações com as cotas de hoje (para "recebi 12,50 de MXRF11").
      stocks: (stocks || []).map(s => ({ id: s.id, ticker: s.ticker, shares: stockQuantity(s) })),
      categories: totalsByCategory(items, learnedCategories(assistant.records)),
      net: { gross: port.gross, net: port.net, tax: port.tax, items: netItems },
      ipca12m,
      cdi: Number(rates.cdi?.value) || 0,
      goals: goalPanel,
      goalsPlus: goalsPanel({ ...goalArgs, monthly: monthly + GOALS_STEP }),
      goalsPlusStep: GOALS_STEP,
      growth,
      // Últimos 12 meses do patrimônio investido, para o quadro do Cifra ("mostra a evolução").
      timeline: points.slice(-12).map(p => ({ month: p.month, balance: p.balance })),
      monthGrowth: prevPoint ? { delta: round(inv.total - prevPoint.balance) } : null,
      closing: closingOf(month),
      closingPrev: closingOf(addMonths(month, -1)),
      proventos: { calendar: proventosCalendar(stocks, quotes), passive },
      passiveGoal: rendaGoal ? { ...rendaGoal, label: renda.label || '' } : null,
      reserve,
      ferias: acc.plan ? vacationReminders(acc.plan, assistant.records, acc.today) : [],
      // Dados das telas para as respostas do lib/cifraAppRespostas.js (lidos, nunca recalculados aqui).
      raw: {
        data,
        expenses: assistant.records,
        statement: acc.statement || [],
        accountId: acc.account?.id || null,
        accountYield: acc.yield || 0,
        budgets,
        market: rates,
        points,
        ...extra
      }
    };
  }, [acc, assistant, plan, market, data, budgets, renda, snapshots, extra, goalCfg.loading, goalCfg.basis, goalCfg.inflation, goalCfg.stockReturn]);
}
