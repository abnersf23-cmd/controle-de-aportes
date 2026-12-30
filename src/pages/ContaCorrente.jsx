import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, FileUp, HandCoins, Landmark, Receipt, Scale, Sprout, Trash2 } from 'lucide-react';
import AccountActivation from '@/components/conta/AccountActivation';
import IncomeForm from '@/components/conta/IncomeForm';
import WorkForm from '@/components/conta/WorkForm';
import MonthCalendar, { DueList } from '@/components/conta/MonthCalendar';
import BankCheckAll, { saveBankChecks } from '@/components/rendimento/BankCheckAll';
import { Notice, PageHeader, Segmented } from '@/components/ui/Bits';
import Modal from '@/components/ui/Modal';
import Pager from '@/components/ui/Pager';
import { AdjustForm, DepositForm } from '@/components/conta/BalanceForms';
import ImportStatement from '@/components/conta/ImportStatement';
import { useConfirm } from '@/components/ui/Confirm';
import { useAction, useToast } from '@/components/ui/Toast';
import useAccount from '@/hooks/useAccount';
import useSubTab from '@/hooks/useSubTab';
import { db, newId, stamp } from '@/db/database';
import {
  adjustBalance,
  linkResgate,
  manualDeposit,
  markAsTransfer,
  markReviewed,
  saveIncomePlan,
  saveWorkPlan,
  setSalaryDate,
  syncCredits,
  unlinkResgate
} from '@/db/account';
import { brl, bucketBalance, dateLabel, DAY_COUNTS, dayCount, effectiveRate, monthLabel, pct } from '@/lib/finance';
import { dailyBalance, filterStatement, idleLots, paginate } from '@/lib/account';
import { addMonths, today as todayKey } from '@/lib/dates';
import Saques from '@/pages/Saques';

const TABS = [
  { value: 'extrato', label: 'Extrato' },
  { value: 'salario', label: 'Salário' },
  { value: 'rendimento', label: 'Rendimento' },
  { value: 'calendario', label: 'Calendário' },
  { value: 'conferencia', label: 'Conferência com o banco' },
  { value: 'revisar', label: 'Revisar' },
  { value: 'investimentos', label: 'Saques de investimentos' }
];
const KIND = {
  salario: 'salário',
  vale: 'vale',
  ferias: 'férias',
  conta: 'conta paga',
  aporte: 'aporte',
  compra: 'compra de ativo',
  venda: 'venda de ativo',
  resgate: 'resgate',
  gasto: 'gasto',
  saque: 'saque',
  entrada: 'entrada',
  deposito: 'depósito manual',
  ajuste: 'ajuste de saldo',
  extrato: 'do extrato'
};

