// Lançamento rápido em qualquer bucket: escolhe Aporte ou Saque, digita o valor e pronto.
// A data já vem como hoje e a conta corrente já vem marcada (o dinheiro sai dela no aporte e
// volta para ela no saque). Nota e categoria ficam em "Mais opções", para quem quiser.
// Se errar, o aviso que aparece depois de salvar tem o botão "Desfazer", e cada linha em
// "Lançamentos" na página do bucket também tem.
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Field } from '@/components/ui/Bits';
import AccountLink, { useAccountBucket } from '@/components/conta/AccountLink';
import { today } from '@/lib/dates';
import { brl } from '@/lib/finance';
import { DEFAULT_WITHDRAWAL_CATEGORIES, matchCategory } from '@/lib/withdrawalCategories';

export default function QuickMoveForm({ bucket, balance, initial = 'aporte', categories = DEFAULT_WITHDRAWAL_CATEGORIES, onSave, onCancel }) {
  const [kind, setKind] = useState(initial);
  const [form, setForm] = useState({ amount: '', date: today(), note: '', category: 'outros' });
  const [more, setMore] = useState(false);
  const [useAccount, setUseAccount] = useState(true);
  const account = useAccountBucket();
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const linked = !!account && account.id !== bucket.id && useAccount;
  const amount = Number(form.amount) || 0;
  const after = balance == null ? null : kind === 'aporte' ? balance + amount : balance - amount;
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave({
          kind,
          bucket_id: bucket.id,
          amount: form.amount,
          date: form.date,
          note: form.note,
          type: 'saque',
          category: matchCategory(form.category, categories),
          fromAccount: kind === 'aporte' && linked,
          toAccount: kind === 'saque' && linked
        });
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de lançamento">
        {[
          ['aporte', 'Aporte', ArrowDownLeft, 'border-good bg-good/10 text-good'],
          ['saque', 'Saque', ArrowUpRight, 'border-warn bg-warn/10 text-warn']
        ].map(([v, l, Icon, on]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={kind === v}
            onClick={() => setKind(v)}
            className={`flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-bold transition ${kind === v ? on : 'border-line text-muted hover:text-ink'}`}
          >
            <Icon size={16} /> {l}
          </button>
        ))}
      </div>
      <Field label="Valor (R$)">
        <input
          required
          autoFocus
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          value={form.amount}
          onChange={e => set('amount', e.target.value)}
          className="field num text-2xl font-bold"
          placeholder="0,00"
        />
      </Field>
      {after != null && amount > 0 && (
        <p className="text-[13px] text-muted">
          {bucket.name} fica com <strong className={`num ${after < -1 ? 'text-bad' : 'text-ink'}`}>{brl(after)}</strong>
          {after < -1 ? ' (mais do que tem: o app vai recusar)' : ''}.
        </p>
      )}
      <AccountLink
        account={account}
        bucketId={bucket.id}
        checked={useAccount}
        onChange={setUseAccount}
        label={kind === 'aporte' ? 'O dinheiro saiu da conta corrente' : 'O dinheiro caiu na conta corrente'}
        className=""
      />
      {!more ? (
        <button type="button" className="text-xs font-semibold text-accent underline" onClick={() => setMore(true)}>
          Mais opções (data, nota{kind === 'saque' ? ', categoria' : ''})
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data">
            <input required type="date" max={today()} value={form.date} onChange={e => set('date', e.target.value)} className="field" />
          </Field>
          <Field label="Nota (opcional)">
            <input value={form.note} onChange={e => set('note', e.target.value)} className="field" placeholder="ex.: aporte do 13º" />
          </Field>
          {kind === 'saque' && (
            <Field label="Categoria" className="col-span-2">
              <input list="quick-cats" value={form.category} onChange={e => set('category', e.target.value)} className="field" />
              <datalist id="quick-cats">
                {categories.map(c => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
        <button type="submit" className="btn-primary">
          {kind === 'aporte' ? 'Lançar aporte' : 'Lançar saque'}
        </button>
      </div>
    </form>
  );
}
