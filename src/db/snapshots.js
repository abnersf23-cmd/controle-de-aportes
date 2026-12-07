import { db } from './database';
import { monthKey } from '@/lib/dates';
import { dropSnapshotsFrom, SNAPSHOT_KEY } from '@/lib/history';

// Um lançamento com data de um mês que já tem "foto" congelada deixaria a foto errada
// (o gráfico mostraria um ganho ou perda que não existe). Então apagamos as fotos desse mês
// em diante: esses meses voltam a ser recalculados a partir dos lançamentos.
export async function invalidateSnapshots(date) {
  if (!date) return;
  const row = await db.settings.get(SNAPSHOT_KEY);
  if (!row?.value) return;
  const next = dropSnapshotsFrom(row.value, String(date).slice(0, 7), monthKey());
  if (next !== row.value) await db.settings.put({ key: SNAPSHOT_KEY, value: next });
}
