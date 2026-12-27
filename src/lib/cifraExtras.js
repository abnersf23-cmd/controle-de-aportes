// Cifra: respostas prontas que os temas comemorativos sugerem, e as funções novas
// (proventos, renda passiva, reserva, resumo do mês). Funções puras, sem IA.
// Os números vêm de `facts` (hooks/useCifra), montados com as mesmas funções das telas.
import { aporteCapacity } from './aporte';
import { brl, round } from './finance';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthName = m => (m ? MONTHS[Number(m.slice(5, 7)) - 1] : '');
const monthYear = m => (m ? `${SHORT[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}` : '');
const dateMonthYear = d => (d ? `${SHORT[d.getMonth()]}/${d.getFullYear()}` : '');
const pctText = v => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const bigLabel = v => (v >= 1e6 ? `${String(v / 1e6).replace('.', ',')} milhão` : v >= 1000 ? `${String(v / 1000).replace('.', ',')} mil` : brl(v));

// Para quê é o gasto (muda só a frase).
function motive(t) {
  if (/\bmae|maes\b/.test(t)) return 'o presente do Dia das Mães';
  if (/\bpai|pais\b/.test(t)) return 'o presente do Dia dos Pais';
  if (/namorad/.test(t)) return 'o Dia dos Namorados';
  if (/natal|presentes/.test(t)) return 'os presentes de Natal';
  if (/presente/.test(t)) return 'o presente';
  if (/carnaval/.test(t)) return 'o Carnaval';
  if (/junina|arraia/.test(t)) return 'a festa junina';
  if (/black/.test(t)) return 'a Black Friday';
  return null;
}

// `t`: frase sem acento e em minúsculas; `amount`: primeiro valor da frase.
export function parseExtra(t, amount) {
  if (/\b(gastei|comprei|paguei|lanca|lancar|lance|anota|anotar|anote)\b/.test(t)) return null;
  if (/renda passiva|viver de renda|(proventos|dividendos|renda) (ja )?(cobre|cobrem|paga|pagam)|cobrir (a|o|minha|meu|as|os) /.test(t))
    return { type: 'renda-passiva' };
  if (/provento|dividendo|\bjcp\b|quanto (eu )?(vou|vai) (receber|cair) (de|dos|nos) fii/.test(t)) return { type: 'proventos' };
  if (/\breserva\b|termometro|emergencia/.test(t)) return { type: 'reserva' };
  if (/revis\w* (as |minhas |das )?metas|metas (do|para o|pro) ano|planejar o ano|ano que vem|ano novo/.test(t)) return { type: 'revisar-metas' };
  if (/(resumo|fechamento|balanco) (do|deste|desse|de) mes|resumo mensal|como (foi|fechou|esta|ta|anda) o mes|mes passado|resumo do mes/.test(t))
    return { type: 'resumo', previous: /passad|anterior|ultimo mes/.test(t) };
  if (/quanto (os |meus |o |a )?(investimentos?|carteira|dinheiro|patrimonio)? ?(rendeu|renderam|rendem) (no|este|esse|neste|nesse) mes/.test(t))
    return { type: 'resumo', focus: 'rendeu' };
  if (/(cresc|evolu)\w* .*(patrimonio|carteira|dinheiro|investimentos)|patrimonio (cresceu|evoluiu)|quanto (eu )?(ja )?cresci|desde o (comeco|inicio)/.test(t))
    return { type: 'crescimento' };
  if (
    /quanto (eu )?(posso|da pra|da para|consigo) gastar|da (pra|para) (comprar|gastar)|posso (comprar|gastar)|cabe no (orcamento|bolso)|me pergunte se da|^da\?*$|quanto (eu )?(posso|da pra|da para) (dar|pagar) (de|no|num|em) presente|gastar (com|no|em|nos) presente/.test(
      t
    )
  )
    return { type: 'livre', amount: amount || null, motivo: motive(t) };
  return null;
}

