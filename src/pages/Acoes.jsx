import { useMemo, useState } from 'react';
import { HandCoins, LayoutGrid, List, Minus, Pencil, Plus, RefreshCw, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Empty, PageHeader, Stat } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/Confirm';
import StockTradeForm from '@/components/forms/StockTradeForm';
import StockForm from '@/components/forms/StockForm';
import ProventoForm from '@/components/forms/ProventoForm';
import { receiveProvento, undoProvento } from '@/db/proventos';
import { dividendYield } from '@/lib/stocks';
import { payMonth } from '@/lib/proventos';
import Pager from '@/components/ui/Pager';
import ProventosCalendar from '@/components/proventos/ProventosCalendar';
import PassiveGoalCard from '@/components/proventos/PassiveGoalCard';
import { paginate } from '@/lib/account';
import {
  brl,
  dateLabel,
  pct,
  round,
  stockAveragePrice,
  stockDividendsReceived,
  stockInvested,
  stockMarketValue,
  stockQuantity,
  stockCost
} from '@/lib/finance';

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const fmtPct = v => `${v >= 0 ? '+' : ''}${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

function AssetCard({ stock, quote, onTrade, onEdit, onDeleteOp, onRemove }) {
  const qty = stockQuantity(stock),
    invested = stockInvested(stock),
    market = stockMarketValue(stock, quote);
  const profit = market != null ? round(market - invested) : null;
  const profitPct = profit != null && invested > 0 ? round((profit / invested) * 100) : null;
  const dividends = quote?.dividends ? stockDividendsReceived(stock, quote.dividends) : null;
  const dy = dividendYield(stock, quote);
  const months = [...(stock.dividend_months || [])].sort((a, b) => a - b);
  const cur = new Date().getMonth() + 1;
  const next = months.find(m => m >= cur) ?? months[0];
  const ops = [...(stock.contributions || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const [showOps, setShowOps] = useState(false);
  const [opsPage, setOpsPage] = useState(1);
  const opsInfo = paginate(ops, opsPage, 5);
  return (
    <article className="card lift group space-y-3 p-4 hover:border-[color:var(--c)]" style={{ '--c': `${stock.color}99` }}>
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <i className="h-9 w-1.5 rounded-full transition-all duration-200 group-hover:w-2" style={{ backgroundColor: stock.color }} />
          <div>
            <strong className="text-lg">{stock.ticker}</strong>
            <p className="text-xs text-muted">{stock.name || (stock.type === 'fii' ? 'Fundo imobiliário' : 'Ação')}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <span className="chip bg-surface2 text-muted">{stock.type === 'fii' ? 'FII' : 'Ação'}</span>
          <button onClick={onEdit} className="btn-ghost p-1.5" aria-label="Editar ativo">
            <Pencil size={15} />
          </button>
          {!ops.length && (
            <button onClick={onRemove} className="btn-ghost p-1.5 hover:text-bad" aria-label="Remover ativo">
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="text-2xl font-bold">{quote?.price != null ? brl(quote.price) : '—'}</span>
        <span className="text-xs text-faint">cotação</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-surface2 p-2.5">
          <dt className="text-xs text-muted">Quantidade</dt>
          <dd className="font-semibold">{qty.toLocaleString('pt-BR')}</dd>
        </div>
        <div className="rounded-xl bg-surface2 p-2.5">
          <dt className="text-xs text-muted">Preço médio</dt>
          <dd className="font-semibold">{qty > 0 ? brl(stockAveragePrice(stock)) : '—'}</dd>
        </div>
        <div className="rounded-xl bg-surface2 p-2.5">
          <dt className="text-xs text-muted">Custo</dt>
          <dd className="font-semibold">{brl(invested)}</dd>
        </div>
        <div className="rounded-xl bg-surface2 p-2.5">
          <dt className="text-xs text-muted">Valor de mercado</dt>
          <dd className="font-semibold">{market != null ? brl(market) : '—'}</dd>
        </div>
      </dl>
      {profit != null && qty > 0 && (
        <div className="flex justify-between text-sm">
          <span className="text-muted">Resultado</span>
          <strong className={`flex items-center gap-1 ${profit >= 0 ? 'text-good' : 'text-bad'}`}>
            {profit >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            {brl(profit)}
            {profitPct != null && ` (${fmtPct(profitPct)})`}
          </strong>
        </div>
      )}
      <div className="flex justify-between text-sm">
        <span className="text-muted">Dividendos recebidos</span>
        <strong className={dividends > 0 ? 'text-good' : 'text-faint'}>{dividends > 0 ? brl(dividends) : '—'}</strong>
      </div>
      {(dy.dy != null || dy.yoc != null) && (
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-good/10 p-2.5" title="Proventos dos últimos 12 meses ÷ cotação de hoje">
            <p className="text-xs text-muted">Dividend yield (12m)</p>
            <p className="font-semibold text-good">{dy.dy != null ? pct(dy.dy) : '—'}</p>
          </div>
          <div className="rounded-xl bg-good/10 p-2.5" title="Proventos dos últimos 12 meses ÷ seu preço médio">
            <p className="text-xs text-muted">Sobre o que você pagou</p>
            <p className="font-semibold text-good">{dy.yoc != null ? pct(dy.yoc) : '—'}</p>
          </div>
        </div>
      )}
      {next && (
        <p className="text-xs text-muted">
          Próximo pagamento: <strong className="text-ink">{MONTHS[next - 1]}</strong>
          {dy.monthlyNow != null && <> · cerca de {brl(dy.monthlyNow)} por mês</>}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => onTrade('buy')} className="btn-primary py-2">
          <Plus size={16} /> Comprar
        </button>
        <button onClick={() => onTrade('sell')} disabled={qty <= 0} className="btn-secondary py-2">
          <Minus size={16} /> Vender
        </button>
      </div>
      {ops.length > 0 && (
        <div>
          <button onClick={() => setShowOps(v => !v)} className="text-xs font-semibold text-accent">
            {showOps ? 'Ocultar' : 'Ver'} {ops.length} {ops.length === 1 ? 'operação' : 'operações'}
          </button>
          {showOps && (
            <div className="mt-2 space-y-1.5">
              {opsInfo.items.map(c => {
                const sold = c.kind === 'sell';
                return (
                  <div key={c.id} className="flex items-center gap-2 rounded-lg bg-surface2 px-2.5 py-1.5 text-xs">
                    <span className={`font-semibold ${sold ? 'text-bad' : ''}`}>
                      {sold ? 'Venda' : 'Compra'} {brl(c.amount)}
                    </span>
                    {c.quantity ? <span className="text-muted">{Number(c.quantity).toLocaleString('pt-BR')} un.</span> : null}
                    <span className="text-faint">{dateLabel(c.date)}</span>
                    <button onClick={() => onDeleteOp(c)} className="ml-auto text-faint hover:text-bad" aria-label="Excluir operação">
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
              {opsInfo.pages > 1 && <Pager info={opsInfo} onPage={setOpsPage} label={`Páginas das operações de ${stock.ticker}`} prevLabel="‹" nextLabel="›" />}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default function Acoes({ data }) {
  const { stocks, quotes, quotesLoading, quotesUpdatedAt } = data;
  // Ativos cadastrados que nunca tiveram nenhuma operação.
  const empties = stocks.filter(s => !(s.contributions || []).length);
  const run = useAction(),
    confirm = useConfirm();
  const [modal, setModal] = useState(null);
  const close = () => setModal(null);
  const done = async (fn, msg) => {
    if (await run(fn, msg)) close();
  };

  // Investido = custo médio das cotas que você tem (o mesmo que os cards de cada ativo mostram).
  // Ativo com cotas e sem cotação entra no mercado pelo custo, para não virar um prejuízo que não existe.
  const invested = stockCost(stocks);
  const missingQuotes = stocks.filter(st => stockQuantity(st) > 0 && stockMarketValue(st, quotes[st.ticker]) == null).length;
  const market = round(stocks.reduce((s, st) => s + (stockMarketValue(st, quotes[st.ticker]) ?? stockInvested(st)), 0));
  const dividends = round(stocks.reduce((s, st) => s + (quotes[st.ticker]?.dividends ? stockDividendsReceived(st, quotes[st.ticker].dividends) : 0), 0));
  const monthlyIncome = round(stocks.reduce((s, st) => s + (dividendYield(st, quotes[st.ticker]).monthlyNow || 0), 0));
  const hasQuotes = stocks.some(st => stockMarketValue(st, quotes[st.ticker]) != null);
  const profit = round(market - invested);
  const refresh = () =>
    run(async () => {
      const r = await data.refreshQuotes();
      if (r && !r.ok) throw new Error('Não consegui buscar as cotações. Verifique a internet; os últimos valores salvos continuam valendo.');
    }, 'Cotações atualizadas.');
  const deleteOp = (stock, op) =>
    run(() => data.deleteStockContribution(stock.id, op.id), 'Operação excluída.', {
      action: { label: 'Desfazer', onClick: () => data.restoreStockContribution(stock.id, op) }
    });
  const [view, setViewState] = useState(() => {
    try {
      return localStorage.getItem('acoes-vista') === 'cartoes' ? 'cartoes' : 'tabela';
    } catch {
      return 'tabela';
    }
  });
  const setView = v => {
    setViewState(v);
    try {
      localStorage.setItem('acoes-vista', v);
    } catch {
      /* sem localStorage */
    }
  };
  const perMonth = useMemo(() => dividendsByMonth(stocks, quotes), [stocks, quotes]);
  const owned = [...stocks].sort((a, b) => stockQuantity(b) - stockQuantity(a));

  return (
    <div className="space-y-5">
      <PageHeader title="FIIs e Ações" subtitle="Compras, vendas, cotações e dividendos. Tudo entra no total aportado.">
        <button onClick={refresh} disabled={quotesLoading} className="btn-secondary">
          <RefreshCw size={16} className={quotesLoading ? 'animate-spin' : ''} /> Atualizar cotações
        </button>
        <button onClick={() => setModal({ kind: 'provento' })} disabled={!stocks.some(st => stockQuantity(st) > 0)} className="btn-secondary">
          <HandCoins size={16} /> Recebi provento
        </button>
        <button onClick={() => setModal({ kind: 'trade', mode: 'buy' })} disabled={!stocks.length} className="btn-primary">
          <Plus size={16} /> Registrar compra
        </button>
      </PageHeader>
      <p className="-mt-3 text-xs text-faint">
        {quotesLoading
          ? 'Buscando cotações…'
          : quotesUpdatedAt
            ? `Cotações de ${new Date(quotesUpdatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · atualiza a cada 5 min`
            : 'Sem cotações ainda.'}
      </p>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Investido (custo das cotas)" value={brl(invested)} />
        <Stat
          label="Valor de mercado"
          value={hasQuotes ? brl(market) : quotesLoading ? '…' : '—'}
          hint={
            !hasQuotes
              ? 'sem cotações'
              : missingQuotes
                ? `${missingQuotes} ${missingQuotes === 1 ? 'ativo sem cotação entra' : 'ativos sem cotação entram'} pelo custo`
                : undefined
          }
        />
        <Stat label="Dividendos recebidos" value={brl(dividends)} tone="good" hint={monthlyIncome > 0 ? `renda de ~${brl(monthlyIncome)}/mês` : undefined} />
        <Stat
          label="Resultado"
          value={hasQuotes ? `${brl(profit)}${invested > 0 ? ` (${fmtPct(round((profit / invested) * 100))})` : ''}` : '—'}
          tone={!hasQuotes ? 'ink' : profit >= 0 ? 'good' : 'bad'}
        />
      </section>

      {empties.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface2 p-3 text-sm text-muted">
          <span className="flex-1">
            {empties.map(s => s.ticker).join(', ')} {empties.length > 1 ? 'estão cadastrados' : 'está cadastrado'} sem nenhuma compra. Não muda nenhum total, só
            ocupa espaço na lista.
          </span>
          <button
            className="btn-ghost py-1.5 text-xs hover:text-bad"
            onClick={async () => {
              if (
                await confirm(`Remover ${empties.map(s => s.ticker).join(', ')}?`, {
                  message: 'Eles não têm nenhuma operação. Você pode cadastrar de novo quando comprar.'
                })
              )
                run(
                  async () => {
                    for (const s of empties) await data.removeStock(s);
                  },
                  empties.length > 1 ? 'Ativos sem operação removidos.' : 'Ativo removido.'
                );
            }}
          >
            Remover {empties.length > 1 ? 'todos' : ''}
          </button>
        </div>
      )}

      {!stocks.length ? (
        <Empty>
          Nenhum ativo ainda.{' '}
          <button className="font-semibold text-accent" onClick={() => setModal({ kind: 'new' })}>
            Adicionar o primeiro
          </button>
        </Empty>
      ) : view === 'tabela' ? (
        <AssetTable
          stocks={owned}
          quotes={quotes}
          onView={() => setView('cartoes')}
          onTrade={(mode, st) => setModal({ kind: 'trade', mode, stock: st })}
          onEdit={st => setModal({ kind: 'edit', stock: st })}
          onAdd={() => setModal({ kind: 'new' })}
        />
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => setView('tabela')}
              className="min-h-[40px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink"
            >
              <List size={15} className="mr-1 inline" /> Ver como tabela
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {owned.map(s => (
              <AssetCard
                key={s.id}
                stock={s}
                quote={quotes[s.ticker]}
                onTrade={mode => setModal({ kind: 'trade', mode, stock: s })}
                onEdit={() => setModal({ kind: 'edit', stock: s })}
                onDeleteOp={op => deleteOp(s, op)}
                onRemove={async () => {
                  if (await confirm(`Remover ${s.ticker}?`)) run(() => data.removeStock(s), 'Ativo removido.');
                }}
              />
            ))}
            <button
              onClick={() => setModal({ kind: 'new' })}
              className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-semibold text-muted transition hover:border-accent hover:text-accent"
            >
              <Plus /> Adicionar ativo
            </button>
          </div>
        </div>
      )}

      {stocks.length > 0 && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <ProventosCalendar stocks={stocks} quotes={quotes} />
          <PassiveGoalCard data={data} />
        </div>
      )}

      {perMonth.some(m => m.value > 0) && <DividendBars months={perMonth} />}

      {stocks.length > 0 && (
        <section className="card p-5">
          <h3 className="font-bold">Meses de pagamento de cada ativo</h3>
          <p className="text-sm text-muted">Meses em que cada ativo costuma pagar proventos (você marca ao editar o ativo).</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr>
                  <th className="p-2 text-left text-muted">Ativo</th>
                  {MONTHS.map((m, i) => (
                    <th key={m} className={`p-2 text-center ${i + 1 === new Date().getMonth() + 1 ? 'text-accent' : 'text-muted'}`}>
                      {m}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stocks.map(s => (
                  <tr key={s.id} className="border-t border-line">
                    <td className="whitespace-nowrap p-2 font-semibold">
                      <span className="inline-flex items-center gap-2">
                        <i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                        {s.ticker}
                      </span>
                    </td>
                    {MONTHS.map((m, i) => (
                      <td key={m} className="p-2 text-center">
                        {(s.dividend_months || []).includes(i + 1) ? (
                          <span className="inline-block h-6 w-6 rounded-md bg-good/20 font-bold leading-6 text-good">✓</span>
                        ) : (
                          <span className="text-faint">–</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal
        open={!!modal}
        onClose={close}
        title={
          modal?.kind === 'trade'
            ? modal.mode === 'sell'
              ? 'Registrar venda'
              : 'Registrar compra'
            : modal?.kind === 'edit'
              ? `Editar ${modal.stock.ticker}`
              : modal?.kind === 'provento'
                ? 'Recebi provento'
                : 'Adicionar ativo'
        }
        subtitle={modal?.stock?.ticker && modal?.kind === 'trade' ? modal.stock.ticker : undefined}
      >
        {modal?.kind === 'trade' && (
          <StockTradeForm
            stocks={stocks}
            stock={modal.stock}
            quotes={quotes}
            mode={modal.mode}
            onCancel={close}
            onSave={f =>
              done(
                () => (modal.mode === 'sell' ? data.sellStock(f) : data.addStockContribution(f)),
                modal.mode === 'sell' ? 'Venda registrada.' : 'Compra registrada.'
              )
            }
          />
        )}
        {modal?.kind === 'provento' && (
          <ProventoForm
            stocks={stocks}
            stock={modal.stock}
            quotes={quotes}
            onCancel={close}
            onSave={async f => {
              let res = null;
              const ok = await run(
                async () => {
                  res = await receiveProvento(f);
                },
                'Provento lançado.',
                { action: { label: 'Desfazer', onClick: () => res && undoProvento(res.stock.id, res.entry.id) } }
              );
              if (ok) close();
            }}
          />
        )}
        {modal?.kind === 'new' && <StockForm onCancel={close} onSave={f => done(() => data.addStock(f), `${f.ticker} adicionado.`)} />}
        {modal?.kind === 'edit' && (
          <StockForm
            stock={modal.stock}
            onCancel={close}
            onSave={f =>
              done(
                () => data.updateStock(modal.stock.id, { name: f.name, type: f.type, color: f.color, dividend_months: f.dividend_months }),
                'Ativo atualizado.'
              )
            }
          />
        )}
      </Modal>
    </div>
  );
}

// Proventos recebidos em cada um dos últimos 12 meses (cotas que você tinha na data × valor por cota).
function dividendsByMonth(stocks, quotes) {
  const now = new Date();
  const keys = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  return keys.map(k => ({
    month: k,
    value: round(
      stocks.reduce((sum, st) => {
        // Mês em que o dinheiro caiu (mesma regra do calendário de proventos), não o da data ex.
        const evs = (quotes[st.ticker]?.dividends || []).filter(ev => payMonth(st, ev.date) === k);
        return sum + (evs.length ? stockDividendsReceived(st, evs) : 0);
      }, 0)
    )
  }));
}

function DividendBars({ months }) {
  const max = Math.max(...months.map(m => m.value), 0.01);
  return (
    <section className="card rise flex flex-col gap-3 rounded-[20px] p-[22px]">
      <span className="text-[15px] font-bold">Proventos recebidos por mês</span>
      <div className="flex h-44 items-end gap-2">
        {months.map(m => (
          <div
            key={m.month}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            title={`${MONTHS[Number(m.month.slice(5)) - 1]}: ${brl(m.value)}`}
          >
            <span className="num text-[10px] text-muted">{m.value > 0 ? brl(m.value).replace('R$', '').trim() : ''}</span>
            <div
              className="w-full max-w-[36px] rounded-t-md bg-gradient-to-t from-emerald-700 to-emerald-400"
              style={{ height: `${(m.value / max) * 75}%`, minHeight: m.value > 0 ? 3 : 0 }}
            />
            <span className="text-[11px] text-faint">{MONTHS[Number(m.month.slice(5)) - 1].toLowerCase()}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// "Seus ativos" em tabela (layout da prévia): ativo, cotas, preço médio, preço atual e resultado.
function AssetTable({ stocks, quotes, onView, onTrade, onEdit, onAdd }) {
  return (
    <section className="card rise flex flex-col gap-3 rounded-[20px] p-[22px]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[15px] font-bold">Seus ativos</span>
        <span className="flex gap-2">
          <button onClick={onView} className="min-h-[36px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink">
            <LayoutGrid size={14} className="mr-1 inline" /> Ver em cartões
          </button>
          <button onClick={onAdd} className="min-h-[36px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink">
            <Plus size={14} className="mr-1 inline" /> Adicionar ativo
          </button>
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13px]">
          <thead>
            <tr className="text-left text-xs text-faint">
              <th className="px-2 py-2 font-semibold">Ativo</th>
              <th className="px-2 py-2 text-right font-semibold">Cotas</th>
              <th className="px-2 py-2 text-right font-semibold">Preço médio</th>
              <th className="px-2 py-2 text-right font-semibold">Preço atual</th>
              <th className="px-2 py-2 text-right font-semibold">Resultado</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {stocks.map(st => {
              const q = stockQuantity(st);
              const price = quotes[st.ticker]?.price;
              const market = stockMarketValue(st, quotes[st.ticker]);
              const cost = stockInvested(st);
              const res = market != null ? round(market - cost) : null;
              return (
                <tr key={st.id} className="border-t border-line hover:bg-muted/10">
                  <td className="px-2 py-2.5">
                    <button onClick={() => onEdit(st)} className="flex items-center gap-2.5 text-left">
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-[11px] font-bold text-white"
                        style={{ background: st.color || '#64748B' }}
                      >
                        {st.ticker.slice(0, 2)}
                      </span>
                      <span className="flex flex-col">
                        <span className="font-semibold">{st.ticker}</span>
                        <span className="text-xs text-faint">{st.type === 'acao' ? 'Ação' : st.type === 'fii' ? 'FII' : st.name || ''}</span>
                      </span>
                    </button>
                  </td>
                  <td className="num px-2 text-right">{q}</td>
                  <td className="num px-2 text-right">{q > 0 ? brl(stockAveragePrice(st)) : '—'}</td>
                  <td className="num px-2 text-right">{price != null ? brl(price) : '—'}</td>
                  <td className={`num px-2 text-right font-semibold ${res == null ? 'text-faint' : res >= 0 ? 'text-accent' : 'text-bad'}`}>
                    {res == null || !q ? '—' : `${res >= 0 ? '+' : '−'}${brl(Math.abs(res))} (${fmtPct(cost > 0 ? round((res / cost) * 100) : 0)})`}
                  </td>
                  <td className="px-2 text-right">
                    <span className="inline-flex gap-1.5">
                      <button
                        onClick={() => onTrade('buy', st)}
                        className="min-h-[34px] rounded-lg bg-emerald-500 px-3 text-xs font-bold text-emerald-950 hover:bg-emerald-400"
                      >
                        Comprar
                      </button>
                      <button
                        onClick={() => onTrade('sell', st)}
                        disabled={!q}
                        className="min-h-[34px] rounded-lg border border-line px-3 text-xs font-semibold disabled:opacity-40"
                      >
                        Vender
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
