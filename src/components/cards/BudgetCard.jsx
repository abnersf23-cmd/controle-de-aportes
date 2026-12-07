import { useState } from 'react';
import { Pencil } from 'lucide-react';
import useSetting from '@/hooks/useSetting';
import { CATEGORIES, budgetStatus } from '@/lib/categories';
import { brl } from '@/lib/finance';

// "Por categoria" da planilha de gastos, com limite (orçamento) por categoria.
// Os limites valem para todos os meses e ficam em db.settings 'budgets' ({ categoria: R$ }).
export default function BudgetCard({ byCategory }) {
  const [budgets, saveBudgets] = useSetting('budgets', {});
  const [editing, setEditing] = useState(false);
  if (!budgets) return null;
  const list = budgetStatus(byCategory, budgets);
  const total = byCategory.reduce((s, c) => s + c.value, 0);
  if (!list.length && !editing) return null;
  const onSave = e => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    saveBudgets(Object.fromEntries(CATEGORIES.map(c => [c.id, Math.max(0, Number(form.get(c.id)) || 0)])));
    setEditing(false);
  };

  return (
    <section className="card rise flex flex-col gap-3 rounded-[20px] p-[22px]">
      <div className="flex flex-wrap items-baseline justify-between gap-1.5">
        <span className="text-[15px] font-bold">Por categoria x orçamento</span>
        <span className="flex items-center gap-2">
          <span className="text-xs text-faint">risco = limite do orçamento</span>
          <button onClick={() => setEditing(e => !e)} className="btn-ghost -my-1 py-1 text-xs" aria-expanded={editing}>
            <Pencil size={14} /> Orçamento
          </button>
        </span>
      </div>
      {editing ? (
        <form onSubmit={onSave} className="space-y-2">
          <p className="text-xs text-faint">
            Limite por mês em cada categoria. Deixe 0 para não ter limite. Você recebe aviso ao chegar a 80% e ao passar do limite.
          </p>
          {CATEGORIES.map(c => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
              <span className="flex-1 text-muted">{c.label}</span>
              <input
                name={c.id}
                type="number"
                min="0"
                step="10"
                defaultValue={budgets[c.id] || ''}
                placeholder="0"
                className="field mt-0 w-28 py-1.5"
                aria-label={`Limite de ${c.label}`}
              />
            </label>
          ))}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setEditing(false)} className="btn-secondary">
              Cancelar
            </button>
            <button className="btn-primary">Salvar</button>
          </div>
        </form>
      ) : (
        list.map(c => {
          // Com limite: a escala é o maior entre gasto e limite (o risco marca o limite).
          // Sem limite: compara com a maior categoria do mês.
          const top = Math.max(...list.map(x => x.value), 1);
          const max = c.limit > 0 ? Math.max(c.value, c.limit) * 1.1 : top;
          const over = c.level === 'over';
          return (
            <div
              key={c.id}
              className="grid grid-cols-[minmax(90px,130px)_minmax(0,1fr)_minmax(120px,auto)] items-center gap-3 text-[13px]"
              title={c.level && c.level !== 'ok' ? (over ? `Passou ${brl(-c.left)} do limite` : `${Math.round(c.ratio * 100)}% do limite`) : undefined}
            >
              <span className="truncate text-muted">{c.label}</span>
              <div className="relative h-3 rounded-full bg-muted/10">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${over ? 'bg-gradient-to-r from-red-700 to-red-400' : c.level === 'warn' ? 'bg-gradient-to-r from-amber-600 to-amber-400' : 'bg-gradient-to-r from-emerald-700 to-emerald-400'}`}
                  style={{ width: `${(c.value / max) * 100}%` }}
                />
                {c.limit > 0 && <span className="absolute -bottom-[3px] -top-[3px] w-0.5 rounded bg-ink/50" style={{ left: `${(c.limit / max) * 100}%` }} />}
              </div>
              <span className={`num text-right ${over ? 'text-bad' : c.level === 'warn' ? 'text-warn' : 'text-muted'}`}>
                {brl(c.value)}
                {c.limit > 0 ? ` / ${brl(c.limit).replace('R$', '').trim()}` : total ? ` · ${Math.round((c.value / total) * 100)}%` : ''}
              </span>
            </div>
          );
        })
      )}
    </section>
  );
}
