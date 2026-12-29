// Calendário de proventos: 3 meses que passaram (recebido) e os próximos 12 (previsto), por mês
// em que o dinheiro cai. As contas estão em lib/proventos.js.
import { useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { proventosCalendar } from '@/lib/proventos';
import { brl } from '@/lib/finance';

const BAR_PX = 104; // altura da barra mais alta
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const label = m => `${MONTHS[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const STATUS = {
  recebido: { text: 'recebido', cls: 'bg-good/15 text-good' },
  garantido: { text: 'garantido', cls: 'bg-info/15 text-info' },
  previsto: { text: 'previsto', cls: 'bg-surface2 text-muted' }
};

export default function ProventosCalendar({ stocks, quotes }) {
  const months = useMemo(() => proventosCalendar(stocks, quotes), [stocks, quotes]);
  const [sel, setSel] = useState(() => months.find(m => m.current)?.month);
  if (!months.some(m => m.total > 0)) return null;
  const max = Math.max(...months.map(m => m.total), 0.01);
  const chosen = months.find(m => m.month === sel) || months.find(m => m.current);
  const next12 = months.filter(m => !m.past).reduce((s, m) => s + m.total, 0);

  return (
    <section className="card rise flex flex-col gap-3.5 rounded-[20px] p-[22px]" aria-label="Calendário de proventos">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 text-[15px] font-bold">
          <CalendarDays size={16} className="text-accent" /> Calendário de proventos
        </span>
        <span className="text-[13px] text-muted">
          Próximos 12 meses: <strong className="num text-ink">~{brl(next12)}</strong>
        </span>
      </div>
      <div className="flex h-40 items-end gap-1.5 overflow-x-auto pb-1">
        {months.map(m => {
          const recH = (m.received / max) * BAR_PX;
          const expH = (m.expected / max) * BAR_PX;
          return (
            <button
              key={m.month}
              type="button"
              onClick={() => setSel(m.month)}
              aria-pressed={chosen?.month === m.month}
              title={`${label(m.month)}: ${brl(m.total)}`}
              className={`flex h-full min-w-[34px] flex-1 flex-col items-center justify-end gap-0.5 rounded-lg px-0.5 pt-1 transition ${chosen?.month === m.month ? 'bg-accent/10' : 'hover:bg-surface2'}`}
            >
              <span className="num text-[9.5px] text-muted">{m.total > 0 ? Math.round(m.total).toLocaleString('pt-BR') : ''}</span>
              <div className="flex w-full max-w-[30px] flex-col justify-end">
                {m.expected > 0 && (
                  <div className="w-full rounded-t-md border border-dashed border-emerald-400/70 bg-emerald-400/15" style={{ height: Math.max(4, expH) }} />
                )}
                {m.received > 0 && (
                  <div
                    className={`w-full bg-gradient-to-t from-emerald-700 to-emerald-400 ${m.expected > 0 ? '' : 'rounded-t-md'}`}
                    style={{ height: Math.max(4, recH) }}
                  />
                )}
              </div>
              <span className={`text-[10.5px] ${m.current ? 'font-bold text-accent' : 'text-faint'}`}>{label(m.month)}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3 text-[11.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> recebido ou garantido (data ex já passou)
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm border border-dashed border-emerald-400 bg-emerald-400/15" /> previsto
        </span>
      </div>
      {chosen && (
        <div className="rounded-xl border border-line bg-surface2/60 p-3">
          <p className="mb-2 text-sm font-semibold">
            {label(chosen.month)} · <span className="num">{brl(chosen.total)}</span>
          </p>
          {chosen.items.length ? (
            <ul className="space-y-1.5 text-[13px]">
              {chosen.items.map((it, i) => (
                <li key={`${it.ticker}-${i}`} className="flex flex-wrap items-center gap-2">
                  <i className="h-2.5 w-2.5 rounded-full" style={{ background: it.color }} />
                  <strong className="w-16">{it.ticker}</strong>
                  <span className="num font-semibold">{brl(it.value)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS[it.status].cls}`}>{STATUS[it.status].text}</span>
                  <span className="text-faint">{it.basis}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">Nenhum provento previsto neste mês.</p>
          )}
        </div>
      )}
      <p className="text-[11.5px] text-faint">
        Previsto = cotas de hoje × o que o ativo pagou no mesmo mês do ano passado (ou a média de 12 meses nos meses marcados no calendário do ativo). FII com
        data ex até o dia 20 cai no mesmo mês (depois disso, no seguinte); ação aparece no mês da data ex. Compra feita na própria data ex não recebe. Valores
        brutos e estimados: o provento muda todo mês.
      </p>
    </section>
  );
}
