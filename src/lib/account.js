// Conta corrente: o antigo bucket "Caixa" vira o saldo geral do app.
// Funções puras (sem banco nem tela), testadas em account.test.js.
//
// Como funciona, em uma frase: a conta corrente continua sendo um bucket por dentro
// (kind: 'account'), então o saldo dela é a soma de tudo que entrou (aportes antigos e
// entradas novas) menos tudo que saiu, mais o rendimento. A novidade é que agora as
// entradas e saídas são criadas sozinhas, e cada uma guarda de onde veio em `origin`:
//   origin = { kind: 'salario' | 'vale' | 'conta' | 'aporte' | 'compra' | 'venda' | 'resgate' | 'deposito' | 'ajuste', key: '...' }
// 'deposito' = depósito manual (entrada); 'ajuste' = ajuste de saldo (fica fora dos totais do mês).
// A `key` é única: é ela que impede lançar o mesmo salário duas vezes e que permite
// desfazer exatamente o movimento certo (desmarcar "pago" apaga a saída daquela conta).
import { isBusinessDay, nextBusinessDay } from './businessDays';
import { bucketCategory, round } from './finance';
import { vacationEffects } from './ferias';

export const ACCOUNT_KIND = 'account';
export const isAccount = b => b?.kind === ACCOUNT_KIND;
export const findAccount = (buckets = []) => buckets.find(isAccount) || null;
// Sugestão para ativar: o bucket da categoria Caixa.
export const suggestAccount = (buckets = []) => buckets.find(b => b.kind !== 'stocks' && (b.category || bucketCategory(b.name)) === 'Caixa') || null;

// ---------- Plano de renda (o salário digitado uma vez) ----------
export const INCOME_KEY = 'renda';
// payDates: data do salário trocada só num mês ({ '2026-12': '2026-12-28' }), para mês atípico
// ou para a resposta que você deu ao Cifra num mês duvidoso.
export const INCOME_DEFAULTS = { net: 0, hasVale: false, vale: 0, valeDay: 15, payRule: 'fim_mes', payDates: {}, skipped: [] };
export const PAY_RULES = { ultimo_dia: 'Último dia do mês', fim_mes: 'Fim do mês (dia 30)', quinto_dia_util: '5º dia útil' };

const pad = n => String(n).padStart(2, '0');
const lastDay = month => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

// Dia do pagamento no mês. "Fim do mês" = dia 30 (ou o último dia, em fevereiro).
// "5º dia útil" conta segunda a sexta, sem feriados nacionais.
// "Último dia do mês": ver lastDayPay.
export function payDate(month, rule = 'fim_mes') {
  const [y, m] = month.split('-').map(Number);
  if (rule === 'ultimo_dia') return lastDayPay(month).date;
  if (rule === 'quinto_dia_util') {
    let count = 0;
    for (let d = 1; d <= lastDay(month); d++) {
      if (isBusinessDay(new Date(y, m - 1, d)) && ++count === 5) return `${month}-${pad(d)}`;
    }
  }
  // Fim do mês: dia 30 (ou o último dia, em fevereiro).
  return onBusinessDayBefore(month, Math.min(30, lastDay(month)));
}
// "Último dia do mês" (salário por portabilidade): cai no último dia. Se o último dia for
// segunda, sábado ou domingo, cai na sexta antes, nunca na segunda.
// Casos duvidosos (essa sexta é feriado, o último dia é feriado, ou é 31/12, que não tem
// expediente bancário): `doubt: true`. A data proposta é o dia útil anterior, e o Cifra
// pergunta antes de lançar.
const PAY_STEP_BACK = { 1: 3, 6: 1, 0: 2 }; // segunda, sábado, domingo → dias até a sexta
const bankDay = d => isBusinessDay(d) && !(d.getMonth() === 11 && d.getDate() === 31);
const dayBefore = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
const prevBankDay = d => {
  let x = d;
  while (!bankDay(x)) x = dayBefore(x);
  return x;
};
const keyOfDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function lastDayPay(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0);
  const back = PAY_STEP_BACK[last.getDay()];
  if (back == null && bankDay(last)) return { date: keyOfDate(last), doubt: false, last: keyOfDate(last) };
  if (back != null) {
    const fri = new Date(y, m - 1, last.getDate() - back);
    if (bankDay(fri)) return { date: keyOfDate(fri), doubt: false, last: keyOfDate(last) };
    return { date: keyOfDate(prevBankDay(fri)), doubt: true, reason: 'sexta-feriado', last: keyOfDate(last), friday: keyOfDate(fri) };
  }
  const reason = last.getMonth() === 11 && last.getDate() === 31 ? 'sem-banco' : 'feriado';
  return { date: keyOfDate(prevBankDay(last)), doubt: true, reason, last: keyOfDate(last) };
}

