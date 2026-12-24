// Cifra: a assistente do app. Funções puras, sem IA.
//
// Regra principal: a Cifra NUNCA faz conta própria. Todo número vem das funções que o app
// já usa nas telas (projectedEnd, aporteCapacity, simulateAporte, contributionPlan...),
// montadas em `facts` pelo hook useCifra. Aqui só se lê a frase, escolhe a resposta
// pronta e prepara as ações (que só gravam depois do Confirmar).
//
// O que não for reconhecido vira { type: 'ia' }: só aí, e se a IA estiver ligada, a
// pergunta vai para a IA (ver services/cifraAI.js).
import { aporteCapacity, simulateAporte } from './aporte';
import { brl, pct as pctLabel, rebalanceForEdit, round } from './finance';
import { nameKey } from './text';

// Mesmas categorias do Gasto rápido (components/conta/QuickExpense.jsx).
export const EXPENSE_CATEGORIES = ['comer fora', 'lazer', 'mercado extra', 'transporte', 'compras', 'outros'];
const EXPENSE_WORDS = [
  ['transporte', ['uber', '99', 'taxi', 'onibus', 'metro', 'gasolina', 'combustivel', 'estacionamento', 'pedagio', 'passagem']],
  ['comer fora', ['ifood', 'lanche', 'restaurante', 'pizza', 'sorvete', 'hamburguer', 'acai', 'cafe', 'almoco', 'janta', 'jantar', 'padaria', 'marmita']],
  ['mercado extra', ['mercado', 'supermercado', 'feira', 'acougue', 'hortifruti']],
  ['lazer', ['cinema', 'show', 'bar', 'festa', 'jogo', 'passeio', 'parque', 'ingresso']],
  ['compras', ['roupa', 'loja', 'shopee', 'amazon', 'mercado livre', 'shein', 'tenis', 'presente']]
];
export function guessExpenseCategory(text) {
  const t = ` ${nameKey(text)} `;
  for (const [cat, words] of EXPENSE_WORDS) if (words.some(w => t.includes(` ${w} `))) return cat;
  return 'outros';
}

// "1.234,56", "20,50", "20.5", "R$ 300" → número. Devolve o primeiro valor da frase.
export function parseAmount(text) {
  const m = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\s*%|\d)/.exec(String(text || ''));
  if (!m) return null;
  const raw = m[1];
  const value = raw.includes(',') ? Number(raw.replace(/\./g, '').replace(',', '.')) : /\.\d{3}$/.test(raw) ? Number(raw.replace(/\./g, '')) : Number(raw);
  return Number.isFinite(value) && value > 0 ? round(value) : null;
}
const parsePercent = text => {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:%|por cento)/.exec(String(text || ''));
  return m ? Number(m[1].replace(',', '.')) : null;
};

// Acha um nome (conta, bucket) dentro da frase: nome inteiro, ou uma palavra dele com 4+ letras.
function findByName(list, text, name = x => x.name) {
  const t = ` ${nameKey(text)} `;
  const whole = list.find(x => nameKey(name(x)).length >= 2 && t.includes(` ${nameKey(name(x))} `));
  if (whole) return whole;
  return list.find(x =>
    nameKey(name(x))
      .split(/[^a-z0-9]+/)
      .some(w => w.length >= 4 && t.includes(` ${w} `))
  );
}

// Palavras soltas que levam a uma tela.
const SCREENS = [
  ['gastos', ['gastos mensais', 'gastos', 'planilha', 'contas']],
  ['conta', ['conta corrente', 'extrato', 'conta']],
  ['aportes', ['aportes', 'aporte']],
  ['investimentos', ['investimentos', 'carteira']],
  ['acoes', ['fiis', 'acoes', 'fii']],
  ['evolucao', ['evolucao', 'analises']],
  ['fechamento', ['fechamento']],
  ['projecao', ['projecao']],
  ['simuladores', ['simuladores', 'simulador']],
  ['plano', ['plano de aporte', 'plano']],
  ['backup', ['backup']],
  ['cifra', ['configuracoes da cifra', 'cifra']],
  ['inicio', ['inicio', 'painel']]
];

