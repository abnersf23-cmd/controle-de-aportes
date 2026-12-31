// Ações novas do Cifra gravando no banco (IndexedDB falso): cada uma grava e o Desfazer volta
// exatamente como estava.
process.env.TZ = 'America/Sao_Paulo';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './database';
import { runAppAction } from './cifraApp';
import { onCifraEvent } from '@/lib/cifraEvents';
import { today } from '@/lib/dates';

const month = today().slice(0, 7);
const conta = { id: 'acc', name: 'Conta', kind: 'account', percentage: 0, account_since: '2026-01-01', created_date: '2026-01-01' };
const cofrinho = {
  id: 'cof',
  name: 'Cofrinho',
  kind: 'normal',
  percentage: 50,
  rate_type: 'cdi',
  base_rate: 14,
  cdi_percentage: 100,
  created_date: '2026-01-01'
};
const tesouro = { id: 'tes', name: 'Tesouro', kind: 'normal', percentage: 50, rate_type: 'selic', base_rate: 14.25, created_date: '2026-01-01' };
const tudo = async () =>
  Object.fromEntries(
    await Promise.all(
      ['buckets', 'records', 'extras', 'withdrawals', 'stocks', 'goals', 'expenses', 'fixed', 'settings'].map(async t => [t, await db[t].toArray()])
    )
  );

