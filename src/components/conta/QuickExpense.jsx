import { useState } from 'react';
import { Zap } from 'lucide-react';
import { useAction } from '@/components/ui/Toast';
import { quickExpense } from '@/db/account';
import { brl } from '@/lib/finance';

export const QUICK_CATEGORIES = ['comer fora', 'lazer', 'mercado extra', 'transporte', 'compras', 'outros'];

// Gasto do dia a dia (sorvete, lanche, saída): sai da conta corrente na hora, com a data de hoje.
export default function QuickExpense({ onUndo }) {
  const run = useAction();
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(QUICK_CATEGORIES[0]);
  const submit = async e => {
    e.preventDefault();
    const value = Number(String(amount).replace(',', '.'));
    let row = null;
    const ok = await run(
      async () => {
        row = await quickExpense({ amount: value, category, note: note || category });
      },
      `${note || category[0].toUpperCase() + category.slice(1)}: ${brl(value)} saiu da conta corrente.`,
      onUndo ? { action: { label: 'Desfazer', onClick: () => row && onUndo(row) } } : undefined
    );
    if (ok) {
      setNote('');
      setAmount('');
    }
  };
  return (
    <form onSubmit={submit} className="card no-lift space-y-3 p-4" aria-label="Gasto rápido">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold">
          <Zap size={16} className="text-accent" /> Gasto rápido
        </h2>
        <span className="text-xs text-muted">sai da conta na hora</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="label min-w-[140px] flex-[2]">
          O que foi
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Ex.: sorvete, lanche" maxLength={60} className="field" />
        </label>
        <label className="label w-28 flex-1">
          Valor (R$)
          <input required type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0,00" className="field" />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categoria">
        {QUICK_CATEGORIES.map(c => (
          <button
            type="button"
            key={c}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={`chip px-3 py-1 transition ${category === c ? 'bg-accent/15 text-accent' : 'bg-surface2 text-muted hover:text-ink'}`}
          >
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
      </div>
      <button className="btn-primary w-full">Lançar gasto</button>
    </form>
  );
}
