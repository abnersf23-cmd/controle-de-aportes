import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { ACCOUNT_KIND } from '@/lib/account';

// A conta corrente, se estiver ativa (null se não).
export function useAccountBucket() {
  return useLiveQuery(async () => (await db.buckets.where('kind').equals(ACCOUNT_KIND).first()) || null, []);
}

// Caixinha "saiu da conta corrente" / "caiu na conta corrente" nos formulários de aporte,
// compra, venda e saque. Só aparece com a conta corrente ativa e fora da própria conta.
export default function AccountLink({ account, bucketId, checked, onChange, label, className = 'col-span-2' }) {
  if (!account || account.id === bucketId) return null;
  return (
    <label className={`flex min-h-[40px] items-center gap-2 text-sm ${className}`}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" />
      {label}
    </label>
  );
}