// Data do salário num mês: a trocada só naquele mês, se houver; senão a regra.
export function salaryDate(month, plan = INCOME_DEFAULTS) {
  const fixed = plan?.payDates?.[month];
  if (fixed && fixed.slice(0, 7) === month) return { date: fixed, doubt: false, fixed: true };
  const rule = plan?.payRule || 'fim_mes';
  if (rule === 'ultimo_dia') return { ...lastDayPay(month), fixed: false };
  return { date: payDate(month, rule), doubt: false, fixed: false };
}

// Vale: o dia combinado (15, se não disser). Mesma regra do salário.
export const valeDate = (month, day = 15) => onBusinessDayBefore(month, Math.min(Math.max(1, Number(day) || 15), lastDay(month)));

// Se o dia cair em fim de semana ou feriado, o dinheiro entra no dia útil ANTERIOR, nunca no seguinte.
function onBusinessDayBefore(month, day) {
  const [y, m] = month.split('-').map(Number);
  let d = day;
  while (d > 1 && !isBusinessDay(new Date(y, m - 1, d))) d--;
  return `${month}-${pad(d)}`;
}

// Entradas programadas de um mês. O valor do mês na planilha de Gastos (income_15 / income_30)
// manda, se estiver preenchido: é assim que você corrige um mês atípico (13º, hora extra).
// Vazio ou zero: vale o plano.
export function scheduledIncomes(month, plan = INCOME_DEFAULTS, record = null) {
  const p = { ...INCOME_DEFAULTS, ...plan };
  const out = [];
  const override = v => (Number(v) > 0 ? Number(v) : null);
  // Férias marcadas: entrada das férias no mês em que são pagas, e salário (e vale, se a empresa
  // não paga) menor no mês descoberto. O valor digitado só naquele mês continua mandando.
  const vac = vacationEffects(month, p);
  if (p.hasVale) {
    const amount = override(record?.income_15) ?? round((Number(p.vale) || 0) * vac.valeFactor);
    if (amount > 0) out.push({ key: `vale-${month}`, kind: 'vale', label: 'Vale (adiantamento)', date: valeDate(month, p.valeDay), amount: round(amount) });
  }
  const net = override(record?.income_30) ?? round((Number(p.net) || 0) * vac.salaryFactor);
  if (net > 0) {
    const sd = salaryDate(month, p);
    const less = vac.salaryFactor < 1 && !override(record?.income_30);
    out.push({
      key: `salario-${month}`,
      kind: 'salario',
      label: less ? 'Salário líquido (menor: férias)' : 'Salário líquido',
      date: sd.date,
      amount: round(net),
      doubt: !!sd.doubt,
      fixed: !!sd.fixed,
      ...(less ? { vacation: true } : {})
    });
  }
  out.push(...vac.entries);
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// A planilha do mês com as entradas que a conta corrente de fato lança. Campo vazio na planilha
// = o "(padrão)" que aparece nele: o vale e o salário do plano (já com férias, se houver).
// Assim o resumo da planilha, o Fechamento, o relatório do mês e o Assistente de aporte usam a
// mesma entrada da conta corrente, em vez de R$ 0. Sem salário cadastrado, a planilha fica como está.
// `since` (AAAA-MM-DD, quando a conta corrente foi ativada): obrigatório; antes disso nada entra.
export function hasIncomePlan(plan) {
  return !!plan && (Number(plan.net) > 0 || (plan.hasVale && Number(plan.vale) > 0));
}
export function withPlanIncome(record, plan, since = null) {
  // Sem conta corrente ativa (sem `since`), nada é lançado sozinho: a planilha fica como está.
  if (!record?.month || !hasIncomePlan(plan) || !since) return record;
  const start = String(since).slice(0, 10);
  if (record.month < start.slice(0, 7)) return record;
  const empty15 = !(Number(record.income_15) > 0),
    empty30 = !(Number(record.income_30) > 0);
  if (!empty15 && !empty30) return record;
  // As mesmas entradas que a conta lança: sem as que você apagou de propósito (skipped) e sem as
  // de antes do dia em que a conta corrente foi ativada (igual a pendingCredits).
  const skipped = new Set(plan.skipped || []);
  const incomes = scheduledIncomes(record.month, plan, record).filter(i => !skipped.has(i.key) && i.date >= start);
  const sum = kinds => round(incomes.filter(i => kinds.includes(i.kind)).reduce((s, i) => s + i.amount, 0));
  return {
    ...record,
    income_15: empty15 ? sum(['vale']) : record.income_15,
    income_30: empty30 ? sum(['salario', 'ferias']) : record.income_30,
    income_from_plan: { 15: empty15, 30: empty30 }
  };
}

const monthsBetween = (from, to) => {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${pad(m)}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
};

// O que falta lançar: entradas programadas com data entre `since` (dia em que a conta corrente
// foi ativada) e hoje, que ainda não existem. E as que existem com valor diferente do esperado
// (você corrigiu o mês depois que o salário já tinha entrado).
// `existing`: entradas da conta com origin.key. `skipped`: chaves que você apagou de propósito.
// Se a data do salário mudou (você trocou a regra ou a data só daquele mês), o mesmo
// lançamento muda de data: nunca vira dois. Se a data nova ainda não chegou, ele sai (`remove`)
// e volta sozinho no dia certo.
export function pendingCredits({ plan, since, today, expenses = [], existing = [] }) {
  if (!since || !today || since > today) return { create: [], update: [], remove: [] };
  const byKey = new Map(existing.filter(e => e.origin?.key).map(e => [e.origin.key, e]));
  const skipped = new Set(plan?.skipped || []);
  const create = [],
    update = [],
    remove = [];
  for (const month of monthsBetween(since.slice(0, 7), today.slice(0, 7))) {
    const record = expenses.find(r => r.month === month);
    for (const s of scheduledIncomes(month, plan, record)) {
      if (skipped.has(s.key)) continue;
      const found = byKey.get(s.key);
      if (s.date < since) continue;
      if (s.date > today) {
        if (found && month === today.slice(0, 7)) remove.push({ id: found.id, date: found.date });
        continue;
      }
      if (!found) create.push(s);
      else {
        const amountChanged = Math.abs(Number(found.amount) - s.amount) >= 0.005;
        // Só o mês atual muda de data: meses passados já aconteceram e ficam como estão.
        const dateChanged = month === today.slice(0, 7) && found.date && found.date !== s.date;
        if (amountChanged || dateChanged) update.push({ id: found.id, amount: s.amount, ...(dateChanged ? { date: s.date, oldDate: found.date } : {}) });
      }
    }
  }
  return { create, update, remove };
}

// ---------- Contas da planilha ----------
export const billKey = (month, itemId, half) => `conta-${month}-${itemId}-${half}`;
export const aporteKey = (month, bucketId) => `aporte-${month}-${bucketId}`;
export const halfValue = (item, half) => Number(half === 15 ? item.vale : item.pagamento) || 0;

// Quanto já saiu da conta para uma conta da planilha (somando os pagamentos parciais).
export function paidSoFar(withdrawals = [], key) {
  return round(withdrawals.filter(w => w.origin?.key === key).reduce((s, w) => s + (Number(w.amount) || 0), 0));
}

// Situação de uma conta num dia: 'paga', 'parcial', 'atrasada', 'hoje' ou 'aberta'.
export function billStatus({ value, paid, due, todayDay }) {
  if (value > 0 && paid >= value - 0.004) return 'paga';
  if (due && todayDay != null && due < todayDay) return 'atrasada';
  if (due && todayDay === due) return 'hoje';
  return paid > 0 ? 'parcial' : 'aberta';
}

// Lista das contas do mês com vencimento, valor que falta e situação. Uma conta com
// valor no vale e no pagamento vira duas linhas (cada metade é paga separada).
// `todayDay`: dia de hoje se o mês for o atual; null para meses futuros; 99 para passados.
// Vencimento de cada metade. A conta tem um dia só (item.due). Se ela tem valor nas duas
// metades, esse dia vale para a metade em que ele cai (até 15 = vale; depois = pagamento) e a
// outra metade vence no dia em que o dinheiro dela entra (vale ou salário). Antes as duas
// usavam o mesmo dia e a metade do salário aparecia "atrasada" no meio do mês.
export function halfDue(item, half, { month, plan = INCOME_DEFAULTS } = {}) {
  const due = Number(item.due) || null;
  const both = halfValue(item, 15) > 0 && halfValue(item, 30) > 0;
  if (!both || !due) return due;
  const own = due <= 15 ? 15 : 30;
  if (own === half) return due;
  if (!month) return half === 15 ? 15 : 30;
  const date = half === 15 ? valeDate(month, plan.valeDay) : salaryDate(month, plan).date;
  return Number(date.slice(8));
}

export function monthBills(record, withdrawals = [], todayDay = null, plan = INCOME_DEFAULTS) {
  const out = [];
  for (const item of record?.items || []) {
    if (!String(item.name || '').trim()) continue;
    for (const half of [15, 30]) {
      const value = halfValue(item, half);
      if (!(value > 0)) continue;
      const key = billKey(record.month, item.id, half);
      const flag = half === 15 ? item.paid_15 : item.paid_30;
      const paid = Math.min(value, flag ? value : paidSoFar(withdrawals, key));
      const due = halfDue(item, half, { month: record.month, plan });
      out.push({ item, half, key, name: item.name, value, paid, left: round(value - paid), due, status: billStatus({ value, paid, due, todayDay }) });
    }
  }
  return out.sort((a, b) => (a.due || 99) - (b.due || 99) || a.name.localeCompare(b.name));
}

// ---------- Extrato ----------
const REVIEW_RE = /corre[çc][ãa]o|rendimento/i;
const TRANSFER_RE = /aporte|invest|transfer/i;

const ORIGIN_LABEL = {
  salario: 'Salário',
  vale: 'Vale',
  ferias: 'Férias',
  conta: 'Conta paga',
  aporte: 'Aporte',
  compra: 'Compra de ativo',
  venda: 'Venda de ativo',
  resgate: 'Resgate de investimento',
  deposito: 'Depósito manual',
  ajuste: 'Ajuste de saldo',
  extrato: 'Importado do extrato'
};

// Entradas de outros buckets no mesmo dia e valor: é assim que um saque antigo do Caixa
// ("tirei do Caixa para aportar no PicPay") é reconhecido como transferência.
function otherEntries({ account, buckets, records, extras, stocks }) {
  const name = id => buckets.find(b => b.id === id)?.name || 'outro bucket';
  const list = [];
  for (const r of records)
    for (const a of r.allocations || [])
      if (a.bucket_id !== account.id) list.push({ date: a.date || `${r.month}-01`, amount: Number(a.amount) || 0, to: a.bucket_name || name(a.bucket_id) });
  for (const e of extras) if (e.bucket_id !== account.id) list.push({ date: e.date, amount: Number(e.amount) || 0, to: e.bucket_name || name(e.bucket_id) });
  for (const s of stocks)
    for (const c of s.contributions || []) if (c.kind !== 'sell') list.push({ date: c.date, amount: Number(c.amount) || 0, to: s.ticker });
  return list;
}

// Todos os movimentos da conta, do mais novo para o mais antigo. Cada um diz de onde veio
// e se precisa de revisão:
//  - review 'rendimento': saque antigo de "correção de rendimento" (o app estimava a mais);
//  - review 'sem_par': saque antigo para investir que não bate com nenhum aporte (mesmo dia e valor).
// Saques antigos que batem com um aporte ganham `transferTo` (só um rótulo: nada é duplicado).
export function accountStatement(account, { buckets = [], records = [], extras = [], withdrawals = [], stocks = [] } = {}) {
  if (!account) return [];
  const others = otherEntries({ account, buckets, records, extras, stocks });
  const rows = [];
  for (const r of records)
    for (const a of r.allocations || [])
      if (a.bucket_id === account.id)
        rows.push({
          id: `rec-${r.id}`,
          source: 'record',
          date: a.date || `${r.month}-01`,
          amount: Number(a.amount) || 0,
          label: 'Aporte do mês (antigo Caixa)',
          kind: 'entrada'
        });
  for (const e of extras.filter(x => x.bucket_id === account.id))
    rows.push({
      id: e.id,
      source: 'extra',
      row: e,
      date: e.date,
      amount: Number(e.amount) || 0,
      kind: e.origin?.kind || 'entrada',
      label: e.origin ? e.note || ORIGIN_LABEL[e.origin.kind] || 'Entrada' : e.note || 'Entrada (aporte avulso)'
    });
  for (const w of withdrawals.filter(x => x.bucket_id === account.id)) {
    const text = `${w.category || ''} ${w.note || ''}`;
    let review = null,
      transferTo = w.transfer_to || null,
      maybeTransfer = false;
    if (!w.origin && !transferTo) {
      const paired = others.some(o => o.date === w.date && Math.abs(o.amount - Number(w.amount)) < 0.01);
      // Saque antigo "para investir" sem aporte no mesmo dia: pode ter sido um aporte de antes do
      // botão "Aportei" existir. Aparece em Revisar com "Foi um aporte" (mesmo se já foi mantido).
      maybeTransfer = !paired && !w.not_transfer && TRANSFER_RE.test(text);
    }
    if (!w.origin && !w.reviewed && !transferTo) {
      if (REVIEW_RE.test(text)) review = 'rendimento';
      else {
        const match = others.find(o => o.date === w.date && Math.abs(o.amount - Number(w.amount)) < 0.01);
        if (match) transferTo = match.to;
        else if (TRANSFER_RE.test(text)) review = 'sem_par';
      }
    }
    rows.push({
      id: w.id,
      source: 'withdrawal',
      row: w,
      date: w.date,
      amount: -(Number(w.amount) || 0),
      kind: w.origin?.kind || w.type || 'gasto',
      category: w.category,
      label: transferTo ? `Aporte em ${transferTo}` : w.note || (w.origin ? ORIGIN_LABEL[w.origin.kind] : '') || w.category || 'Saída',
      review,
      transferTo,
      maybeTransfer
    });
  }
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.amount - a.amount);
}

