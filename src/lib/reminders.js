// Lembretes do Windows: decide QUAIS avisos mandar agora (contas que vencem hoje ou amanhã,
// salário que cai hoje, conferência com o banco no começo do mês). Função pura; quem mostra a
// notificação é o hook useReminders. Cada aviso tem uma chave e vai uma vez só por dia.
import { brl } from './finance';

export const REMINDERS_KEY = 'lembretes';
export const REMINDER_DEFAULTS = { contas: true, vespera: false, salario: true, conferencia: true, hora: '09:00' };
export const SENT_KEY = 'lembretes-enviados';

const pad = n => String(n).padStart(2, '0');
const lastDayOf = month => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
const dueDate = (month, b) => `${month}-${pad(Math.min(Number(b.due) || lastDayOf(month), lastDayOf(month)))}`;
const addDay = date => {
  const d = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const minutes = hhmm => {
  const [h, m] = String(hhmm || '09:00')
    .split(':')
    .map(Number);
  return (h || 0) * 60 + (m || 0);
};

// `months`: [{ month, bills, incomes }] do mês atual e do próximo (para o "vence amanhã" na virada).
// `now`: Date. `sent`: { chave: data em que foi enviado }. `checkedThisMonth`: já conferiu com o banco.
export function dueReminders({ settings = REMINDER_DEFAULTS, months = [], now = new Date(), sent = {}, checkedThisMonth = false } = {}) {
  const cfg = { ...REMINDER_DEFAULTS, ...settings };
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (now.getHours() * 60 + now.getMinutes() < minutes(cfg.hora)) return [];
  const tomorrow = addDay(today);
  const out = [];
  const bills = months.flatMap(m => (m.bills || []).map(b => ({ ...b, date: dueDate(m.month, b) }))).filter(b => Number(b.left) > 0);
  if (cfg.contas) {
    const todayBills = bills.filter(b => b.date === today);
    if (todayBills.length)
      out.push({
        key: `contas-${today}`,
        title: todayBills.length === 1 ? `${todayBills[0].name} vence hoje` : `${todayBills.length} contas vencem hoje`,
        body: `${todayBills.map(b => `${b.name} ${brl(b.left)}`).join(' · ')}. Clique para abrir e marcar como paga.`,
        go: 'gastos'
      });
    const late = bills.filter(b => b.date < today);
    if (late.length)
      out.push({
        key: `atrasadas-${today}`,
        title: late.length === 1 ? `${late[0].name} está atrasada` : `${late.length} contas atrasadas`,
        body: `${late.map(b => `${b.name} ${brl(b.left)}`).join(' · ')}.`,
        go: 'gastos'
      });
  }
  if (cfg.vespera) {
    const next = bills.filter(b => b.date === tomorrow);
    if (next.length)
      out.push({
        key: `vespera-${tomorrow}`,
        title: next.length === 1 ? `${next[0].name} vence amanhã` : `${next.length} contas vencem amanhã`,
        body: `${next.map(b => `${b.name} ${brl(b.left)}`).join(' · ')}.`,
        go: 'gastos'
      });
  }
  if (cfg.salario) {
    const inc = months.flatMap(m => m.incomes || []).filter(i => i.date === today && Number(i.amount) > 0);
    for (const i of inc)
      out.push({ key: `entrada-${i.key || i.label}-${today}`, title: `${i.label} cai hoje`, body: `${brl(i.amount)} na conta corrente.`, go: 'conta' });
  }
  if (cfg.conferencia && now.getDate() <= 5 && !checkedThisMonth)
    out.push({
      key: `conferencia-${today.slice(0, 7)}`,
      title: 'Hora de conferir com o banco',
      body: 'Digite o saldo de cada banco numa tela só e veja se o app bate.',
      go: 'conta/conferencia'
    });
  return out.filter(r => !sent[r.key]);
}

// Tira do registro de enviados o que tem mais de 40 dias (para não crescer para sempre).
export function pruneSent(sent = {}, now = new Date()) {
  const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 40);
  const key = `${limit.getFullYear()}-${pad(limit.getMonth() + 1)}-${pad(limit.getDate())}`;
  return Object.fromEntries(Object.entries(sent).filter(([, d]) => d >= key));
}

// Já conferiu com o banco neste mês? (alguma conferência guardada nos buckets com data do mês)
export const checkedInMonth = (buckets = [], month) => buckets.some(b => (b.bank_checks || []).some(c => String(c.date || '').startsWith(month)));
