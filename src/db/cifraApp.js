// Gravações das ações novas do Cifra (lib/cifraAppRespostas.js). Só rodam depois do Confirmar
// (ou na hora, nas de tela como tema e zoom) e cada uma devolve `undo`, que volta como estava.
// Usam as mesmas funções das telas: planilha (db/expenses), conta corrente (db/account),
// e as de useFinanceData que chegam em `ops` (marcar aporte, mudar bucket, cotações).
import { db, newId, stamp } from '@/db/database';
import {
  adjustBalance,
  creditAccount,
  debitAccount,
  deleteMovement,
  patchIncomePlan,
  removeByKey,
  removeVacation,
  restoreIncomePlan,
  restoreMovement,
  saveVacation,
  unpayBill
} from '@/db/account';
import { duplicateExpenses, pinItem, setParcels, unpinItem, updatePinned } from '@/db/expenses';
import { invalidateSnapshots } from '@/db/snapshots';
import { aporteKey } from '@/lib/account';
import { compareWithBank, withCheck } from '@/lib/bankCheck';
import { today } from '@/lib/dates';
import { brl, round, stockQuantity } from '@/lib/finance';
import { cifraEvent } from '@/lib/cifraEvents';
import { REMINDERS_KEY, REMINDER_DEFAULTS } from '@/lib/reminders';
import { backupIfPossible } from '@/services/autoBackup';
import { cloudBackupIfPossible } from '@/services/cloudBackup';
import { fetchDollarRate } from '@/services/quotes';
import { fetchMarketRates } from '@/services/rates';
import { statusVoz } from '@/services/cifraVoz';

// ---------- Ajudantes ----------
const getSetting = async (key, defaults = {}) => ({ ...defaults, ...((await db.settings.get(key))?.value || {}) });
async function patchSetting(key, patch, defaults = {}) {
  const raw = (await db.settings.get(key))?.value;
  await db.settings.put({ key, value: { ...defaults, ...(raw || {}), ...patch } });
  return () => (raw === undefined ? db.settings.delete(key) : db.settings.put({ key, value: raw }));
}
// Desfazer da planilha (Gastos mensais + contas fixas): compara antes, logo depois e na hora do
// Desfazer. Só volta a linha que o Cifra mexeu E que ninguém mudou depois; o que você editou
// na tela depois da ação fica como está.
const TABELAS_PLANILHA = ['expenses', 'fixed'];
const porId = rows => new Map(rows.map(r => [r.id, r]));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function snapPlanilha() {
  const antes = {};
  for (const t of TABELAS_PLANILHA) antes[t] = porId(await db[t].toArray());
  let depois = null;
  const fechar = async () => {
    depois = {};
    for (const t of TABELAS_PLANILHA) depois[t] = porId(await db[t].toArray());
  };
  const volta = async () => {
    if (!depois) await fechar(); // erro no meio da ação: volta tudo o que ela chegou a gravar
    let mantidas = 0;
    await db.transaction('rw', db.expenses, db.fixed, async () => {
      for (const t of TABELAS_PLANILHA) {
        const agora = porId(await db[t].toArray());
        const ids = new Set([...antes[t].keys(), ...depois[t].keys()]);
        for (const id of ids) {
          const a = antes[t].get(id),
            d = depois[t].get(id),
            n = agora.get(id);
          if (igual(a, d)) continue; // o Cifra não mexeu nesta linha
          if (!igual(n, d)) {
            mantidas++; // mudou de novo depois da ação: não passo por cima
            continue;
          }
          if (a) await db[t].put(a);
          else await db[t].delete(id);
        }
      }
    });
    cifraEvent('planilha');
    if (mantidas) throw new Error('Desfeito em parte: você editou essa conta depois, e a sua edição ficou como está.');
  };
  volta.fechar = fechar;
  return volta;
}
async function monthRecord(month) {
  const rec = await db.expenses.where('month').equals(month).first();
  if (rec) return rec;
  const fresh = { id: newId(), created_date: stamp(), month, items: [], fixed_applied: [] };
  await db.expenses.add(fresh);
  return fresh;
}
const setFlag = async (month, itemId, half, value) => {
  const rec = await db.expenses.where('month').equals(month).first();
  if (!rec) return;
  const flag = half === 15 ? 'paid_15' : 'paid_30';
  await db.expenses.update(rec.id, { items: (rec.items || []).map(i => (i.id === itemId ? { ...i, [flag]: value } : i)) });
};
const precisaOps = (ops, nome) => {
  if (!ops?.[nome]) throw new Error('Abra o app de novo e tente outra vez.');
  return ops[nome];
};