export default function ContaCorrente({ data, goTo }) {
  const acc = useAccount(data);
  const toast = useToast();
  const run = useAction();
  const [modal, setModal] = useState(null); // 'deposito' | 'ajuste'
  const close = () => setModal(null);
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
  const reviewCount = acc.toReview.length + (acc.loosePairs?.length || 0);
  const tabs = TABS.map(t => (t.value === 'revisar' && reviewCount ? { ...t, label: `Revisar (${reviewCount})` } : t)).filter(
    t => t.value !== 'revisar' || reviewCount || tab === 'revisar'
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
      <div className="flex flex-wrap justify-end gap-2">
        <button onClick={() => setModal('deposito')} className="btn-secondary min-h-[40px]">
          <HandCoins size={16} /> Depósito manual
        </button>
        <button onClick={() => setModal('ajuste')} className="btn-secondary min-h-[40px]">
          <Scale size={16} /> Ajustar saldo
        </button>
        <button onClick={() => setModal('extrato')} className="btn-secondary min-h-[40px]">
          <FileUp size={16} /> Importar extrato
        </button>
      </div>
      <Modal open={modal === 'extrato'} title="Importar extrato do banco" subtitle={acc.account.name} onClose={close} wide>
        <ImportStatement
          statement={acc.statement}
          onCancel={close}
          onDone={res => {
            close();
            toast(
              `${res.added} ${res.added === 1 ? 'lançamento importado' : 'lançamentos importados'}${res.skipped ? ` (${res.skipped} já estavam no app)` : ''}.`,
              {
                action: { label: 'Desfazer', onClick: () => res.undo() }
              }
            );
          }}
        />
      </Modal>
      <Modal open={modal === 'deposito'} title="Depósito manual" subtitle={acc.account.name} onClose={close}>
        <DepositForm
          onCancel={close}
          onSave={async f => {
            let row = null;
            const ok = await run(
              async () => {
                row = await manualDeposit(f);
              },
              `Depósito de ${brl(f.amount)} lançado na conta.`,
              { action: { label: 'Desfazer', onClick: () => row && data.deleteExtraContribution(row.id) } }
            );
            if (ok) close();
          }}
        />
      </Modal>
      <Modal open={modal === 'ajuste'} title="Ajustar saldo" subtitle={acc.account.name} onClose={close}>
        <AdjustForm
          current={acc.balance}
          onCancel={close}
          onSave={async f => {
            let res = null;
            const ok = await run(
              async () => {
                res = await adjustBalance({ ...f, current: acc.balance });
              },
              'Saldo ajustado. O ajuste aparece no extrato.',
              {
                action: {
                  label: 'Desfazer',
                  onClick: () => res && (res.diff > 0 ? data.deleteExtraContribution(res.row.id) : data.deleteWithdrawal(res.row.id))
                }
              }
            );
            if (ok) close();
          }}
        />
      </Modal>
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))]">
        <StatCard
          label="Saldo hoje"
          value={brl(acc.balance)}
          sub={acc.flow.adjust ? `inclui ajustes de ${acc.flow.adjust > 0 ? '+' : '−'}${brl(Math.abs(acc.flow.adjust))} no mês` : 'atualizado ao abrir o app'}
          cls={acc.balance < 0 ? 'text-bad' : ''}
        />
        <StatCard label={`Entrou em ${mName}`} value={brl(acc.flow.in)} sub="salário, vale e depósitos" cls="text-accent" />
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
      {tab === 'calendario' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <MonthCalendar month={acc.month} today={acc.today} incomes={acc.incomes} bills={acc.bills} />
          <section className="card rise p-5">
            <h2 className="mb-2 font-bold">Contas do mês</h2>
            <DueList bills={acc.bills} today={acc.today} limit={30} onOpen={() => goTo('gastos')} />
          </section>
        </div>
      )}
      {tab === 'conferencia' && <MonthCheck data={data} run={run} />}
      {tab === 'revisar' && <Review acc={acc} data={data} />}
      {tab === 'investimentos' && <Saques data={data} goTo={goTo} />}
    </div>
  );
}

