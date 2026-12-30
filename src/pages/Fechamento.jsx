import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { Empty, PageHeader } from '@/components/ui/Bits';
import useExpenses from '@/hooks/useExpenses';
import useSetting from '@/hooks/useSetting';
import useListTools from '@/components/ui/ListTools';
import { applyFixed } from '@/db/expenses';
import { learnedCategories } from '@/lib/categories';
import { monthClosing } from '@/lib/closing';
import { PLAN_DEFAULTS } from '@/lib/plan';
import { INCOME_DEFAULTS, INCOME_KEY } from '@/lib/account';
import { addMonths, monthKey } from '@/lib/dates';
import { brl, dateLabel, monthLabel, withdrawalBrl } from '@/lib/finance';

const signed = v => `${v > 0 ? '+' : ''}${brl(v)}`;
const tone = (v, goodWhenUp = true) => (v === 0 ? 'text-muted' : v > 0 === goodWhenUp ? 'text-good' : 'text-bad');

// Fechamento do mês: um resumo para conferir (e imprimir ou salvar em PDF) depois que o mês acaba.
export default function Fechamento({ data }) {
  const { buckets, records, extras, withdrawals, stocks } = data;
  const { records: sheets, fixed, loading } = useExpenses();
  const [budgets] = useSetting('budgets', {});
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const [incomePlan] = useSetting(INCOME_KEY, INCOME_DEFAULTS);
  const [month, setMonth] = useState(monthKey());
  const c = useMemo(() => {
    if (loading || !budgets || !plan || incomePlan === undefined) return null;
    // Contas com 📌 contam mesmo num mês que você ainda não abriu na planilha.
    const raw = sheets.find(r => r.month === month);
    const filled = applyFixed(fixed, month, raw) || raw;
    const expenses = [...sheets.filter(r => r.month !== month), ...(filled ? [{ ...filled, month }] : [])];
    return monthClosing({
      month,
      expenses,
      learned: learnedCategories(sheets),
      budgets,
      buckets,
      records,
      extras,
      withdrawals,
      stocks,
      monthly: plan.monthly,
      incomePlan
    });
  }, [loading, budgets, plan, incomePlan, sheets, fixed, month, buckets, records, extras, withdrawals, stocks]);
  const wList = useListTools(c?.withdrawals || [], {
    getDate: w => w.date,
    getText: w => `${w.bucket_name || ''} ${w.note || ''}`,
    label: 'saques',
    periods: false
  });
  if (!c) return null;

  const { sheet, patrimony: p } = c;
  const top = c.categories.filter(x => x.value > 0)[0];
  const highlights = [
    c.plan.planned > 0 &&
      `Você aportou ${brl(c.plan.actual)} de ${brl(c.plan.planned)} planejados${c.plan.missing > 0 ? ` (faltaram ${brl(c.plan.missing)})` : ' 🎉'}.`,
    sheet.bills > 0 &&
      `As contas somaram ${brl(sheet.bills)}${sheet.prevBills > 0 ? `, ${sheet.billsDelta === 0 ? 'igual ao' : `${signed(sheet.billsDelta)} em relação ao`} mês anterior` : ''}.`,
    sheet.savingsRate != null && `Taxa de poupança: ${sheet.savingsRate.toLocaleString('pt-BR')}% das entradas viraram aporte.`,
    top && `Maior categoria: ${top.label} (${brl(top.value)}).`,
    c.over.length > 0 && `Passou do orçamento em: ${c.over.map(x => `${x.label} (${signed(-x.left)})`).join(', ')}.`,
    `Patrimônio: de ${brl(p.start)} para ${brl(p.end)} (${signed(p.change)}), com ${brl(p.earned)} de rendimento.`,
    sheet.unpaid > 0 && `${brl(sheet.unpaid)} em contas ainda sem o ✓ de pago.`
  ].filter(Boolean);
  const hasData = sheet.bills > 0 || sheet.income > 0 || c.plan.actual > 0 || c.withdrawn > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Fechamento de ${monthLabel(month)}`}
        subtitle={c.closed ? 'Resumo do mês que passou, comparado com o anterior.' : 'O mês ainda não acabou: os números são parciais.'}
      >
        <div className="flex items-center gap-1 print:hidden">
          <button className="btn-ghost" onClick={() => setMonth(m => addMonths(m, -1))} aria-label="Mês anterior">
            <ChevronLeft size={18} />
          </button>
          <button className="btn-ghost" onClick={() => setMonth(m => addMonths(m, 1))} disabled={month >= monthKey()} aria-label="Próximo mês">
            <ChevronRight size={18} />
          </button>
          <button className="btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Imprimir / PDF
          </button>
        </div>
      </PageHeader>

      {!hasData ? (
        <Empty>Nada registrado em {monthLabel(month)}.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <FStat label={`Aportado em ${monthLabel(month).split(' ')[0].toLowerCase()}`} value={brl(c.contributed)} cls="text-accent" />
            <FStat label="Retirado dos investimentos" value={brl(c.withdrawn)} cls={c.withdrawn > 0 ? 'text-bad' : ''} />
            <FStat label="Rendimento do mês" value={brl(p.earned)} cls={tone(p.earned)} />
            <FStat
              label="Variação do patrimônio"
              value={p.changePct != null ? `${p.changePct > 0 ? '+' : ''}${p.changePct.toLocaleString('pt-BR')}%` : signed(p.change)}
              cls={tone(p.change)}
            />
          </div>

          <section className="card rise flex flex-col gap-3.5 p-[22px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-bold">Previsto x realizado · {monthLabel(month).toLowerCase()}</h2>
              <span className="num text-[13px] text-muted">
                {brl(c.plan.actual)} de {brl(c.plan.planned)}
                {c.plan.planned > 0 && ` · ${Math.round((c.plan.actual / c.plan.planned) * 100)}%`}
              </span>
            </div>
            {c.plan.rows.map(r => {
              const scale = Math.max(r.planned, r.actual) * 1.1 || 1;
              const color = buckets.find(b => b.id === r.id)?.color || 'rgb(var(--accent))';
              return (
                <div key={r.id} className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap justify-between gap-1.5 text-[13px]">
                    <span className="font-semibold">
                      {r.icon} {r.name}
                    </span>
                    <span className="num text-muted">
                      {brl(r.actual)} de {brl(r.planned)}
                      {r.planned > 0 && ` · ${Math.round((r.actual / r.planned) * 100)}%`}
                      {r.diff !== 0 && <span className={`ml-1 ${tone(r.diff)}`}>({signed(r.diff)})</span>}
                    </span>
                  </div>
                  <div className="relative h-3.5 rounded-full bg-muted/10">
                    <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(r.actual / scale) * 100}%`, background: color }} />
                    {r.planned > 0 && (
                      <span className="absolute -inset-y-[3px] w-0.5 bg-ink opacity-50" style={{ left: `${(r.planned / scale) * 100}%` }} title="Previsto" />
                    )}
                  </div>
                </div>
              );
            })}
          </section>

          <section className="card p-5">
            <h2 className="mb-2 font-bold">Resumo</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {highlights.map(h => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="mb-3 font-bold">Planilha de gastos</h2>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Entradas (dia 15 + dia 30)</dt>
                  <dd className="font-semibold">{brl(sheet.income)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Contas</dt>
                  <dd className="font-semibold">− {brl(sheet.bills)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-1.5">
                  <dt className="text-muted">Sobra</dt>
                  <dd className={`font-bold ${sheet.leftover < 0 ? 'text-bad' : 'text-good'}`}>{brl(sheet.leftover)}</dd>
                </div>
              </dl>
            </section>
            <section className="card p-5">
              <h2 className="mb-3 font-bold">Patrimônio</h2>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Fim de {monthLabel(c.prevMonth)}</dt>
                  <dd className="font-semibold">{brl(p.start)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">+ Aportes</dt>
                  <dd className="font-semibold">{brl(c.contributed)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">− Saques e gastos dos investimentos</dt>
                  <dd className="font-semibold">{brl(c.withdrawn)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">+ Rendimento</dt>
                  <dd className={`font-semibold ${tone(p.earned)}`}>{brl(p.earned)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-1.5">
                  <dt className="text-muted">{c.closed ? `Fim de ${monthLabel(month)}` : 'Hoje'}</dt>
                  <dd className="font-bold">
                    {brl(p.end)}{' '}
                    <span className={`text-xs ${tone(p.change)}`}>
                      {p.changePct != null && `(${p.changePct > 0 ? '+' : ''}${p.changePct.toLocaleString('pt-BR')}%)`}
                    </span>
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-[11px] text-faint">
                Sem a conta corrente. FIIs e Ações entram pelo valor aportado (custo), porque o app não tem a cotação de meses passados; por isso o total pode
                ser um pouco diferente do investido do menu, que usa a cotação de hoje.
              </p>
            </section>
          </div>

          {c.categories.length > 0 && (
            <section className="card overflow-x-auto p-5">
              <h2 className="mb-3 font-bold">Gastos por categoria</h2>
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-1">Categoria</th>
                    <th className="pb-1 text-right">{monthLabel(month)}</th>
                    <th className="pb-1 text-right">Mês anterior</th>
                    <th className="pb-1 text-right">Diferença</th>
                    <th className="pb-1 text-right">Orçamento</th>
                  </tr>
                </thead>
                <tbody>
                  {c.categories.map(x => (
                    <tr key={x.id} className="border-t border-line">
                      <td className="py-1.5">
                        <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                        {x.label}
                      </td>
                      <td className="py-1.5 text-right font-semibold">{brl(x.value)}</td>
                      <td className="py-1.5 text-right text-muted">{brl(x.prev)}</td>
                      <td className={`py-1.5 text-right ${tone(x.delta, false)}`}>{signed(x.delta)}</td>
                      <td className={`py-1.5 text-right ${x.level === 'over' ? 'text-bad' : x.level === 'warn' ? 'text-warn' : 'text-muted'}`}>
                        {x.limit > 0 ? `${Math.round(x.ratio * 100)}% de ${brl(x.limit)}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {c.withdrawals.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-bold">Saques e gastos tirados dos investimentos</h2>
              {c.withdrawals.length > 10 && <div className="mb-3">{wList.controls}</div>}
              <ul className="space-y-1 text-sm">
                {wList.info.items.map(w => (
                  <li key={w.id} className="flex justify-between gap-2">
                    <span className="text-muted">
                      {dateLabel(w.date)} · {w.bucket_name}
                      {w.note ? ` · ${w.note}` : ''}
                    </span>
                    <strong>{brl(withdrawalBrl(w))}</strong>
                  </li>
                ))}
              </ul>
              {wList.pager}
            </section>
          )}
        </>
      )}
    </div>
  );
}

const FStat = ({ label, value, cls = '' }) => (
  <section className="card rise flex flex-col gap-0.5 px-[18px] py-4">
    <span className="text-[13px] text-muted">{label}</span>
    <span className={`num text-[22px] font-bold ${cls}`}>{value}</span>
  </section>
);
