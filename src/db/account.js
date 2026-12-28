// Operações da conta corrente no banco. A lógica de "o que lançar" fica em lib/account.js;
// aqui só gravamos. Toda entrada da conta é um registro em `extras` e toda saída é um registro
// em `withdrawals`, com bucket_id = conta e origin.key única (ver lib/account.js).
import { db, newId, stamp } from './database';
import { invalidateSnapshots } from './snapshots';
import { ACCOUNT_KIND, INCOME_DEFAULTS, INCOME_KEY, PAY_RULES, halfValue, paidSoFar, pendingCredits, billKey } from '@/lib/account';
import { round } from '@/lib/finance';
import { DIAS_OPCOES, ESCALAS, VACATION_DEFAULTS, workOf } from '@/lib/ferias';
import { today as todayKey } from '@/lib/dates';
import { cifraEvent } from '@/lib/cifraEvents';

export const getAccount = () => db.buckets.where('kind').equals(ACCOUNT_KIND).first();

export async function getIncomePlan() {
  return { ...INCOME_DEFAULTS, ...((await db.settings.get(INCOME_KEY))?.value || {}) };
}
export async function saveIncomePlan(plan) {
  const current = await getIncomePlan();
  const next = {
    ...current,
    net: round(Number(plan.net) || 0),
    hasVale: !!plan.hasVale,
    vale: round(Number(plan.vale) || 0),
    valeDay: Math.min(31, Math.max(1, Math.floor(Number(plan.valeDay) || 15))),
    payRule: PAY_RULES[plan.payRule] ? plan.payRule : 'fim_mes',
    payDates: current.payDates || {},
    ...(plan.payRef === 'atual' || plan.payRef === 'anterior' ? { payRef: plan.payRef } : {})
  };
  if (next.net < 0 || next.vale < 0) throw new Error('Os valores não podem ser negativos.');
  await db.settings.put({ key: INCOME_KEY, value: next });
  await syncCredits();
}

// Troca o dia de uma coisa do plano sem mexer no resto (usado pela Cifra). Devolve o plano
// anterior, para o Desfazer.
export async function patchIncomePlan(changes) {
  const before = await getIncomePlan();
  const next = { ...before, ...changes };
  if (changes.payRule && !PAY_RULES[changes.payRule]) throw new Error('Regra de pagamento desconhecida.');
  if (changes.valeDay != null) next.valeDay = Math.min(31, Math.max(1, Math.floor(Number(changes.valeDay) || 15)));
  await db.settings.put({ key: INCOME_KEY, value: next });
  await syncCredits();
  return before;
}
export async function restoreIncomePlan(plan) {
  await db.settings.put({ key: INCOME_KEY, value: plan });
  await syncCredits();
}

// Data do salário só num mês (mês atípico, ou a resposta a uma pergunta da Cifra).
// `date` vazio volta para a regra. O lançamento daquele mês muda de data, não duplica.
export async function setSalaryDate(month, date) {
  if (date && date.slice(0, 7) !== month) throw new Error('A data precisa ser do próprio mês.');
  const before = await getIncomePlan();
  const payDates = { ...(before.payDates || {}) };
  if (date) payDates[month] = date;
  else delete payDates[month];
  await db.settings.put({ key: INCOME_KEY, value: { ...before, payDates } });
  await syncCredits();
  return before;
}

