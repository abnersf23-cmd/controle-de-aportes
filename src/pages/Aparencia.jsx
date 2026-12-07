import { useEffect, useState } from 'react';
import { Moon, Sparkles, Sun } from 'lucide-react';
import { PageHeader } from '@/components/ui/Bits';

const read = (key, fallback) => {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* sem localStorage: vale só até fechar */
  }
};

// Tema e animações. Ficam neste computador (não entram no backup).
// Quem ativou "reduzir movimento" no sistema já fica sem animações, com ou sem esta opção.
export default function Aparencia() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [motion, setMotion] = useState(() => read('animacoes', 'on') !== 'off');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    write('tema', dark ? 'escuro' : 'claro');
  }, [dark]);
  useEffect(() => {
    document.documentElement.classList.toggle('no-motion', !motion);
    write('animacoes', motion ? 'on' : 'off');
  }, [motion]);
  const option = (on, set, value, Icon, title, text) => (
    <button
      type="button"
      onClick={() => set(value)}
      aria-pressed={on === value}
      className={`card no-lift flex items-start gap-3 p-4 text-left transition ${on === value ? 'border-accent ring-2 ring-accent/30' : 'hover:border-faint'}`}
    >
      <Icon size={20} className="mt-0.5 shrink-0 text-accent" />
      <span>
        <strong className="block">{title}</strong>
        <span className="text-sm text-muted">{text}</span>
      </span>
    </button>
  );
  return (
    <div className="space-y-5">
      <PageHeader title="Aparência" subtitle="Tema e animações deste computador." />
      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Tema</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {option(dark, setDark, true, Moon, 'Escuro', 'Fundo azul-noite. O padrão.')}
          {option(dark, setDark, false, Sun, 'Claro', 'Fundo claro, bom de dia ou para imprimir.')}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Animações</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {option(motion, setMotion, true, Sparkles, 'Ligadas', 'Cards sobem ao passar o mouse, telas entram suaves, gráficos se desenham.')}
          {option(motion, setMotion, false, Sparkles, 'Desligadas', 'Tudo parado: mais rápido em computador lento.')}
        </div>
      </section>
    </div>
  );
}
