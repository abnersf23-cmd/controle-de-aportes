// Reserva de emergência: quanto você tem, quantos meses de gastos isso cobre e o nível do
// termômetro. Usada pelo card da reserva, pelo termômetro do Início e pelo Cifra.
import { reserveStatus } from './assistant';
import { bucketBalance, bucketCategory, round } from './finance';
import { reserveLevel } from './cifraExtras';

// Por padrão, contam como reserva os buckets das categorias Cofrinhos e Caixa, MENOS a conta
// corrente: ela continua com o nome "Caixa", mas é o dinheiro das contas do mês, não reserva.
// (Se você escolheu os buckets no lápis do card, vale a sua escolha.)
export const defaultReserveIds = (buckets = []) =>
  buckets
    .filter(b => b.kind !== 'stocks' && b.kind !== 'account' && !b.archived && ['Cofrinhos', 'Caixa'].includes(b.category || bucketCategory(b.name)))
    .map(b => b.id);

// `settings`: preferências do assistente (reserveMonths, reserveBuckets).
// `average`: gasto médio por mês (averageMonthlyBills). `contribution`: aporte sugerido do mês.
export function reserveSummary({ buckets = [], records = [], extras = [], withdrawals = [], settings = {}, average = 0, contribution = 0, asOf = new Date() }) {
  const trading = buckets.filter(b => b.kind !== 'stocks');
  const ids = settings.reserveBuckets || defaultReserveIds(trading);
  const chosen = trading.filter(b => ids.includes(b.id));
  const balance = round(chosen.reduce((s, b) => s + bucketBalance(b, records, extras, withdrawals, asOf).balance, 0));
  const monthlyIn = round((Number(contribution) * chosen.reduce((s, b) => s + (Number(b.percentage) || 0), 0)) / 100);
  const months = Number(settings.reserveMonths) || 6;
  const st = reserveStatus(balance, average, months, monthlyIn);
  return { ids, balance, average, months, monthlyIn, ...st, level: reserveLevel(st.covered, months) };
}