// ---------- Trabalho e mês de férias (lib/ferias.js) ----------
const numOr = (v, d) => (v === '' || v == null || !Number.isFinite(Number(v)) ? d : Number(v));
export async function saveWorkPlan(w) {
  const before = await getIncomePlan();
  const cur = workOf(before);
  const time = t => (/^\d{1,2}:\d{2}$/.test(String(t || '')) ? t : '');
  const trabalho = {
    bruto: round(Math.max(0, numOr(w.bruto, cur.bruto))),
    inicio: time(w.inicio),
    fim: time(w.fim),
    escala: ESCALAS[w.escala] ? w.escala : '5x2',
    diasSemana: Math.min(7, Math.max(1, numOr(w.diasSemana, 5))),
    pct: Math.min(100, Math.max(0, numOr(w.pct, 20))),
    divisor: Math.max(1, numOr(w.divisor, 220)),
    intervalo: Math.min(600, Math.max(0, numOr(w.intervalo, 60))),
    mesesAdicional: Math.min(12, Math.max(0, Math.floor(numOr(w.mesesAdicional, 12)))),
    adicionalHolerite: w.adicionalHolerite === '' || w.adicionalHolerite == null ? '' : round(Math.max(0, Number(w.adicionalHolerite) || 0))
  };
  await db.settings.put({ key: INCOME_KEY, value: { ...before, trabalho } });
  await syncCredits();
}
// Marca (ou atualiza) um mês de férias. As entradas mudam sozinhas: férias no dia do pagamento,
// salário menor no mês descoberto.
export async function saveVacation(month, v) {
  const before = await getIncomePlan();
  const cur = { ...VACATION_DEFAULTS, ...(before.ferias?.[month] || {}) };
  const next = { ...cur, ...v };
  if (next.start && next.start.slice(0, 7) !== month) throw new Error('A data de início precisa ser do mês marcado.');
  next.dias = DIAS_OPCOES.includes(Number(next.dias)) ? Number(next.dias) : 30;
  next.valorReal = next.valorReal === '' || next.valorReal == null ? '' : round(Math.max(0, Number(next.valorReal) || 0));
  await db.settings.put({ key: INCOME_KEY, value: { ...before, ferias: { ...(before.ferias || {}), [month]: next } } });
  await syncCredits();
  return before;
}
export async function removeVacation(month) {
  const before = await getIncomePlan();
  const ferias = { ...(before.ferias || {}) };
  delete ferias[month];
  await db.settings.put({ key: INCOME_KEY, value: { ...before, ferias } });
  await syncCredits();
  return before;
}
// Valor só de um mês (vale = income_15, pagamento = income_30), como em "Salvar só este mês".
export async function setMonthIncome(month, patch) {
  const clean = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, round(Math.max(0, Number(v) || 0))]));
  const cur = await db.expenses.where('month').equals(month).first();
  if (cur) await db.expenses.update(cur.id, clean);
  else await db.expenses.add({ id: newId(), created_date: stamp(), month, items: [], fixed_applied: [], ...clean });
  await syncCredits();
}

// Liga a conta corrente num bucket (normalmente o Caixa). O histórico dele continua igual:
// só muda o "tipo". A partir de `since` (hoje) o salário passa a entrar sozinho.
export async function activateAccount(bucketId) {
  const bucket = await db.buckets.get(bucketId);
  if (!bucket) throw new Error('Escolha o bucket que vai virar a conta corrente.');
  if (bucket.kind === 'stocks') throw new Error('FIIs e Ações não pode virar conta corrente.');
  await db.transaction('rw', db.buckets, async () => {
    for (const b of await db.buckets.where('kind').equals(ACCOUNT_KIND).toArray()) await db.buckets.update(b.id, { kind: 'normal' });
    await db.buckets.update(bucketId, { kind: ACCOUNT_KIND, account_since: todayKey() });
  });
  await syncCredits();
}
export const deactivateAccount = id => db.buckets.update(id, { kind: 'normal' });

const accountRows = async (table, accountId) => db[table].where('bucket_id').equals(accountId).toArray();

// Lança as entradas programadas (salário e vale) que já venceram. Chamado ao abrir o app,
// ao voltar para ele e ao salvar o plano. Nada é lançado duas vezes (origin.key).
// Uma sincronização por vez: abrir o app, voltar para a janela, o timer de 1 hora e o botão
// Salvar podem disparar juntos. Sem a fila, duas execuções liam "ainda não tem salário"
// ao mesmo tempo e as duas gravavam (salário e vale em dobro).
let syncQueue = Promise.resolve();
export function syncCredits(today = todayKey()) {
  const run = syncQueue.then(() => syncCreditsNow(today));
  syncQueue = run.catch(() => {});
  return run;
}

async function syncCreditsNow(today) {
  const account = await getAccount();
  if (!account?.account_since) return 0;
  const plan = await getIncomePlan();
  const existing = (await accountRows('extras', account.id)).filter(e => ['salario', 'vale', 'ferias'].includes(e.origin?.kind));
  const months = [...new Set([account.account_since.slice(0, 7), today.slice(0, 7)])];
  const expenses =
    (await db.expenses
      .where('month')
      .between(months[0], months[months.length - 1], true, true)
      .toArray()) || [];
  const { create, update, remove = [] } = pendingCredits({ plan, since: account.account_since, today, expenses, existing });
  await db.transaction('rw', db.extras, async () => {
    for (const r of remove) await db.extras.delete(r.id);
    // Confere de novo dentro da transação: uma chave que já existe nunca é gravada duas vezes.
    const keys = new Set((await accountRows('extras', account.id)).map(e => e.origin?.key).filter(Boolean));
    for (const c of create) {
      if (keys.has(c.key)) continue;
      keys.add(c.key);
      await db.extras.add({
        id: newId(),
        created_date: stamp(),
        bucket_id: account.id,
        bucket_name: account.name,
        amount: c.amount,
        date: c.date,
        note: c.label,
        origin: { kind: c.kind, key: c.key }
      });
    }
    for (const u of update) await db.extras.update(u.id, u.date ? { amount: u.amount, date: u.date } : { amount: u.amount });
  });
  const first = [...create, ...update.flatMap(u => [{ date: u.date }, { date: u.oldDate }]), ...remove]
    .map(x => x.date)
    .filter(Boolean)
    .sort()[0];
  if (create.length || update.length || remove.length) await invalidateSnapshots(first || today);
  return create.length + update.length + remove.length;
}

