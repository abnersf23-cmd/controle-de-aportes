import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Palmtree, Trash2 } from 'lucide-react';
import { Notice, PageHeader } from '@/components/ui/Bits';
import { useConfirm } from '@/components/ui/Confirm';
import { useAction } from '@/components/ui/Toast';
import useAccount from '@/hooks/useAccount';
import { db } from '@/db/database';
import { removeVacation, saveVacation, setMonthIncome } from '@/db/account';
import { scheduledIncomes } from '@/lib/account';
import { DIAS_OPCOES, VACATION_DEFAULTS, lastKnownItems, payRefOf, setAside, shiftMonth, vacationPlan } from '@/lib/ferias';
import { brl, dateLabel, monthLabel } from '@/lib/finance';
import { monthKey } from '@/lib/dates';

// Tela do mês atípico: #ferias/AAAA-MM. Abre pelo "Mês de férias" de Gastos mensais.
const readMonth = () => {
  const m = window.location.hash.slice(1).split('/')[1] || '';
  return /^\d{4}-\d{2}$/.test(m) ? m : monthKey();
};
const short = m => monthLabel(m).split(' ')[0];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function Toggle({ checked, onChange, title, children }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface2 p-3">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--accent))]" />
      <span>
        <b className="block text-sm">{title}</b>
        <span className="text-xs text-muted">{children}</span>
      </span>
    </label>
  );
}

// Corrigir o vale e o salário só de um mês (o mesmo que "Salvar só este mês" da Conta corrente).
function MonthEdit({ row, onSave }) {
  const [v15, setV15] = useState(row.edited.vale ? row.vale : '');
  const [v30, setV30] = useState(row.edited.salary ? row.salary : '');
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="label">
        Vale de {short(row.payMonth).toLowerCase()}
        <input type="number" min="0" step="0.01" value={v15} onChange={e => setV15(e.target.value)} className="field" placeholder={`${row.vale} (estimado)`} />
      </label>
      <label className="label">
        Salário de {short(row.payMonth).toLowerCase()}
        <input
          type="number"
          min="0"
          step="0.01"
          value={v30}
          onChange={e => setV30(e.target.value)}
          className="field"
          placeholder={`${row.salary} (estimado)`}
        />
      </label>
      <button type="button" className="btn-secondary min-h-[44px]" onClick={() => onSave({ income_15: v15, income_30: v30 })}>
        Usar estes valores
      </button>
    </div>
  );
}

