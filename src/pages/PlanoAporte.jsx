import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import useSetting from '@/hooks/useSetting';
import { PLAN_DEFAULTS } from '@/lib/plan';
import { brl, round } from '@/lib/finance';

// Plano de aporte mensal: o valor por mês e a divisão entre os buckets, mostrando na hora
// quanto vai (em R$) para cada parte. Os percentuais são os mesmos da aba Ativos.
export default function PlanoAporte({ data }) {
  const { buckets } = data;
  const run = useAction();
  const [plan, savePlan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const [monthly, setMonthly] = useState('');
  const [values, setValues] = useState({});
  useEffect(() => setValues(Object.fromEntries(buckets.map(b => [b.id, Number(b.percentage) || 0]))), [buckets]);
  useEffect(() => {
    if (plan) setMonthly(String(plan.monthly ?? ''));
  }, [plan]);
  if (!plan) return null;

  const total = Number(String(monthly).replace(',', '.')) || 0;
  const sum = round(Object.values(values).reduce((a, b) => a + Number(b || 0), 0));
  const valid = Math.abs(sum - 100) < 0.01;
  const changedPct = buckets.some(b => Number(values[b.id]) !== Number(b.percentage));
  const changedMonthly = total !== Number(plan.monthly || 0);
  const save = () =>
    run(async () => {
      if (changedMonthly) await savePlan({ ...plan, monthly: total });
      if (changedPct) await data.savePercentages(values);
    }, 'Plano de aporte salvo.');

  return (
    <div className="space-y-5">
      <PageHeader title="Plano de aporte" subtitle="Quanto você aporta por mês e como isso se divide entre os investimentos." />
      <section className="card rise flex max-w-[860px] flex-col gap-5 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[17px] font-bold">Plano de aporte mensal</span>
            <span className="text-[13px] text-muted">Mexa nos percentuais e veja na hora quanto vai para cada parte.</span>
          </div>
          <label className="flex flex-col gap-1 text-xs text-muted">
            Valor por mês (R$)
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="50"
              value={monthly}
              onChange={e => setMonthly(e.target.value)}
              className="field mt-0 w-40 text-base"
              aria-label="Valor do aporte por mês"
            />
          </label>
        </div>

        <div className="flex h-4 gap-0.5 overflow-hidden rounded-lg" aria-hidden="true">
          {buckets
            .filter(b => Number(values[b.id]) > 0)
            .map(b => (
              <div key={b.id} style={{ flex: Number(values[b.id]), background: b.color }} title={`${b.name}: ${values[b.id]}%`} />
            ))}
        </div>

        <div className="flex flex-col gap-3">
          {buckets.map(b => {
            const p = Number(values[b.id]) || 0;
            return (
              <div
                key={b.id}
                className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_52px_110px] items-center gap-3.5 max-sm:grid-cols-[minmax(0,1fr)_52px_96px]"
              >
                <span className="flex min-w-0 items-center gap-2 font-semibold">
                  <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: b.color }} />
                  <span className="truncate">{b.name}</span>
                  {b.kind === 'account' && <span className="chip shrink-0 bg-muted/10 text-muted">fica na conta</span>}
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={p}
                  onChange={e => setValues(v => ({ ...v, [b.id]: Number(e.target.value) }))}
                  aria-label={`Percentual de ${b.name}`}
                  className="accent-accent max-sm:hidden"
                />
                <span className="flex items-center justify-end gap-0.5">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={p}
                    onChange={e => setValues(v => ({ ...v, [b.id]: Number(e.target.value) }))}
                    aria-label={`Percentual de ${b.name} (número)`}
                    className="num w-9 bg-transparent text-right outline-none"
                  />
                  <span className="text-muted">%</span>
                </span>
                <span className="num text-right font-bold">{brl(round((total * p) / 100))}</span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className={`text-[13px] font-semibold ${valid ? 'text-accent' : 'text-warn'}`}>
            {valid ? `Soma 100% · ${brl(total)} por mês` : `A soma está em ${sum}%: ajuste para fechar 100%`}
          </span>
          <div className="flex gap-2">
            <button
              className="btn-secondary"
              disabled={!changedPct && !changedMonthly}
              onClick={() => {
                setValues(Object.fromEntries(buckets.map(b => [b.id, Number(b.percentage) || 0])));
                setMonthly(String(plan.monthly ?? ''));
              }}
            >
              Desfazer
            </button>
            <button className="btn-primary" disabled={!valid || (!changedPct && !changedMonthly)} onClick={save}>
              Salvar plano
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
