// Triagem do Cifra: decide, sem gastar nada, qual pergunta precisa da IA.
//
// Níveis (do mais barato para o mais caro):
//   1. pronta    → o leitor de frases (lib/cifra.js) reconheceu: resposta do app, grátis.
//   2. calculo   → conta com os números da própria frase ("quanto rende 1000 em 12 meses a 1%?")
//                  ou um termo do glossário ("o que é CDI?"): calculadora do app, grátis.
//   3. sugestao  → pergunta curta/confusa sem cara de análise: mostra as perguntas prontas mais
//                  parecidas e um botão "Perguntar à IA". Só gasta se a pessoa clicar.
//   4. ia        → opinião, estratégia, comparação de cenários. Esforço 'alto' para análise,
//                  'medio' para dúvida livre mais simples (mesmo modelo, mesma qualidade de base).
import { aporteParaMeta, anualParaMensal, jurosCompostos, mesesAteMeta, parcela } from '../../electron/cifraCalc.js';
import { brl, round } from './finance';
import { nameKey } from './text';

// ---------- Números da frase ----------
const toNumber = raw => {
  const s = String(raw);
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/\.\d{3}$/.test(s)) return Number(s.replace(/\./g, ''));
  return Number(s);
};

// Taxa: "1% ao mês", "12% a.a.", "0,8% am", "110% do CDI".
export function parseRate(t, facts = {}) {
  const cdi = /(\d+(?:[.,]\d+)?)\s*%\s*(?:do\s+)?cdi/.exec(t);
  if (cdi) {
    const base = Number(facts.cdi) || 0;
    if (!base) return { missingCdi: true };
    const anual = (base * toNumber(cdi[1])) / 100;
    return { mes: anualParaMensal(anual), label: `${String(cdi[1]).replace('.', ',')}% do CDI (${fmtPct(anual)} a.a.)` };
  }
  const m = /(\d+(?:[.,]\d+)?)\s*%\s*(a\.?\s?m\.?|ao mes|por mes|mensal|a\.?\s?a\.?|ao ano|por ano|anual)?/.exec(t);
  if (!m) return null;
  const v = toNumber(m[1]);
  const anual = /a\.?\s?a|ano|anual/.test(m[2] || '');
  // Sem unidade: até 3% entende como ao mês, acima disso como ao ano (ninguém fala "12% ao mês").
  const isYear = m[2] ? anual : v > 3;
  return isYear ? { mes: anualParaMensal(v), label: `${fmtPct(v)} a.a.` } : { mes: v, label: `${fmtPct(v)} a.m.` };
}
const fmtPct = v => `${String(round(v)).replace('.', ',')}%`;

// Prazo em meses: "12 meses", "2 anos", "1 ano e meio".
export function parseMonths(t) {
  const m = /(\d+(?:[.,]\d+)?)\s*(anos?|mes(?:es)?)\b/.exec(t);
  if (m) return Math.round(toNumber(m[1]) * (m[2].startsWith('ano') ? 12 : 1));
  if (/\bum ano e meio\b/.test(t)) return 18;
  if (/\bum ano\b/.test(t)) return 12;
  return null;
}

// Parcelas: "em 10x", "10 vezes", "12 parcelas".
const parseInstallments = t => {
  const m = /(\d+)\s*(?:x\b|vezes|parcelas)/.exec(t);
  return m ? Number(m[1]) : null;
};

// Valores em reais da frase (sem as taxas, prazos e parcelas). "5 mil" e "100k" viram 5000 e 100000.
export function amountsIn(t) {
  const clean = t
    .replace(/(\d+(?:[.,]\d+)?)\s*%[^\d]*/g, ' ')
    .replace(/(\d+(?:[.,]\d+)?)\s*(anos?|mes(?:es)?)\b/g, ' ')
    .replace(/(\d+)\s*(x\b|vezes|parcelas)/g, ' ');
  const out = [];
  const re = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(mil|k|milhao|milhoes|mi)?\b/g;
  let m;
  while ((m = re.exec(clean))) {
    const mult = m[2] ? (m[2] === 'mil' || m[2] === 'k' ? 1000 : 1e6) : 1;
    const v = toNumber(m[1]) * mult;
    if (Number.isFinite(v) && v > 0) out.push({ value: round(v), at: m.index, end: m.index + m[0].length, text: clean });
  }
  return out;
}
// O valor que vem logo antes de "por mês" / "mensal" (ou logo depois de "guardando").
function monthlyAmount(list) {
  return list.find(a => /^\s*(reais\s*)?(por mes|ao mes|mensais|mensal|todo mes|cada mes)/.test(a.text.slice(a.end)));
}

