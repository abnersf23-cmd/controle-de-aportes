// Importar extrato do banco (CSV ou OFX) para a conta corrente. Funções puras.
//
// Fluxo: ler o arquivo → mostrar cada linha com "Novo" ou "Já está no app" → você escolhe o
// que entra → só então grava. Nada é gravado sem a sua conferência.
// - OFX: padrão dos bancos (Nubank, Inter, Itaú, PicPay...). Usa DTPOSTED, TRNAMT, MEMO/NAME e FITID.
// - CSV: procura a linha de cabeçalho com data e valor (ou crédito/débito separados).
//   Aceita "1.234,56", "-12.50", "R$ 30,00", datas 31/12/2026 e 2026-12-31.
import { round } from './finance';
import { nameKey } from './text';

const pad = n => String(n).padStart(2, '0');

// "31/12/2026", "31/12/26", "2026-12-31", "20261231" → "2026-12-31" (ou null).
export function parseDate(raw) {
  const s = String(raw || '').trim();
  let m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s);
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
function valid(y, mo, d) {
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}

// "1.234,56" / "-1,234.56" / "R$ -30,00" / "(30,00)" / "30,00 D" → número com sinal (ou null).
export function parseMoney(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  let neg = /^\(.*\)$/.test(s) || /^-|\s-|-\s*$/.test(s) || /\bD$/i.test(s);
  s = s.replace(/[()R$\s]|[CD]$/gi, '').replace(/^\+/, '');
  s = s.replace(/^-/, '').replace(/-$/, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastComma = s.lastIndexOf(','),
    lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '');
  else if (lastComma < 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  return round(neg ? -v : v);
}

// Divide uma linha de CSV respeitando aspas.
function splitLine(line, sep) {
  const out = [];
  let cur = '',
    q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === sep && !q) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map(c => c.trim());
}

const COLS = {
  date: /^(data|date|dt)( (lancamento|movimento|transacao|da transacao))?$|^data$/,
  amount: /^(valor|value|amount|valor \(r\$\)|valor r\$|quantia)$/,
  credit: /^(credito|entrada|entradas|creditos)( \(r\$\))?$/,
  debit: /^(debito|saida|saidas|debitos)( \(r\$\))?$/,
  desc: /(descri|historico|memo|lancamento|title|titulo|detalhe|estabelecimento|identificacao)/
};

export function parseCsv(text) {
  const lines = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(l => l.trim());
  for (let h = 0; h < Math.min(lines.length, 30); h++) {
    const sep = [';', ',', '\t'].map(s => [s, splitLine(lines[h], s).length]).sort((a, b) => b[1] - a[1])[0][0];
    const head = splitLine(lines[h], sep).map(nameKey);
    const find = re => head.findIndex(c => re.test(c));
    const iDate = find(COLS.date);
    const iAmount = find(COLS.amount);
    const iCredit = find(COLS.credit);
    const iDebit = find(COLS.debit);
    if (iDate < 0 || (iAmount < 0 && iCredit < 0 && iDebit < 0)) continue;
    const iDesc = head.findIndex((c, i) => i !== iDate && i !== iAmount && COLS.desc.test(c));
    const rows = [];
    for (const line of lines.slice(h + 1)) {
      const c = splitLine(line, sep);
      const date = parseDate(c[iDate]);
      let amount = iAmount >= 0 ? parseMoney(c[iAmount]) : null;
      if (amount == null) {
        const cr = iCredit >= 0 ? parseMoney(c[iCredit]) : null;
        const db = iDebit >= 0 ? parseMoney(c[iDebit]) : null;
        if (cr) amount = Math.abs(cr);
        else if (db) amount = -Math.abs(db);
      }
      if (!date || !amount) continue;
      rows.push({ date, amount, note: (iDesc >= 0 ? c[iDesc] : '').slice(0, 80) || (amount > 0 ? 'Entrada' : 'Saída'), fitid: null });
    }
    return rows;
  }
  throw new Error('Não achei as colunas de data e valor neste CSV. Exporte o extrato em CSV ou OFX pelo app do banco.');
}

export function parseOfx(text) {
  const blocks = String(text || '')
    .split(/<STMTTRN>/i)
    .slice(1);
  const tag = (b, t) => {
    const m = new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(b);
    return m ? m[1].trim() : '';
  };
  const rows = blocks
    .map(b => {
      const date = parseDate(tag(b, 'DTPOSTED').slice(0, 8));
      const amount = parseMoney(tag(b, 'TRNAMT').replace(',', '.'));
      const note = (tag(b, 'MEMO') || tag(b, 'NAME') || '').replace(/&amp;/g, '&').slice(0, 80);
      return { date, amount, note: note || (amount > 0 ? 'Entrada' : 'Saída'), fitid: tag(b, 'FITID') || null };
    })
    .filter(r => r.date && r.amount);
  if (!rows.length) throw new Error('Este arquivo OFX não tem lançamentos.');
  return rows;
}

export function parseStatementFile(name, text) {
  const isOfx = /\.ofx$/i.test(name || '') || /<OFX>|OFXHEADER/i.test(String(text).slice(0, 2000));
  return isOfx ? parseOfx(text) : parseCsv(text);
}

// Chave estável de cada linha (para não importar duas vezes o mesmo lançamento).
export const importKey = r => `extrato-${r.fitid ? `id-${nameKey(r.fitid)}` : `${r.date}-${Math.round(r.amount * 100)}-${nameKey(r.note).slice(0, 24)}`}`;

// Marca cada linha do arquivo: 'novo', 'importado' (já veio de um extrato antes) ou
// 'parecido' (já existe no app um movimento com o mesmo valor até 2 dias de diferença,
// ex.: a conta que você marcou como paga). 'parecido' vem desmarcado, para você decidir.
export function reviewImport(rows = [], statement = []) {
  const keys = new Set(statement.map(s => s.row?.origin?.key).filter(Boolean));
  const used = new Set();
  const dayDiff = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);
  return rows.map((r, i) => {
    const key = importKey(r);
    if (keys.has(key)) return { ...r, i, key, status: 'importado', pick: false };
    const twin = statement.find(s => !used.has(s.id) && Math.abs(Number(s.amount) - r.amount) < 0.01 && dayDiff(s.date, r.date) <= 2);
    if (twin) {
      used.add(twin.id);
      return { ...r, i, key, status: 'parecido', twin: twin.label, pick: false };
    }
    return { ...r, i, key, status: 'novo', pick: true };
  });
}

// Resumo do que vai entrar: quantas entradas/saídas e o efeito no saldo.
export function importSummary(rows = []) {
  const chosen = rows.filter(r => r.pick);
  const inn = round(chosen.filter(r => r.amount > 0).reduce((s, r) => s + r.amount, 0));
  const out = round(chosen.filter(r => r.amount < 0).reduce((s, r) => s - r.amount, 0));
  return { count: chosen.length, inn, out, net: round(inn - out) };
}
