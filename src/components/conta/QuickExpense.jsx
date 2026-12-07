import { useState } from 'react';
import { Zap } from 'lucide-react';
import { useAction } from '@/components/ui/Toast';
import { quickExpense } from '@/db/account';
import { brl } from '@/lib/finance';

export const QUICK_CATEGORIES = ['comer fora', 'lazer', 'mercado extra', 'transporte', 'compras', 'outros'];

// Gasto do dia a dia (sorvete, lanche, saída): sai da conta corrente na hora, com a data de hoje.
// `bare`: sem o cartão em volta (dentro do cartão da conta no Início). `recent`: gastos de hoje, com "Apagar".
export default function QuickExpense({ onUndo, bare = false, recent = [], onDelete }) {
  const run = useAction();
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(QUICK_CATEGORIES[0]);
  const label = c => c[0].toUpperCase() + c.slice(1);
  const submit = async e => {
    e.preventDefault();
    const value = Number(String(amount).replace(',', '.'));
    let row = null;
    const ok = await run(
      async () => {
        row = await quickExpense({ amount: value, category, note: note || label(category) });
      },
      `${note || label(category)}: ${brl(value)} saiu da conta corrente.`,
      onUndo ? { action: { label: 'Desfazer', onClick: () => row && onUndo(row) } } : undefined
    );
    if (ok) {
      setNote('');
      setAmount('');
    }
  };
  return (
    <form onSubmit={submit} className={bare ? 'flex flex-col gap-2.5' : 'card no-lift flex flex-col gap-2.5 p-5'} aria-label="Gasto rápido">
      <span className="flex items-center gap-2 text-[15px] font-bold">
        <Zap size={16} className="text-accent" /> Gasto rápido
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="O que foi"
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Sorvete, lanche, cinema…"
          maxLength={60}
          className="field mt-0 min-h-[44px] flex-[2_1_180px] rounded-xl text-[15px]"
        />
        <input
          aria-label="Valor em reais"
          required
          type="number"
          min="0.01"
          step="0.01"
          value={amount}
          onChange={e => setAmount(e.target.value)}
          placeholder="R$ 0,00"
          className="field mt-0 min-h-[44px] flex-[1_1_110px] rounded-xl text-[15px]"
        />
        <button className="btn-primary min-h-[44px] rounded-xl px-[18px]">Lançar gasto</button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categoria">
        {QUICK_CATEGORIES.map(c => (
          <button
            type="button"
            key={c}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={`min-h-[32px] rounded-full border px-3 text-[13px] font-medium transition ${category === c ? 'border-accent/40 bg-accent/15 text-accent' : 'border-line text-muted hover:text-ink'}`}
          >
            {label(c)}
          </button>
        ))}
      </div>
      {recent.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {recent.map(r => (
            <div key={r.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-muted/10">
              <span className="text-faint">hoje</span>
              <span className="flex-1 truncate">
                {r.label} <span className="text-faint">· {r.category}</span>
              </span>
              <span className="num font-semibold text-bad">{brl(Math.abs(r.amount))}</span>
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(r)}
                  className="min-h-[32px] rounded-lg border border-line px-2.5 text-xs text-muted hover:text-bad"
                >
                  Apagar
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