// ---------- Calculadora (nível 2) ----------
// Devolve { type: 'calc', kind, ... } ou null. Só reconhece quando a frase traz tudo que a conta precisa.
export function parseCalc(input, facts = {}) {
  const t = nameKey(input);
  if (!t || !/\d/.test(t)) return null;
  // Frase de ação ("gastei 300 em 3x", "muda o plano para 600") é do leitor de frases, não da calculadora.
  if (
    /\b(gastei|comprei|paguei|quitei|parcelei|financiei|dividi|lanca|lancar|lance|anota|anotar|anote|muda|mudar|mude|coloca|colocar|deixa|passa|altera|ajusta)\b/.test(
      t
    )
  )
    return null;
  // Consignado tem simulador próprio (com a margem do salário): quem responde é o lib/cifraApp.js.
  if (/consignado/.test(t)) return null;
  const rate = parseRate(t, facts);
  const months = parseMonths(t);
  const n = parseInstallments(t);
  const all = amountsIn(t);
  const mensal = monthlyAmount(all);
  const others = all.filter(a => a !== mensal);

  // Parcela: "parcela de 3000 em 10x a 2%", "financiar 20 mil em 48 vezes a 1,5% ao mês".
  if (n && others.length && /(parcel|financ|emprest|consignado|\d+\s*x\b|vezes)/.test(t) && !/(antecip|quitar)/.test(t))
    return { type: 'calc', kind: 'parcela', valor: others[0].value, n, rate };

  // Quanto aportar por mês para a meta no prazo: "quanto guardar por mês para ter 10 mil em 2 anos?"
  if (months && others.length && /quanto (eu )?(preciso|tenho que|devo|teria que)? ?(guardar|aportar|investir|juntar|poupar)/.test(t))
    return { type: 'calc', kind: 'aporte-meta', meta: others[others.length - 1].value, meses: months, rate };

  // Tempo até a meta: "guardando 200 por mês, quando chego em 5 mil?"
  if (mensal && others.length && /(quando|quanto tempo|quantos meses|quantos anos|em quanto)/.test(t))
    return {
      type: 'calc',
      kind: 'tempo-meta',
      mensal: mensal.value,
      meta: others[others.length - 1].value,
      inicial: others.length > 1 ? others[0].value : 0,
      rate
    };

  // Quanto rende: "quanto rende 1000 em 12 meses a 1%?", "500 por mês durante 5 anos a 10% ao ano".
  const mine = /(patrimonio|carteira|o que (eu )?tenho|meu dinheiro|investido|meus investimentos)/.test(t) && !others.length;
  if (months && mine && Number(facts.invested) > 0)
    return { type: 'calc', kind: 'rende', inicial: round(Number(facts.invested)), mensal: mensal?.value || 0, meses: months, rate, usandoPatrimonio: true };
  if (
    months &&
    (others.length || mensal) &&
    /(rend|vira|viram|teria|terei|vou ter|acumul|junt|fica|juros compostos|durante|investindo|aplicando|guardando)/.test(t)
  )
    return { type: 'calc', kind: 'rende', inicial: others[0]?.value || 0, mensal: mensal?.value || 0, meses: months, rate };

  return null;
}

const prazo = m => (m % 12 === 0 && m >= 12 ? `${m / 12} ${m === 12 ? 'ano' : 'anos'}` : `${m} ${m === 1 ? 'mês' : 'meses'}`);

// Taxa usada quando a frase não diz: o rendimento líquido médio da carteira do app (painel de metas).
function defaultRate(facts) {
  const net = Number(facts.goals?.netRate);
  return net > 0
    ? { mes: anualParaMensal(net), label: `${fmtPct(net)} a.a. (rendimento líquido médio da sua carteira, do painel de metas)`, assumed: true }
    : null;
}

