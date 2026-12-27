// Calculadora financeira da Cifra: contas puras, sem IA e sem dados do app.
//
// Fica em electron/ porque é usada nos dois lados:
// - na página (src/lib/cifraTriagem.js), para responder "quanto rende 1000 em 12 meses a 1%?" de graça;
// - no processo principal (electron/cifraAI.js), como ferramenta da IA: quando a IA precisa de uma
//   conta, ela pede ao código em vez de fazer de cabeça (não inventa números).
// Taxas sempre em % (1 = 1%). Prazos em meses.

const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Limite de prazo para as contas não rodarem para sempre (100 anos).
export const MAX_MESES = 1200;

// 12% ao ano -> 0,9489% ao mês (juros compostos, não 12/12).
export const anualParaMensal = pctAno => round6((Math.pow(1 + num(pctAno) / 100, 1 / 12) - 1) * 100);
export const mensalParaAnual = pctMes => round6((Math.pow(1 + num(pctMes) / 100, 12) - 1) * 100);
function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

// Valor final com um valor inicial e aportes no fim de cada mês.
export function jurosCompostos({ inicial = 0, mensal = 0, taxaMes = 0, meses = 0 }) {
  const n = Math.max(0, Math.min(MAX_MESES, Math.round(num(meses))));
  const i = num(taxaMes) / 100;
  let saldo = num(inicial);
  for (let k = 0; k < n; k++) saldo = saldo * (1 + i) + num(mensal);
  const investido = num(inicial) + num(mensal) * n;
  return { final: round2(saldo), investido: round2(investido), juros: round2(saldo - investido), meses: n };
}

// Quantos meses até chegar na meta. null se nunca chega (sem aporte e sem juros) ou passa de 100 anos.
export function mesesAteMeta({ inicial = 0, mensal = 0, taxaMes = 0, meta = 0 }) {
  const alvo = num(meta);
  let saldo = num(inicial);
  if (saldo >= alvo) return { meses: 0, final: round2(saldo) };
  const i = num(taxaMes) / 100;
  if (num(mensal) <= 0 && i <= 0) return { meses: null, final: round2(saldo) };
  for (let k = 1; k <= MAX_MESES; k++) {
    saldo = saldo * (1 + i) + num(mensal);
    if (saldo >= alvo) return { meses: k, final: round2(saldo) };
  }
  return { meses: null, final: round2(saldo) };
}

// Quanto aportar por mês para chegar na meta no prazo.
export function aporteParaMeta({ inicial = 0, meta = 0, taxaMes = 0, meses = 0 }) {
  const n = Math.max(1, Math.min(MAX_MESES, Math.round(num(meses))));
  const i = num(taxaMes) / 100;
  const futuroInicial = num(inicial) * Math.pow(1 + i, n);
  const falta = num(meta) - futuroInicial;
  if (falta <= 0) return { mensal: 0, meses: n, jaChega: true };
  const fator = i > 0 ? (Math.pow(1 + i, n) - 1) / i : n;
  const mensal = Math.ceil((falta / fator) * 100) / 100;
  return { mensal, meses: n, jaChega: false, investido: round2(num(inicial) + mensal * n) };
}

// Parcela fixa (tabela Price). Taxa 0 = sem juros.
export function parcela({ valor = 0, taxaMes = 0, n = 1 }) {
  const k = Math.max(1, Math.min(MAX_MESES, Math.round(num(n))));
  const i = num(taxaMes) / 100;
  const p = i > 0 ? (num(valor) * i) / (1 - Math.pow(1 + i, -k)) : num(valor) / k;
  const total = round2(p) * k;
  return { parcela: round2(p), n: k, total: round2(total), juros: round2(total - num(valor)) };
}

// Antecipar parcelas de uma dívida x deixar o dinheiro investido.
// Compara o desconto de quitar hoje (parcelas trazidas a valor presente pela taxa da dívida)
// com o que o mesmo dinheiro renderia investido até o fim das parcelas.
export function anteciparOuInvestir({ parcela: p = 0, restantes = 0, taxaDividaMes = 0, taxaInvestMes = 0 }) {
  const n = Math.max(1, Math.min(MAX_MESES, Math.round(num(restantes))));
  const d = num(taxaDividaMes) / 100;
  const r = num(taxaInvestMes) / 100;
  const nominal = round2(num(p) * n);
  const quitarHoje = round2(d > 0 ? (num(p) * (1 - Math.pow(1 + d, -n))) / d : nominal);
  const economia = round2(nominal - quitarHoje);
  // Se investir o valor de quitar e pagar as parcelas com ele, quanto sobra no fim.
  let saldo = quitarHoje;
  for (let k = 0; k < n; k++) saldo = saldo * (1 + r) - num(p);
  const sobraInvestindo = round2(saldo);
  return {
    nominal,
    quitarHoje,
    economia,
    sobraInvestindo,
    melhor: sobraInvestindo > 0 ? 'investir' : 'antecipar'
  };
}

