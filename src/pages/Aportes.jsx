// Aba Aportes: tudo sobre aportar num lugar só.
//  1. "Quanto dá para aportar este mês?" (recolhível), com a conta passo a passo e um simulador;
//  2. "Aportes do mês" (o quadro que antes ficava em Gastos mensais);
//  3. histórico dos últimos meses, plano x feito.
import { useState } from 'react';
import { ChevronDown, ChevronUp, PiggyBank, Settings2 } from 'lucide-react';
import MonthAportes from '@/components/gastos/MonthAportes';
import { Notice, PageHeader, Stat } from '@/components/ui/Bits';
import useAccount from '@/hooks/useAccount';
import useAssistant from '@/hooks/useAssistant';
import useSetting from '@/hooks/useSetting';
import { investmentsOf } from '@/hooks/useInvestments';
import { aporteCapacity, simulateAporte, streak } from '@/lib/aporte';
import { addMonths, monthKey } from '@/lib/dates';
import { brl, monthLabel, round } from '@/lib/finance';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';

const OPEN_KEY = 'aportes-quadro-aberto';
const readOpen = () => {
  try {
    return localStorage.getItem(OPEN_KEY) !== 'nao';
  } catch {
    return true;
  }
};

export default function Aportes({ data, goTo }) {
  const acc = useAccount(data);
  const assistant = useAssistant();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const [override, setOverride] = useState(null);
  if (!plan || acc.loading || assistant.loading) return null;
  const month = monthKey();
  const monthly = Number(plan.monthly) || 0;
  const { buckets, records, extras, stocks } = data;
  const st = contributionPlan(buckets, { records, extras, stocks }, month, monthly);
  const history = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map(m => {
    const rec = records.find(r => r.month === m);
    const goal = Number(rec?.planned_total) || monthly;
    const p = contributionPlan(buckets, { records, extras, stocks }, m, goal);
    return { month: m, planned: p.planned, actual: p.actual };
  });
  const byMonth = Object.fromEntries(
    Array.from({ length: 36 }, (_, i) => addMonths(month, -i)).map(m => [m, contributionPlan(buckets, { records, extras, stocks }, m, 0).actual])
  );
  const months = streak(byMonth, month);
  const accountPct = Number(acc.account?.percentage) || 0;

  return (
    <div className="space-y-5">
      <PageHeader title="Aportes" subtitle="Quanto dá para aportar, o plano do mês e o histórico, num lugar só." />
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))]">
        <Stat label="Plano do mês" value={brl(monthly)} hint={accountPct ? `${accountPct}% fica na conta corrente` : undefined} />
        <Stat label="Já aportado" value={brl(st.actual)} tone="good" hint={monthLabel(month)} />
        <Stat label="Falta do plano" value={brl(st.missing)} tone={st.missing > 0 ? 'warn' : 'good'} />
        <Stat label="Meses seguidos aportando" value={String(months)} />
      </div>
      {acc.account ? (
        <Capacity
          acc={acc}
          assistant={assistant}
          data={data}
          accountPct={accountPct}
          done={st.actual}
          monthly={monthly}
          onUse={v => setOverride(round(st.actual / (1 - Math.min(0.99, accountPct / 100)) + v))}
        />
      ) : (
        <Notice>
          Ative a conta corrente para o app calcular quanto dá para aportar com o que sobra no mês.{' '}
          <button className="font-semibold underline" onClick={() => goTo('conta')}>
            Abrir Conta corrente
          </button>
        </Notice>
      )}
      <MonthAportes data={data} hasAccount={!!acc.account} goTo={goTo} override={override} onClearOverride={() => setOverride(null)} />
      <section className="card rise flex flex-col gap-3 rounded-[20px] px-[22px] py-5">
        <span className="text-[15px] font-bold">Histórico · plano x feito</span>
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr))]">
          {history.map(h => {
            const ok = h.planned > 0 && h.actual >= h.planned - 0.004;
            return (
              <div key={h.month} className="tile flex flex-col gap-0.5 text-[13px]">
                <span className="text-muted">{monthLabel(h.month)}</span>
                <strong className={`num ${ok ? 'text-accent' : ''}`}>
                  {brl(h.actual)}
                  {ok ? ' ✓' : ''}
                </strong>
                <span className="text-xs text-faint">de {brl(h.planned)}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Capacity({ acc, assistant, data, accountPct, done, monthly, onUse }) {
  const [open, setOpenState] = useState(readOpen);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const setOpen = v => {
    setOpenState(v);
    try {
      localStorage.setItem(OPEN_KEY, v ? 'sim' : 'nao');
    } catch {
      /* sem localStorage */
    }
  };
  const { keepPct, keepMin } = assistant.settings;
  const cap = aporteCapacity({ projected: acc.projected, keepPct, keepMin, accountPct });
  const toCome = round(acc.incomes.filter(i => i.date > acc.today).reduce((s, i) => s + i.amount, 0));
  const toPay = round(acc.bills.reduce((s, b) => s + Math.max(0, b.left), 0));
  const typed = Number(String(value).replace(/\./g, '').replace(',', '.'));
  const v = value === '' ? 0 : Number.isFinite(typed) ? typed : 0;
  const invested = investmentsOf(data).total;
  const sim = simulateAporte({
    value: v,
    projected: cap.projected,
    cushion: cap.cushion,
    accountPct,
    buckets: data.buckets.filter(b => Number(b.percentage) > 0),
    invested,
    done,
    plan: monthly
  });
  const left = Math.max(0, round(monthly * (1 - accountPct / 100) - done));
  const quick = [
    ...(left > 0 && left < cap.max ? [[Math.ceil(left / (1 - Math.min(0.99, accountPct / 100))), 'completa o plano']] : []),
    ...(cap.max >= 500 ? [[500, '']] : []),
    ...(cap.max > 0 ? [[cap.max, 'máximo seguro']] : [])
  ];
  const tone = { good: 'bg-accent/10 text-accent', warn: 'bg-warn/10 text-warn', bad: 'bg-bad/10 text-bad', neutral: 'bg-muted/10 text-muted' }[sim.tone];
  const line = (label, amount, cls = '') => (
    <div className="flex justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className={`num ${cls}`}>{amount}</span>
    </div>
  );
  return (
    <section className="card rise flex flex-col gap-4 rounded-[20px] border-accent/30 px-[22px] py-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
            <PiggyBank size={20} />
          </span>
          <div>
            <h2 className="text-[15px] font-bold">Quanto dá para aportar este mês?</h2>
            <p className="text-[13px] text-muted">
              {cap.max > 0 ? (
                <>
                  Até <strong className="text-accent">{brl(cap.max)}</strong> a mais, sem mexer no colchão da conta.
                </>
              ) : (
                'Este mês o previsto da conta não deixa sobra além do colchão. Melhor não aportar mais.'
              )}
            </p>
          </div>
        </div>
        <span className="flex gap-1">
          {open && (
            <button onClick={() => setEditing(e => !e)} className="btn-ghost" aria-label="Ajustar o colchão" aria-expanded={editing}>
              <Settings2 size={16} />
            </button>
          )}
          <button onClick={() => setOpen(!open)} className="btn-secondary min-h-[40px]" aria-expanded={open}>
            {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />} {open ? 'Recolher' : 'Ver a conta e simular'}
          </button>
        </span>
      </div>
      {open && editing && (
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface2 p-3">
          <label className="label">
            Colchão na conta (% do previsto)
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              defaultValue={keepPct}
              onBlur={e => assistant.saveSettings({ keepPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
              className="field"
            />
          </label>
          <label className="label">
            Mínimo na conta (R$)
            <input
              type="number"
              min="0"
              step="10"
              defaultValue={keepMin}
              onBlur={e => assistant.saveSettings({ keepMin: Math.max(0, Number(e.target.value) || 0) })}
              className="field"
            />
          </label>
          <p className="col-span-2 text-xs text-faint">Fica na conta o maior dos dois.</p>
        </div>
      )}
      {open && (
        <div className="flex flex-wrap gap-4">
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1.5 text-[13px]">
            {line('Saldo hoje na conta', brl(acc.balance))}
            {line('+ Entradas que ainda caem este mês', `+ ${brl(toCome)}`, 'text-accent')}
            {line('− Contas que faltam pagar', `− ${brl(toPay)}`, 'text-bad')}
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <span>= Previsto no fim do mês</span>
              <strong className="num">{brl(cap.projected)}</strong>
            </div>
            {line(`− Colchão (${keepPct}%, mínimo ${brl(keepMin)})`, `− ${brl(cap.cushion)}`)}
            {line('= Pode sair da conta', brl(cap.canLeave))}
            {accountPct > 0 && line(`÷ ${(1 - cap.share).toFixed(2).replace('.', ',')} (os ${accountPct}% da conta corrente não saem)`, brl(cap.gross))}
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <strong>= Dá para aportar (de 10 em 10)</strong>
              <strong className="num text-base text-accent">{brl(cap.max)}</strong>
            </div>
          </div>
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2 rounded-xl bg-surface2 p-3.5 text-[13px]">
            <strong className="text-sm">Simular: e se eu aportar…</strong>
            <label className="label">
              Quanto você quer usar (R$)
              <input inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="0,00" className="field" />
            </label>
            <input
              type="range"
              min="0"
              max={Math.max(100, Math.ceil((cap.max * 1.3) / 10) * 10)}
              step="10"
              value={Math.min(v, Math.max(100, Math.ceil((cap.max * 1.3) / 10) * 10))}
              onChange={e => setValue(e.target.value)}
              aria-label="Valor do aporte simulado"
              className="w-full accent-emerald-500"
            />
            {quick.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {quick.map(([q, label]) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setValue(String(q))}
                    className="min-h-[34px] rounded-full border border-line px-3 text-xs font-semibold text-muted hover:text-ink"
                  >
                    {brl(q)}
                    {label ? ` · ${label}` : ''}
                  </button>
                ))}
              </div>
            )}
            {sim.split.map(b => (
              <div key={b.id} className="flex justify-between gap-3">
                <span className={b.stays ? 'text-muted' : ''}>
                  {b.icon} {b.name} ({b.percentage}%){b.stays ? ', fica na conta' : ''}
                </span>
                <strong className="num">{brl(b.amount)}</strong>
              </div>
            ))}
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <span>Saldo da conta no fim do mês</span>
              <strong className={`num ${sim.end < 0 ? 'text-bad' : sim.end < cap.cushion ? 'text-warn' : 'text-accent'}`}>
                {sim.end < 0 ? '−' : ''}
                {brl(Math.abs(sim.end))}
              </strong>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Investido passa de {brl(invested)} para</span>
              <strong className="num">{brl(sim.invested)}</strong>
            </div>
            <p className={`rounded-lg px-2.5 py-2 ${tone}`}>{sim.message}</p>
            <button disabled={!(sim.value > 0)} onClick={() => onUse(sim.value)} className="btn-primary disabled:opacity-50">
              Usar {brl(sim.value)} na divisão do mês
            </button>
            <span className="text-xs text-faint">Preenche os valores no quadro abaixo. Nada é lançado até você clicar em "Aportei" em cada um.</span>
          </div>
        </div>
      )}
    </section>
  );
}
