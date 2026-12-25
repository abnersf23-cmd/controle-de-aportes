import { db, newId, stamp } from './database';
import { addMonths } from '@/lib/dates';
import { nameKey as norm } from '@/lib/text';

// Cópia de uma conta para outro mês: id novo e ainda não paga.
export const freshCopy = ({ paid_15, paid_30, ...item }) => ({ ...item, id: newId() });

// Copia as contas de um mês para vários meses, como "duplicar aba" no Excel.
// mode 'merge': mantém o que já existe e só adiciona as contas que faltam (pelo nome).
// mode 'replace': o mês de destino fica igual ao de origem.
export async function duplicateExpenses(source, targets, { incomes = true, mode = 'merge' } = {}) {
  const items = (source.items || []).filter(i => String(i.name || '').trim());
  await db.transaction('rw', db.expenses, async () => {
    for (const month of targets) {
      const existing = await db.expenses.where('month').equals(month).first();
      const copies = list => list.map(freshCopy);
      let next;
      if (!existing || mode === 'replace') {
        next = { items: copies(items) };
      } else {
        const names = new Set((existing.items || []).map(i => norm(i.name)));
        next = { items: [...(existing.items || []).filter(i => String(i.name || '').trim()), ...copies(items.filter(i => !names.has(norm(i.name))))] };
      }
      if (incomes || !existing) {
        next.income_15 = incomes ? source.income_15 : (existing?.income_15 ?? 0);
        next.income_30 = incomes ? source.income_30 : (existing?.income_30 ?? 0);
      }
      if (existing) await db.expenses.update(existing.id, next);
      else await db.expenses.add({ id: newId(), created_date: stamp(), month, ...next });
    }
  });
}

// ---------- Contas fixas (pin) ----------
// Fixar (📌) uma linha cria uma conta fixa ({ name, vale, pagamento, start: 'AAAA-MM' })
// que vira uma linha em cada mês a partir de `start`. O mês guarda em `fixed_applied`
// quais contas fixas já recebeu: assim, se você apagar a linha num mês, ela não volta.

// Aceita também o formato antigo ({ day: 15 | 30, value }).
const fixedValues = f => ({ vale: Number(f.vale ?? (f.day === 15 ? f.value : 0)) || 0, pagamento: Number(f.pagamento ?? (f.day === 30 ? f.value : 0)) || 0 });
// `due`: dia do vencimento. Conta fixa e parcelada repetem o vencimento todo mês.
const toItem = f => ({
  id: newId(),
  name: f.name,
  ...fixedValues(f),
  ...(f.category ? { category: f.category } : {}),
  ...(f.due ? { due: f.due } : {}),
  fixed_id: f.id
});
const dueOf = v => {
  const d = Math.floor(Number(v));
  return d >= 1 && d <= 31 ? d : null;
};
const keepPaid = i => ({ ...(i.paid_15 ? { paid_15: true } : {}), ...(i.paid_30 ? { paid_30: true } : {}) });

// Parcelas: `first` é o mês da parcela 1 e `parcels` o total. Sem `parcels`, a conta não tem fim.
export const fixedEnd = f => (f?.parcels ? addMonths(f.first, f.parcels - 1) : null);
export const parcelNumber = (f, month) => {
  const [y1, m1] = f.first.split('-').map(Number),
    [y2, m2] = month.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + 1;
};
// `end`: último mês em que a conta fixa vale (quando foi trocada por uma nova com o mesmo nome).
const activeIn = (f, month) => f.start <= month && (!f.parcels || month <= fixedEnd(f)) && (!f.end || month <= f.end);
// A mais nova primeiro (começo mais recente; empate: criada por último).
const newestFirst = (a, b) => String(b.start).localeCompare(String(a.start)) || String(b.created_date || '').localeCompare(String(a.created_date || ''));

// Contas fixas repetidas (mesmo nome, ainda sem fim). Devolve [{ name, keep, drop: [...] }].
export function fixedDuplicates(fixed = []) {
  const groups = new Map();
  for (const f of fixed) {
    if (f.end || !String(f.name || '').trim()) continue;
    const k = norm(f.name);
    groups.set(k, [...(groups.get(k) || []), f]);
  }
  return [...groups.values()]
    .filter(g => g.length > 1)
    .map(g => {
      const [keep, ...drop] = [...g].sort(newestFirst);
      return { name: keep.name, keep, drop };
    });
}

