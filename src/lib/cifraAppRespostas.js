// Respostas do Cifra para o que o leitor de lib/cifraApp.js entendeu. Sem IA e sem conta própria:
// todo número sai das mesmas funções das telas (conta corrente, planilha, plano, Fechamento,
// Evolução, FIIs, simuladores, Ajudante do IR). Ações voltam com `action` e só gravam no Confirmar.
import { MESES, findName } from './cifraApp';
import { addMonths, monthKey as monthOf } from './dates';
import { brl, pct, round, effectiveRate, stockAveragePrice, stockQuantity, stockInvested, stockMarketValue, withdrawalBrl, bucketBalance } from './finance';
import { contributionPlan } from './plan';
import { aporteCapacity, streak } from './aporte';
import { dailyBalance, filterStatement, halfValue } from './account';
import { dividendYield } from './stocks';
import { passiveIncome } from './proventos';
import { milestonesReached, nextMilestone } from './history';
import { monthClosing } from './closing';
import { learnedCategories } from './categories';
import { vacationPlan, setAside, lastKnownItems, vacationMonths } from './ferias';
import { yearReview } from './retro';
import { irReport } from './ir';
import { simulateConsigned } from './loan';
import { interestSavings, simulateAnticipation } from './debt';
import { retirementPlan } from './retirement';
import { compareInvestments } from './compare';
import { calcAnswer } from './cifraTriagem';
import { monthUsage } from './cifraUsage';
import { nameKey } from './text';

export const APP_TYPES = [
  'conta-ja-paga',
  'conversa',
  'taxa-mercado',
  'dolar-atualizar',
  'cotacoes-atualizar',
  'taxas-atualizar',
  'config',
  'perfil',
  'backup-agora',
  'backup-quando',
  'ia-gasto',
  'lembrete',
  'sobra-metade',
  'salario-valor',
  'vale-valor',
  'ajuste-saldo',
  'gasto-editar',
  'gasto-apagar',
  'conta-rendeu',
  'entrou-periodo',
  'saldo-dia',
  'abrir-explicando',
  'gastos-periodo',
  'comparar-mes',
  'contas-fixas',
  'maior-conta',
  'parcelas',
  'orcamento',
  'economizar',
  'conta-nova',
  'conta-vencimento',
  'conta-desmarcar',
  'conta-remover',
  'conta-valor',
  'duplicar-mes',
  'ferias-info',
  'ferias-marcar',
  'ferias-remover',
  'compra-cotas',
  'venda-cotas',
  'ativo-novo',
  'dy',
  'cotas-para-renda',
  'ativo-info',
  'ativos-resultado',
  'taxa-bucket',
  'conferir-registrar',
  'bucket-arquivar',
  'bucket-info',
  'ranking-rendimento',
  'rendeu-periodo',
  'dolar-saldo',
  'patrimonio-mes',
  'saques-resumo',
  'aportes-periodo',
  'sequencia',
  'mes-forte',
  'marcos',
  'divisao-plano',
  'aporte-mes',
  'aporte-desfazer',
  'colchao',
  'colchao-mudar',
  'meta-renda',
  'meta-nova',
  'meta-remover',
  'previsto-realizado',
  'relatorio',
  'retrospectiva',
  'projecao',
  'consignado',
  'antecipar',
  'aposentadoria',
  'comparar-investimentos',
  'ir-resumo'
];

// Precisam da conta corrente ativa.
const PRECISA_CONTA = [
  'sobra-metade',
  'ajuste-saldo',
  'gasto-editar',
  'gasto-apagar',
  'conta-rendeu',
  'entrou-periodo',
  'saldo-dia',
  'colchao',
  'colchao-mudar'
];

// ---------- Ajudantes ----------
const plural = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
const ddmm = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const mesNome = m => {
  const [y, mm] = m.split('-').map(Number);
  return `${MESES[mm - 1].replace('marco', 'março')}${y !== new Date().getFullYear() ? ` de ${y}` : ''}`;
};
const raw = f => f.raw || {};
const data = f => raw(f).data || {};
const expenses = f => raw(f).expenses || [];
const recordOf = (f, m = f.month) => expenses(f).find(r => r.month === m) || null;
const itemsOf = (f, m = f.month) => (recordOf(f, m)?.items || []).filter(i => String(i.name || '').trim());
const bucketRaw = (f, id) => (data(f).buckets || []).find(b => b.id === id) || null;
const stockRaw = (f, id) => (data(f).stocks || []).find(s => s.id === id) || null;
const quoteOf = (f, s) => (data(f).quotes || {})[s?.ticker] || null;
const inPeriod = (d, p) => String(d).slice(0, 10) >= p.from && String(d).slice(0, 10) <= p.to;
const top = (list, n, fmt) => list.slice(0, n).map(fmt).join(' · ');
const fixedOf = f => raw(f).fixed || [];

function closingOf(f, m) {
  const d = data(f);
  return monthClosing({
    month: m,
    expenses: expenses(f),
    learned: learnedCategories(expenses(f)),
    budgets: raw(f).budgets || {},
    buckets: d.buckets || [],
    records: d.records || [],
    extras: d.extras || [],
    withdrawals: d.withdrawals || [],
    stocks: d.stocks || [],
    monthly: Number(f.plan?.monthly) || 0,
    incomePlan: f.income
  });
}
// O que entrou nos investimentos num mês (mesma conta da tela Aportes e do histórico).
function aportadoNoMes(f, m) {
  const d = data(f);
  return contributionPlan(d.buckets || [], { records: d.records || [], extras: d.extras || [], stocks: d.stocks || [] }, m, 0).actual;
}
const monthsBetween = (from, to) => {
  const out = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
};

// Vale (dia 15) e pagamento (dia 30) do mês: quanto entra, quanto de conta sai de cada um e a sobra.
export function metades(f) {
  const out = {};
  for (const half of [15, 30]) {
    const entrada = (f.incomes || []).filter(i => (half === 15 ? i.kind === 'vale' : i.kind === 'salario'));
    const rec = recordOf(f);
    const planilha = Number(half === 15 ? rec?.income_15 : rec?.income_30) || 0;
    const valor = round(entrada.reduce((s, i) => s + i.amount, 0) || planilha);
    const bills = (f.bills || []).filter(b => b.half === half);
    const contas = round(bills.reduce((s, b) => s + b.value, 0));
    const pago = round(bills.reduce((s, b) => s + b.paid, 0));
    out[half] = { half, valor, data: entrada[0]?.date || null, contas, pago, falta: round(contas - pago), sobra: round(valor - contas), bills };
  }
  return out;
}
const metadeTexto = m =>
  `${m.half === 15 ? 'Vale (dia 15)' : 'Pagamento (dia 30)'}: entra ${brl(m.valor)}${m.data ? ` em ${ddmm(m.data)}` : ''} − contas ${brl(m.contas)} = sobra ${brl(m.sobra)}${m.falta > 0.004 ? ` (ainda falta pagar ${brl(m.falta)})` : m.contas > 0 ? ' (contas pagas)' : ''}.`;

// ---------- Respostas ----------
export function appAnswer(intent, f = {}) {
  if (PRECISA_CONTA.includes(intent.type) && !f.hasAccount)
    return { text: 'Para isso eu preciso da conta corrente ativa. Ative em Conta corrente e eu passo a acompanhar o saldo.', mood: 'alerta', goTo: 'conta' };
  const fn = RESP[intent.type];
  return fn ? fn(intent, f) : null;
}

const CONFIG_LABEL = {
  tema: v => (v === 'escuro' ? 'Tema escuro ligado.' : 'Tema claro ligado.'),
  valores: v => (v ? 'Valores à mostra de novo.' : 'Valores escondidos. Diga "mostra os valores" para ver de novo.'),
  animacoes: v => (v ? 'Animações ligadas.' : 'Animações desligadas.'),
  zoom: v => (v === 'mais' ? 'Aumentei o tamanho da tela.' : v === 'menos' ? 'Diminuí o tamanho da tela.' : `Tela em ${Math.round(v * 100)}%.`),
  compacto: v => (v ? 'Modo compacto ligado.' : 'Modo compacto desligado.'),
  voz: v => (v ? 'Vou responder falando.' : 'Voz desligada: respondo só por escrito.'),
  velocidade: v => (v < 1 ? 'Vou falar mais devagar.' : v > 1 ? 'Vou falar mais rápido.' : 'Velocidade normal.')
};