// ---------- Movimentos com origem ----------
export async function removeByKey(key) {
  const account = await getAccount();
  if (!account || !key) return [];
  const removed = [];
  for (const table of ['extras', 'withdrawals']) {
    for (const row of (await accountRows(table, account.id)).filter(r => r.origin?.key === key)) {
      await db[table].delete(row.id);
      removed.push({ table, row });
    }
  }
  if (removed.length) await invalidateSnapshots(removed.map(r => r.row.date).sort()[0]);
  return removed;
}

// Saída da conta (conta paga, aporte, compra). `replace`: apaga antes as saídas com a mesma chave.
export async function debitAccount({ key, amount, date = todayKey(), type = 'gasto', category = 'outros', note = '', kind, replace = false }) {
  const account = await getAccount();
  if (!account || !(Number(amount) > 0)) return null;
  if (replace) await removeByKey(key);
  const row = {
    id: newId(),
    created_date: stamp(),
    bucket_id: account.id,
    bucket_name: account.name,
    amount: round(Number(amount)),
    date,
    type,
    category,
    note,
    ...(key ? { origin: { kind, key } } : {})
  };
  await db.withdrawals.add(row);
  await invalidateSnapshots(date);
  // A Cifra reage: aporte faz a moeda entrar na fenda; o resto (conta, gasto) faz a moeda sair.
  cifraEvent(type === 'aporte' ? 'aporte' : 'gasto');
  return row;
}
// Entrada na conta (resgate de investimento, venda de ativo).
export async function creditAccount({ key, amount, date = todayKey(), note = '', kind }) {
  const account = await getAccount();
  if (!account || !(Number(amount) > 0)) return null;
  const row = {
    id: newId(),
    created_date: stamp(),
    bucket_id: account.id,
    bucket_name: account.name,
    amount: round(Number(amount)),
    date,
    note,
    origin: { kind, key }
  };
  await db.extras.add(row);
  await invalidateSnapshots(date);
  return row;
}

// ---------- Contas da planilha ----------
// Paga (tudo ou parte) a metade `half` (15 = vale, 30 = pagamento) de uma conta.
// Sem `amount`, paga o que falta. Devolve { paid, value, full }.
export async function payBill(month, item, half, amount = null) {
  const account = await getAccount();
  const value = halfValue(item, half);
  if (!account) return { paid: value, value, full: true };
  const key = billKey(month, item.id, half);
  const rows = await accountRows('withdrawals', account.id);
  const already = paidSoFar(rows, key);
  const left = round(value - already);
  const pay = amount == null ? left : round(Number(amount));
  if (!(pay > 0)) throw new Error(amount == null ? 'Esta conta já está paga.' : 'Informe um valor maior que zero.');
  await debitAccount({ key, kind: 'conta', amount: pay, type: 'conta', category: item.category || 'contas', note: item.name || 'Conta' });
  const paid = round(already + pay);
  return { paid, value, full: paid >= value - 0.004 };
}
export const unpayBill = (month, itemId, half) => removeByKey(billKey(month, itemId, half));

// ---------- Gasto rápido ----------
export async function quickExpense({ amount, category, note, date = todayKey() }) {
  const account = await getAccount();
  if (!account) throw new Error('Ative a conta corrente primeiro.');
  if (!(Number(amount) > 0)) throw new Error('Informe um valor maior que zero.');
  return debitAccount({ amount, category: category || 'outros', note: String(note || '').trim(), date, type: 'gasto' });
}

