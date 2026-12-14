import { Fragment, useEffect, useState } from 'react';
import { Moon, Sparkles, Sun, ZoomIn } from 'lucide-react';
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

// Tamanho da tela: só no app desktop (o processo do Electron guarda o valor em zoom.json).
// No navegador, o próprio navegador cuida do zoom (Ctrl + / Ctrl −).
const isDesktop = () => typeof location !== 'undefined' && location.protocol === 'app:';
const ZOOMS = [
  { value: 0.8, title: '80%', text: 'Cabe mais coisa na tela.' },
  { value: 0.9, title: '90%', text: 'O padrão: um pouco mais longe.' },
  { value: 1, title: '100%', text: 'O tamanho antigo.' },
  { value: 1.1, title: '110%', text: 'Letras maiores.' }
];
function useZoom() {
  const [zoom, setZoom] = useState(null);
  useEffect(() => {
    if (!isDesktop()) return;
    // Ctrl + / Ctrl − mudam o zoom por fora: relê ao voltar o foco ou mexer no tamanho.
    const reread = () =>
      fetch('/__zoom')
        .then(r => r.json())
        .then(j => setZoom(j.zoom))
        .catch(() => {});
    reread();
    window.addEventListener('resize', reread);
    return () => window.removeEventListener('resize', reread);
  }, []);
  const change = value =>
    fetch(`/__zoom?set=${value}`)
      .then(r => r.json())
      .then(j => setZoom(j.zoom))
      .catch(() => {});
  return [zoom, change];
}

// Tema, animações e tamanho da tela. Ficam neste computador (não entram no backup).
// Quem ativou "reduzir movimento" no sistema já fica sem animações, com ou sem esta opção.
export default function Aparencia() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [motion, setMotion] = useState(() => read('animacoes', 'on') !== 'off');
  const [zoom, setZoom] = useZoom();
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
      <PageHeader title="Aparência" subtitle="Tema, animações e tamanho da tela deste computador." />
      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Tamanho da tela</h2>
        {isDesktop() ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {ZOOMS.map(z => (
                <Fragment key={z.value}>{option(zoom, setZoom, z.value, ZoomIn, z.title, z.text)}</Fragment>
              ))}
            </div>
            <p className="text-xs text-faint">
              Também dá para usar Ctrl + e Ctrl − (Ctrl 0 volta aos 90%). O app lembra o tamanho quando você fecha e abre de novo.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">No navegador, use Ctrl + e Ctrl − para aumentar ou diminuir.</p>
        )}
      </section>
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
