// Meta "renda passiva cobre X": quanto dos seus gastos os proventos já pagam sozinhos.
// X pode ser um valor livre ou uma conta da planilha (ex.: a conta de celular).
import { useMemo, useState } from 'react';
import { Pencil, Sprout } from 'lucide-react';
import useSetting from '@/hooks/useSetting';
import useAssistant from '@/hooks/useAssistant';
import { GLOW, useGlow } from '@/components/cifra/CifraContext';
import { RENDA_PASSIVA_KEY, stocksMonthly } from '@/hooks/useCifra';
import { PLAN_DEFAULTS } from '@/lib/plan';
import { passiveGoal, passiveIncome } from '@/lib/proventos';
import { brl } from '@/lib/finance';

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const pctText = v => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export default function PassiveGoalCard({ data }) {
  const [goal, save] = useSetting(RENDA_PASSIVA_KEY, { target: 0, label: '' });
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const assistant = useAssistant();
  const glow = useGlow('renda-passiva');
  const [editing, setEditing] = useState(false);
  const passive = useMemo(() => passiveIncome(data.stocks, data.quotes), [data.stocks, data.quotes]);
  const bills = (assistant.current?.items || [])
    .filter(i => String(i.name || '').trim())
    .map(i => ({ name: i.name.trim(), value: Math.round(((Number(i.vale) || 0) + (Number(i.pagamento) || 0)) * 100) / 100 }))
    .filter(b => b.value > 0)
    .sort((a, b) => a.value - b.value);
  if (!goal || !plan) return null;
  const monthlyIn = stocksMonthly(data.buckets, plan.monthly);
  const g = Number(goal.target) > 0 ? passiveGoal({ income: passive.monthly, cost: passive.cost, target: goal.target, monthlyIn }) : null;

  const submit = e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const target = Number(String(f.get('target') || '').replace(',', '.'));
    save({
      target: target > 0 ? Math.round(target * 100) / 100 : 0,
      label: String(f.get('label') || '')
        .trim()
        .slice(0, 40)
    });
    setEditing(false);
  };

  return (
    <section className={`card rise flex flex-col gap-3 rounded-[20px] p-[22px] transition-shadow ${glow ? GLOW : ''}`} aria-label="Meta de renda passiva">
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2 text-[15px] font-bold">
          <Sprout size={16} className="text-accent" /> Renda passiva cobre…
        </span>
        <button className="btn-ghost p-2" onClick={() => setEditing(v => !v)} aria-label="Escolher a meta de renda passiva" aria-expanded={editing}>
          <Pencil size={15} />
        </button>
      </div>
      <p className="text-[13px] text-muted">
        Hoje seus proventos dão <strong className="num text-ink">~{brl(passive.monthly)}/mês</strong> (média dos últimos 12 meses com as cotas de hoje).
      </p>

      {(editing || !g) && (
        <form onSubmit={submit} className="space-y-2.5 rounded-xl bg-surface2 p-3">
          <p className="text-[13px] font-semibold">O que você quer que os proventos paguem?</p>
          {bills.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Contas do mês">
              {bills.slice(0, 8).map(b => (
                <button
                  type="button"
                  key={b.name}
                  className="min-h-[32px] rounded-full border border-line px-3 text-[12.5px] font-medium text-muted hover:border-accent hover:text-accent"
                  onClick={() => {
                    save({ target: b.value, label: b.name });
                    setEditing(false);
                  }}
                >
                  {b.name} · {brl(b.value)}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              name="label"
              defaultValue={goal.label}
              placeholder="Nome (ex.: Internet)"
              maxLength={40}
              className="field mt-0 min-h-[40px] flex-[2_1_160px] rounded-xl"
            />
            <input
              name="target"
              type="number"
              min="1"
              step="0.01"
              required
              defaultValue={goal.target || ''}
              placeholder="R$ por mês"
              aria-label="Valor por mês"
              className="field mt-0 min-h-[40px] flex-[1_1_110px] rounded-xl"
            />
            <button className="btn-primary min-h-[40px] rounded-xl px-4">Salvar meta</button>
          </div>
        </form>
      )}

      {g && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm">
              {goal.label ? <strong>{goal.label}</strong> : 'Meta'} · <span className="num">{brl(g.target)}/mês</span>
            </span>
            <span className={`num text-xl font-extrabold ${g.reached ? 'text-good' : ''}`}>{pctText(g.covered)}</span>
          </div>
          <div
            className="h-3 overflow-hidden rounded-full bg-surface2"
            role="progressbar"
            aria-valuenow={Math.round(g.covered)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="bar-fill h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400" style={{ width: `${g.covered}%` }} />
          </div>
          {g.reached ? (
            <p className="rounded-xl bg-good/10 p-3 text-sm text-good">Meta batida: os proventos já pagam {goal.label || 'esse valor'} sozinhos. 🎉</p>
          ) : (
            <div className="space-y-1 text-[13px] text-muted">
              <p>
                Faltam <strong className="num text-ink">{brl(g.missingIncome)}/mês</strong> de renda.
                {g.extraNeeded != null && (
                  <>
                    {' '}
                    Com o rendimento de hoje ({pctText(g.yieldMonthly * 100)} ao mês sobre o que você pagou), seriam mais{' '}
                    <strong className="num text-ink">{brl(g.extraNeeded)}</strong> em FIIs e ações.
                  </>
                )}
              </p>
              {g.date ? (
                <p>
                  Seguindo o plano ({brl(monthlyIn)}/mês para FIIs e ações) e reinvestindo os proventos, chega em{' '}
                  <strong className="text-ink">
                    {SHORT[g.date.getMonth()]}/{g.date.getFullYear()}
                  </strong>{' '}
                  (estimativa).
                </p>
              ) : (
                <p>Sem aporte para FIIs e ações no plano, não dá para prever a data.</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