// Função pura: devolve o mês com as contas fixas que faltam, ou null se nada muda.
export function applyFixed(fixed, month, record) {
  const applied = record?.fixed_applied || [];
  const pending = fixed.filter(f => activeIn(f, month) && !applied.includes(f.id));
  if (!pending.length) return null;
  const items = record?.items || [];
  const names = new Set(items.map(i => norm(i.name)));
  // Se o mês já tem uma conta com o mesmo nome, só marca como aplicada (não duplica). Duas
  // contas fixas com o mesmo nome no mesmo mês: entra só a mais nova.
  const added = [];
  for (const f of [...pending].sort(newestFirst)) {
    if (names.has(norm(f.name))) continue;
    names.add(norm(f.name));
    added.push(toItem(f));
  }
  return { ...record, items: [...items.filter(i => String(i.name || '').trim()), ...added], fixed_applied: [...applied, ...pending.map(f => f.id)] };
}

const later = month => db.expenses.where('month').above(month).toArray();

// Fixa a linha `item` do mês `month`: ela passa a se repetir de `month` em diante.
export async function pinItem(month, item) {
  const f = {
    id: newId(),
    created_date: stamp(),
    name: String(item.name || '').trim(),
    vale: Number(item.vale) || 0,
    pagamento: Number(item.pagamento) || 0,
    ...(item.category ? { category: item.category } : {}),
    ...(dueOf(item.due) ? { due: dueOf(item.due) } : {}),
    start: month
  };
  if (!f.name) throw new Error('Dê um nome para a conta antes de fixar.');
  if (!f.vale && !f.pagamento) throw new Error('Coloque o valor da conta antes de fixar.');
  await db.transaction('rw', db.fixed, db.expenses, async () => {
    // Já havia uma conta fixa com esse nome: a antiga termina no mês anterior (não duplica).
    for (const old of await db.fixed.toArray()) {
      if (old.end || norm(old.name) !== norm(f.name)) continue;
      if (old.start < month) await db.fixed.update(old.id, { end: addMonths(month, -1) });
      else await db.fixed.delete(old.id);
    }
    await db.fixed.add(f);
    const cur = await db.expenses.where('month').equals(month).first();
    if (cur)
      await db.expenses.update(cur.id, {
        items: (cur.items || []).map(i => (i.id === item.id ? { ...i, fixed_id: f.id } : i)),
        fixed_applied: [...(cur.fixed_applied || []), f.id]
      });
    for (const r of await later(month)) {
      const next = applyFixed([f], r.month, r);
      if (next) await db.expenses.update(r.id, { items: next.items, fixed_applied: next.fixed_applied });
    }
  });
  return f.id;
}

// Linha fixada foi editada: o novo nome/valor vale para este mês e os seguintes.
export async function updatePinned(month, item) {
  const f = await db.fixed.get(item.fixed_id);
  if (!f) return;
  const next = {
    ...f,
    name: String(item.name || '').trim() || f.name,
    vale: Number(item.vale) || 0,
    pagamento: Number(item.pagamento) || 0,
    ...(item.category ? { category: item.category } : {})
  };
  if (dueOf(item.due)) next.due = dueOf(item.due);
  else delete next.due;
  const old = fixedValues(f);
  if (
    next.name === f.name &&
    next.vale === old.vale &&
    next.pagamento === old.pagamento &&
    next.category === f.category &&
    next.due === f.due &&
    f.vale !== undefined
  )
    return;
  await db.transaction('rw', db.fixed, db.expenses, async () => {
    await db.fixed.put(next);
    for (const r of await later(month)) {
      if (!(r.items || []).some(i => i.fixed_id === f.id)) continue;
      await db.expenses.update(r.id, { items: r.items.map(i => (i.fixed_id === f.id ? { ...toItem(next), id: i.id, ...keepPaid(i) } : i)) });
    }
  });
}

