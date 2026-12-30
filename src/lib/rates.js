// Taxas oficiais do Banco Central (API SGS: Sistema Gerenciador de Séries Temporais).
// Funções puras para ler a resposta e comparar com os buckets. A busca fica em services/rates.js.
import { round } from './finance';

// Código de cada série no SGS (consulta em https://www3.bcb.gov.br/sgspub).
export const SERIES = {
  selic: { code: 432, label: 'Selic (meta)', unit: '% a.a.' },
  cdi: { code: 4389, label: 'CDI', unit: '% a.a.' },
  ipca: { code: 13522, label: 'IPCA 12 meses', unit: '%' }
};

// A API devolve [{ "data": "28/10/2026", "valor": "15.00" }]. Pega o último ponto.
export function parseSgs(json) {
  const last = Array.isArray(json) ? json[json.length - 1] : null;
  const value = Number(String(last?.valor ?? '').replace(',', '.'));
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(last?.data || ''));
  if (!m || !Number.isFinite(value) || last.valor === '') throw new Error('Resposta inesperada do Banco Central.');
  return { value: round(value), date: `${m[3]}-${m[2]}-${m[1]}` };
}

// Série inteira (ex.: IPCA de cada mês, série 433): [{ date: 'AAAA-MM-DD', value }].
export const IPCA_MONTHLY = 433;
// Caminho do IPCA mês a mês dos últimos `meses` meses, por datas. A API do Banco Central só
// aceita até 20 valores em ".../ultimos/N" (acima disso responde 400); por datas não há esse limite.
export function ipcaMonthlyPath(now = new Date(), meses = 24) {
  const dd = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const inicio = new Date(now.getFullYear(), now.getMonth() - meses, 1);
  return `/api/bcb/bcdata.sgs.${IPCA_MONTHLY}/dados?formato=json&dataInicial=${dd(inicio)}&dataFinal=${dd(now)}`;
}
export function parseSgsList(json) {
  if (!Array.isArray(json)) throw new Error('Resposta inesperada do Banco Central.');
  return json
    .map(p => {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(p?.data || ''));
      const value = Number(String(p?.valor ?? '').replace(',', '.'));
      return m && p.valor !== '' && Number.isFinite(value) ? { date: `${m[3]}-${m[2]}-${m[1]}`, value } : null;
    })
    .filter(Boolean);
}

// Mais de 12 horas desde a última busca: hora de buscar de novo.
export const ratesStale = (saved, now = Date.now()) => saved?.fetched_at == null || now - saved.fetched_at > 12 * 3600 * 1000;

// Buckets cuja taxa base está diferente da taxa oficial: Tesouro Selic usa a Selic, CDI usa o CDI.
// `balances` (opcional): { [id do bucket]: saldo }, para estimar quanto a taxa velha muda por mês.
// `rate_follows` (opcional no bucket): bucket "custom" que na prática segue o CDI ou a Selic
// (ex.: conta que rende 100% do CDI) também entra na conferência.
export function rateSuggestions(buckets = [], rates, { balances = {}, now = new Date() } = {}) {
  if (!rates) return [];
  const source = { selic: rates.selic, cdi: rates.cdi };
  const typeOf = b => (source[b.rate_type] ? b.rate_type : source[b.rate_follows] ? b.rate_follows : null);
  return buckets
    .filter(b => {
      const t = typeOf(b);
      return t && source[t]?.value != null && round(Number(b.base_rate) || 0) !== source[t].value;
    })
    .map(b => {
      const t = typeOf(b);
      const from = Number(b.base_rate) || 0;
      const to = source[t].value;
      const pctOfBase = b.rate_type === 'cdi' ? (Number(b.cdi_percentage) || 100) / 100 : 1;
      const balance = Number(balances[b.id]) || 0;
      const since = b.rate_updated_date ? Math.max(0, Math.round((now - new Date(`${b.rate_updated_date}T00:00:00`)) / 86400000)) : null;
      return {
        bucket: b,
        from,
        to,
        date: source[t].date,
        label: SERIES[t].label,
        days: since,
        // Diferença aproximada no saldo por mês, se a taxa velha continuar cadastrada.
        monthly: round((balance * (to - from) * pctOfBase) / 100 / 12)
      };
    });
}