// Depósito manual na conta que, na verdade, foi o resgate de um investimento: um saque sem
// vínculo num bucket, com o mesmo valor, até 3 dias de diferença. Ex.: venda do Prefixado
// lançada como "gasto" no bucket + "depósito manual" no Caixa. Devolve [{ deposit, withdrawal, bucket }].
export function loosePairs(account, { buckets = [], extras = [], withdrawals = [] } = {}) {
  if (!account) return [];
  const day = d => Math.round(new Date(`${d}T12:00:00`).getTime() / 86400000);
  const used = new Set();
  const out = [];
  for (const dep of extras.filter(e => e.bucket_id === account.id && e.origin?.kind === 'deposito')) {
    const w = withdrawals.find(
      x =>
        !used.has(x.id) &&
        x.bucket_id !== account.id &&
        !x.origin &&
        Math.abs(Number(x.amount) - Number(dep.amount)) < 0.01 &&
        Math.abs(day(x.date) - day(dep.date)) <= 3 &&
        buckets.find(b => b.id === x.bucket_id)?.rate_type !== 'fed'
    );
    if (!w) continue;
    used.add(w.id);
    out.push({ deposit: dep, withdrawal: w, bucket: buckets.find(b => b.id === w.bucket_id) });
  }
  return out;
}

