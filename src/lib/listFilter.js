// Filtro e páginas para as listas do app (lançamentos de um bucket, saques e gastos, operações).
// Função pura: recebe a lista e o filtro e devolve só o que passa. A paginação usa paginate().
import { nameKey } from './text';

export const PERIODS = [
  { value: 'tudo', label: 'Tudo' },
  { value: 'mes', label: 'Este mês' },
  { value: '3m', label: '3 meses' },
  { value: '12m', label: '12 meses' }
];

const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Primeiro dia que entra no período (AAAA-MM-DD), ou '' para "Tudo".
export function periodStart(period, today = new Date()) {
  if (period === 'mes') return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-01`;
  if (period === '3m') return key(new Date(today.getFullYear(), today.getMonth() - 2, 1));
  if (period === '12m') return key(new Date(today.getFullYear(), today.getMonth() - 11, 1));
  return '';
}

export function filterList(items = [], { query = '', type = 'tudo', period = 'tudo', today = new Date() } = {}, { getDate, getText, getType }) {
  const from = periodStart(period, today);
  const q = nameKey(query);
  return items.filter(it => {
    if (type !== 'tudo' && getType(it) !== type) return false;
    if (from && String(getDate(it) || '').slice(0, 10) < from) return false;
    if (q && !nameKey(getText(it)).includes(q)) return false;
    return true;
  });
}
