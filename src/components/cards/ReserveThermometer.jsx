// Termômetro da reserva de emergência: quantos meses de gastos a reserva cobre, com faixas
// Perigo (< 1 mês), Atenção (1 a 3), Quase lá (3 até a meta) e Protegido (meta atingida).
// Os números vêm de lib/reserve.js (os mesmos do card da reserva e do Cifra).
import { ShieldCheck } from 'lucide-react';
import { GLOW, useGlow } from '@/components/cifra/CifraContext';
import { brl } from '@/lib/finance';

const COLOR = { bad: '#f43f5e', warn: '#f59e0b', info: '#38bdf8', good: '#10b981' };
const CHIP = { bad: 'bg-bad/15 text-bad', warn: 'bg-amber-500/15 text-amber-500', info: 'bg-info/15 text-info', good: 'bg-good/15 text-good' };
const num = v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export default function ReserveThermometer({ summary: r, onOpen, bare = false }) {
  const glow = useGlow('reserva');
  if (!r) return null;
  const scale = Math.max(r.months, 1);
  const fill = r.average > 0 ? Math.min(100, (r.covered / scale) * 100) : 0;
  const lv = r.level;
  const color = COLOR[lv.tone];
  const marks = [1, 3].filter(m => m < scale).map(m => ({ m, at: (m / scale) * 100 }));
  const Wrap = onOpen ? 'button' : 'div';

  const body = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[15px] font-bold">
          <ShieldCheck size={16} style={{ color }} /> Termômetro da reserva
        </span>
        <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${CHIP[lv.tone]}`}>{lv.label}</span>
      </div>
      {!r.average ? (
        <p className="text-[13px] text-muted">Preencha as contas em Gastos mensais para eu medir quantos meses a reserva cobre.</p>
      ) : (
        <>
          <div className="flex items-center gap-0" aria-hidden="true">
            <span
              className="relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full"
              style={{ background: color, boxShadow: `0 0 18px ${color}66` }}
            >
              <span className="h-3 w-3 rounded-full bg-white/70" />
            </span>
            <span className="relative -ml-2 h-4 flex-1 overflow-hidden rounded-r-full border border-line bg-surface2">
              <span
                className="bar-fill absolute inset-y-0 left-0 rounded-r-full transition-[width] duration-700"
                style={{ width: `${fill}%`, background: `linear-gradient(90deg, ${color}cc, ${color})` }}
              />
              {marks.map(x => (
                <span key={x.m} className="absolute inset-y-0 w-px bg-ink/25" style={{ left: `${x.at}%` }} />
              ))}
            </span>
          </div>
          <div className="relative -mt-1 h-4 text-[10.5px] text-faint" aria-hidden="true">
            {marks.map(x => (
              <span key={x.m} className="absolute -translate-x-1/2" style={{ left: `calc(28px + (100% - 28px) * ${x.at / 100})` }}>
                {x.m} {x.m === 1 ? 'mês' : 'meses'}
              </span>
            ))}
            <span className="absolute right-0">meta {r.months}</span>
          </div>
          <p className="text-[13px] text-muted">
            <strong className="num text-ink">{brl(r.balance)}</strong> cobrem <strong className="text-ink">{num(r.covered)}</strong>{' '}
            {r.covered === 1 ? 'mês' : 'meses'} de gastos (média {brl(r.average)}/mês).{' '}
            {r.missing > 0 ? (
              <>
                Faltam <strong className="num text-ink">{brl(r.missing)}</strong>
                {r.monthsToGoal ? ` · ~${r.monthsToGoal} ${r.monthsToGoal === 1 ? 'mês' : 'meses'} no ritmo do plano` : ''}.
              </>
            ) : (
              'Meta atingida. 🎉'
            )}
          </p>
        </>
      )}
    </>
  );
  if (bare) return <div className="flex flex-col gap-2.5">{body}</div>;
  return (
    <Wrap
      {...(onOpen ? { type: 'button', onClick: onOpen } : {})}
      aria-label="Termômetro da reserva de emergência"
      className={`card rise flex h-full min-w-0 flex-col gap-2.5 px-5 py-4 text-left transition-shadow ${glow ? GLOW : ''}`}
    >
      {body}
    </Wrap>
  );
}
