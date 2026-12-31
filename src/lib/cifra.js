// Cifra: o assistente do app. Funções puras, sem IA.
//
// Regra principal: o Cifra NUNCA faz conta própria. Todo número vem das funções que o app
// já usa nas telas (projectedEnd, aporteCapacity, simulateAporte, contributionPlan...),
// montadas em `facts` pelo hook useCifra. Aqui só se lê a frase, escolhe a resposta
// pronta e prepara as ações (que só gravam depois do Confirmar).
//
// O que não for reconhecido vira { type: 'ia' }: só aí, e se a IA estiver ligada, a
// pergunta vai para a IA (ver services/cifraAI.js).
import { aporteCapacity, simulateAporte } from './aporte';
import { PAY_RULES, salaryDate } from './account';
import { brl, pct as pctLabel, rebalanceForEdit, round } from './finance';
import { nameKey } from './text';
import { parseQuadro, quadroAnswer } from './cifraViva';
import { EXTRA_TYPES, extraAnswer, parseExtra } from './cifraExtras';
import { corrigirFrase } from './cifraFuzzy';
import { COMANDOS } from '../../electron/cifraComandos.js';
import { parseApp } from './cifraApp';

const diasAntes = (dateKey, n) => {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
import { APP_TYPES, appAnswer, metades } from './cifraAppRespostas';

export { COMANDOS };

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

// "10 mil", "100k", "1 milhão", "500.000" → valor da meta.
export function parseTarget(text) {
  const t = nameKey(text);
  const m = /(\d+(?:[.,]\d+)?)\s*(mil|k|milhao|milhoes|mi)\b/.exec(t);
  if (m) return round(Number(m[1].replace(',', '.')) * (m[2] === 'mil' || m[2] === 'k' ? 1000 : 1e6));
  if (/\bum milhao\b|\bmilhao\b/.test(t)) return 1e6;
  return parseAmount(text);
}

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

// ---------- Lançamentos (aporte, depósito, saque, transferência, provento) ----------
const V_APORTE = /\b(aportei|aportar|aporte|aporto|aporta|guardei|guardar|guarda|apliquei|aplicar|investi|investir|coloquei|botei|pus)\b/;
const V_DEPOSITO = /\b(depositei|depositar|deposito|deposita|entrou|entraram|caiu|cairam|recebi|ganhei)\b/;
const V_SAQUE = /\b(saquei|sacar|saque|resgatei|resgatar|resgate|tirei|tirar|retirei|retirar)\b/;
const V_TRANSF = /\b(transferi|transferir|transfere|passei|movi|mandei)\b/;
const isConta = w => /\b(conta( corrente)?|caixa|banco)\b/.test(w);

// Bucket citado num pedaço da frase (nome inteiro ou palavra de 4+ letras do nome).
function bucketEm(pedaco, facts) {
  const lista = (facts.buckets || []).filter(b => b.kind !== 'account');
  return findByName(lista, pedaco) || null;
}

export function parseMovimento(text, t, amount, facts = {}) {
  if (!amount) return null;
  // Pergunta não é lançamento: "quanto fico se resgatar 500?", "devo aportar 200 no tesouro?".
  if (/\?\s*$/.test(text) || /^(quanto|qual|quais|como|onde|quando|por que|porque|devo|deveria|vale|compensa|se|e se|posso|consigo|da pra|da para)\b/.test(t))
    return null;
  // Provento: "recebi 12,50 de MXRF11", "caiu 30 de dividendo do itsa4".
  const ativo = (facts.stocks || []).find(s => s.ticker && new RegExp(`\\b${nameKey(s.ticker)}\\b`).test(t));
  if (ativo && (V_DEPOSITO.test(t) || /\b(provento|proventos|dividendo|dividendos|rendimento|jcp)\b/.test(t)))
    return { type: 'provento', stockId: ativo.id, amount };
  // Transferência: "transferi 100 do cofrinho para a conta", "passei 100 do cofrinho pro tesouro".
  const tr = /\b(?:do|da|de)\s+(.+?)\s+(?:para|pra|pro|p\/)\s+(?:a |o )?(.+)$/.exec(t);
  if (V_TRANSF.test(t) && tr) {
    const de = isConta(tr[1]) ? 'conta' : bucketEm(tr[1], facts)?.id || null;
    const para = isConta(tr[2]) ? 'conta' : bucketEm(tr[2], facts)?.id || null;
    return { type: 'transferir', amount, de, para };
  }
  // Saque: "saquei 200 do cofrinho", "resgatei 200 do tesouro".
  if (V_SAQUE.test(t)) {
    const b = bucketEm(t, facts);
    if (b || !isConta(t)) return { type: 'saque', amount, bucketId: b?.id || null };
  }
  // Aporte: "aportei 86 no cofrinho", "coloquei 50 na reserva", "aporte de 86 no Tesouro".
  // (não confunde com "aporte mensal de 800" = plano, que já foi lido antes)
  if (V_APORTE.test(t) && !/\b(mensal|por mes|todo mes|meta de aporte|plano)\b/.test(t)) {
    if (isConta(t) && !bucketEm(t, facts)) return { type: 'deposito', amount, note: '' };
    return { type: 'aporte', amount, bucketId: bucketEm(t, facts)?.id || null };
  }
  // Depósito na conta: "depositei 100 na conta", "entrou 100 na conta", "recebi 100 de pix".
  if (
    V_DEPOSITO.test(t) &&
    (isConta(t) ||
      /\b(pix|transferencia|reembolso|presente|venda|hora extra|horas extras|bonus|bonificacao|freela|comissao|gorjeta)\b/.test(t) ||
      /^(depositei|deposito)\b/.test(t))
  ) {
    const tipo = /\bpix\b/.test(t)
      ? 'Pix recebido'
      : /reembolso/.test(t)
        ? 'Reembolso'
        : /presente/.test(t)
          ? 'Presente'
          : /venda|vendi/.test(t)
            ? 'Venda de algo'
            : 'Outro';
    const extra = /(hora extra|horas extras|bonus|bonificacao|freela|comissao|gorjeta)/.exec(t);
    return {
      type: 'deposito',
      amount,
      category: tipo,
      ...(extra ? { note: extra[1] === 'horas extras' ? 'Hora extra' : extra[1][0].toUpperCase() + extra[1].slice(1) } : {})
    };
  }
  return null;
}

// Lê a frase e diz o que a pessoa quer. `facts` só é usado para achar nomes (contas, buckets).
// Não entendeu? Tenta de novo com os erros de digitação corrigidos e os números por extenso em
// algarismos; se assim entender, marca `corrigido` (a resposta mostra "Entendi: ...").
export function parseIntent(input, facts = {}) {
  const i = parseIntentBase(input, facts);
  if (i.type !== 'ia') return i;
  const fix = corrigirFrase(input, facts);
  if (!fix.trocas.length) return i;
  const j = parseIntentBase(fix.texto, facts);
  return j.type === 'ia' || j.type === 'vazio' ? i : { ...j, corrigido: fix.texto, trocas: fix.trocas };
}

function parseIntentBase(input, facts = {}) {
  const text = String(input || '').trim();
  const t = nameKey(text);
  if (!t) return { type: 'vazio' };
  const amount = parseAmount(text);
  const buckets = (facts.buckets || []).filter(b => b.kind !== 'account' || Number(b.percentage) > 0);

  if (/^(ajuda|socorro|o que voce (faz|sabe fazer)|como (voce )?funciona|oi|ola|bom dia|boa tarde|boa noite)\b/.test(t)) return { type: 'ajuda' };

  // Quadro com gráfico na hora, em qualquer tela: "mostra meus gastos por categoria".
  // ("abre gastos" continua indo até a aba.)
  const quadro = parseQuadro(text);
  if (quadro) return { type: 'quadro', kind: quadro };

  // O app inteiro (lib/cifraApp.js): todas as telas, perguntas com número pronto e ações novas.
  // Vem antes dos leitores antigos, que liam algumas dessas frases errado.
  const app = parseApp(text, facts);
  if (app) return app;

  // Navegar: "abre gastos", "ir para aportes".
  const nav = /^(abre|abrir|abra|ir para|ir pra|vai para|vai pra|mostra|mostrar|leva para|leva pra)\s+(a |o |as |os |tela |aba )*(.+)$/.exec(t);
  if (nav) {
    const target = SCREENS.find(([, words]) => words.some(w => nav[3].startsWith(w)));
    if (target) return { type: 'abrir', tab: target[0] };
  }

  // Versão do app: "tem versão nova?", "atualiza o app", "qual a versão do app?".
  if (/\b(versao|atualizacao|atualizar|atualiza|atualize|update)\b/.test(t) && !/\b(saldo|cotac|taxa|selic|cdi|ipca)/.test(t))
    return { type: /\b(atualiza|atualizar|atualize|instala|instalar)\b/.test(t) && !/\?$/.test(text) ? 'versao-atualizar' : 'versao' };

  // Dia do salário e do vale: "meu salário cai dia 28", "não é pra entrar dia 30, só dia 28",
  // "este mês caiu sábado", "salário no último dia do mês", "o vale cai dia 20".
  const sal = parseSalary(t, facts);
  if (sal) return sal;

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

  // "aporte mensal de 800", "plano de 700" (sem verbo de mudar).
  if (amount && /^(o )?(aporte mensal|plano( mensal)?( de aporte)?|meta de aporte)\s+(de|para|pra|=)\s/.test(t))
    return { type: 'plano-valor', monthly: amount };
  // Simular: "e se eu aportar 300?", "simula um aporte de 200".
  if (amount && /(e se (eu )?aport|simula|se eu aport|posso aportar \d|da (pra|para) aportar \d|consigo aportar \d)/.test(t))
    return { type: 'simular', value: amount };
  if (/quanto (eu )?(posso|da pra|da para|consigo|devo|vou poder) aportar|quanto (da|sobra) (pra|para) aportar|da (pra|para) aportar/.test(t))
    return { type: 'capacidade' };

  // Lançamentos nos buckets e na conta (mesmas funções das telas; sempre com Confirmar):
  // "recebi 12,50 de MXRF11", "transferi 100 do cofrinho para a conta", "saquei 200 do cofrinho",
  // "aportei 86 no cofrinho", "depositei 100 na conta".
  const mov = parseMovimento(text, t, amount, facts);
  if (mov) return mov;

  // Pagar conta: "paguei a faculdade", "marca a internet como paga".
  if (/\b(paguei|pagar|pague|paga|quitei|quitar)\b/.test(t)) {
    const open = (facts.bills || []).filter(b => b.left > 0);
    const bill = findByName(open, text);
    if (bill) return { type: 'pagar', key: bill.key, amount: amount && amount < bill.left ? amount : null };
  }
  // Gasto: "gastei 20 no uber", "comprei um lanche de 15".
  // Também "uber 20" / "20 de ifood": frase curta só com valor e algo que é gasto.
  const curtaGasto = amount && t.split(' ').length <= 4 && guessExpenseCategory(text) !== 'outros' && !/\?\s*$/.test(text);
  if (curtaGasto || (amount && /\b(gastei|comprei|paguei|gasto|saiu|torrei|lanca|lancar|lance|anota|anotar|anote)\b/.test(t))) {
    const after = /(?:\b(?:no|na|nos|nas|em|com|de|do|da|pro|pra)\s+)([^\d]+?)\s*$/.exec(text.replace(/r\$\s*/gi, ''));
    const before = /\b(?:comprei|gastei)\s+(?:um|uma|uns|umas)?\s*([^\d]+?)\s+(?:de|por)\s+(?:r\$\s*)?\d/i.exec(text);
    const raw = (after?.[1] || before?.[1] || '')
      .replace(/^(um|uma|o|a)\s+/i, '')
      .replace(/\s*\b(ontem|anteontem|hoje)\b\s*$/i, '')
      .trim();
    const note = raw ? raw[0].toUpperCase() + raw.slice(1, 60) : '';
    // "ontem" / "anteontem": o gasto entra no dia certo (o rendimento e o extrato dependem da data).
    const back = /\banteontem\b/.test(t) ? 2 : /\bontem\b/.test(t) ? 1 : 0;
    const date = back && facts.today ? diasAntes(facts.today, back) : null;
    return { type: 'gasto', amount, note, category: guessExpenseCategory(`${text} ${note}`), ...(date ? { date } : {}) };
  }

  // Temas comemorativos e funções novas: presente, "dá para comprar?", crescimento, metas do ano,
  // resumo do mês, proventos, renda passiva e reserva (lib/cifraExtras.js).
  const extra = parseExtra(t, amount);
  if (extra) return extra;

  // Explicações de selos dos cards (respostas prontas, mesmo com "por que").
  if (/rendimento.*negativ|por que.*(perdendo|caiu|negativo)/.test(t)) return { type: 'rendimento' };
  if (/(acima|abaixo|fora|longe) do plano|desbalanc|da carteira.*plano/.test(t)) {
    const bucket = findByName(buckets, text);
    return { type: 'desbalanceio', bucketId: bucket?.id || null };
  }

  // Líquido, ganho real, metas e conferência com o banco (respostas prontas, sem IA).
  const netBuckets = (facts.net?.items || []).filter(x => x.kind !== 'account');
  if (/(confer|bate|bater|batendo).*(banco|extrato)|(banco|extrato).*(confer|bate|bater)|conferencia/.test(t)) {
    const b = findByName(netBuckets, text);
    return { type: 'conferir', bucketId: b?.id || null };
  }
  if (/(ganho real|inflacao|ipca|rendi de verdade|de verdade|acima da inflacao|poder de compra)/.test(t)) {
    const b = findByName(netBuckets, text);
    return { type: 'real', bucketId: b?.id || null };
  }
  if (/(liquido|imposto|\bir\b|iof|se (eu )?(resgat|sac|tir)\w* tudo|quanto (eu )?(recebo|levo|fico) se (eu )?(sac|resgat|tir))/.test(t)) {
    const b = findByName(netBuckets, text);
    return { type: 'liquido', bucketId: b?.id || null };
  }
  if (
    /(quando (eu )?(chego|vou chegar|atinjo|vou atingir|bato|vou bater|alcanco|vou ter)|\bmetas?\b|\bmilhao\b|\d+\s*(mil|k)\b)/.test(t) &&
    !/(meta de aporte|plano)/.test(t)
  )
    return { type: 'metas', target: /\d|milhao/.test(t) ? parseTarget(text) : null };

  // Pergunta de opinião ou "e se..." complexo: a resposta pronta não basta, vai para a IA.
  if (
    /(vale a pena|compensa|devo |deveria|por que|porque|melhor (opcao|jeito|forma)|o que voce acha|me ajuda a|estrategia|se eu (cancel|cort|tir|vend|compr|parar|antecip|troc))/.test(
      t
    ) ||
    t.split(' ').length > 14
  )
    return { type: 'ia' };
  if (/\b(saldo|quanto (eu )?tenho (na|em) conta|quanto tem na conta|quanto (ha |tem )?na conta|quanto (eu )?tenho agora)\b/.test(t)) return { type: 'saldo' };
  if (/(sobra|fim do mes|final do mes|previsto|fecho o mes|termino o mes|vai sobrar|vou terminar)/.test(t)) return { type: 'previsto' };
  if (/(vence|vencimento|falta pagar|contas (do mes|abertas|em aberto|pendentes)|(tenho|preciso) (que |de )?pagar|atrasad|o que (eu )?pago)/.test(t))
    return { type: 'vencimentos' };
  if (/(ja aportei|quanto aportei|falta aportar|plano do mes|aportes do mes|como (estao|esta) (os |o )?aportes?)/.test(t)) return { type: 'aportes' };
  if (/(patrimonio|investido|quanto (eu )?tenho (investido|aplicado)|carteira)/.test(t)) return { type: 'patrimonio' };
  if (/(onde (eu )?(mais )?gast|maior(es)? gasto|gastos por categoria|com o que (eu )?(mais )?gasto|categoria)/.test(t)) return { type: 'categorias' };
  if (/(salario|quando (eu )?recebo|proxima entrada|quando (cai|entra) o vale)/.test(t)) return { type: 'entradas' };

  return { type: 'ia' };
}

// ---------- Versão do app ----------
// `u`: situação do atualizador (services/appUpdate). O hook do Cifra procura de novo antes
// de responder, então "nenhuma versão nova" é de agora.
function versionAnswer(intent, u) {
  if (!u?.desktop) return { text: 'Atualização automática só existe no app instalado no computador.', mood: 'calma' };
  if (u.status === 'ready')
    return {
      text: `Tem a versão ${u.version} pronta (você está na ${u.current}). Faço o backup completo e atualizo? O app fecha e abre de novo sozinho.`,
      mood: 'alerta',
      action: {
        kind: 'atualizar',
        label: `Atualizar para a versão ${u.version}`,
        details: ['Antes de instalar, grava um backup completo dos seus dados.', 'O app fecha, atualiza e abre de novo.']
      }
    };
  if (u.status === 'downloading')
    return {
      text: `Achei a versão ${u.version} e estou baixando (${u.progress || 0}%). Quando terminar, aparece o botão "Fazer backup e atualizar" no topo.`,
      mood: 'pensando'
    };
  if (u.status === 'checking') return { text: 'Estou procurando agora. Pergunte de novo em alguns segundos.', mood: 'pensando' };
  if (u.status === 'error')
    return { text: 'Não consegui falar com o GitHub agora (sem internet?). Seus dados estão bem. Tente de novo daqui a pouco.', mood: 'alerta' };
  return {
    text: `Você já está na versão mais nova (${u.current}). Procuro de novo sozinho ao abrir o app, a cada hora e quando você volta para a janela.`,
    mood: 'feliz'
  };
}

// ---------- Salário ----------
const MONTH_WORDS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEK_WORDS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const pad2 = n => String(n).padStart(2, '0');
const lastOfMonth = month => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
const weekdayOf = date => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};
const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
};