// Conferência do mês com o banco: todos os saldos numa tela só (a conta corrente e os
// investimentos de renda fixa; dólar e FIIs ficam de fora porque o banco mostra outro valor).
function MonthCheck({ data, run }) {
  const items = data.buckets
    .filter(b => b.kind !== 'stocks' && b.rate_type !== 'fed' && !b.archived)
    .sort((a, b) => (a.kind === 'account' ? -1 : b.kind === 'account' ? 1 : 0))
    .map(b => ({ b, value: bucketBalance(b, data.records, data.extras, data.withdrawals).balance }));
  const last = data.buckets
    .flatMap(b => (b.bank_checks || []).map(c => c.date))
    .sort()
    .slice(-1)[0];
  return (
    <section className="card rise space-y-2 p-5" aria-label="Conferência com o banco">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">Conferência com o banco</h2>
        <span className="text-xs text-faint">{last ? `Última conferência: ${dateLabel(last)}` : 'Nenhuma conferência ainda'}</span>
      </div>
      <BankCheckAll
        page
        items={items}
        onSave={list =>
          run(
            async () => {
              const n = await saveBankChecks(list, data);
              return n;
            },
            list.some(x => x.adjust) ? 'Conferido e ajustado: o app agora bate com o banco.' : 'Conferência registrada.'
          )
        }
      />
    </section>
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
  { value: 'tudo', label: 'Tudo' },
  { value: 'entradas', label: 'Entradas' },
  { value: 'deposito', label: 'Depósitos manuais' },
  { value: 'contas', label: 'Contas' },
  { value: 'aportes', label: 'Aportes' },
  { value: 'gastos', label: 'Gastos' },
  { value: 'ajustes', label: 'Ajustes' }
];
const PAGE_SIZE = 10;
const BADGE = r =>
  r.kind === 'ajuste'
    ? ['bg-violet-500/15 text-violet-400', Scale]
    : r.amount > 0
      ? ['bg-accent/10 text-accent', r.kind === 'deposito' ? HandCoins : ArrowDownLeft]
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
      : r.kind === 'deposito'
        ? `Depósito manual${r.row?.category ? ` · ${r.row.category}` : ''}`
        : r.kind === 'ajuste'
          ? 'Ajuste de saldo · fora dos totais do mês'
          : `${(KIND[r.kind] || r.kind)[0].toUpperCase()}${(KIND[r.kind] || r.kind).slice(1)}${r.category && r.kind === 'gasto' ? ` · ${r.category}` : ''}`;

// Período do extrato: um mês (m:AAAA-MM), últimos 30 dias, 3 meses, tudo ou datas escolhidas.
function periodRange(period, today, custom) {
  if (period.startsWith('m:')) {
    const m = period.slice(2);
    return { from: `${m}-01`, to: `${m}-31` };
  }
  const back = days => {
    const d = new Date(`${today}T12:00:00`);
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  if (period === '30') return { from: back(30), to: '' };
  if (period === '90') return { from: back(90), to: '' };
  if (period === 'custom') return custom;
  return { from: '', to: '' };
}

function Statement({ acc, data }) {
  const run = useAction();
  const confirm = useConfirm();
  const months = useMemo(() => [...new Set([acc.month, ...acc.statement.map(r => String(r.date).slice(0, 7))])].sort().reverse(), [acc.statement, acc.month]);
  const [period, setPeriod] = useState(`m:${acc.month}`);
  const [custom, setCustom] = useState({ from: `${addMonths(acc.month, -1)}-01`, to: todayKey() });
  const [filter, setFilter] = useState('tudo');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const range = periodRange(period, acc.today, custom);
  const filtered = filterStatement(acc.statement, { ...range, type: filter, query });
  const info = paginate(filtered, page, PAGE_SIZE);
  const sumIn = filtered.filter(r => r.amount > 0 && r.kind !== 'ajuste').reduce((s, r) => s + r.amount, 0);
  const sumOut = filtered.filter(r => r.amount < 0 && r.kind !== 'ajuste').reduce((s, r) => s - r.amount, 0);
  const reset = fn => v => {
    fn(v);
    setPage(1);
  };
  const groups = info.items.reduce((list, r) => {
    const g = list.find(x => x.date === r.date);
    if (g) g.items.push(r);
    else list.push({ date: r.date, items: [r] });
    return list;
  }, []);
  const dayTitle = d => {
    const t = new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: period.startsWith('m:') ? undefined : 'numeric'
    });
    return String(d).slice(0, 10) === acc.today ? `Hoje, ${t}` : t[0].toUpperCase() + t.slice(1);
  };
  const remove = async r => {
    const auto = ['salario', 'vale', 'ferias'].includes(r.row?.origin?.kind);
    if (auto && !(await confirm(`Apagar "${r.label}"?`, { message: 'Ele não volta a ser lançado sozinho neste mês.', confirmLabel: 'Apagar' }))) return;
    const table = r.source === 'extra' ? 'extras' : 'withdrawals';
    const fn = table === 'extras' ? data.deleteExtraContribution : data.deleteWithdrawal;
    run(() => fn(r.id), 'Movimento apagado.', auto ? undefined : { action: { label: 'Desfazer', onClick: () => data.restore(table, r.row) } });
  };
  return (
    <section className="card rise flex flex-col gap-3 rounded-[20px] px-[22px] py-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-[15px] font-bold">Extrato</h2>
        <select value={period} onChange={e => reset(setPeriod)(e.target.value)} className="field mt-0 w-auto py-1 text-[13px]" aria-label="Período do extrato">
          <optgroup label="Um mês">
            {months.map(m => (
              <option key={m} value={`m:${m}`}>
                {monthLabel(m)}
              </option>
            ))}
          </optgroup>
          <optgroup label="Período">
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 3 meses</option>
            <option value="tudo">Tudo (desde o início)</option>
            <option value="custom">Escolher datas…</option>
          </optgroup>
        </select>
        {period === 'custom' && (
          <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
            de
            <input
              type="date"
              value={custom.from}
              onChange={e => reset(setCustom)({ ...custom, from: e.target.value })}
              className="field mt-0 w-auto py-1 text-[13px]"
              aria-label="Data inicial"
            />
            até
            <input
              type="date"
              value={custom.to}
              onChange={e => reset(setCustom)({ ...custom, to: e.target.value })}
              className="field mt-0 w-auto py-1 text-[13px]"
              aria-label="Data final"
            />
          </span>
        )}
        <input
          type="search"
          value={query}
          onChange={e => reset(setQuery)(e.target.value)}
          placeholder="Buscar (ex.: mercado, aluguel)"
          aria-label="Buscar no extrato"
          className="field mt-0 min-w-[180px] flex-1 py-1 text-[13px]"
        />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar extrato">
        {FILTERS.map(f => (
          <button
            key={f.value}
            type="button"
            onClick={() => reset(setFilter)(f.value)}
            aria-pressed={filter === f.value}
            className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition ${filter === f.value ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {filtered.length > 0 && (
        <span className="text-xs text-faint">
          {filtered.length} movimento{filtered.length > 1 ? 's' : ''} · entrou {brl(sumIn)} · saiu {brl(sumOut)}
          {filtered.some(r => r.kind === 'ajuste') ? ' (ajustes fora dos totais)' : ''}
        </span>
      )}
      {!groups.length && <p className="px-2 py-4 text-sm text-muted">Nenhum movimento com esses filtros.</p>}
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
                <span className={`num whitespace-nowrap font-semibold ${r.kind === 'ajuste' ? 'text-violet-400' : r.amount > 0 ? 'text-accent' : ''}`}>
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
      <Pager info={info} onPage={setPage} label="Páginas do extrato" />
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
      <IncomeForm
        key={JSON.stringify(acc.plan)}
        plan={acc.plan}
        onSave={f => run(() => saveIncomePlan(f), 'Salário salvo.')}
        onSaveDate={(m, d) => run(() => setSalaryDate(m, d), d ? 'Data do salário trocada só neste mês.' : 'Salário voltou para a regra.')}
      />
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="flex flex-col gap-1">
          <span className="text-[15px] font-bold">Seu trabalho</span>
          <span className="text-[13px] text-muted">Para o Mês de férias (em Gastos mensais): o app estima quanto vem nas férias e quanto separar.</span>
        </div>
        <WorkForm key={JSON.stringify(acc.plan.trabalho || {})} plan={acc.plan} onSave={w => run(() => saveWorkPlan(w), 'Trabalho salvo.')} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[13px] text-muted">Entradas programadas · {monthLabel(acc.month)}</span>
        {!acc.incomes.length && <p className="text-sm text-faint">Nenhuma ainda. Preencha o salário acima.</p>}
        {acc.incomes.map(i => (
          <div key={i.key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3 hover:bg-muted/10">
            <span className="font-medium">
              {i.label} · {dateLabel(i.date).slice(0, 5)}
              {i.fixed && <span className="text-xs font-normal text-warn"> · data só deste mês</span>}
              {i.doubt && !i.fixed && <span className="text-xs font-normal text-muted"> · a Cifra vai confirmar a data</span>}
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
  const pairs = acc.loosePairs || [];
  if (!acc.toReview.length && !pairs.length)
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
      {pairs.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Resgates lançados em duas partes</p>
          <p className="text-xs text-muted">
            Um saque sem vínculo num investimento e um depósito manual na conta, com o mesmo valor e em dias próximos. Juntar vira um resgate: o dinheiro sai do
            investimento e entra na conta, e o valor deixa de contar como gasto e como entrada do mês.
          </p>
          <ul className="divide-y divide-line">
            {pairs.map(({ deposit, withdrawal, bucket }) => (
              <li key={deposit.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{bucket?.name || withdrawal.bucket_name} → conta corrente</p>
                  <p className="text-xs text-muted">
                    saque em {dateLabel(withdrawal.date)}
                    {withdrawal.note ? ` (${withdrawal.note})` : ''} · depósito em {dateLabel(deposit.date)}
                    {deposit.note ? ` (${deposit.note})` : ''}
                  </p>
                </div>
                <strong className="num">{brl(deposit.amount)}</strong>
                <button
                  className="btn-primary py-1.5"
                  onClick={() =>
                    run(() => linkResgate(deposit.id, withdrawal.id), 'Resgate vinculado.', {
                      action: { label: 'Desfazer', onClick: () => unlinkResgate(deposit.id, withdrawal.id) }
                    })
                  }
                >
                  Juntar como resgate
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="divide-y divide-line">
        {acc.toReview.map(r => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.label}</p>
              <p className="text-xs text-muted">
                {dateLabel(r.date)} ·{' '}
                {r.review === 'rendimento'
                  ? 'correção de rendimento'
                  : r.maybeTransfer
                    ? 'saque para investir: foi um aporte?'
                    : 'saque sem aporte correspondente'}
              </p>
            </div>
            <strong className="num">−{brl(-r.amount)}</strong>
            {r.maybeTransfer && (
              <button
                onClick={() =>
                  run(() => markAsTransfer(r.id), 'Marcado como aporte: saiu dos gastos.', {
                    action: { label: 'Desfazer', onClick: () => data.restore('withdrawals', r.row) }
                  })
                }
                className="btn-primary py-1.5"
              >
                Foi um aporte
              </button>
            )}
            <button onClick={() => run(() => markReviewed(r.id), 'Mantido.')} className="btn-secondary py-1.5">
              {r.maybeTransfer ? 'Foi gasto' : 'Manter'}
            </button>
            {r.review && (
              <button onClick={() => undo(r)} className="btn-ghost py-1.5 hover:text-bad">
                Desfazer
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