// Preferências de tela (iguais aos botões de Aparência).
const lsGet = k => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* sem localStorage: vale só até fechar */
  }
};
const flag = (key, className, on) => {
  document.documentElement.classList.toggle(className, on);
  lsSet(key, on ? 'on' : 'off');
  window.dispatchEvent(new CustomEvent('preferencia-de-tela', { detail: { key, on } }));
};
const avisaTela = (key, on) => window.dispatchEvent(new CustomEvent('preferencia-de-tela', { detail: { key, on } }));
const ZOOMS = [0.8, 0.9, 1, 1.1];
async function zoomAtual() {
  const r = await fetch('/__zoom');
  if (!r.ok) throw new Error();
  return Number((await r.json()).zoom) || 1;
}
async function setZoom(v) {
  const r = await fetch(`/__zoom?set=${v}`);
  if (!r.ok) throw new Error('Não consegui mudar o zoom.');
}

async function runConfig(a) {
  if (a.key === 'tema') {
    const antes = document.documentElement.classList.contains('dark');
    const dark = a.value === 'escuro';
    document.documentElement.classList.toggle('dark', dark);
    lsSet('tema', dark ? 'escuro' : 'claro');
    avisaTela('tema', dark);
    return () => {
      document.documentElement.classList.toggle('dark', antes);
      lsSet('tema', antes ? 'escuro' : 'claro');
      avisaTela('tema', antes);
    };
  }
  if (a.key === 'animacoes') {
    const antes = lsGet('animacoes');
    document.documentElement.classList.toggle('no-motion', !a.value);
    lsSet('animacoes', a.value ? 'on' : 'off');
    avisaTela('animacoes', Boolean(a.value));
    return () => {
      document.documentElement.classList.toggle('no-motion', antes === 'off');
      lsSet('animacoes', antes);
      avisaTela('animacoes', antes !== 'off');
    };
  }
  if (a.key === 'valores' || a.key === 'compacto') {
    const [key, cls] = a.key === 'valores' ? ['ocultar-valores', 'hide-values'] : ['modo-compacto', 'compact'];
    const antes = document.documentElement.classList.contains(cls);
    flag(key, cls, a.key === 'valores' ? !a.value : a.value);
    return () => flag(key, cls, antes);
  }
  if (a.key === 'zoom') {
    if (typeof location === 'undefined' || location.protocol !== 'app:')
      throw new Error('No navegador o zoom é pelo Ctrl + e Ctrl −. No app instalado eu mudo sozinho.');
    const antes = await zoomAtual();
    const i = ZOOMS.findIndex(z => Math.abs(z - antes) < 0.01);
    const alvo = typeof a.value === 'number' ? a.value : ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 1 : i) + (a.value === 'mais' ? 1 : -1)))];
    if (Math.abs(alvo - antes) < 0.01) throw new Error(a.value === 'mais' ? 'Já está no maior tamanho (110%).' : 'Já está no menor tamanho (80%).');
    await setZoom(alvo);
    return () => setZoom(antes);
  }
  if (a.key === 'voz') {
    if (a.value) {
      const st = await statusVoz().catch(() => null);
      if (!st?.temPacote) throw new Error('A voz ainda não foi baixada. Em Configurações > Cifra > Voz, aperte "Baixar voz" (uma vez só).');
    }
    return patchSetting('cifra', { voz: a.value });
  }
  if (a.key === 'velocidade') return patchSetting('cifra', { vozVelocidade: a.value });
  throw new Error('Configuração desconhecida.');
}

