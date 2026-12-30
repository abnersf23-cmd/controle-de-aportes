// Mês de férias (CLT). Funções puras, testadas em ferias.test.js.
//
// A ideia em uma frase: as férias são pagas adiantadas (até 2 dias antes do início), então
// o salário que pagaria os dias de férias não vem depois. O app descobre qual mês fica
// descoberto e quanto guardar das férias para as CONTAS desse mês (nunca o salário inteiro).
//
// Tudo fica no plano de renda (settings 'renda'), que já entra no backup:
//   payRef: 'atual' | 'anterior'  → o pagamento é do mês trabalhado atual ou do anterior
//   trabalho: { bruto, inicio, fim, escala, diasSemana, pct, divisor, intervalo, mesesAdicional, adicionalHolerite }
//   ferias: { 'AAAA-MM': { start, dias, vender, adiant13, valeNormal, valorReal, off } }
// Os números do trabalho são estimativas pela CLT; o valor real (holerite) sempre manda.
import { isBusinessDay } from './businessDays';
import { round } from './finance';

const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = k => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
};
const monthOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const shiftMonth = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthOf(d);
};
const daysInMonth = month => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

// ---------- Trabalho ----------
export const ESCALAS = {
  '5x2': { label: '5x2', perWeek: 5 },
  '6x1': { label: '6x1', perWeek: 6 },
  '12x36': { label: '12x36', perWeek: 3.5 },
  '4x2': { label: '4x2', perWeek: 7 * (4 / 6) },
  outra: { label: 'Outra', perWeek: null }
};
export const WORK_DEFAULTS = {
  bruto: 0,
  inicio: '',
  fim: '',
  escala: '5x2',
  diasSemana: 5,
  pct: 20, // adicional noturno da CLT (art. 73)
  divisor: 220, // horas no mês de quem faz 44 h por semana
  intervalo: 60, // minutos de intervalo que caem dentro do horário noturno
  mesesAdicional: 12, // meses com adicional nos últimos 12 (entra na média das férias)
  adicionalHolerite: '' // valor real do último holerite: se preenchido, manda
};
export const workOf = plan => ({ ...WORK_DEFAULTS, ...(plan?.trabalho || {}) });

// Pagamento referente ao mês atual ou ao anterior. Sem resposta: 5º dia útil costuma pagar o
// mês anterior; as outras regras, o mês atual.
export const payRefOf = plan =>
  plan?.payRef === 'anterior' || plan?.payRef === 'atual' ? plan.payRef : plan?.payRule === 'quinto_dia_util' ? 'anterior' : 'atual';

const toMin = t => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
// Minutos do turno entre 22h e 5h (horário noturno urbano da CLT), já sem o intervalo.
export function nightMinutes(inicio, fim, intervalo = 60) {
  let a = toMin(inicio),
    b = toMin(fim);
  if (a == null || b == null || a === b) return 0;
  if (b < a) b += 1440;
  let n = 0;
  for (let t = a; t < b; t++) {
    const x = t % 1440;
    if (x >= 1320 || x < 300) n++;
  }
  return n > 0 ? Math.max(0, n - Math.max(0, Number(intervalo) || 0)) : 0;
}
// Dias trabalhados num mês médio (30,44 dias corridos).
export function workDays(w = WORK_DEFAULTS) {
  const per = w.escala === 'outra' ? Math.min(7, Math.max(0, Number(w.diasSemana) || 0)) : (ESCALAS[w.escala]?.perWeek ?? 5);
  return round((30.44 * per) / 7);
}
// Adicional noturno do mês: horas noturnas (cada uma de 52 min 30 s) × dias × valor da hora × %.
export function nightBonus(w = WORK_DEFAULTS) {
  const minutes = nightMinutes(w.inicio, w.fim, w.intervalo);
  const hours = minutes / 52.5;
  const days = workDays(w);
  const hourValue = (Number(w.bruto) || 0) / (Number(w.divisor) || 220);
  const estimate = round(hours * days * hourValue * ((Number(w.pct) || 0) / 100));
  const real = w.adicionalHolerite !== '' && w.adicionalHolerite != null && Number(w.adicionalHolerite) >= 0 ? Number(w.adicionalHolerite) : null;
  const monthly = real ?? estimate;
  const months = Math.min(12, Math.max(0, Number(w.mesesAdicional) || 0));
  return {
    minutes,
    hours: round(hours),
    days,
    estimate,
    monthly: round(monthly),
    fromPayslip: real != null,
    average: round((monthly * months) / 12),
    has: minutes > 0
  };
}

