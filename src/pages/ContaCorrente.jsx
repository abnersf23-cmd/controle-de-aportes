import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Landmark, Trash2 } from 'lucide-react';
import AccountActivation from '@/components/conta/AccountActivation';
import IncomeForm from '@/components/conta/IncomeForm';
import MonthCalendar, { DueList } from '@/components/conta/MonthCalendar';
import QuickExpense from '@/components/conta/QuickExpense';
import { Empty, Notice, PageHeader, Segmented, Stat } from '@/components/ui/Bits';
import { useConfirm } from '@/components/ui/Confirm';
import { useAction } from '@/components/ui/Toast';
import useAccount from '@/hooks/useAccount';
import useSubTab from '@/hooks/useSubTab';
import { db, newId, stamp } from '@/db/database';
import { markReviewed, saveIncomePlan, syncCredits } from '@/db/account';
import { brl, dateLabel, DAY_COUNTS, dayCount, effectiveRate, monthLabel, pct } from '@/lib/finance';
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
  if (acc.loading) return null;
  if (!acc.account)
    return (
      <div className="space-y-5">
        <PageHeader title="Conta corrente" subtitle="Seu saldo geral: o salário entra sozinho; contas pagas, aportes e gastos saem sozinhos." />
        <AccountActivation data={data} />
      </div>
    );
  const tabs = TABS.map(t => (t.value === 'revisar' && acc.toReview.length ? { ...t, label: `Revisar (${acc.toReview.length})` } : t));
  return (
    <div className="space-y-5">
      <PageHeader title="Conta corrente" subtitle="Seu saldo geral: o salário entra sozinho; contas pagas, aportes e gastos saem sozinhos." />
      <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <AccountSummary acc={acc} />
          <QuickExpense onUndo={row => data.deleteWithdrawal(row.id)} />
        </div>
        <MonthCalendar month={acc.month} today={acc.today} incomes={acc.incomes} bills={acc.bills} />
      </div>
      <div className="overflow-x-auto pb-1">
        <Segmented value={tab} onChange={setTab} options={tabs} />
      </div>
      {tab === 'extrato' && <Statement acc={acc} data={data} />}
      {tab === 'salario' && <Salary acc={acc} />}
      {tab === 'rendimento' && <Yield acc={acc} goTo={goTo} />}
      {tab === 'revisar' && <Review acc={acc} data={data} />}
      {tab === 'investimentos' && <Saques data={data} goTo={goTo} />}
    </div>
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

function Statement({ acc, data }) {
  const run = useAction();
  const confirm = useConfirm();
  const months = useMemo(() => [...new Set(acc.statement.map(r => String(r.date).slice(0, 7)))].sort().reverse(), [acc.statement]);
  const [month, setMonth] = useState(months[0] || acc.month);
  const rows = acc.statement.filter(r => String(r.date).slice(0, 7) === month);
  const remove = async r => {
    const auto = r.row?.origin?.kind === 'salario' || r.row?.origin?.kind === 'vale';
    if (auto && !(await confirm(`Apagar "${r.label}"?`, { message: 'Ele não volta a ser lançado sozinho neste mês.', confirmLabel: 'Apagar' }))) return;
    const table = r.source === 'extra' ? 'extras' : 'withdrawals';
    const fn = table === 'extras' ? data.deleteExtraContribution : data.deleteWithdrawal;
    run(() => fn(r.id), 'Movimento apagado.', auto ? undefined : { action: { label: 'Desfazer', onClick: () => data.restore(table, r.row) } });
  };
  if (!acc.statement.length) return <Empty>Nenhum movimento ainda. O salário entra sozinho na data programada.</Empty>;
  return (
    <section className="card no-lift p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Extrato</h2>
        <select value={month} onChange={e => setMonth(e.target.value)} className="field mt-0 w-auto py-1.5 text-sm" aria-label="Mês do extrato">
          {months.map(m => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </div>
      {!rows.length && <p className="text-sm text-muted">Nenhum movimento neste mês.</p>}
      <ul className="divide-y divide-line">
        {rows.map(r => (
          <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
            <span
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${r.amount >= 0 ? 'bg-good/10 text-good' : 'bg-bad/10 text-bad'}`}
              aria-hidden="true"
            >
              {r.amount >= 0 ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.label}</p>
              <p className="text-xs text-muted">
                {dateLabel(r.date)} · {KIND[r.kind] || r.kind}
                {r.category && r.kind === 'gasto' ? ` · ${r.category}` : ''}
                {r.review && <span className="ml-1 font-semibold text-warn">· revisar</span>}
              </p>
            </div>
            <strong className={`num whitespace-nowrap ${r.amount >= 0 ? 'text-good' : ''}`}>
              {r.amount >= 0 ? '+' : '−'}
              {brl(Math.abs(r.amount))}
            </strong>
            {r.source !== 'record' && (
              <button onClick={() => remove(r)} className="btn-ghost p-2 hover:text-bad" aria-label={`Apagar ${r.label}`}>
                <Trash2 size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Salary({ acc }) {
  const run = useAction();
  const rec = acc.record;
  const [v15, setV15] = useState(rec?.income_15 || '');
  const [v30, setV30] = useState(rec?.income_30 || '');
  const received = new Set(acc.statement.filter(r => r.row?.origin?.key).map(r => r.row.origin.key));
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
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
      <section className="card no-lift p-5">
        <h2 className="font-bold">Meu salário</h2>
        <p className="mb-4 text-sm text-muted">Você digita uma vez. O app lança sozinho todo mês, na data certa, mesmo se ficar fechado (lança ao abrir).</p>
        <IncomeForm key={JSON.stringify(acc.plan)} plan={acc.plan} onSave={f => run(() => saveIncomePlan(f), 'Salário salvo.')} />
      </section>
      <section className="card no-lift space-y-3 p-5">
        <h2 className="font-bold">{monthLabel(acc.month)}</h2>
        {!acc.incomes.length && <p className="text-sm text-muted">Nenhuma entrada programada. Preencha o salário ao lado.</p>}
        {acc.incomes.map(i => (
          <p key={i.key} className="flex items-center justify-between gap-2 text-sm">
            <span>
              {i.label}
              <span className="block text-xs text-muted">{received.has(i.key) ? `entrou em ${dateLabel(i.date)}` : `previsto ${dateLabel(i.date)}`}</span>
            </span>
            <strong className="num text-good">{brl(i.amount)}</strong>
          </p>
        ))}
        <div className="border-t border-line pt-3">
          <p className="mb-2 text-xs text-muted">Mês diferente (13º, hora extra, desconto)? Corrija só este mês. Vazio = usa o padrão.</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="label">
              Vale deste mês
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
              Pagamento deste mês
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
          </div>
          <button onClick={saveMonth} className="btn-secondary mt-2 w-full">
            Salvar só {monthLabel(acc.month)}
          </button>
        </div>
      </section>
    </div>
  );
}

function Yield({ acc, goTo }) {
  const a = acc.account;
  const mode = dayCount(a);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Stat label="Como rende hoje" value={DAY_COUNTS[mode]} hint={`${pct(effectiveRate(a))} a.a.`} />
      <Stat label="Rendimento acumulado" value={brl(acc.yield)} tone="good" />
      <Stat label="A creditar" value={brl(acc.pending)} hint="cai no dia útil seguinte ao 30º dia" />
      <div className="md:col-span-3">
        {mode === 'cycle30' ? (
          <Notice tone="good">
            Regra da conta PicPay ativa: rende só o dinheiro que fica 30 dias corridos parado, e o rendimento cai no dia útil seguinte. Dinheiro que entra e sai
            no mês não rende.
          </Notice>
        ) : (
          <Notice>
            Sua conta corrente ainda usa "{DAY_COUNTS[mode]}". Para a conta PicPay (102% do CDI, só após 30 dias parado), abra a{' '}
            <button className="font-semibold underline" onClick={() => goTo(`bucket/${a.id}`)}>
              página da conta
            </button>
            , clique no lápis e escolha "Só após 30 dias parado".
          </Notice>
        )}
      </div>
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
