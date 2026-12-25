import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Check, DollarSign, Pencil, Plus, RefreshCw, Scale, TrendingDown, Undo2 } from 'lucide-react';
import { db } from '@/db/database';
import Modal from '@/components/ui/Modal';
import { Empty } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import TimelineChart, { TYPE_LABEL } from '@/components/charts/TimelineChart';
import BucketForm from '@/components/forms/BucketForm';
import ExtraForm from '@/components/forms/ExtraForm';
import RateForm from '@/components/forms/RateForm';
import DollarRateForm from '@/components/forms/DollarRateForm';
import WithdrawalForm from '@/components/forms/WithdrawalForm';
import NetYieldCard from '@/components/rendimento/NetYieldCard';
import QuickMoveForm from '@/components/rendimento/QuickMoveForm';
import useQuickMove from '@/components/rendimento/useQuickMove';
import useListTools from '@/components/ui/ListTools';
import BankCheckForm from '@/components/rendimento/BankCheckForm';
import BondForm from '@/components/rendimento/BondForm';
import useMarketRates from '@/hooks/useMarketRates';
import { adjustmentFor, lastCheck, withCheck } from '@/lib/bankCheck';
import { markToMarket } from '@/lib/bond';
import { netPosition, realGain } from '@/lib/tax';
import useSetting from '@/hooks/useSetting';
import { withdrawalCategories } from '@/lib/withdrawalCategories';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';
import { SNAPSHOT_KEY, buildTimeline, computedBalances, contributionEvents, monthRange, timelineSummary, trimEmptyStart } from '@/lib/history';
import { brl, bucketBalance, bucketContributions, dateLabel, daysSince, effectiveRate, monthKey, monthLabel, pct, usd } from '@/lib/finance';

const typeCls = {
  mensal: 'bg-good/10 text-good',
  avulso: 'bg-accent/10 text-accent',
  saque: 'bg-warn/10 text-warn'
};
const titles = {
  extra: 'Aporte avulso',
  withdraw: 'Registrar saque ou gasto',
  rate: 'Atualizar taxa',
  dollar: 'Atualizar cotação do dólar',
  edit: 'Editar bucket',
  bank: 'Conferir com o banco',
  quick: 'Lançar aporte ou saque',
  bond: 'Título do Tesouro: venda antecipada'
};