// Lê a frase e diz o que a pessoa quer. `facts` só é usado para achar nomes (contas, buckets).
export function parseIntent(input, facts = {}) {
  const text = String(input || '').trim();
  const t = nameKey(text);
  if (!t) return { type: 'vazio' };
  const amount = parseAmount(text);
  const buckets = (facts.buckets || []).filter(b => b.kind !== 'account' || Number(b.percentage) > 0);

  if (/^(ajuda|socorro|o que voce (faz|sabe fazer)|como (voce )?funciona|oi|ola|bom dia|boa tarde|boa noite)\b/.test(t)) return { type: 'ajuda' };

  // Navegar: "abre gastos", "ir para aportes".
  const nav = /^(abre|abrir|abra|ir para|ir pra|vai para|vai pra|mostra|mostrar|leva para|leva pra)\s+(a |o |as |os |tela |aba )*(.+)$/.exec(t);
  if (nav) {
    const target = SCREENS.find(([, words]) => words.some(w => nav[3].startsWith(w)));
    if (target) return { type: 'abrir', tab: target[0] };
  }

  const changeVerb =
    /\b(muda|mudar|mude|coloca|colocar|coloque|deixa|deixar|deixe|passa|passar|passe|altera|alterar|altere|ajusta|ajustar|ajuste|poe|por|bota|botar)\b/.test(t);
  // % de um bucket no plano: "muda o tesouro para 40%".
  const pct = parsePercent(text);
  if (pct != null && (changeVerb || /\bplano\b/.test(t))) {
    const bucket = findByName(buckets, text);
    if (bucket) return { type: 'plano-pct', bucketId: bucket.id, pct };
    return { type: 'plano-pct', bucketId: null, pct };
  }
  // Valor do plano: "muda o plano para 600", "aporte mensal de 500".
  if (amount && changeVerb && /\b(plano|aporte mensal|aportar por mes|aporte por mes|meta de aporte)\b/.test(t))
    return { type: 'plano-valor', monthly: amount };

  // Simular: "e se eu aportar 300?", "simula um aporte de 200".
  if (amount && /(e se (eu )?aport|simula|se eu aport|posso aportar \d|da (pra|para) aportar \d|consigo aportar \d)/.test(t))
    return { type: 'simular', value: amount };
  if (/quanto (eu )?(posso|da pra|da para|consigo|devo|vou poder) aportar|quanto (da|sobra) (pra|para) aportar|da (pra|para) aportar/.test(t))
    return { type: 'capacidade' };

  // Pagar conta: "paguei a faculdade", "marca a internet como paga".
  if (/\b(paguei|pagar|pague|paga|quitei|quitar)\b/.test(t)) {
    const open = (facts.bills || []).filter(b => b.left > 0);
    const bill = findByName(open, text);
    if (bill) return { type: 'pagar', key: bill.key, amount: amount && amount < bill.left ? amount : null };
  }
  // Gasto: "gastei 20 no uber", "comprei um lanche de 15".
  if (amount && /\b(gastei|comprei|paguei|gasto|saiu|torrei|lanca|lancar|lance|anota|anotar|anote)\b/.test(t)) {
    const after = /(?:\b(?:no|na|nos|nas|em|com|de|do|da|pro|pra)\s+)([^\d]+?)\s*$/.exec(text.replace(/r\$\s*/gi, ''));
    const before = /\b(?:comprei|gastei)\s+(?:um|uma|uns|umas)?\s*([^\d]+?)\s+(?:de|por)\s+(?:r\$\s*)?\d/i.exec(text);
    const raw = (after?.[1] || before?.[1] || '').replace(/^(um|uma|o|a)\s+/i, '').trim();
    const note = raw ? raw[0].toUpperCase() + raw.slice(1, 60) : '';
    return { type: 'gasto', amount, note, category: guessExpenseCategory(`${text} ${note}`) };
  }

  // Explicações de selos dos cards (respostas prontas, mesmo com "por que").
  if (/rendimento.*negativ|por que.*(perdendo|caiu|negativo)/.test(t)) return { type: 'rendimento' };
  if (/(acima|abaixo|fora|longe) do plano|desbalanc|da carteira.*plano/.test(t)) {
    const bucket = findByName(buckets, text);
    return { type: 'desbalanceio', bucketId: bucket?.id || null };
  }

  // Pergunta de opinião ou "e se..." complexo: a resposta pronta não basta, vai para a IA.
  if (
    /(vale a pena|compensa|devo |deveria|por que|porque|melhor (opcao|jeito|forma)|o que voce acha|me ajuda a|estrategia|se eu (cancel|cort|tir|vend|compr|parar|antecip|troc))/.test(
      t
    ) ||
    t.split(' ').length > 14
  )
    return { type: 'ia' };
  if (/\b(saldo|quanto (eu )?tenho (na|em) conta|quanto tem na conta|quanto (eu )?tenho agora)\b/.test(t)) return { type: 'saldo' };
  if (/(sobra|fim do mes|final do mes|previsto|fecho o mes|termino o mes|vai sobrar|vou terminar)/.test(t)) return { type: 'previsto' };
  if (/(vence|vencimento|falta pagar|contas (do mes|abertas|em aberto|pendentes)|(tenho|preciso) (que |de )?pagar|atrasad|o que (eu )?pago)/.test(t))
    return { type: 'vencimentos' };
  if (/(ja aportei|quanto aportei|falta aportar|plano do mes|aportes do mes|como (estao|esta) (os |o )?aportes?)/.test(t)) return { type: 'aportes' };
  if (/(patrimonio|investido|quanto (eu )?tenho (investido|aplicado)|carteira)/.test(t)) return { type: 'patrimonio' };
  if (/(onde (eu )?(mais )?gast|maior(es)? gasto|gastos por categoria|com o que (eu )?(mais )?gasto|categoria)/.test(t)) return { type: 'categorias' };
  if (/(salario|quando (eu )?recebo|proxima entrada|quando (cai|entra) o vale)/.test(t)) return { type: 'entradas' };

  return { type: 'ia' };
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthName = (month, cap = true) => {
  const n = MONTHS[Number(String(month || '').slice(5, 7)) - 1] || 'o mês';
  return cap ? n[0].toUpperCase() + n.slice(1) : n;
};
const dayLabel = date => (date ? `${date.slice(8, 10)}/${date.slice(5, 7)}` : '');
const billLabel = b => `${b.name}${b.due ? ` (dia ${b.due})` : ''}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Divisão em R$ por bucket para um valor de plano. Usa os % do app (ou os novos, na prévia).
export function planSplit(buckets = [], monthly = 0, percentages = null) {
  return buckets
    .map(b => ({ id: b.id, name: b.name, percentage: Number(percentages?.[b.id] ?? b.percentage) || 0, stays: b.kind === 'account' }))
    .filter(b => b.percentage > 0)
    .map(b => ({ ...b, amount: round(((Number(monthly) || 0) * b.percentage) / 100) }));
}
const splitText = rows => rows.map(r => `${r.name} ${pctLabel(r.percentage)} = ${brl(r.amount)}${r.stays ? ' (fica na conta)' : ''}`).join(' · ');

export const HELP_TEXT =
  'Posso responder na hora, sem IA: saldo, quanto sobra no fim do mês, o que vence, quanto dá para aportar, "e se eu aportar 300?", como estão os aportes, patrimônio e onde você mais gasta. Também faço, sempre pedindo Confirmar antes: "gastei 20 no uber", "paguei a internet", "muda o plano para 600" e "muda o Tesouro para 40%". Para abrir uma tela: "abre gastos".';

// Monta a resposta pronta. Devolve { text, mood, action?, goTo? }.
// `action` é uma proposta: { kind, label, details[], ...dados }; só grava no Confirmar.
export function respond(intent, f = {}) {
  const needsAccount = !f.hasAccount && ['saldo', 'previsto', 'capacidade', 'simular', 'gasto', 'pagar', 'entradas'].includes(intent.type);
  if (needsAccount)
    return { text: 'Para isso eu preciso da conta corrente ativa. Ative em Conta corrente e eu passo a acompanhar o saldo.', mood: 'alerta', goTo: 'conta' };
  switch (intent.type) {
    case 'vazio':
      return { text: 'Pode perguntar ou pedir. Ex.: "quanto sobra no fim do mês?"', mood: 'calma' };
    case 'ajuda':
      return { text: HELP_TEXT, mood: 'feliz' };
    case 'abrir':
      return { text: 'Abrindo.', mood: 'calma', goTo: intent.tab };
    case 'saldo':
      return { text: `Sua conta corrente tem ${brl(f.balance)} hoje.`, mood: f.balance < 0 ? 'alerta' : 'calma' };
    case 'previsto': {
      const toPay = round((f.bills || []).reduce((s, b) => s + Math.max(0, b.left), 0));
      const toCome = round((f.incomes || []).filter(i => i.date > f.today).reduce((s, i) => s + i.amount, 0));
      return {
        text: `Previsto para o fim do mês: ${brl(f.projected)}. É o saldo de hoje (${brl(f.balance)}) + ${brl(toCome)} que ainda entram − ${brl(toPay)} de contas que faltam pagar.${f.projected < 0 ? ' Vai faltar dinheiro: vale rever alguma conta ou adiar um gasto.' : ''}`,
        mood: f.projected < 0 ? 'alerta' : 'calma',
        glow: 'previsto'
      };
    }
    case 'vencimentos': {
      const open = (f.bills || []).filter(b => b.left > 0);
      if (!open.length) return { text: 'Todas as contas do mês estão pagas. 🎉', mood: 'feliz' };
      const late = open.filter(b => b.status === 'atrasada');
      const today = open.filter(b => b.status === 'hoje');
      const total = round(open.reduce((s, b) => s + b.left, 0));
      const list = open
        .slice(0, 6)
        .map(b => `${billLabel(b)} ${brl(b.left)}`)
        .join(' · ');
      const head = late.length
        ? `${plural(late.length, 'conta atrasada', 'contas atrasadas')}. `
        : today.length
          ? `${plural(today.length, 'conta vence', 'contas vencem')} hoje. `
          : '';
      return {
        text: `${head}Faltam ${brl(total)} em ${plural(open.length, 'conta', 'contas')}: ${list}${open.length > 6 ? ' …' : ''}`,
        mood: late.length || today.length ? 'alerta' : 'calma',
        goTo: 'gastos'
      };
    }
    case 'capacidade': {
      const cap = aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct });
      if (cap.max <= 0)
        return {
          text: `Este mês não sobra para aportar: o previsto no fim do mês (${brl(cap.projected)}) não passa do colchão que você deixa na conta (${brl(cap.cushion)}). Melhor esperar o próximo salário.`,
          mood: 'alerta',
          glow: 'aporte-mes'
        };
      return {
        glow: 'aporte-mes',
        text: `Dá para aportar até ${brl(cap.max)} sem a conta passar do colchão de ${brl(cap.cushion)} (previsto ${brl(cap.projected)}). ${f.plan?.missing > 0 ? `Falta ${brl(f.plan.missing)} para completar o plano do mês.` : 'O plano do mês já está completo.'}`,
        mood: 'feliz',
        goTo: 'aportes'
      };
    }
    case 'simular': {
      const cap = aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct });
      const sim = simulateAporte({
        value: intent.value,
        projected: cap.projected,
        cushion: cap.cushion,
        accountPct: f.accountPct,
        buckets: (f.buckets || []).filter(b => Number(b.percentage) > 0),
        invested: f.invested,
        done: f.plan?.actual || 0,
        plan: f.plan?.monthly || 0
      });
      const split = sim.split.map(s => `${s.name} ${brl(s.amount)}${s.stays ? ' (fica na conta)' : ''}`).join(' · ');
      return {
        text: `Aportando ${brl(sim.value)}: ${sim.message} A conta termina o mês com ${brl(sim.end)}. Divisão pelo plano: ${split}.`,
        mood: sim.tone === 'good' ? 'feliz' : sim.tone === 'neutral' ? 'calma' : 'alerta'
      };
    }
    case 'aportes': {
      const p = f.plan || {};
      if (!p.monthly) return { text: 'Você ainda não tem um valor de plano de aporte. Diga, por exemplo, "muda o plano para 500".', mood: 'calma' };
      const missing = (p.rows || []).filter(r => r.actual < r.planned - 0.004);
      return {
        text: `Plano de ${brl(p.monthly)}: já aportou ${brl(p.actual)}.${missing.length ? ` Falta: ${missing.map(r => `${r.name} ${brl(r.planned - r.actual)}`).join(' · ')}.` : ' Tudo completo neste mês. 🎉'}`,
        mood: missing.length ? 'calma' : 'feliz',
        goTo: 'aportes'
      };
    }
    case 'rendimento': {
      const neg = (f.buckets || []).filter(b => Number(b.gain) < -0.004).sort((a, b) => a.gain - b.gain);
      const total = round((f.buckets || []).reduce((s, b) => s + (Number(b.gain) || 0), 0));
      if (!neg.length)
        return { text: `O rendimento acumulado está em ${brl(total)}. Nenhum investimento está no negativo.`, mood: 'feliz', glow: 'rendimento' };
      return {
        text: `O rendimento acumulado está em ${brl(total)} porque ${neg.map(b => `${b.name} está em −${brl(Math.abs(b.gain))}`).join(' e ')}. Em FIIs e ações isso é a cotação de hoje abaixo do preço que você pagou: só vira perda se vender. Os outros investimentos somam juros normalmente.`,
        mood: 'calma',
        glow: 'rendimento'
      };
    }
    case 'desbalanceio': {
      const list = (f.buckets || []).filter(b => b.kind !== 'account' && Number(b.percentage) > 0 && b.share != null);
      const b = list.find(x => x.id === intent.bucketId) || [...list].sort((x, y) => Math.abs(y.share - y.percentage) - Math.abs(x.share - x.percentage))[0];
      if (!b) return { text: 'Ainda não há investimentos para comparar com o plano.', mood: 'calma' };
      const above = b.share > b.percentage;
      const others = list.filter(x => x.id !== b.id && x.share < x.percentage).map(x => x.name);
      return {
        text: `${b.name} é ${pctLabel(b.share)} da carteira, e no plano de aporte ele tem ${pctLabel(b.percentage)}. ${above ? `Está acima porque recebeu mais dinheiro (ou valorizou) do que os outros até agora.${others.length ? ` Para equilibrar sem vender nada, os próximos aportes extras podem ir para ${others.join(', ')}.` : ''}` : 'Está abaixo do plano: seguir o plano nos próximos meses aproxima.'}`,
        mood: 'calma',
        glow: b.id
      };
    }
    case 'patrimonio':
      return {
        text: `Investido hoje: ${brl(f.invested)}${f.hasAccount ? `, mais ${brl(f.balance)} na conta corrente` : ''}.`,
        mood: 'calma',
        goTo: 'investimentos'
      };
    case 'categorias': {
      const top = (f.categories || []).slice(0, 3);
      if (!top.length) return { text: 'Ainda não há contas na planilha deste mês.', mood: 'calma' };
      return {
        text: `Onde mais vai dinheiro neste mês: ${top.map(c => `${c.label} ${brl(c.value)} (${Math.round(c.pct)}%)`).join(' · ')}.`,
        mood: 'calma',
        goTo: 'gastos'
      };
    }
    case 'entradas': {
      const next = (f.incomes || []).filter(i => i.date > f.today);
      if (!next.length) return { text: 'Não há mais entradas programadas neste mês.', mood: 'calma' };
      return { text: `Ainda entram: ${next.map(i => `${i.label || 'entrada'} ${brl(i.amount)} em ${dayLabel(i.date)}`).join(' · ')}.`, mood: 'calma' };
    }
    case 'gasto': {
      const note = intent.note || intent.category[0].toUpperCase() + intent.category.slice(1);
      const after = round((f.balance || 0) - intent.amount);
      return {
        text: `Lanço este gasto?`,
        mood: 'pensando',
        glow: 'conta',
        action: {
          kind: 'gasto',
          label: `Gasto: ${note} · ${brl(intent.amount)}`,
          details: [`Categoria: ${intent.category}`, `Sai da conta corrente hoje. Saldo fica ${brl(after)}.`],
          amount: intent.amount,
          note,
          category: intent.category
        }
      };
    }
    case 'pagar': {
      const bill = (f.bills || []).find(b => b.key === intent.key);
      if (!bill) return { text: 'Não achei essa conta em aberto neste mês.', mood: 'alerta', goTo: 'gastos' };
      const value = intent.amount || bill.left;
      return {
        text: intent.amount ? 'Registro este pagamento parcial?' : 'Marco esta conta como paga?',
        mood: 'pensando',
        glow: bill.key,
        action: {
          kind: 'pagar',
          label: `${bill.name} · ${brl(value)}${intent.amount ? ' (parcial)' : ''}`,
          details: [
            `${bill.half === 15 ? 'Parte do vale (dia 15)' : 'Parte do pagamento (dia 30)'}${bill.due ? `, vence dia ${bill.due}` : ''}.`,
            `Sai da conta corrente. Saldo fica ${brl(round((f.balance || 0) - value))}.`
          ],
          key: bill.key,
          amount: intent.amount || null
        }
      };
    }
    case 'plano-valor': {
      if (Number(f.plan?.monthly) === intent.monthly) return { text: `O plano já é de ${brl(intent.monthly)} por mês.`, mood: 'calma' };
      const rows = planSplit(f.buckets, intent.monthly);
      return {
        text: `Mudo o plano de aporte de ${brl(f.plan?.monthly || 0)} para ${brl(intent.monthly)} por mês?`,
        mood: 'pensando',
        glow: 'plano',
        action: { kind: 'plano-valor', label: `Plano mensal: ${brl(intent.monthly)}`, details: [`Fica assim: ${splitText(rows)}`], monthly: intent.monthly }
      };
    }
    case 'plano-pct': {
      const buckets = (f.buckets || []).filter(b => b.kind !== 'account' || Number(b.percentage) > 0);
      if (!intent.bucketId)
        return { text: `Para qual parte do plano? Diga o nome, ex.: "muda o ${buckets[0]?.name || 'Tesouro'} para ${intent.pct}%".`, mood: 'calma' };
      const bucket = buckets.find(b => b.id === intent.bucketId);
      let adjusted;
      try {
        adjusted = rebalanceForEdit(buckets, intent.bucketId, intent.pct);
      } catch (e) {
        return { text: e.message, mood: 'alerta' };
      }
      const percentages = {
        ...Object.fromEntries(buckets.map(b => [b.id, Number(b.percentage) || 0])),
        ...Object.fromEntries(adjusted.map(a => [a.id, a.percentage])),
        [intent.bucketId]: intent.pct
      };
      const rows = planSplit(buckets, f.plan?.monthly || 0, percentages);
      return {
        text: `Mudo ${bucket.name} de ${pctLabel(bucket.percentage)} para ${pctLabel(intent.pct)}? O resto se ajusta na mesma proporção${buckets.some(b => b.protected) ? ' (o protegido não muda)' : ''}.`,
        mood: 'pensando',
        glow: 'plano',
        action: {
          kind: 'plano-pct',
          label: `${bucket.name}: ${pctLabel(intent.pct)}`,
          details: [`Com o plano de ${brl(f.plan?.monthly || 0)}: ${splitText(rows)}`],
          percentages
        }
      };
    }
    default:
      return null;
  }
}

// "De olho em": até 4 avisos calculados (contas atrasadas ou vencendo, previsto, plano).
export function watchList(f = {}) {
  const out = [];
  const open = (f.bills || []).filter(b => b.left > 0);
  const late = open.filter(b => b.status === 'atrasada');
  const today = open.filter(b => b.status === 'hoje');
  const day = Number(String(f.today || '').slice(8)) || 0;
  const soon = open.filter(b => b.due && b.status !== 'atrasada' && b.status !== 'hoje' && b.due > day && b.due <= day + 3);
  if (late.length)
    out.push({ tone: 'bad', text: `${plural(late.length, 'conta atrasada', 'contas atrasadas')}: ${late.map(b => b.name).join(', ')}`, goTo: 'gastos' });
  if (today.length) out.push({ tone: 'warn', text: `Vence hoje: ${today.map(b => `${b.name} ${brl(b.left)}`).join(', ')}`, goTo: 'gastos' });
  if (soon.length) out.push({ tone: 'info', text: `Próximos dias: ${soon.map(billLabel).join(', ')}`, goTo: 'gastos' });
  if (f.hasAccount && f.projected < 0) out.push({ tone: 'warn', text: `${monthName(f.month)} fecha negativo`, goTo: 'conta' });
  const missing = (f.plan?.rows || []).filter(r => r.planned > 0 && r.actual < r.planned - 0.004);
  if (missing.length)
    out.push({
      tone: 'info',
      text: `${missing[0].name}: falta ${brl(missing[0].planned - missing[0].actual)}${missing.length > 1 ? ` (+${missing.length - 1})` : ''}`,
      goTo: 'aportes'
    });
  const above = (f.buckets || []).filter(b => b.kind !== 'account' && Number(b.percentage) > 0 && b.share != null && b.share - b.percentage >= 15);
  if (above.length) out.push({ tone: 'warn', text: `${above.map(b => b.name).join(', ')} acima do plano`, goTo: 'investimentos' });
  return out.slice(0, 4);
}

// Uma linha no topo de cada tela. null = tela sem dica.
export function pageTip(tab, f = {}) {
  const open = (f.bills || []).filter(b => b.left > 0);
  const toPay = round(open.reduce((s, b) => s + b.left, 0));
  const late = open.filter(b => b.status === 'atrasada').length;
  switch (tab) {
    case 'inicio':
      if (!f.hasAccount) return { text: `Investido ${brl(f.invested)}. Pergunte o que quiser na barra aqui embaixo.`, mood: 'calma' };
      {
        const missing = (f.plan?.rows || []).filter(r => r.planned > 0 && r.actual < r.planned - 0.004);
        const hello = `${greeting()}${f.name ? `, ${f.name}` : ''}.`;
        const prev = `Pelo previsto, ${monthName(f.month, false)} fecha em ${brl(f.projected)}`;
        const miss = missing.length ? `, e falta aportar ${brl(missing[0].planned - missing[0].actual)} no ${missing[0].name}` : '';
        const hasBadges = Object.keys(badges(f)).length > 0;
        return {
          text: `${hello} ${prev}${miss}.${open.length && !miss ? ` Faltam ${brl(toPay)} em contas.` : ''}${hasBadges ? '\nToque num selo roxo que eu explico ou resolvo.' : ''}`,
          mood: f.projected < 0 || late ? 'alerta' : 'calma'
        };
      }
    case 'conta':
    case 'saques': {
      if (!f.hasAccount) return null;
      const next = (f.incomes || []).find(i => i.date > f.today);
      return {
        text: `Saldo ${brl(f.balance)}.${next ? ` Próxima entrada: ${next.label || 'entrada'} ${brl(next.amount)} em ${dayLabel(next.date)}.` : ''}`,
        mood: 'calma'
      };
    }
    case 'gastos':
      if (!open.length) return (f.bills || []).length ? { text: 'Todas as contas do mês estão pagas.', mood: 'feliz' } : null;
      return {
        text: `Faltam ${brl(toPay)} em ${plural(open.length, 'conta', 'contas')}${late ? `, ${plural(late, 'atrasada', 'atrasadas')}` : ''}. Diga "paguei a …" que eu marco.`,
        mood: late ? 'alerta' : 'calma'
      };
    case 'aportes': {
      if (!f.hasAccount) return null;
      const r = respond({ type: 'capacidade' }, f);
      return { text: r.text, mood: r.mood };
    }
    case 'investimentos':
    case 'acoes':
    case 'bucket':
    case 'carteira':
      return { text: `Investido ${brl(f.invested)}.${f.plan?.missing > 0 ? ` Falta ${brl(f.plan.missing)} do plano deste mês.` : ''}`, mood: 'calma' };
    case 'plano':
      return f.plan?.monthly ? { text: `Plano de ${brl(f.plan.monthly)}: ${splitText(planSplit(f.buckets, f.plan.monthly))}.`, mood: 'calma' } : null;
    default:
      return null;
  }
}

const greeting = (h = new Date().getHours()) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');

// O resumo que vai para a IA (só quando a pergunta não tem resposta pronta).
// Só números já calculados pelo app; nada de histórico completo nem nomes de pessoas além
// dos nomes das contas da planilha.
export function aiContext(f = {}, tab = '') {
  const cap = f.hasAccount ? aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct }) : null;
  return {
    hoje: f.today,
    tela_aberta: tab,
    conta_corrente: f.hasAccount
      ? {
          saldo_hoje: f.balance,
          previsto_fim_do_mes: f.projected,
          entradas_que_faltam: (f.incomes || []).filter(i => i.date > f.today).map(i => ({ data: i.date, valor: i.amount, tipo: i.label })),
          colchao: cap.cushion,
          da_para_aportar_ate: cap.max
        }
      : null,
    contas_do_mes: (f.bills || []).map(b => ({ nome: b.name, vence_dia: b.due, valor: b.value, falta: b.left, situacao: b.status })),
    gastos_por_categoria: (f.categories || []).map(c => ({ categoria: c.label, valor: c.value })),
    plano_de_aporte: f.plan
      ? {
          valor_mensal: f.plan.monthly,
          aportado_no_mes: f.plan.actual,
          falta: f.plan.missing,
          partes: (f.plan.rows || []).map(r => ({ nome: r.name, pct: r.percentage, plano: r.planned, feito: r.actual }))
        }
      : null,
    investimentos: {
      total: f.invested,
      buckets: (f.buckets || []).filter(b => b.kind !== 'account').map(b => ({ nome: b.name, saldo: b.balance, pct_no_plano: Number(b.percentage) || 0 }))
    },
    regras: { colchao_pct: f.keepPct, colchao_minimo: f.keepMin }
  };
}

// Selos roxos nos cards. Cada um é uma pergunta pronta que a Cifra responde sem IA.
// Devolve { [chave]: { text, ask } } só para o que merece atenção.
export function badges(f = {}) {
  const out = {};
  if (!f) return out;
  if (f.hasAccount && f.projected < 0) out.previsto = { text: 'Cifra: por quê?', ask: 'quanto sobra no fim do mês?' };
  const gain = round((f.buckets || []).reduce((s, b) => s + (Number(b.gain) || 0), 0));
  if (gain < -0.004) out.rendimento = { text: 'Cifra: por que negativo?', ask: 'por que o rendimento está negativo?' };
  const missing = (f.plan?.rows || []).filter(r => r.planned > 0 && r.actual < r.planned - 0.004);
  const cap = f.hasAccount ? aporteCapacity({ projected: f.projected, keepPct: f.keepPct, keepMin: f.keepMin, accountPct: f.accountPct }) : null;
  const later = cap && cap.max <= 0;
  if (missing.length) {
    const first = missing[0];
    out['aporte-mes'] = {
      text: later ? `Cifra: ${first.name} fica para o próximo mês` : `Cifra: falta ${first.name} ${brl(first.planned - first.actual)}`,
      ask: 'quanto dá para aportar?'
    };
    for (const r of missing)
      out[`aporte-${r.id}`] = { text: later ? 'Cifra: fica para o próximo mês' : `Cifra: falta ${brl(r.planned - r.actual)}`, ask: 'quanto dá para aportar?' };
  }
  for (const b of f.buckets || [])
    if (b.kind !== 'account' && Number(b.percentage) > 0 && b.share != null && b.share - b.percentage >= 15)
      out[b.id] = { text: `Cifra: ${pctLabel(b.share)} da carteira, plano ${pctLabel(b.percentage)}`, ask: `por que ${b.name} está acima do plano?` };
  const open = (f.bills || []).filter(b => b.left > 0);
  if (open.length > 1) {
    const big = [...open].sort((a, b) => b.left - a.left)[0];
    out[big.key] = { text: 'Cifra: maior conta em aberto', ask: 'o que vence?' };
  }
  return out;
}