// ---------- Ações ----------
export const APP_ACTIONS = [
  'config',
  'perfil',
  'lembretes',
  'lembrete-conta',
  'backup-agora',
  'dolar-atualizar',
  'cotacoes-atualizar',
  'taxas-atualizar',
  'renda',
  'ajuste-saldo',
  'gasto-editar',
  'gasto-apagar',
  'conta-nova',
  'conta-editar',
  'conta-desmarcar',
  'conta-remover',
  'duplicar-mes',
  'ferias',
  'ferias-remover',
  'compra-cotas',
  'venda-cotas',
  'ativo-novo',
  'taxa-bucket',
  'conferir',
  'bucket-arquivar',
  'aporte-mes',
  'aporte-desfazer',
  'colchao',
  'meta-renda',
  'meta-nova',
  'meta-remover'
];

export async function runAppAction(a, { ops = null } = {}) {
  switch (a.kind) {
    case 'config':
      return { message: a.label, undo: await runConfig(a) };
    case 'perfil':
      return { message: 'Perfil atualizado.', undo: await patchSetting('perfil', a.patch, { nome: '', aniversario: '' }) };
    case 'lembretes':
      return { message: 'Lembrete ligado.', undo: await patchSetting(REMINDERS_KEY, a.patch, REMINDER_DEFAULTS) };
    case 'lembrete-conta': {
      const volta = await snapPlanilha();
      if (a.due) await editItem(today().slice(0, 7), a.itemId, { due: a.due }, true);
      await volta.fechar();
      const voltaCfg = await patchSetting(REMINDERS_KEY, { contas: true }, REMINDER_DEFAULTS);
      return {
        message: 'Combinado: aviso no dia do vencimento.',
        undo: async () => {
          await voltaCfg();
          await volta();
        }
      };
    }
    case 'backup-agora': {
      const pc = await backupIfPossible().catch(() => false);
      const nuvem = await cloudBackupIfPossible().catch(() => false);
      if (!pc && !nuvem) throw new Error('Nenhuma pasta de backup está pronta. Abra Backup e escolha (ou reative) a pasta.');
      return {
        message: `Backup gravado${pc && nuvem ? ' no computador e no Google Drive' : pc ? ' na pasta do computador' : ' no Google Drive'}.`,
        undo: null
      };
    }
    case 'dolar-atualizar': {
      const rate = await fetchDollarRate();
      const fed = (await db.buckets.toArray()).filter(b => b.rate_type === 'fed');
      for (const b of fed) await db.buckets.update(b.id, { current_dollar_rate: rate, dollar_rate_updated_date: today() });
      return { message: `Dólar atualizado: R$ ${rate.toFixed(2).replace('.', ',')}.`, undo: null };
    }
    case 'cotacoes-atualizar': {
      const res = ops?.refreshQuotes ? await ops.refreshQuotes() : null;
      if (res === null && !(await db.stocks.count())) throw new Error('Não há FIIs nem ações cadastrados.');
      return { message: 'Cotações atualizadas.', undo: null };
    }
    case 'taxas-atualizar': {
      const v = await fetchMarketRates();
      const p = x => (x?.value == null ? '—' : `${Number(x.value).toLocaleString('pt-BR')}%`);
      return { message: `Taxas atualizadas: Selic ${p(v.selic)}, CDI ${p(v.cdi)}, IPCA ${p(v.ipca)}.`, undo: null };
    }
    case 'renda': {
      const before = await patchIncomePlan(a.patch);
      return { message: 'Salário atualizado.', undo: () => restoreIncomePlan(before) };
    }
    case 'ajuste-saldo': {
      const { diff, row } = await adjustBalance({ target: a.target, current: a.current, note: 'Ajuste pelo Cifra' });
      return {
        message: `Saldo ajustado (${diff > 0 ? '+' : '−'}${brl(Math.abs(diff))}).`,
        undo: () => deleteMovement(row, diff > 0 ? 'extras' : 'withdrawals')
      };
    }
    case 'gasto-editar': {
      const row = await db.withdrawals.get(a.id);
      if (!row) throw new Error('Esse gasto não existe mais.');
      await db.withdrawals.update(a.id, { amount: round(a.amount) });
      await invalidateSnapshots(row.date);
      return {
        message: 'Gasto corrigido.',
        undo: async () => {
          await db.withdrawals.put(row);
          await invalidateSnapshots(row.date);
        }
      };
    }
    case 'gasto-apagar': {
      const row = await db.withdrawals.get(a.id);
      if (!row) throw new Error('Esse gasto não existe mais.');
      await deleteMovement(row, 'withdrawals');
      return { message: 'Gasto apagado. O valor voltou para a conta.', undo: () => restoreMovement(row, 'withdrawals') };
    }

    // ----- Planilha (Gastos mensais) -----
    case 'conta-nova': {
      const volta = await snapPlanilha();
      try {
        const rec = await monthRecord(a.month);
        const item = {
          id: newId(),
          name: a.name,
          vale: a.half === 15 ? round(a.value) : 0,
          pagamento: a.half === 15 ? 0 : round(a.value),
          ...(a.due ? { due: a.due } : {})
        };
        await db.expenses.update(rec.id, { items: [...(rec.items || []).filter(i => String(i.name || '').trim()), item] });
        if (a.tipo === 'fixa' || a.tipo === 'parcelada') {
          const fixedId = await pinItem(a.month, item);
          if (a.tipo === 'parcelada') await setParcels(fixedId, a.month, { parcels: a.parcels, current: 1 });
        }
      } catch (e) {
        await volta();
        throw e;
      }
      cifraEvent('planilha');
      await volta.fechar();
      return { message: `"${a.name}" adicionada em Gastos mensais.`, undo: volta };
    }
    case 'conta-editar': {
      const volta = await snapPlanilha();
      await editItem(a.month, a.itemId, a.patch, a.sempre);
      await volta.fechar();
      return { message: 'Conta atualizada.', undo: volta };
    }
    case 'conta-remover': {
      const volta = await snapPlanilha();
      const rec = await db.expenses.where('month').equals(a.month).first();
      const item = (rec?.items || []).find(i => i.id === a.itemId);
      if (!item) throw new Error('Essa conta não está mais na planilha.');
      if (item.fixed_id) await unpinItem(a.month, item.fixed_id);
      if (!a.keepThisMonth) {
        const cur = await db.expenses.where('month').equals(a.month).first();
        await db.expenses.update(cur.id, { items: (cur.items || []).filter(i => i.id !== a.itemId) });
      }
      cifraEvent('planilha');
      await volta.fechar();
      return { message: `"${item.name}" removida.`, undo: volta };
    }
    case 'conta-desmarcar': {
      const removed = [];
      for (const half of a.halves) {
        removed.push(...(await unpayBill(a.month, a.itemId, half)));
        await setFlag(a.month, a.itemId, half, false);
      }
      cifraEvent('planilha');
      return {
        message: 'Conta desmarcada.',
        undo: async () => {
          for (const r of removed) await db[r.table].put(r.row);
          for (const half of a.halves) await setFlag(a.month, a.itemId, half, true);
          if (removed.length) await invalidateSnapshots(removed.map(r => r.row.date).sort()[0]);
          cifraEvent('planilha');
        }
      };
    }
    case 'duplicar-mes': {
      const volta = await snapPlanilha();
      const src = await db.expenses.where('month').equals(a.from).first();
      if (!src) throw new Error('O mês de origem está vazio.');
      await duplicateExpenses(src, [a.to], { incomes: false, mode: 'merge' });
      cifraEvent('planilha');
      await volta.fechar();
      return { message: 'Contas copiadas.', undo: volta };
    }
    case 'ferias': {
      const before = await saveVacation(a.month, a.patch);
      return { message: 'Férias marcadas. Veja os valores em Mês de férias.', undo: () => restoreIncomePlan(before) };
    }
    case 'ferias-remover': {
      const before = await removeVacation(a.month);
      return { message: 'Férias desmarcadas.', undo: () => restoreIncomePlan(before) };
    }

    // ----- FIIs e ações (como o formulário de operação) -----
    case 'compra-cotas':
    case 'venda-cotas': {
      const stock = await db.stocks.get(a.stockId);
      if (!stock) throw new Error('Ativo não encontrado.');
      const sell = a.kind === 'venda-cotas';
      if (sell && Number(a.quantity) > stockQuantity(stock))
        throw new Error(`Você tem apenas ${stockQuantity(stock).toLocaleString('pt-BR')} cotas de ${stock.ticker}.`);
      const id = newId();
      const date = today();
      const op = {
        id,
        kind: sell ? 'sell' : 'buy',
        amount: round(a.amount),
        quantity: Number(a.quantity),
        date,
        note: sell ? 'Venda pelo Cifra' : 'Pelo Cifra'
      };
      await db.stocks.update(stock.id, { contributions: [...(stock.contributions || []), op] });
      await invalidateSnapshots(date);
      if (a.fromAccount) {
        const note = `${sell ? 'Venda' : 'Compra'} de ${Number(a.quantity).toLocaleString('pt-BR')} ${stock.ticker}`;
        if (sell) await creditAccount({ key: `venda-${id}`, kind: 'venda', amount: a.amount, date, note });
        else await debitAccount({ key: `compra-${id}`, kind: 'compra', amount: a.amount, date, type: 'aporte', category: 'investimento', note });
      }
      return {
        message: `${sell ? 'Venda' : 'Compra'} de ${stock.ticker} lançada.`,
        undo: async () => {
          const cur = await db.stocks.get(stock.id);
          await db.stocks.update(stock.id, { contributions: (cur?.contributions || []).filter(c => c.id !== id) });
          await removeByKey(`${sell ? 'venda' : 'compra'}-${id}`);
          await invalidateSnapshots(date);
        }
      };
    }
    case 'ativo-novo': {
      await precisaOps(ops, 'addStock')({ ticker: a.ticker, type: a.tipo });
      return {
        message: `${a.ticker} cadastrado.`,
        undo: async () => {
          const s = await db.stocks.where('ticker').equals(a.ticker).first();
          if (s && !(s.contributions || []).length) await db.stocks.delete(s.id);
        }
      };
    }

    // ----- Investimentos -----
    case 'taxa-bucket': {
      const prev = await db.buckets.get(a.bucketId);
      if (!prev) throw new Error('Bucket não encontrado.');
      await precisaOps(ops, 'updateBucket')(a.bucketId, a.patch);
      return {
        message: `Taxa de ${prev.name} atualizada.`,
        undo: async () => {
          await db.buckets.put(prev);
          await invalidateSnapshots(today());
        }
      };
    }
    case 'conferir': {
      const b = await db.buckets.get(a.bucketId);
      if (!b) throw new Error('Bucket não encontrado.');
      const c = compareWithBank(a.app, a.bank);
      const antes = b.bank_checks;
      await db.buckets.update(b.id, {
        bank_checks: withCheck(b, { date: today(), bank: c.bank, app: c.app, diff: c.diff, status: c.status, adjusted: false })
      });
      return { message: 'Conferência registrada.', undo: () => voltaCampo(b.id, 'bank_checks', antes) };
    }
    case 'bucket-arquivar': {
      const antes = (await db.buckets.get(a.bucketId))?.archived;
      await precisaOps(ops, 'updateBucket')(a.bucketId, { archived: true });
      return { message: 'Arquivado.', undo: () => voltaCampo(a.bucketId, 'archived', antes) };
    }
    case 'aporte-mes': {
      const mark = precisaOps(ops, 'mark');
      const month = today().slice(0, 7);
      const rec = await db.records.where('month').equals(month).first();
      const feitos = [];
      try {
        for (const it of a.itens) {
          const b = await db.buckets.get(it.id);
          if (!b) continue;
          await mark(b, a.total, b.current_dollar_rate || b.last_dollar_rate || null, it.amount);
          feitos.push(b.id);
        }
      } catch (e) {
        await voltaAporte(month, rec, feitos);
        throw e;
      }
      return {
        message: `Aporte do mês lançado em ${feitos.length} ${feitos.length === 1 ? 'investimento' : 'investimentos'}.`,
        undo: () => voltaAporte(month, rec, feitos)
      };
    }
    case 'aporte-desfazer': {
      const month = today().slice(0, 7);
      const rec = await db.records.where('month').equals(month).first();
      if (!rec) throw new Error('Não há aporte do mês.');
      const allocations = rec.allocations.filter(x => x.bucket_id !== a.bucketId);
      if (allocations.length) await db.records.update(rec.id, { allocations });
      else await db.records.delete(rec.id);
      const removed = await removeByKey(aporteKey(month, a.bucketId));
      await invalidateSnapshots(a.alloc?.date || `${month}-01`);
      return {
        message: 'Aporte desfeito.',
        undo: async () => {
          await db.records.put(rec);
          for (const r of removed) await db[r.table].put(r.row);
          await invalidateSnapshots(a.alloc?.date || `${month}-01`);
        }
      };
    }
    case 'colchao':
      return { message: 'Colchão atualizado.', undo: await patchSetting('assistant', a.patch, await getSetting('assistant')) };
    case 'meta-renda':
      return { message: 'Meta de renda passiva atualizada.', undo: await patchSetting('rendaPassiva', a.patch, { target: 0, label: '' }) };
    case 'meta-nova': {
      const id = newId();
      await db.goals.add({ id, name: a.name, target_amount: Number(a.target) });
      return { message: 'Meta criada. Veja em Metas.', undo: () => db.goals.delete(id) };
    }
    case 'meta-remover': {
      await db.goals.delete(a.goal.id);
      return { message: 'Meta apagada.', undo: () => db.goals.put(a.goal) };
    }
    default:
      return null;
  }
}

