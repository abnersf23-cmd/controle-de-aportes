// "Quanto dá para aportar este mês?" e o simulador da aba Aportes. Funções puras.
//
// A conta, passo a passo:
//   previsto no fim do mês (saldo de hoje + entradas que ainda caem − contas que faltam pagar)
//   − colchão na conta (o maior entre keepPct% do previsto e keepMin reais)
//   = pode sair da conta
//   ÷ (1 − % da conta corrente no plano)   ← essa parte do aporte não sai da conta
//   = dá para aportar, arredondado para baixo de R$ 10 em R$ 10.
import { round } from './finance';

const num = v => Number(v) || 0;

export function aporteCapacity({ projected = 0, keepPct = 20, keepMin = 100, accountPct = 0 } = {}) {
  const prev = round(num(projected));
  const cushion = prev > 0 ? round(Math.min(prev, Math.max((prev * num(keepPct)) / 100, num(keepMin)))) : 0;
  const canLeave = round(Math.max(0, prev - cushion));
  const share = Math.min(0.99, Math.max(0, num(accountPct) / 100));
  const gross = round(canLeave / (1 - share));
  return { projected: prev, cushion, canLeave, share, gross, max: Math.max(0, Math.floor(gross / 10) * 10) };
}

// Simula aportar `value`: divisão pelo plano, saldo da conta no fim do mês e o aviso.
// `buckets`: os que têm % no plano. `done`: já aportado no mês. `plan`: valor do plano.
export function simulateAporte({ value = 0, projected = 0, cushion = 0, accountPct = 0, buckets = [], invested = 0, done = 0, plan = 0 } = {}) {
  const v = Math.max(0, round(num(value)));
  const share = Math.min(0.99, Math.max(0, num(accountPct) / 100));
  const leaves = round(v * (1 - share));
  const end = round(num(projected) - leaves);
  const split = buckets
    .filter(b => num(b.percentage) > 0)
    .map(b => ({
      id: b.id,
      name: b.name,
      icon: b.icon,
      percentage: num(b.percentage),
      stays: b.kind === 'account',
      amount: round((v * num(b.percentage)) / 100)
    }));
  // Em "valor de plano": o plano inclui a parte que fica na conta, `done` não.
  const total = round(num(done) / (1 - share) + v);
  let tone, message;
  if (!v) {
    tone = 'neutral';
    message = 'Sem aporte: tudo fica na conta.';
  } else if (end < 0) {
    tone = 'bad';
    message = 'Não dá: a conta ficaria negativa no fim do mês.';
  } else if (end < num(cushion) - 0.004) {
    tone = 'warn';
    message = 'Dá, mas a conta termina o mês abaixo do colchão. Fica apertado se aparecer um gasto.';
  } else {
    tone = 'good';
    message =
      num(plan) > 0
        ? total >= num(plan) - 0.004
          ? `Cabe com folga. Com isso o mês fecha em ${fmt(total)}: completa o plano de ${fmt(plan)}${total - num(plan) >= 0.005 ? ` e ${fmt(total - num(plan))} vão de aporte extra` : ''}.`
          : `Cabe com folga. Ainda faltariam ${fmt(num(plan) - total)} para completar o plano de ${fmt(plan)}.`
        : 'Cabe com folga.';
  }
  return { value: v, leaves, end, split, invested: round(num(invested) + leaves), total, tone, message };
}

const fmt = n => num(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// Meses seguidos com algum aporte, contando para trás a partir do mês atual
// (o mês atual só conta se já teve aporte; senão começa no anterior).
export function streak(actualByMonth = {}, month) {
  const prev = m => {
    const [y, mm] = m.split('-').map(Number);
    const d = new Date(y, mm - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  let m = num(actualByMonth[month]) > 0 ? month : prev(month);
  let n = 0;
  while (num(actualByMonth[m]) > 0 && n < 600) {
    n++;
    m = prev(m);
  }
  return n;
}
