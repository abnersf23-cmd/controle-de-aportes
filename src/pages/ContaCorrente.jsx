import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Landmark, Receipt, Sprout, Trash2 } from 'lucide-react';
import AccountActivation from '@/components/conta/AccountActivation';
import IncomeForm from '@/components/conta/IncomeForm';
import { DueList } from '@/components/conta/MonthCalendar';
import { Notice, PageHeader, Segmented } from '@/components/ui/Bits';
import { useConfirm } from '@/components/ui/Confirm';
import { useAction } from '@/components/ui/Toast';
import useAccount from '@/hooks/useAccount';
import useSubTab from '@/hooks/useSubTab';
import { db, newId, stamp } from '@/db/database';
import { markReviewed, saveIncomePlan, syncCredits } from '@/db/account';
import { brl, dateLabel, DAY_COUNTS, dayCount, effectiveRate, monthLabel, pct } from '@/lib/finance';
import { dailyBalance, idleLots } from '@/lib/account';
import Saques from '@/pages/Saques';

const TABS = [
  { value: 'extrato', label: 'Extrato' },
  { value: 'salario', label: 'Salário' },
  { value: 'rendimento', label: 'Rendimento' },
  { value: 'revisar', label: 'Revisar' },
  { value: 'investimentos', label: 'Saques de investimentos' }
];
const KIND = {
  salario: 'salário',
  vale: 'vale',
  conta: 'conta paga',
  aporte: 'aporte',
  compra: 'compra de ativo',
  venda: 'venda de ativo',
  resgate: 'resgate',
  gasto: 'gasto',
  saque: 'saque',
  entrada: 'entrada'
};

export default function ContaCorrente({ data, goTo }) {
  const acc = useAccount(data);
  const [tab, setTab] = useSubTab(
    'conta',
    TABS.map(t => t.value),
    'extrato'
  );
  const subtitle = 'Seu saldo geral. Salário entra sozinho; contas pagas, aportes e gastos saem sozinhos.';
  if (acc.loading) return null;
  if (!acc.account)
    return (
      <div className="space-y-5">
        <PageHeader title="Conta corrente" subtitle={subtitle} />
        <AccountActivation data={data} />
      </div>
    );
  const tabs = TABS.map(t => (t.value === 'revisar' && acc.toReview.length ? { ...t, label: `Revisar (${acc.toReview.length})` } : t)).filter(
    t => t.value !== 'revisar' || acc.toReview.length || tab === 'revisar'
  );
  const mName = monthLabel(acc.month).split(' ')[0].toLowerCase();
  const lastDayLabel = `${new Date(Number(acc.month.slice(0, 4)), Number(acc.month.slice(5, 7)), 0).getDate()}/${acc.month.slice(5)}`;
  return (
    <div className="space-y-5">
      <PageHeader title="Conta corrente" subtitle={subtitle}>
        <div className="max-w-full overflow-x-auto">
          <Segmented value={tab} onChange={setTab} options={tabs} />
        </div>
      </PageHeader>
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))]">
        <StatCard label="Saldo hoje" value={brl(acc.balance)} sub="atualizado ao abrir o app" cls={acc.balance < 0 ? 'text-bad' : ''} />
        <StatCard label={`Entrou em ${mName}`} value={brl(acc.flow.in)} sub="salário, vale e outras entradas" cls="text-accent" />
        <StatCard label={`Saiu em ${mName}`} value={brl(acc.flow.out)} sub="contas, aportes e gastos" cls="text-bad" />
        <StatCard label={`Previsto em ${lastDayLabel}`} value={brl(acc.projected)} sub="depois das contas a vencer" cls="text-info" />
      </div>
      {tab === 'extrato' && (
        <>
          <DailyChart acc={acc} />
          <Statement acc={acc} data={data} />
        </>
      )}
      {tab === 'salario' && <Salary acc={acc} />}
      {tab === 'rendimento' && <Yield acc={acc} goTo={goTo} />}
      {tab === 'revisar' && <Review acc={acc} data={data} />}
      {tab === 'investimentos' && <Saques data={data} goTo={goTo} />}
    </div>
  );
}

const StatCard = ({ label, value, sub, cls = '' }) => (
  <section className="card rise flex flex-col gap-0.5 px-[18px] py-4">
    <span className="text-[13px] text-muted">{label}</span>
    <span className={`num text-[22px] font-bold ${cls}`}>{value}</span>
    <span className="text-xs text-faint">{sub}</span>
  </section>
);