// Quanto dá para gastar agora sem mexer no aporte que falta nem no colchão da conta.
// Passo a passo: previsto no fim do mês − colchão = pode sair da conta;
// − o que falta aportar no mês (a parte que sai da conta) = livre para gastar.
export function freeToSpend(f = {}) {
  const cap = aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct });
  const share = Math.min(0.99, Math.max(0, (Number(f.accountPct) || 0) / 100));
  const planLeft = round(Math.max(0, Number(f.plan?.missing) || 0) * (1 - share));
  const free = round(Math.max(0, cap.canLeave - planLeft));
  return { ...cap, planLeft, free: Math.floor(free / 10) * 10 };
}

function livreAnswer(intent, f) {
  if (!f.hasAccount)
    return { text: 'Para dizer quanto cabe, preciso da conta corrente ativa (é dela que eu tiro o previsto do mês).', mood: 'alerta', goTo: 'conta' };
  const s = freeToSpend(f);
  const steps = `Conta: previsto no fim do mês ${brl(s.projected)} − colchão ${brl(s.cushion)}${s.planLeft > 0 ? ` − aporte que falta ${brl(s.planLeft)}` : ''} = ${brl(s.free)} livres.`;
  const para = intent.motivo ? ` para ${intent.motivo}` : '';
  if (intent.amount) {
    const v = intent.amount;
    if (v <= s.free)
      return {
        text: `Dá. ${brl(v)}${para} cabe sem mexer no aporte nem no colchão: sobram ${brl(round(s.free - v))} livres. ${steps} Quando comprar, diga "gastei ${v} em ${intent.motivo ? 'presente' : 'compras'}" que eu lanço.`,
        mood: 'feliz',
        glow: 'previsto'
      };
    if (v <= s.canLeave)
      return {
        text: `Dá, mas só adiando parte do aporte do mês: ${brl(v)} passa ${brl(round(v - s.free))} do que está livre. ${steps} Se puder esperar o próximo salário, melhor.`,
        mood: 'alerta',
        glow: 'previsto'
      };
    if (v <= s.projected)
      return {
        text: `Apertado: ${brl(v)} só cabe usando o colchão da conta (${brl(s.cushion)}) e sem aportar o que falta. Se aparecer um gasto, falta dinheiro. ${steps}`,
        mood: 'alerta',
        glow: 'previsto'
      };
    return {
      text: `Não dá este mês: ${brl(v)} deixaria a conta negativa em ${brl(round(v - Math.max(0, s.projected)))} no fim do mês. ${steps}`,
      mood: 'alerta',
      glow: 'previsto'
    };
  }
  if (s.free <= 0)
    return {
      text: `Este mês não sobra nada livre${para} sem mexer no aporte ou no colchão. ${steps}${s.canLeave > 0 ? ` Adiando o aporte, daria até ${brl(Math.floor(s.canLeave / 10) * 10)}.` : ''}`,
      mood: 'alerta',
      glow: 'previsto'
    };
  return {
    text: `Dá para gastar até ${brl(s.free)}${para} sem comprometer o aporte do mês nem o colchão. ${steps}${intent.motivo === 'a Black Friday' || !intent.motivo ? ' Antes de comprar, me pergunte: "dá para comprar um fone de 300?".' : ''}`,
    mood: 'feliz',
    glow: 'previsto'
  };
}

function growthAnswer(f) {
  const g = f.growth;
  if (!g) return { text: 'Ainda não há aportes para mostrar o crescimento.', mood: 'calma', goTo: 'evolucao' };
  const month = f.monthGrowth;
  return {
    text: `Desde ${monthYear(g.from)}, o patrimônio investido foi de ${brl(g.start)} para ${brl(g.now)}: ${g.growth >= 0 ? '+' : '−'}${brl(Math.abs(g.growth))}. Do total de hoje, ${brl(g.invested)} são aportes seus e ${brl(g.gain)} vieram de rendimento.${month ? ` Neste mês: ${month.delta >= 0 ? '+' : '−'}${brl(Math.abs(month.delta))}.` : ''}`,
    mood: g.growth >= 0 ? 'feliz' : 'calma',
    goTo: 'evolucao'
  };
}