// ---------- Depósito manual e ajuste de saldo ----------
// Depósito manual: dinheiro que entrou fora do salário (Pix de alguém, reembolso, presente,
// venda de algo). Conta como entrada do mês.
export const DEPOSIT_TYPES = ['Pix recebido', 'Reembolso', 'Presente', 'Venda de algo', 'Outro'];
export async function manualDeposit({ amount, note, category, date = todayKey() }) {
  const account = await getAccount();
  if (!account) throw new Error('Ative a conta corrente primeiro.');
  if (!(Number(amount) > 0)) throw new Error('Informe um valor maior que zero.');
  const id = newId();
  const type = DEPOSIT_TYPES.includes(category) ? category : 'Outro';
  const row = {
    id,
    created_date: stamp(),
    bucket_id: account.id,
    bucket_name: account.name,
    amount: round(Number(amount)),
    date,
    note: String(note || '').trim() || type,
    category: type,
    origin: { kind: 'deposito', key: `deposito-${id}` }
  };
  await db.extras.add(row);
  await invalidateSnapshots(date);
  return row;
}

// Ajuste de saldo: você diz quanto tem de verdade no banco e o app lança só a diferença.
// Aparece no extrato como "Ajuste", mas não conta como entrada nem como gasto do mês.
// Diferença positiva vira uma entrada (extras); negativa, uma saída (withdrawals).
export async function adjustBalance({ target, current, date = todayKey(), note = '' }) {
  const account = await getAccount();
  if (!account) throw new Error('Ative a conta corrente primeiro.');
  if (target === '' || target == null || !Number.isFinite(Number(target))) throw new Error('Informe o saldo do banco.');
  const diff = round(Number(target) - Number(current));
  if (Math.abs(diff) < 0.005) throw new Error('Os saldos já batem. Nada a ajustar.');
  const id = newId();
  const base = {
    id,
    created_date: stamp(),
    bucket_id: account.id,
    bucket_name: account.name,
    amount: Math.abs(diff),
    date,
    note: String(note || '').trim() || 'Ajuste de saldo',
    origin: { kind: 'ajuste', key: `ajuste-${id}` }
  };
  if (diff > 0) await db.extras.add(base);
  else await db.withdrawals.add({ ...base, type: 'ajuste', category: 'ajuste de saldo' });
  await invalidateSnapshots(date);
  return { diff, row: base };
}

// ---------- Apagar e revisar movimentos do extrato ----------
// Apagar um salário automático o coloca em `skipped` (senão ele voltaria ao abrir o app).
// Apagar uma conta paga desmarca o "pago" na planilha.
export async function deleteMovement(row, table) {
  await db[table].delete(row.id);
  const kind = row.origin?.kind;
  if (kind === 'salario' || kind === 'vale' || kind === 'ferias') {
    const plan = await getIncomePlan();
    await db.settings.put({ key: INCOME_KEY, value: { ...plan, skipped: [...new Set([...(plan.skipped || []), row.origin.key])] } });
  }
  if (kind === 'conta') {
    const m = /^conta-(\d{4}-\d{2})-(.+)-(15|30)$/.exec(row.origin.key);
    if (m) {
      const rec = await db.expenses.where('month').equals(m[1]).first();
      const flag = m[3] === '15' ? 'paid_15' : 'paid_30';
      if (rec) await db.expenses.update(rec.id, { items: (rec.items || []).map(i => (i.id === m[2] ? { ...i, [flag]: false } : i)) });
    }
  }
  await invalidateSnapshots(row.date);
}
// "Desfazer" de um movimento apagado: volta a linha e desfaz o que o apagar fez junto
// (tira o salário de `skipped` e marca de novo a conta como paga, se ela fica quitada).
export async function restoreMovement(row, table) {
  await db[table].put(row);
  const kind = row.origin?.kind;
  if (kind === 'salario' || kind === 'vale' || kind === 'ferias') {
    const plan = await getIncomePlan();
    await db.settings.put({ key: INCOME_KEY, value: { ...plan, skipped: (plan.skipped || []).filter(k => k !== row.origin.key) } });
  }
  if (kind === 'conta') {
    const m = /^conta-(\d{4}-\d{2})-(.+)-(15|30)$/.exec(row.origin.key);
    const rec = m && (await db.expenses.where('month').equals(m[1]).first());
    const item = rec?.items?.find(i => i.id === m[2]);
    const account = await getAccount();
    if (item && account) {
      const paid = paidSoFar(await accountRows('withdrawals', account.id), row.origin.key);
      const flag = m[3] === '15' ? 'paid_15' : 'paid_30';
      if (paid >= halfValue(item, Number(m[3])) - 0.004)
        await db.expenses.update(rec.id, { items: rec.items.map(i => (i.id === m[2] ? { ...i, [flag]: true } : i)) });
    }
  }
  await invalidateSnapshots(row.date);
}
export const markReviewed = id => db.withdrawals.update(id, { reviewed: true, not_transfer: true });
// Saque antigo do Caixa que foi um aporte: passa a aparecer como "Aporte em ..." e sai dos gastos.
export const markAsTransfer = (id, to = 'investimento') => db.withdrawals.update(id, { transfer_to: to, reviewed: true });
export const unmarkTransfer = id => db.withdrawals.update(id, { transfer_to: undefined });
// Junta "saque no bucket" + "depósito manual na conta" num resgate vinculado (como o botão
// "Resgatar" faz hoje): apagar o saque depois também tira a entrada da conta.
export async function linkResgate(depositId, withdrawalId) {
  await db.transaction('rw', db.extras, db.withdrawals, db.buckets, async () => {
    const dep = await db.extras.get(depositId);
    const w = await db.withdrawals.get(withdrawalId);
    if (!dep || !w) throw new Error('Lançamento não encontrado.');
    const bucket = await db.buckets.get(w.bucket_id);
    await db.extras.update(depositId, {
      origin: { kind: 'resgate', key: `resgate-${w.id}`, was: dep.origin },
      note_before: dep.note || '',
      note: `Resgate de ${bucket?.name || w.bucket_name || 'investimento'}`
    });
    await db.withdrawals.update(withdrawalId, { type: 'saque', category: 'resgate', was: { type: w.type, category: w.category } });
  });
  await invalidateSnapshots(minDate((await db.extras.get(depositId))?.date, (await db.withdrawals.get(withdrawalId))?.date));
}
export async function unlinkResgate(depositId, withdrawalId) {
  const dep = await db.extras.get(depositId);
  const w = await db.withdrawals.get(withdrawalId);
  if (dep?.origin?.was) await db.extras.update(depositId, { origin: dep.origin.was, note: dep.note_before ?? dep.note, note_before: undefined });
  if (w?.was) await db.withdrawals.update(withdrawalId, { type: w.was.type, category: w.was.category, was: undefined });
}
const minDate = (a, b) => [a, b].filter(Boolean).sort()[0];

