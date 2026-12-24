// Conferência com o banco: você digita o saldo que aparece no extrato e o app mostra a diferença.
// Se quiser, o app lança um ajuste (aporte "ajuste de saldo" ou saque "correção"), do mesmo jeito
// que você já fazia à mão, e guarda a conferência no histórico do bucket.
import { round } from './finance';

export const CHECK_TOLERANCE = 0.05; // até 5 centavos: arredondamento do banco, conta como "bateu"

export function compareWithBank(appBalance, bankBalance) {
  const app = round(Number(appBalance) || 0);
  const bank = round(Number(bankBalance) || 0);
  const diff = round(bank - app);
  const abs = Math.abs(diff);
  const status = abs <= CHECK_TOLERANCE ? 'ok' : abs <= 1 ? 'small' : 'big';
  return { app, bank, diff, status };
}

// O lançamento que deixa o app igual ao banco na data da conferência.
// Banco com MAIS dinheiro = aporte de ajuste; com MENOS = saque de correção.
export function adjustmentFor(bucket, check, date) {
  if (!check || Math.abs(check.diff) <= CHECK_TOLERANCE) return null;
  return check.diff > 0
    ? { type: 'extra', record: { bucket_id: bucket.id, amount: check.diff, date, note: 'ajuste de saldo (conferência com o banco)' } }
    : {
        type: 'withdrawal',
        record: { bucket_id: bucket.id, amount: -check.diff, date, category: 'correção', type: 'gasto', note: 'correção (conferência com o banco)' }
      };
}

// Guarda as 12 últimas conferências no bucket.
export function withCheck(bucket, entry) {
  return [...(bucket.bank_checks || []).filter(c => c.date !== entry.date), entry].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-12);
}

export function lastCheck(bucket) {
  const list = bucket.bank_checks || [];
  return list[list.length - 1] || null;
}
