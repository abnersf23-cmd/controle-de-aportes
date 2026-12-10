// Conta corrente gravando no banco (IndexedDB falso): salário automático, contas pagas e parciais.
process.env.TZ = 'America/Sao_Paulo';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './database';
import { activateAccount, deleteMovement, getAccount, payBill, quickExpense, restoreMovement, saveIncomePlan, syncCredits, unpayBill } from './account';
import { INCOME_KEY } from '@/lib/account';

const caixa = { id: 'cx', name: 'Caixa', kind: 'normal', percentage: 10, created_date: '2026-01-01' };
const extrasOf = () => db.extras.where('bucket_id').equals('cx').toArray();
const outOf = () => db.withdrawals.where('bucket_id').equals('cx').toArray();

describe('conta corrente no banco', () => {
  beforeEach(async () => {
    for (const t of ['buckets', 'extras', 'withdrawals', 'settings', 'expenses']) await db[t].clear();
    await db.buckets.add(caixa);
  });

  it('ativar só muda o tipo do bucket e grava a data de início', async () => {
    await activateAccount('cx');
    const acc = await getAccount();
    expect(acc.id).toBe('cx');
    expect(acc.account_since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await extrasOf()).toHaveLength(0); // sem plano de renda, nada é lançado
  });

  it('lança salário e vale uma vez só, a partir da ativação', async () => {
    await db.buckets.update('cx', { kind: 'account', account_since: '2026-12-01' });
    await db.settings.put({ key: INCOME_KEY, value: { net: 3000, hasVale: true, vale: 1200, valeDay: 15, payRule: 'fim_mes' } });
    expect(await syncCredits('2026-12-14')).toBe(0);
    await syncCredits('2026-12-15');
    await syncCredits('2026-12-31');
    await syncCredits('2026-12-31');
    const rows = (await extrasOf()).sort((a, b) => a.date.localeCompare(b.date));
    expect(rows.map(r => [r.date, r.amount, r.origin.key])).toEqual([
      ['2026-12-15', 1200, 'vale-2026-12'],
      ['2026-12-30', 3000, 'salario-2026-12']
    ]);
  });

  it('mês atípico na planilha corrige o valor já lançado', async () => {
    await db.buckets.update('cx', { kind: 'account', account_since: '2026-12-01' });
    await db.settings.put({ key: INCOME_KEY, value: { net: 3000, hasVale: false, payRule: 'fim_mes' } });
    await syncCredits('2026-12-31');
    await db.expenses.add({ id: 'e1', month: '2026-12', income_30: 4500, items: [] });
    await syncCredits('2026-12-31');
    expect((await extrasOf()).map(r => r.amount)).toEqual([4500]);
  });

  it('apagar um salário automático não deixa ele voltar', async () => {
    await db.buckets.update('cx', { kind: 'account', account_since: '2026-12-01' });
    await saveIncomePlan({ net: 3000, hasVale: false, payRule: 'fim_mes' });
    await syncCredits('2026-12-31');
    const [row] = await extrasOf();
    await deleteMovement(row, 'extras');
    await syncCredits('2026-12-31');
    expect(await extrasOf()).toHaveLength(0);
  });

  it('pagar em partes soma até quitar e desmarcar devolve tudo', async () => {
    await activateAccount('cx');
    const item = { id: 'luz', name: 'Luz', vale: 0, pagamento: 200 };
    expect(await payBill('2026-12', item, 30, 50)).toEqual({ paid: 50, value: 200, full: false });
    expect(await payBill('2026-12', item, 30)).toEqual({ paid: 200, value: 200, full: true });
    await expect(payBill('2026-12', item, 30)).rejects.toThrow('já está paga');
    expect((await outOf()).map(r => r.amount).sort()).toEqual([150, 50]);
    await unpayBill('2026-12', 'luz', 30);
    expect(await outOf()).toHaveLength(0);
  });

  it('apagar uma conta paga no extrato desmarca na planilha', async () => {
    await activateAccount('cx');
    await db.expenses.add({ id: 'e1', month: '2026-12', items: [{ id: 'luz', name: 'Luz', pagamento: 200, paid_30: true }] });
    await payBill('2026-12', { id: 'luz', name: 'Luz', pagamento: 200 }, 30);
    const [row] = await outOf();
    await deleteMovement(row, 'withdrawals');
    expect((await db.expenses.get('e1')).items[0].paid_30).toBeFalsy();
  });

  it('gasto rápido exige conta ativa e valor positivo', async () => {
    await expect(quickExpense({ amount: 30 })).rejects.toThrow('Ative');
    await activateAccount('cx');
    await expect(quickExpense({ amount: 0 })).rejects.toThrow('maior que zero');
    await quickExpense({ amount: 32.5, category: 'comer fora', note: 'Pizza' });
    const [row] = await outOf();
    expect(row).toMatchObject({ amount: 32.5, category: 'comer fora', note: 'Pizza', type: 'gasto' });
  });

  it('duas sincronizações ao mesmo tempo não lançam salário nem vale em dobro', async () => {
    await db.buckets.update('cx', { kind: 'account', account_since: '2026-12-01' });
    await db.settings.put({ key: INCOME_KEY, value: { net: 3000, hasVale: true, vale: 1200, valeDay: 15, payRule: 'fim_mes' } });
    await Promise.all([syncCredits('2026-12-31'), syncCredits('2026-12-31'), syncCredits('2026-12-31')]);
    expect((await extrasOf()).map(r => r.origin.key).sort()).toEqual(['salario-2026-12', 'vale-2026-12']);
  });

  it('desfazer a exclusão de um salário tira ele da lista de pulados', async () => {
    await db.buckets.update('cx', { kind: 'account', account_since: '2026-12-01' });
    await saveIncomePlan({ net: 3000, hasVale: false, payRule: 'fim_mes' });
    await syncCredits('2026-12-31');
    const [row] = await extrasOf();
    await deleteMovement(row, 'extras');
    await restoreMovement(row, 'extras');
    expect((await db.settings.get(INCOME_KEY)).value.skipped).toEqual([]);
    // Mês atípico depois do desfazer: o valor ainda é corrigido.
    await db.expenses.add({ id: 'e1', month: '2026-12', income_30: 4500, items: [] });
    await syncCredits('2026-12-31');
    expect((await extrasOf()).map(r => r.amount)).toEqual([4500]);
  });

  it('desfazer a exclusão de uma conta paga marca de novo como paga', async () => {
    await db.buckets.update('cx', { kind: 'account', account_since: '2026-12-01' });
    await db.expenses.add({ id: 'e1', month: '2026-12', items: [{ id: 'luz', name: 'Luz', pagamento: 200, paid_30: true }] });
    await payBill('2026-12', { id: 'luz', name: 'Luz', pagamento: 200 }, 30);
    const [row] = await outOf();
    await deleteMovement(row, 'withdrawals');
    expect((await db.expenses.get('e1')).items[0].paid_30).toBe(false);
    await restoreMovement(row, 'withdrawals');
    expect(await outOf()).toHaveLength(1);
    expect((await db.expenses.get('e1')).items[0].paid_30).toBe(true);
  });
});
