// Dados do título do Tesouro para a marcação a mercado.
import { useState } from 'react';
import { Field } from '@/components/ui/Bits';
import { today } from '@/lib/dates';
import { BOND_KINDS } from '@/lib/bond';

const guessKind = bucket => (bucket.rate_type === 'selic' ? 'selic' : /ipca/i.test(bucket.name) ? 'ipca' : 'prefixado');

export default function BondForm({ bucket, onSave, onCancel }) {
  const b = bucket.bond || {};
  const kind0 = b.kind || guessKind(bucket);
  const [form, setForm] = useState({
    kind: kind0,
    maturity: b.maturity || '',
    contract_rate: b.contract_rate ?? (kind0 === 'prefixado' ? (bucket.base_rate ?? '') : ''),
    market_rate: b.market_rate ?? '',
    market_date: today()
  });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const unit = form.kind === 'selic' ? '% a.a. sobre a Selic, ex.: 0,05' : form.kind === 'ipca' ? '% a.a. além do IPCA' : '% a.a.';
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave({ ...form, contract_rate: Number(form.contract_rate), market_rate: Number(form.market_rate) });
      }}
      className="space-y-3"
    >
      <Field label="Tipo do título">
        <select value={form.kind} onChange={e => set('kind', e.target.value)} className="field">
          {Object.entries(BOND_KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Vencimento">
          <input required type="date" value={form.maturity} onChange={e => set('maturity', e.target.value)} className="field" />
        </Field>
        <Field label={`Taxa que você contratou (${unit})`}>
          <input required type="number" step="0.0001" value={form.contract_rate} onChange={e => set('contract_rate', e.target.value)} className="field" />
        </Field>
        <Field label={`Taxa de VENDA hoje (${unit})`}>
          <input required autoFocus type="number" step="0.0001" value={form.market_rate} onChange={e => set('market_rate', e.target.value)} className="field" />
        </Field>
        <Field label="Data da taxa de venda">
          <input required type="date" max={today()} value={form.market_date} onChange={e => set('market_date', e.target.value)} className="field" />
        </Field>
      </div>
      <p className="rounded-xl bg-surface2 p-3 text-xs text-muted">
        A taxa de venda aparece no app ou no site do Tesouro Direto, em "Vender". Se ela estiver MAIOR que a que você contratou, o título vale menos hoje; se
        estiver menor, vale mais. Levando até o vencimento, você recebe a taxa contratada de qualquer jeito.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
        <button type="submit" className="btn-primary">
          Salvar
        </button>
      </div>
    </form>
  );
}
