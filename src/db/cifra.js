// Ações que a Cifra faz depois do Confirmar. Cada uma usa as mesmas funções das telas
// e devolve `undo`, que desfaz exatamente o que foi feito.
import { db } from '@/db/database';
import { deleteMovement, patchIncomePlan, payBill, quickExpense, restoreIncomePlan, setSalaryDate, unpayBill } from '@/db/account';
import { PLAN_DEFAULTS } from '@/lib/plan';
import { backupAndInstall } from '@/services/appUpdate';

const setPaidFlag = async (month, itemId, half, value) => {
  const rec = await db.expenses.where('month').equals(month).first();
  if (!rec) return;
  const flag = half === 15 ? 'paid_15' : 'paid_30';
  await db.expenses.update(rec.id, { items: (rec.items || []).map(i => (i.id === itemId ? { ...i, [flag]: value } : i)) });
};

export async function runCifraAction(action, { bills = [], month } = {}) {
  if (action.kind === 'gasto') {
    const row = await quickExpense({ amount: action.amount, category: action.category, note: action.note });
    return { message: `${action.note}: saiu da conta corrente.`, undo: () => deleteMovement(row, 'withdrawals') };
  }
  if (action.kind === 'pagar') {
    const bill = bills.find(b => b.key === action.key);
    if (!bill) throw new Error('Essa conta não está mais em aberto.');
    const item = { ...bill.item, vale: Number(bill.item.vale) || 0, pagamento: Number(bill.item.pagamento) || 0 };
    // Guarda os movimentos que já existiam (pagamentos parciais antigos) para o Desfazer não apagá-los.
    const before = new Set((await db.withdrawals.toArray()).filter(w => w.origin?.key === bill.key).map(w => w.id));
    const res = await payBill(month, item, bill.half, action.amount);
    if (res.full) await setPaidFlag(month, item.id, bill.half, true);
    return {
      message: res.full ? `"${bill.name}" paga.` : `Parcial de "${bill.name}" registrado.`,
      undo: async () => {
        if (!before.size) {
          await unpayBill(month, item.id, bill.half);
        } else {
          const added = (await db.withdrawals.toArray()).filter(w => w.origin?.key === bill.key && !before.has(w.id));
          for (const w of added) await db.withdrawals.delete(w.id);
        }
        await setPaidFlag(month, item.id, bill.half, false);
      }
    };
  }
  if (action.kind === 'plano-valor') {
    const prev = { ...PLAN_DEFAULTS, ...((await db.settings.get('contributionPlan'))?.value || {}) };
    await db.settings.put({ key: 'contributionPlan', value: { ...prev, monthly: action.monthly } });
    return { message: 'Plano de aporte atualizado.', undo: () => db.settings.put({ key: 'contributionPlan', value: prev }) };
  }
  if (action.kind === 'plano-pct') {
    const all = await db.buckets.toArray();
    const prev = Object.fromEntries(all.map(b => [b.id, b.percentage]));
    await Promise.all(Object.entries(action.percentages).map(([id, pct]) => db.buckets.update(id, { percentage: Number(pct) })));
    return {
      message: 'Divisão do plano atualizada.',
      undo: () => Promise.all(Object.entries(prev).map(([id, pct]) => db.buckets.update(id, { percentage: pct })))
    };
  }
  if (action.kind === 'atualizar') {
    await backupAndInstall();
    return { message: 'Backup gravado. O app vai fechar, atualizar e abrir de novo.', undo: null };
  }
  if (action.kind === 'salario-data') {
    const before = await setSalaryDate(action.month, action.date || null);
    return { message: action.date ? 'Data do salário trocada só neste mês.' : 'Salário voltou para a regra neste mês.', undo: () => restoreIncomePlan(before) };
  }
  if (action.kind === 'salario-regra') {
    const before = await patchIncomePlan({ payRule: action.payRule });
    return { message: 'Regra do salário atualizada.', undo: () => restoreIncomePlan(before) };
  }
  if (action.kind === 'vale-dia') {
    const before = await patchIncomePlan({ valeDay: action.valeDay });
    return { message: `O vale agora cai no dia ${action.valeDay}.`, undo: () => restoreIncomePlan(before) };
  }
  throw new Error('Ação desconhecida.');
}
