// Busca Selic, CDI e IPCA na API pública do Banco Central e guarda no banco local
// (db.settings 'marketRates'). Passa pelo proxy do Vite (vite.config.js), como as cotações.
// Nada seu é enviado: só o código da série.
import { db } from '@/db/database';
import { IPCA_MONTHLY, SERIES, parseSgs, parseSgsList } from '@/lib/rates';

async function fetchSeries(code) {
  const res = await fetch(`/api/bcb/bcdata.sgs.${code}/dados/ultimos/1?formato=json`);
  if (!res.ok) throw new Error(`Banco Central indisponível (HTTP ${res.status}).`);
  return parseSgs(await res.json());
}

// Busca as três séries. As que falharem mantêm o último valor salvo (modo offline).
export async function fetchMarketRates() {
  const saved = (await db.settings.get('marketRates'))?.value || {};
  const entries = await Promise.all(
    Object.entries(SERIES).map(async ([key, s]) => {
      try {
        return [key, await fetchSeries(s.code)];
      } catch {
        return [key, saved[key] || null];
      }
    })
  );
  const next = Object.fromEntries(entries);
  // IPCA mês a mês dos últimos 24 meses: usado no ganho real. Se falhar, fica o último salvo.
  try {
    const res = await fetch(`/api/bcb/bcdata.sgs.${IPCA_MONTHLY}/dados/ultimos/24?formato=json`);
    if (!res.ok) throw new Error();
    next.ipcaMonthly = parseSgsList(await res.json());
  } catch {
    next.ipcaMonthly = saved.ipcaMonthly || [];
  }
  const ok = entries.some(([key, v]) => v && v !== saved[key]);
  if (!ok && !entries.some(([, v]) => v)) throw new Error('Não consegui buscar as taxas do Banco Central. Confira a internet.');
  // fetched_at só avança se pelo menos uma série veio nova; assim ele tenta de novo depois.
  const value = { ...next, fetched_at: ok ? Date.now() : saved.fetched_at || null };
  await db.settings.put({ key: 'marketRates', value });
  return value;
}