// O id do bucket vem do endereço: #bucket/<id>. Ouve o hashchange para trocar de bucket sem recarregar.
function useBucketId() {
  const read = () => window.location.hash.slice(1).split('/')[1] || '';
  const [id, setId] = useState(read);
  useEffect(() => {
    const onHash = () => setId(read());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return id;
}

// Página de um bucket de renda fixa (Caixa, Tesouro, Dólar...), no mesmo estilo de "FIIs e Ações":
// saldo, rendimento, aporte do mês, a curva de evolução e todos os lançamentos.
// O aporte do MÊS não é feito aqui: ele é feito no Início, em "Quanto sobrou esse mês?" → "aportei".
export default function Bucket({ data, goTo }) {
  const { buckets, records, extras, withdrawals, stocks } = data;
  const id = useBucketId();
  const bucket = buckets.find(b => b.id === id && b.kind !== 'stocks');
  const run = useAction();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const snapshots = useLiveQuery(async () => (await db.settings.get(SNAPSHOT_KEY))?.value || {}, []);
  const [modal, setModal] = useState(null);
  const market = useMarketRates();
  const quick = useQuickMove(data);
  const close = () => setModal(null);
  const done = async (fn, msg, opts) => {
    if (await run(fn, msg, opts)) close();
  };

  const events = useMemo(() => contributionEvents({ buckets, records, extras, withdrawals, stocks }), [buckets, records, extras, withdrawals, stocks]);
  const months = useMemo(() => monthRange(events[0]?.month, monthKey()), [events]);
  const computed = useMemo(
    () => computedBalances(months, { buckets, records, extras, withdrawals, stocks }),
    [months, buckets, records, extras, withdrawals, stocks]
  );
  const points = useMemo(
    () => (bucket ? trimEmptyStart(buildTimeline({ months, computed, events, snapshots: snapshots || {}, asset: bucket.id })) : []),
    [bucket, months, computed, events, snapshots]
  );

  const allEvents = useMemo(() => points.flatMap(p => p.events).reverse(), [points]);
  const list = useListTools(allEvents, {
    label: 'lançamentos',
    types: [
      { value: 'mensal', label: 'Aporte mensal' },
      { value: 'avulso', label: 'Aporte avulso' },
      { value: 'saque', label: 'Saque/gasto' }
    ],
    getDate: e => e.date,
    getText: e => `${TYPE_LABEL[e.type]} ${e.note || ''} ${brl(Math.abs(e.amount))} ${Math.abs(e.amount).toFixed(2).replace('.', ',')}`,
    getType: e => e.type
  });

  if (!bucket)
    return (
      <div className="space-y-5">
        <button onClick={() => goTo('investimentos')} className="btn-ghost -ml-2">
          <ArrowLeft size={16} /> Voltar para Investimentos
        </button>
        <Empty>Este bucket não existe mais. Ele pode ter sido removido em Gerenciar ativos.</Empty>
      </div>
    );

  const isDollar = bucket.rate_type === 'fed';
  const bal = bucketBalance(bucket, records, extras, withdrawals);
  const contribs = bucketContributions(bucket.id, records, extras, withdrawals);
  const position = netPosition(bucket, contribs);
  const rates = market.rates || {};
  const real = position.lots.length ? realGain(position, { monthly: rates.ipcaMonthly || [], ipca12m: rates.ipca?.value || 0 }) : null;
  const isTreasury = (bucket.category || '') === 'Tesouro Direto';
  // Tesouro Selic: a venda antecipada fica praticamente igual ao saldo (a taxa do dia muda
  // centavos), e quem aporta todo mês não tem uma taxa contratada só. Por isso não pede cadastro.
  const isSelicBond = isTreasury && (bucket.rate_type === 'selic' || bucket.bond?.kind === 'selic' || /selic/i.test(bucket.name || ''));
  let mtm = isTreasury && !isSelicBond ? markToMarket(bucket.bond, position.gross) : null;
  if (mtm) mtm = { ...mtm, net: netPosition(bucket, contribs, new Date(), { priceFactor: mtm.factor }).net };
  const showNet = position.mode !== 'none' && position.gross > 0;
  const check = lastCheck(bucket);
  const checkAge = check ? daysSince(check.date) : null;
  const summary = timelineSummary(points);
  const month = monthKey();
  const row = plan ? contributionPlan([bucket], { records, extras, stocks }, month, plan.monthly).rows[0] : null;
  const marked = records.find(r => r.month === month)?.allocations.find(a => a.bucket_id === bucket.id);
  const dollarStale = isDollar ? daysSince(bucket.dollar_rate_updated_date) : null;
  const grouped = list.info.items.reduce((list, e) => {
    const g = list.find(x => x.month === e.month);
    if (g) g.items.push(e);
    else list.push({ month: e.month, items: [e] });
    return list;
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-4">
        <section className="card hero rise flex min-w-0 flex-[2_1_480px] flex-col gap-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">
                <span className="mr-1">{bucket.icon}</span>
                <h1 className="inline font-medium text-ink">{bucket.name}</h1> · {pct(effectiveRate(bucket))} a.a. · taxa de{' '}
                {dateLabel(bucket.rate_updated_date)}
              </span>
              <span className="text-xs text-faint">
                {check
                  ? `Conferido com o banco em ${dateLabel(check.date)}${check.status === 'ok' ? ' · bateu' : ` · diferença de ${brl(check.diff)}`}${checkAge > 30 ? ' · confira de novo' : ''}`
                  : 'Ainda não conferido com o banco'}
              </span>
              <span className="num text-[40px] font-extrabold leading-none">{isDollar ? usd(bal.usdBalance) : brl(bal.balance)}</span>
              {isDollar && (
                <span className="text-[13px] text-muted">
                  ≈ {brl(bal.balance)} · dólar a R$ {Number(bucket.current_dollar_rate || 0).toFixed(2)}
                  {dollarStale > 7 ? ` · há ${dollarStale} dias` : ''}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setModal(isDollar ? 'extra' : 'quick-aporte')} className="btn-primary min-h-[44px] px-[18px]">
                <Plus size={16} /> Aporte
              </button>
              <button onClick={() => setModal(isDollar ? 'withdraw' : 'quick-saque')} className="btn-secondary" title="Registrar saque ou gasto">
                <TrendingDown size={16} /> Saque
              </button>
              {!isDollar && (
                <button onClick={() => setModal('bank')} className="btn-secondary" title="Conferir o saldo com o extrato do banco">
                  <Scale size={16} /> Conferir com o banco
                </button>
              )}
              <button onClick={() => setModal('rate')} className="btn-ghost" aria-label="Atualizar taxa" title="Atualizar taxa">
                <RefreshCw size={16} />
              </button>
              {isDollar && (
                <button onClick={() => setModal('dollar')} className="btn-ghost" aria-label="Atualizar cotação" title="Atualizar cotação do dólar">
                  <DollarSign size={16} />
                </button>
              )}
              <button onClick={() => setModal('edit')} className="btn-ghost" aria-label="Editar bucket" title="Editar bucket">
                <Pencil size={16} />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <Tile label="Total aportado" value={brl(bal.contributed)} />
            <Tile
              label="Rendimento"
              value={isDollar ? usd(bal.usdYield) : brl(bal.yield)}
              cls={(isDollar ? bal.usdYield : bal.yield) >= 0 ? 'text-accent' : 'text-bad'}
            />
            {isDollar ? (
              <Tile label="Variação cambial" value={brl(bal.exchange)} cls={(bal.exchange || 0) >= 0 ? 'text-accent' : 'text-bad'} />
            ) : (
              <Tile label="Do aporte mensal" value={pct(bucket.percentage)} />
            )}
          </div>
          {points.length < 2 ? (
            <p className="py-10 text-center text-sm text-muted">O gráfico aparece a partir do segundo mês com lançamento.</p>
          ) : (
            <TimelineChart points={points} />
          )}
          {summary && (
            <p className="text-xs text-muted">
              Desde {monthLabel(summary.from)}: saiu do seu bolso {brl(summary.invested)} e rendeu {brl(summary.gain)}. Ponto verde = aporte; vermelho = saque.
            </p>
          )}
        </section>

        <section className="card rise flex min-w-0 flex-[1_1_280px] flex-col gap-3 p-6">
          <span className="text-[15px] font-bold">Aporte de {monthLabel(month)}</span>
          <span className="num text-[30px] font-extrabold">{brl(row?.actual || 0)}</span>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted/10">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${row?.planned ? Math.min(100, ((row.actual || 0) / row.planned) * 100) : 0}%` }}
            />
          </div>
          <span className="text-[13px] text-muted">
            {row ? (
              <>
                de {brl(row.planned)} previstos
                {row.diff < 0 ? ` · faltam ${brl(-row.diff)}` : ' · meta do mês batida'}
              </>
            ) : (
              'Este bucket não tem parte no aporte mensal.'
            )}
          </span>
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            {marked ? (
              <>
                <span className="chip bg-good/10 text-good">
                  <Check size={13} /> {brl(marked.amount)} registrado
                </span>
                <button
                  onClick={() => run(() => data.unmark(bucket.id), 'Aporte do mês desmarcado.')}
                  className="btn-ghost text-xs"
                  title="Desfaz o aporte do mês deste bucket"
                >
                  <Undo2 size={14} /> Desmarcar
                </button>
              </>
            ) : (
              <button onClick={() => goTo('gastos')} className="btn-secondary text-sm">
                Marcar em Gastos mensais › Aportes do mês
              </button>
            )}
          </div>
        </section>
      </div>

      {(showNet || isTreasury) && (
        <NetYieldCard
          position={position}
          real={real}
          market={mtm}
          bond={isTreasury && !isSelicBond ? bucket.bond || null : undefined}
          selicBond={isSelicBond}
          onBond={() => setModal('bond')}
        />
      )}

      <section className="space-y-3">
        <h3 className="font-bold">Lançamentos</h3>
        {allEvents.length > 0 && list.controls}
        {!allEvents.length && <Empty>Nenhum lançamento ainda neste bucket.</Empty>}
        {allEvents.length > 0 && !grouped.length && <Empty>Nada encontrado com esse filtro.</Empty>}
        {grouped.map(g => (
          <article key={g.month} className="card p-4">
            <strong>{monthLabel(g.month)}</strong>
            <ul className="mt-2 divide-y divide-line">
              {g.items.map((e, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <span className={`chip mr-2 ${typeCls[e.type] || ''}`}>{TYPE_LABEL[e.type]}</span>
                    <span className="text-xs text-muted">
                      {e.type === 'mensal' ? monthLabel(e.month) : dateLabel(e.date)}
                      {e.note ? ` · ${e.note}` : ''}
                    </span>
                  </div>
                  <span className="flex items-center gap-1">
                    <strong className={e.amount >= 0 ? 'text-good' : 'text-bad'}>
                      {e.amount >= 0 ? '+' : ''}
                      {brl(e.amount)}
                    </strong>
                    {(e.ref?.id || (e.ref?.table === 'records' && e.ref.month === month)) && (
                      <button
                        type="button"
                        onClick={() => quick.remove(e)}
                        className="btn-ghost px-2 py-1 text-xs"
                        title="Apagar este lançamento (dá para desfazer em seguida)"
                        aria-label={`Desfazer lançamento de ${brl(Math.abs(e.amount))} em ${e.type === 'mensal' ? monthLabel(e.month) : dateLabel(e.date)}`}
                      >
                        <Undo2 size={14} /> Desfazer
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
        {allEvents.length > 0 && list.pager}
      </section>

      <Modal open={!!modal} title={titles[String(modal).startsWith('quick') ? 'quick' : modal]} subtitle={bucket.name} onClose={close} wide={modal === 'edit'}>
        {modal === 'extra' && (
          <ExtraForm
            bucket={bucket}
            extras={extras}
            onCancel={close}
            onDelete={e =>
              run(() => data.deleteExtraContribution(e.id), 'Aporte avulso excluído.', {
                action: { label: 'Desfazer', onClick: () => data.restore('extras', e) }
              })
            }
            onSave={f => done(() => data.addExtraContribution({ ...f, bucket_id: bucket.id }), 'Aporte avulso registrado.')}
          />
        )}
        {modal === 'withdraw' && (
          <WithdrawalForm
            bucket={bucket}
            categories={withdrawalCategories(withdrawals)}
            onCancel={close}
            onSave={f => done(() => data.addWithdrawal(f), 'Saque/gasto registrado.')}
          />
        )}
        {String(modal).startsWith('quick') && (
          <QuickMoveForm
            bucket={bucket}
            balance={bal.balance}
            initial={modal === 'quick-saque' ? 'saque' : 'aporte'}
            categories={withdrawalCategories(withdrawals)}
            onCancel={close}
            onSave={async f => {
              if (await quick.save(f, bucket.name)) close();
            }}
          />
        )}
        {modal === 'bank' && (
          <BankCheckForm
            bucket={bucket}
            history={bucket.bank_checks || []}
            balanceAt={date => bucketBalance(bucket, records, extras, withdrawals, date).balance}
            onCancel={close}
            onSave={c =>
              done(
                async () => {
                  const adj = c.adjust ? adjustmentFor(bucket, c, c.date) : null;
                  if (adj?.type === 'extra') await data.addExtraContribution(adj.record);
                  if (adj?.type === 'withdrawal') await data.addWithdrawal(adj.record);
                  await data.updateBucket(bucket.id, {
                    bank_checks: withCheck(bucket, { date: c.date, bank: c.bank, app: c.app, diff: c.diff, status: c.status, adjusted: !!adj })
                  });
                },
                c.adjust ? 'Conferido e ajustado: o app agora bate com o banco.' : 'Conferência registrada.'
              )
            }
          />
        )}
        {modal === 'bond' && (
          <BondForm bucket={bucket} onCancel={close} onSave={f => done(() => data.updateBucket(bucket.id, { bond: f }), 'Dados do título salvos.')} />
        )}
        {modal === 'rate' && <RateForm bucket={bucket} onCancel={close} onSave={f => done(() => data.updateRate(bucket.id, f), 'Taxa atualizada.')} />}
        {modal === 'dollar' && (
          <DollarRateForm
            currentRate={bucket.current_dollar_rate}
            onCancel={close}
            onSave={r => done(() => data.updateDollarRate(bucket.id, r), 'Cotação atualizada.')}
          />
        )}
        {modal === 'edit' && (
          <BucketForm
            bucket={bucket}
            allowPercentage
            onCancel={close}
            onSave={f =>
              done(
                () =>
                  data.updateBucket(bucket.id, {
                    name: f.name,
                    icon: f.icon,
                    color: f.color,
                    category: f.category,
                    percentage: Number(f.percentage),
                    rate_type: f.rate_type,
                    base_rate: Number(f.base_rate),
                    management_fee: Number(f.management_fee),
                    cdi_percentage: Number(f.cdi_percentage),
                    day_count: f.day_count || '',
                    tax: f.tax || ''
                  }),
                'Bucket atualizado.'
              )
            }
          />
        )}
      </Modal>
    </div>
  );
}

const Tile = ({ label, value, cls = '' }) => (
  <div className="tile flex flex-col gap-0.5">
    <span className="text-xs text-muted">{label}</span>
    <span className={`num font-bold ${cls}`}>{value}</span>
  </div>
);
