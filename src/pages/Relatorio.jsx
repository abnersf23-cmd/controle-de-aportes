import { useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Download, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { Empty, PageHeader, Segmented, Stat } from '@/components/ui/Bits';
import downloadCsv from '@/lib/csv';
import { addMonths, today, toDateKey } from '@/lib/dates';
import useInvestments from '@/hooks/useInvestments';
import useListTools from '@/components/ui/ListTools';
import { allocationDate, brl, usd, dateLabel, monthLabel, totalBalance, round, withdrawalBrl } from '@/lib/finance';

const typeMeta = {
  aporte: { label: 'Aporte', icon: ArrowUpRight, cls: 'bg-good/10 text-good' },
  gasto: { label: 'Gasto', icon: ArrowDownRight, cls: 'bg-warn/10 text-warn' },
  saque: { label: 'Saque', icon: ArrowDownRight, cls: 'bg-info/10 text-info' },
  venda: { label: 'Venda de ativo', icon: ArrowDownRight, cls: 'bg-bad/10 text-bad' }
};

function weekRange(ref) {
  const d = new Date(`${ref}T12:00:00`);
  const day = d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() - day + (day === 0 ? -6 : 1));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: toDateKey(monday), end: toDateKey(sunday) };
}
function shift(ref, period, dir) {
  const d = new Date(`${ref}T12:00:00`);
  if (period === 'dia') d.setDate(d.getDate() + dir);
  else if (period === 'semana') d.setDate(d.getDate() + 7 * dir);
  else d.setMonth(d.getMonth() + dir, 1);
  return toDateKey(d);
}

