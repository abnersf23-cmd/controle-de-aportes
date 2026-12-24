// Conferência do mês: todos os buckets de uma vez. Digita o saldo de cada extrato e vê as diferenças.
import { useState } from 'react';
import { today } from '@/lib/dates';
import { brl } from '@/lib/finance';
import { compareWithBank } from '@/lib/bankCheck';

export default function BankCheckAll({ items, onSave, onCancel }) {
  const [values, setValues] = useState({});
  const rows = items.map(x => ({ ...x, check: values[x.b.id] === undefined || values[x.b.id] === '' ? null : compareWithBank(x.value, values[x.b.id]) }));
  const filled = rows.filter(r => r.check);
  const total = filled.reduce((s, r) => s + r.check.diff, 0);
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave(filled.map(r => ({ bucket: r.b, check: r.check, date: today() })));
      }}
      className="space-y-3"
    >
      <p className="text-[13px] text-muted">Abra o app de cada banco e digite o saldo de hoje. Deixe em branco o que não quiser conferir agora.</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="py-1 font-medium">Bucket</th>
            <th className="py-1 text-right font-medium">No app</th>
            <th className="py-1 text-right font-medium">No banco</th>
            <th className="py-1 text-right font-medium">Diferença</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(r => (
            <tr key={r.b.id}>
              <td className="py-2">
                {r.b.icon} {r.b.name}
              </td>
              <td className="num py-2 text-right">{brl(r.value)}</td>
              <td className="py-2 text-right">
                <input
                  type="number"
                  step="0.01"
                  aria-label={`Saldo no banco: ${r.b.name}`}
                  value={values[r.b.id] ?? ''}
                  onChange={e => setValues(v => ({ ...v, [r.b.id]: e.target.value }))}
                  className="field ml-auto w-28 py-1 text-right"
                />
              </td>
              <td
                className={`num py-2 text-right font-semibold ${!r.check ? 'text-faint' : r.check.status === 'ok' ? 'text-good' : r.check.status === 'small' ? 'text-warn' : 'text-bad'}`}
              >
                {r.check ? (r.check.status === 'ok' ? 'bateu' : `${r.check.diff > 0 ? '+' : '−'}${brl(Math.abs(r.check.diff))}`) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {filled.length > 0 && (
        <p className="tile text-[13px]">
          {filled.filter(r => r.check.status === 'ok').length} de {filled.length} bateram. Diferença somada:{' '}
          <strong className="num">
            {total >= 0 ? '+' : '−'}
            {brl(Math.abs(total))}
          </strong>
          . Para ajustar um bucket, abra a página dele e use "Conferir com o banco".
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary">
          Fechar
        </button>
        <button type="submit" className="btn-primary" disabled={!filled.length}>
          Registrar conferência
        </button>
      </div>
    </form>
  );
}