// Lê pedidos sobre a data do salário ou do vale. null = não é sobre isso.
// `t` já vem sem acento e em minúsculas (nameKey).
export function parseSalary(t, facts = {}) {
  const salaryWord = /\b(salario|pagamento)\b/.test(t);
  const valeWord = /\b(vale|adiantamento)\b/.test(t);
  const moveWord = /\b(cai|caiu|cair|entra|entrou|entrar|vem|veio|chega|chegou|depositam|depositaram)\b/.test(t);
  const days = [...t.matchAll(/\bdia (\d{1,2})\b/g)].map(m => Number(m[1])).filter(n => n >= 1 && n <= 31);
  const weekday = WEEK_WORDS.findIndex(w => new RegExp(`\\b${w}\\b`).test(t));
  const question = /\b(quando|que dia|qual dia|qual a data|que data)\b/.test(t) && !days.length && weekday < 0;
  if (!salaryWord && !valeWord && !(moveWord && (days.length || weekday >= 0))) return null;
  if (valeWord && !salaryWord) {
    if (days.length) return { type: 'vale-dia', day: days[days.length - 1] };
    return null; // "quando cai o vale?" fica com a resposta de entradas
  }
  if (question && salaryWord) return { type: 'salario-quando' };
  if (salaryWord && /\bultimo dia\b/.test(t) && !days.length) return { type: 'salario-regra', payRule: 'ultimo_dia' };
  if (salaryWord && /(\b5 ?[oº°]? ?dia util|\bquinto dia util)/.test(t)) return { type: 'salario-regra', payRule: 'quinto_dia_util' };
  if (salaryWord && /\b(fim|final) do mes\b/.test(t) && !days.length && weekday < 0 && moveWord) return { type: 'salario-regra', payRule: 'fim_mes' };
  if (!days.length && weekday < 0) return null;
  // Mês citado ("em janeiro cai dia 29"); sem mês, é o mês atual.
  const current = facts.month || '';
  const mi = MONTH_WORDS.findIndex(w => new RegExp(`\\b${w}\\b`).test(t));
  let month = current;
  if (mi >= 0 && current) {
    const y = Number(current.slice(0, 4));
    month = `${mi + 1 < Number(current.slice(5, 7)) ? y + 1 : y}-${pad2(mi + 1)}`;
  }
  const always = /\b(sempre|todo mes|todos os meses|todo santo mes)\b/.test(t);
  // "não é dia 30, só dia 28": vale o último dia citado.
  const day = days.length ? days[days.length - 1] : null;
  return { type: always ? 'salario-sempre' : 'salario-data', month, day, weekday: day ? null : weekday };
}

