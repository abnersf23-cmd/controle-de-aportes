// "De olho em": avisos calculados no menu lateral. Clicar leva à tela certa.
import Cifra from './Cifra';
import { watchList } from '@/lib/cifra';

const DOT = { bad: 'bg-bad', warn: 'bg-warn', info: 'bg-violet-500' };

export default function CifraWatch({ facts, goTo }) {
  if (!facts) return null;
  const items = watchList(facts);
  const mood = items.some(i => i.tone === 'bad' || i.tone === 'warn') ? 'alerta' : items.length ? 'calma' : 'feliz';
  return (
    <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-3" aria-label="Cifra de olho">
      <div className="mb-1.5 flex items-center gap-2">
        <Cifra size={26} mood={mood} />
        <p className="text-xs font-bold text-violet-500 dark:text-violet-300">Cifra · de olho em</p>
      </div>
      {items.length ? (
        <ul className="space-y-1">
          {items.map(i => (
            <li key={i.text}>
              <button
                onClick={() => goTo(i.goTo)}
                className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left text-xs text-muted transition hover:text-ink"
              >
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${DOT[i.tone]}`} />
                <span>{i.text}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 text-xs text-muted">Tudo em dia por aqui.</p>
      )}
    </div>
  );
}