export function calcAnswer(intent, facts = {}) {
  if (intent.rate?.missingCdi)
    return { text: 'Para usar "% do CDI" preciso do CDI atualizado. Abra Investimentos para o app buscar as taxas e pergunte de novo.', mood: 'alerta' };
  const rate = intent.rate ||
    (intent.kind === 'parcela' ? { mes: 0, label: 'sem juros' } : defaultRate(facts)) || { mes: 0, label: '0% (sem juros)', assumed: true };
  const note = rate.assumed ? ` Taxa usada: ${rate.label}. Se quiser outra, diga junto, ex.: "a 1% ao mês".` : '';
  switch (intent.kind) {
    case 'rende': {
      const r = jurosCompostos({ inicial: intent.inicial, mensal: intent.mensal, taxaMes: rate.mes, meses: intent.meses });
      const base = [
        intent.inicial ? `${brl(intent.inicial)}${intent.usandoPatrimonio ? ' (seu investido hoje)' : ''}` : '',
        intent.mensal ? `${brl(intent.mensal)} por mês` : ''
      ]
        .filter(Boolean)
        .join(' + ');
      return {
        text: `${base} por ${prazo(r.meses)} a ${rate.label}: vira ${brl(r.final)}. Você colocou ${brl(r.investido)} e os juros somam ${brl(r.juros)}. Conta bruta, antes de IR e inflação.${note}`,
        mood: 'feliz'
      };
    }
    case 'tempo-meta': {
      const r = mesesAteMeta({ inicial: intent.inicial, mensal: intent.mensal, taxaMes: rate.mes, meta: intent.meta });
      if (r.meses == null)
        return { text: `Com esses números a meta de ${brl(intent.meta)} não chega em 100 anos. Aumente o aporte ou a taxa.`, mood: 'alerta' };
      return {
        text: `Guardando ${brl(intent.mensal)} por mês${intent.inicial ? ` (começando com ${brl(intent.inicial)})` : ''} a ${rate.label}, você chega em ${brl(intent.meta)} em ${prazo(r.meses)} (fica ${brl(r.final)}).${note}`,
        mood: 'feliz'
      };
    }
    case 'aporte-meta': {
      const r = aporteParaMeta({ inicial: 0, meta: intent.meta, taxaMes: rate.mes, meses: intent.meses });
      return {
        text: `Para ter ${brl(intent.meta)} em ${prazo(intent.meses)} a ${rate.label}, aporte ${brl(r.mensal)} por mês (você coloca ${brl(r.investido)}; o resto são juros).${note}`,
        mood: 'feliz'
      };
    }
    case 'parcela': {
      const r = parcela({ valor: intent.valor, taxaMes: rate.mes, n: intent.n });
      return {
        text:
          rate.mes > 0
            ? `${brl(intent.valor)} em ${r.n}x a ${rate.label}: parcela de ${brl(r.parcela)}. Total pago ${brl(r.total)}, ${brl(r.juros)} de juros.`
            : `${brl(intent.valor)} em ${r.n}x sem juros: parcela de ${brl(r.parcela)}. Se tiver juros, diga a taxa, ex.: "a 2% ao mês".`,
        mood: rate.mes > 1.5 ? 'alerta' : 'calma'
      };
    }
    default:
      return null;
  }
}

