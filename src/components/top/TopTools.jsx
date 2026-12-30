// Canto de cima de todas as telas: o olho (esconde os valores do app inteiro) e o sininho
// (central de avisos).
import { Eye, EyeOff } from 'lucide-react';
import NoticeCenter from './NoticeCenter';
import { useHideValues } from '@/hooks/useDisplayFlag';

export function EyeButton() {
  const [hidden, setHidden] = useHideValues();
  return (
    <button
      type="button"
      onClick={() => setHidden(h => !h)}
      aria-pressed={hidden}
      aria-label={hidden ? 'Mostrar valores' : 'Esconder valores'}
      title={hidden ? 'Mostrar valores' : 'Esconder valores (bom para print)'}
      className={`grid h-10 w-10 place-items-center rounded-xl border transition ${hidden ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line bg-surface text-muted hover:text-ink'}`}
    >
      {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}

export default function TopTools({ data, tab, goTo }) {
  return (
    <div className="flex items-center gap-2 print:hidden">
      <EyeButton />
      <NoticeCenter data={data} tab={tab} goTo={goTo} />
    </div>
  );
}
