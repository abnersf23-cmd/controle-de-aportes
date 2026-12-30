// "Próximos 7 dias" do Início: o que entra (salário, vale) e o que vence (contas em aberto),
// de hoje até daqui a `days` dias, juntando o mês atual com o próximo quando a semana vira o mês.
// Contas atrasadas aparecem primeiro, com a data de hoje. Função pura.
import { round } from './finance';

const pad = n => String(n).padStart(2, '0');
const lastDayOf = month => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
const addDays = (date, n) => {
  const d = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
// Dia de vencimento de uma conta virando data. Sem dia, vence no último dia do mês.
const billDate = (month, b) => `${month}-${pad(Math.min(Number(b.due) || lastDayOf(month), lastDayOf(month)))}`;

// `months`: [{ month, incomes, bills }] (o atual e, se quiser, o próximo).
export function nextDays({ today, months = [], days = 7 }) {
  const end = addDays(today, days - 1);
  const out = [];
  for (const { month, incomes = [], bills = [] } of months) {
    for (const i of incomes)
      if (i.date >= today && i.date <= end && Number(i.amount) > 0)
        out.push({ key: i.key || `${i.date}-${i.label}`, date: i.date, label: i.label, kind: 'entra', amount: round(Number(i.amount)) });
    for (const b of bills) {
      if (!(Number(b.left) > 0)) continue;
      const date = billDate(month, b);
      const late = b.status === 'atrasada' || date < today;
      if (!late && (date < today || date > end)) continue;
      out.push({
        key: b.key,
        date: late ? today : date,
        due: date,
        label: b.name,
        kind: late ? 'atrasada' : 'vence',
        partial: b.paid > 0,
        amount: -round(Number(b.left))
      });
    }
  }
  const rank = { atrasada: 0, vence: 1, entra: 1 };
  return out.sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind] || a.label.localeCompare(b.label));
}

// Rótulo curto do dia: "Hoje", "Amanhã" ou "dd/mm".
export function dayTag(date, today) {
  if (date === today) return 'Hoje';
  if (date === addDays(today, 1)) return 'Amanhã';
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}