// ---------- Glossário (nível 2, sem conta) ----------
const GLOSSARIO = [
  [
    ['cdi'],
    'CDI é a taxa que os bancos usam para emprestar entre si; fica quase igual à Selic. Quando um investimento paga "100% do CDI", ele rende essa taxa (antes do IR).'
  ],
  [['selic'], 'Selic é a taxa básica de juros do Brasil, definida pelo Banco Central. Ela puxa o CDI e o Tesouro Selic: Selic alta, renda fixa rende mais.'],
  [['ipca'], 'IPCA é a inflação oficial do Brasil. Ganho real é o quanto o investimento rendeu acima dele.'],
  [
    ['fii', 'fiis', 'fundo imobiliario', 'fundos imobiliarios'],
    'FII é um fundo que tem imóveis ou papéis do setor e reparte a renda todo mês entre os cotistas. Para pessoa física, o provento mensal costuma ser isento de IR; a cota sobe e desce na bolsa.'
  ],
  [
    ['dividend yield', 'dy'],
    'Dividend yield (DY) é quanto um ativo pagou de proventos em 12 meses dividido pelo preço dele. Ex.: pagou R$ 1,20 e custa R$ 10 → DY de 12%.'
  ],
  [['tesouro selic'], 'Tesouro Selic é um título do governo que rende a Selic, tem liquidez diária e quase não oscila: bom para reserva de emergência.'],
  [
    ['tesouro ipca', 'tesouro ipca+'],
    'Tesouro IPCA+ paga a inflação mais uma taxa fixa. Protege o poder de compra no longo prazo, mas o preço oscila se você vender antes do vencimento.'
  ],
  [
    ['tesouro prefixado'],
    'Tesouro Prefixado paga uma taxa fixa combinada na compra. Bom se os juros caírem; se vender antes do vencimento, pode ganhar ou perder.'
  ],
  [
    ['reserva de emergencia'],
    'Reserva de emergência é o dinheiro para imprevistos, guardado em algo seguro e com saque rápido. A meta comum é de 6 meses de gastos. Pergunte "como está minha reserva?" para ver a sua.'
  ],
  [
    ['juros compostos'],
    'Juros compostos são juros sobre juros: cada mês o rendimento entra no saldo e passa a render também. Ex.: "quanto rende 1000 em 12 meses a 1%?" que eu calculo.'
  ],
  [['come cotas', 'come-cotas'], 'Come-cotas é o IR que alguns fundos cobram adiantado em maio e novembro, reduzindo a quantidade de cotas.'],
  [['iof'], 'IOF é um imposto cobrado só quando você resgata renda fixa com menos de 30 dias; vai caindo dia a dia até zerar no 30º dia.'],
  [
    ['imposto de renda', 'tabela regressiva', 'ir regressivo'],
    'Na renda fixa o IR é regressivo sobre o lucro: 22,5% até 180 dias, 20% até 360, 17,5% até 720 e 15% depois disso.'
  ],
  [['cdb'], 'CDB é um empréstimo que você faz ao banco. Costuma pagar um % do CDI, tem IR regressivo e garantia do FGC até R$ 250 mil.'],
  [['lci', 'lca'], 'LCI e LCA são títulos de bancos ligados a imóveis e ao agro. Para pessoa física são isentos de IR e têm garantia do FGC.'],
  [['fgc'], 'FGC é o fundo que devolve até R$ 250 mil por CPF e por banco se a instituição quebrar (CDB, LCI, LCA, poupança).'],
  [['liquidez'], 'Liquidez é a rapidez para transformar o investimento em dinheiro sem perder valor. Liquidez diária = dá para sacar em 1 dia.'],
  [
    ['rebalancear', 'rebalanceamento'],
    'Rebalancear é voltar a carteira para os percentuais do plano, aportando mais no que ficou abaixo. Pergunte "o que está fora do plano?" para ver a sua.'
  ]
];

export function parseGlossary(input) {
  const t = nameKey(input);
  if (!/^(o que (e|sao|significa)|que e|oque e|significa|explica (o|a)?|me explica (o|a)?|como funciona (o|a)?)\b/.test(t)) return null;
  // Pergunta comparativa ou com contexto pessoal vai para a IA ("o que é melhor, CDB ou Tesouro?").
  if (/(melhor|pior|vale|compensa|devo|meu|minha|meus|minhas| ou )/.test(t)) return null;
  const rest = ` ${t.replace(/[?!.]/g, ' ')} `;
  // O termo mais longo primeiro ("tesouro selic" antes de "selic").
  const hits = GLOSSARIO.flatMap(([words, text]) => words.map(w => [w, text])).sort((a, b) => b[0].length - a[0].length);
  const hit = hits.find(([w]) => rest.includes(` ${w} `));
  return hit ? { type: 'glossario', text: hit[1] } : null;
}