// Volta um campo do bucket como era, inclusive "não existia" (sem deixar um [] ou false no lugar).
async function voltaCampo(id, campo, antes) {
  const cur = await db.buckets.get(id);
  if (!cur) return;
  const { [campo]: _fora, ...resto } = cur;
  await db.buckets.put(antes === undefined ? resto : { ...resto, [campo]: antes });
}

// Muda uma linha da planilha. `sempre`: leva para os próximos meses (conta fixa).
async function editItem(month, itemId, patch, sempre) {
  const rec = await db.expenses.where('month').equals(month).first();
  const item = (rec?.items || []).find(i => i.id === itemId);
  if (!item) throw new Error('Essa conta não está mais na planilha.');
  const next = { ...item, ...patch };
  await db.expenses.update(rec.id, { items: rec.items.map(i => (i.id === itemId ? next : i)) });
  if (sempre && next.fixed_id) await updatePinned(month, next);
  cifraEvent('planilha');
}

// Volta o aporte do mês: o registro como era e sem as saídas da conta que o aporte lançou.
async function voltaAporte(month, rec, ids) {
  for (const id of ids) await removeByKey(aporteKey(month, id));
  const cur = await db.records.where('month').equals(month).first();
  if (rec) await db.records.put(rec);
  else if (cur) await db.records.delete(cur.id);
  await invalidateSnapshots(`${month}-01`);
}
