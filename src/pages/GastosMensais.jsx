import { CifraBadge, GLOW, useGlow } from '@/components/cifra/CifraContext';
import { useEffect, useMemo, useRef, useState } from 'react';
import { onCifraEvent } from '@/lib/cifraEvents';
import { Archive, CopyPlus, FileDown, List, Scale, Table2 } from 'lucide-react';
import AportesShortcut from '@/components/gastos/AportesShortcut';
import { Field } from '@/components/ui/Bits';
import Modal from '@/components/ui/Modal';
import BudgetCard from '@/components/cards/BudgetCard';
import ExpenseTable, { billType } from '@/components/gastos/ExpenseTable';
import SheetSummary from '@/components/gastos/SheetSummary';
import DuplicateForm from '@/components/gastos/DuplicateForm';
import { ParcelForm } from '@/components/gastos/Parcels';
import { Notice, PageHeader } from '@/components/ui/Bits';
import { useConfirm } from '@/components/ui/Confirm';
import { useAction } from '@/components/ui/Toast';
import useExpenses from '@/hooks/useExpenses';
import { useClosedMonths } from '@/hooks/useMonthClose';
import { downloadReports } from '@/services/monthReports';
import { isArchived } from '@/lib/monthClose';
import { db, newId } from '@/db/database';
import { applyFixed, fixedDuplicates, freshCopy, mergeDuplicateFixed, parcelNumber } from '@/db/expenses';
import { payBill, saveVacation, unpayBill } from '@/db/account';
import { lastKnownItems, payRefOf, setAside, vacationPlan } from '@/lib/ferias';
import { Palmtree } from 'lucide-react';
import useAccount from '@/hooks/useAccount';
import { billKey, halfValue, monthBills, paidSoFar, withPlanIncome } from '@/lib/account';
import { addMonths, monthKey } from '@/lib/dates';
import { nameKey } from '@/lib/text';
import { brl, monthLabel, round } from '@/lib/finance';
import { sheetTotals } from '@/lib/sheet';
import { CATEGORIES, categoryById, categoryOf, guessCategory, learnedCategories, totalsByCategory } from '@/lib/categories';

const empty = { income_15: '', income_30: '', items: [], fixed_applied: [] };
// fixed_id marca a linha que veio de uma conta fixa; fixed_applied lista as contas fixas que o mês já recebeu.
const toPayload = d => ({
  income_15: Number(d.income_15) || 0,
  income_30: Number(d.income_30) || 0,
  fixed_applied: d.fixed_applied || [],
  items: (d.items || []).map(i => ({
    id: i.id,
    name: i.name || '',
    vale: Number(i.vale) || 0,
    pagamento: Number(i.pagamento) || 0,
    ...(i.category ? { category: i.category } : {}),
    ...(i.fixed_id ? { fixed_id: i.fixed_id } : {}),
    ...(Number(i.due) >= 1 && Number(i.due) <= 31 ? { due: Math.floor(Number(i.due)) } : {}),
    ...(i.paid_15 ? { paid_15: true } : {}),
    ...(i.paid_30 ? { paid_30: true } : {})
  }))
});