const RESP = {
  'conta-ja-paga'(i, f) {
    const bs = (f.bills || []).filter(b => nameKey(b.name) === nameKey(i.name));
    if (!bs.length) return { text: `${i.name} não tem valor para pagar neste mês na planilha.`, mood: 'calma', goTo: 'gastos' };
    const det = bs.map(b => `${b.half === 15 ? 'vale (dia 15)' : 'pagamento (dia 30)'} ${brl(b.value)}`).join(' e ');
    return { text: `${i.name} já está paga neste mês: ${det}. Para desmarcar, diga "desmarca ${nameKey(i.name)}".`, mood: 'feliz', goTo: 'gastos' };
  },
  conversa(i, f) {
    const nome = raw(f).perfil?.nome ? `, ${raw(f).perfil.nome}` : '';
    if (i.kind === 'obrigado') return { text: `De nada${nome}! Precisando, é só falar.`, mood: 'feliz' };
    if (i.kind === 'tudo-bem')
      return {
        text: `Tudo certo por aqui${nome}. ${f.hasAccount ? `Sua conta está com ${brl(f.balance)} hoje.` : ''} Quer ver algo?`.replace(/\s+/g, ' ').trim(),
        mood: 'feliz'
      };
    if (i.kind === 'quem')
      return {
        text: 'Sou o Cifra, o assistente deste app. Leio os seus números, respondo na hora sem IA e faço lançamentos sempre pedindo Confirmar. Digite "ajuda" para ver tudo o que eu sei.',
        mood: 'feliz'
      };
    if (i.kind === 'hoje') {
      const d = new Date(`${f.today}T12:00:00`);
      return { text: `Hoje é ${d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`, mood: 'calma' };
    }
    if (i.kind === 'cancela') return { text: 'Tudo bem, não mudei nada.', mood: 'calma' };
    if (i.kind === 'ok') return { text: 'Combinado. 👍', mood: 'feliz' };
    return null; // "repete": quem responde é a conversa (CifraContext), com a última fala.
  },

  'taxa-mercado'(i, f) {
    const m = raw(f).market || {};
    if (i.qual === 'dolar') {
      const fed = (data(f).buckets || []).find(b => b.rate_type === 'fed' && Number(b.current_dollar_rate) > 0);
      if (!fed) return { text: 'Não tenho a cotação do dólar guardada (só guardo quando há um investimento em dólar).', mood: 'calma' };
      return {
        text: `Dólar: R$ ${Number(fed.current_dollar_rate).toFixed(2).replace('.', ',')}, atualizado em ${ddmm(fed.dollar_rate_updated_date || '')}. Diga "atualiza o dólar" para buscar de novo.`,
        mood: 'calma'
      };
    }
    const s = m[i.qual];
    const nome = { selic: 'Selic (meta)', cdi: 'CDI', ipca: 'IPCA dos últimos 12 meses' }[i.qual];
    if (!s?.value && s?.value !== 0)
      return { text: `Ainda não tenho a ${nome} guardada. Diga "atualiza as taxas" que eu busco no Banco Central.`, mood: 'calma' };
    return {
      text: `${nome}: ${pct(s.value)}${i.qual === 'ipca' ? '' : ' ao ano'}${s.date ? `, dado de ${s.date.split('-').reverse().join('/')}` : ''} (Banco Central).`,
      mood: 'calma'
    };
  },
  'dolar-atualizar': () => ({
    text: 'Buscando a cotação do dólar.',
    mood: 'pensando',
    action: { kind: 'dolar-atualizar', label: 'Atualizar a cotação do dólar', details: ['Busca na internet e grava nos investimentos em dólar.'], auto: true }
  }),
  'cotacoes-atualizar': () => ({
    text: 'Buscando as cotações dos FIIs e ações.',
    mood: 'pensando',
    action: { kind: 'cotacoes-atualizar', label: 'Atualizar cotações', details: [], auto: true }
  }),
  'taxas-atualizar': () => ({
    text: 'Buscando Selic, CDI e IPCA no Banco Central.',
    mood: 'pensando',
    action: { kind: 'taxas-atualizar', label: 'Atualizar taxas', details: [], auto: true }
  }),

  config(i) {
    return {
      text: CONFIG_LABEL[i.kind](i.value),
      mood: 'feliz',
      action: { kind: 'config', label: CONFIG_LABEL[i.kind](i.value), details: [], key: i.kind, value: i.value, auto: true }
    };
  },
  perfil(i) {
    if (i.nome)
      return {
        text: `Passo a te chamar de ${i.nome}?`,
        mood: 'pensando',
        action: { kind: 'perfil', label: `Nome: ${i.nome}`, details: ['Fica em Configurações > Perfil.'], patch: { nome: i.nome } }
      };
    const [m, d] = i.aniversario.split('-').map(Number);
    return {
      text: `Guardo seu aniversário em ${d} de ${MESES[m - 1].replace('marco', 'março')}?`,
      mood: 'pensando',
      action: {
        kind: 'perfil',
        label: `Aniversário: ${d}/${String(m).padStart(2, '0')}`,
        details: ['No dia, o app ganha o tema de aniversário.'],
        patch: { aniversario: i.aniversario }
      }
    };
  },
  'backup-agora': () => ({
    text: 'Faço um backup agora nas pastas que você escolheu?',
    mood: 'pensando',
    action: {
      kind: 'backup-agora',
      label: 'Backup agora',
      details: ['Grava na pasta de backup do computador e na pasta do Google Drive, se estiverem configuradas.']
    }
  }),
  'backup-quando'(i, f) {
    const last = raw(f).lastBackup;
    const cloud = raw(f).lastCloudBackup;
    if (!last && !cloud) return { text: 'Ainda não há backup gravado. Diga "faz um backup" ou abra Backup.', mood: 'alerta', goTo: 'backup' };
    const fmt = v => new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return { text: `Último backup: ${last ? fmt(last) : 'nenhum no computador'}${cloud ? `. No Google Drive: ${fmt(cloud)}` : ''}.`, mood: 'calma' };
  },
  'ia-gasto'(i, f) {
    const s = raw(f).cifraSettings || {};
    const u = monthUsage(s, f.month);
    const teto = Number(s.tetoUsd) || 0;
    return {
      text: `Neste mês: ${u.n} ${u.n === 1 ? 'pergunta' : 'perguntas'} com IA, cerca de US$ ${u.usd.toFixed(2).replace('.', ',')}${teto ? ` de um teto de US$ ${teto.toFixed(2).replace('.', ',')}` : ''}. Resolvidas sem IA: ${u.gratis}.`,
      mood: 'calma'
    };
  },
  lembrete(i, f) {
    const cfg = raw(f).lembretes || {};
    if (i.salario)
      return {
        text: cfg.salario
          ? 'O aviso de salário e vale já está ligado: aviso no dia em que cada um cai.'
          : 'Ligo o aviso do dia em que o salário e o vale caem?',
        mood: 'calma',
        ...(cfg.salario ? {} : { action: { kind: 'lembretes', label: 'Avisar quando o salário/vale cair', details: [], patch: { salario: true } } })
      };
    if (!i.bill)
      return {
        text: 'Eu aviso das contas da planilha no dia do vencimento (e na véspera, se ligar). Diga o nome da conta, ex.: "me lembra de pagar a luz".',
        mood: 'calma',
        goTo: 'lembretes'
      };
    const due = i.due || i.bill.due;
    const details = [`Aviso no dia do vencimento${cfg.vespera ? ' e na véspera' : ''}, no horário de Lembretes (${cfg.hora || '09:00'}).`];
    if (i.due && i.due !== i.bill.due) details.unshift(`Muda o vencimento de ${i.bill.name} para o dia ${i.due}.`);
    if (!due)
      return {
        text: `${i.bill.name} não tem dia de vencimento. Diga, por exemplo, "me lembra de pagar a ${i.bill.name.toLowerCase()} dia 10".`,
        mood: 'calma'
      };
    return {
      text: `Te aviso do ${i.bill.name} no dia ${due}?`,
      mood: 'pensando',
      action: {
        kind: 'lembrete-conta',
        label: `Lembrete: ${i.bill.name} dia ${due}`,
        details,
        itemId: i.bill.id,
        due: i.due && i.due !== i.bill.due ? i.due : null
      }
    };
  },

  'sobra-metade'(i, f) {
    const ms = metades(f);
    const lista = i.half === 'ambos' ? [ms[15], ms[30]] : [ms[i.half]];
    const ruim = lista.some(m => m.sobra < 0);
    return {
      text: `${lista.map(metadeTexto).join(' ')}${ruim ? ' As contas passam do que entra nessa data: vale mudar alguma conta de data ou usar a sobra da outra.' : ''}`,
      mood: ruim ? 'alerta' : 'calma',
      glow: 'previsto'
    };
  },
  'salario-valor'(i, f) {
    const atual = Number(f.income?.net) || 0;
    if (!(i.net > 0)) return { text: 'Diga o valor, ex.: "meu salário agora é 2800".', mood: 'calma' };
    return {
      text: `Mudo o pagamento (dia 30) de ${brl(atual)} para ${brl(i.net)}?`,
      mood: 'pensando',
      action: {
        kind: 'renda',
        label: `Pagamento: ${brl(i.net)}`,
        details: ['Vale para os próximos meses (o que já entrou não muda).', f.income?.hasVale ? `O vale continua ${brl(f.income.vale)}.` : 'Sem vale.'],
        patch: { net: i.net }
      }
    };
  },
  'vale-valor'(i, f) {
    if (i.vale === 0)
      return {
        text: 'Tiro o vale do plano? O pagamento continua igual.',
        mood: 'pensando',
        action: { kind: 'renda', label: 'Sem vale', details: ['Vale para os próximos meses.'], patch: { hasVale: false } }
      };
    return {
      text: `Mudo o vale (dia ${f.income?.valeDay || 15}) para ${brl(i.vale)}?`,
      mood: 'pensando',
      action: {
        kind: 'renda',
        label: `Vale: ${brl(i.vale)}`,
        details: ['Vale para os próximos meses (o que já entrou não muda).', `O pagamento continua ${brl(f.income?.net || 0)}.`],
        patch: { hasVale: true, vale: i.vale }
      }
    };
  },
  'ajuste-saldo'(i, f) {
    const diff = round(i.target - f.balance);
    if (Math.abs(diff) < 0.005) return { text: `Já bate: o app também está com ${brl(f.balance)}.`, mood: 'feliz' };
    return {
      text: `Ajusto o saldo da conta corrente para ${brl(i.target)}?`,
      mood: 'pensando',
      glow: 'conta',
      action: {
        kind: 'ajuste-saldo',
        label: `Saldo: ${brl(f.balance)} → ${brl(i.target)}`,
        details: [`Lança um ajuste de ${diff > 0 ? '+' : '−'}${brl(Math.abs(diff))} hoje (não conta como gasto nem entrada).`],
        target: i.target,
        current: f.balance
      }
    };
  },
  'gasto-editar'(i, f) {
    const row = achaGasto(f, i.query);
    if (!row) return { text: i.query ? `Não achei um gasto com "${i.query}" no extrato.` : 'Não achei gasto no extrato.', mood: 'alerta', goTo: 'conta' };
    const de = Math.abs(row.amount);
    return {
      text: `Corrijo "${row.label}" de ${ddmm(row.date)}?`,
      mood: 'pensando',
      action: {
        kind: 'gasto-editar',
        label: `${row.label}: ${brl(de)} → ${brl(i.amount)}`,
        details: [`Saldo da conta fica ${brl(round(f.balance + de - i.amount))}.`],
        id: row.id,
        amount: i.amount
      }
    };
  },
  'gasto-apagar'(i, f) {
    const row = achaGasto(f, i.query);
    if (!row) return { text: i.query ? `Não achei um gasto com "${i.query}" no extrato.` : 'Não achei gasto no extrato.', mood: 'alerta', goTo: 'conta' };
    return {
      text: `Apago "${row.label}" de ${ddmm(row.date)} (${brl(Math.abs(row.amount))})?`,
      mood: 'pensando',
      action: {
        kind: 'gasto-apagar',
        label: `Apagar: ${row.label} · ${brl(Math.abs(row.amount))}`,
        details: [`O valor volta para a conta: saldo fica ${brl(round(f.balance + Math.abs(row.amount)))}.`],
        id: row.id
      }
    };
  },
  'conta-rendeu'(i, f) {
    const y = Number(raw(f).accountYield) || 0;
    return {
      text:
        y > 0.004
          ? `A conta corrente já rendeu ${brl(y)} (pela regra de rendimento cadastrada nela).`
          : 'A conta corrente não rendeu nada até agora (confira a taxa dela em Ativos).',
      mood: 'calma'
    };
  },
  'entrou-periodo'(i, f) {
    const rows = filterStatement(raw(f).statement || [], { from: i.period.from, to: i.period.to, type: 'entradas' });
    if (!rows.length) return { text: `Não entrou nada na conta ${i.period.label}.`, mood: 'calma' };
    const total = round(rows.reduce((s, r) => s + r.amount, 0));
    return {
      text: `Entrou ${brl(total)} ${i.period.label}: ${top(rows, 5, r => `${r.label} ${brl(r.amount)} (${ddmm(r.date)})`)}${rows.length > 5 ? ' …' : ''}.`,
      mood: 'calma',
      goTo: 'conta'
    };
  },
  'saldo-dia'(i, f) {
    const m = f.month;
    const d = `${m}-${String(i.day).padStart(2, '0')}`;
    const daily = dailyBalance({
      statement: raw(f).statement || [],
      month: m,
      today: f.today,
      balance: f.balance,
      incomes: f.incomes || [],
      bills: f.bills || []
    });
    const real = daily.real.find(x => x.date === d);
    const plan = daily.planned.find(x => x.date === d);
    if (real && d <= f.today) return { text: `No dia ${i.day} a conta fechou com ${brl(real.balance)}.`, mood: 'calma' };
    if (plan)
      return {
        text: `Previsto para o dia ${i.day}: ${brl(plan.balance)} (saldo de hoje + o que entra − as contas que vencem até lá).`,
        mood: plan.balance < 0 ? 'alerta' : 'calma'
      };
    return { text: 'Esse dia não existe neste mês.', mood: 'calma' };
  },
  'abrir-explicando'(i) {
    const txt = {
      importar: 'Abrindo a Conta corrente: aperte "Importar extrato do banco" e escolha o arquivo CSV ou OFX. Eu mostro a conferência antes de gravar.',
      'bucket-novo': 'Abrindo Investimentos: aperte "Novo bucket" e preencha nome, tipo de taxa e % do plano.',
      csv: 'Abrindo a tela: o botão de exportar CSV fica no topo dela.',
      pdf: 'Abrindo o Fechamento do mês: o botão Imprimir gera o PDF (escolha "Salvar como PDF").'
    }[i.kind];
    return { text: txt, mood: 'calma', goTo: i.tab };
  },

  'gastos-periodo'(i, f) {
    const st = raw(f).statement || [];
    const p = i.period;
    const q = nameKey(i.query || '');
    const bate = r =>
      !q || nameKey(`${r.label} ${r.category || ''}`).includes(q) || q.split(' ').every(w => nameKey(`${r.label} ${r.category || ''}`).includes(w));
    if (f.hasAccount && st.length) {
      const gastos = filterStatement(st, { from: p.from, to: p.to, type: 'gastos' }).filter(bate);
      const contas = filterStatement(st, { from: p.from, to: p.to, type: 'contas' }).filter(bate);
      const g = round(-gastos.reduce((s, r) => s + r.amount, 0));
      const c = round(-contas.reduce((s, r) => s + r.amount, 0));
      if (!gastos.length && !contas.length) return { text: `Não achei gastos${q ? ` com "${i.query}"` : ''} ${p.label}.`, mood: 'calma' };
      const lista = [...gastos, ...contas].sort((a, b) => a.amount - b.amount);
      return {
        text: `${q ? `Com "${i.query}"` : 'Saiu da conta'} ${p.label}: ${brl(round(g + c))}${c && g ? ` (${brl(g)} de gastos avulsos + ${brl(c)} de contas pagas)` : ''}. Maiores: ${top(lista, 4, r => `${r.label} ${brl(-r.amount)} (${ddmm(r.date)})`)}.`,
        mood: 'calma',
        goTo: 'conta'
      };
    }
    // Sem conta corrente: só a planilha do mês.
    const m = p.month || f.month;
    const its = itemsOf(f, m).filter(x => !q || nameKey(x.name).includes(q));
    const total = round(its.reduce((s, x) => s + halfValue(x, 15) + halfValue(x, 30), 0));
    return {
      text: its.length
        ? `Na planilha de ${mesNome(m)}: ${brl(total)} em ${plural(its.length, 'conta', 'contas')}.`
        : `Não há contas na planilha de ${mesNome(m)}.`,
      mood: 'calma',
      goTo: 'gastos'
    };
  },
  'comparar-mes'(i, f) {
    const c = closingOf(f, f.month);
    const st = raw(f).statement || [];
    const prev = addMonths(f.month, -1);
    const saida = m => {
      const last = m === f.month ? f.today : `${m}-31`;
      return round(-filterStatement(st, { from: `${m}-01`, to: last, type: 'gastos' }).reduce((s, r) => s + r.amount, 0));
    };
    const partes = [
      `Contas da planilha: ${brl(c.sheet.bills)} agora x ${brl(c.sheet.prevBills)} em ${mesNome(prev)} (${c.sheet.billsDelta >= 0 ? '+' : '−'}${brl(Math.abs(c.sheet.billsDelta))}).`
    ];
    if (f.hasAccount) {
      const a = saida(f.month),
        b = saida(prev);
      partes.push(`Gastos avulsos na conta: ${brl(a)} até hoje x ${brl(b)} no mês passado inteiro.`);
    }
    const subiu = c.categories.filter(x => x.delta > 0.004).sort((a, b) => b.delta - a.delta);
    if (subiu.length) partes.push(`Subiu mais: ${top(subiu, 3, x => `${x.label} +${brl(x.delta)}`)}.`);
    return { text: partes.join(' '), mood: c.sheet.billsDelta > 0 ? 'alerta' : 'calma', goTo: 'fechamento' };
  },
  'contas-fixas'(i, f) {
    const its = itemsOf(f).filter(x => x.fixed_id);
    if (!its.length) return { text: 'Nenhuma conta deste mês está marcada como fixa (o pin em Gastos mensais).', mood: 'calma', goTo: 'gastos' };
    const val = x => round(halfValue(x, 15) + halfValue(x, 30));
    const total = round(its.reduce((s, x) => s + val(x), 0));
    const parc = new Set(
      fixedOf(f)
        .filter(x => x.parcels)
        .map(x => x.id)
    );
    return {
      text: `Contas fixas deste mês: ${brl(total)} em ${plural(its.length, 'conta', 'contas')}${its.some(x => parc.has(x.fixed_id)) ? ' (inclui as parceladas)' : ''}. ${top(
        [...its].sort((a, b) => val(b) - val(a)),
        6,
        x => `${x.name} ${brl(val(x))}`
      )}${its.length > 6 ? ' …' : ''}.`,
      mood: 'calma',
      goTo: 'gastos'
    };
  },
  'maior-conta'(i, f) {
    const its = itemsOf(f);
    if (!its.length) return { text: 'Ainda não há contas na planilha deste mês.', mood: 'calma' };
    const val = x => round(halfValue(x, 15) + halfValue(x, 30));
    const s = [...its].sort((a, b) => val(b) - val(a));
    return {
      text: `A maior conta do mês é ${s[0].name}: ${brl(val(s[0]))}. Depois: ${top(s.slice(1), 3, x => `${x.name} ${brl(val(x))}`)}.`,
      mood: 'calma',
      goTo: 'gastos'
    };
  },
  parcelas(i, f) {
    const its = itemsOf(f);
    const parc = fixedOf(f)
      .filter(x => x.parcels && x.first)
      .map(x => {
        const n = monthsDiff(x.first, f.month) + 1;
        const fim = addMonths(x.first, x.parcels - 1);
        const linha = its.find(it => it.fixed_id === x.id);
        const valor = linha ? round(halfValue(linha, 15) + halfValue(linha, 30)) : round((Number(x.vale) || 0) + (Number(x.pagamento) || 0));
        return { name: x.name, n, total: x.parcels, fim, faltam: Math.max(0, x.parcels - n), valor };
      })
      .filter(x => x.n >= 1 && x.n <= x.total)
      .filter(x => !i.name || nameKey(x.name) === nameKey(i.name));
    if (!parc.length) return { text: i.name ? `${i.name} não está como parcelada.` : 'Não há contas parceladas neste mês.', mood: 'calma', goTo: 'gastos' };
    const restante = round(parc.reduce((s, x) => s + x.faltam * x.valor, 0));
    return {
      text: `${parc.map(x => `${x.name}: parcela ${x.n}/${x.total} de ${brl(x.valor)}, ${x.faltam ? `faltam ${x.faltam} (acaba em ${mesNome(x.fim)})` : 'é a última'}`).join(' · ')}. Ainda a pagar depois deste mês: ${brl(restante)}.`,
      mood: 'calma',
      goTo: 'gastos'
    };
  },
  orcamento(i, f) {
    const c = closingOf(f, f.month);
    const com = c.categories.filter(x => x.limit > 0);
    if (!com.length)
      return {
        text: 'Você ainda não definiu orçamento por categoria. Dá para definir em Gastos mensais, no card de categorias.',
        mood: 'calma',
        goTo: 'gastos'
      };
    const alvo = i.cat ? com.find(x => nameKey(x.label).includes(nameKey(i.cat)) || nameKey(x.id || '').includes(nameKey(i.cat))) : null;
    if (i.cat && !alvo)
      return {
        text: `Não há orçamento definido para ${i.cat}. Os que existem: ${top(com, 4, x => `${x.label} ${brl(x.value)} de ${brl(x.limit)}`)}. Dá para definir em Gastos mensais.`,
        mood: 'calma',
        goTo: 'gastos'
      };
    if (alvo)
      return {
        text: `${alvo.label}: ${brl(alvo.value)} de ${brl(alvo.limit)} (${Math.round((alvo.ratio || 0) * 100)}%). ${alvo.level === 'over' ? `Passou ${brl(-alvo.left)}.` : `Ainda cabem ${brl(alvo.left)}.`}`,
        mood: alvo.level === 'over' ? 'alerta' : 'calma'
      };
    const over = com.filter(x => x.level === 'over'),
      warn = com.filter(x => x.level === 'warn');
    if (!over.length && !warn.length)
      return { text: `Tudo dentro do orçamento: ${top(com, 4, x => `${x.label} ${brl(x.value)} de ${brl(x.limit)}`)}.`, mood: 'feliz', goTo: 'gastos' };
    return {
      text: `${over.length ? `Estourou: ${top(over, 4, x => `${x.label} ${brl(x.value)} de ${brl(x.limit)} (+${brl(-x.left)})`)}. ` : ''}${warn.length ? `Perto do limite: ${top(warn, 3, x => `${x.label} (faltam ${brl(x.left)})`)}.` : ''}`.trim(),
      mood: 'alerta',
      goTo: 'gastos'
    };
  },
  economizar(i, f) {
    const c = closingOf(f, f.month);
    const partes = [];
    const over = c.categories.filter(x => x.level === 'over');
    if (over.length) partes.push(`Passaram do orçamento: ${top(over, 3, x => `${x.label} (+${brl(-x.left)})`)}.`);
    const subiu = c.categories.filter(x => x.delta > 0.004).sort((a, b) => b.delta - a.delta);
    if (subiu.length) partes.push(`Subiram em relação ao mês passado: ${top(subiu, 3, x => `${x.label} +${brl(x.delta)}`)}.`);
    const maiores = [...c.categories].filter(x => x.value > 0).sort((a, b) => b.value - a.value);
    if (maiores.length) partes.push(`Onde mais vai dinheiro: ${top(maiores, 3, x => `${x.label} ${brl(x.value)}`)}.`);
    const st = raw(f).statement || [];
    if (f.hasAccount && st.length) {
      const avulsos = filterStatement(st, { from: `${f.month}-01`, to: f.today, type: 'gastos' });
      const porCat = {};
      for (const r of avulsos) porCat[r.category || 'outros'] = round((porCat[r.category || 'outros'] || 0) - r.amount);
      const lista = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
      if (lista.length) partes.push(`Gastos avulsos do mês: ${top(lista, 3, ([k, v]) => `${k} ${brl(v)}`)}.`);
    }
    if (!partes.length) return { text: 'Ainda não há gastos suficientes neste mês para comparar.', mood: 'calma' };
    return { text: `${partes.join(' ')} São os pontos para olhar primeiro.`, mood: over.length ? 'alerta' : 'calma', goTo: 'gastos' };
  },

  'conta-nova'(i, f) {
    const month = i.mes || f.month;
    if (i.tipo === 'parcelada') {
      if (!i.parcels || i.parcels < 2) return { text: 'Em quantas vezes? Ex.: "comprei uma tv de 1200 em 10x".', mood: 'calma' };
      const parcela = i.parcela || (i.total ? round(i.total / i.parcels) : null);
      if (!parcela) return { text: 'Qual o valor? Ex.: "comprei uma tv de 1200 em 10x" ou "10x de 120".', mood: 'calma' };
      const total = i.total || round(parcela * i.parcels);
      const half = i.half || 30;
      const fim = addMonths(month, i.parcels - 1);
      return {
        text: `Crio a conta parcelada "${i.name}" em Gastos mensais?`,
        mood: 'pensando',
        glow: 'gastos',
        action: {
          kind: 'conta-nova',
          label: `${i.name}: ${i.parcels}× ${brl(parcela)}`,
          details: [
            `Total ${brl(total)}, de ${mesNome(month)} até ${mesNome(fim)}.`,
            `Paga com o ${half === 15 ? 'vale (dia 15)' : 'pagamento (dia 30)'}${i.due ? `, vence dia ${i.due}` : ''}. Para o outro, diga "no vale" ou "no pagamento".`,
            'Não sai dinheiro agora: entra como conta a pagar em cada mês.'
          ],
          month,
          name: i.name,
          value: parcela,
          half,
          due: i.due,
          tipo: 'parcelada',
          parcels: i.parcels
        }
      };
    }
    if (!i.name) return { text: 'Qual o nome da conta? Ex.: "adiciona conta de luz de 150 dia 10".', mood: 'calma' };
    if (!i.total) return { text: `Qual o valor de ${i.name}? Ex.: "adiciona ${i.name.toLowerCase()} de 150".`, mood: 'calma' };
    if (findName(itemsOf(f, month), i.name)?.name && nameKey(findName(itemsOf(f, month), i.name).name) === nameKey(i.name))
      return { text: `${i.name} já está na planilha de ${mesNome(month)}. Para mudar o valor, diga "${i.name.toLowerCase()} veio ${i.total}".`, mood: 'calma' };
    const half = i.half || 30;
    return {
      text: `Adiciono "${i.name}" na planilha${i.tipo === 'fixa' ? ' como conta fixa' : ''}?`,
      mood: 'pensando',
      glow: 'gastos',
      action: {
        kind: 'conta-nova',
        label: `${i.name}: ${brl(i.total)}${i.tipo === 'fixa' ? ' por mês' : ''}`,
        details: [
          i.tipo === 'fixa' ? `Repete todo mês a partir de ${mesNome(month)}.` : `Só em ${mesNome(month)}. Para repetir todo mês, diga "conta fixa".`,
          `Paga com o ${half === 15 ? 'vale (dia 15)' : 'pagamento (dia 30)'}${i.due ? `, vence dia ${i.due}` : ''}.`
        ],
        month,
        name: i.name,
        value: i.total,
        half,
        due: i.due,
        tipo: i.tipo
      }
    };
  },
  'conta-vencimento'(i, f) {
    const it = itemsOf(f).find(x => x.id === i.bill.id);
    if (!it) return null;
    return {
      text: `Mudo o vencimento de ${it.name} para o dia ${i.due}?`,
      mood: 'pensando',
      action: {
        kind: 'conta-editar',
        label: `${it.name}: vence dia ${i.due}`,
        details: [it.fixed_id ? 'É conta fixa: vale também para os próximos meses.' : `Só em ${mesNome(f.month)}.`],
        month: f.month,
        itemId: it.id,
        patch: { due: i.due },
        sempre: true
      }
    };
  },
  'conta-desmarcar'(i, f) {
    const bs = (f.bills || []).filter(b => b.item.id === i.bill.id && b.paid > 0.004);
    if (!bs.length) return { text: `${i.bill.name} não está marcada como paga neste mês.`, mood: 'calma' };
    const total = round(bs.reduce((s, b) => s + b.paid, 0));
    return {
      text: `Desmarco ${i.bill.name} como paga?`,
      mood: 'pensando',
      action: {
        kind: 'conta-desmarcar',
        label: `${i.bill.name}: volta a ficar em aberto`,
        details: [f.hasAccount ? `${brl(total)} voltam para a conta corrente.` : 'Volta a aparecer em "falta pagar".'],
        month: f.month,
        itemId: i.bill.id,
        halves: bs.map(b => b.half)
      }
    };
  },
  'conta-remover'(i, f) {
    const it = itemsOf(f).find(x => x.id === i.bill.id);
    if (!it) return null;
    const pago = (f.bills || []).some(b => b.item.id === it.id && b.paid > 0.004);
    const fx = fixedOf(f).find(x => x.id === it.fixed_id);
    const details = [];
    if (pago) details.push(`Já tem pagamento neste mês: fica em ${mesNome(f.month)} e sai dos meses seguintes.`);
    else details.push(`Sai de ${mesNome(f.month)}.`);
    if (fx) details.push(fx.parcels ? 'Era parcelada: as próximas parcelas também saem.' : 'Era fixa: para de repetir nos próximos meses.');
    return {
      text: `Tiro ${it.name} da planilha?`,
      mood: 'pensando',
      action: { kind: 'conta-remover', label: `Remover: ${it.name}`, details, month: f.month, itemId: it.id, keepThisMonth: pago }
    };
  },
  'conta-valor'(i, f) {
    const it = itemsOf(f).find(x => x.id === i.bill.id);
    if (!it) return null;
    const v15 = halfValue(it, 15),
      v30 = halfValue(it, 30);
    const antes = round(v15 + v30);
    let patch;
    if (v15 > 0 && v30 > 0) {
      const p15 = round((i.value * v15) / antes);
      patch = { vale: p15, pagamento: round(i.value - p15) };
    } else patch = v15 > 0 ? { vale: i.value } : { pagamento: i.value };
    return {
      text: `Mudo ${it.name} de ${brl(antes)} para ${brl(i.value)}?`,
      mood: 'pensando',
      action: {
        kind: 'conta-editar',
        label: `${it.name}: ${brl(i.value)}`,
        details: [
          v15 > 0 && v30 > 0
            ? `Vale ${brl(patch.vale)} + pagamento ${brl(patch.pagamento)} (mesma proporção).`
            : `No ${v15 > 0 ? 'vale (dia 15)' : 'pagamento (dia 30)'}.`,
          i.sempre && it.fixed_id
            ? 'Vale também para os próximos meses.'
            : `Só em ${mesNome(f.month)}${it.fixed_id ? ' (para os próximos também, diga "todo mês")' : ''}.`
        ],
        month: f.month,
        itemId: it.id,
        patch,
        sempre: !!(i.sempre && it.fixed_id)
      }
    };
  },
  'duplicar-mes'(i, f) {
    const from = i.from === 'anterior' ? addMonths(f.month, -1) : f.month;
    const to = i.to && i.to !== from ? i.to : i.from === 'anterior' ? f.month : addMonths(f.month, 1);
    const src = itemsOf(f, from);
    if (!src.length) return { text: `A planilha de ${mesNome(from)} está vazia.`, mood: 'alerta' };
    const ja = new Set(itemsOf(f, to).map(x => nameKey(x.name)));
    const novas = src.filter(x => !ja.has(nameKey(x.name)));
    if (!novas.length) return { text: `Todas as contas de ${mesNome(from)} já estão em ${mesNome(to)}.`, mood: 'calma' };
    return {
      text: `Copio as contas de ${mesNome(from)} para ${mesNome(to)}?`,
      mood: 'pensando',
      action: {
        kind: 'duplicar-mes',
        label: `${mesNome(from)} → ${mesNome(to)}`,
        details: [`Entram ${plural(novas.length, 'conta', 'contas')} que faltam (as que já existem lá ficam como estão), sem marcar nada como pago.`],
        from,
        to
      }
    };
  },

  'ferias-info'(i, f) {
    const plan = f.income || {};
    const marcados = vacationMonths ? vacationMonths(plan) : Object.keys(plan.ferias || {});
    const futuros = marcados.filter(m => m >= f.month).sort();
    if (!futuros.length)
      return {
        text: 'Nenhum mês está marcado como férias. Diga, por exemplo, "vou tirar férias em março" que eu marco e calculo.',
        mood: 'calma',
        goTo: 'ferias'
      };
    const m = futuros[0];
    const vp = vacationPlan(m, plan);
    if (i.kind === 'separar' || i.kind === 'quando') {
      const sep = setAside(vp, expenses(f), lastKnownItems(expenses(f), m));
      const head = `Férias marcadas em ${mesNome(m)} (${vp.dias} dias, a partir de ${ddmm(vp.start)}).`;
      if (!sep.rows.length) return { text: `${head} Não tem mês descoberto.`, mood: 'calma', goTo: 'ferias' };
      return {
        text: `${head} ${sep.rows.map(r => `${mesNome(r.payMonth)}: entra ${brl(r.entra)}, contas ${brl(r.contas)} → separar ${brl(r.separar)}`).join(' · ')}. Total para separar: ${brl(sep.total)}.`,
        mood: sep.total > 0 ? 'alerta' : 'calma',
        goTo: 'ferias'
      };
    }
    return {
      text: `Férias de ${mesNome(m)}: ${vp.amounts.estimated ? 'estimativa de ' : ''}${brl(vp.total)}, pagas em ${ddmm(vp.payDate)} (férias ${brl(vp.amounts.ferias)} + 1/3 ${brl(vp.amounts.terco)}${vp.amounts.abono ? ` + abono dos 10 dias ${brl(vp.amounts.abono)}` : ''}${vp.amounts.decimo ? ` + 13º ${brl(vp.amounts.decimo)}` : ''} − descontos ${brl(vp.amounts.desconto)}). Confira com o recibo da empresa.`,
      mood: 'calma',
      goTo: 'ferias'
    };
  },
  'ferias-marcar'(i, f) {
    const plan = f.income || {};
    let month = i.month;
    if (!month && i.soOpcoes)
      month =
        Object.keys(plan.ferias || {})
          .filter(m => m >= f.month)
          .sort()[0] || null;
    if (!month) return { text: 'Em que mês? Ex.: "vou tirar férias em março vendendo 10 dias".', mood: 'calma' };
    const atual = plan.ferias?.[month] || {};
    const patch = { ...(i.vender ? { vender: true } : {}), ...(i.adiant13 ? { adiant13: true } : {}), ...(i.dias ? { dias: i.dias } : {}) };
    const novo = !plan.ferias?.[month];
    const det = [];
    if (novo) det.push('Começa no 1º dia útil do mês (dá para mudar em Mês de férias).');
    if (patch.vender || atual.vender) det.push('Vendendo 10 dias (abono).');
    if (patch.adiant13 || atual.adiant13) det.push('Adiantando a 1ª parcela do 13º.');
    det.push('O app passa a prever o valor das férias e o mês descoberto.');
    return {
      text: novo ? `Marco ${mesNome(month)} como mês de férias?` : `Atualizo as férias de ${mesNome(month)}?`,
      mood: 'pensando',
      action: { kind: 'ferias', label: `Férias: ${mesNome(month)}`, details: det, month, patch }
    };
  },
  'ferias-remover'(i, f) {
    const plan = f.income || {};
    const month =
      i.month ||
      Object.keys(plan.ferias || {})
        .filter(m => m >= f.month)
        .sort()[0];
    if (!month || !plan.ferias?.[month]) return { text: 'Não há férias marcadas nesse mês.', mood: 'calma' };
    return {
      text: `Desmarco as férias de ${mesNome(month)}?`,
      mood: 'pensando',
      action: { kind: 'ferias-remover', label: `Desmarcar férias: ${mesNome(month)}`, details: ['O salário volta ao normal na previsão.'], month }
    };
  },

  'compra-cotas'(i, f) {
    return tradeAnswer(i, f, 'buy');
  },
  'venda-cotas'(i, f) {
    return tradeAnswer(i, f, 'sell');
  },
  'ativo-novo'(i, f) {
    if ((data(f).stocks || []).some(s => String(s.ticker).toUpperCase() === i.ticker))
      return { text: `${i.ticker} já está em FIIs e Ações. Para lançar cotas: "comprei 10 cotas de ${i.ticker} a 9,80".`, mood: 'calma', goTo: 'acoes' };
    return {
      text: `Cadastro ${i.ticker} em FIIs e Ações?`,
      mood: 'pensando',
      action: {
        kind: 'ativo-novo',
        label: `${i.ticker} (${i.tipo === 'fii' ? 'FII' : 'ação'})`,
        details: ['Sem cotas por enquanto. Depois diga "comprei 10 cotas de ' + i.ticker + ' a 9,80".'],
        ticker: i.ticker,
        tipo: i.tipo
      }
    };
  },
  dy(i, f) {
    const lista = (data(f).stocks || []).filter(s => stockQuantity(s) > 0 && (!i.stockId || s.id === i.stockId));
    if (!lista.length) return { text: 'Não há cotas em carteira para calcular o DY.', mood: 'calma' };
    const rows = lista.map(s => ({ s, y: dividendYield(s, quoteOf(f, s)) })).filter(x => x.y.dy != null || x.y.yoc != null);
    if (!rows.length) return { text: 'Não tenho os proventos dos últimos 12 meses desses ativos ainda. Diga "atualiza as cotações".', mood: 'calma' };
    const passive = passiveIncome(data(f).stocks || [], data(f).quotes || {});
    const mkt = round(lista.reduce((s, x) => s + (stockMarketValue(x, quoteOf(f, x)) || 0), 0));
    const geral =
      !i.stockId && mkt > 0
        ? ` Carteira: ${brl(passive.yearly)} por ano ÷ ${brl(mkt)} = DY ${pct(round((passive.yearly / mkt) * 100))}; sobre o que você pagou, ${pct(round(passive.yieldMonthly * 1200))}.`
        : '';
    return {
      text: `${rows.map(({ s, y }) => `${s.ticker}: DY ${y.dy != null ? pct(y.dy) : '—'} (pela cotação de hoje), ${y.yoc != null ? pct(y.yoc) : '—'} sobre seu preço médio`).join(' · ')}.${geral} Conta: proventos dos últimos 12 meses ÷ preço.`,
      mood: 'calma',
      goTo: 'acoes'
    };
  },
  'cotas-para-renda'(i, f) {
    const alvo = i.target;
    if (!alvo) return { text: 'Quanto por mês? Ex.: "quantas cotas de MXRF11 para ganhar 100 por mês?".', mood: 'calma' };
    const lista = (data(f).stocks || []).filter(s => !i.stockId || s.id === i.stockId);
    const rows = lista
      .map(s => {
        const q = quoteOf(f, s);
        const y = dividendYield(s, q);
        const porMes = (y.perShare12m || 0) / 12;
        if (!(porMes > 0)) return null;
        const cotas = Math.ceil(alvo / porMes);
        const falta = Math.max(0, cotas - stockQuantity(s));
        return { s, cotas, falta, custo: q?.price ? round(falta * q.price) : null, porMes };
      })
      .filter(Boolean);
    if (!rows.length) return { text: 'Não tenho os proventos dos últimos 12 meses desses ativos. Diga "atualiza as cotações".', mood: 'calma' };
    return {
      text: `Para ${brl(alvo)} por mês (pela média dos últimos 12 meses): ${rows
        .map(
          r =>
            `${r.s.ticker} ${r.cotas.toLocaleString('pt-BR')} cotas (paga ~${brl(round(r.porMes * 100) / 100)} por cota/mês; faltam ${r.falta.toLocaleString('pt-BR')}${r.custo != null ? `, ~${brl(r.custo)} hoje` : ''})`
        )
        .join(' · ')}. Provento passado não garante o futuro.`,
      mood: 'calma',
      goTo: 'acoes'
    };
  },
  'ativo-info'(i, f) {
    const s = stockRaw(f, i.stockId);
    if (!s) return null;
    const q = quoteOf(f, s);
    const qtd = stockQuantity(s);
    const pm = stockAveragePrice(s);
    const custo = round(stockInvested(s));
    const mkt = stockMarketValue(s, q);
    const meses = (s.dividend_months || []).map(m => MESES[m - 1].slice(0, 3)).join(', ');
    const partes = {
      cotas: `Você tem ${qtd.toLocaleString('pt-BR')} cotas de ${s.ticker}.`,
      pm:
        qtd > 0
          ? `Preço médio de ${s.ticker}: ${brl(pm)} (${brl(custo)} pagos por ${qtd.toLocaleString('pt-BR')} cotas).`
          : `Você não tem cotas de ${s.ticker} agora.`,
      cotacao: q?.price
        ? `${s.ticker} está a ${brl(q.price)}${q.updated ? '' : ''} (última cotação buscada).`
        : `Não tenho cotação de ${s.ticker}. Diga "atualiza as cotações".`,
      meses: meses ? `${s.ticker} paga em: ${meses}.` : `Os meses de pagamento de ${s.ticker} não estão cadastrados (edite o ativo em FIIs e Ações).`,
      resultado:
        mkt != null && qtd > 0
          ? `${s.ticker}: vale ${brl(mkt)} hoje, você pagou ${brl(custo)} → ${mkt >= custo ? 'lucro' : 'prejuízo'} de ${brl(Math.abs(round(mkt - custo)))} (${pct(round(((mkt - custo) / custo) * 100))}), sem contar os proventos. Só vira de verdade se vender.`
          : `Sem cotação de hoje para calcular o resultado de ${s.ticker}.`
    };
    const txt =
      i.aspect === 'tudo'
        ? [partes.cotas, qtd > 0 ? partes.pm : '', partes.cotacao, qtd > 0 && mkt != null ? partes.resultado : '', partes.meses].filter(Boolean).join(' ')
        : partes[i.aspect];
    return { text: txt, mood: 'calma', goTo: 'acoes' };
  },
  'ativos-resultado'(i, f) {
    const lista = (data(f).stocks || []).filter(s => stockQuantity(s) > 0);
    const rows = lista.map(s => ({ s, mkt: stockMarketValue(s, quoteOf(f, s)), custo: round(stockInvested(s)) })).filter(x => x.mkt != null);
    if (!rows.length) return { text: 'Sem cotações de hoje para calcular. Diga "atualiza as cotações".', mood: 'calma' };
    const mkt = round(rows.reduce((s, x) => s + x.mkt, 0)),
      custo = round(rows.reduce((s, x) => s + x.custo, 0));
    const diff = round(mkt - custo);
    return {
      text: `FIIs e ações valem ${brl(mkt)} hoje e custaram ${brl(custo)}: ${diff >= 0 ? 'lucro' : 'prejuízo'} de ${brl(Math.abs(diff))} na cotação (sem os proventos). ${rows.map(x => `${x.s.ticker} ${x.mkt - x.custo >= 0 ? '+' : '−'}${brl(Math.abs(round(x.mkt - x.custo)))}`).join(' · ')}. Só vira ganho ou perda se vender.`,
      mood: 'calma',
      goTo: 'acoes'
    };
  },

  'taxa-bucket'(i, f) {
    const b = bucketRaw(f, i.bucketId);
    if (!b) return null;
    if (!(i.value > 0)) return { text: `Qual a nova taxa de ${b.name}? Ex.: "a taxa do ${b.name.toLowerCase()} agora é 102% do CDI".`, mood: 'calma' };
    const asCdi = i.cdi || (b.rate_type === 'cdi' && i.value > 30);
    const patch = asCdi
      ? { rate_type: 'cdi', cdi_percentage: i.value, ...(b.rate_type === 'cdi' ? {} : { base_rate: Number(f.cdi) || Number(b.base_rate) || 0 }) }
      : { base_rate: i.value };
    const antes = b.rate_type === 'cdi' ? `${pct(b.cdi_percentage ?? 100)} do CDI` : `${pct(b.base_rate)} ao ano`;
    const depois = asCdi ? `${pct(i.value)} do CDI` : `${pct(i.value)} ao ano`;
    const novaAnual = effectiveRate({ ...b, ...patch });
    return {
      text: `Mudo a taxa de ${b.name} de ${antes} para ${depois}?`,
      mood: 'pensando',
      glow: b.id,
      action: {
        kind: 'taxa-bucket',
        label: `${b.name}: ${depois}`,
        details: [`Dá ${pct(novaAnual)} ao ano. Vale a partir de hoje: o que já rendeu continua com a taxa antiga.`],
        bucketId: b.id,
        patch
      }
    };
  },
  'conferir-registrar'(i, f) {
    const b = (f.net?.items || []).find(x => x.id === i.bucketId);
    if (!b) return null;
    const diff = round(i.bank - b.gross);
    const ok = Math.abs(diff) <= 0.1;
    return {
      text: ok
        ? `Bate: o app tem ${brl(b.gross)} e o banco ${brl(i.bank)}. Registro a conferência?`
        : `O app tem ${brl(b.gross)} e o banco ${brl(i.bank)}: diferença de ${diff > 0 ? '+' : '−'}${brl(Math.abs(diff))}. Registro a conferência?`,
      mood: ok ? 'feliz' : 'pensando',
      glow: b.id,
      action: {
        kind: 'conferir',
        label: `Conferência ${b.name}: banco ${brl(i.bank)}`,
        details: [ok ? 'Fica salva no histórico do bucket.' : 'Fica salva no histórico. Para o app ficar igual ao banco, use "Ajustar" na página do bucket.'],
        bucketId: b.id,
        bank: i.bank,
        app: b.gross
      }
    };
  },
  'bucket-arquivar'(i, f) {
    const b = bucketRaw(f, i.bucketId);
    if (!b) return null;
    const saldo = (f.buckets || []).find(x => x.id === b.id)?.balance || 0;
    if (Math.abs(saldo) > 0.5)
      return { text: `${b.name} ainda tem ${brl(saldo)}. Só dá para arquivar um bucket zerado (saque ou transfira antes).`, mood: 'alerta' };
    if (Number(b.percentage) > 0)
      return { text: `${b.name} ainda tem ${pct(b.percentage)} no plano. Tire o % dele antes (ex.: "muda o ${b.name} para 0%").`, mood: 'alerta' };
    return {
      text: `Arquivo ${b.name}?`,
      mood: 'pensando',
      action: { kind: 'bucket-arquivar', label: `Arquivar: ${b.name}`, details: ['Some das listas; o histórico continua nas análises.'], bucketId: b.id }
    };
  },
  'bucket-info'(i, f) {
    const b = bucketRaw(f, i.bucketId);
    const v = (f.buckets || []).find(x => x.id === i.bucketId);
    if (!b || !v) return null;
    const anual = effectiveRate(b);
    const taxa =
      b.rate_type === 'cdi'
        ? `${pct(b.cdi_percentage ?? 100)} do CDI (${pct(anual)} ao ano)`
        : b.rate_type === 'fed'
          ? `Fed Funds menos a taxa de gestão (${pct(anual)} ao ano, em dólar)`
          : `${pct(anual)} ao ano`;
    const mensal = v.balance > 0 && anual > 0 ? round(v.balance * (Math.pow(1 + anual / 100, 1 / 12) - 1)) : 0;
    const txt = {
      taxa: `${b.name} rende ${taxa}${mensal ? `: com ${brl(v.balance)}, cerca de ${brl(mensal)} por mês antes do IR` : ''}.`,
      rendimento: `${b.name} já rendeu ${brl(v.gain)} no total${mensal ? ` e rende cerca de ${brl(mensal)} por mês agora (antes do IR)` : ''}.`,
      tudo: `${b.name}: ${brl(v.balance)} hoje, rendimento acumulado ${brl(v.gain)}, taxa ${taxa}.`
    }[i.aspect];
    return { text: txt, mood: 'calma', glow: b.id, goTo: `bucket/${b.id}` };
  },
  'ranking-rendimento'(i, f) {
    const list = (data(f).buckets || [])
      .filter(b => b.kind !== 'stocks' && !b.archived)
      .map(b => ({ b, rate: effectiveRate(b), v: (f.buckets || []).find(x => x.id === b.id) }))
      .filter(x => x.v && (x.v.balance || 0) > 0)
      .sort((a, b) => b.rate - a.rate);
    if (!list.length) return { text: 'Ainda não há investimentos com saldo para comparar.', mood: 'calma' };
    const ganho = [...list].sort((a, b) => (b.v.gain || 0) - (a.v.gain || 0))[0];
    return {
      text: `Pela taxa de hoje: ${top(list, 5, x => `${x.b.name} ${pct(x.rate)} a.a.`)}. Quem mais rendeu em reais até agora: ${ganho.b.name} (${brl(ganho.v.gain)}). FIIs e ações não entram aqui (rendem por cotação e proventos).`,
      mood: 'calma',
      goTo: 'investimentos'
    };
  },
  'rendeu-periodo'(i, f) {
    if (i.sozinho || !i.period) {
      const g = f.growth;
      if (!g) return { text: 'Ainda não há histórico para calcular.', mood: 'calma' };
      return {
        text: `Desde ${mesNome(g.from)}: o patrimônio investido foi de ${brl(g.start)} para ${brl(g.now)}. Do total de hoje, ${brl(g.invested)} é dinheiro seu aportado e ${brl(g.gain)} rendeu sozinho (juros e cotação).`,
        mood: 'feliz',
        goTo: 'evolucao'
      };
    }
    const p = i.period;
    const meses = p.month ? [p.month] : monthsBetween(`${String(p.from).slice(0, 7)}`, String(p.to).slice(0, 7) > f.month ? f.month : String(p.to).slice(0, 7));
    const earned = round(meses.reduce((s, m) => s + closingOf(f, m).patrimony.earned, 0));
    // O Fechamento conta FIIs e ações pelo custo: a subida ou queda da cotação fica de fora.
    const acoes = (data(f).stocks || [])
      .filter(s => stockQuantity(s) > 0)
      .map(s => ({ mkt: stockMarketValue(s, quoteOf(f, s)), custo: stockInvested(s) }))
      .filter(x => x.mkt != null);
    const cot = acoes.length ? round(acoes.reduce((s, x) => s + x.mkt - x.custo, 0)) : null;
    return {
      text: `${capital(p.label)} os investimentos renderam ${brl(earned)} (variação do patrimônio − aportes + saques, igual ao Fechamento).${p.month === f.month ? ' O mês ainda não acabou.' : ''}${cot != null && Math.abs(cot) >= 0.01 ? ` A cotação dos FIIs e ações fica de fora: hoje eles estão ${cot >= 0 ? '+' : '−'}${brl(Math.abs(cot))} em relação ao que você pagou.` : ''}`,
      mood: earned >= 0 ? 'feliz' : 'calma'
    };
  },
  'dolar-saldo'(i, f) {
    const list = (data(f).buckets || []).filter(b => b.rate_type === 'fed');
    if (!list.length) return { text: 'Você não tem investimento em dólar cadastrado.', mood: 'calma' };
    const d = data(f);
    const rows = list.map(b => {
      const bal = bucketBalance(b, d.records || [], d.extras || [], d.withdrawals || []);
      return { b, usd: bal.usdBalance ?? bal.usd ?? null, brl: (f.buckets || []).find(x => x.id === b.id)?.balance || 0 };
    });
    return {
      text: `${rows.map(r => `${r.b.name}: ${r.usd != null ? `US$ ${Number(r.usd).toFixed(2).replace('.', ',')} ≈ ` : ''}${brl(r.brl)}`).join(' · ')} (dólar a R$ ${Number(
        list[0].current_dollar_rate || 0
      )
        .toFixed(2)
        .replace('.', ',')}).`,
      mood: 'calma'
    };
  },

  'patrimonio-mes'(i, f) {
    const p = f.closing?.patrimony || closingOf(f, f.month).patrimony;
    return {
      text: `Neste mês o patrimônio foi de ${brl(p.start)} para ${brl(p.end)}: ${p.change >= 0 ? '+' : '−'}${brl(Math.abs(p.change))}${p.changePct != null ? ` (${pct(p.changePct)})` : ''}. Disso, ${brl(p.earned)} foi rendimento; o resto foi aporte menos saque.`,
      mood: p.change >= 0 ? 'feliz' : 'calma',
      goTo: 'fechamento'
    };
  },
  'saques-resumo'(i, f) {
    const accId = raw(f).accountId;
    const ws = (data(f).withdrawals || []).filter(w => w.bucket_id !== accId && w.origin?.kind !== 'ajuste' && inPeriod(w.date, i.period));
    if (!ws.length) return { text: `Nenhum saque dos investimentos ${i.period.label}.`, mood: 'feliz', goTo: 'saques' };
    const porCat = {};
    for (const w of ws) porCat[w.category || 'outros'] = round((porCat[w.category || 'outros'] || 0) + withdrawalBrl(w));
    const total = round(ws.reduce((s, w) => s + withdrawalBrl(w), 0));
    return {
      text: `Saiu dos investimentos ${i.period.label}: ${brl(total)} em ${plural(ws.length, 'saque', 'saques')}. Por categoria: ${top(
        Object.entries(porCat).sort((a, b) => b[1] - a[1]),
        5,
        ([k, v]) => `${k} ${brl(v)}`
      )}.`,
      mood: 'calma',
      goTo: 'saques'
    };
  },
  'aportes-periodo'(i, f) {
    const p = i.period;
    const fim = String(p.to).slice(0, 7) > f.month ? f.month : String(p.to).slice(0, 7);
    const meses = p.month ? [p.month] : monthsBetween(String(p.from).slice(0, 7), fim);
    const vals = meses.map(m => ({ m, v: aportadoNoMes(f, m) }));
    const total = round(vals.reduce((s, x) => s + x.v, 0));
    const com = vals.filter(x => x.v > 0);
    return {
      text: `Aportado ${p.label}: ${brl(total)}${meses.length > 1 ? ` em ${plural(com.length, 'mês', 'meses')} com aporte (média ${brl(round(total / Math.max(1, com.length)))})` : ''}.${meses.length > 1 && com.length ? ` Maior: ${mesNome([...com].sort((a, b) => b.v - a.v)[0].m)}.` : ''}`,
      mood: total > 0 ? 'feliz' : 'calma',
      goTo: 'relatorio'
    };
  },
  sequencia(i, f) {
    const byMonth = Object.fromEntries(Array.from({ length: 36 }, (_, k) => addMonths(f.month, -k)).map(m => [m, aportadoNoMes(f, m)]));
    const n = streak(byMonth, f.month);
    return {
      text: n ? `Você está há ${plural(n, 'mês', 'meses')} seguidos aportando. 💪` : 'Ainda não tem aporte neste mês para começar a sequência.',
      mood: n ? 'feliz' : 'calma'
    };
  },
  'mes-forte'(i, f) {
    const y = f.month.slice(0, 4);
    const vals = monthsBetween(`${y}-01`, f.month).map(m => ({ m, v: aportadoNoMes(f, m) }));
    const best = [...vals].sort((a, b) => b.v - a.v)[0];
    if (!best || best.v <= 0) return { text: `Ainda não há aportes em ${y}.`, mood: 'calma' };
    return { text: `Seu mês mais forte de ${y} foi ${mesNome(best.m)}, com ${brl(best.v)} aportados.`, mood: 'feliz', goTo: 'retrospectiva' };
  },
  marcos(i, f) {
    const pts = raw(f).points || [];
    const bal = f.invested || 0;
    const prox = nextMilestone(bal);
    const feitos = milestonesReached(pts).filter(x => x.month);
    return {
      text: `${feitos.length ? `Marcos batidos: ${feitos.map(x => `${brl(x.target)} em ${mesNome(x.month)}`).join(' · ')}. ` : ''}${prox ? `Próximo: ${brl(prox.target)}, faltam ${brl(prox.missing)} (${Math.round(prox.progress)}% do caminho).` : 'Você passou de todos os marcos da lista. 🎉'}`,
      mood: 'feliz',
      goTo: 'evolucao'
    };
  },
  'divisao-plano'(i, f) {
    const valor = i.amount || Number(f.plan?.monthly) || 0;
    if (!valor) return { text: 'Você ainda não tem valor de plano. Diga "divide 500 pelo plano" ou "muda o plano para 500".', mood: 'calma' };
    const rows = (f.buckets || [])
      .filter(b => Number(b.percentage) > 0)
      .map(b => ({ name: b.name, p: Number(b.percentage), v: round((valor * Number(b.percentage)) / 100), conta: b.kind === 'account' }));
    return {
      text: `${brl(valor)} pelo plano: ${rows.map(r => `${r.name} ${pct(r.p)} = ${brl(r.v)}${r.conta ? ' (fica na conta)' : ''}`).join(' · ')}.`,
      mood: 'calma',
      glow: 'plano'
    };
  },
  'aporte-mes'(i, f) {
    const monthly = Number(f.plan?.monthly) || 0;
    if (!monthly) return { text: 'Você ainda não tem valor de plano. Diga "muda o plano para 500" primeiro.', mood: 'calma' };
    const rows = (f.plan?.rows || []).map(r => ({ ...r, kind: (f.buckets || []).find(b => b.id === r.id)?.kind }));
    const fazer = rows.filter(r => r.kind !== 'stocks' && r.actual < 0.005 && r.planned > 0);
    const acoes = rows.filter(r => r.kind === 'stocks' && r.actual < r.planned - 0.004);
    const parciais = rows.filter(r => r.kind !== 'stocks' && r.actual > 0.004 && r.actual < r.planned - 0.004);
    if (!fazer.length)
      return {
        text: `Não falta aporte de renda fixa neste mês.${acoes.length ? ` Em ${acoes.map(r => r.name).join(', ')} faltam ${brl(round(acoes.reduce((s, r) => s + r.planned - r.actual, 0)))}: diga "comprei 10 cotas de MXRF11 a 9,80".` : ''}`,
        mood: 'calma'
      };
    const total = round(fazer.reduce((s, r) => s + r.planned, 0));
    const cap = f.hasAccount ? aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct }) : null;
    const det = [fazer.map(r => `${r.name} ${brl(r.planned)}`).join(' · ')];
    if (f.hasAccount)
      det.push(
        `Sai da conta corrente. Previsto do mês fica ${brl(round(f.projected - total))}${cap && total > cap.canLeave ? ` (passa do colchão de ${brl(cap.cushion)})` : ''}.`
      );
    if (parciais.length) det.push(`Já têm parte aportada e ficam de fora: ${parciais.map(r => r.name).join(', ')}.`);
    if (acoes.length) det.push(`FIIs e ações ficam de fora: lance a compra das cotas.`);
    return {
      text: `Lanço o aporte do mês pelo plano (${brl(total)})?`,
      mood: cap && total > cap.canLeave ? 'alerta' : 'pensando',
      glow: 'aporte-mes',
      action: {
        kind: 'aporte-mes',
        label: `Aporte do mês: ${brl(total)}`,
        details: det,
        total: monthly,
        itens: fazer.map(r => ({ id: r.id, amount: r.planned }))
      }
    };
  },
  'aporte-desfazer'(i, f) {
    const rec = (data(f).records || []).find(r => r.month === f.month);
    const a = (rec?.allocations || []).find(x => x.bucket_id === i.bucketId);
    const b = bucketRaw(f, i.bucketId);
    if (!a)
      return {
        text: `Não há aporte do mês (botão "Aportei") em ${b?.name || 'esse bucket'}. Aporte avulso se apaga na página do bucket.`,
        mood: 'calma',
        goTo: b ? `bucket/${b.id}` : undefined
      };
    return {
      text: `Desfaço o aporte de ${brl(a.amount)} em ${b.name} deste mês?`,
      mood: 'pensando',
      action: {
        kind: 'aporte-desfazer',
        label: `Desfazer aporte: ${b.name} ${brl(a.amount)}`,
        details: [f.hasAccount ? 'O valor volta para a conta corrente.' : 'Some do plano do mês.'],
        bucketId: b.id,
        alloc: a,
        planned: rec.planned_total
      }
    };
  },
  colchao(i, f) {
    const cap = aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct });
    return {
      text: `O colchão é o que fica sempre na conta: ${pct(f.keepPct)} do previsto, nunca menos que ${brl(f.keepMin)}. Hoje dá ${brl(cap.cushion)} (previsto ${brl(cap.projected)}). Para mudar: "muda o colchão para 300" ou "para 15%".`,
      mood: 'calma',
      goTo: 'aportes'
    };
  },
  'colchao-mudar'(i, f) {
    const patch = i.keepPct != null ? { keepPct: i.keepPct } : { keepMin: i.keepMin };
    return {
      text: i.keepPct != null ? `Mudo o colchão para ${pct(i.keepPct)} do previsto?` : `Mudo o mínimo que fica na conta para ${brl(i.keepMin)}?`,
      mood: 'pensando',
      action: {
        kind: 'colchao',
        label: i.keepPct != null ? `Colchão: ${pct(i.keepPct)}` : `Mínimo na conta: ${brl(i.keepMin)}`,
        details: [`Antes: ${pct(f.keepPct)}, mínimo ${brl(f.keepMin)}.`],
        patch
      }
    };
  },
  'meta-renda'(i, f) {
    return {
      text: `Mudo a meta de renda passiva para ${brl(i.target)} por mês?`,
      mood: 'pensando',
      action: {
        kind: 'meta-renda',
        label: `Renda passiva: ${brl(i.target)}/mês${i.label ? ` (cobrir ${i.label})` : ''}`,
        details: [f.passiveGoal ? `Antes: ${brl(f.passiveGoal.target)}.` : 'Ainda não havia meta.'],
        patch: { target: i.target, ...(i.label ? { label: i.label } : {}) }
      }
    };
  },
  'meta-nova'(i, f) {
    const goal = (data(f).goals || []).find(g => Math.abs((Number(g.target_amount) || 0) - i.target) < 0.5);
    if (goal) return { text: `Já existe uma meta de ${brl(i.target)}.`, mood: 'calma', goTo: 'carteira/metas' };
    return {
      text: `Crio a meta de ${brl(i.target)}${i.name ? ` (${i.name})` : ''}?`,
      mood: 'pensando',
      action: {
        kind: 'meta-nova',
        label: `Meta: ${brl(i.target)}${i.name ? ` · ${i.name}` : ''}`,
        details: ['Aparece em Metas, com a previsão de quando chega.'],
        target: i.target,
        name: i.name || `Meta de ${brl(i.target)}`
      }
    };
  },
  'meta-remover'(i, f) {
    const gs = data(f).goals || [];
    const g = i.target ? gs.find(x => Math.abs(Number(x.target_amount) - i.target) < 0.5) : null;
    if (!g)
      return {
        text: i.target ? `Não achei meta de ${brl(i.target)}.` : `Qual meta? ${gs.map(x => brl(x.target_amount)).join(', ') || 'Não há metas próprias.'}`,
        mood: 'calma',
        goTo: 'carteira/metas'
      };
    return {
      text: `Apago a meta de ${brl(g.target_amount)}?`,
      mood: 'pensando',
      action: { kind: 'meta-remover', label: `Apagar meta: ${brl(g.target_amount)}`, details: [], goal: g }
    };
  },

  'previsto-realizado'(i, f) {
    const c = f.closing || closingOf(f, f.month);
    const p = c.plan;
    const partes = [
      `Planilha: entra ${brl(c.sheet.income)}, contas ${brl(c.sheet.bills)}, ainda falta pagar ${brl(c.sheet.unpaid)}.`,
      `Aporte: plano ${brl(p.planned)}, feito ${brl(p.actual)}${p.missing > 0 ? `, falta ${brl(p.missing)}` : ' (completo)'}.`
    ];
    if (c.over.length) partes.push(`Passaram do orçamento: ${top(c.over, 3, x => `${x.label} +${brl(-x.left)}`)}.`);
    if (c.sheet.savingsRate != null) partes.push(`Taxa de poupança: ${pct(c.sheet.savingsRate)} da renda.`);
    return { text: partes.join(' '), mood: c.over.length ? 'alerta' : 'calma', goTo: 'fechamento' };
  },
  relatorio(i, f) {
    const p = i.period;
    const fim = String(p.to).slice(0, 7) > f.month ? f.month : String(p.to).slice(0, 7);
    const meses = p.month ? [p.month] : monthsBetween(String(p.from).slice(0, 7), fim);
    const cs = meses.map(m => closingOf(f, m));
    const aport = round(cs.reduce((s, c) => s + c.contributed, 0));
    const ret = round(cs.reduce((s, c) => s + c.withdrawn, 0));
    const earned = round(cs.reduce((s, c) => s + c.patrimony.earned, 0));
    const ini = cs[0]?.patrimony.start || 0,
      end = cs[cs.length - 1]?.patrimony.end || 0;
    return {
      text: `Relatório ${p.label}: aportado ${brl(aport)}, retirado ${brl(ret)}, saldo líquido ${brl(round(aport - ret))}. Rendimento ${brl(earned)}. Patrimônio de ${brl(ini)} para ${brl(end)}.`,
      mood: 'calma',
      goTo: 'relatorio'
    };
  },
  retrospectiva(i, f) {
    const y = i.year || Number(f.month.slice(0, 4));
    const accId = raw(f).accountId;
    const quick = accId ? (data(f).withdrawals || []).filter(w => w.bucket_id === accId && w.type === 'gasto' && !w.origin) : [];
    const r = yearReview({ year: y, points: raw(f).points || [], accountId: accId, expenses: expenses(f), quick });
    return {
      text: `${y} em números: aportou ${brl(r.total)} em ${plural(r.monthsWith, 'mês', 'meses')}${r.withdrawn ? `, tirou ${brl(r.withdrawn)}` : ''}. Patrimônio de ${brl(r.start)} para ${brl(r.end)}, ${brl(r.earned)} de rendimento.${r.strongest ? ` Mês mais forte: ${r.strongest.label} (${brl(r.strongest.value)}).` : ''} Maior sequência: ${plural(r.streak.best, 'mês', 'meses')}.${r.topCategory ? ` Onde mais gastou: ${r.topCategory.label} (${brl(r.topCategory.value)}).` : ''}`,
      mood: 'feliz',
      goTo: 'retrospectiva'
    };
  },
  projecao(i, f) {
    const mensal = i.mensal != null ? i.mensal : Number(f.plan?.monthly) || 0;
    const a = calcAnswer(
      { type: 'calc', kind: 'rende', inicial: round(Number(f.invested) || 0), mensal, meses: i.meses, rate: null, usandoPatrimonio: true },
      f
    );
    return {
      text: `${a.text} Valores de hoje, sem descontar inflação nem IR. A tela Projeção mostra com inflação.`,
      mood: a.mood || 'calma',
      goTo: 'projecao'
    };
  },
  consignado(i, f) {
    if (!i.months || !i.rate)
      return {
        text: `Para simular preciso do prazo e da taxa ao mês. Ex.: "consignado de ${i.amount} em 24x a 1,8%". Abrindo o simulador.`,
        mood: 'calma',
        goTo: 'simuladores/consignado'
      };
    const salary = Number(f.income?.net || 0) + (f.income?.hasVale ? Number(f.income?.vale) || 0 : 0);
    const r = simulateConsigned({ amount: i.amount, rate: i.rate, months: i.months, salary });
    return {
      text: `Consignado de ${brl(i.amount)} em ${i.months}x a ${pct(i.rate)} ao mês: parcela de ${brl(r.payment)}, total ${brl(r.total)} (${brl(r.interest)} de juros; CET ${pct(r.cetMonthly)} ao mês).${salary ? ` Margem de 35% do salário: ${brl(r.margin)} → ${r.fits ? 'cabe' : 'NÃO cabe'}.` : ''}`,
      mood: r.fits || !salary ? 'calma' : 'alerta',
      goTo: 'simuladores/consignado'
    };
  },
  antecipar(i, f) {
    const parc = fixedOf(f)
      .filter(x => x.parcels && x.first)
      .map(x => {
        const n = monthsDiff(x.first, f.month) + 1;
        const linha = itemsOf(f).find(it => it.fixed_id === x.id);
        return {
          name: x.name,
          faltam: Math.max(0, x.parcels - n),
          valor: linha ? round(halfValue(linha, 15) + halfValue(linha, 30)) : round((Number(x.vale) || 0) + (Number(x.pagamento) || 0))
        };
      })
      .filter(x => x.faltam > 0 && (!i.name || nameKey(x.name) === nameKey(i.name)));
    if (!parc.length)
      return {
        text: 'Não achei conta parcelada com parcelas pela frente. O simulador de antecipar aceita qualquer dívida.',
        mood: 'calma',
        goTo: 'simuladores/antecipar'
      };
    const d = parc[0];
    if (!i.rate)
      return {
        text: `${d.name}: ${d.faltam} parcelas de ${brl(d.valor)} pela frente. Para saber se compensa antecipar, preciso da taxa de juros ao mês. Ex.: "vale antecipar 3 parcelas da ${d.name.toLowerCase()} a 2%?". Sem juros (compra no cartão sem juros), não compensa: o dinheiro rende mais investido.`,
        mood: 'calma',
        goTo: 'simuladores/antecipar'
      };
    const k = Math.min(i.count || d.faltam, d.faltam);
    const investRate = Number(f.cdi) || 0;
    const eco = interestSavings({ parcel: d.valor, remaining: d.faltam, count: k, debtRate: i.rate });
    const sim = investRate ? simulateAnticipation({ parcel: d.valor, remaining: d.faltam, count: k, debtRate: i.rate, investRate }) : null;
    return {
      text: `Antecipando ${plural(k, 'parcela', 'parcelas')} de ${d.name} a ${pct(i.rate)} ao mês: paga ${brl(eco.anticipateCost)} hoje em vez de ${brl(round(k * d.valor))} (economia de ${brl(eco.anticipate)}).${sim ? ` Comparando com deixar o dinheiro rendendo ao CDI (${pct(investRate)}): ${sim.better === 'antecipar' ? `antecipar sai ${brl(sim.advantage)} melhor` : sim.better === 'investir' ? `investir sai ${brl(Math.abs(sim.advantage))} melhor` : 'empata'}.` : ''}`,
      mood: 'calma',
      goTo: 'simuladores/antecipar'
    };
  },
  aposentadoria(i, f) {
    const cfg = raw(f).retirement || {};
    const age = Number(cfg.age) || null;
    if (!age)
      return {
        text: 'Para calcular preciso da sua idade: preencha no simulador de aposentadoria (fica salva) e me pergunte de novo.',
        mood: 'calma',
        goTo: 'simuladores/aposentadoria'
      };
    const income = i.income || Number(cfg.income) || 3000;
    const retireAge = i.retireAge || Number(cfg.retireAge) || 60;
    const r = retirementPlan({
      age,
      retireAge,
      income,
      current: Number(f.invested) || 0,
      monthly: Number(f.plan?.monthly) || 0,
      realRate: Number(cfg.realRate) || 4,
      withdrawRate: Number(cfg.withdrawRate) || 4
    });
    return {
      text: `Para ter ${brl(income)} por mês aos ${retireAge} anos (valores de hoje, juro real de ${pct(Number(cfg.realRate) || 4)} e retirada de ${pct(Number(cfg.withdrawRate) || 4)} ao ano): precisa juntar ${brl(r.target)}. Guardando ${brl(r.monthlyNeeded)} por mês chega lá. Com o plano atual (${brl(f.plan?.monthly || 0)}), chegaria a ${brl(r.projected)}${r.ageReached ? ` e bateria a meta aos ${Math.round(r.ageReached)} anos` : ''}.`,
      mood: 'calma',
      goTo: 'simuladores/aposentadoria'
    };
  },
  'comparar-investimentos'(i, f) {
    const m = raw(f).market || {};
    const selic = Number(m.selic?.value) || 0,
      cdi = Number(m.cdi?.value) || 0;
    if (!selic || !cdi)
      return { text: 'Preciso da Selic e do CDI de hoje. Diga "atualiza as taxas" e pergunte de novo.', mood: 'calma', goTo: 'simuladores/comparador' };
    const amount = i.amount || 1000,
      months = i.months || 12;
    const rows = compareInvestments({ amount, months, selic, cdi, cdbPct: i.cdbPct || 100, lciPct: i.lciPct || 90 }).filter(r => !r.risk);
    return {
      text: `${brl(amount)} por ${months % 12 === 0 ? plural(months / 12, 'ano', 'anos') : plural(months, 'mês', 'meses')}, já sem IR: ${rows.map(r => `${r.label} ${brl(r.net)} (+${brl(r.profit)})`).join(' · ')}. Selic ${pct(selic)}, CDI ${pct(cdi)}. FIIs e ações ficam de fora: oscilam e não dá para garantir.`,
      mood: 'calma',
      goTo: 'simuladores/comparador'
    };
  },
  'ir-resumo'(i, f) {
    const now = new Date(`${f.today}T12:00:00`);
    const year = i.year || (now.getMonth() === 11 ? now.getFullYear() : now.getMonth() <= 4 ? now.getFullYear() - 1 : now.getFullYear());
    const rep = irReport(data(f), year, { codes: raw(f).irCodes || {} });
    const bens = i.bucketId ? rep.bens.filter(b => b.id === i.bucketId) : rep.bens;
    const partes = [];
    if (i.kind !== 'rendimentos') partes.push(`Bens e direitos em 31/12/${year}: ${top(bens, 6, b => `${b.name} ${brl(b.end)} (cód. ${b.code})`)}.`);
    if (i.kind !== 'bens' && rep.rendimentos.length)
      partes.push(`Rendimentos: ${top(rep.rendimentos, 5, r => `${r.text.split(' (')[0]} ${brl(r.value)} → ${r.ficha}`)}.`);
    if (!bens.length && !rep.rendimentos.length) return { text: `Não há nada para declarar em ${year} no app.`, mood: 'calma', goTo: 'ir' };
    return {
      text: `${partes.join(' ')}${rep.partial ? ' O ano ainda não acabou: os valores mudam.' : ''} Use sempre o informe do banco como valor oficial.`,
      mood: 'calma',
      goTo: 'ir'
    };
  }
};

