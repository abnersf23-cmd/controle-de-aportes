// Aportes avulsos e saques dos buckets: as mesmas funções servem para as telas (useFinanceData)
// e para o Cifra (db/cifra.js), assim um "aportei 86 no cofrinho" grava igual ao botão da tela.
import { db, newId, stamp } from '@/db/database';
import { round, withdrawalOverdraft, withdrawalBrl } from '@/lib/finance';
import { invalidateSnapshots } from '@/db/snapshots';
import { creditAccount, debitAccount, deleteMovement, removeByKey, restoreMovement } from '@/db/account';
import { isAccount } from '@/lib/account';
import { cifraEvent } from '@/lib/cifraEvents';

// Movimentos da conta corrente apagados junto com um aporte/saque, guardados para o "Desfazer".
export const linked = new Map();

// ---------- Aportes avulsos e saques ----------
export const addExtraContribution = async data => {
  const bucket = await db.buckets.get(data.bucket_id);
  if (!bucket) throw new Error('Selecione um bucket.');
  const payload = {
    id: newId(),
    created_date: stamp(),
    bucket_id: bucket.id,
    bucket_name: bucket.name,
    amount: round(Number(data.amount)),
    date: data.date,
    note: data.note || ''
  };
  if (bucket.rate_type === 'fed' && data.dollar_rate) {
    payload.dollar_rate = Number(data.dollar_rate);
    await db.buckets.update(bucket.id, { last_dollar_rate: Number(data.dollar_rate) });
  }
  await db.extras.add(payload);
  cifraEvent('aporte');
  await invalidateSnapshots(payload.date);
  // `fromAccount`: o dinheiro saiu da conta corrente (padrão quando ela está ativa).
  if (data.fromAccount && !isAccount(bucket))
    await debitAccount({
      key: `avulso-${payload.id}`,
      kind: 'aporte',
      amount: payload.amount,
      date: payload.date,
      type: 'aporte',
      category: 'investimento',
      note: `${data.partial ? 'Aporte parcial' : 'Aporte avulso'} em ${bucket.name}`
    });
  return payload;
};
export const deleteExtraContribution = async id => {
  const row = await db.extras.get(id);
  if (row?.origin && isAccount(await db.buckets.get(row.bucket_id))) return deleteMovement(row, 'extras');
  await db.extras.delete(id);
  linked.set(id, await removeByKey(`avulso-${id}`));
  await invalidateSnapshots(row?.date);
};

export const addWithdrawal = async data => {
  const bucket = await db.buckets.get(data.bucket_id);
  if (!bucket) throw new Error('Selecione um bucket.');
  const payload = {
    id: newId(),
    created_date: stamp(),
    bucket_id: bucket.id,
    bucket_name: bucket.name,
    amount: round(Number(data.amount)),
    date: data.date,
    type: data.type || 'gasto',
    category: data.category || 'outros',
    note: data.note || ''
  };
  if (bucket.rate_type === 'fed' && data.dollar_rate) payload.dollar_rate = Number(data.dollar_rate);
  if (!(payload.amount > 0)) throw new Error('Informe um valor maior que zero.');
  // Na conta corrente o saldo pode ficar negativo (ex.: conta paga antes do salário entrar).
  if (!isAccount(bucket)) {
    const [records, extras, withdrawals] = await Promise.all([db.records.toArray(), db.extras.toArray(), db.withdrawals.toArray()]);
    const overdraft = withdrawalOverdraft(bucket, payload, { records, extras, withdrawals });
    if (overdraft) throw new Error(overdraft);
  }
  await db.withdrawals.add(payload);
  await invalidateSnapshots(payload.date);
  // `toAccount`: o dinheiro sacado de um investimento caiu na conta corrente.
  if (data.toAccount && !isAccount(bucket))
    await creditAccount({
      key: `resgate-${payload.id}`,
      kind: 'resgate',
      amount: withdrawalBrl(payload),
      date: payload.date,
      note: `Resgate de ${bucket.name}`
    });
  return payload;
};
export const deleteWithdrawal = async id => {
  const row = await db.withdrawals.get(id);
  if (!row) return;
  if (row.origin && isAccount(await db.buckets.get(row.bucket_id))) return deleteMovement(row, 'withdrawals');
  await db.withdrawals.delete(id);
  linked.set(id, await removeByKey(`resgate-${id}`));
  await invalidateSnapshots(row?.date);
};
// "Desfazer": volta a linha apagada e, se ela tinha um movimento ligado na conta corrente, ele também.
export const restore = async (table, row) => {
  if (row?.origin && isAccount(await db.buckets.get(row.bucket_id))) return restoreMovement(row, table);
  await db[table].put(row);
  for (const l of linked.get(row.id) || []) await db[l.table].put(l.row);
  linked.delete(row.id);
  await invalidateSnapshots(row?.date);
};