export default function GastosMensais({ data: app, goTo }) {
  const { records, fixed, loading, save, duplicate, pinItem, unpinItem, updatePinned, setParcels } = useExpenses();
  const [parcelFor, setParcelFor] = useState(null);
  const [partialFor, setPartialFor] = useState(null);
  const [editFor, setEditFor] = useState(null);
  const [view, setViewState] = useState(() => {
    try {
      return localStorage.getItem('gastos-vista') === 'planilha' ? 'planilha' : 'lista';
    } catch {
      return 'lista';
    }
  });
  const setView = v => {
    commit();
    setViewState(v);
    try {
      localStorage.setItem('gastos-vista', v);
    } catch {
      /* sem localStorage */
    }
  };
  const [dupOpen, setDupOpen] = useState(false);
  const run = useAction();
  const confirm = useConfirm();
  const dupFixed = useMemo(() => fixedDuplicates(fixed || []), [fixed]);
  const { closed } = useClosedMonths();
  const [showArchived, setShowArchived] = useState(false);
  const [month, setMonth] = useState(monthKey());
  // Abas: mês anterior + atual + 5 à frente, mais qualquer mês que já tenha dados.
  // Meses fechados (relatório já salvo, a partir do dia 2) ficam ocultos, mas os dados continuam no banco.
  const allMonths = useMemo(() => {
    const base = Array.from({ length: 7 }, (_, i) => addMonths(monthKey(), i - 1));
    return [...new Set([...base, ...records.map(r => r.month)])].sort();
  }, [records]);
  const archived = allMonths.filter(m => isArchived(m, { records, closed }));
  const months = showArchived ? allMonths : allMonths.filter(m => m === month || !archived.includes(m));
  const [data, setData] = useState(empty);
  const record = records.find(r => r.month === month);
  const loadedFor = useRef(null);
  const acc = useAccount(app, month);
  const accountId = acc.account?.id;
  const accountOut = useMemo(() => (accountId ? app.withdrawals.filter(w => w.bucket_id === accountId) : []), [app.withdrawals, accountId]);
  const paidAmount = (i, half) => (accountId ? paidSoFar(accountOut, billKey(month, i.id, half)) : 0);

  const persist = next => {
    setData(next);
    save(month, toPayload(next));
  };
  // Mostra o mês e, se faltar alguma conta fixa nele, já inclui e salva.
  const show = (rec, fx) => {
    const base = rec
      ? { income_15: rec.income_15 ?? '', income_30: rec.income_30 ?? '', items: rec.items || [], fixed_applied: rec.fixed_applied || [] }
      : empty;
    const next = applyFixed(fx, month, base);
    if (next) persist(next);
    else setData(base);
  };

  useEffect(() => {
    if (loading || loadedFor.current === month) return;
    loadedFor.current = month;
    show(record, fixed);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega uma vez por mês (loadedFor), não a cada edição das contas fixas
  }, [month, record, loading]);

  // Depois de fixar/desafixar, relê o mês direto do banco (os outros meses já foram atualizados).
  const reload = async () => show(await db.expenses.where('month').equals(month).first(), await db.fixed.toArray());
  // O Cifra mexeu na planilha (conta nova, valor, remover, Desfazer): relê para a tela não
  // gravar por cima com a cópia velha.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => onCifraEvent(e => e.type === 'planilha' && reloadRef.current()), []);
  const togglePin = async (i, commitFirst = true) => {
    if (commitFirst) await commit();
    if (!i.fixed_id) {
      if (await run(() => pinItem(month, i), `"${i.name}" fixada: vai se repetir de ${monthLabel(month)} em diante.`)) await reload();
    } else if (
      await confirm(`Tirar o pin de "${i.name}"?`, {
        message: `A linha continua em ${monthLabel(month)}, mas sai dos meses seguintes.`,
        confirmLabel: 'Tirar pin'
      })
    ) {
      if (await run(() => unpinItem(month, i.fixed_id), 'Pin removido.')) await reload();
    }
  };
  const onSaveParcels = async values => {
    await commit();
    if (await run(() => setParcels(parcelFor.id, month, values), values.parcels ? 'Parcelas salvas.' : 'Conta sem fim.')) {
      setParcelFor(null);
      await reload();
    }
  };
  // Sair de uma célula de linha fixada leva o novo nome/valor para os meses seguintes.
  const commitRow = i => {
    commit();
    if (i.fixed_id) run(() => updatePinned(month, i));
  };
  const commit = () => save(month, toPayload(data));
  const updateItem = (id, patch) => setData(d => ({ ...d, items: d.items.map(i => (i.id === id ? { ...i, ...patch } : i)) }));
  // Entrada vazia = o "(padrão)" que a conta corrente lança (vale e salário do plano).
  const totals = sheetTotals(acc.account ? withPlanIncome({ ...data, month }, acc.plan, acc.account.account_since || '0000-01-01') : data);
  const parcelled = fixed.filter(f => f.parcels && f.start <= month && data.items.some(i => i.fixed_id === f.id)).length;
  // Categoria: a escolhida na linha, ou aprendida pelo nome em outros meses, ou sugerida por palavra-chave.
  const learned = useMemo(() => learnedCategories(records), [records]);
  const byCategory = totalsByCategory(data.items, learned);
  // Contas sem categoria escolhida: a sugestão (aprendida ou pela palavra do nome) só é gravada
  // se você confirmar. Sem sugestão, ficam em "Outros".
  const uncategorized = data.items
    .filter(i => String(i.name || '').trim() && !i.category)
    .map(i => ({ item: i, suggestion: learned[nameKey(i.name)] || guessCategory(i.name) }))
    .filter(x => x.suggestion);
  const applySuggestions = async () => {
    const byId = new Map(uncategorized.map(x => [x.item.id, x.suggestion]));
    const next = { ...data, items: data.items.map(i => (byId.has(i.id) ? { ...i, category: byId.get(i.id) } : i)) };
    persist(next);
    // Conta fixa: a categoria vale também para os próximos meses.
    for (const i of next.items) if (byId.has(i.id) && i.fixed_id) await updatePinned(month, i);
  };
  const setCategory = (i, category) => {
    persist({ ...data, items: data.items.map(x => (x.id === i.id ? { ...x, category } : x)) });
    if (i.fixed_id) run(() => updatePinned(month, { ...i, category }));
  };
  const setFlag = (id, key, value) => persist({ ...data, items: data.items.map(i => (i.id === id ? { ...i, [key]: value } : i)) });
  // Com a conta corrente ativa, marcar como paga tira o dinheiro da conta; desmarcar devolve.
  const togglePaid = async (id, key) => {
    const item = data.items.find(i => i.id === id);
    const half = key === 'paid_15' ? 15 : 30;
    if (!accountId || !item) return setFlag(id, key, !item?.[key]);
    if (item[key] || paidAmount(item, half) > 0) {
      const paid = paidAmount(item, half);
      if (paid > 0 && !(await confirm(`Desmarcar "${item.name}"?`, { message: `${brl(paid)} voltam para a conta corrente.`, confirmLabel: 'Desmarcar' })))
        return;
      if (await run(() => unpayBill(month, id, half), paid > 0 ? `${brl(paid)} devolvidos à conta.` : null)) setFlag(id, key, false);
      return;
    }
    let value = 0;
    if (
      await run(async () => ({ paid: value } = await payBill(month, { ...item, vale: Number(item.vale) || 0, pagamento: Number(item.pagamento) || 0 }, half)))
    ) {
      setFlag(id, key, true);
      run(async () => {}, `"${item.name || 'Conta'}" paga: ${brl(value - paidAmount(item, half))} saiu da conta corrente.`);
    }
  };
  const onPartial = async amount => {
    const { item, half } = partialFor;
    let res;
    if (await run(async () => (res = await payBill(month, item, half, amount)), `${brl(amount)} pagos de "${item.name}".`)) {
      if (res.full) setFlag(item.id, half === 15 ? 'paid_15' : 'paid_30', true);
      setPartialFor(null);
    }
  };
  // Única = só neste mês; Fixa = repete todo mês sem fim; Parcelada = repete por N meses.
  const changeType = async (i, type, commitFirst = true) => {
    if (commitFirst) await commit();
    const f = fixed.find(x => x.id === i.fixed_id);
    if (type === 'unica' && i.fixed_id) return togglePin(i, false);
    if (type === 'fixa') {
      if (!i.fixed_id) return togglePin(i, false);
      if (f?.parcels && (await run(() => setParcels(f.id, month, { parcels: 0 }), 'Agora é fixa: repete todo mês, sem fim.'))) await reload();
      return;
    }
    if (type === 'parcelada') {
      let id = i.fixed_id;
      if (!id && !(await run(async () => (id = await pinItem(month, i))))) return;
      await reload();
      setParcelFor((await db.fixed.get(id)) || null);
    }
  };

  // Traz do mês anterior só as contas que ainda não existem neste mês.
  const copyPrevious = () => {
    const prev = records.find(r => r.month === addMonths(month, -1));
    if (!prev || !(prev.items || []).some(i => i.name))
      return run(async () => {
        throw new Error('O mês anterior está vazio.');
      });
    const names = new Set(data.items.map(i => nameKey(i.name)));
    const missing = prev.items.filter(i => i.name && !names.has(nameKey(i.name))).map(freshCopy);
    if (!missing.length)
      return run(async () => {
        throw new Error('Todas as contas do mês anterior já estão aqui.');
      });
    persist({
      income_15: data.income_15 === '' ? (prev.income_15 ?? '') : data.income_15,
      income_30: data.income_30 === '' ? (prev.income_30 ?? '') : data.income_30,
      items: [...data.items.filter(i => String(i.name || '').trim()), ...missing]
    });
    run(async () => {}, `${missing.length} conta${missing.length > 1 ? 's' : ''} copiada${missing.length > 1 ? 's' : ''} do mês anterior.`);
  };

  // Linhas da lista: uma por metade (vale / pagamento) com valor, na ordem do vencimento.
  const thisMonth = monthKey();
  const todayDay = month === thisMonth ? new Date().getDate() : month < thisMonth ? 99 : null;
  const bills = monthBills({ ...data, month }, accountOut, todayDay, acc.plan);
  const paidTotal = round(bills.reduce((t, x) => t + x.paid, 0));
  const billTotal = round(bills.reduce((t, x) => t + x.value, 0));
  const lateTotal = round(bills.filter(x => x.status === 'atrasada').reduce((t, x) => t + x.left, 0));
  const typeOf = i => billType(i, fixed);
  const next = addMonths(month, 1);
  const idx = months.indexOf(month);
  const goMonth = m => {
    commit();
    loadedFor.current = null;
    setMonth(m);
  };
  const saveBill = async form => {
    const isNew = !data.items.some(i => i.id === form.id);
    const prevItem = data.items.find(i => i.id === form.id);
    const item = {
      ...(prevItem || {}),
      id: form.id,
      name: form.name.trim(),
      vale: form.vale,
      pagamento: form.pagamento,
      category: form.category || undefined,
      due: form.due
    };
    const items = isNew ? [...data.items.filter(i => String(i.name || '').trim()), item] : data.items.map(i => (i.id === item.id ? item : i));
    const nextData = { ...data, items };
    setData(nextData);
    await save(month, toPayload(nextData));
    if (item.fixed_id) await run(() => updatePinned(month, item));
    if (form.type !== typeOf(item)) await changeType(item, form.type, false);
    else if (isNew) run(async () => {}, `"${item.name}" adicionada.`);
    setEditFor(null);
  };
  const removeBill = async item => {
    if (
      !(await confirm(`Apagar "${item.name}" de ${monthLabel(month)}?`, {
        message: item.fixed_id ? 'Ela continua nos meses seguintes (é fixa).' : undefined,
        confirmLabel: 'Apagar'
      }))
    )
      return;
    persist({ ...data, items: data.items.filter(x => x.id !== item.id) });
    setEditFor(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gastos mensais"
        subtitle={acc.account ? '"Pagar" tira o valor da conta corrente. "Parcial" tira só o que você digitar.' : 'Suas contas do mês: marque o que já pagou.'}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => goMonth(months[idx - 1])}
            disabled={idx <= 0}
            aria-label="Mês anterior"
            className="grid h-10 w-10 place-items-center rounded-[10px] border border-line bg-surface disabled:opacity-40"
          >
            ‹
          </button>
          <span className="min-w-[150px] text-center font-semibold">
            {monthLabel(month)}
            {month === thisMonth ? (
              <span className="block text-[11px] font-normal text-faint">mês atual</span>
            ) : closed[month] ? (
              <span className="block text-[11px] font-normal text-faint">fechado</span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => goMonth(months[idx + 1])}
            disabled={idx >= months.length - 1}
            aria-label="Próximo mês"
            className="grid h-10 w-10 place-items-center rounded-[10px] border border-line bg-surface disabled:opacity-40"
          >
            ›
          </button>
          <button
            onClick={() => {
              commit();
              setDupOpen(true);
            }}
            disabled={!data.items.some(i => String(i.name || '').trim())}
            className="min-h-[40px] rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold hover:bg-muted/10 disabled:opacity-40"
          >
            <CopyPlus size={15} className="mr-1 inline" /> Duplicar para {monthLabel(next).split(' ')[0].toLowerCase()}
          </button>
        </div>
      </PageHeader>
      {uncategorized.length > 0 && (
        <Notice tone="info" icon={List}>
          {uncategorized.length} {uncategorized.length > 1 ? 'contas estão' : 'conta está'} sem categoria. Sugestão:{' '}
          {uncategorized.map(x => `${x.item.name} → ${categoryById(x.suggestion).label}`).join(' · ')}.{' '}
          <button className="ml-1 font-semibold underline" onClick={() => run(applySuggestions, 'Categorias gravadas.')}>
            Gravar sugestões
          </button>
        </Notice>
      )}
      {dupFixed.length > 0 && (
        <Notice tone="warn" icon={CopyPlus}>
          Há contas fixas repetidas: {dupFixed.map(g => `${g.name} ×${g.drop.length + 1}`).join(', ')}. Por isso alguns meses futuros nascem com a mesma conta
          duas vezes.{' '}
          <button
            className="ml-1 font-semibold underline"
            onClick={async () => {
              if (
                !(await confirm('Juntar as contas fixas repetidas?', {
                  message: `Fica a versão mais nova de cada uma (o valor de hoje). De ${monthLabel(thisMonth)} em diante, as linhas repetidas que ainda não foram pagas saem da planilha.`,
                  confirmLabel: 'Juntar'
                }))
              )
                return;
              await run(async () => {
                await commit();
                const res = await mergeDuplicateFixed(thisMonth);
                await reload();
                return res;
              }, 'Contas fixas juntadas.');
            }}
          >
            Juntar repetidas
          </button>
        </Notice>
      )}
      {closed[month] && (
        <Notice tone="good" icon={Archive}>
          {monthLabel(month)} já foi fechado: o relatório foi {closed[month].how === 'download' ? 'baixado' : 'salvo na pasta'} em{' '}
          {new Date(closed[month].reportAt).toLocaleDateString('pt-BR')}. Se você mudar algo aqui, baixe o relatório de novo.{' '}
          <button
            onClick={() =>
              run(async () => {
                await commit();
                await downloadReports([month], { mark: false });
              }, 'Relatório baixado (HTML e CSV).')
            }
            className="ml-1 inline-flex items-center gap-1 font-semibold underline"
          >
            <FileDown size={14} /> Baixar relatório
          </button>
        </Notice>
      )}

      <VacationCard month={month} acc={acc} records={records} goTo={goTo} run={run} />

      <div className="flex flex-wrap gap-4">
        <PaidRing paid={paidTotal} total={billTotal} late={lateTotal} />
        <div className="min-w-0 flex-[2_1_420px]">
          <BudgetCard byCategory={byCategory} />
        </div>
      </div>

      {view === 'lista' ? (
        <section className="card rise flex flex-col gap-2 rounded-[20px] px-[22px] py-5">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[15px] font-bold">Contas de {monthLabel(month).split(' ')[0].toLowerCase()}</span>
            <span className="flex flex-wrap gap-2">
              <button
                onClick={() => setView('planilha')}
                className="min-h-[40px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink"
              >
                <Table2 size={15} className="mr-1 inline" /> Ver como planilha
              </button>
              <button
                onClick={copyPrevious}
                className="min-h-[40px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink"
              >
                Copiar do mês anterior
              </button>
              <button
                onClick={() => setEditFor({ id: newId(), name: '', vale: '', pagamento: '', isNew: true })}
                className="btn-primary min-h-[40px] rounded-[10px] text-[13px]"
              >
                + Nova conta
              </button>
            </span>
          </div>
          {!bills.length && <p className="px-1 py-4 text-sm text-muted">Nenhuma conta neste mês. Clique em "+ Nova conta" ou copie do mês anterior.</p>}
          {bills.map(x => (
            <BillRow
              key={x.key}
              bill={x}
              month={month}
              type={typeOf(x.item)}
              parcel={fixed.find(f => f.id === x.item.fixed_id)}
              category={categoryById(categoryOf(x.item, learned)).label}
              hasAccount={!!accountId}
              onPay={() => togglePaid(x.item.id, x.half === 15 ? 'paid_15' : 'paid_30')}
              onPartial={() => {
                commit();
                setPartialFor({ item: { ...x.item, vale: Number(x.item.vale) || 0, pagamento: Number(x.item.pagamento) || 0 }, half: x.half });
              }}
              onEdit={() => setEditFor(x.item)}
            />
          ))}
          {parcelled > 0 && (
            <button
              onClick={() => goTo('simuladores/antecipar')}
              className="mt-1 flex items-center gap-2 px-1 text-left text-[13px] text-muted hover:text-accent"
            >
              <Scale size={15} className="text-accent" /> {parcelled} {parcelled > 1 ? 'contas parceladas' : 'conta parcelada'}: vale antecipar? Veja quanto de
              juros você economiza. <span className="font-semibold text-violet-500 dark:text-violet-300">· Cifra calcula para você</span>
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => setView('lista')}
              className="min-h-[40px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink"
            >
              <List size={15} className="mr-1 inline" /> Ver como lista
            </button>
          </div>
          <div className="grid items-start gap-4 2xl:grid-cols-[1.7fr_1fr]">
            <div className="2xl:order-2">
              <SheetSummary t={totals} />
            </div>
            <ExpenseTable
              className="2xl:order-1"
              data={data}
              totals={totals}
              fixed={fixed}
              month={month}
              learned={learned}
              plan={acc.plan}
              incomes={acc.incomes}
              paidAmount={paidAmount}
              on={{
                income: (key, value) => setData(d => ({ ...d, [key]: value })),
                commit,
                commitRow,
                update: updateItem,
                pin: togglePin,
                parcels: setParcelFor,
                category: setCategory,
                paid: togglePaid,
                type: changeType,
                partial: accountId
                  ? (i, half) => {
                      commit();
                      setPartialFor({ item: { ...i, vale: Number(i.vale) || 0, pagamento: Number(i.pagamento) || 0 }, half });
                    }
                  : undefined,
                remove: id => persist({ ...data, items: data.items.filter(x => x.id !== id) }),
                add: () => persist({ ...data, items: [...data.items, { id: newId(), name: '', vale: '', pagamento: '' }] }),
                copyPrevious
              }}
            />
          </div>
        </div>
      )}

      {month === thisMonth && <AportesShortcut data={app} goTo={goTo} />}

      {archived.length > 0 && (
        <button
          onClick={() => {
            if (showArchived && archived.includes(month)) goMonth(thisMonth);
            setShowArchived(v => !v);
          }}
          className="btn-ghost text-xs"
        >
          <Archive size={14} /> {showArchived ? 'Ocultar meses fechados' : `Ver meses anteriores (${archived.length})`}
        </button>
      )}

      <Modal open={!!editFor} title={editFor?.isNew ? 'Nova conta' : 'Editar conta'} subtitle={monthLabel(month)} onClose={() => setEditFor(null)}>
        {editFor && (
          <BillForm
            item={editFor}
            type={editFor.isNew ? 'unica' : typeOf(editFor)}
            learned={learned}
            onCancel={() => setEditFor(null)}
            onSave={saveBill}
            onDelete={editFor.isNew ? null : () => removeBill(editFor)}
          />
        )}
      </Modal>
      <Modal open={!!parcelFor} title="Parcelas" subtitle={parcelFor?.name} onClose={() => setParcelFor(null)}>
        {parcelFor && <ParcelForm f={parcelFor} month={month} onCancel={() => setParcelFor(null)} onSave={onSaveParcels} />}
      </Modal>
      <Modal open={!!partialFor} title="Pagamento parcial" subtitle={partialFor?.item.name} onClose={() => setPartialFor(null)}>
        {partialFor && (
          <PartialPay
            value={halfValue(partialFor.item, partialFor.half)}
            paid={paidAmount(partialFor.item, partialFor.half)}
            onCancel={() => setPartialFor(null)}
            onSave={onPartial}
          />
        )}
      </Modal>
      <Modal open={dupOpen} wide title="Duplicar mês" subtitle={`Copiar as contas de ${monthLabel(month)}`} onClose={() => setDupOpen(false)}>
        <DuplicateForm
          month={month}
          source={toPayload(data)}
          records={records}
          onCancel={() => setDupOpen(false)}
          onSave={async (targets, opts) => {
            if (await run(() => duplicate(toPayload(data), targets, opts), `Contas copiadas para ${targets.length} ${targets.length > 1 ? 'meses' : 'mês'}.`))
              setDupOpen(false);
          }}
        />
      </Modal>
    </div>
  );
}

const STATUS = {
  paga: ['Paga', 'text-accent', 'border-line text-muted'],
  atrasada: ['Atrasada', 'text-bad', 'border-red-500 text-bad'],
  hoje: ['Vence hoje', 'text-warn', 'border-amber-500 text-warn'],
  parcial: ['Parcial', 'text-warn', 'border-line text-muted'],
  aberta: ['A vencer', 'text-faint', 'border-line text-muted']
};
const TYPE_LABEL = { unica: 'Única', fixa: 'Fixa', parcelada: 'Parcelada' };

function BillRow({ bill, month, type, parcel, category, hasAccount, onPay, onPartial, onEdit }) {
  const glow = useGlow(bill.key);
  const [label, color, box] = STATUS[bill.status] || STATUS.aberta;
  const paid = bill.status === 'paga';
  const tag = type === 'parcelada' && parcel?.parcels ? `${parcelNumber(parcel, month)}/${parcel.parcels}` : TYPE_LABEL[type];
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-[14px] border border-line px-3.5 py-3 transition-shadow hover:bg-muted/10 ${glow ? GLOW : ''}`}>
      <span className={`flex h-[46px] w-[46px] flex-none flex-col items-center justify-center rounded-xl border ${box}`}>
        <span className="text-[10px] uppercase">{monthLabel(month).slice(0, 3)}</span>
        <span className="num text-base font-extrabold leading-none">{bill.due ? String(bill.due).padStart(2, '0') : '—'}</span>
      </span>
      <button onClick={onEdit} className="flex min-w-0 flex-[1_1_160px] flex-col gap-0.5 text-left" aria-label={`Editar ${bill.name}`}>
        <span className="font-semibold hover:text-accent">{bill.name}</span>
        <span className="text-xs text-faint">
          {category} · {tag} · {bill.half === 15 ? 'no vale' : 'no pagamento'}
        </span>
      </button>
      <CifraBadge id={bill.key} />
      <span className={`rounded-full bg-muted/10 px-2.5 py-0.5 text-xs font-bold ${color}`}>{label}</span>
      <span className="num min-w-[100px] text-right font-bold">
        {bill.status === 'parcial' ? (
          <>
            {brl(bill.paid)} <span className="text-xs font-normal text-faint">de {brl(bill.value)}</span>
          </>
        ) : (
          brl(bill.value)
        )}
      </span>
      {paid ? (
        <button
          onClick={onPay}
          className="min-h-[40px] rounded-[10px] border border-line px-3.5 text-[13px] text-muted hover:text-ink"
          aria-label={`Desfazer pagamento de ${bill.name}`}
        >
          Desfazer
        </button>
      ) : (
        <span className="flex gap-1.5">
          <button
            onClick={onPay}
            className="min-h-[40px] rounded-[10px] bg-emerald-500 px-4 text-[13px] font-bold text-emerald-950 hover:bg-emerald-400"
            aria-label={`Pagar ${bill.name}`}
          >
            Pagar
          </button>
          {hasAccount && (
            <button
              onClick={onPartial}
              className="min-h-[40px] rounded-[10px] border border-line px-3.5 text-[13px] font-semibold hover:bg-muted/10"
              aria-label={`Pagamento parcial de ${bill.name}`}
            >
              Parcial
            </button>
          )}
        </span>
      )}
    </div>
  );
}

const PaidRing = ({ paid, total, late }) => {
  const C = 2 * Math.PI * 54;
  const f = total > 0 ? Math.min(1, paid / total) : 0;
  return (
    <section className="card rise flex flex-[1_1_300px] flex-wrap items-center gap-5 rounded-[20px] p-[22px]">
      <div className="relative h-[130px] w-[130px] flex-none">
        <svg viewBox="0 0 130 130" width="130" height="130" role="img" aria-label={`${Math.round(f * 100)}% das contas pagas`} className="-rotate-90">
          <circle cx="65" cy="65" r="54" fill="none" stroke="rgb(var(--muted) / 0.1)" strokeWidth="12" />
          <circle cx="65" cy="65" r="54" fill="none" stroke="#10B981" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${f * C} ${C}`} />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <span className="num text-2xl font-extrabold">{Math.round(f * 100)}%</span>
          <span className="text-[11px] text-muted">pago</span>
        </div>
      </div>
      <div className="flex flex-[1_1_140px] flex-col gap-2">
        <div className="flex flex-col">
          <span className="text-xs text-muted">Já pago</span>
          <span className="num text-lg font-bold text-accent">{brl(paid)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs text-muted">Falta pagar</span>
          <span className="num text-lg font-bold">{brl(Math.max(0, total - paid))}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs text-muted">Atrasadas</span>
          <span className="num text-lg font-bold text-bad">{brl(late)}</span>
        </div>
      </div>
    </section>
  );
};

// Formulário de uma conta: nome, categoria, tipo (única/fixa/parcelada), vencimento e os valores.
function BillForm({ item, type: initialType, learned, onSave, onCancel, onDelete }) {
  const [f, setF] = useState({
    id: item.id,
    name: item.name || '',
    category: item.category || (item.name ? categoryOf(item, learned) : ''),
    type: initialType,
    due: item.due || '',
    vale: item.vale || '',
    pagamento: item.pagamento || ''
  });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        onSave({
          ...f,
          due: Number(f.due) >= 1 && Number(f.due) <= 31 ? Math.floor(Number(f.due)) : '',
          vale: Number(f.vale) || 0,
          pagamento: Number(f.pagamento) || 0
        });
      }}
    >
      <Field label="Nome da conta">
        <input autoFocus required value={f.name} onChange={e => set('name', e.target.value)} placeholder="Ex.: Internet" maxLength={60} className="field" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Categoria">
          <select value={f.category} onChange={e => set('category', e.target.value)} className="field">
            <option value="">Automática</option>
            {CATEGORIES.map(c => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Vence dia">
          <input type="number" min="1" max="31" value={f.due} onChange={e => set('due', e.target.value)} placeholder="—" className="field" />
        </Field>
      </div>
      <fieldset>
        <legend className="label mb-1">Tipo</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(TYPE_LABEL).map(([v, l]) => (
            <button
              type="button"
              key={v}
              onClick={() => set('type', v)}
              aria-pressed={f.type === v}
              className={`min-h-[40px] rounded-xl border px-3.5 text-sm font-semibold ${f.type === v ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {l}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-faint">
          {f.type === 'unica' ? 'Só neste mês.' : f.type === 'fixa' ? 'Repete todo mês, sem fim.' : 'Repete pelo número de parcelas (você escolhe a seguir).'}
        </p>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Paga com o vale (R$)">
          <input type="number" min="0" step="0.01" value={f.vale} onChange={e => set('vale', e.target.value)} placeholder="0,00" className="field" />
        </Field>
        <Field label="Paga com o pagamento (R$)">
          <input type="number" min="0" step="0.01" value={f.pagamento} onChange={e => set('pagamento', e.target.value)} placeholder="0,00" className="field" />
        </Field>
      </div>
      <div className="flex flex-wrap justify-between gap-2 pt-1">
        {onDelete ? (
          <button type="button" onClick={onDelete} className="btn-ghost text-bad">
            Apagar conta
          </button>
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary">
            Cancelar
          </button>
          <button className="btn-primary">Salvar</button>
        </span>
      </div>
    </form>
  );
}

// Paga só uma parte da conta; cada parcial sai da conta corrente na hora.
function PartialPay({ value, paid, onSave, onCancel }) {
  const left = Math.max(0, Math.round((value - paid) * 100) / 100);
  const [amount, setAmount] = useState('');
  const n = Number(String(amount).replace(',', '.')) || 0;
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault();
        onSave(n);
      }}
    >
      <p className="text-sm text-muted">
        Valor da conta {brl(value)} · já pago {brl(paid)} · falta <strong className="text-ink">{brl(left)}</strong>
      </p>
      <Field label="Quanto você pagou agora">
        <input autoFocus className="input" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(left)} />
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-ghost">
          Cancelar
        </button>
        <button disabled={!(n > 0)} className="btn-primary">
          Pagar {n > 0 ? brl(n) : ''}
        </button>
      </div>
    </form>
  );
}

// "Mês de férias": marcar abre a tela do mês atípico (#ferias/AAAA-MM). Marcado, mostra o resumo.
function VacationCard({ month, acc, records, goTo, run }) {
  const marked = !!acc.plan?.ferias?.[month];
  const short = m => monthLabel(m).split(' ')[0].toLowerCase();
  if (!marked)
    return (
      <label className="card no-lift flex cursor-pointer flex-wrap items-center gap-3 rounded-[16px] px-4 py-3">
        <input
          type="checkbox"
          checked={false}
          onChange={async () => {
            const p = { ...acc.plan, ferias: { ...(acc.plan.ferias || {}), [month]: {} } };
            const vp = vacationPlan(month, p);
            const holes = [...new Set(vp.holes.map(h => h.payMonth))].map(short).join(' e ');
            const ok = await run(
              () => saveVacation(month, {}),
              `Anotado: ${short(month)} é mês de férias. Como você recebe pelo mês ${payRefOf(acc.plan)}, o aperto vem em ${holes}. Quando as férias caírem, eu te lembro de separar o valor das contas.`
            );
            if (ok) goTo(`ferias/${month}`);
          }}
          className="h-5 w-5 accent-[rgb(var(--accent))]"
          aria-label="Mês de férias"
        />
        <Palmtree size={18} className="text-accent" />
        <span className="min-w-0 flex-1">
          <b className="block text-sm">Mês de férias</b>
          <span className="text-xs text-muted">
            Sai de férias em {short(month)}? Marque e o app calcula as férias e quanto guardar para o mês em que o salário vem menor.
          </span>
        </span>
      </label>
    );
  const vp = vacationPlan(month, acc.plan);
  const sep = setAside(vp, records || [], lastKnownItems(records || [], month));
  const holes = [...new Set(vp.holes.map(h => h.payMonth))];
  return (
    <div className="card no-lift flex flex-wrap items-center gap-3 rounded-[16px] border-info/50 bg-info/10 px-4 py-3">
      <Palmtree size={20} className="text-info" />
      <span className="min-w-0 flex-1 text-sm">
        <b>{monthLabel(month).split(' ')[0]} é mês de férias.</b>{' '}
        <span className="text-muted">
          As férias caem até {vp.payDate.slice(8)}/{vp.payDate.slice(5, 7)} (≈ {brl(vp.total)}). O salário de {holes.map(short).join(' e ')}{' '}
          {holes.length > 1 ? 'vêm' : 'vem'} menor: separe {brl(sep.total)} para as contas.
        </span>
      </span>
      <button className="btn-secondary min-h-[40px]" onClick={() => goTo(`ferias/${month}`)}>
        Abrir mês de férias
      </button>
    </div>
  );
}
