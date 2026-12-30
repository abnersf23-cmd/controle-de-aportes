// "Recebi provento": lança o valor e a data reais do pagamento (do extrato da corretora).
// O registro fica no próprio ativo (stock.received, entra no backup) e, com a conta corrente
// ativa, o dinheiro entra nela como depósito ("Provento MXRF11"). Desfazer tira os dois.
import { db, newId } from './database';
import { getAccount, manualDeposit } from './account';
import { receivedEntry } from '@/lib/proventos';
import { invalidateSnapshots } from './snapshots';

export async function receiveProvento({ stockId, date, perShare, shares, toAccount = true }) {
  const stock = await db.stocks.get(stockId);
  if (!stock) throw new Error('Escolha o ativo.');
  const entry = receivedEntry({ id: newId(), date, perShare, shares });
  if (!(entry.amount > 0)) throw new Error('Informe o valor por cota e as cotas.');
  if (toAccount && (await getAccount())) {
    const dep = await manualDeposit({ amount: entry.amount, date, category: 'Outro', note: `Provento ${stock.ticker}` });
    entry.depositId = dep.id;
  }
  await db.stocks.update(stockId, { received: [...(stock.received || []), entry] });
  return { stock, entry };
}

export async function undoProvento(stockId, entryId) {
  const stock = await db.stocks.get(stockId);
  const entry = (stock?.received || []).find(r => r.id === entryId);
  if (!entry) return;
  if (entry.depositId) {
    await db.extras.delete(entry.depositId);
    await invalidateSnapshots(entry.date);
  }
  await db.stocks.update(stockId, { received: stock.received.filter(r => r.id !== entryId) });
}
