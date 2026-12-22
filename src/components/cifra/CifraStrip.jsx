// Faixa da Cifra no topo de cada tela: uma linha calculada pelo app (sem IA).
import Cifra from './Cifra';
import { pageTip } from '@/lib/cifra';

export default function CifraStrip({ tab, facts, onAsk }) {
  const tip = facts && pageTip(tab, facts);
  if (!tip) return null;
  return (
    <div
      className="mb-4 flex items-center gap-3 rounded-2xl border border-violet-500/25 bg-violet-500/[0.06] px-3.5 py-2.5 print:hidden"
      role="status"
      aria-label="Dica da Cifra"
    >
      <Cifra size={30} mood={tip.mood} />
      <p className="flex-1 text-[13.5px] leading-snug">
        <strong className="text-violet-500 dark:text-violet-300">Cifra:</strong> {tip.text}
      </p>
      <button
        className="hidden whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold text-violet-500 hover:bg-violet-500/10 sm:block dark:text-violet-300"
        onClick={() => onAsk('o que você faz?')}
      >
        O que você faz?
      </button>
    </div>
  );
}
