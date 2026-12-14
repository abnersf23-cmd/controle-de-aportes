// Formulários da conta corrente: depósito manual e ajuste de saldo.
import { useState } from 'react';
import { DEPOSIT_TYPES } from '@/db/account';
import { today } from '@/lib/dates';
import { brl, round } from '@/lib/finance';

// Aceita "1.236,01", "1236,01" e "1236.01".
export const parseMoney = v => {
  const s = String(v ?? '').trim();
  if (!s) return NaN;
  const clean = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return Number(clean.replace(/[^\d.-]/g, ''));
};

const Actions = ({ onCancel, label }) => (
  <div className="flex justify-end gap-2">
    <button type="button" onClick={onCancel} className="btn-secondary">
      Cancelar
    </button>
    <button className="btn-primary">{label}</button>
  </div>
);

// Depósito manual: entra como entrada do mês, com a data e o tipo escolhidos.
export function DepositForm({ onSave, onCancel }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState(DEPOSIT_TYPES[0]);
  const [date, setDate] = useState(today());
  const value = parseMoney(amount);
  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        if (value > 0) onSave({ amount: round(value), note, category, date });
      }}
    >
      <p className="text-sm text-muted">Dinheiro que entrou fora do salário. Conta como entrada do mês.</p>
      <label className="label">
        Valor (R$)
        <input required autoFocus inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className="field" placeholder="0,00" />
      </label>
      <label className="label">
        De quem / descrição
        <input value={note} onChange={e => setNote(e.target.value)} maxLength={60} className="field" placeholder="Ex.: Pix do João, reembolso do almoço" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Tipo
          <select value={category} onChange={e => setCategory(e.target.value)} className="field">
            {DEPOSIT_TYPES.map(t => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="label">
          Data
          <input required type="date" max={today()} value={date} onChange={e => setDate(e.target.value)} className="field" />
        </label>
      </div>
      <Actions onCancel={onCancel} label={`Lançar depósito${value > 0 ? ` de ${brl(value)}` : ''}`} />
    </form>
  );
}

// Ajuste de saldo: você digita o saldo do banco e o app lança só a diferença, hoje.
export function AdjustForm({ current, onSave, onCancel }) {
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const value = parseMoney(target);
  const diff = Number.isFinite(value) ? round(value - current) : null;
  const same = diff != null && Math.abs(diff) < 0.005;
  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        if (diff != null && !same) onSave({ target: round(value), note });
      }}
    >
      <p className="text-sm text-muted">
        Para quando o saldo do app não bate com o do banco (centavos de rendimento, tarifa, um gasto esquecido). Não é saque nem depósito.
      </p>
      <div className="flex justify-between text-sm">
        <span className="text-muted">Saldo no app hoje</span>
        <strong className="num">{brl(current)}</strong>
      </div>
      <label className="label">
        Saldo real no banco agora (R$)
        <input required autoFocus inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} className="field" placeholder="0,00" />
      </label>
      <label className="label">
        Motivo (opcional)
        <input value={note} onChange={e => setNote(e.target.value)} maxLength={60} className="field" placeholder="Ex.: conferido com o extrato do banco" />
      </label>
      {diff != null && (
        <p className="tile text-sm text-muted">
          {same
            ? 'Os saldos já batem. Nada a ajustar.'
            : `Vai lançar um ajuste de ${diff > 0 ? '+' : '−'}${brl(Math.abs(diff))} hoje. Ele aparece no extrato como "Ajuste" e não conta como entrada nem como gasto do mês.`}
        </p>
      )}
      <Actions onCancel={onCancel} label="Lançar ajuste" />
    </form>
  );
}
