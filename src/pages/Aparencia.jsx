import { Fragment, useEffect, useState } from 'react';
import { Ban, Eye, EyeOff, Maximize2, Minimize2, Moon, PartyPopper, PiggyBank, Sparkles, Sun, ZoomIn } from 'lucide-react';
import { useCompact, useHideValues } from '@/hooks/useDisplayFlag';
import { PageHeader } from '@/components/ui/Bits';
import Cifra from '@/components/cifra/Cifra';
import { TEMAS_DEFAULTS, TEMAS_KEY, useCifra } from '@/components/cifra/CifraContext';
import useSetting from '@/hooks/useSetting';
import { APP_NIVER, NIVER, TEMAS, nextOccurrence } from '@/lib/temas';

const fmtDay = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
function when(t) {
  if (t.id === 'niver') return 'Data em Configurações > Perfil';
  if (t.id === 'app') return 'Dia em que o Cifra novo chegou no seu app';
  const n = nextOccurrence(t, new Date());
  if (!n) return '';
  return n.agora ? `Agora, até ${fmtDay(n.fim)}` : `${fmtDay(n.inicio)} a ${fmtDay(n.fim)}`;
}

// Temas comemorativos: liga para o app inteiro, só para a roupa do Cifra, ou desliga.
// Fica em db.settings (entra no backup).
function Temas() {
  const c = useCifra();
  const [temas, save] = useSetting(TEMAS_KEY, TEMAS_DEFAULTS);
  if (!temas) return null;
  const pick = (value, Icon, title, text) => (
    <button
      type="button"
      onClick={() => save({ modo: value })}
      aria-pressed={temas.modo === value}
      className={`card no-lift flex items-start gap-3 p-4 text-left transition ${temas.modo === value ? 'border-accent ring-2 ring-accent/30' : 'hover:border-faint'}`}
    >
      <Icon size={20} className="mt-0.5 shrink-0 text-accent" />
      <span>
        <strong className="block">{title}</strong>
        <span className="text-sm text-muted">{text}</span>
      </span>
    </button>
  );
  const list = [NIVER, APP_NIVER, ...TEMAS];
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Datas comemorativas</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {pick('app', PartyPopper, 'App inteiro', 'Decoração no topo, frase do dia no Início e roupa do Cifra.')}
        {pick('cifra', PiggyBank, 'Só o Cifra', 'Só a roupa do porquinho muda. O resto fica igual.')}
        {pick('off', Ban, 'Desligado', 'Sem temas: o Cifra fica sempre igual.')}
      </div>
      <label className="flex min-h-[44px] items-center gap-3 text-sm">
        <input type="checkbox" id="temas-halloween" checked={!!temas.halloween} onChange={e => save({ halloween: e.target.checked })} className="h-4 w-4" />
        Mostrar também o Halloween (29/10 a 31/10)
      </label>
      {c?.theme && temas.modo !== 'off' && <p className="text-sm text-muted">Hoje está valendo: {c.theme.nome}.</p>}
      <ul className="card no-lift divide-y divide-line rounded-[20px]">
        {list.map(t => (
          <li key={t.id} className={`flex items-center gap-3 px-4 py-2.5 ${t.id === 'halloween' && !temas.halloween ? 'opacity-50' : ''}`}>
            <Cifra size={44} mood="calma" look={{ outfit: t.id, years: 1 }} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t.nome}</p>
              <p className="text-xs text-muted">{t.quando}</p>
            </div>
            <p className="hidden text-right text-xs text-muted sm:block">{when(t)}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-faint">
        Se duas datas caírem juntas, vale a mais especial: seu aniversário, depois o do Cifra, depois as datas de poucos dias e por último as de mês inteiro
        (Natal e Festa Junina).
      </p>
    </section>
  );
}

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
  const [compact, setCompact] = useCompact();
  const [hidden, setHidden] = useHideValues();
  // O Cifra também muda tema e animações: esta tela acompanha se estiver aberta.
  useEffect(() => {
    const sync = e => {
      if (e.detail?.key === 'tema') setDark(e.detail.on);
      if (e.detail?.key === 'animacoes') setMotion(e.detail.on);
    };
    window.addEventListener('preferencia-de-tela', sync);
    return () => window.removeEventListener('preferencia-de-tela', sync);
  }, []);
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
      <PageHeader title="Aparência" subtitle="Tema, animações, tamanho da tela, modo compacto, valores e as datas comemorativas." />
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
      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Espaço entre os cards</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {option(compact, setCompact, false, Maximize2, 'Com respiro', 'Mais espaço entre as seções. O padrão.')}
          {option(compact, setCompact, true, Minimize2, 'Compacto', 'Cards mais juntos: cabe mais coisa na tela.')}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Valores</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {option(hidden, setHidden, false, Eye, 'Mostrar', 'Valores à vista em todas as telas.')}
          {option(hidden, setHidden, true, EyeOff, 'Esconder', 'Valores borrados no app inteiro (o mesmo que o olho no topo). Bom para print.')}
        </div>
      </section>
      <Temas />
    </div>
  );
}