describe('ações do Cifra no banco', () => {
  beforeEach(async () => {
    for (const t of ['buckets', 'records', 'extras', 'withdrawals', 'stocks', 'goals', 'expenses', 'fixed', 'settings', 'snapshots']) await db[t]?.clear();
    await db.buckets.bulkAdd([conta, cofrinho, tesouro]);
    await db.expenses.add({ id: 'e1', month, items: [{ id: 'luz', name: 'Luz', vale: 0, pagamento: 150, due: 10 }], fixed_applied: [] });
    await db.stocks.add({ id: 'mx', ticker: 'MXRF11', type: 'fii', contributions: [{ id: 'c0', kind: 'buy', quantity: 10, amount: 98, date: '2026-10-01' }] });
  });

  it('conta parcelada: entra na planilha como parcelada, avisa a tela e o Desfazer tira', async () => {
    const antes = await tudo();
    const ev = vi.fn();
    const off = onCifraEvent(ev);
    const r = await runAppAction({ kind: 'conta-nova', month, name: 'TV', value: 120, half: 30, due: 15, tipo: 'parcelada', parcels: 10 });
    off();
    const rec = await db.expenses.where('month').equals(month).first();
    const tv = rec.items.find(i => i.name === 'TV');
    expect(tv).toMatchObject({ pagamento: 120, vale: 0, due: 15 });
    expect(tv.fixed_id).toBeTruthy();
    const fx = await db.fixed.get(tv.fixed_id);
    expect(fx.parcels).toBe(10);
    expect(ev).toHaveBeenCalledWith(expect.objectContaining({ type: 'planilha' }));
    await r.undo();
    expect(await tudo()).toEqual(antes);
  });

  it('muda o valor da conta e remove', async () => {
    const antes = await tudo();
    const r1 = await runAppAction({ kind: 'conta-editar', month, itemId: 'luz', patch: { pagamento: 180 } });
    expect((await db.expenses.get('e1')).items[0].pagamento).toBe(180);
    await r1.undo();
    const r2 = await runAppAction({ kind: 'conta-remover', month, itemId: 'luz' });
    expect((await db.expenses.get('e1')).items).toHaveLength(0);
    await r2.undo();
    expect(await tudo()).toEqual(antes);
  });

  it('Desfazer da planilha não apaga o que você editou depois', async () => {
    const r = await runAppAction({ kind: 'conta-nova', month, name: 'Academia', value: 90, half: 30, due: 5, tipo: 'unica' });
    // você muda a Luz na tela depois da ação do Cifra
    const rec = await db.expenses.get('e1');
    await db.expenses.update('e1', { items: rec.items.map(i => (i.id === 'luz' ? { ...i, pagamento: 170 } : i)) });
    await expect(r.undo()).rejects.toThrow(/Desfeito em parte/);
    const depois = await db.expenses.get('e1');
    expect(depois.items.find(i => i.id === 'luz').pagamento).toBe(170); // sua edição ficou
  });

  it('Desfazer da planilha volta tudo quando ninguém mexeu depois', async () => {
    await db.expenses.add({ id: 'e2', month: '2000-01', items: [{ id: 'x', name: 'Outra', vale: 0, pagamento: 10 }], fixed_applied: [] });
    const antes = await tudo();
    const r = await runAppAction({ kind: 'conta-nova', month, name: 'Academia', value: 90, half: 30, tipo: 'fixa' });
    await db.expenses.update('e2', { items: [{ id: 'x', name: 'Outra', vale: 0, pagamento: 99 }] }); // outro mês, sem relação
    await r.undo();
    const depois = await tudo();
    expect(depois.fixed).toEqual(antes.fixed);
    expect((await db.expenses.get('e1')).items).toEqual(antes.expenses.find(e => e.id === 'e1').items);
    expect((await db.expenses.get('e2')).items[0].pagamento).toBe(99);
  });

  it('compra de cotas sai da conta e o Desfazer tira as duas coisas', async () => {
    const r = await runAppAction({ kind: 'compra-cotas', stockId: 'mx', quantity: 10, amount: 98, ticker: 'MXRF11', fromAccount: true });
    const s = await db.stocks.get('mx');
    expect(s.contributions).toHaveLength(2);
    const w = await db.withdrawals.toArray();
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ amount: 98, type: 'aporte', bucket_id: 'acc' });
    await r.undo();
    expect((await db.stocks.get('mx')).contributions).toHaveLength(1);
    expect(await db.withdrawals.count()).toBe(0);
  });

  it('venda maior que as cotas é recusada', async () => {
    await expect(runAppAction({ kind: 'venda-cotas', stockId: 'mx', quantity: 50, amount: 490, ticker: 'MXRF11' })).rejects.toThrow(/apenas 10/);
  });

  it('taxa do bucket muda só a taxa (não o % do plano) e volta', async () => {
    const updateBucket = (id, data) => db.buckets.update(id, data);
    const r = await runAppAction({ kind: 'taxa-bucket', bucketId: 'cof', patch: { cdi_percentage: 102 } }, { ops: { updateBucket } });
    const b = await db.buckets.get('cof');
    expect(b.cdi_percentage).toBe(102);
    expect(b.percentage).toBe(50);
    await r.undo();
    expect(await db.buckets.get('cof')).toEqual(cofrinho);
  });

  it('ajuste de saldo lança só a diferença e o Desfazer apaga', async () => {
    const r = await runAppAction({ kind: 'ajuste-saldo', target: 1000, current: 900 });
    const e = await db.extras.toArray();
    expect(e).toHaveLength(1);
    expect(e[0].amount).toBe(100);
    await r.undo();
    expect(await db.extras.count()).toBe(0);
  });

  it('corrige e apaga gasto', async () => {
    await db.withdrawals.add({ id: 'w1', bucket_id: 'acc', amount: 20, date: today(), type: 'gasto', category: 'transporte', note: 'Uber' });
    const r = await runAppAction({ kind: 'gasto-editar', id: 'w1', amount: 25 });
    expect((await db.withdrawals.get('w1')).amount).toBe(25);
    await r.undo();
    expect((await db.withdrawals.get('w1')).amount).toBe(20);
    const r2 = await runAppAction({ kind: 'gasto-apagar', id: 'w1' });
    expect(await db.withdrawals.get('w1')).toBeUndefined();
    await r2.undo();
    expect((await db.withdrawals.get('w1')).amount).toBe(20);
  });

  it('aporte do mês pelo plano e o Desfazer volta o registro e a conta', async () => {
    const antes = await tudo();
    const mark = async (bucket, total, rate, amount) => {
      const cur = await db.records.where('month').equals(month).first();
      const item = { bucket_id: bucket.id, amount, date: today() };
      if (cur) await db.records.update(cur.id, { allocations: [...cur.allocations, item] });
      else await db.records.add({ id: 'r1', month, planned_total: total, allocations: [item] });
      await db.withdrawals.add({
        id: `w-${bucket.id}`,
        bucket_id: 'acc',
        amount,
        date: today(),
        type: 'aporte',
        origin: { kind: 'aporte', key: `aporte-${month}-${bucket.id}` }
      });
    };
    const r = await runAppAction(
      {
        kind: 'aporte-mes',
        total: 500,
        itens: [
          { id: 'cof', amount: 250 },
          { id: 'tes', amount: 250 }
        ]
      },
      { ops: { mark } }
    );
    expect((await db.records.toArray())[0].allocations).toHaveLength(2);
    expect(await db.withdrawals.count()).toBe(2);
    await r.undo();
    const depois = await tudo();
    expect(depois.records).toEqual(antes.records);
    expect(depois.withdrawals).toEqual(antes.withdrawals);
  });

  it('meta nova, meta de renda e colchão', async () => {
    const r1 = await runAppAction({ kind: 'meta-nova', target: 5000, name: 'Viagem' });
    expect(await db.goals.count()).toBe(1);
    await r1.undo();
    expect(await db.goals.count()).toBe(0);
    const r2 = await runAppAction({ kind: 'meta-renda', patch: { target: 500 } });
    expect((await db.settings.get('rendaPassiva')).value.target).toBe(500);
    await r2.undo();
    expect(await db.settings.get('rendaPassiva')).toBeUndefined();
    await db.settings.put({ key: 'assistant', value: { keepPct: 20, keepMin: 100 } });
    const r3 = await runAppAction({ kind: 'colchao', patch: { keepMin: 300 } });
    expect((await db.settings.get('assistant')).value).toEqual({ keepPct: 20, keepMin: 300 });
    await r3.undo();
    expect((await db.settings.get('assistant')).value).toEqual({ keepPct: 20, keepMin: 100 });
  });

  it('perfil guarda nome e aniversário', async () => {
    const r = await runAppAction({ kind: 'perfil', patch: { nome: 'Abner', aniversario: '05-10' } });
    expect((await db.settings.get('perfil')).value).toMatchObject({ nome: 'Abner', aniversario: '05-10' });
    await r.undo();
    expect(await db.settings.get('perfil')).toBeUndefined();
  });

  it('ação desconhecida não é desta lista', async () => {
    expect(await runAppAction({ kind: 'outra-coisa' })).toBe(null);
  });
});