function reviewGoalsAnswer(f) {
  const g = f.goals;
  const next = (g?.rows || []).filter(r => !r.reached).slice(0, 2);
  const plus = (f.goalsPlus?.rows || []).filter(r => !r.reached);
  const reserve = f.reserve;
  const parts = [];
  parts.push(f.plan?.monthly ? `Plano de aporte hoje: ${brl(f.plan.monthly)}/mês.` : 'Você ainda não tem plano de aporte mensal.');
  for (const r of next) parts.push(`${bigLabel(r.target)}: faltam ${brl(r.missing)}${r.date ? `, chega em ${dateMonthYear(r.date)}` : ''}.`);
  const first = next[0] && plus.find(r => r.target === next[0].target);
  if (first?.date && next[0].date) {
    const gain = (next[0].date.getFullYear() - first.date.getFullYear()) * 12 + next[0].date.getMonth() - first.date.getMonth();
    if (gain > 0)
      parts.push(
        `Com +${brl(f.goalsPlusStep || 100)}/mês, os ${bigLabel(next[0].target)} chegam ${gain} ${gain === 1 ? 'mês' : 'meses'} antes (${dateMonthYear(first.date)}).`
      );
  }
  if (reserve?.target > 0) parts.push(`Reserva: ${pctText(reserve.progress)} da meta de ${reserve.months} meses.`);
  if (f.passiveGoal) parts.push(`Renda passiva: cobre ${pctText(f.passiveGoal.covered)} de ${brl(f.passiveGoal.target)}.`);
  parts.push('Para mudar o plano, diga "muda o plano para 700".');
  return { text: `Revisão para o ano novo. ${parts.join(' ')}`, mood: 'feliz', goTo: 'carteira/metas' };
}

function summaryAnswer(intent, f) {
  const c = intent.previous ? f.closingPrev : f.closing;
  if (!c) return { text: 'Ainda estou juntando os números do mês.', mood: 'calma' };
  const p = c.patrimony;
  const name = monthName(c.month);
  if (intent.focus === 'rendeu')
    return {
      text: `Em ${name} os investimentos renderam ${p.earned >= 0 ? '' : '−'}${brl(Math.abs(p.earned))} até agora (variação de ${brl(p.change)}, tirando ${brl(c.contributed)} de aportes${c.withdrawn > 0 ? ` e somando ${brl(c.withdrawn)} de saques` : ''}).`,
      mood: p.earned >= 0 ? 'feliz' : 'calma',
      goTo: 'fechamento'
    };
  const over = (c.over || []).map(x => x.label).join(', ');
  const plan = c.plan?.monthly > 0 ? ` Plano: ${brl(c.plan.actual)} de ${brl(c.plan.monthly)}.` : '';
  return {
    text: `${c.closed ? 'Fechamento' : 'Parcial'} de ${name}: contas ${brl(c.sheet.bills)}${c.sheet.billsDelta ? ` (${c.sheet.billsDelta > 0 ? '+' : '−'}${brl(Math.abs(c.sheet.billsDelta))} vs mês anterior)` : ''}, aportou ${brl(c.contributed)}, rendeu ${brl(p.earned)}; patrimônio ${p.change >= 0 ? '+' : '−'}${brl(Math.abs(p.change))}${p.changePct != null ? ` (${pctText(p.changePct)})` : ''}.${plan}${c.sheet.savingsRate != null ? ` Guardou ${pctText(c.sheet.savingsRate)} da renda.` : ''}${over ? ` Passou do orçamento em: ${over}.` : ''}`,
    mood: over ? 'alerta' : 'calma',
    goTo: 'fechamento'
  };
}

function proventosAnswer(f) {
  const cal = f.proventos?.calendar || [];
  const cur = cal.find(m => m.current);
  const next = cal.filter(m => !m.past && !m.current && m.total > 0).slice(0, 2);
  const inc = f.proventos?.passive?.monthly || 0;
  if (!cal.some(m => m.total > 0))
    return { text: 'Ainda não tenho proventos dos seus FIIs e ações (as cotações trazem esse histórico).', mood: 'calma', goTo: 'acoes' };
  const curText = cur
    ? `${monthName(cur.month)[0].toUpperCase()}${monthName(cur.month).slice(1)}: ${brl(cur.total)}${cur.expected > 0 ? ` (${brl(cur.expected)} previsto)` : ''}.`
    : '';
  return {
    text: `${curText} ${next.map(m => `${monthName(m.month)}: ~${brl(m.total)}`).join(' · ')}. Média de hoje: ${brl(inc)}/mês. Previsto = cotas de hoje × o que o ativo pagou no mesmo mês do ano passado (valor bruto, muda todo mês).`,
    mood: 'calma',
    goTo: 'acoes'
  };
}

