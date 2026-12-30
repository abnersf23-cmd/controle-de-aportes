// Retrospectiva do ano: quanto você aportou, quanto rendeu, meses seguidos aportando, maior gasto
// por categoria e quanto a reserva cresceu. Só somas do que já está gravado (sem IA). Função pura.
import { round } from './finance';
import { categoryById, categoryOf, learnedCategories } from './categories';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const pad = n => String(n).padStart(2, '0');

// O ano que a tela abre: em janeiro ainda é o ano que acabou de fechar.
export const reviewYear = (now = new Date()) => (now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());

// `points`: linha do tempo do patrimônio investido (sem a conta corrente), um ponto por mês,
// com { month, balance, flow, events } (a mesma do Início, investedTimeline).
// `expenses`: registros de Gastos mensais (um por mês). `quick`: gastos rápidos da conta.
// `reserve`: { start, end, months: { start, end } } já calculado (saldo da reserva e meses cobertos).
export function yearReview({ year, points = [], accountId = null, expenses = [], quick = [], reserve = null, now = new Date() }) {
  const y = String(year);
  const months = MONTHS.map((label, i) => ({ month: `${y}-${pad(i + 1)}`, label }));
  const byMonth = Object.fromEntries(points.map(p => [p.month, p]));
  // Aporte do mês: o que entrou nos investimentos (aportes do plano, avulsos e compras).
  // Saques e vendas aparecem à parte, para não esconder o esforço do mês.
  const aportes = months.map(m => {
    const evs = (byMonth[m.month]?.events || []).filter(e => e.asset !== accountId);
    const inn = round(evs.filter(e => e.amount > 0).reduce((s, e) => s + e.amount, 0));
    const out = round(-evs.filter(e => e.amount < 0).reduce((s, e) => s + e.amount, 0));
    return { ...m, value: inn, out };
  });
  const current = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const counted = aportes.filter(a => a.month <= current);
  const total = round(counted.reduce((s, a) => s + a.value, 0));
  const withdrawn = round(counted.reduce((s, a) => s + a.out, 0));

  // Meses seguidos aportando: a maior sequência do ano e a de agora.
  let best = 0,
    run = 0,
    bestFrom = null,
    runFrom = null;
  for (const a of counted) {
    if (a.value > 0) {
      if (!run) runFrom = a.month;
      run += 1;
      if (run > best) {
        best = run;
        bestFrom = runFrom;
      }
    } else if (a.month !== current) run = 0;
  }
  const monthsWith = counted.filter(a => a.value > 0).length;

  // Rendeu: saldo do fim do ano − saldo do fim do ano anterior − o que entrou de dinheiro novo.
  const prevPoint = points.filter(p => p.month < `${y}-01`).slice(-1)[0];
  const yearPoints = points.filter(p => p.month.startsWith(y));
  const last = yearPoints.slice(-1)[0];
  const startBal = round(prevPoint?.balance || 0);
  const endBal = round(last?.balance || startBal);
  const flow = round(yearPoints.reduce((s, p) => s + (p.flow || 0), 0));
  const earned = round(endBal - startBal - flow);
  const strongest = [...counted].sort((a, b) => b.value - a.value)[0];

  // Gastos por categoria: contas da planilha + gastos rápidos da conta corrente.
  const learned = learnedCategories(expenses);
  const cats = {};
  for (const r of expenses.filter(r => String(r.month).startsWith(y)))
    for (const i of r.items || []) {
      const v = (Number(i.vale) || 0) + (Number(i.pagamento) || 0);
      if (v > 0 && String(i.name || '').trim()) {
        const c = categoryOf(i, learned);
        cats[c] = round((cats[c] || 0) + v);
      }
    }
  // Gastos rápidos guardam a categoria pelo nome ("mercado extra", "lazer"): ficam com esse nome.
  for (const w of quick.filter(w => String(w.date).startsWith(y))) {
    const name = String(w.category || 'outros')
      .trim()
      .toLowerCase();
    const c = categoryById(name).id === name ? name : `rapido:${name}`;
    cats[c] = round((cats[c] || 0) + (Number(w.amount) || 0));
  }
  const spent = round(Object.values(cats).reduce((s, v) => s + v, 0));
  const categories = Object.entries(cats)
    .map(([id, value]) => ({ ...labelOf(id), value, pct: spent ? (value / spent) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);

  return {
    year: Number(year),
    partial: Number(year) === now.getFullYear() && now.getMonth() < 11,
    aportes,
    total,
    withdrawn,
    monthsWith,
    streak: { best, from: bestFrom, now: run },
    start: startBal,
    end: endBal,
    flow,
    earned,
    strongest: strongest?.value > 0 ? strongest : null,
    categories,
    spent,
    topCategory: categories[0] || null,
    reserve: reserve ? { ...reserve, growth: round((reserve.end || 0) - (reserve.start || 0)) } : null
  };
}

function labelOf(id) {
  if (!id.startsWith('rapido:')) return categoryById(id);
  const name = id.slice(7);
  return { id, label: name.charAt(0).toUpperCase() + name.slice(1), color: '#0EA5E9' };
}
