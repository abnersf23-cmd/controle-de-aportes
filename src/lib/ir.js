// Ajudante do IR: monta, com os números do app, a lista de "Bens e direitos" (saldo em 31/12 do
// ano anterior e do ano declarado) e os rendimentos do ano, e exporta em CSV.
// Não substitui o informe de rendimentos do banco e da corretora: serve para conferir e copiar.
//
// Regras usadas (Receita Federal, programa do IRPF):
// - Renda fixa e conta: saldo em 31/12.
// - FIIs e ações: pelo CUSTO de compra (preço médio × cotas), nunca pela cotação.
// - Rendimento de FII para pessoa física: isento. Rendimento de renda fixa: tributação exclusiva
//   (o valor oficial é o do informe do banco; o app mostra quanto rendeu como referência).
import { bucketBalance, bucketCategory, round, stockInvested, toDate } from './finance';
import { receivedOf } from './proventos';
import { contributionEvents } from './history';

// Códigos de grupo/código de "Bens e direitos" que o app sugere. Dá para trocar em cada linha.
export const IR_CODES = [
  { value: '03-01', label: '03 · 01 Ações' },
  { value: '04-01', label: '04 · 01 Poupança' },
  { value: '04-02', label: '04 · 02 Títulos com IR (Tesouro, CDB, LC)' },
  { value: '04-03', label: '04 · 03 Títulos isentos (LCI, LCA)' },
  { value: '06-01', label: '06 · 01 Conta corrente' },
  { value: '07-03', label: '07 · 03 Fundos imobiliários (FII)' },
  { value: 'outro', label: 'Outro (ver no programa da Receita)' }
];
export const IR_CODES_KEY = 'irCodigos';
const codeLabel = v => IR_CODES.find(c => c.value === v)?.label || v;

// Código sugerido para um bucket ou ativo.
export function suggestCode(item) {
  if (item.stock) return item.stock.type === 'fii' ? '07-03' : item.stock.type === 'acao' ? '03-01' : 'outro';
  const b = item.bucket;
  if (b.kind === 'account') return '06-01';
  const cat = b.category || bucketCategory(b.name);
  if (cat === 'Tesouro Direto' || cat === 'Cofrinhos') return '04-02';
  if (cat === 'Caixa') return '06-01';
  return 'outro';
}

const endOf = year => new Date(Number(year), 11, 31, 23, 59, 59);
const qtyAsOf = (stock, asOf) =>
  round((stock.contributions || []).filter(c => toDate(c.date) <= asOf).reduce((s, c) => s + (c.kind === 'sell' ? -1 : 1) * (Number(c.quantity) || 0), 0));
const fmt = v => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// `year`: o ano declarado (a declaração de 2027 é do ano de 2026).
export function irReport({ buckets = [], records = [], extras = [], withdrawals = [], stocks = [] } = {}, year, { codes = {}, now = new Date() } = {}) {
  const prevEnd = endOf(year - 1);
  const yearEnd = endOf(year);
  const until = yearEnd > now ? now : yearEnd;
  const partial = yearEnd > now;
  const bens = [];
  for (const b of buckets.filter(x => x.kind !== 'stocks')) {
    const start = round(bucketBalance(b, records, extras, withdrawals, prevEnd).balance);
    const end = round(bucketBalance(b, records, extras, withdrawals, until).balance);
    if (Math.abs(start) < 0.005 && Math.abs(end) < 0.005) continue;
    const item = { bucket: b };
    const code = codes[b.id] || suggestCode(item);
    bens.push({
      id: b.id,
      code,
      codeLabel: codeLabel(code),
      name: b.name,
      text: b.kind === 'account' ? `Saldo em conta corrente (${b.name})` : `${b.name}${b.rate_type === 'fed' ? ' (valor em R$ pela cotação do app)' : ''}`,
      start,
      end,
      kind: b.kind === 'account' ? 'conta' : 'renda fixa'
    });
  }
  for (const s of stocks) {
    const start = stockInvested(s, prevEnd);
    const end = stockInvested(s, until);
    if (start < 0.005 && end < 0.005) continue;
    const qty = qtyAsOf(s, until);
    const avg = qty > 0 ? round(end / qty) : 0;
    const code = codes[s.id] || suggestCode({ stock: s });
    bens.push({
      id: s.id,
      code,
      codeLabel: codeLabel(code),
      name: s.ticker,
      text: `${qty.toLocaleString('pt-BR')} ${s.type === 'fii' ? 'cotas do FII' : 'ações de'} ${s.ticker}${s.name ? ` (${s.name})` : ''}, custo médio R$ ${fmt(avg)}`,
      start,
      end,
      kind: s.type === 'fii' ? 'fii' : 'acao'
    });
  }
  bens.sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name));

  // Rendimentos do ano.
  const rendimentos = [];
  const inYear = d => String(d || '').slice(0, 4) === String(year);
  for (const s of stocks) {
    const manual = receivedOf(s).filter(r => inYear(r.date));
    if (!manual.length) continue;
    const total = round(manual.reduce((t, r) => t + r.amount, 0));
    rendimentos.push({
      id: s.id,
      ficha: s.type === 'fii' ? 'Rendimentos isentos' : 'Isentos (dividendos) ou exclusiva (JCP): confira no informe',
      text: `Proventos de ${s.ticker} (${manual.length} ${manual.length === 1 ? 'lançamento' : 'lançamentos'} em "Recebi provento")`,
      value: total
    });
  }
  // Renda fixa: quanto rendeu no ano = saldo final − saldo inicial − o que entrou + o que saiu.
  const events = contributionEvents({ buckets, records, extras, withdrawals, stocks });
  for (const b of bens.filter(x => x.kind === 'renda fixa')) {
    const flow = round(events.filter(e => e.asset === b.id && inYear(e.date)).reduce((t, e) => t + e.amount, 0));
    const earned = round(b.end - b.start - flow);
    if (earned > 0.005)
      rendimentos.push({
        id: `${b.id}-rend`,
        ficha: 'Tributação exclusiva (referência)',
        text: `Quanto ${b.name} rendeu no ano (use o valor do informe do banco)`,
        value: earned
      });
  }
  return {
    year,
    partial,
    bens,
    rendimentos,
    totals: { start: round(bens.reduce((t, b) => t + b.start, 0)), end: round(bens.reduce((t, b) => t + b.end, 0)) }
  };
}

// CSV com ponto e vírgula (abre direto no Excel em português).
export function irCsv(report) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Bens e direitos'],
    ['Grupo-código', 'Discriminação', `Situação em 31/12/${report.year - 1}`, `Situação em 31/12/${report.year}`],
    ...report.bens.map(b => [b.code, b.text, fmt(b.start), fmt(b.end)]),
    [],
    ['Rendimentos'],
    ['Ficha', 'Origem', `Valor em ${report.year}`],
    ...report.rendimentos.map(r => [r.ficha, r.text, fmt(r.value)])
  ];
  return lines.map(l => l.map(q).join(';')).join('\r\n');
}