// ---------- Importar extrato do banco ----------
// `rows`: linhas já conferidas na tela (lib/extrato.js > reviewImport), só as marcadas.
// Saída vira gasto (com a categoria escolhida) e entrada vira depósito. Cada linha tem uma chave
// própria (importKey): importar o mesmo arquivo de novo não duplica nada.
// Devolve { added, skipped, undo } — undo apaga exatamente o que foi gravado.
export async function importStatement(rows = []) {
  const account = await getAccount();
  if (!account) throw new Error('Ative a conta corrente primeiro.');
  const picked = rows.filter(r => r.pick && r.date && Number(r.amount));
  if (!picked.length) throw new Error('Nenhuma linha marcada para importar.');
  const ids = { extras: [], withdrawals: [] };
  let skipped = 0;
  await db.transaction('rw', db.extras, db.withdrawals, async () => {
    const keys = new Set(
      [...(await accountRows('extras', account.id)), ...(await accountRows('withdrawals', account.id))].map(r => r.origin?.key).filter(Boolean)
    );
    for (const r of picked) {
      if (keys.has(r.key)) {
        skipped++;
        continue;
      }
      keys.add(r.key);
      const base = {
        id: newId(),
        created_date: stamp(),
        bucket_id: account.id,
        bucket_name: account.name,
        amount: round(Math.abs(Number(r.amount))),
        date: r.date,
        note:
          String(r.note || '')
            .trim()
            .slice(0, 80) || (r.amount > 0 ? 'Entrada do extrato' : 'Saída do extrato'),
        origin: { kind: 'extrato', key: r.key }
      };
      if (r.amount > 0) {
        await db.extras.add({ ...base, category: 'Outro' });
        ids.extras.push(base.id);
      } else {
        await db.withdrawals.add({ ...base, type: 'gasto', category: r.category || 'outros' });
        ids.withdrawals.push(base.id);
      }
    }
  });
  const first = picked.map(r => r.date).sort()[0];
  await invalidateSnapshots(first);
  return {
    added: ids.extras.length + ids.withdrawals.length,
    skipped,
    undo: async () => {
      await db.extras.bulkDelete(ids.extras);
      await db.withdrawals.bulkDelete(ids.withdrawals);
      await invalidateSnapshots(first);
    }
  };
}