// Entrou e saiu num mês (só a conta corrente). Ajustes de saldo ficam à parte (`adjust`):
// são correções, não dinheiro que entrou ou saiu de verdade.
export const isAdjustment = r => r?.kind === 'ajuste';
export function monthFlow(statement = [], month) {
  const rows = statement.filter(r => String(r.date).slice(0, 7) === month);
  const real = rows.filter(r => !isAdjustment(r));
  return {
    in: round(real.filter(r => r.amount > 0).reduce((s, r) => s + r.amount, 0)),
    out: round(real.filter(r => r.amount < 0).reduce((s, r) => s - r.amount, 0)),
    adjust: round(rows.filter(isAdjustment).reduce((s, r) => s + r.amount, 0))
  };
}

// Filtro do extrato: período (de/até, datas AAAA-MM-DD, vazias = sem limite), tipo e busca.
export const STATEMENT_TYPES = {
  tudo: () => true,
  entradas: r => r.amount > 0 && !isAdjustment(r),
  deposito: r => r.kind === 'deposito',
  contas: r => r.kind === 'conta',
  aportes: r => r.amount < 0 && (r.kind === 'aporte' || r.kind === 'compra' || !!r.transferTo),
  gastos: r => r.amount < 0 && !['conta', 'aporte', 'compra', 'ajuste'].includes(r.kind) && !r.transferTo,
  ajustes: isAdjustment
};
const plainText = s =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export function filterStatement(statement = [], { from = '', to = '', type = 'tudo', query = '' } = {}) {
  const test = STATEMENT_TYPES[type] || STATEMENT_TYPES.tudo;
  const q = plainText(query).trim();
  return statement.filter(r => {
    const d = String(r.date).slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (!test(r)) return false;
    return (
      !q || plainText(`${r.label} ${r.category || ''} ${r.row?.note || ''} ${r.amount ? Math.abs(r.amount).toFixed(2).replace('.', ',') : ''}`).includes(q)
    );
  });
}

