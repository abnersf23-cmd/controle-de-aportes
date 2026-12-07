import { useState } from 'react';
import { calendarDays } from '@/lib/account';
import { brl, monthLabel } from '@/lib/finance';

const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const STATUS = {
  paga: ['text-good', 'paga'],
  parcial: ['text-warn', 'parcial'],
  atrasada: ['text-bad', 'atrasada'],
  hoje: ['text-warn', 'vence hoje'],
  aberta: ['text-muted', 'a vencer']
};

// Calendário do mês: entradas do salário e vencimentos das contas.
// Segue a data de hoje sozinho; clicar num dia mostra o que tem nele.
export default function MonthCalendar({ month, today, incomes = [], bills = [], compact = false }) {
  const cells = calendarDays(month, { incomes, bills });
  const isThisMonth = today.slice(0, 7) === month;
  const [picked, setPicked] = useState(isThisMonth ? Number(today.slice(8)) : 1);
  const sel = cells.find(c => c?.day === picked);
  const pad = n => String(n).padStart(2, '0');
  return (
    <div className="card no-lift p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-bold">{monthLabel(month)}</h2>
        {isThisMonth && (
          <span className="text-xs text-muted">
            hoje: {today.slice(8)}/{today.slice(5, 7)}
          </span>
        )}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-faint">
        {WEEK.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((c, i) => {
          if (!c) return <span key={`b${i}`} />;
          const isToday = isThisMonth && c.date === today;
          const isPicked = c.day === picked;
          const label = [
            `Dia ${c.day}`,
            c.incomes.length ? `entrada: ${c.incomes.map(x => x.label).join(', ')}` : '',
            c.bills.length ? `${c.bills.length} conta(s), ${c.open} em aberto` : ''
          ]
            .filter(Boolean)
            .join('; ');
          return (
            <button
              key={c.date}
              type="button"
              onClick={() => setPicked(c.day)}
              aria-label={label}
              aria-pressed={isPicked}
              className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg border text-xs transition ${
                isPicked ? 'border-accent bg-accent/15 font-bold text-ink' : c.late ? 'border-bad/50' : c.incomes.length ? 'border-good/40' : 'border-line'
              } ${c.weekend && !isPicked ? 'text-faint' : ''} ${isToday ? 'ring-2 ring-accent/60' : ''} hover:bg-surface2`}
            >
              <span>{c.day}</span>
              <span className="flex h-2 gap-0.5" aria-hidden="true">
                {c.incomes.length > 0 && <i className="h-1.5 w-1.5 rounded-full bg-good" />}
                {c.bills.length > 0 && <i className={`h-1.5 w-1.5 rounded-full ${c.late ? 'bg-bad' : c.open ? 'bg-warn' : 'bg-good'}`} />}
              </span>
            </button>
          );
        })}
      </div>
      {!compact && (
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1">
            <i className="h-2 w-2 rounded-full bg-good" /> entrada / paga
          </span>
          <span className="flex items-center gap-1">
            <i className="h-2 w-2 rounded-full bg-warn" /> a vencer
          </span>
          <span className="flex items-center gap-1">
            <i className="h-2 w-2 rounded-full bg-bad" /> atrasada
          </span>
        </div>
      )}
      {sel && (
        <div className="mt-3 border-t border-line pt-3 text-sm">
          <p className="mb-1 text-xs font-semibold text-muted">
            Dia {pad(sel.day)}/{month.slice(5)}
          </p>
          {!sel.incomes.length && !sel.bills.length && <p className="text-xs text-faint">Nada programado neste dia.</p>}
          {sel.incomes.map(x => (
            <p key={x.key} className="flex justify-between gap-2">
              <span>
                <span className="text-good">entrada</span> · {x.label}
              </span>
              <strong className="text-good">{brl(x.amount)}</strong>
            </p>
          ))}
          {sel.bills.map(b => (
            <p key={b.key} className="flex justify-between gap-2">
              <span>
                <span className={STATUS[b.status][0]}>{STATUS[b.status][1]}</span> · {b.name}
              </span>
              <strong>{brl(b.status === 'paga' ? b.value : b.left)}</strong>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// Lista curta do que vence: atrasadas primeiro, depois as próximas.
export function DueList({ bills = [], today, limit = 5, onOpen }) {
  const open = bills.filter(b => b.status !== 'paga' && b.due);
  const list = [...open.filter(b => b.status === 'atrasada'), ...open.filter(b => b.status !== 'atrasada')].slice(0, limit);
  const pad = n => String(n).padStart(2, '0');
  if (!list.length) return <p className="text-sm text-good">Nenhuma conta com vencimento em aberto este mês.</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {list.map(b => (
        <li key={b.key} className="flex items-center justify-between gap-2">
          <span className={`w-24 shrink-0 text-xs font-semibold ${STATUS[b.status][0]}`}>
            {b.status === 'atrasada' ? `atrasada ${pad(b.due)}` : b.status === 'hoje' ? 'vence hoje' : `vence ${pad(b.due)}/${today.slice(5, 7)}`}
          </span>
          <span className="flex-1 truncate">{b.name}</span>
          <strong>{brl(b.left)}</strong>
        </li>
      ))}
      {onOpen && (
        <li>
          <button onClick={onOpen} className="text-xs font-semibold text-accent">
            Ver todas em Gastos mensais →
          </button>
        </li>
      )}
    </ul>
  );
}
