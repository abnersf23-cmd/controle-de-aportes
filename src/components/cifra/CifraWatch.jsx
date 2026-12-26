// Card da Cifra no menu, logo abaixo do saldo (como na prévia v3): status e "de olho em".
import Cifra from './Cifra';
import { useCifra } from './CifraContext';

const DOT = { bad: 'bg-bad', warn: 'bg-warn', info: 'bg-violet-500' };

export default function CifraWatch() {
  const c = useCifra();
  if (!c?.facts) return null;
  return (
    <div className="rounded-xl border border-line bg-surface p-3" aria-label="Cifra de olho">
      <div className="flex items-center gap-2.5">
        <Cifra size={38} mood={c.mood} />
        <div>
          <p className="text-sm font-bold leading-tight">Cifra</p>
          <p className="text-xs text-muted">{c.status}</p>
        </div>
      </div>
      {c.watch.length > 0 && (
        <ul className="mt-1.5 space-y-0.5">
          {c.watch.map(i => (
            <li key={i.text}>
              <button
                onClick={() => (i.say ? c.send(i.say) : c.goTo(i.goTo))}
                className="flex min-h-[30px] w-full items-start gap-2 rounded-md px-1 py-1 text-left text-xs text-muted transition hover:text-ink"
              >
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${DOT[i.tone]}`} />
                <span>{i.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