export default function MesFerias({ data, goTo }) {
  const [month, setMonth] = useState(readMonth);
  useEffect(() => {
    const on = () => setMonth(readMonth());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const acc = useAccount(data, month);
  const records = useLiveQuery(() => db.expenses.toArray(), []);
  const run = useAction();
  const confirm = useConfirm();
  const [real, setReal] = useState('');
  const v = { ...VACATION_DEFAULTS, ...(acc.plan?.ferias?.[month] || {}) };
  useEffect(() => setReal(v.valorReal || ''), [month, v.valorReal]);
  if (acc.loading || !records) return null;
  const marked = !!acc.plan?.ferias?.[month];
  const save = changes => run(() => saveVacation(month, changes));
  const back = () => goTo('gastos');

  if (!marked)
    return (
      <div className="space-y-5">
        <PageHeader title={`Mês de férias · ${monthLabel(month)}`} subtitle="Este mês não está marcado como mês de férias." />
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => run(() => saveVacation(month, {}), `${cap(monthLabel(month))} marcado como mês de férias.`)}>
            <Palmtree size={16} className="mr-1 inline" /> Marcar {short(month).toLowerCase()} como mês de férias
          </button>
          <button className="btn-secondary" onClick={back}>
            Voltar para Gastos mensais
          </button>
        </div>
      </div>
    );

  const vp = vacationPlan(month, acc.plan);
  const sep = setAside(vp, records, lastKnownItems(records, month));
  const work = acc.plan.trabalho || {};
  const ref = payRefOf(acc.plan);
  const holeMonths = [...new Set(vp.holes.map(h => h.payMonth))];
  const payMonth = vp.payDate.slice(0, 7);
  const first = payMonth < month ? payMonth : shiftMonth(month, -1);
  const months = [0, 1, 2, 3].map(i => shiftMonth(first, i));
  const timeline = months.map(m => ({
    m,
    days: vp.perMonth[m] || 0,
    hole: holeMonths.includes(m),
    pay: m === payMonth,
    incomes: scheduledIncomes(
      m,
      acc.plan,
      records.find(r => r.month === m)
    )
  }));
  const a = vp.amounts;
  const rows = [
    [`Férias (${vp.dias} dias)`, a.ferias],
    ['1/3 constitucional', a.terco],
    ['Desconto estimado (INSS e IR)', -a.desconto],
    ...(vp.vender ? [['Venda de 10 dias + 1/3 (sem desconto)', a.abono]] : []),
    ...(vp.adiant13 ? [['1ª parcela do 13º (sem desconto)', a.decimo]] : [])
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Mês de férias · ${monthLabel(month)}`}
        subtitle="Mês atípico: o app lança as férias e ajusta o salário dos meses descobertos sozinho."
      >
        <button className="btn-secondary" onClick={back}>
          <ArrowLeft size={15} className="mr-1 inline" /> Gastos mensais
        </button>
      </PageHeader>

      {!(Number(work.bruto) > 0) && (
        <Notice tone="info">
          Para estimar o valor das férias, preencha "Seu trabalho" (salário na carteira, horário e escala).{' '}
          <button className="font-semibold underline" onClick={() => goTo('conta/salario')}>
            Abrir Conta corrente · Salário
          </button>
        </Notice>
      )}
      {vp.warnings.map(w => (
        <Notice key={w} tone="warn">
          {w}
        </Notice>
      ))}

      <section className="card rise flex flex-col gap-4 rounded-[20px] p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">
              Data de início
              <input
                type="date"
                min={`${month}-01`}
                max={`${month}-31`}
                value={v.start || ''}
                onChange={e => e.target.value && save({ start: e.target.value })}
                className="field"
              />
            </label>
            <label className="mt-2 flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={!v.start}
                onChange={e => save({ start: e.target.checked ? '' : vp.start })}
                className="h-4 w-4 accent-[rgb(var(--accent))]"
              />
              Ainda não sei a data (o app usa o 1º dia útil: {dateLabel(vp.start).slice(0, 5)})
            </label>
          </div>
          <label className="label">
            Dias de férias neste período
            <select value={vp.dias} onChange={e => save({ dias: Number(e.target.value) })} className="field">
              {DIAS_OPCOES.map(d => (
                <option key={d} value={d}>
                  {d} dias
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Toggle checked={!!v.vender} onChange={x => save({ vender: x })} title="Vender 10 dias">
            Abono: você trabalha 10 dias e recebe por eles junto com as férias, sem desconto.
          </Toggle>
          <Toggle checked={!!v.adiant13} onChange={x => save({ adiant13: x })} title="Adiantar 1ª parcela do 13º">
            Metade do 13º vem com as férias e não cai mais em novembro.
          </Toggle>
          <Toggle checked={!!v.valeNormal} onChange={x => save({ valeNormal: x })} title="O vale cai normal">
            Desmarque se a empresa não paga o vale nos dias de férias.
          </Toggle>
        </div>
      </section>

      <section className="card hero rise flex flex-col gap-4 rounded-[20px] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="text-[13px] text-muted">Separe das férias para as contas do mês descoberto</span>
            <div className="num text-[40px] font-extrabold leading-tight text-accent">{brl(sep.total)}</div>
            <span className="text-[13px] text-muted">
              {sep.rows
                .filter(r => r.days > 0)
                .map(r => `${short(r.payMonth)}: contas ${brl(r.contas)} − o que ainda entra ${brl(r.entra)}`)
                .join(' · ')}
            </span>
          </div>
          <div className="tile min-w-[220px]">
            <span className="text-xs text-muted">As férias caem até</span>
            <b className="block text-xl">{dateLabel(vp.payDate)}</b>
            <span className="text-xs text-muted">
              ≈ {brl(vp.total)} líquido {vp.fromPayslip ? '(valor do holerite)' : '(estimativa)'}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {timeline.map(t => (
            <div
              key={t.m}
              className={`rounded-xl border p-3 text-xs ${t.hole ? 'border-warn/60 bg-warn/10' : t.days ? 'border-info/60 bg-info/10' : t.pay ? 'border-accent/60 bg-accent/10' : 'border-line'}`}
            >
              <b className="block text-sm">{cap(short(t.m))}</b>
              {t.days > 0 && <span className="block text-muted">De férias: {t.days} dias</span>}
              {t.incomes.map(i => (
                <span key={i.key} className="block text-muted">
                  {dateLabel(i.date).slice(0, 5)} {i.kind === 'ferias' ? 'Férias' : i.kind === 'vale' ? 'Vale' : i.vacation ? 'Salário (menor)' : 'Salário'}:{' '}
                  <b className="num text-ink">{brl(i.amount)}</b>
                </span>
              ))}
              {t.hole && !t.incomes.some(i => i.kind === 'salario') && <span className="block text-muted">Salário: não vem</span>}
              <span className="mt-1 block">
                Entra no mês: <b className="num">{brl(t.incomes.reduce((s, i) => s + i.amount, 0))}</b>
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">
          Você recebe pelo mês {ref === 'anterior' ? 'anterior' : 'atual'}, então o salário menor cai em{' '}
          {holeMonths.map(m => short(m).toLowerCase()).join(' e ')}. Dá para trocar em Conta corrente · Salário.
        </p>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card rise flex flex-col gap-3 rounded-[20px] p-5">
          <span className="text-[15px] font-bold">O que vem nas férias {vp.fromPayslip ? '' : '(estimativa)'}</span>
          <table className="w-full text-sm">
            <tbody>
              {rows.map(([l, val]) => (
                <tr key={l} className="border-b border-line">
                  <td className="py-2">{l}</td>
                  <td className={`num py-2 text-right ${val < 0 ? 'text-bad' : ''}`}>{brl(val)}</td>
                </tr>
              ))}
              <tr>
                <td className="py-2 font-bold">Total estimado</td>
                <td className="num py-2 text-right font-bold">{brl(a.estimated)}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-xs text-muted">
            Base: salário {brl(Number(work.bruto) || 0)} + média do adicional {brl(vp.night.average)}. Desconto pela proporção do seu salário normal (
            {Math.round(a.ratio * 100)}% fica líquido).
          </p>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="label">
              Valor real das férias (holerite ou extrato)
              <input
                type="number"
                min="0"
                step="0.01"
                value={real}
                onChange={e => setReal(e.target.value)}
                className="field"
                placeholder="vazio = estimativa"
              />
            </label>
            <button
              className="btn-secondary min-h-[44px]"
              onClick={() => run(() => saveVacation(month, { valorReal: real }), real ? 'Valor das férias corrigido.' : 'Voltou para a estimativa.')}
            >
              Usar este valor
            </button>
          </div>
        </section>

        <section className="card rise flex flex-col gap-4 rounded-[20px] p-5">
          {sep.rows
            .filter(r => r.days > 0)
            .map(r => (
              <div key={r.payMonth} className="flex flex-col gap-2">
                <span className="text-[15px] font-bold">Contas de {monthLabel(r.payMonth).toLowerCase()}</span>
                {r.guessed && <span className="text-xs text-muted">Esse mês ainda não tem planilha: usei as contas do último mês que tem.</span>}
                <span className="text-xs text-muted">Desmarque o que já estiver pago de outro jeito.</span>
                {r.bills.map(b => (
                  <label key={b.id} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-sm">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={!b.off}
                        onChange={e => save({ off: { ...v.off, [`${r.payMonth}-${b.id}`]: !e.target.checked } })}
                        className="h-4 w-4 accent-[rgb(var(--accent))]"
                      />
                      {b.name}
                    </span>
                    <span className="num">{brl(b.value)}</span>
                  </label>
                ))}
                <div className="flex justify-between text-sm">
                  <span>Vale + salário que ainda entram</span>
                  <span className="num text-accent">− {brl(r.entra)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold">
                  <span>Separar para {short(r.payMonth).toLowerCase()}</span>
                  <span className="num">{brl(r.separar)}</span>
                </div>
                <MonthEdit
                  key={`${r.payMonth}-${r.vale}-${r.salary}`}
                  row={r}
                  onSave={p => run(() => setMonthIncome(r.payMonth, p), `Valores de ${short(r.payMonth).toLowerCase()} salvos.`)}
                />
              </div>
            ))}
        </section>
      </div>

      <div className="flex justify-end">
        <button
          className="btn-ghost text-bad"
          onClick={async () => {
            if (
              !(await confirm(`Desmarcar ${short(month).toLowerCase()} como mês de férias?`, {
                message: 'As férias saem das entradas e o salário volta ao normal.',
                confirmLabel: 'Desmarcar'
              }))
            )
              return;
            if (await run(() => removeVacation(month), 'Mês de férias desmarcado.')) back();
          }}
        >
          <Trash2 size={15} className="mr-1 inline" /> Desmarcar mês de férias
        </button>
      </div>
    </div>
  );
}