// Saldo dia a dia do mês: linha cheia = real, tracejada = previsto com as contas a vencer.
function DailyChart({ acc }) {
  const { days, real, planned } = dailyBalance({
    statement: acc.statement,
    month: acc.month,
    today: acc.today,
    balance: acc.balance,
    incomes: acc.incomes,
    bills: acc.bills
  });
  const all = [...real, ...planned].map(p => p.balance);
  if (!all.length) return null;
  const max = Math.max(...all, 0),
    min = Math.min(...all, 0);
  const n = days.length;
  const x = d => ((days.indexOf(d) / (n - 1)) * 620).toFixed(1);
  const y = v => (190 - ((v - min) / (max - min || 1)) * 175).toFixed(1);
  const path = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.balance)}`).join(' ');
  const realD = path(real);
  const todayX = x(acc.today);
  const ticks = [1, 8, 15, 22, n].map(d => `${String(d).padStart(2, '0')}/${acc.month.slice(5)}`);
  return (
    <section className="card rise flex flex-col gap-3 rounded-[20px] p-[22px]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[15px] font-bold">Saldo dia a dia · {monthLabel(acc.month).split(' ')[0].toLowerCase()}</span>
        <span className="flex gap-3.5 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-[3px] w-3.5 rounded bg-emerald-500" />
            Real
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3.5 border-t-2 border-dashed border-blue-400" />
            Previsto (contas a vencer)
          </span>
        </span>
      </div>
      <div className="relative h-[200px]">
        <svg
          viewBox="0 0 620 200"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label="Saldo da conta corrente no mês, real e previsto"
        >
          <defs>
            <linearGradient id="conta-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#10B981" stopOpacity=".3" />
              <stop offset="1" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 50H620M0 100H620M0 150H620" stroke="rgb(var(--line))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {min < 0 && <path d={`M0 ${y(0)}H620`} stroke="rgb(var(--bad) / .5)" strokeWidth="1" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
          {real.length > 1 && <path d={`${realD} L${x(real.at(-1).date)} 200 L0 200 Z`} fill="url(#conta-area)" />}
          {real.length > 0 && <path d={realD} fill="none" stroke="#10B981" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />}
          {planned.length > 1 && (
            <path d={path(planned)} fill="none" stroke="#60A5FA" strokeWidth="2" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
          )}
          {planned.length > 0 && <path d={`M${todayX} 0V200`} stroke="rgb(var(--faint) / .6)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        </svg>
        {planned.length > 0 && (
          <span className="absolute top-1 rounded-md bg-surface px-1.5 text-[11px] text-muted" style={{ left: `calc(${(todayX / 620) * 100}% + 4px)` }}>
            hoje
          </span>
        )}
      </div>
      <div className="flex justify-between text-[11px] text-faint">
        {ticks.map(t => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </section>
  );
}

export function AccountSummary({ acc, compact = false, onOpen }) {
  return (
    <section className="card relative overflow-hidden p-5">
      <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-accent/10 blur-2xl" aria-hidden="true" />
      <p className="flex items-center gap-2 text-sm font-semibold text-muted">
        <Landmark size={16} className="text-accent" /> Conta corrente · saldo hoje
      </p>
      <p className={`num mt-1 text-4xl font-bold ${acc.balance < 0 ? 'text-bad' : ''}`}>{brl(acc.balance)}</p>
      {acc.pending > 0 && <p className="mt-1 text-xs text-good">+ {brl(acc.pending)} de rendimento a creditar no próximo dia útil</p>}
      <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-xs text-muted">Entrou no mês</p>
          <p className="num font-semibold text-good">{brl(acc.flow.in)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">Saiu no mês</p>
          <p className="num font-semibold text-bad">{brl(acc.flow.out)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">Previsto no fim do mês</p>
          <p className="num font-semibold">{brl(acc.projected)}</p>
        </div>
      </div>
      {compact && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-xs font-semibold text-muted">Vencimentos</p>
          <DueList bills={acc.bills} today={acc.today} limit={4} onOpen={onOpen} />
        </div>
      )}
    </section>
  );
}

const FILTERS = [
  { value: 'tudo', label: 'Tudo', test: () => true },
  { value: 'entradas', label: 'Entradas', test: r => r.amount > 0 },
  { value: 'contas', label: 'Contas', test: r => r.kind === 'conta' },
  { value: 'aportes', label: 'Aportes', test: r => r.amount < 0 && (r.kind === 'aporte' || r.kind === 'compra' || !!r.transferTo) },
  { value: 'gastos', label: 'Gastos', test: r => r.amount < 0 && !['conta', 'aporte', 'compra'].includes(r.kind) && !r.transferTo }
];
const BADGE = r =>
  r.amount > 0
    ? ['bg-accent/10 text-accent', ArrowDownLeft]
    : r.kind === 'conta'
      ? ['bg-warn/10 text-warn', Receipt]
      : r.kind === 'aporte' || r.kind === 'compra' || r.transferTo
        ? ['bg-info/10 text-info', Sprout]
        : ['bg-bad/10 text-bad', ArrowUpRight];
const kindText = r =>
  r.kind === 'conta'
    ? 'Conta paga em Gastos mensais'
    : r.transferTo
      ? 'Aporte'
      : `${(KIND[r.kind] || r.kind)[0].toUpperCase()}${(KIND[r.kind] || r.kind).slice(1)}${r.category && r.kind === 'gasto' ? ` · ${r.category}` : ''}`;

function Statement({ acc, data }) {
  const run = useAction();
  const confirm = useConfirm();
  const months = useMemo(() => [...new Set([acc.month, ...acc.statement.map(r => String(r.date).slice(0, 7))])].sort().reverse(), [acc.statement, acc.month]);
  const [month, setMonth] = useState(acc.month);
  const [filter, setFilter] = useState('tudo');
  const test = FILTERS.find(f => f.value === filter).test;
  const rows = acc.statement.filter(r => String(r.date).slice(0, 7) === month && test(r));
  const groups = rows.reduce((list, r) => {
    const g = list.find(x => x.date === r.date);
    if (g) g.items.push(r);
    else list.push({ date: r.date, items: [r] });
    return list;
  }, []);
  const dayTitle = d => {
    const t = new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    return String(d).slice(0, 10) === acc.today ? `Hoje, ${t}` : t[0].toUpperCase() + t.slice(1);
  };
  const remove = async r => {
    const auto = r.row?.origin?.kind === 'salario' || r.row?.origin?.kind === 'vale';
    if (auto && !(await confirm(`Apagar "${r.label}"?`, { message: 'Ele não volta a ser lançado sozinho neste mês.', confirmLabel: 'Apagar' }))) return;
    const table = r.source === 'extra' ? 'extras' : 'withdrawals';
    const fn = table === 'extras' ? data.deleteExtraContribution : data.deleteWithdrawal;
    run(() => fn(r.id), 'Movimento apagado.', auto ? undefined : { action: { label: 'Desfazer', onClick: () => data.restore(table, r.row) } });
  };
  return (
    <section className="card rise flex flex-col gap-3 rounded-[20px] px-[22px] py-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="flex items-center gap-2">
          <h2 className="text-[15px] font-bold">Extrato</h2>
          <select value={month} onChange={e => setMonth(e.target.value)} className="field mt-0 w-auto py-1 text-[13px]" aria-label="Mês do extrato">
            {months.map(m => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar extrato">
          {FILTERS.map(f => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={filter === f.value}
              className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition ${filter === f.value ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {!groups.length && <p className="px-2 py-4 text-sm text-muted">Nenhum movimento {filter === 'tudo' ? 'neste mês' : 'deste tipo neste mês'}.</p>}
      {groups.map(g => (
        <div key={g.date} className="flex flex-col gap-0.5">
          <span className="px-2 pb-1 pt-2 text-xs font-semibold text-faint">{dayTitle(g.date)}</span>
          {g.items.map(r => {
            const [cls, Icon] = BADGE(r);
            return (
              <div key={r.id} className="group flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-muted/10">
                <span className={`grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] ${cls}`} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{r.label}</span>
                  <span className="text-xs text-faint">
                    {kindText(r)}
                    {r.review && <span className="ml-1 font-semibold text-warn">· revisar</span>}
                  </span>
                </span>
                <span className={`num whitespace-nowrap font-semibold ${r.amount > 0 ? 'text-accent' : ''}`}>
                  {r.amount > 0 ? '+' : '−'}
                  {brl(Math.abs(r.amount))}
                </span>
                {r.source !== 'record' && (
                  <button
                    onClick={() => remove(r)}
                    className="btn-ghost p-2 opacity-60 hover:text-bad group-hover:opacity-100"
                    aria-label={`Apagar ${r.label}`}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
      <span className="text-xs text-faint">A antiga aba "Saques e gastos" virou este extrato: tudo que entra e sai da conta, num lugar só.</span>
    </section>
  );
}

function Salary({ acc }) {
  const run = useAction();
  const rec = acc.record;
  const [v15, setV15] = useState(rec?.income_15 || '');
  const [v30, setV30] = useState(rec?.income_30 || '');
  const received = new Set(acc.statement.filter(r => r.row?.origin?.key).map(r => r.row.origin.key));
  const atypical = i => (i.kind === 'vale' ? Number(rec?.income_15) > 0 : Number(rec?.income_30) > 0);
  const saveMonth = () =>
    run(
      async () => {
        const patch = { income_15: Number(v15) || 0, income_30: Number(v30) || 0 };
        const cur = await db.expenses.where('month').equals(acc.month).first();
        if (cur) await db.expenses.update(cur.id, patch);
        else await db.expenses.add({ id: newId(), created_date: stamp(), month: acc.month, items: [], fixed_applied: [], ...patch });
        await syncCredits();
      },
      `${monthLabel(acc.month)} salvo. Os outros meses continuam no padrão.`
    );
  const pill = c => `rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`;
  return (
    <section className="card rise flex max-w-[820px] flex-col gap-[18px] rounded-[20px] p-6">
      <div className="flex flex-col gap-1">
        <span className="text-[17px] font-bold">Meu salário</span>
        <span className="text-[13px] text-muted">
          Você digita uma vez. O app lança sozinho todo mês, na data certa (se o app estiver fechado, lança ao abrir).
        </span>
      </div>
      <IncomeForm key={JSON.stringify(acc.plan)} plan={acc.plan} onSave={f => run(() => saveIncomePlan(f), 'Salário salvo.')} />
      <div className="flex flex-col gap-2">
        <span className="text-[13px] text-muted">Entradas programadas · {monthLabel(acc.month)}</span>
        {!acc.incomes.length && <p className="text-sm text-faint">Nenhuma ainda. Preencha o salário acima.</p>}
        {acc.incomes.map(i => (
          <div key={i.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3 hover:bg-muted/10">
            <span className="font-medium">
              {i.label} · {dateLabel(i.date).slice(0, 5)}
            </span>
            {received.has(i.key) ? (
              <span className={pill('bg-accent/10 text-accent')}>Lançado</span>
            ) : atypical(i) ? (
              <span className={pill('bg-warn/10 text-warn')}>Mês atípico</span>
            ) : (
              <span className={pill('bg-info/10 text-info')}>Programado</span>
            )}
            <span className="num font-bold text-accent">+{brl(i.amount)}</span>
          </div>
        ))}
      </div>
      <div className="tile flex flex-col gap-3 text-[13px] text-muted">
        <span>Mês diferente (13º, hora extra, desconto)? Edite só aquele mês. O mês seguinte volta ao padrão sozinho. Vazio = usa o padrão.</span>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="label">
            Vale de {monthLabel(acc.month).split(' ')[0].toLowerCase()}
            <input
              type="number"
              min="0"
              step="0.01"
              value={v15}
              onChange={e => setV15(e.target.value)}
              className="field"
              placeholder={String(acc.plan.vale || '0,00')}
            />
          </label>
          <label className="label">
            Pagamento de {monthLabel(acc.month).split(' ')[0].toLowerCase()}
            <input
              type="number"
              min="0"
              step="0.01"
              value={v30}
              onChange={e => setV30(e.target.value)}
              className="field"
              placeholder={String(acc.plan.net || '0,00')}
            />
          </label>
          <button onClick={saveMonth} className="btn-secondary min-h-[44px]">
            Salvar só este mês
          </button>
        </div>
      </div>
    </section>
  );
}

function Yield({ acc, goTo }) {
  const a = acc.account;
  const mode = dayCount(a);
  const lots = idleLots(acc.statement, acc.today);
  const next = lots.filter(l => l.idle < 30).sort((x, y) => x.credit.localeCompare(y.credit))[0];
  const ready = lots.filter(l => l.idle >= 30).reduce((s, l) => s + l.value, 0);
  return (
    <div className="flex flex-wrap gap-4">
      <section className="card rise flex min-w-0 flex-[2_1_460px] flex-col gap-4 rounded-[20px] p-6">
        <div className="flex flex-col gap-1">
          <span className="text-[17px] font-bold">Como sua conta rende</span>
          <span className="text-[13px] text-muted">
            {mode === 'cycle30'
              ? `${pct(effectiveRate(a))} ao ano, só sobre o dinheiro que ficou parado 30 dias corridos. O crédito cai no dia útil seguinte.`
              : `Hoje ela usa "${DAY_COUNTS[mode]}" (${pct(effectiveRate(a))} ao ano).`}
          </span>
        </div>
        {mode !== 'cycle30' && (
          <Notice>
            Para a regra da conta PicPay (102% do CDI, só após 30 dias parado), abra a{' '}
            <button className="font-semibold underline" onClick={() => goTo(`bucket/${a.id}`)}>
              página da conta
            </button>
            , clique no lápis e escolha "Só após 30 dias parado".
          </Notice>
        )}
        <span className="text-[13px] font-semibold text-muted">Dinheiro na conta, por quanto tempo está parado</span>
        {!lots.length && <p className="text-sm text-faint">Nenhum dinheiro parado agora.</p>}
        {lots.slice(0, 8).map(l => (
          <div key={l.date} className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span>Entrou em {dateLabel(l.date)}</span>
              <span className="num text-muted">
                {l.days} de 30 dias · {brl(l.value)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted/10">
              <div
                className={`h-full rounded-full ${l.idle >= 30 ? 'bg-emerald-500' : 'bg-gradient-to-r from-emerald-700 to-emerald-400'}`}
                style={{ width: `${(l.days / 30) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </section>
      <section className="card rise flex min-w-0 flex-[1_1_260px] flex-col gap-2.5 rounded-[20px] p-6">
        <span className="text-[13px] text-muted">Rendimento acumulado</span>
        <span className="num text-[28px] font-extrabold text-accent">{brl(acc.yield)}</span>
        {acc.pending > 0 && <span className="text-[13px] text-muted">+ {brl(acc.pending)} a creditar no próximo dia útil</span>}
        <span className="mt-2 text-[13px] text-muted">Próximo crédito possível</span>
        <span className="text-[28px] font-extrabold">{next ? dateLabel(next.credit) : ready > 0 ? 'já rendendo' : '—'}</span>
        <span className="text-[13px] text-muted">
          {next
            ? `Se os ${brl(next.value)} que entraram em ${dateLabel(next.date).slice(0, 5)} continuarem parados até lá.`
            : 'Quando entrar dinheiro, ele começa a contar os 30 dias.'}
        </span>
        <span className="tile mt-2 text-xs text-muted">A taxa do CDI vem do Banco Central automaticamente.</span>
      </section>
    </div>
  );
}