// A data pedida dentro do mês: o dia citado, ou o último <dia da semana> do mês.
function salaryTarget(intent) {
  if (!intent.month) return null;
  const last = lastOfMonth(intent.month);
  if (intent.day) return intent.day > last ? null : `${intent.month}-${pad2(intent.day)}`;
  for (let d = last; d >= last - 6; d--) if (weekdayOf(`${intent.month}-${pad2(d)}`) === intent.weekday) return `${intent.month}-${pad2(d)}`;
  return null;
}
const WEEK_LABEL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const fullDay = date => `${WEEK_LABEL[weekdayOf(date)]} ${dayLabel(date)}`;
const ruleLabel = rule =>
  rule === 'ultimo_dia' ? 'último dia do mês (segunda, sábado ou domingo viram a sexta antes)' : (PAY_RULES[rule] || PAY_RULES.fim_mes).toLowerCase();
const nextMonths = (plan, month, n = 3) =>
  Array.from({ length: n }, (_, i) => {
    const m = addMonths(month, i + 1);
    const sd = salaryDate(m, plan);
    return `${dayLabel(sd.date)}${sd.doubt ? ' (eu pergunto)' : ''}`;
  }).join(', ');
const doubtWhy = sd =>
  sd.reason === 'sexta-feriado'
    ? `o mês termina ${fullDay(sd.last)} e a sexta ${dayLabel(sd.friday)} é feriado`
    : sd.reason === 'sem-banco'
      ? `o mês termina em 31/12, que não tem expediente bancário`
      : `o último dia (${fullDay(sd.last)}) é feriado`;