// ---------- Ajudantes das respostas ----------
const capital = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const monthsDiff = (a, b) => {
  const [y1, m1] = a.split('-').map(Number),
    [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};
// O gasto do extrato que a frase cita: o mais recente com aquele texto (ou o mais recente de todos).
function achaGasto(f, query) {
  const st = (raw(f).statement || []).filter(
    r => r.source === 'withdrawal' && r.amount < 0 && ['gasto', 'saque'].includes(r.kind) && !r.transferTo && !r.row?.origin
  );
  const q = nameKey(query || '');
  return st.find(r => !q || nameKey(`${r.label} ${r.category || ''}`).includes(q)) || null;
}

function tradeAnswer(i, f, kind) {
  const s = i.stockId ? stockRaw(f, i.stockId) : null;
  if (!s) return { text: `${i.ticker} não está cadastrado. Diga "cadastra ${i.ticker}" primeiro.`, mood: 'calma' };
  if (!(i.quantity > 0)) return { text: `Quantas cotas? Ex.: "${kind === 'buy' ? 'comprei' : 'vendi'} 10 cotas de ${s.ticker} a 9,80".`, mood: 'calma' };
  const q = quoteOf(f, s);
  let total = i.total || (i.price ? round(i.price * i.quantity) : null);
  let porHoje = false;
  if (!total && q?.price) {
    total = round(q.price * i.quantity);
    porHoje = true;
  }
  if (!total) return { text: `Por quanto? Ex.: "${kind === 'buy' ? 'comprei' : 'vendi'} ${i.quantity} cotas de ${s.ticker} a 9,80".`, mood: 'calma' };
  const preco = round((total / i.quantity) * 100) / 100;
  if (kind === 'sell' && i.quantity > stockQuantity(s))
    return { text: `Você tem só ${stockQuantity(s).toLocaleString('pt-BR')} cotas de ${s.ticker}.`, mood: 'alerta' };
  const det = [
    `${i.quantity.toLocaleString('pt-BR')} × ${brl(preco)}${porHoje ? ' (cotação de hoje; se foi outro preço, diga "a 9,80")' : ''} = ${brl(total)}.`
  ];
  if (f.hasAccount)
    det.push(
      kind === 'buy'
        ? `Sai da conta corrente: saldo fica ${brl(round(f.balance - total))}.`
        : `Entra na conta corrente: saldo fica ${brl(round(f.balance + total))}.`
    );
  if (kind === 'sell') {
    const pm = stockAveragePrice(s);
    const lucro = round(total - pm * i.quantity);
    det.push(
      `Preço médio ${brl(pm)}: ${lucro >= 0 ? 'lucro' : 'prejuízo'} de ${brl(Math.abs(lucro))}.${s.type === 'fii' && lucro > 0 ? ' Lucro na venda de FII paga 20% de IR (DARF até o fim do mês seguinte).' : ''}`
    );
  }
  return {
    text: kind === 'buy' ? `Lanço a compra de ${s.ticker}?` : `Lanço a venda de ${s.ticker}?`,
    mood: 'pensando',
    glow: 'acoes',
    action: {
      kind: kind === 'buy' ? 'compra-cotas' : 'venda-cotas',
      label: `${kind === 'buy' ? 'Compra' : 'Venda'}: ${i.quantity.toLocaleString('pt-BR')} ${s.ticker} · ${brl(total)}`,
      details: det,
      stockId: s.id,
      quantity: i.quantity,
      amount: total,
      ticker: s.ticker,
      fromAccount: !!f.hasAccount
    }
  };
}

export { monthOf };