// Uma página de uma lista. `page` começa em 1 e é corrigida se passar do fim.
export function paginate(list = [], page = 1, size = 10) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, Math.floor(Number(page) || 1)), pages);
  return {
    items: list.slice((current - 1) * size, current * size),
    page: current,
    pages,
    from: list.length ? (current - 1) * size + 1 : 0,
    to: Math.min(current * size, list.length),
    total: list.length
  };
}

// Saldo previsto no fim do mês: saldo de hoje + entradas programadas que ainda não caíram
// − o que falta pagar das contas do mês.
export function projectedEnd({ balance = 0, incomes = [], today, bills = [] }) {
  const toCome = incomes.filter(i => i.date > today).reduce((s, i) => s + i.amount, 0);
  const toPay = bills.reduce((s, b) => s + Math.max(0, b.left), 0);
  return round(balance + toCome - toPay);
}

// ---------- Calendário ----------
// Uma célula por dia do mês, com as entradas programadas e as contas que vencem.
export function calendarDays(month, { incomes = [], bills = [] } = {}) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getDay(); // 0 = domingo
  const cells = Array.from({ length: first }, () => null);
  for (let d = 1; d <= lastDay(month); d++) {
    const date = `${month}-${pad(d)}`;
    const dayBills = bills.filter(b => b.due === d);
    cells.push({
      day: d,
      date,
      weekend: !isBusinessDay(new Date(y, m - 1, d)),
      incomes: incomes.filter(i => i.date === date),
      bills: dayBills,
      open: dayBills.filter(b => b.status !== 'paga').length,
      late: dayBills.some(b => b.status === 'atrasada')
    });
  }
  return cells;
}

