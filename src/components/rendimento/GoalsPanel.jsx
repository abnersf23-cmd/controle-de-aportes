// Painel de metas: R$ 10 mil, 100 mil, 500 mil e 1 milhão, com o patrimônio LÍQUIDO de hoje,
// quanto falta e a data prevista (no valor de nota e no poder de compra de hoje).
import { Flag, Trophy } from 'lucide-react';
import { brl, pct } from '@/lib/finance';
import { Segmented } from '@/components/ui/Bits';
import { GOAL_BASES } from '@/lib/goals';

const monthYear = d => (d ? d.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '') : '—');
const short = v => (v >= 1000000 ? `R$ ${v / 1000000} milhão` : `R$ ${(v / 1000).toLocaleString('pt-BR')} mil`);
const span = m => {
  if (m == null) return 'mais de 50 anos';
  const y = Math.floor(m / 12);
  const r = m % 12;
  return [y && `${y} ${y === 1 ? 'ano' : 'anos'}`, r && `${r} ${r === 1 ? 'mês' : 'meses'}`].filter(Boolean).join(' e ') || 'este mês';
};

export default function GoalsPanel({ portfolio, panel, basis = panel.basis, onBasis }) {
  const liquido = basis === 'liquido';
  const next = panel.rows.find(r => !r.reached);
  return (
    <section className="card rise flex flex-col gap-4 p-6" aria-label="Painel de metas">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="flex items-center gap-2 text-[15px] font-bold">
            <Trophy size={17} className="text-accent" /> Painel de metas
          </span>
          <span className="text-xs text-muted">
            {liquido
              ? 'Líquido = o que sobraria resgatando tudo hoje, já sem IR e IOF.'
              : 'Bruto = o patrimônio investido do menu (FIIs e Ações pela cotação).'}{' '}
            Vale para todas as metas do app.
          </span>
          {onBasis && (
            <div className="mt-2">
              <Segmented value={basis} onChange={onBasis} options={Object.entries(GOAL_BASES).map(([value, label]) => ({ value, label }))} />
            </div>
          )}
        </div>
        <div className="text-right">
          <span className="num block text-[28px] font-extrabold leading-none">{brl(panel.current)}</span>
          <span className="text-xs text-muted">
            bruto {brl(portfolio.gross)} · líquido {brl(portfolio.net)} · imposto estimado {brl(portfolio.tax)}
          </span>
        </div>
      </div>
      <ul className="flex flex-col gap-3">
        {panel.rows.map(r => (
          <li key={r.target} className={`rounded-xl border p-3.5 ${r === next ? 'border-accent/40 bg-accent/5' : 'border-line'}`}>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold">
                <Flag size={14} className={r.reached ? 'text-good' : r === next ? 'text-accent' : 'text-faint'} /> {short(r.target)}
                {r === next && <span className="chip bg-accent/10 text-accent">próxima</span>}
              </span>
              <span className="num text-sm text-muted">{r.reached ? 'alcançada' : `faltam ${brl(r.missing)}`}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted/10">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(r.progress, r.progress > 0 ? 1 : 0)}%` }} />
            </div>
            {!r.reached && (
              <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-muted">
                <span className="num">{r.progress.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do caminho</span>
                <span>
                  chega em <strong className="text-ink">{monthYear(r.date)}</strong> ({span(r.months)}) · em dinheiro de hoje: {monthYear(r.dateReal)}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-faint">
        Simulação: aporte de {brl(panel.monthly)} por mês em investimentos (seu plano, sem a parte que fica na conta corrente) rendendo{' '}
        {liquido
          ? `${pct(panel.rate)} a.a. líquido (${pct(panel.grossRate)} bruto, média do plano de aporte, menos 15% de IR)`
          : `${pct(panel.rate)} a.a. bruto (média do plano de aporte)`}
        . "Em dinheiro de hoje" desconta inflação de {pct(panel.inflation)} a.a. (IPCA 12 meses) e supõe aporte corrigido pela inflação.
      </p>
    </section>
  );
}