// ---------- Férias ----------
export const VACATION_DEFAULTS = { start: '', dias: 30, vender: false, adiant13: false, valeNormal: true, valorReal: '', off: {} };
export const DIAS_OPCOES = [30, 20, 15, 14, 10, 5];

const firstBusinessDay = month => {
  const d = fromKey(`${month}-01`);
  while (!isBusinessDay(d)) d.setDate(d.getDate() + 1);
  return d;
};
// Pagas até 2 dias antes do início (art. 145). Em dia sem banco, no dia útil anterior.
export function vacationPayDate(start) {
  const d = fromKey(start);
  d.setDate(d.getDate() - 2);
  while (!isBusinessDay(d)) d.setDate(d.getDate() - 1);
  return keyOf(d);
}

// Erros de regra (CLT art. 134 e 143): mostrados na tela, sem travar o cálculo.
export function vacationWarnings(v) {
  const out = [];
  if (v.vender && v.dias + 10 > 30) out.push('Vender 10 dias só dá se, somando com os dias de férias, der até 30. Com venda, escolha 20 dias de férias.');
  if (v.dias < 14 && v.dias !== 30) out.push('Se for dividir as férias, um dos períodos precisa ter pelo menos 14 dias e os outros pelo menos 5.');
  return out;
}

// Tudo de um mês de férias. `month`: o mês marcado em Gastos mensais.
export function vacationPlan(month, plan = {}) {
  const v = { ...VACATION_DEFAULTS, ...(plan?.ferias?.[month] || {}) };
  const dias = DIAS_OPCOES.includes(Number(v.dias)) ? Number(v.dias) : 30;
  const vender = !!v.vender && dias + 10 <= 30;
  const startKey = v.start && v.start.slice(0, 7) === month ? v.start : keyOf(firstBusinessDay(month));
  const w = workOf(plan);
  const night = nightBonus(w);
  const net = Number(plan?.net) || 0;
  const vale = plan?.hasVale ? Number(plan?.vale) || 0 : 0;
  const bruto = Number(w.bruto) || 0;

  // Dias de férias em cada mês do calendário.
  const perMonth = {};
  const d = fromKey(startKey);
  for (let i = 0; i < dias; i++) {
    const m = monthOf(d);
    perMonth[m] = (perMonth[m] || 0) + 1;
    d.setDate(d.getDate() + 1);
  }
  d.setDate(d.getDate() - 1);
  const end = keyOf(d);

  // Mês descoberto: o salário dos dias de férias não vem. Ele cairia no mesmo mês (pagamento do
  // mês atual) ou no seguinte (pagamento do mês anterior). Mês inteiro de férias = salário zerado.
  const shift = payRefOf(plan) === 'anterior' ? 1 : 0;
  const holes = Object.entries(perMonth).map(([worked, days]) => {
    const factor = days >= daysInMonth(worked) ? 0 : Math.max(0, (30 - days) / 30);
    return {
      worked,
      payMonth: shiftMonth(worked, shift),
      days,
      factor: round(factor * 10000) / 10000,
      salary: round(net * factor),
      vale: v.valeNormal ? vale : round(vale * factor)
    };
  });

  // Valor das férias: (salário + média do adicional) × dias/30, mais 1/3. Desconto de INSS/IR
  // estimado pela proporção do salário normal (líquido ÷ bruto), sem tabela de imposto.
  const base = bruto + night.average;
  const ferias = round((base * dias) / 30);
  const terco = round(ferias / 3);
  const ratio = bruto + night.monthly > 0 ? Math.min(1, (net + vale) / (bruto + night.monthly)) : 1;
  const desconto = round((ferias + terco) * (1 - ratio));
  const abono = vender ? round(((base * 10) / 30) * (4 / 3)) : 0; // venda de 10 dias + 1/3, sem desconto
  const decimo = v.adiant13 ? round(base / 2) : 0; // 1ª parcela do 13º, sem desconto
  const estimated = round(ferias + terco - desconto + abono + decimo);
  const real = Number(v.valorReal) > 0 ? round(Number(v.valorReal)) : null;
  return {
    month,
    start: startKey,
    startGuessed: !(v.start && v.start.slice(0, 7) === month),
    end,
    dias,
    vender,
    adiant13: !!v.adiant13,
    valeNormal: !!v.valeNormal,
    payDate: vacationPayDate(startKey),
    perMonth,
    holes,
    night,
    amounts: { base: round(base), ferias, terco, desconto, abono, decimo, ratio: round(ratio * 1000) / 1000, estimated },
    total: real ?? estimated,
    fromPayslip: real != null,
    off: v.off || {},
    warnings: vacationWarnings({ ...v, dias })
  };
}