// ---------- Gráfico "saldo dia a dia" ----------
// Saldo no fim de cada dia do mês. Até hoje: o real (saldo de hoje menos o que entrou/saiu depois).
// De hoje em diante: o previsto (entradas programadas e contas em aberto, cada uma no seu vencimento;
// conta sem vencimento conta no último dia).
export function dailyBalance({ statement = [], month, today, balance = 0, incomes = [], bills = [] }) {
  const last = lastDay(month);
  const pad = n => String(n).padStart(2, '0');
  const days = Array.from({ length: last }, (_, i) => `${month}-${pad(i + 1)}`);
  const real = [];
  for (const d of days) {
    if (d > today) break;
    const after = statement.filter(r => String(r.date) > d && String(r.date) <= today).reduce((s, r) => s + r.amount, 0);
    real.push({ date: d, balance: round(balance - after) });
  }
  const planned = [];
  if (today.slice(0, 7) === month) {
    let run = balance;
    for (const d of days.filter(x => x >= today)) {
      const day = Number(d.slice(8));
      if (d > today) run += incomes.filter(i => i.date === d).reduce((s, i) => s + i.amount, 0);
      run -= bills.filter(b => b.left > 0 && (b.due ? Math.max(b.due, Number(today.slice(8))) : last) === day).reduce((s, b) => s + b.left, 0);
      planned.push({ date: d, balance: round(run) });
    }
  }
  return { days, real, planned };
}

