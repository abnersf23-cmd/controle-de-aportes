import { useState } from 'react';
import { Field } from '@/components/ui/Bits';
import { PAY_RULES, payDate } from '@/lib/account';
import { brl } from '@/lib/finance';
import { monthKey } from '@/lib/dates';

// O salário, digitado uma vez. O app lança sozinho todo mês na data certa.
export default function IncomeForm({ plan, onSave }) {
  const [form, setForm] = useState({
    net: plan.net || '',
    hasVale: !!plan.hasVale,
    vale: plan.vale || '',
    valeDay: plan.valeDay || 15,
    payRule: plan.payRule || 'fim_mes'
  });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const month = monthKey();
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave(form);
      }}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Líquido do pagamento (R$)" hint="O valor que cai na conta, já com os descontos.">
          <input type="number" min="0" step="0.01" value={form.net} onChange={e => set('net', e.target.value)} className="field" placeholder="0,00" />
        </Field>
        <div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.hasVale} onChange={e => set('hasVale', e.target.checked)} className="h-5 w-5 accent-[rgb(var(--accent))]" />
            Recebo vale (adiantamento)
          </label>
          {form.hasVale && (
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <Field label="Valor do vale (R$)">
                <input type="number" min="0" step="0.01" value={form.vale} onChange={e => set('vale', e.target.value)} className="field" placeholder="0,00" />
              </Field>
              <Field label="Dia">
                <input type="number" min="1" max="31" value={form.valeDay} onChange={e => set('valeDay', e.target.value)} className="field" />
              </Field>
            </div>
          )}
        </div>
      </div>
      <fieldset>
        <legend className="label mb-1">Quando cai o pagamento?</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(PAY_RULES).map(([v, l]) => (
            <button
              type="button"
              key={v}
              onClick={() => set('payRule', v)}
              aria-pressed={form.payRule === v}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${form.payRule === v ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {l}{' '}
              <span className="font-normal text-faint">
                · este mês: {payDate(month, v).slice(8)}/{month.slice(5)}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Por mês: {brl((Number(form.net) || 0) + (form.hasVale ? Number(form.vale) || 0 : 0))}. Mês diferente (13º, hora extra)? Corrija só aquele mês abaixo.
        </p>
        <button className="btn-primary">Salvar salário</button>
      </div>
    </form>
  );
}
