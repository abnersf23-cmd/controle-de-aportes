// Análises > Retrospectiva: a foto do ano. Quanto você aportou, quanto rendeu, meses seguidos
// aportando, o mês mais forte, maior gasto por categoria e quanto a reserva cresceu.
// Só somas do que já está gravado (lib/retro.js). Com o olho fechado vira imagem sem valores.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PageHeader } from '@/components/ui/Bits';
import useAccount from '@/hooks/useAccount';
import useAssistant from '@/hooks/useAssistant';
import { investedTimeline } from '@/hooks/useCifra';
import { db } from '@/db/database';
import { SNAPSHOT_KEY } from '@/lib/history';
import { reserveSummary } from '@/lib/reserve';
import { reviewYear, yearReview } from '@/lib/retro';
import { brl, round } from '@/lib/finance';
import { monthKey } from '@/lib/dates';

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const monthName = m => MONTH_NAMES[Number(m.slice(5, 7)) - 1];
const months = n => `${(Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${Number(n) === 1 ? 'mês' : 'meses'}`;

export default function Retrospectiva({ data }) {
  const now = new Date();
  const [year, setYear] = useState(() => reviewYear(now));
  const acc = useAccount(data);
  const assistant = useAssistant();
  const snapshots = useLiveQuery(async () => (await db.settings.get(SNAPSHOT_KEY))?.value || {}, []);
  const expenses = useLiveQuery(() => db.expenses.toArray(), []);
  const r = useMemo(() => {
    if (!snapshots || !expenses || assistant.loading) return null;
    const accId = acc.account?.id || null;
    const points = investedTimeline(data, monthKey(now), snapshots, accId);
    const quick = accId ? data.withdrawals.filter(w => w.bucket_id === accId && w.type === 'gasto' && !w.origin) : [];
    const base = {
      buckets: data.buckets,
      records: data.records,
      extras: data.extras,
      withdrawals: data.withdrawals,
      settings: assistant.settings,
      average: assistant.bills.average
    };
    const endDate = new Date(year, 11, 31, 23, 59) > now ? now : new Date(year, 11, 31, 23, 59);
    const rs = reserveSummary({ ...base, asOf: new Date(year - 1, 11, 31, 23, 59) });
    const re = reserveSummary({ ...base, asOf: endDate });
    return yearReview({
      year,
      points,
      accountId: accId,
      expenses,
      quick,
      reserve: { start: rs.balance, end: re.balance, coveredStart: rs.covered, coveredEnd: re.covered },
      now
    });
  }, [data, snapshots, expenses, assistant.loading, assistant.settings, assistant.bills.average, acc.account?.id, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];
  if (!r) return null;
  const max = Math.max(...r.aportes.map(a => a.value), 1);
  return (
    <div className="space-y-5">
      <PageHeader title={`Retrospectiva ${year}`} subtitle="Seu ano em números, com o que está gravado no app.">
        <select id="retro-ano" aria-label="Ano" className="field w-auto" value={year} onChange={e => setYear(Number(e.target.value))}>
          {years.map(y => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </PageHeader>

      <section
        className="card rise rounded-[24px] p-7"
        style={{
          background:
            'radial-gradient(120% 120% at 0% 0%, rgb(var(--accent) / 0.22), transparent 55%), radial-gradient(100% 100% at 100% 100%, rgb(var(--info) / 0.16), transparent 60%), rgb(var(--surface))'
        }}
      >
        <p className="text-sm text-muted">
          Seu {year} em números{r.partial ? ' (até hoje)' : ''}
        </p>
        <h2 className="mt-2 text-[clamp(26px,4vw,40px)] font-extrabold leading-[1.1] tracking-tight">
          Você aportou <span className="num text-accent">{brl(r.total)}</span> e o dinheiro rendeu{' '}
          <span className={`num ${r.earned >= 0 ? 'text-accent' : 'text-bad'}`}>{brl(r.earned)}</span>
        </h2>
        <p className="mt-2 text-muted">
          {r.monthsWith > 0 ? `Foram ${r.monthsWith} ${r.monthsWith === 1 ? 'mês' : 'meses'} com aporte. ` : ''}O patrimônio investido passou de{' '}
          <span className="num">{brl(r.start)}</span> para <span className="num">{brl(r.end)}</span>.
          {r.withdrawn > 0 && (
            <>
              {' '}
              Saíram <span className="num">{brl(r.withdrawn)}</span> em saques e vendas.
            </>
          )}
        </p>
      </section>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))]">
        <Card
          label="Meses seguidos aportando"
          value={String(r.streak.best)}
          sub={r.streak.from ? `a partir de ${monthName(r.streak.from)}` : 'nenhum aporte no ano'}
          plain
        />
        <Card
          label="Mês mais forte"
          value={r.strongest ? monthName(r.strongest.month).replace(/^./, c => c.toUpperCase()) : '—'}
          sub={r.strongest ? <span className="num">{brl(r.strongest.value)} aportados</span> : ''}
          plain
        />
        {r.reserve && (
          <Card
            label="A reserva cresceu"
            value={`${r.reserve.growth >= 0 ? '+' : '−'}${brl(Math.abs(r.reserve.growth))}`}
            sub={assistant.bills.average > 0 ? `de ${months(round(r.reserve.coveredStart))} para ${months(round(r.reserve.coveredEnd))} de contas` : ''}
            cls={r.reserve.growth >= 0 ? 'text-accent' : 'text-bad'}
          />
        )}
        <Card
          label="Maior gasto"
          value={r.topCategory ? r.topCategory.label : '—'}
          sub={r.topCategory ? <span className="num">{`${brl(r.topCategory.value)} no ano · ${Math.round(r.topCategory.pct)}%`}</span> : 'sem gastos lançados'}
          plain
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card rise p-5" aria-label="Aporte por mês">
          <h2 className="mb-3 font-bold">Aporte por mês</h2>
          <div className="space-y-1.5">
            {r.aportes.map(a => (
              <div key={a.month} className="grid grid-cols-[34px_minmax(0,1fr)_96px] items-center gap-2 text-xs">
                <span className="text-faint">{a.label}</span>
                <span className="h-3.5 overflow-hidden rounded bg-muted/10">
                  <span className="block h-full rounded bg-accent" style={{ width: `${(a.value / max) * 100}%` }} />
                </span>
                <span className="num text-right">{brl(a.value)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card rise p-5" aria-label="Gastos por categoria">
          <h2 className="mb-3 font-bold">Para onde foi o dinheiro</h2>
          {!r.categories.length ? (
            <p className="text-sm text-muted">Sem gastos lançados neste ano.</p>
          ) : (
            <div className="space-y-2">
              {r.categories.slice(0, 6).map(c => (
                <div key={c.id} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>{c.label}</span>
                    <span className="num text-muted">
                      {brl(c.value)} · {Math.round(c.pct)}%
                    </span>
                  </div>
                  <span className="block h-1.5 overflow-hidden rounded-full bg-muted/10">
                    <span className="block h-full rounded-full" style={{ width: `${c.pct}%`, background: c.color }} />
                  </span>
                </div>
              ))}
              <p className="num pt-1 text-xs text-faint">Total do ano: {brl(r.spent)} (contas da planilha + gastos rápidos)</p>
            </div>
          )}
        </section>
      </div>
      <p className="text-xs text-faint">
        Rendeu = patrimônio investido no fim do ano − no fim do ano anterior − o dinheiro novo que entrou. FIIs e ações entram pela cotação nos meses com foto
        do patrimônio e pelo custo nos outros. Feche o olho no topo para tirar print sem os valores.
      </p>
    </div>
  );
}

function Card({ label, value, sub, cls = '', plain = false }) {
  return (
    <section className="card rise flex flex-col gap-1 p-5">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={`${plain ? '' : 'num '}text-[26px] font-extrabold leading-tight ${cls}`}>{value}</span>
      {sub && <span className="text-xs text-faint">{sub}</span>}
    </section>
  );
}