// ---------- Rendimento "só após 30 dias parado" ----------
// O dinheiro da conta em "lotes" pela data em que entrou. Cada saída consome os lotes mais antigos
// primeiro. Para cada lote que sobrou: há quantos dias está parado e quando pode render.
export function idleLots(statement = [], today) {
  const rows = [...statement].sort((a, b) => String(a.date).localeCompare(String(b.date)) || b.amount - a.amount);
  const lots = [];
  for (const r of rows) {
    if (String(r.date) > today) continue;
    if (r.amount > 0) lots.push({ date: String(r.date).slice(0, 10), value: r.amount });
    else {
      let out = -r.amount;
      for (const l of lots) {
        if (out <= 0) break;
        const take = Math.min(l.value, out);
        l.value -= take;
        out -= take;
      }
    }
  }
  const t = new Date(`${today}T12:00:00`);
  return lots
    .filter(l => l.value > 0.004)
    .map(l => {
      const start = new Date(`${l.date}T12:00:00`);
      const days = Math.round((t - start) / 86400000);
      // Mesma regra do saldo (cycleBalance em finance.js): o ciclo fecha no 30º dia e o rendimento
      // é creditado no dia útil SEGUINTE. Depois do 1º ciclo, um novo começa no dia em que o anterior
      // fechou; a data mostrada é a do próximo crédito que ainda não caiu.
      const creditOf = k => nextBusinessDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 30 * k + 1));
      const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      let k = Math.max(1, Math.floor(days / 30));
      if (keyOf(creditOf(k)) < today) k += 1;
      const key = keyOf(creditOf(k));
      return { date: l.date, value: round(l.value), days: Math.min(days, 30), idle: days, credit: key };
    })
    .reverse();
}
