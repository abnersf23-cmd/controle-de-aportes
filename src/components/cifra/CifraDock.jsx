// Barra do Cifra, fixa embaixo de todas as telas: pergunte ou peça.
// A resposta aparece na faixa do Cifra no topo da tela (ver CifraStrip.jsx).
// Pedir com voz: botão do microfone ou Ctrl+Espaço (só aparece com o reconhecimento baixado,
// em Configurações > Cifra > Voz). O microfone só abre a pedido e fecha sozinho.
import { useEffect, useState } from 'react';
import { ArrowUp, Mic, MicOff, X } from 'lucide-react';
import Cifra from './Cifra';
import { useCifra } from './CifraContext';
import { aoMudarOuvir, cancelarOuvir, estadoOuvir, pararOuvir } from '@/services/cifraOuvir';

export default function CifraDock() {
  const c = useCifra();
  const [text, setText] = useState('');
  const [ouvindo, setOuvindo] = useState(estadoOuvir());
  useEffect(() => aoMudarOuvir(setOuvindo), []);
  const ativo = ouvindo.fase !== 'parado';

  const microfone = () => {
    if (ativo) return pararOuvir();
    if (!c.busy) c.pedirComVoz();
  };
  // Ctrl+Espaço: abre (ou fecha) o microfone. Esc: cancela sem enviar.
  useEffect(() => {
    if (!c?.ouvirPronto) return undefined;
    const tecla = e => {
      if (e.ctrlKey && e.code === 'Space') {
        e.preventDefault();
        microfone();
      } else if (e.key === 'Escape' && estadoOuvir().fase !== 'parado') cancelarOuvir();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });
  // O aviso do que foi ouvido some sozinho.
  useEffect(() => {
    if (!c?.ouvido) return undefined;
    const t = setTimeout(() => c.limparOuvido(), c.ouvido.erro ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [c?.ouvido]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!c?.facts) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[68px] z-40 px-3 print:hidden lg:bottom-4 lg:left-64">
      {ativo && (
        <div
          role="status"
          aria-live="assertive"
          className="pointer-events-auto mx-auto mb-2 flex max-w-2xl items-center gap-3 rounded-2xl border border-rose-500/50 bg-rose-600 px-4 py-2.5 text-white shadow-xl"
        >
          <span className="relative flex h-3 w-3 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
          </span>
          <span className="text-sm font-semibold">
            {ouvindo.fase === 'entendendo' ? 'Entendendo…' : ouvindo.fase === 'abrindo' ? 'Abrindo o microfone…' : 'Ouvindo… fale agora'}
          </span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/30" aria-hidden="true">
            <span
              className="block h-full rounded-full bg-white transition-[width] duration-75"
              style={{ width: `${Math.round((ouvindo.nivel || 0) * 100)}%` }}
            />
          </span>
          <button type="button" onClick={cancelarOuvir} className="rounded-lg p-1 hover:bg-white/20" aria-label="Cancelar e fechar o microfone">
            <X size={16} />
          </button>
        </div>
      )}
      {!ativo && c.ouvido && (
        <div
          role="status"
          className={`pointer-events-auto mx-auto mb-2 flex max-w-2xl items-start gap-2 rounded-2xl border px-4 py-2 text-sm shadow-lg ${c.ouvido.erro ? 'border-amber-500/50 bg-surface text-ink' : 'border-violet-500/40 bg-surface text-ink'}`}
        >
          {c.ouvido.erro ? <MicOff size={15} className="mt-0.5 shrink-0 text-amber-500" /> : <Mic size={15} className="mt-0.5 shrink-0 text-violet-500" />}
          <span className="flex-1">{c.ouvido.erro || `Entendi: "${c.ouvido.texto}"`}</span>
          <button type="button" onClick={c.limparOuvido} className="text-faint hover:text-ink" aria-label="Fechar aviso">
            <X size={14} />
          </button>
        </div>
      )}
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!text.trim() || c.busy) return;
          c.send(text);
          setText('');
        }}
        className="card no-lift pointer-events-auto mx-auto flex max-w-2xl items-center gap-2 rounded-2xl px-2.5 py-2 shadow-xl focus-within:border-violet-500/50"
      >
        {!c.viva && <Cifra size={34} mood={c.mood} />}
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          maxLength={500}
          aria-label="Pergunte ou peça ao Cifra"
          placeholder={
            c.ouvirPronto ? 'Pede pro Cifra ou fale (Ctrl+Espaço): "gastei 20 no uber"' : 'Pede pro Cifra: "gastei 20 no uber", "paguei a faculdade"'
          }
          className="min-h-[40px] min-w-0 flex-1 border-0 bg-transparent text-[14.5px] shadow-none outline-none ring-0 placeholder:text-faint focus:outline-none focus:ring-0 focus-visible:outline-none"
        />
        {c.ouvirPronto && (
          <button
            type="button"
            onClick={microfone}
            disabled={c.busy && !ativo}
            aria-label={ativo ? 'Parar de ouvir' : 'Falar com o Cifra (Ctrl+Espaço)'}
            aria-pressed={ativo}
            title={ativo ? 'Parar de ouvir' : 'Falar com o Cifra (Ctrl+Espaço)'}
            className={`h-9 w-9 shrink-0 justify-center rounded-xl p-0 ${ativo ? 'btn-primary bg-rose-600 hover:bg-rose-500' : 'btn-secondary'} inline-flex items-center`}
          >
            {ativo ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
        )}
        <button className="btn-primary h-9 w-9 shrink-0 justify-center rounded-xl p-0" disabled={!text.trim() || c.busy} aria-label="Enviar para o Cifra">
          <ArrowUp size={18} />
        </button>
      </form>
    </div>
  );
}