function passiveAnswer(f) {
  const g = f.passiveGoal;
  const inc = f.proventos?.passive?.monthly || 0;
  if (!g)
    return {
      text: `Hoje seus proventos dão ~${brl(inc)}/mês. Defina a meta em FIIs e Ações > "Renda passiva cobre…" (ex.: a conta de internet) que eu acompanho.`,
      mood: 'calma',
      goTo: 'acoes'
    };
  if (g.reached) return { text: `Meta batida! Os proventos (~${brl(g.income)}/mês) já cobrem ${g.label || brl(g.target)}. 🎉`, mood: 'feliz', goTo: 'acoes' };
  return {
    text: `Os proventos (~${brl(g.income)}/mês) cobrem ${pctText(g.covered)} de ${g.label ? `${g.label} (${brl(g.target)})` : brl(g.target)}. Faltam ${brl(g.missingIncome)}/mês${g.extraNeeded ? `: com o rendimento de hoje (${pctText(g.yieldMonthly * 100)} ao mês sobre o que você pagou), seriam mais ${brl(g.extraNeeded)} em FIIs e ações` : ''}.${g.date ? ` Seguindo o plano e reinvestindo os proventos, chega em ${dateMonthYear(g.date)} (estimativa).` : ''}`,
    mood: 'calma',
    goTo: 'acoes'
  };
}

export const RESERVE_LEVELS = [
  { min: 0, id: 'perigo', label: 'Perigo', tone: 'bad', text: 'menos de 1 mês de gastos' },
  { min: 1, id: 'atencao', label: 'Atenção', tone: 'warn', text: 'de 1 a 3 meses' },
  { min: 3, id: 'quase', label: 'Quase lá', tone: 'info', text: 'de 3 meses até a meta' },
  { min: Infinity, id: 'protegido', label: 'Protegido', tone: 'good', text: 'meta atingida' }
];
// Nível do termômetro: pelos meses cobertos e pela meta escolhida.
export function reserveLevel(covered = 0, targetMonths = 6) {
  if (covered >= targetMonths) return RESERVE_LEVELS[3];
  if (covered >= 3) return RESERVE_LEVELS[2];
  if (covered >= 1) return RESERVE_LEVELS[1];
  return RESERVE_LEVELS[0];
}

function reserveAnswer(f) {
  const r = f.reserve;
  if (!r || !r.average)
    return { text: 'Preencha suas contas em Gastos mensais para eu calcular quantos meses a reserva cobre.', mood: 'calma', goTo: 'gastos' };
  const lv = reserveLevel(r.covered, r.months);
  return {
    text: `Termômetro da reserva: ${lv.label}. Você tem ${brl(r.balance)}, que cobrem ${r.covered.toLocaleString('pt-BR')} ${r.covered === 1 ? 'mês' : 'meses'} de gastos (média de ${brl(r.average)}/mês). Meta: ${r.months} meses = ${brl(r.target)}.${r.missing > 0 ? ` Faltam ${brl(r.missing)}${r.monthsToGoal ? `, cerca de ${r.monthsToGoal} ${r.monthsToGoal === 1 ? 'mês' : 'meses'} no ritmo do plano` : ''}.` : ' 🎉'}`,
    mood: lv.tone === 'bad' || lv.tone === 'warn' ? 'alerta' : 'feliz',
    glow: 'reserva',
    goTo: 'carteira'
  };
}

export function extraAnswer(intent, f = {}) {
  switch (intent.type) {
    case 'livre':
      return livreAnswer(intent, f);
    case 'crescimento':
      return growthAnswer(f);
    case 'revisar-metas':
      return reviewGoalsAnswer(f);
    case 'resumo':
      return summaryAnswer(intent, f);
    case 'proventos':
      return proventosAnswer(f);
    case 'renda-passiva':
      return passiveAnswer(f);
    case 'reserva':
      return reserveAnswer(f);
    default:
      return null;
  }
}
export const EXTRA_TYPES = ['livre', 'crescimento', 'revisar-metas', 'resumo', 'proventos', 'renda-passiva', 'reserva'];