export const vacationMonths = plan => Object.keys(plan?.ferias || {}).sort();

// Efeito das férias nas entradas de um mês: entrada "Férias" (se o pagamento cai nele) e
// quanto do salário e do vale ainda vem (1 = normal). Usado por scheduledIncomes.
export function vacationEffects(month, plan = {}) {
  const out = { entries: [], salaryFactor: 1, valeFactor: 1, holes: [] };
  for (const vm of vacationMonths(plan)) {
    const vp = vacationPlan(vm, plan);
    if (vp.payDate.slice(0, 7) === month && vp.total > 0)
      out.entries.push({ key: `ferias-${vm}`, kind: 'ferias', label: 'Férias (líquido)', date: vp.payDate, amount: vp.total });
    for (const h of vp.holes)
      if (h.payMonth === month) {
        out.salaryFactor = Math.min(out.salaryFactor, h.factor);
        if (!vp.valeNormal) out.valeFactor = Math.min(out.valeFactor, h.factor);
        out.holes.push({ ...h, vacation: vm });
      }
  }
  return out;
}

// Quanto separar das férias: para cada mês descoberto, contas previstas em Gastos mensais
// (vale + pagamento de cada conta, menos as que você desmarcou) − o que ainda entra (vale + salário).
// `records`: os meses de Gastos mensais. Mês sem planilha ainda: usa as contas fixas do último mês
// conhecido antes dele (`fallbackItems`), para dar uma ideia.
export function setAside(vp, records = [], fallbackItems = []) {
  const rows = vp.holes.map(h => {
    const rec = records.find(r => r.month === h.payMonth);
    const items = (rec?.items?.length ? rec.items : fallbackItems).filter(i => String(i.name || '').trim());
    const bills = items.map(i => ({
      id: i.id,
      name: i.name,
      value: round((Number(i.vale) || 0) + (Number(i.pagamento) || 0)),
      off: !!vp.off[`${h.payMonth}-${i.id}`]
    }));
    const contas = round(bills.filter(b => !b.off).reduce((s, b) => s + b.value, 0));
    // Valor digitado só naquele mês (Gastos mensais / Conta corrente) manda sobre a estimativa.
    const salary = Number(rec?.income_30) > 0 ? Number(rec.income_30) : h.salary;
    const vale = Number(rec?.income_15) > 0 ? Number(rec.income_15) : h.vale;
    const entra = round(salary + vale);
    return {
      ...h,
      salary,
      vale,
      edited: { salary: Number(rec?.income_30) > 0, vale: Number(rec?.income_15) > 0 },
      bills,
      guessed: !rec?.items?.length,
      contas,
      entra,
      separar: round(Math.max(0, contas - entra))
    };
  });
  return { rows, total: round(rows.reduce((s, r) => s + r.separar, 0)) };
}

// Últimas contas conhecidas antes de um mês (para meses futuros sem planilha).
export function lastKnownItems(records = [], month) {
  const prev = records.filter(r => r.month <= month && r.items?.length).sort((a, b) => b.month.localeCompare(a.month))[0];
  return prev?.items || [];
}

// Avisos do Cifra para as férias marcadas, a partir de hoje. Só cálculo, sem IA.
export function vacationReminders(plan = {}, records = [], today) {
  const out = [];
  const days = (a, b) => Math.round((fromKey(a) - fromKey(b)) / 86400000);
  for (const vm of vacationMonths(plan)) {
    const vp = vacationPlan(vm, plan);
    const sep = setAside(vp, records, lastKnownItems(records, vm));
    if (vp.adiant13 && today.slice(0, 4) === vm.slice(0, 4) && today.slice(5, 7) === '11') out.push({ kind: '13', vacation: vm, decimo: vp.amounts.decimo });
    const lastHole = vp.holes[vp.holes.length - 1];
    if (lastHole && lastHole.payMonth < today.slice(0, 7)) continue; // já passou
    const toPay = days(vp.payDate, today);
    const holeNames = [...new Set(vp.holes.map(h => h.payMonth))];
    if (toPay > 0 && toPay <= 45) out.push({ kind: 'antes', vacation: vm, days: toPay, separar: sep.total, holes: holeNames, payDate: vp.payDate });
    else if (toPay <= 0 && toPay >= -7) out.push({ kind: 'caiu', vacation: vm, separar: sep.total, holes: holeNames, total: vp.total, payDate: vp.payDate });
    for (const r of sep.rows) {
      if (r.payMonth === today.slice(0, 7) && r.separar > 0)
        out.push({ kind: 'descoberto', vacation: vm, month: r.payMonth, separar: r.separar, entra: r.entra });
    }
  }
  return out;
}
