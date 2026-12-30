// "Recebi provento": valor e data reais do pagamento, do extrato da corretora.
// Mostra quanto entrou e quantas cotas esse valor compra de volta (reinvestir).
import { useState } from 'react';
import { Field } from '@/components/ui/Bits';
import { useAccountBucket } from '@/components/conta/AccountLink';
import { today } from '@/lib/dates';
import { brl, round, stockQuantity } from '@/lib/finance';
import { reinvestHint } from '@/lib/proventos';

const parse = v => Number(String(v).replace(/\./g, '').replace(',', '.')) || 0;

export default function ProventoForm({ stocks, stock, quotes = {}, onSave, onCancel }) {
  const list = stocks.filter(s => stockQuantity(s) > 0);
  const [form, setForm] = useState(() => {
    const s = stock || list[0];
    return { stockId: s?.id || '', date: today(), perShare: '', shares: s ? String(stockQuantity(s)) : '' };
  });
  const sel = stocks.find(s => s.id === form.stockId);
  const account = useAccountBucket();
  const amount = round(parse(form.perShare) * parse(form.shares));
  const price = sel ? quotes[sel.ticker]?.price : null;
  const hint = reinvestHint(amount, price);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave({ stockId: form.stockId, date: form.date, perShare: parse(form.perShare), shares: parse(form.shares) });
      }}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ativo">
          <select
            id="provento-ativo"
            className="field"
            value={form.stockId}
            onChange={e => {
              const s = stocks.find(x => x.id === e.target.value);
              set({ stockId: e.target.value, shares: s ? String(stockQuantity(s)) : '' });
            }}
          >
            {list.map(s => (
              <option key={s.id} value={s.id}>
                {s.ticker} · {stockQuantity(s).toLocaleString('pt-BR')} {s.type === 'fii' ? 'cotas' : 'ações'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Data do pagamento">
          <input id="provento-data" type="date" className="field" value={form.date} onChange={e => set({ date: e.target.value })} required />
        </Field>
        <Field label="Valor por cota (R$)" hint="Como aparece no extrato da corretora, já líquido.">
          <input
            id="provento-valor"
            inputMode="decimal"
            className="field num"
            placeholder="0,10"
            value={form.perShare}
            onChange={e => set({ perShare: e.target.value })}
            required
          />
        </Field>
        <Field label="Cotas que receberam" hint="As que você tinha na data-com.">
          <input id="provento-cotas" inputMode="numeric" className="field num" value={form.shares} onChange={e => set({ shares: e.target.value })} required />
        </Field>
      </div>
      <div className="tile space-y-1">
        <p className="flex items-baseline justify-between gap-2">
          <span className="text-sm text-muted">Total recebido</span>
          <strong className="num text-xl text-accent">{brl(amount)}</strong>
        </p>
        <p className="text-xs text-muted">
          {account
            ? `Entra na conta corrente (${account.name}) como depósito, na data do pagamento.`
            : 'Fica só no calendário de proventos (a conta corrente não está ativa).'}
        </p>
        {hint && (
          <p className="text-xs text-muted">
            Reinvestir: dá {hint.shares} {hint.shares === 1 ? 'cota' : 'cotas'} de {sel.ticker} a {brl(hint.price)}
            {hint.shares > 0 ? ` (${brl(hint.cost)}, sobram ${brl(hint.left)})` : `; faltam ${brl(round(hint.price - hint.total))} para 1 cota`}.
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn-primary" disabled={!(amount > 0) || !form.stockId}>
          Lançar provento
        </button>
      </div>
    </form>
  );
}
