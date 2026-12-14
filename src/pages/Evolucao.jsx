import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { Empty, PageHeader } from '@/components/ui/Bits';
import Pager from '@/components/ui/Pager';
import { isAccount, paginate } from '@/lib/account';
import TimelineChart, { TYPE_LABEL } from '@/components/charts/TimelineChart';
import { monthKey } from '@/lib/dates';
import { brl, dateLabel, monthLabel, pct } from '@/lib/finance';
import {
  ALL_STOCKS,
  TOTAL,
  SNAPSHOT_KEY,
  assetList,
  buildTimeline,
  computedBalances,
  contributionEvents,
  milestonesReached,
  monthRange,
  nextMilestone,
  timelineSummary,
  trimEmptyStart
} from '@/lib/history';

const typeCls = {
  mensal: 'bg-good/10 text-good',
  avulso: 'bg-accent/10 text-accent',
  compra: 'bg-good/10 text-good',
  venda: 'bg-bad/10 text-bad',
  saque: 'bg-warn/10 text-warn'
};

// Linha do tempo do patrimônio: de onde você saiu, cada aporte que fez e quanto tem hoje.
// Dá para ver o total, um ativo só (ex.: MXRF11) ou todos os FIIs e ações juntos.
export default function Evolucao({ data }) {
  const { buckets, records, extras, withdrawals, stocks } = data;
  const snapshots = useLiveQuery(async () => (await db.settings.get(SNAPSHOT_KEY))?.value || {}, []);
  const [asset, setAsset] = useState(TOTAL);
  // Filtros da lista de lançamentos (não mexem no gráfico).
  const [listType, setListType] = useState('todos');
  const [listFrom, setListFrom] = useState('');
  const [listTo, setListTo] = useState('');
  const [withAccount, setWithAccount] = useState(false);
  const [listPage, setListPage] = useState(1);
  const PER_PAGE = 3; // meses por página

  const events = useMemo(() => contributionEvents({ buckets, records, extras, withdrawals, stocks }), [buckets, records, extras, withdrawals, stocks]);
  const assets = useMemo(() => assetList(buckets, stocks, events), [buckets, stocks, events]);
  const months = useMemo(() => monthRange(events[0]?.month, monthKey()), [events]);
  // Recalcular saldo de cada ativo em cada mês é a parte "pesada": useMemo evita refazer a cada clique.
  const computed = useMemo(
    () => computedBalances(months, { buckets, records, extras, withdrawals, stocks }),
    [months, buckets, records, extras, withdrawals, stocks]
  );
  const points = useMemo(
    () => trimEmptyStart(buildTimeline({ months, computed, events, snapshots: snapshots || {}, asset })),
    [months, computed, events, snapshots, asset]
  );
  const summary = timelineSummary(points);
  const isTotal = asset === TOTAL;
  const reached = isTotal ? milestonesReached(points) : [];
  const next = isTotal && summary ? nextMilestone(summary.now) : null;
  // No gráfico: os marcos já alcançados e o próximo, se ele não for longe demais (senão achata a linha).
  const lines = reached.filter(m => m.month || (next && m.target === next.target && m.target <= Math.max(summary.now, 1) * 2.5));

  const hasStocks = assets.some(a => a.kind === 'stock');
  const stockAssets = assets.filter(a => a.kind === 'stock');
  const chips = [
    { id: TOTAL, label: 'Total' },
    ...(hasStocks ? [{ id: ALL_STOCKS, label: 'FIIs e Ações' }] : []),
    ...assets.filter(a => a.kind === 'bucket').map(a => ({ id: a.id, label: a.name }))
  ];
  const selectedName = isTotal ? 'Patrimônio total' : asset === ALL_STOCKS ? 'FIIs e Ações' : assets.find(a => a.id === asset)?.name;
  const accountIds = new Set(buckets.filter(isAccount).map(b => b.id));
  const mineAll = points.flatMap(p => p.events).reverse();
  const listMonths = [...new Set(mineAll.map(e => e.month))].sort();
  // A conta corrente tem o próprio extrato: na lista do Total ela fica de fora, a não ser que você marque.
  const hideAccount = accountIds.size > 0 && !withAccount && !accountIds.has(asset);
  const mine = mineAll.filter(
    e =>
      (listType === 'todos' || e.type === listType) &&
      (!listFrom || e.month >= listFrom) &&
      (!listTo || e.month <= listTo) &&
      !(hideAccount && accountIds.has(e.asset))
  );
  const grouped = mine.reduce((list, e) => {
    const g = list.find(x => x.month === e.month);
    if (g) g.items.push(e);
    else list.push({ month: e.month, items: [e] });
    return list;
  }, []);
  const pageInfo = paginate(grouped, listPage, PER_PAGE);

  if (!events.length)
    return (
      <div className="space-y-5">
        <PageHeader title="Evolução do patrimônio" subtitle="De onde você saiu e até onde chegou." />
        <Empty>Quando você registrar o primeiro aporte, a linha do tempo começa aqui.</Empty>
      </div>
    );

  return (
    <div className="space-y-5">
      <section className="card hero rise flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-[13px] font-normal text-muted">{selectedName}</h1>
            <span className="num text-[38px] font-extrabold leading-none">{brl(summary?.now || 0)}</span>
            {summary && (
              <span className={`num text-[13px] font-semibold ${summary.growth >= 0 ? 'text-accent' : 'text-bad'}`}>
                {summary.growth >= 0 ? '+' : ''}
                {brl(summary.growth)} desde {monthLabel(summary.from)}
              </span>
            )}
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-1.5" role="group" aria-label="Escolher o que ver">
            {chips.map(c => (
              <button
                key={c.id}
                onClick={() => setAsset(c.id)}
                aria-pressed={asset === c.id}
                className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition ${asset === c.id ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted hover:text-ink'}`}
              >
                {c.label}
              </button>
            ))}
            {stockAssets.length > 0 && (
              <select
                value={stockAssets.some(a => a.id === asset) ? asset : ''}
                onChange={e => e.target.value && setAsset(e.target.value)}
                className="field mt-0 min-h-[34px] w-auto rounded-full py-0 text-xs"
                aria-label="Escolher um FII ou ação"
              >
                <option value="">Um ativo…</option>
                {stockAssets.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        {summary && (
          <div className="grid grid-cols-3 gap-2.5">
            <Tile label={`Começou em ${monthLabel(summary.from)}`} value={brl(summary.start)} />
            <Tile label={`Saiu do seu bolso · ${summary.count} lançamentos`} value={brl(summary.invested)} />
            <Tile label="Rendeu sozinho" value={brl(summary.gain)} cls={summary.gain >= 0 ? 'text-accent' : 'text-bad'} />
          </div>
        )}
        {points.length < 2 ? (
          <p className="py-10 text-center text-sm text-muted">O gráfico aparece a partir do segundo mês. Os lançamentos já estão listados abaixo.</p>
        ) : (
          <TimelineChart points={points} milestones={lines} />
        )}
        <p className="text-xs text-muted">Passe o mouse na curva para ver cada lançamento do mês. Ponto verde = aporte; ponto vermelho = saque ou venda.</p>
      </section>

      {isTotal && (
        <section className="card p-5">
          <h3 className="font-bold">Marcos do patrimônio</h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {reached.map(m => (
              <li key={m.target} className={`rounded-xl border p-3 ${m.month ? 'border-good/40 bg-good/10' : 'border-line'}`}>
                <strong className="block">{brl(m.target).replace(',00', '')}</strong>
                {m.month ? (
                  <span className="text-xs text-good">✓ Alcançado em {monthLabel(m.month)}</span>
                ) : next?.target === m.target ? (
                  <>
                    <span className="text-xs text-muted">
                      Faltam {brl(next.missing)} ({pct(next.progress)} do caminho)
                    </span>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${next.progress}%` }} />
                    </div>
                  </>
                ) : (
                  <span className="text-xs text-faint">Próximos capítulos</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="font-bold">Linha do tempo dos lançamentos</h3>
        <div className="card no-lift flex flex-col gap-3 p-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por tipo">
            {['todos', ...Object.keys(TYPE_LABEL)].map(t => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setListType(t);
                  setListPage(1);
                }}
                aria-pressed={listType === t}
                className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition ${listType === t ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
              >
                {t === 'todos' ? 'Todos' : TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
            de
            <select
              value={listFrom}
              onChange={e => {
                setListFrom(e.target.value);
                setListPage(1);
              }}
              className="field mt-0 w-auto py-1 text-[13px]"
              aria-label="Mês inicial"
            >
              <option value="">o começo</option>
              {listMonths.map(m => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            até
            <select
              value={listTo}
              onChange={e => {
                setListTo(e.target.value);
                setListPage(1);
              }}
              className="field mt-0 w-auto py-1 text-[13px]"
              aria-label="Mês final"
            >
              <option value="">hoje</option>
              {listMonths.map(m => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            {accountIds.size > 0 && !accountIds.has(asset) && (
              <label className="ml-1 flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={withAccount}
                  onChange={e => {
                    setWithAccount(e.target.checked);
                    setListPage(1);
                  }}
                />
                Incluir movimentos da conta corrente
              </label>
            )}
            <span className="text-xs text-faint">
              {mine.length} lançamento{mine.length === 1 ? '' : 's'} em {grouped.length} {grouped.length === 1 ? 'mês' : 'meses'}
            </span>
          </div>
        </div>
        {!grouped.length && <Empty>Nenhum lançamento com esses filtros.</Empty>}
        {pageInfo.items.map(g => {
          const point = points.find(p => p.month === g.month);
          return (
            <article key={g.month} className="card p-4">
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <strong>{monthLabel(g.month)}</strong>
                {point && <span className="text-xs text-muted">Fim do mês: {brl(point.balance)}</span>}
              </header>
              <ul className="mt-2 divide-y divide-line">
                {g.items.map((e, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <span className={`chip mr-2 ${typeCls[e.type]}`}>{TYPE_LABEL[e.type]}</span>
                      <span className="font-medium">{e.name}</span>
                      <span className="text-xs text-muted">
                        {' '}
                        · {e.type === 'mensal' ? monthLabel(e.month) : dateLabel(e.date)}
                        {e.note ? ` · ${e.note}` : ''}
                      </span>
                    </div>
                    <strong className={e.amount >= 0 ? 'text-good' : 'text-bad'}>
                      {e.amount >= 0 ? '+' : ''}
                      {brl(e.amount)}
                    </strong>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
        <Pager info={pageInfo} onPage={setListPage} label="Páginas da linha do tempo" prevLabel="‹ Mais recentes" nextLabel="Mais antigos ›" />
      </section>

      <p className="text-xs text-faint">
        Como os valores são calculados: todo mês o app guarda sozinho uma &quot;foto&quot; do patrimônio, com FIIs e ações a preço de mercado. A foto do mês
        atual vai sendo atualizada e, quando o mês acaba, fica congelada. Meses de antes dessa foto existir são recalculados pelos lançamentos, com FIIs e ações
        pelo valor aportado. A foto entra no backup.
      </p>
    </div>
  );
}

const Tile = ({ label, value, cls = '' }) => (
  <div className="tile flex min-w-0 flex-col gap-0.5">
    <span className="truncate text-xs text-muted">{label}</span>
    <span className={`num font-bold ${cls}`}>{value}</span>
  </div>
);
