// Conferir com o banco: digita o saldo do extrato, o app mostra a diferença e pode lançar o ajuste.
import { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { Field } from '@/components/ui/Bits';
import { today } from '@/lib/dates';
import { brl, dateLabel } from '@/lib/finance';
import { compareWithBank } from '@/lib/bankCheck';

export default function BankCheckForm({ bucket, balanceAt, history = [], onSave, onCancel }) {
  const [form, setForm] = useState({ bank: '', date: today() });
  const appBalance = useMemo(() => balanceAt(form.date), [balanceAt, form.date]);
  const check = form.bank === '' ? null : compareWithBank(appBalance, form.bank);
  const submit = adjust => onSave({ ...check, date: form.date, adjust });
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Saldo no extrato do banco (R$)">
          <input
            required
            autoFocus
            type="number"
            step="0.01"
            value={form.bank}
            onChange={e => setForm(f => ({ ...f, bank: e.target.value }))}
            className="field"
          />
        </Field>
        <Field label="Data do extrato">
          <input required type="date" max={today()} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className="field" />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="tile">
          <span className="block text-xs text-muted">No app</span>
          <strong className="num">{brl(appBalance)}</strong>
        </div>
        <div className="tile">
          <span className="block text-xs text-muted">No banco</span>
          <strong className="num">{check ? brl(check.bank) : '—'}</strong>
        </div>
        <div className="tile">
          <span className="block text-xs text-muted">Diferença</span>
          <strong className={`num ${!check ? '' : check.status === 'ok' ? 'text-good' : check.status === 'small' ? 'text-warn' : 'text-bad'}`}>
            {check ? `${check.diff > 0 ? '+' : check.diff < 0 ? '−' : ''}${brl(Math.abs(check.diff))}` : '—'}
          </strong>
        </div>
      </div>
      {check && (
        <p className={`flex gap-2 rounded-xl p-3 text-[13px] ${check.status === 'ok' ? 'bg-good/10 text-good' : 'bg-warn/10 text-warn'}`}>
          {check.status === 'ok' ? <CheckCircle2 size={16} className="shrink-0" /> : <AlertTriangle size={16} className="shrink-0" />}
          {check.status === 'ok'
            ? 'Bateu (diferença de até 5 centavos é arredondamento do banco).'
            : check.diff > 0
              ? `O banco tem ${brl(check.diff)} a mais. "Ajustar" lança um aporte de ajuste de saldo em ${dateLabel(form.date)}.`
              : `O banco tem ${brl(-check.diff)} a menos. "Ajustar" lança um saque de correção em ${dateLabel(form.date)}.`}
        </p>
      )}
      {history.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-muted">Últimas conferências</p>
          <ul className="space-y-1 text-sm">
            {[...history]
              .reverse()
              .slice(0, 4)
              .map(h => (
                <li key={h.date} className="flex justify-between rounded-lg bg-surface2 px-3 py-1.5">
                  <span>{dateLabel(h.date)}</span>
                  <span className="num">
                    diferença {h.diff >= 0 ? '+' : '−'}
                    {brl(Math.abs(h.diff))}
                    {h.adjusted ? ' · ajustado' : ''}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
        <button type="submit" className="btn-secondary" disabled={!check}>
          Só registrar
        </button>
        {check && check.status !== 'ok' && (
          <button type="button" className="btn-primary" onClick={() => submit(true)}>
            Ajustar o app para {brl(check.bank)}
          </button>
        )}
      </div>
      <p className="text-[11px] text-faint">{bucket.name}: compare com o saldo BRUTO do banco (antes do imposto), que é o que o app mostra no topo.</p>
    </form>
  );
}