// ---------- "Você quis dizer?" (nível 3) ----------
// Perguntas prontas com as palavras que as lembram. O texto em `ask` é o que o Cifra já responde sem IA.
export const CATALOGO = [
  ['Saldo da conta', 'qual meu saldo?', 'saldo conta banco dinheiro tenho agora'],
  ['Quanto sobra no fim do mês', 'quanto sobra no fim do mês?', 'sobra sobrar fim final mes previsto terminar fechar'],
  ['Contas que vencem', 'o que vence?', 'vence vencimento conta contas pagar pendente atrasada boleto'],
  ['Quanto dá para aportar', 'quanto posso aportar?', 'aportar aporte investir guardar posso consigo'],
  ['Como estão os aportes', 'como estão os aportes?', 'aportes aportei plano falta mes'],
  ['Patrimônio', 'quanto tenho investido?', 'patrimonio investido carteira total aplicado'],
  ['Onde mais gasto', 'onde eu mais gasto?', 'gasto gastos categoria onde mais gastando'],
  ['Próximas entradas', 'quando recebo?', 'salario receber recebo entrada vale pagamento'],
  ['Metas', 'quando chego em 10 mil?', 'meta metas chegar atingir mil milhao objetivo'],
  ['Líquido se resgatar', 'quanto fico se resgatar tudo?', 'liquido resgatar sacar imposto ir iof'],
  ['Ganho real', 'quanto rendi acima da inflação?', 'ganho real inflacao ipca verdade rendeu rendimento'],
  ['Conferir com o banco', 'a caixinha bate com o banco?', 'conferir bate banco extrato caixinha'],
  ['Reserva de emergência', 'como está minha reserva?', 'reserva emergencia termometro seguranca'],
  ['Proventos', 'quanto vou receber de proventos?', 'proventos dividendos fii fiis renda jcp'],
  ['Renda passiva', 'minha renda passiva cobre a meta?', 'renda passiva viver cobre'],
  ['Resumo do mês', 'resumo do mês', 'resumo mes fechamento balanco foi'],
  ['Quanto posso gastar', 'quanto posso gastar?', 'gastar comprar compra presente cabe livre'],
  ['Crescimento do patrimônio', 'quanto meu patrimônio cresceu?', 'cresceu crescimento evolucao evoluiu'],
  ['Versão do app', 'tem versão nova?', 'versao atualizacao atualizar update'],
  ['Sobra do vale e do pagamento', 'quanto sobra do vale?', 'vale pagamento sobra quinze trinta metade data'],
  ['Gastos de um período', 'quanto gastei esta semana?', 'gastei semana ontem hoje periodo uber ifood mercado'],
  ['Contas fixas e parcelas', 'quantas parcelas faltam?', 'fixa fixas parcela parcelas parcelado parcelamento acaba'],
  ['Orçamento por categoria', 'estourei o orçamento?', 'orcamento limite estourei estourou categoria'],
  ['Onde economizar', 'onde posso economizar?', 'economizar cortar reduzir economia'],
  ['Mês de férias', 'quanto vou receber de férias?', 'ferias descoberto separar vender dias'],
  ['Divisão do plano', 'qual a divisão do plano?', 'divisao dividir plano cada percentual parte'],
  ['Rendimento dos investimentos', 'quanto rendi este mês?', 'rendi rendeu rendimento juros ganhei investimentos'],
  ['Qual investimento rende mais', 'qual investimento rende mais?', 'melhor rende mais ranking taxa maior'],
  ['FIIs e ações', 'estou no lucro nos fiis?', 'cotas cotacao preco medio lucro prejuizo dy yield fii acao'],
  ['Saques', 'quanto saquei este mês?', 'saquei saques resgatei retirei'],
  ['Projeção', 'quanto terei em 10 anos?', 'projecao futuro anos terei vou ter crescer'],
  ['Simuladores', 'abre os simuladores', 'simular simulador consignado emprestimo antecipar aposentar aposentadoria'],
  ['Imposto de renda', 'o que declarar no imposto de renda?', 'imposto renda declarar declaracao irpf bens direitos isentos'],
  ['Taxas do mercado', 'qual a selic hoje?', 'selic cdi ipca dolar taxa juros banco central'],
  ['Backup', 'quando foi o último backup?', 'backup copia seguranca salvar']
];

const stem = w => w.slice(0, 5);
const words = s =>
  nameKey(s)
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !STOP.has(w));
const STOP = new Set([
  'que',
  'qual',
  'quais',
  'como',
  'meu',
  'minha',
  'meus',
  'minhas',
  'para',
  'pra',
  'com',
  'tem',
  'esta',
  'sao',
  'uma',
  'uns',
  'por',
  'dos',
  'das',
  'nos',
  'nas',
  'voce',
  'quanto',
  'quando',
  'ainda'
]);

