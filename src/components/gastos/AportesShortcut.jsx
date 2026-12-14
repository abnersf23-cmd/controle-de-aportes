// Atalho para a aba Aportes, no fim de Gastos mensais: o resumo do mês e um botão.
// (O quadro completo "Aportes do mês" mudou para a aba Aportes.)
import { ArrowRight, PiggyBank } from 'lucide-react';
import useSetting from '@/hooks/useSetting';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';
import { brl, monthKey } from '@/lib/finance';

export default function AportesShortcut({ data, goTo }) {
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  if (!plan) return null;
  const st = contributionPlan(data.buckets, data, monthKey(), Number(plan.monthly) || 0);
  const done = st.rows.filter(r => r.planned > 0 && r.actual >= r.planned - 0.004).length;
  const progress = st.planned > 0 ? Math.min(100, (st.actual / st.planned) * 100) : 0;
  return (
    <button
      type="button"
      onClick={() => goTo('aportes')}
      className="card rise flex w-full flex-wrap items-center gap-4 rounded-[20px] px-[22px] py-4 text-left transition hover:border-accent/50"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
        <PiggyBank size={20} />
      </span>
      <span className="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
        <strong className="text-[15px]">Aportes do mês</strong>
        <span className="text-[13px] text-muted">
          {brl(st.actual)} de {brl(st.planned)} · {done} de {st.rows.length} feitos{st.missing > 0 ? ` · falta ${brl(st.missing)}` : ''}
        </span>
      </span>
      <span className="h-2 flex-[1_1_120px] overflow-hidden rounded-full bg-muted/10">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
      </span>
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-accent">
        Abrir Aportes <ArrowRight size={16} />
      </span>
    </button>
  );
}
