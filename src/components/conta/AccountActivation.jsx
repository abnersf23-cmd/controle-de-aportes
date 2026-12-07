import { useState } from 'react';
import { Download, Landmark } from 'lucide-react';
import { useAction } from '@/components/ui/Toast';
import { activateAccount } from '@/db/account';
import { suggestAccount } from '@/lib/account';
import { brl, bucketBalance } from '@/lib/finance';
import { downloadBackup } from '@/pages/Backup';

// Primeira vez: escolher o bucket que vira a conta corrente (normalmente o Caixa).
// O histórico dele não muda; antes de ativar, o app pede um backup.
export default function AccountActivation({ data }) {
  const run = useAction();
  const options = data.buckets.filter(b => b.kind !== 'stocks');
  const [id, setId] = useState(suggestAccount(data.buckets)?.id || options[0]?.id || '');
  const [backedUp, setBackedUp] = useState(false);
  const bucket = options.find(b => b.id === id);
  const bal = bucket ? bucketBalance(bucket, data.records, data.extras, data.withdrawals) : null;
  return (
    <section className="card no-lift space-y-4 p-6">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
          <Landmark size={22} />
        </div>
        <div>
          <h2 className="text-lg font-bold">Ativar a conta corrente</h2>
          <p className="text-sm text-muted">
            O bucket escolhido deixa de ser um investimento e vira o seu saldo geral. O histórico dele continua igual: os lançamentos antigos viram o começo do
            extrato. A partir de hoje, o salário entra sozinho e as contas pagas, aportes e gastos saem sozinhos.
          </p>
        </div>
      </div>
      <label className="label">
        Qual bucket é a sua conta corrente?
        <select value={id} onChange={e => setId(e.target.value)} className="field">
          {options.map(b => (
            <option key={b.id} value={b.id}>
              {b.icon} {b.name}
            </option>
          ))}
        </select>
      </label>
      {bal && (
        <p className="rounded-xl bg-surface2 p-3 text-sm">
          Saldo hoje: <strong>{brl(bal.balance)}</strong>. Ele continua o mesmo depois de ativar.
        </p>
      )}
      <ol className="space-y-2 text-sm">
        <li className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">1.</span> Baixe um backup antes (segurança):
          <button type="button" className="btn-secondary" onClick={() => run(() => downloadBackup().then(() => setBackedUp(true)), 'Backup baixado.')}>
            <Download size={16} /> Baixar backup
          </button>
          {backedUp && <span className="chip bg-good/10 text-good">feito</span>}
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">2.</span>
          <button type="button" disabled={!backedUp || !id} className="btn-primary" onClick={() => run(() => activateAccount(id), 'Conta corrente ativada.')}>
            Ativar conta corrente
          </button>
          {!backedUp && <span className="text-xs text-faint">libera depois do backup</span>}
        </li>
      </ol>
    </section>
  );
}