// As `n` perguntas prontas mais parecidas com a frase (por raiz das palavras, aguenta plural e erro no fim).
export function suggest(input, n = 3) {
  const mine = new Set(words(input).map(stem));
  if (!mine.size) return [];
  return CATALOGO.map(([label, ask, keys], i) => ({ label, ask, i, score: words(keys).filter(k => mine.has(stem(k))).length }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, n)
    .map(({ label, ask }) => [label, ask]);
}

// ---------- Decisão ----------
// Sinais de pergunta que pede análise de verdade (esforço alto da IA).
const ANALISE =
  /(vale a pena|compensa|devo |deveria|estrategia|melhor (opcao|jeito|forma|investimento|lugar)|o que e melhor|qual (e )?melhor|compar|cenario|planej|organiz|antecip|quitar|quitacao|consignado|aposent|rebalanc|diversific|risco|trocar|vender|comprar (acoes|fii|cotas)|onde (eu )?(invisto|investir|coloco)|monta|montar|me ajuda a|o que voce acha|analis)/;

// Respostas prontas que só informam um número. Se a frase pede análise ("como diversificar minha
// carteira?", "vale a pena mexer no meu saldo?"), o número sozinho não responde: vai para a IA.
const SO_INFORMA = [
  'saldo',
  'previsto',
  'vencimentos',
  'aportes',
  'patrimonio',
  'categorias',
  'entradas',
  'metas',
  'liquido',
  'real',
  'capacidade',
  'desbalanceio',
  'reserva',
  'proventos',
  'renda-passiva',
  'crescimento',
  'resumo',
  'rendimento'
];
export const pedeAnalise = (input, intent) => SO_INFORMA.includes(intent?.type) && ANALISE.test(nameKey(input));

// Decide o nível de uma pergunta que o leitor de frases não reconheceu (intent.type === 'ia').
// Devolve { nivel: 'sugestao' | 'ia', esforco?: 'medio' | 'alto', sugestoes? }.
export function triage(input) {
  const t = nameKey(input);
  const n = t.split(/\s+/).filter(Boolean).length;
  if (ANALISE.test(t)) return { nivel: 'ia', esforco: 'alto' };
  const sugestoes = suggest(input);
  // Curta e sem cara de análise: provavelmente é uma pergunta pronta escrita de outro jeito.
  if (n <= 6 && sugestoes.length) return { nivel: 'sugestao', sugestoes };
  if (n <= 2) return { nivel: 'sugestao', sugestoes: CATALOGO.slice(0, 3).map(([label, ask]) => [label, ask]) };
  return { nivel: 'ia', esforco: n > 25 ? 'alto' : 'medio' };
}

// ---------- O que vai para a IA ----------
// Seções do resumo (lib/cifra.js > aiContext) e as palavras que as puxam. Só as que têm a ver com
// a pergunta vão no pedido; o resto a IA busca com a ferramenta consultar_dados se precisar.
const SECOES = {
  conta_corrente: /(saldo|conta|sobra|previsto|fim do mes|colchao|entrada|salario|vale|gastar|comprar|dinheiro)/,
  contas_do_mes: /(conta|contas|vence|pagar|boleto|fatura|divida|parcela|gasto|gastar|cortar|economiz|cancel)/,
  gastos_por_categoria: /(gasto|gastar|categoria|economiz|cortar|onde|orcamento|lazer|mercado|comer)/,
  plano_de_aporte: /(aport|plano|invest|guardar|divisao|percent|%|bucket|tesouro|fii|acao|acoes|carteira|diversific|rebalanc)/,
  investimentos: /(invest|carteira|patrimonio|tesouro|fii|acao|acoes|cdb|caixinha|rende|rendimento|diversific|rebalanc|reserva|aposent)/,
  se_resgatar_tudo_hoje: /(resgat|sacar|saque|liquido|imposto|\bir\b|iof|vender|tirar)/,
  metas: /(meta|chegar|mil|milhao|aposent|futuro|longo prazo|anos)/,
  ipca_12_meses: /(inflacao|ipca|real|poder de compra)/
};
export const SECOES_TODAS = Object.keys(SECOES);

// Devolve a lista de seções que vão já no primeiro pedido.
export function focusSections(input) {
  const t = nameKey(input);
  const hit = SECOES_TODAS.filter(k => SECOES[k].test(t));
  // Nada específico: manda o essencial (conta e investimentos).
  return hit.length ? hit : ['conta_corrente', 'investimentos'];
}

// Chave da resposta reaproveitada: mesma pergunta + mesmos números = mesma resposta, sem gastar.
export function answerKey(input, context) {
  const s = `${nameKey(input).replace(/[?!.]+$/, '')}|${JSON.stringify(context)}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${context?.hoje || ''}:${h >>> 0}`;
}
