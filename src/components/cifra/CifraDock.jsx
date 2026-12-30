// Barra do Cifra, fixa embaixo de todas as telas: pergunte ou peça.
// A resposta aparece na faixa do Cifra no topo da tela (ver CifraStrip.jsx).
import { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import Cifra from './Cifra';
import { useCifra } from './CifraContext';

export default function CifraDock() {
  const c = useCifra();
  const [text, setText] = useState('');
  if (!c?.facts) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[68px] z-40 px-3 print:hidden lg:bottom-4 lg:left-64">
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
          placeholder='Pede pro Cifra: "gastei 20 no uber", "paguei a faculdade"'
          className="min-h-[40px] min-w-0 flex-1 border-0 bg-transparent text-[14.5px] shadow-none outline-none ring-0 placeholder:text-faint focus:outline-none focus:ring-0 focus-visible:outline-none"
        />
        <button className="btn-primary h-9 w-9 shrink-0 justify-center rounded-xl p-0" disabled={!text.trim() || c.busy} aria-label="Enviar para o Cifra">
          <ArrowUp size={18} />
        </button>
      </form>
    </div>
  );
}
