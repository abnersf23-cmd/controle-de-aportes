// Como a Cifra aparece agora: qual cara, qual efeito, quão gordinha. Só regras, sem tela.
import { brl } from './finance';

// Metas que deixam o porquinho um pouco mais gordinho (sutil, até 16% mais largo).
export const FAT_STEPS = [10000, 25000, 50000, 100000];
export function fatFor(invested) {
  const n = FAT_STEPS.filter(v => Number(invested) >= v).length;
  return 1 + 0.04 * n;
}
export const fatLabel = invested => {
  const next = FAT_STEPS.find(v => Number(invested) < v);
  return next ? `O porquinho engorda um pouco de novo quando o investido passar de ${brl(next)}.` : 'O porquinho já está no tamanho máximo.';
};

const dayDiff = (from, to) => Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);

// Clima do mês: 'suor' (mês fechando negativo) | 'animado' (salário chegando em até 2 dias) | null.
export function climate(facts) {
  if (!facts) return null;
  if (facts.hasAccount && facts.projected < 0) return 'suor';
  const today = facts.today;
  const soon = (facts.incomes || []).some(i => today && i.date && dayDiff(today, i.date) >= 0 && dayDiff(today, i.date) <= 2);
  return soon ? 'animado' : null;
}

// Decide o desenho a partir do humor pedido pela tela (calma | feliz | pensando | alerta | comemorando)
// e do que está acontecendo (look). Devolve { mood, cls, effect }.
// look: { event: {type}, sleeping, looking, climate, pending }
export function resolveFace(mood, look = {}) {
  const ev = look.event?.type;
  if (ev === 'aporte') return { mood: 'feliz', cls: 'cf-fill', effect: 'aporte' };
  if (ev === 'gasto') return { mood: 'ai', cls: 'cf-ouch', effect: 'gasto' };
  if (ev === 'meta') return { mood: 'comemorando', cls: '', effect: null };
  if (mood === 'calma') {
    if (look.sleeping) return { mood: 'dormindo', cls: 'cf-calm', effect: null };
    if (look.looking) return { mood: 'olhando', cls: '', effect: null };
    if (look.climate === 'animado') return { mood: 'feliz', cls: 'cf-hopping', effect: null };
    return { mood: 'feliz', cls: 'cf-calm', effect: null };
  }
  if (mood === 'alerta' && look.climate === 'suor' && !look.pending) return { mood: 'suor', cls: '', effect: null };
  if (mood === 'feliz') return { mood: 'feliz', cls: 'cf-hopping', effect: null };
  if (['pensando', 'alerta', 'comemorando'].includes(mood)) return { mood, cls: '', effect: null };
  return { mood: 'feliz', cls: 'cf-calm', effect: null };
}