export default function Relatorio({ data }) {
  // A conta corrente tem extrato próprio: salário não é aporte e conta paga não é saque.
  const accountIds = useMemo(() => new Set(data.buckets.filter(b => b.kind === 'account').map(b => b.id)), [data.buckets]);
  const { records, extras, withdrawals, buckets, stocks } = useMemo(
    () => ({
      records: data.records.map(r => ({ ...r, allocations: (r.allocations || []).filter(a => !accountIds.has(a.bucket_id)) })),
      extras: data.extras.filter(e => !accountIds.has(e.bucket_id)),
      withdrawals: data.withdrawals.filter(w => !accountIds.has(w.bucket_id)),
      buckets: data.buckets.filter(b => !accountIds.has(b.id)),
      stocks: data.stocks
    }),
    [data.records, data.extras, data.withdrawals, data.buckets, data.stocks, accountIds]
  );
  const [period, setPeriod] = useState('mes');
  const [ref, setRef] = useState(today());

  const all = useMemo(
    () => [
      ...records.flatMap(r =>
        (r.allocations || []).map(a => ({
          id: `mr-${r.id}-${a.bucket_id}`,
          date: allocationDate(r, a),
          bucket_id: a.bucket_id,
          name: a.bucket_name,
          type: 'aporte',
          amount: Number(a.amount) || 0,
          note: 'Aporte mensal',
          color: a.color
        }))
      ),
      ...extras.map(e => ({
        id: `ex-${e.id}`,
        date: e.date,
        bucket_id: e.bucket_id,
        name: e.bucket_name,
        type: 'aporte',
        amount: Number(e.amount) || 0,
        note: e.note || 'Aporte avulso'
      })),
      ...stocks.flatMap(s =>
        (s.contributions || []).map(c => ({
          id: `st-${s.id}-${c.id}`,
          date: c.date,
          name: s.ticker,
          type: c.kind === 'sell' ? 'venda' : 'aporte',
          amount: Number(c.amount) || 0,
          note: c.note || '',
          color: s.color
        }))
      ),
      ...withdrawals.map(w => ({
        id: `wd-${w.id}`,
        date: w.date,
        bucket_id: w.bucket_id,
        name: w.bucket_name,
        type: w.type || 'gasto',
        amount: Number(w.amount) || 0,
        note: w.note || '',
        dollar_rate: w.dollar_rate
      }))
    ],
    [records, extras, withdrawals, stocks]
  );

  const filtered = useMemo(() => {
    let list;
    if (period === 'dia') list = all.filter(t => t.date === ref);
    else if (period === 'semana') {
      const { start, end } = weekRange(ref);
      list = all.filter(t => t.date >= start && t.date <= end);
    } else list = all.filter(t => (t.date || '').slice(0, 7) === ref.slice(0, 7));
    return list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [all, period, ref]);

  const list = useListTools(filtered, {
    types: Object.entries(typeMeta).map(([value, m]) => ({ value, label: m.label })),
    getDate: t => t.date,
    getText: t => `${t.name} ${t.note || ''}`,
    getType: t => t.type,
    label: 'lançamentos',
    periods: false
  });

  // Aportes estão sempre em R$; saques em bucket de dólar estão em US$.
  const toBrl = t => (t.type === 'aporte' || t.type === 'venda' ? t.amount : withdrawalBrl(t));
  const inSum = filtered.filter(t => t.type === 'aporte').reduce((s, t) => s + toBrl(t), 0);
  const outSum = filtered.filter(t => t.type !== 'aporte').reduce((s, t) => s + toBrl(t), 0);
  const net = inSum - outSum;

  const variation = useMemo(() => {
    const now = new Date();
    const cur = totalBalance(buckets, records, extras, withdrawals, now, stocks);
    const prev = totalBalance(buckets, records, extras, withdrawals, new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59), stocks);
    return prev > 0 ? round(((cur - prev) / prev) * 100) : null;
  }, [buckets, records, extras, withdrawals, stocks]);

  const label =
    period === 'dia'
      ? dateLabel(ref)
      : period === 'semana'
        ? `Semana de ${dateLabel(weekRange(ref).start)} a ${dateLabel(weekRange(ref).end)}`
        : monthLabel(ref.slice(0, 7));
  const inv = useInvestments(data);
  const maxGain = Math.max(1, ...inv.list.map(x => Math.abs(x.gain)));
  const byMonth = useMemo(() => {
    const now = today().slice(0, 7);
    const months = Array.from({ length: 12 }, (_, i) => addMonths(now, i - 11));
    return months.map(month => {
      const items = all.filter(t => (t.date || '').slice(0, 7) === month);
      const sum = list => round(list.reduce((s, t) => s + (t.type === 'aporte' || t.type === 'venda' ? t.amount : withdrawalBrl(t)), 0));
      return { month, in: sum(items.filter(t => t.type === 'aporte')), out: sum(items.filter(t => t.type !== 'aporte')) };
    });
  }, [all]);
  const maxMonth = Math.max(1, ...byMonth.map(m => Math.max(m.in, m.out)));
  const colorOf = t => t.color || buckets.find(b => b.id === t.bucket_id)?.color || '#64748b';
  const exportCsv = () =>
    downloadCsv(
      `relatorio-${ref}.csv`,
      ['Data', 'Tipo', 'Ativo', 'Valor em R$', 'Observação'],
      filtered.map(t => [t.date, typeMeta[t.type].label, t.name, toBrl(t).toFixed(2).replace('.', ','), t.note])
    );

  return (
    <div className="space-y-5">
      <PageHeader title="Relatório" subtitle="Aportes, vendas, gastos e saques por período.">
        <button onClick={exportCsv} disabled={!filtered.length} className="btn-secondary">
          <Download size={16} /> Exportar CSV
        </button>
      </PageHeader>
      <section className="card flex flex-wrap items-center gap-3 p-3">
        <Segmented
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'dia', label: 'Dia' },
            { value: 'semana', label: 'Semana' },
            { value: 'mes', label: 'Mês' }
          ]}
        />
        <div className="flex items-center gap-1">
          <button onClick={() => setRef(r => shift(r, period, -1))} className="btn-ghost p-2" aria-label="Período anterior">
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-40 text-center text-sm font-semibold">{label}</span>
          <button onClick={() => setRef(r => shift(r, period, 1))} className="btn-ghost p-2" aria-label="Próximo período">
            <ChevronRight size={18} />
          </button>
        </div>
        <input type="date" value={ref} onChange={e => e.target.value && setRef(e.target.value)} className="field mt-0 w-auto" />
        <button onClick={() => setRef(today())} className="btn-ghost text-xs">
          Hoje
        </button>
      </section>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={TrendingUp} label="Total aportado" value={brl(inSum)} />
        <Stat icon={TrendingDown} iconTone="text-bad" label="Total retirado" value={brl(outSum)} />
        <Stat icon={Wallet} label="Saldo líquido" value={brl(net)} tone={net >= 0 ? 'good' : 'bad'} />
        <Stat
          icon={Activity}
          iconTone="text-info"
          label="Patrimônio vs mês anterior"
          value={variation != null ? `${variation >= 0 ? '+' : ''}${variation.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` : 'Sem base'}
          tone={variation == null ? 'ink' : variation >= 0 ? 'good' : 'bad'}
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="card rise flex min-w-0 flex-col gap-3.5 p-[22px]">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="text-[15px] font-bold">Aportes x saques por mês</h2>
            <span className="flex gap-3.5 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-[3px] bg-good" />
                Aportes
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-[3px] bg-bad" />
                Saques e gastos
              </span>
            </span>
          </div>
          <div className="flex h-[220px] items-end gap-2">
            {byMonth.map(m => (
              <div
                key={m.month}
                title={`${monthLabel(m.month)}: aportes ${brl(m.in)}, saques e gastos ${brl(m.out)}`}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5 rounded-lg px-0.5 transition hover:bg-muted/10"
              >
                <div className="flex h-full w-full items-end justify-center gap-[3px]">
                  <div className="w-[42%] max-w-[22px] rounded-t-md bg-good" style={{ height: `${(m.in / maxMonth) * 100}%` }} />
                  <div className="w-[42%] max-w-[22px] rounded-t-md bg-bad/80" style={{ height: `${Math.max(0.5, (m.out / maxMonth) * 100)}%` }} />
                </div>
                <span className="text-[11px] text-faint">{shortMonth(m.month)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card rise flex min-w-0 flex-col gap-1.5 p-[22px]">
          <h2 className="mb-1.5 text-[15px] font-bold">Rendimento por investimento</h2>
          {inv.list.map(x => (
            <div
              key={x.b.id}
              className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_96px] items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] transition hover:bg-muted/10"
            >
              <span className="truncate">
                {x.b.icon} {x.b.name}
              </span>
              <div className="h-2 overflow-hidden rounded-full bg-muted/10">
                <div className={`h-full rounded-full ${x.gain < 0 ? 'bg-bad' : 'bg-good'}`} style={{ width: `${(Math.abs(x.gain) / maxGain) * 100}%` }} />
              </div>
              <span className={`num text-right font-semibold ${x.gain < 0 ? 'text-bad' : 'text-accent'}`}>
                {x.gain > 0 ? '+' : ''}
                {brl(x.gain)}
              </span>
            </div>
          ))}
          <p className="mt-1 text-xs text-muted">Desde o primeiro aporte. FIIs e Ações a preço de mercado.</p>
        </section>
      </div>
      <p className="text-sm font-medium text-muted">
        {filtered.length} lançamento{filtered.length !== 1 ? 's' : ''} no período
      </p>
      {filtered.length > 0 && list.controls}
      {!filtered.length ? (
        <Empty>Nenhum lançamento neste período.</Empty>
      ) : (
        <section className="card divide-y divide-line px-2 py-1">
          {!list.info.items.length && <p className="p-4 text-center text-sm text-muted">Nada encontrado com essa busca.</p>}
          {list.info.items.map(t => {
            const meta = typeMeta[t.type],
              Icon = meta.icon,
              dollarOut = t.type !== 'aporte' && t.dollar_rate != null;
            return (
              <article key={t.id} className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 transition hover:bg-muted/5">
                <i className="h-8 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(t) }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{t.name}</p>
                  <p className="truncate text-xs text-muted">
                    {dateLabel(t.date)}
                    {dollarOut ? ` · ≈ ${brl(toBrl(t))}` : ''}
                    {t.note ? ` · ${t.note}` : ''}
                  </p>
                </div>
                <span className={`chip ${meta.cls}`}>
                  <Icon size={13} /> {meta.label}
                </span>
                <strong className={`num w-28 text-right ${t.type === 'aporte' ? 'text-good' : 'text-ink'}`}>
                  {t.type === 'aporte' ? '+' : '−'}
                  {dollarOut ? usd(t.amount) : brl(t.amount)}
                </strong>
              </article>
            );
          })}
        </section>
      )}
      {filtered.length > 0 && list.pager}
    </div>
  );
}

const shortMonth = m => new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