function Review({ acc, data }) {
  const run = useAction();
  const confirm = useConfirm();
  const transfers = acc.statement.filter(r => r.transferTo).length;
  if (!acc.toReview.length)
    return (
      <Notice tone="good">
        Nada para revisar.{' '}
        {transfers > 0 &&
          `${transfers} saque${transfers > 1 ? 's' : ''} antigo${transfers > 1 ? 's' : ''} do Caixa bate${transfers > 1 ? 'm' : ''} com aportes e aparece${transfers > 1 ? 'm' : ''} como "Aporte em ...".`}
      </Notice>
    );
  const undo = async r => {
    if (
      !(await confirm(`Desfazer "${r.label}"?`, {
        message: `O lançamento é apagado e ${brl(-r.amount)} volta para o saldo da conta.`,
        confirmLabel: 'Desfazer'
      }))
    )
      return;
    run(() => data.deleteWithdrawal(r.id), 'Lançamento desfeito.', { action: { label: 'Voltar', onClick: () => data.restore('withdrawals', r.row) } });
  };
  return (
    <section className="card no-lift space-y-3 p-4">
      <Notice icon={AlertTriangle}>
        Saques antigos do Caixa que merecem um olhar: "correção de rendimento" (o app estimava rendimento a mais) e saques para investir que não batem com
        nenhum aporte do mesmo dia e valor. Confira com o extrato do banco.
      </Notice>
      <ul className="divide-y divide-line">
        {acc.toReview.map(r => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.label}</p>
              <p className="text-xs text-muted">
                {dateLabel(r.date)} · {r.review === 'rendimento' ? 'correção de rendimento' : 'saque sem aporte correspondente'}
              </p>
            </div>
            <strong className="num">−{brl(-r.amount)}</strong>
            <button onClick={() => run(() => markReviewed(r.id), 'Mantido.')} className="btn-secondary py-1.5">
              Manter
            </button>
            <button onClick={() => undo(r)} className="btn-ghost py-1.5 hover:text-bad">
              Desfazer
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