function salaryAnswer(intent, f) {
  const plan = f.income;
  if (!plan) return { text: 'Ainda estou carregando o seu salário. Tente de novo em um instante.', mood: 'calma' };
  if (!(Number(plan.net) > 0) && intent.type !== 'vale-dia')
    return { text: 'Preencha primeiro o salário em Conta corrente > Salário. Depois eu cuido da data.', mood: 'calma', goTo: 'conta' };
  const month = f.month;
  const undoNote = 'É o mesmo lançamento do mês: muda de data, não conta duas vezes.';
  const manual = f.manualSalary
    ? [
        `Atenção: tem um depósito manual de ${brl(f.manualSalary.amount)} em ${dayLabel(f.manualSalary.date)}. Se ele foi o salário, apague no Extrato para não contar duas vezes.`
      ]
    : [];
  switch (intent.type) {
    case 'salario-quando': {
      const sd = salaryDate(month, plan);
      const net = (f.incomes || []).find(i => i.kind === 'salario')?.amount ?? plan.net;
      const head = `Seu salário (${brl(net)}) de ${monthName(month, false)} cai ${fullDay(sd.date)}${sd.fixed ? ', data trocada só este mês' : ''}. Regra: ${ruleLabel(plan.payRule)}. Próximos: ${nextMonths(plan, month)}.`;
      if (!sd.doubt) return { text: head, mood: 'calma' };
      return {
        text: `Este mês tenho dúvida: ${doubtWhy(sd)}. Pela regra entra ${fullDay(sd.date)}. Confirmo essa data? Se foi outro dia, diga, por exemplo, "este mês caiu dia ${Number(sd.date.slice(8)) - 1}".`,
        mood: 'alerta',
        action: {
          kind: 'salario-data',
          label: `Salário de ${monthName(month, false)}: ${fullDay(sd.date)}`,
          details: [undoNote, ...manual],
          month,
          date: sd.date
        }
      };
    }
    case 'salario-regra': {
      if (plan.payRule === intent.payRule)
        return { text: `Já está assim: ${ruleLabel(intent.payRule)}. Este mês: ${fullDay(salaryDate(month, plan).date)}.`, mood: 'calma' };
      const next = { ...plan, payRule: intent.payRule };
      const sd = salaryDate(month, next);
      return {
        text: `Mudo a regra do salário para ${ruleLabel(intent.payRule)}?`,
        mood: 'alerta',
        action: {
          kind: 'salario-regra',
          label: `Salário: ${PAY_RULES[intent.payRule]}`,
          details: [
            `Este mês: ${fullDay(sd.date)}${sd.fixed ? ' (data trocada só este mês, continua)' : ''}.`,
            `Próximos: ${nextMonths(next, month)}.`,
            intent.payRule === 'ultimo_dia'
              ? 'Sexta feriado, último dia feriado ou 31/12: eu pergunto antes de lançar.'
              : 'Fim de semana ou feriado: entra no dia útil anterior.',
            undoNote,
            ...manual
          ],
          payRule: intent.payRule
        }
      };
    }
    case 'salario-data':
    case 'salario-sempre': {
      const target = salaryTarget(intent);
      if (!target) return { text: `${monthName(intent.month)} não tem esse dia. Diga outro, por exemplo "este mês caiu dia 28".`, mood: 'calma' };
      const now = salaryDate(intent.month, plan);
      const rule = salaryDate(intent.month, { ...plan, payDates: {} });
      const lead =
        intent.type === 'salario-sempre'
          ? `Dia fixo todo mês eu não tenho: as regras são último dia do mês, fim do mês (dia 30) ou 5º dia útil. Posso trocar só ${monthName(intent.month, false)}. `
          : '';
      if (now.date === target) return { text: `${lead}Já está assim: o salário de ${monthName(intent.month, false)} cai ${fullDay(target)}.`, mood: 'calma' };
      const back = target === rule.date;
      return {
        text: `${lead}Mudo só o salário de ${monthName(intent.month, false)} para ${fullDay(target)}? A regra dos outros meses continua igual.`,
        mood: 'alerta',
        action: {
          kind: 'salario-data',
          label: `Só ${monthName(intent.month, false)}: salário em ${fullDay(target)}`,
          details: [
            `Sai de ${dayLabel(now.date)} e passa para ${dayLabel(target)}. ${undoNote}`,
            `Depois segue a regra: ${nextMonths(plan, intent.month, 2)}.`,
            ...(intent.month === month ? manual : [])
          ],
          month: intent.month,
          date: back ? null : target
        }
      };
    }
    case 'vale-dia': {
      if (!plan.hasVale) return { text: 'Você não marcou que recebe vale. Ligue em Conta corrente > Salário.', mood: 'calma', goTo: 'conta' };
      if (Number(plan.valeDay) === intent.day) return { text: `O vale já cai no dia ${intent.day}.`, mood: 'calma' };
      return {
        text: `Mudo o dia do vale de ${plan.valeDay || 15} para ${intent.day}?`,
        mood: 'alerta',
        action: {
          kind: 'vale-dia',
          label: `Vale: todo dia ${intent.day}`,
          details: [
            'Fim de semana ou feriado: entra no dia útil anterior.',
            'Se o vale deste mês já entrou, ele muda para a data nova; se a data nova ainda não chegou, entra nela.'
          ],
          valeDay: intent.day
        }
      };
    }
    default:
      return null;
  }
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthName = (month, cap = true) => {
  const n = MONTHS[Number(String(month || '').slice(5, 7)) - 1] || 'o mês';
  return cap ? n[0].toUpperCase() + n.slice(1) : n;
};
// Vale (dia 15) e pagamento (dia 30) sempre separados, com a sobra de cada data (pedido do Abner).
function metadesTexto(f) {
  const ms = metades(f);
  const parte = m => `${m.half === 15 ? 'vale' : 'pagamento'} ${brl(m.valor)} − contas ${brl(m.contas)} = ${brl(m.sobra)}`;
  const tem = [ms[15], ms[30]].filter(m => m.valor > 0 || m.contas > 0);
  return tem.length ? ` Por data: ${tem.map(parte).join(' · ')}.` : '';
}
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
  'Posso responder na hora, sem IA: saldo, quanto sobra no fim do mês, o que vence, quanto dá para aportar, "e se eu aportar 300?", como estão os aportes, patrimônio, onde você mais gasta, quanto fica líquido se resgatar, ganho real acima da inflação, "quando chego em 10 mil?" e se a caixinha bate com o banco. Também faço, sempre pedindo Confirmar antes: "gastei 20 no uber", "aportei 86 no cofrinho", "depositei 100 na conta", "saquei 200 do tesouro", "transferi 100 do cofrinho para a conta", "recebi 12,50 de MXRF11", "paguei a internet", "muda o plano para 600", "muda o Tesouro para 40%", "meu salário cai no último dia do mês", "este mês o salário cai dia 28" e "o vale cai dia 20". Depois, "desfaz" desfaz o último. Também digo se tem versão nova do app ("tem versão nova?") e atualizo com backup antes ("atualiza o app"). Nas datas comemorativas: "quanto posso gastar no presente?", "dá para comprar um fone de 300?", "quanto meu patrimônio cresceu?" e "revisar minhas metas". E ainda: "resumo do mês", "quanto vou receber de proventos?", "minha renda passiva cobre a meta?" e "como está minha reserva?". Agora também: "quanto sobra do vale?" e "do pagamento?" (cada data separada), "quanto gastei ontem / esta semana / com uber?", "quanto entrou este mês?", "saldo do dia 15", contas fixas, parcelas que faltam, maior conta, orçamento, "onde posso economizar?", "gastei mais que mês passado?", férias ("quanto vou receber de férias?"), divisão do plano em R$, sequência de aportes, colchão, "quanto aportei este ano / em novembro?", quanto tem e rende cada bucket, qual rende mais, "quanto rendi este mês?", cotas, preço médio, DY, "quantas cotas para ganhar 100 por mês?", lucro nos FIIs, saques, mês mais forte, marcos, relatório, retrospectiva, previsto x realizado, projeção, consignado, antecipar parcelas, aposentadoria, "1000 rende mais no tesouro ou no cdb?", imposto de renda (bens e direitos), Selic, CDI, IPCA, último backup e gasto com IA. E faço (com Confirmar): conta nova, fixa ou parcelada ("comprei uma tv de 1200 em 10x"), "a luz veio 180", "a internet vence dia 12", "tira a netflix", "desmarca a internet", "copia as contas para janeiro", "corrige o gasto do uber para 25", "apaga o último gasto", "ajusta o saldo para 1520", "meu salário agora é 2800", "vou tirar férias em março", "comprei 10 cotas de MXRF11 a 9,80", "vendi 5 cotas", "cadastra ITSA4", "muda a taxa do cofrinho para 102% do cdi", "o cofrinho no banco está 1530", "faz o aporte do mês", "muda o colchão para 300", "cria uma meta de 5 mil", "faz um backup", "me chama de Abner", "me lembra de pagar a luz". Na hora, sem perguntar (com Desfazer): tema escuro, esconder valores, zoom, animações, voz e "atualiza as cotações". Para abrir qualquer tela: "abre gastos", "abre o simulador de consignado", "abre o tesouro selic". Para ver um gráfico na hora, em qualquer tela: "mostra meus gastos por categoria", "mostra a evolução do patrimônio", "gráfico dos proventos" e "mostra minha carteira". Calculadora: "quanto rende 1000 em 12 meses a 1%?", "guardando 200 por mês, quando chego em 5 mil?", "quanto guardar por mês para ter 10 mil em 2 anos?", "parcela de 3000 em 10x a 2%" e "o que é CDI?".';

// ---------- Respostas dos lançamentos ----------
const MOV_TYPES = ['aporte', 'deposito', 'saque', 'transferir', 'provento'];
const nomeBucket = (f, id) => (id === 'conta' ? 'Conta corrente' : (f.buckets || []).find(b => b.id === id)?.name || '');
// "Em qual bucket?": opções clicáveis com a frase pronta (nada é gravado até o Confirmar).
const escolherBucket = (f, frase, pergunta) => {
  const lista = (f.buckets || []).filter(b => b.kind !== 'account' && b.kind !== 'stocks');
  return {
    text: lista.length ? pergunta : 'Você ainda não tem buckets. Crie um em Aportes.',
    mood: 'pensando',
    sugestoes: lista.slice(0, 6).map(b => [b.name, frase(b.name)]),
    goTo: lista.length ? undefined : 'aportes'
  };
};

function movimentoAnswer(intent, f) {
  const v = brl(intent.amount);
  const conta = f.hasAccount;
  if (intent.type === 'aporte') {
    if (!intent.bucketId) return escolherBucket(f, n => `aportei ${String(intent.amount).replace('.', ',')} no ${n}`, `Aporte de ${v} em qual bucket?`);
    const b = (f.buckets || []).find(x => x.id === intent.bucketId);
    if (b?.kind === 'stocks')
      return { text: `Compra de FIIs e ações é lançada na tela de Ações (com quantidade e preço). Abro para você?`, mood: 'calma', goTo: 'acoes' };
    return {
      text: 'Lanço este aporte?',
      mood: 'pensando',
      glow: b?.id,
      action: {
        kind: 'aporte',
        label: `Aporte: ${b?.name} · ${v}`,
        details: [conta ? `Sai da conta corrente hoje. Saldo fica ${brl(round((f.balance || 0) - intent.amount))}.` : 'Lançado como aporte avulso de hoje.'],
        bucketId: b?.id,
        amount: intent.amount,
        fromAccount: conta
      }
    };
  }
  if (intent.type === 'deposito') {
    if (!conta) return { text: 'Para lançar depósito eu preciso da conta corrente ativa. Ative em Conta corrente.', mood: 'alerta', goTo: 'conta' };
    return {
      text: 'Lanço este depósito na conta corrente?',
      mood: 'pensando',
      glow: 'conta',
      action: {
        kind: 'deposito',
        label: `Depósito: ${intent.note || intent.category || 'Outro'} · ${v}`,
        details: [`Entra na conta corrente hoje. Saldo fica ${brl(round((f.balance || 0) + intent.amount))}.`],
        amount: intent.amount,
        category: intent.category || 'Outro',
        ...(intent.note ? { note: intent.note } : {})
      }
    };
  }
  if (intent.type === 'saque') {
    if (!intent.bucketId) return escolherBucket(f, n => `saquei ${String(intent.amount).replace('.', ',')} do ${n}`, `Saque de ${v} de qual bucket?`);
    const b = (f.buckets || []).find(x => x.id === intent.bucketId);
    if (b?.kind === 'stocks') return { text: 'Venda de FIIs e ações é lançada na tela de Ações. Abro para você?', mood: 'calma', goTo: 'acoes' };
    if (b?.balance != null && intent.amount > b.balance + 0.005)
      return { text: `${b.name} tem ${brl(b.balance)}: não dá para sacar ${v}.`, mood: 'alerta', glow: b.id };
    return {
      text: 'Lanço este saque?',
      mood: 'pensando',
      glow: b?.id,
      action: {
        kind: 'saque',
        label: `Saque: ${b?.name} · ${v}`,
        details: [conta ? `O dinheiro cai na conta corrente. Saldo fica ${brl(round((f.balance || 0) + intent.amount))}.` : 'Lançado como saque de hoje.'],
        bucketId: b?.id,
        amount: intent.amount,
        toAccount: conta
      }
    };
  }
  if (intent.type === 'transferir') {
    const { de, para } = intent;
    if (!de || !para)
      return {
        text: `Não achei ${!de ? 'de onde sai' : 'para onde vai'} o dinheiro. Diga assim: "transferi ${String(intent.amount).replace('.', ',')} do cofrinho para a conta".`,
        mood: 'pensando'
      };
    if (de === para) return { text: 'A origem e o destino são o mesmo lugar.', mood: 'alerta' };
    if ((de === 'conta' || para === 'conta') && !conta)
      return { text: 'Para mexer na conta corrente eu preciso dela ativa. Ative em Conta corrente.', mood: 'alerta', goTo: 'conta' };
    const origem = (f.buckets || []).find(x => x.id === de);
    if ([origem, (f.buckets || []).find(x => x.id === para)].some(x => x?.kind === 'stocks'))
      return { text: 'FIIs e ações são lançados na tela de Ações (compra e venda).', mood: 'calma', goTo: 'acoes' };
    if (origem?.balance != null && intent.amount > origem.balance + 0.005)
      return { text: `${origem.name} tem ${brl(origem.balance)}: não dá para tirar ${v}.`, mood: 'alerta', glow: origem.id };
    return {
      text: 'Faço esta transferência?',
      mood: 'pensando',
      action: {
        kind: 'transferir',
        label: `${nomeBucket(f, de)} → ${nomeBucket(f, para)} · ${v}`,
        details: [
          de === 'conta'
            ? 'Sai da conta corrente como aporte.'
            : para === 'conta'
              ? 'Sai como resgate e cai na conta corrente.'
              : 'Sai como resgate de um e entra como aporte no outro.'
        ],
        de,
        para,
        amount: intent.amount
      }
    };
  }
  // provento
  const s = (f.stocks || []).find(x => x.id === intent.stockId);
  if (!s?.shares)
    return { text: `Não achei cotas de ${s?.ticker || 'esse ativo'} na carteira. Lance a compra em Ações primeiro.`, mood: 'alerta', goTo: 'acoes' };
  return {
    text: `Registro este provento de ${s.ticker}?`,
    mood: 'pensando',
    action: {
      kind: 'provento',
      label: `Provento: ${s.ticker} · ${v}`,
      details: [
        `${String(s.shares).replace('.', ',')} cotas × ${brl(intent.amount / s.shares)} por cota.`,
        conta ? 'Entra na conta corrente hoje.' : 'Fica registrado no ativo.'
      ],
      stockId: s.id,
      shares: s.shares,
      perShare: intent.amount / s.shares,
      toAccount: conta
    }
  };
}

// Monta a resposta pronta. Devolve { text, mood, action?, goTo? }.
// `action` é uma proposta: { kind, label, details[], ...dados }; só grava no Confirmar.
// Frase corrigida (erro de digitação): a resposta começa dizendo o que foi entendido.
export function respond(intent, f = {}) {
  const r = respondBase(intent, f);
  if (!r || !intent.corrigido) return r;
  return { ...r, text: `Entendi: "${intent.corrigido}". ${r.text}`, corrigido: intent.corrigido };
}

function respondBase(intent, f = {}) {
  if (MOV_TYPES.includes(intent.type)) return movimentoAnswer(intent, f);
  const needsAccount = !f.hasAccount && ['saldo', 'previsto', 'capacidade', 'simular', 'gasto', 'pagar', 'entradas'].includes(intent.type);
  if (needsAccount)
    return { text: 'Para isso eu preciso da conta corrente ativa. Ative em Conta corrente e eu passo a acompanhar o saldo.', mood: 'alerta', goTo: 'conta' };
  if (intent.type === 'versao' || intent.type === 'versao-atualizar') return versionAnswer(intent, f.update);
  if (['salario-quando', 'salario-regra', 'salario-data', 'salario-sempre', 'vale-dia'].includes(intent.type)) {
    if (!f.hasAccount)
      return {
        text: 'Para isso eu preciso da conta corrente ativa. Ative em Conta corrente e eu passo a acompanhar o salário.',
        mood: 'alerta',
        goTo: 'conta'
      };
    return salaryAnswer(intent, f);
  }
  if (EXTRA_TYPES.includes(intent.type)) return extraAnswer(intent, f);
  if (APP_TYPES.includes(intent.type)) return appAnswer(intent, f);
  switch (intent.type) {
    case 'vazio':
      return { text: 'Pode perguntar ou pedir. Ex.: "quanto sobra no fim do mês?"', mood: 'calma' };
    case 'ajuda':
      return { text: HELP_TEXT, mood: 'feliz' };
    case 'abrir':
      return { text: 'Abrindo.', mood: 'calma', goTo: intent.tab };
    case 'quadro':
      return quadroAnswer(intent.kind, f);
    case 'saldo':
      return { text: `Sua conta corrente tem ${brl(f.balance)} hoje.`, mood: f.balance < 0 ? 'alerta' : 'calma' };
    case 'previsto': {
      const toPay = round((f.bills || []).reduce((s, b) => s + Math.max(0, b.left), 0));
      const toCome = round((f.incomes || []).filter(i => i.date > f.today).reduce((s, i) => s + i.amount, 0));
      return {
        text: `Previsto para o fim do mês: ${brl(f.projected)}. É o saldo de hoje (${brl(f.balance)}) + ${brl(toCome)} que ainda entram − ${brl(toPay)} de contas que faltam pagar.${f.projected < 0 ? ' Vai faltar dinheiro: vale rever alguma conta ou adiar um gasto.' : ''}${metadesTexto(f)}`,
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
    case 'liquido':
      return netAnswer(intent, f);
    case 'real':
      return realAnswer(intent, f);
    case 'metas':
      return goalsAnswer(intent, f);
    case 'conferir':
      return checkAnswer(intent, f);
    case 'patrimonio':
      return {
        text: `Investido hoje: ${brl(f.invested)}${f.hasAccount ? `, mais ${brl(f.balance)} na conta corrente` : ''}.${f.net && f.net.tax > 0.004 ? ` Se resgatasse tudo hoje, sairiam ${brl(f.net.tax)} de IR e IOF: líquido ${brl(f.net.net)} no total.` : ''}`,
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
      return {
        text: `Ainda entram: ${next.map(i => `${i.label || 'entrada'} ${brl(i.amount)} em ${dayLabel(i.date)}`).join(' · ')}.${metadesTexto(f)}`,
        mood: 'calma'
      };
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
          details: [
            `Categoria: ${intent.category}`,
            `Sai da conta corrente ${intent.date ? `em ${intent.date.slice(8, 10)}/${intent.date.slice(5, 7)}` : 'hoje'}. Saldo fica ${brl(after)}.`
          ],
          amount: intent.amount,
          note,
          category: intent.category,
          ...(intent.date ? { date: intent.date } : {})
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
  // Mês de férias (lib/ferias.js): lembra de separar o dinheiro das contas do mês descoberto.
  const mes = m => monthName(m, false);
  for (const r of f.ferias || []) {
    const go = `ferias/${r.vacation}`;
    if (r.kind === 'antes')
      out.push({ tone: 'info', text: `Férias em ${plural(r.days, 'dia', 'dias')}: separe ${brl(r.separar)} para ${r.holes.map(mes).join(' e ')}`, goTo: go });
    if (r.kind === 'caiu')
      out.unshift({ tone: 'warn', text: `Mês de férias: separe ${brl(r.separar)} para as contas de ${r.holes.map(mes).join(' e ')}`, goTo: go });
    if (r.kind === 'descoberto') out.unshift({ tone: 'warn', text: `${monthName(r.month)} vem menor (férias): use os ${brl(r.separar)} separados`, goTo: go });
    if (r.kind === '13') out.push({ tone: 'info', text: `Sem 1ª parcela do 13º em novembro: ${brl(r.decimo)} já vieram nas férias`, goTo: go });
  }
  const doubt = salaryDoubt(f);
  if (doubt) out.unshift({ tone: 'warn', text: `Salário de ${monthName(f.month, false)}: confirma a data?`, goTo: 'conta', say: 'quando cai meu salário?' });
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

// Mês duvidoso (regra "último dia"): o Cifra pergunta a partir de 3 dias antes da data.
export function salaryDoubt(f = {}) {
  if (!f.hasAccount || !f.income || !f.today || !f.month) return null;
  const sal = (f.incomes || []).find(i => i.kind === 'salario');
  if (!sal?.doubt || sal.fixed) return null;
  const [y, m, d] = sal.date.split('-').map(Number);
  const [ty, tm, td] = f.today.split('-').map(Number);
  const days = Math.round((new Date(y, m - 1, d) - new Date(ty, tm - 1, td)) / 86400000);
  return days <= 3 && days >= -3 ? sal : null;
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
        return {
          text: `${hello} ${prev}${miss}.${open.length && !miss ? ` Faltam ${brl(toPay)} em contas.` : ''}`,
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
    case 'ferias': {
      const r = (f.ferias || [])[0];
      return r?.separar != null
        ? {
            text: `Das férias, separe ${brl(r.separar)} para as contas dos meses em que o salário vem menor. Edite qualquer valor quando o holerite chegar.`,
            mood: 'calma'
          }
        : { text: 'Marque as opções das suas férias que eu calculo quanto guardar para as contas.', mood: 'calma' };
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
    // Sempre vai no pedido (é pequeno). As outras seções vão só se tiverem a ver com a pergunta.
    visao_geral: {
      saldo_conta: f.hasAccount ? f.balance : null,
      previsto_fim_do_mes: f.hasAccount ? f.projected : null,
      investido_total: f.invested,
      aporte_mensal_do_plano: f.plan?.monthly ?? null,
      cdi_aa: f.cdi || null,
      rendimento_liquido_medio_carteira_aa: f.goals?.netRate ?? null
    },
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
    se_resgatar_tudo_hoje: f.net
      ? {
          bruto: f.net.gross,
          imposto_ir_iof: f.net.tax,
          liquido: f.net.net,
          por_investimento: (f.net.items || [])
            .filter(x => x.kind !== 'account')
            .map(x => ({
              nome: x.name,
              bruto: x.gross,
              iof: x.iof,
              ir: x.ir,
              liquido: x.net,
              ganho_real_apos_ipca: x.real,
              proxima_queda_de_imposto: x.nextDrop
            }))
        }
      : null,
    ipca_12_meses: f.ipca12m || null,
    metas: f.goals
      ? {
          // As datas usam `rate` (bruta ou líquida, conforme a base escolhida no painel de metas).
          base: f.goals.basis,
          patrimonio_da_meta: f.goals.current,
          taxa_usada_aa: f.goals.rate,
          taxa_liquida_aa: f.goals.netRate,
          aporte_mensal_investido: f.goals.monthly,
          linhas: (f.goals.rows || []).map(r => ({ meta: r.target, falta: r.missing, atingida: r.reached, previsao: r.date ? toMonthKey(r.date) : null }))
        }
      : null,
    regras: { colchao_pct: f.keepPct, colchao_minimo: f.keepMin }
  };
}

// Selos roxos nos cards. Cada um é uma pergunta pronta que o Cifra responde sem IA.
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

// ---- Líquido, ganho real, metas e conferência com o banco --------------------------------
// Números de facts.net / facts.goals (useCifra), que vêm de lib/tax, lib/goals e lib/bankCheck.
const toMonthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthYear = d => (d ? `${MONTH_SHORT[d.getMonth()]}/${d.getFullYear()}` : '');
const bigLabel = v => (v >= 1e6 ? `${String(v / 1e6).replace('.', ',')} milhão` : v >= 1000 ? `${String(v / 1000).replace('.', ',')} mil` : brl(v));
const taxed = f => (f.net?.items || []).filter(x => x.mode !== 'none' && x.gross > 0.004);
const pick = (intent, f) => (intent.bucketId ? (f.net?.items || []).find(x => x.id === intent.bucketId) : null);
const dropText = d =>
  d
    ? ` ${d.kind === 'iof' ? 'O IOF zera' : `O IR cai de ${String(d.from).replace('.', ',')}% para ${String(d.to).replace('.', ',')}%`} em ${dayLabel(d.date)} (daqui a ${plural(d.inDays, 'dia', 'dias')}): esperar economiza ${brl(d.saving)}.`
    : '';

function netAnswer(intent, f) {
  if (!f.net) return { text: 'Ainda estou carregando os investimentos.', mood: 'calma' };
  const one = pick(intent, f);
  if (one) {
    if (one.mode === 'none') return { text: `${one.name} não tem IR cadastrado no resgate: líquido = bruto, ${brl(one.gross)}.`, mood: 'calma', glow: one.id };
    if (one.mode === 'exempt') return { text: `${one.name} é isento de IR: se resgatar hoje, recebe ${brl(one.net)}.`, mood: 'calma', glow: one.id };
    return {
      text: `Se resgatar ${one.name} hoje: bruto ${brl(one.gross)}, IOF −${brl(one.iof)}, IR −${brl(one.ir)}, líquido ${brl(one.net)}. Rendimento líquido: ${brl(one.netGain)}.${dropText(one.nextDrop)}`,
      mood: 'calma',
      glow: one.id,
      goTo: `bucket/${one.id}`
    };
  }
  const list = taxed(f);
  if (!list.length) return { text: `Nenhum investimento seu tem imposto no resgate. Patrimônio líquido: ${brl(f.net.net)}.`, mood: 'feliz' };
  const drops = list.filter(x => x.nextDrop).sort((a, b) => a.nextDrop.inDays - b.nextDrop.inDays);
  const parts = list.map(x => `${x.name} ${brl(x.net)}${x.iof + x.ir > 0.004 ? ` (−${brl(round(x.iof + x.ir))})` : ''}`).join(' · ');
  return {
    text: `Se resgatasse tudo hoje: bruto ${brl(f.net.gross)}, imposto −${brl(f.net.tax)}, líquido ${brl(f.net.net)}. Por investimento: ${parts}.${drops[0] ? ` No ${drops[0].name}:${dropText(drops[0].nextDrop)}` : ''}`,
    mood: 'calma'
  };
}

function realAnswer(intent, f) {
  const list = (f.net?.items || []).filter(x => x.real != null);
  if (!list.length) return { text: 'Ainda não há aportes em renda fixa para comparar com a inflação.', mood: 'calma' };
  const one = pick(intent, f);
  const ipca = f.ipca12m ? ` (IPCA dos últimos 12 meses: ${String(f.ipca12m).replace('.', ',')}%)` : '';
  const est = (one ? one.estimated : list.some(x => x.estimated)) ? ' Os meses que o IBGE ainda não publicou usam a média dos últimos 12.' : '';
  if (one && one.real != null)
    return {
      text: `${one.name}: rendeu ${brl(one.netGain)} líquido; a inflação no período foi ${brl(one.inflation)}. Ganho real: ${one.real >= 0 ? '' : '−'}${brl(Math.abs(one.real))}${ipca}.${est}`,
      mood: one.real >= 0 ? 'feliz' : 'alerta',
      glow: one.id
    };
  const real = round(list.reduce((s, x) => s + x.real, 0));
  const infl = round(list.reduce((s, x) => s + x.inflation, 0));
  const gain = round(list.reduce((s, x) => s + x.netGain, 0));
  return {
    text: `Na renda fixa você rendeu ${brl(gain)} líquido; só para acompanhar a inflação precisaria de ${brl(infl)}. Ganho real: ${real >= 0 ? '' : '−'}${brl(Math.abs(real))}${ipca}. ${list.map(x => `${x.name} ${x.real >= 0 ? '+' : '−'}${brl(Math.abs(x.real))}`).join(' · ')}.${est}`,
    mood: real >= 0 ? 'feliz' : 'alerta'
  };
}

function goalsAnswer(intent, f) {
  const g = f.goals;
  if (!g?.rows?.length) return { text: 'Ainda estou carregando as metas.', mood: 'calma' };
  // Mesmo patrimônio do painel de metas: bruto ou líquido, conforme a escolha de lá.
  const liq = g.basis !== 'bruto';
  const now = g.current ?? f.net?.net ?? 0;
  const tag = liq ? ' líquidos' : '';
  const row = intent.target ? g.rows.find(r => r.target === intent.target) || g.rows.find(r => r.target >= intent.target) : g.rows.find(r => !r.reached);
  if (!row) return { text: `Você já passou de todas as metas do painel: ${brl(now)}${tag}. 🎉`, mood: 'feliz', goTo: 'carteira/metas' };
  const label = bigLabel(row.target);
  if (row.reached) return { text: `Você já chegou em ${label}: tem ${brl(now)}${tag} hoje. 🎉`, mood: 'feliz', goTo: 'carteira/metas' };
  if (!row.date)
    return {
      text: `Faltam ${brl(row.missing)} para ${label}. Com o plano atual (${brl(g.monthly)}/mês) não dá para prever a data.`,
      mood: 'alerta',
      goTo: 'carteira/metas'
    };
  return {
    text: `Para ${label} faltam ${brl(row.missing)} (você tem ${brl(now)}${tag}, ${Math.round(row.progress)}%). Aportando ${brl(g.monthly)}/mês a ${String(g.rate ?? g.netRate).replace('.', ',')}% a.a.${liq ? ' líquido' : ' bruto'}, chega em ${monthYear(row.date)}${row.dateReal && row.dateReal - row.date > 0 ? `; em dinheiro de hoje (descontando a inflação), em ${monthYear(row.dateReal)}` : ''}.`,
    mood: 'calma',
    goTo: 'carteira/metas'
  };
}

function checkAnswer(intent, f) {
  const list = (f.net?.items || []).filter(x => x.kind !== 'stocks');
  const one = pick(intent, f);
  const say = x =>
    x.check
      ? `${x.name}: conferido em ${dayLabel(x.check.date)}${x.check.status === 'ok' ? ', bateu' : `, diferença de ${brl(Math.abs(x.check.diff))}`}`
      : `${x.name}: ainda não conferido`;
  if (one)
    return {
      text: `${say(one)}. Para conferir de novo, digite o saldo do extrato em "Conferir com o banco".`,
      mood: 'calma',
      goTo: `bucket/${one.id}`,
      glow: one.id
    };
  const never = list.filter(x => !x.check);
  return {
    text: `${list.map(say).join(' · ')}.${never.length ? ' Em Investimentos > "Conferir com o banco" você digita os saldos do extrato de uma vez e eu mostro a diferença.' : ''}`,
    mood: never.length ? 'alerta' : 'calma',
    goTo: 'investimentos'
  };
}