// Tira o pin: a linha fica neste mês (sem pin) e sai dos meses seguintes.
export async function unpinItem(month, fixedId) {
  await db.transaction('rw', db.fixed, db.expenses, async () => {
    await db.fixed.delete(fixedId);
    const cur = await db.expenses.where('month').equals(month).first();
    if (cur)
      await db.expenses.update(cur.id, {
        items: (cur.items || []).map(({ fixed_id, ...i }) => (fixed_id === fixedId ? i : { ...i, ...(fixed_id ? { fixed_id } : {}) }))
      });
    for (const r of await later(month)) {
      await db.expenses.update(r.id, {
        items: (r.items || []).filter(i => i.fixed_id !== fixedId),
        fixed_applied: (r.fixed_applied || []).filter(x => x !== fixedId)
      });
    }
  });
}

// Define quantas parcelas a conta fixa tem. `current` é o número da parcela em `month`.
// Sem `parcels`, volta a ser uma conta sem fim. Depois da última parcela, a linha sai dos meses seguintes.
export async function setParcels(fixedId, month, { parcels, current = 1 }) {
  const total = Math.floor(Number(parcels)) || 0,
    now = Math.floor(Number(current)) || 1;
  if (total && (now < 1 || now > total)) throw new Error(`A parcela deste mês precisa estar entre 1 e ${total}.`);
  await db.transaction('rw', db.fixed, db.expenses, async () => {
    const f = await db.fixed.get(fixedId);
    if (!f) throw new Error('Conta fixa não encontrada.');
    const { parcels: _p, first: _f, ...rest } = f;
    const next = total ? { ...rest, parcels: total, first: addMonths(month, 1 - now) } : rest;
    await db.fixed.put(next);
    const end = fixedEnd(next);
    if (end)
      for (const r of await db.expenses.where('month').above(end).toArray()) {
        if ((r.items || []).some(i => i.fixed_id === fixedId)) await db.expenses.update(r.id, { items: r.items.filter(i => i.fixed_id !== fixedId) });
      }
  });
}

// Junta as contas fixas repetidas: fica a mais nova; as antigas terminam no mês anterior ao
// começo dela (ou somem, se começaram no mesmo mês). Nos meses a partir de `fromMonth`, tira as
// linhas repetidas que ainda não foram pagas (fica uma por nome). Devolve quantas juntou.
export async function mergeDuplicateFixed(fromMonth) {
  const groups = fixedDuplicates(await db.fixed.toArray());
  if (!groups.length) return { groups: 0, rows: 0 };
  let rows = 0;
  await db.transaction('rw', db.fixed, db.expenses, async () => {
    for (const { keep, drop } of groups) {
      for (const old of drop) {
        if (old.start < keep.start) await db.fixed.update(old.id, { end: addMonths(keep.start, -1) });
        else await db.fixed.delete(old.id);
      }
    }
    const dropIds = new Set(groups.flatMap(g => g.drop.map(d => d.id)));
    const keepByName = new Map(groups.map(g => [norm(g.name), g.keep.id]));
    for (const r of await db.expenses.where('month').aboveOrEqual(fromMonth).toArray()) {
      const seen = new Set();
      const items = [];
      // Linhas da conta que fica e as pagas vêm primeiro, para serem as mantidas.
      const order = i => (i.fixed_id === keepByName.get(norm(i.name)) ? 0 : i.paid_15 || i.paid_30 ? 1 : 2);
      for (const i of [...(r.items || [])].sort((a, b) => order(a) - order(b))) {
        const k = norm(i.name);
        const repeated = keepByName.has(k) && seen.has(k);
        if (repeated && !i.paid_15 && !i.paid_30 && (dropIds.has(i.fixed_id) || i.fixed_id === keepByName.get(k))) {
          rows++;
          continue;
        }
        seen.add(k);
        items.push(i);
      }
      if (items.length !== (r.items || []).length) {
        const byId = new Set(items.map(i => i.id));
        await db.expenses.update(r.id, { items: (r.items || []).filter(i => byId.has(i.id)) });
      }
    }
  });
  return { groups: groups.length, rows };
}