// Ferramentas de cálculo oferecidas à IA (mesmo formato da API da Anthropic).
// A ordem e o texto não mudam entre pedidos: assim o começo do pedido fica no cache.
export const CALC_TOOLS = [
  {
    name: 'juros_compostos',
    description:
      'Calcula o valor final de um investimento com valor inicial e aporte mensal (no fim de cada mês) a juros compostos. Use sempre que precisar projetar quanto um valor rende.',
    input_schema: {
      type: 'object',
      properties: {
        inicial: { type: 'number', description: 'Valor inicial em reais.' },
        mensal: { type: 'number', description: 'Aporte por mês em reais (0 se não houver).' },
        taxa_mes: { type: 'number', description: 'Taxa ao mês em % (1 = 1% a.m.). Converta taxas anuais com converter_taxa.' },
        meses: { type: 'integer', description: 'Prazo em meses.' }
      },
      required: ['inicial', 'mensal', 'taxa_mes', 'meses'],
      additionalProperties: false
    }
  },
  {
    name: 'meses_ate_meta',
    description: 'Calcula em quantos meses um valor chega numa meta com aporte mensal e taxa ao mês.',
    input_schema: {
      type: 'object',
      properties: {
        inicial: { type: 'number' },
        mensal: { type: 'number' },
        taxa_mes: { type: 'number', description: 'Taxa ao mês em %.' },
        meta: { type: 'number' }
      },
      required: ['inicial', 'mensal', 'taxa_mes', 'meta'],
      additionalProperties: false
    }
  },
  {
    name: 'aporte_para_meta',
    description: 'Calcula quanto aportar por mês para chegar numa meta num prazo.',
    input_schema: {
      type: 'object',
      properties: {
        inicial: { type: 'number' },
        meta: { type: 'number' },
        taxa_mes: { type: 'number', description: 'Taxa ao mês em %.' },
        meses: { type: 'integer' }
      },
      required: ['inicial', 'meta', 'taxa_mes', 'meses'],
      additionalProperties: false
    }
  },
  {
    name: 'parcela',
    description: 'Calcula a parcela fixa (tabela Price), o total pago e os juros de um financiamento ou empréstimo.',
    input_schema: {
      type: 'object',
      properties: {
        valor: { type: 'number' },
        taxa_mes: { type: 'number', description: 'Taxa ao mês em % (0 = sem juros).' },
        n: { type: 'integer', description: 'Número de parcelas.' }
      },
      required: ['valor', 'taxa_mes', 'n'],
      additionalProperties: false
    }
  },
  {
    name: 'antecipar_ou_investir',
    description: 'Compara antecipar (quitar hoje) as parcelas restantes de uma dívida com deixar o dinheiro investido e pagar as parcelas mês a mês.',
    input_schema: {
      type: 'object',
      properties: {
        parcela: { type: 'number' },
        restantes: { type: 'integer' },
        taxa_divida_mes: { type: 'number', description: 'Juros da dívida ao mês em %.' },
        taxa_invest_mes: { type: 'number', description: 'Rendimento líquido do investimento ao mês em %.' }
      },
      required: ['parcela', 'restantes', 'taxa_divida_mes', 'taxa_invest_mes'],
      additionalProperties: false
    }
  },
  {
    name: 'converter_taxa',
    description: 'Converte taxa anual em mensal ou mensal em anual (juros compostos).',
    input_schema: {
      type: 'object',
      properties: {
        taxa: { type: 'number', description: 'Taxa em %.' },
        de: { type: 'string', enum: ['ano', 'mes'] }
      },
      required: ['taxa', 'de'],
      additionalProperties: false
    }
  }
];

// Roda uma ferramenta de cálculo. Lança erro se o nome não existir.
export function runCalcTool(name, input = {}) {
  switch (name) {
    case 'juros_compostos':
      return jurosCompostos({ inicial: input.inicial, mensal: input.mensal, taxaMes: input.taxa_mes, meses: input.meses });
    case 'meses_ate_meta':
      return mesesAteMeta({ inicial: input.inicial, mensal: input.mensal, taxaMes: input.taxa_mes, meta: input.meta });
    case 'aporte_para_meta':
      return aporteParaMeta({ inicial: input.inicial, meta: input.meta, taxaMes: input.taxa_mes, meses: input.meses });
    case 'parcela':
      return parcela({ valor: input.valor, taxaMes: input.taxa_mes, n: input.n });
    case 'antecipar_ou_investir':
      return anteciparOuInvestir({
        parcela: input.parcela,
        restantes: input.restantes,
        taxaDividaMes: input.taxa_divida_mes,
        taxaInvestMes: input.taxa_invest_mes
      });
    case 'converter_taxa':
      return input.de === 'ano' ? { mensal_pct: anualParaMensal(input.taxa) } : { anual_pct: mensalParaAnual(input.taxa) };
    default:
      throw new Error(`Ferramenta desconhecida: ${name}`);
  }
}
