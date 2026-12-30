// Conferência do mês: todos os bancos de uma vez. Digita o saldo de cada extrato, vê as diferenças
// e, se quiser, ajusta na hora (o ajuste usa o mesmo "Ajuste de saldo" de sempre e dá para desfazer
// apagando o lançamento no extrato do bucket).
import { useState } from 'react';
import { today } from '@/lib/dates';
import { brl } from '@/lib/finance';
import { adjustmentFor, compareWithBank, withCheck } from '@/lib/bankCheck';
import { isAccount } from '@/lib/account';
import { adjustBalance } from '@/db/account';

// Grava a conferência de cada bucket e, nos marcados, lança o ajuste.
// Conta corrente: ajuste de saldo (não conta como entrada nem gasto do mês).
// Outros buckets: aporte de ajuste ou saque de correção, como na página do bucket.
export async function saveBankChecks(list, data) {
  let adjusted = 0;
  for (const { bucket, check, date, adjust } of list) {
    const doAdjust = adjust && check.status !== 'ok';
    if (doAdjust) {
      if (isAccount(bucket)) await adjustBalance({ target: check.bank, current: check.app, date, note: 'Ajuste de saldo (conferência mensal)' });
      else {
        const adj = adjustmentFor(bucket, check, date);
        if (adj?.type === 'extra') await data.addExtraContribution(adj.record);
        if (adj?.type === 'withdrawal') await data.addWithdrawal(adj.record);
      }
      adjusted += 1;
    }
    await data.updateBucket(bucket.id, {
      bank_checks: withCheck(bucket, { date, bank: check.bank, app: check.app, diff: check.diff, status: check.status, adjusted: doAdjust })
    });
  }
  return adjusted;
}

export default function BankCheckAll({ items, onSave, onCancel, page = false }) {
  const [values, setValues] = useState({});
  const [adjust, setAdjust] = useState({});
  const rows = items.map(x => ({ ...x, check: values[x.b.id] === undefined || values[x.b.id] === '' ? null : compareWithBank(x.value, values[x.b.id]) }));
  const filled = rows.filter(r => r.check);
  const total = filled.reduce((s, r) => s + r.check.diff, 0);
  const differ = filled.filter(r => r.check.status !== 'ok');
  const toAdjust = differ.filter(r => adjust[r.b.id]);
  const submit = () => {
    onSave(filled.map(r => ({ bucket: r.b, check: r.check, date: today(), adjust: !!adjust[r.b.id] })));
    setValues({});
    setAdjust({});
  };
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        submit();
      }}
      className="space-y-3"
    >
      <p className="text-[13px] text-muted">Abra o app de cada banco e digite o saldo de hoje. Deixe em branco o que não quiser conferir agora.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-medium">Onde</th>
              <th className="py-1 text-right font-medium">No app</th>
              <th className="py-1 text-right font-medium">No banco</th>
              <th className="py-1 text-right font-medium">Diferença</th>
              <th className="py-1 text-right font-medium">Ajustar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(r => {
              const off = r.check && r.check.status !== 'ok';
              return (
                <tr key={r.b.id}>
                  <td className="py-2">
                    {r.b.icon} {r.b.name}
                    {isAccount(r.b) && <span className="ml-1 text-xs text-faint">(conta corrente)</span>}
                  </td>
                  <td className="num py-2 text-right">{brl(r.value)}</td>
                  <td className="py-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      aria-label={`Saldo no banco: ${r.b.name}`}
                      value={values[r.b.id] ?? ''}
                      onChange={e => setValues(v => ({ ...v, [r.b.id]: e.target.value }))}
                      className="field num ml-auto w-32 py-1 text-right"
                    />
                  </td>
                  <td
                    className={`num py-2 text-right font-semibold ${!r.check ? 'text-faint' : r.check.status === 'ok' ? 'text-good' : r.check.status === 'small' ? 'text-warn' : 'text-bad'}`}
                  >
                    {r.check ? (r.check.status === 'ok' ? 'bateu ✓' : `${r.check.diff > 0 ? '+' : '−'}${brl(Math.abs(r.check.diff))}`) : '—'}
                  </td>
                  <td className="py-2 text-right">
                    {off && (
                      <input
                        type="checkbox"
                        aria-label={`Ajustar ${r.b.name} para o saldo do banco`}
                        checked={!!adjust[r.b.id]}
                        onChange={e => setAdjust(a => ({ ...a, [r.b.id]: e.target.checked }))}
                        className="h-4 w-4"
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {filled.length > 0 && (
        <p className="tile text-[13px]">
          {filled.length - differ.length} de {filled.length} bateram. Diferença somada:{' '}
          <strong className="num">
            {total >= 0 ? '+' : '−'}
            {brl(Math.abs(total))}
          </strong>
          .{differ.length > 0 && ' Marque "Ajustar" para o app ficar igual ao banco.'}
          {differ.length > 1 && (
            <>
              {' '}
              <button type="button" className="font-semibold underline" onClick={() => setAdjust(Object.fromEntries(differ.map(r => [r.b.id, true])))}>
                Marcar todos
              </button>
            </>
          )}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {!page && (
          <button type="button" onClick={onCancel} className="btn-secondary">
            Fechar
          </button>
        )}
        <button type="submit" className="btn-primary" disabled={!filled.length}>
          {toAdjust.length ? `Registrar e ajustar ${toAdjust.length}` : 'Registrar conferência'}
        </button>
      </div>
    </form>
  );
}
