// Início no layout da prévia aprovada: conta corrente + gasto rápido + calendário em cima,
// patrimônio investido com o gráfico fluido, meta, buckets, carteira e últimas movimentações.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownRight, ArrowUpRight, Clock, Sprout, TrendingUp, Wallet } from 'lucide-react';
import MonthCalendar from '@/components/conta/MonthCalendar';
import { CifraHere } from '@/components/cifra/CifraStrip';
import { CifraBadge, GLOW, useGlow } from '@/components/cifra/CifraContext';
import QuickExpense from '@/components/conta/QuickExpense';
import useAccount from '@/hooks/useAccount';
import useSetting from '@/hooks/useSetting';
import useInvestments from '@/hooks/useInvestments';
import useAssistant from '@/hooks/useAssistant';
import useMarketRates from '@/hooks/useMarketRates';
import useGoalBasis from '@/hooks/useGoalBasis';
import { investedTimeline } from '@/hooks/useCifra';
import { goalCurrent, portfolioNet } from '@/lib/goals';
import RatesNotice from '@/components/cards/RatesNotice';
import BudgetAlert from '@/components/cards/BudgetAlert';
import ReserveThermometer from '@/components/cards/ReserveThermometer';
import { reserveSummary } from '@/lib/reserve';
import { db } from '@/db/database';
import { monthKey } from '@/lib/dates';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';
import { MILESTONE_TARGETS, SNAPSHOT_KEY, nextMilestone } from '@/lib/history';
import { brl, bucketBalance, dateLabel, monthLabel, round } from '@/lib/finance';

const RANGES = [
  { value: 3, label: '3 meses' },
  { value: 12, label: '12 meses' }
];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const shortM = m => MONTHS[Number(m.slice(5, 7)) - 1];
const pctLabel = v => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export default function Painel({ data, goTo }) {
  const { buckets, records, extras, withdrawals, stocks } = data;
  const acc = useAccount(data);
  const glowConta = useGlow('conta');
  const [range, setRange] = useState(12);
  const assistant = useAssistant();
  const market = useMarketRates();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const snapshots = useLiveQuery(async () => (await db.settings.get(SNAPSHOT_KEY))?.value || {}, []);
  const month = monthKey();

  const { list: invest, total: totalInvested, gain: totalGain } = useInvestments(data);

  // Linha do tempo do patrimônio investido (total menos a conta corrente). A mesma da Cifra.
  const points = useMemo(
    () => investedTimeline({ buckets, records, extras, withdrawals, stocks }, month, snapshots || {}, acc.account?.id || null),
    [buckets, records, extras, withdrawals, stocks, snapshots, month, acc.account?.id]
  );
  const shown = points.slice(-range);
  const prev = points.length > 1 ? points[points.length - 2] : null;
  // O valor do card usa o saldo de hoje; a variação do mês compara com o fim do mês anterior.
  // A variação do mês separa o que você aportou do que o dinheiro rendeu: antes o "▲ X% no mês"
  // somava os dois, e um aporte de R$ 600 parecia rendimento.
  const monthDelta = prev ? round(totalInvested - prev.balance) : null;
  const monthFlow = points.length ? points[points.length - 1].flow || 0 : 0;
  // Só dá para chamar de "rendimento" quando o fim do mês anterior tem a foto (ações pela cotação).
  // Sem foto, o mês anterior foi recalculado com as ações pelo custo, e a valorização acumulada
  // delas apareceria como rendimento deste mês: aí mostra só a variação.
  const hasStocks = stocks.some(st => (st.contributions || []).length);
  const earnedOk = prev?.source === 'foto' || !hasStocks;
  const monthEarned = monthDelta != null ? round(monthDelta - monthFlow) : null;
  const monthPct = prev?.balance > 0 ? ((earnedOk ? monthEarned : monthDelta) / prev.balance) * 100 : null;
  const pctUp = (earnedOk ? monthEarned : monthDelta) >= 0;

  const st = contributionPlan(buckets, { records, extras, stocks }, month, plan?.monthly || 0);
  // Meta: o mesmo patrimônio do painel de metas (bruto ou líquido, a escolha vale para o app todo).
  const goalCfg = useGoalBasis();
  const goalNow = useMemo(
    () => goalCurrent(goalCfg.basis, { invested: totalInvested, net: goalCfg.basis === 'liquido' ? portfolioNet(data) : null }),
    [goalCfg.basis, totalInvested, data]
  );
  const goal = goalCfg.loading ? null : nextMilestone(goalNow);
  const reserve = assistant.loading
    ? null
    : reserveSummary({
        buckets,
        records,
        extras,
        withdrawals,
        settings: assistant.settings,
        average: assistant.bills.average,
        contribution: assistant.suggestion.contribution
      });
  const next = MILESTONE_TARGETS.filter(t => t > (goal?.target || Infinity));

  return (
    <div className="space-y-5">
      <div className="rise flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted">
            {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())}
          </p>
          <h1 className="text-[30px] font-bold leading-tight tracking-tight">{greeting()}</h1>
        </div>
        <div className="flex gap-1 rounded-xl border border-line bg-surface p-1" role="group" aria-label="Período do gráfico">
          {RANGES.map(r => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              aria-pressed={range === r.value}
              className={`min-h-[36px] rounded-lg px-3.5 text-[13px] font-semibold transition ${range === r.value ? 'bg-accent/15 text-accent' : 'text-muted hover:text-ink'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <CifraHere />

      <RatesNotice
        market={market}
        buckets={buckets}
        updateRate={data.updateRate}
        balances={Object.fromEntries(
          buckets.filter(b => b.kind !== 'stocks').map(b => [b.id, bucketBalance(b, data.records, data.extras, data.withdrawals).balance])
        )}
      />
      <BudgetAlert assistant={assistant} goTo={goTo} />

      {/* Conta corrente + gasto rápido | calendário */}
      <div className="flex flex-wrap gap-4">
        {acc.account ? (
          <section className={`card hero rise flex min-w-0 flex-[2_1_520px] flex-col gap-4 p-6 transition-shadow ${glowConta ? GLOW : ''}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium text-muted">Conta corrente · saldo hoje</span>
                <span className={`num text-[clamp(34px,5vw,46px)] font-extrabold leading-none ${acc.balance < 0 ? 'text-bad' : ''}`}>{brl(acc.balance)}</span>
                <IncomeLine acc={acc} />
              </div>
              <button onClick={() => goTo('conta')} className="rounded-full border border-line px-2.5 py-1 text-xs text-muted hover:text-ink">
                Ver extrato
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <Tile label="Entrou no mês" value={brl(acc.flow?.in || 0)} cls="text-accent" />
              <Tile label="Saiu no mês" value={brl(acc.flow?.out || 0)} cls="text-bad" />
              <Tile label="Previsto no fim do mês" value={brl(acc.projected ?? acc.balance)} badge="previsto" />
            </div>
            <div className="border-t border-line pt-4">
              <QuickExpense
                bare
                onUndo={row => data.deleteWithdrawal(row.id)}
                recent={(acc.statement || []).filter(r => r.date === acc.today && r.source === 'withdrawal' && !r.row?.origin && r.kind === 'gasto')}
                onDelete={r => data.deleteWithdrawal(r.id)}
              />
            </div>
          </section>
        ) : (
          <button onClick={() => goTo('conta')} className="card hero rise flex min-w-0 flex-[2_1_520px] items-center gap-4 p-6 text-left">
            <Wallet size={28} className="shrink-0 text-accent" />
            <span>
              <strong className="text-lg">Ative a conta corrente</strong>
              <span className="block text-sm text-muted">O Caixa vira seu saldo geral: salário entra sozinho, contas pagas e aportes saem sozinhos.</span>
            </span>
          </button>
        )}
        <div className="rise min-w-0 flex-[1_1_300px]">
          <MonthCalendar month={month} today={acc.today} incomes={acc.incomes} bills={acc.bills} />
        </div>
      </div>

      {/* Patrimônio investido | KPIs */}
      <div className="flex flex-wrap gap-4">
        <section className="card hero rise flex min-w-0 flex-[2_1_520px] flex-col gap-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-muted">Patrimônio investido</span>
              <span className="num text-[clamp(34px,5vw,46px)] font-extrabold leading-none">{brl(totalInvested)}</span>
              {monthDelta != null && (
                <span className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className={`num rounded-full px-2.5 py-0.5 font-bold ${pctUp ? 'bg-accent/10 text-accent' : 'bg-bad/10 text-bad'}`}>
                    {pctUp ? '▲' : '▼'} {pctLabel(Math.abs(monthPct || 0))} {earnedOk ? 'de rendimento no mês' : 'no mês'}
                  </span>
                  <span className="text-muted">
                    {monthDelta >= 0 ? '+' : '−'}
                    {brl(Math.abs(monthDelta))} desde 1º de {monthLabel(month).split(' ')[0].toLowerCase()}
                    {Math.abs(monthFlow) >= 0.005 &&
                      (earnedOk
                        ? ` (${monthFlow >= 0 ? '+' : '−'}${brl(Math.abs(monthFlow))} de aportes, ${monthEarned >= 0 ? '+' : '−'}${brl(Math.abs(monthEarned))} rendendo)`
                        : ` (inclui ${monthFlow >= 0 ? '+' : '−'}${brl(Math.abs(monthFlow))} de aportes)`)}
                  </span>
                </span>
              )}
            </div>
            <button onClick={() => goTo('evolucao')} className="btn-secondary min-h-[44px]">
              Ver evolução completa →
            </button>
          </div>
          <FlowChart points={shown} />
        </section>
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <Kpi
            icon={TrendingUp}
            tone="accent"
            label="Rendimento acumulado"
            value={brl(totalGain)}
            sub="juros e valorização desde o início"
            valueCls={totalGain >= 0 ? 'text-accent' : 'text-bad'}
            badge="rendimento"
          />
          <Kpi
            icon={ArrowUpRight}
            tone="info"
            label="Aporte do mês"
            value={brl(st.actual)}
            sub={st.planned > 0 ? `${Math.round((st.actual / st.planned) * 100)}% dos ${brl(st.planned)} previstos` : 'defina o plano em Análises'}
            badge="aporte-mes"
          />
          <Kpi
            icon={Clock}
            tone="warn"
            label="Rendimento da conta"
            value={brl(acc.account ? acc.yield : 0)}
            sub={acc.account ? (acc.pending > 0 ? `${brl(acc.pending)} a creditar` : 'rende sobre o dinheiro parado') : 'ative a conta corrente'}
          />
        </div>
      </div>

      {/* Meta | termômetro da reserva */}
      <div className="flex flex-wrap gap-4">
        {goal && (
          <section className="card rise flex min-w-0 flex-[2_1_420px] flex-col gap-2.5 px-5 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[15px] font-bold">Rumo aos {brl(goal.target).replace(',00', '')}</span>
              <span className="num text-[13px] text-muted">
                {brl(goalNow)}
                {goalCfg.basis === 'liquido' ? ' líquido' : ''} de {brl(goal.target)} · faltam {brl(goal.missing)}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted/10">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-700 to-emerald-400" style={{ width: `${goal.progress}%` }} />
            </div>
            <div className="flex justify-between text-xs text-faint">
              <span>{pctLabel(goal.progress)} da meta</span>
              {next.length > 0 && <span>Próximas: {next.map(t => (t >= 1e6 ? 'R$ 1 milhão' : `R$ ${t / 1000} mil`)).join(' · ')}</span>}
            </div>
          </section>
        )}
        {reserve && (
          <div className="flex min-w-0 flex-[1_1_300px] flex-col">
            <ReserveThermometer summary={reserve} onOpen={() => goTo('carteira')} />
          </div>
        )}
      </div>

      {/* Buckets */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Seus investimentos</h2>
        <span className="text-xs text-faint">Barra fina = quanto do plano de aporte este bucket já representa</span>
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
        {invest.map(x => {
          const share = totalInvested > 0 ? Math.max(0, (x.value / totalInvested) * 100) : 0;
          const target = Number(x.b.percentage) || 0;
          // Fatia esperada da carteira INVESTIDA: o % do plano sem a parte que fica na conta corrente.
          // Antes a barra comparava com o % do plano inteiro e nunca fechava 100%.
          const investedPct = 100 - (Number(acc.account?.percentage) || 0);
          const targetShare = investedPct > 0 ? (target / investedPct) * 100 : target;
          return (
            <BucketGlow key={x.b.id} id={x.b.id}>
              <button onClick={() => goTo(x.stocks ? 'acoes' : `bucket/${x.b.id}`)} className="card rise flex h-full w-full flex-col gap-3 p-[18px] text-left">
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.b.color }} />
                    <span className="font-semibold leading-tight">{x.b.name}</span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-line px-2 py-0.5 text-xs text-muted">
                    {pctLabel(target)} do aporte
                  </span>
                </span>
                <span className="num text-2xl font-bold">{brl(x.value)}</span>
                <span className="flex w-full justify-between text-xs">
                  <span className="text-muted">{pctLabel(share)} da carteira</span>
                  <span className={`num font-semibold ${x.gain >= 0 ? 'text-accent' : 'text-bad'}`}>
                    {x.gain >= 0 ? '+' : '−'}
                    {brl(Math.abs(x.gain))}
                  </span>
                </span>
                <span className="block h-[5px] w-full overflow-hidden rounded-full bg-muted/10">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${Math.min(100, targetShare > 0 ? (share / targetShare) * 100 : 0)}%`, background: x.b.color }}
                  />
                </span>
              </button>
            </BucketGlow>
          );
        })}
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))]">
        <Donut items={invest} total={totalInvested} />
        <Moves acc={acc} goTo={goTo} />
      </div>
    </div>
  );
}

function IncomeLine({ acc }) {
  const got = (acc.incomes || []).filter(i => i.date <= acc.today);
  const nextIn = (acc.incomes || []).find(i => i.date > acc.today);
  if (got.length) {
    const last = got[got.length - 1];
    return (
      <span className="text-[13px] text-muted">{`${last.label} de ${monthLabel(acc.month).split(' ')[0].toLowerCase()} entrou em ${dateLabel(last.date).slice(0, 5)}`}</span>
    );
  }
  if (nextIn) return <span className="text-[13px] text-muted">{`${nextIn.label} entra em ${dateLabel(nextIn.date).slice(0, 5)} (${brl(nextIn.amount)})`}</span>;
  return <span className="text-[13px] text-muted">Cadastre o salário na Conta corrente para ele entrar sozinho</span>;
}

function Tile({ label, value, cls = '', badge }) {
  const glow = useGlow(badge);
  return (
    <div className={`tile flex flex-col gap-0.5 transition-shadow ${glow ? GLOW : ''}`}>
      <span className="text-xs text-muted">{label}</span>
      <span className={`num font-bold ${cls}`}>{value}</span>
      {badge && <CifraBadge id={badge} className="mt-1" />}
    </div>
  );
}

// Card do bucket com o selo da Cifra embaixo (fora do botão, para não aninhar botões).
function BucketGlow({ id, children }) {
  const glow = useGlow(id);
  return (
    <div className={`flex flex-col gap-2 rounded-[20px] transition-shadow ${glow ? GLOW : ''}`}>
      {children}
      <CifraBadge id={id} className="ml-3 -mt-1 mb-1" />
    </div>
  );
}

const TONES = { accent: 'bg-accent/10 text-accent', info: 'bg-info/10 text-info', warn: 'bg-warn/10 text-warn' };
function Kpi({ icon: Icon, tone, label, value, sub, valueCls = '', badge }) {
  const glow = useGlow(badge);
  return (
    <section className={`card rise flex items-center gap-3.5 px-5 py-[18px] transition-shadow ${glow ? GLOW : ''}`}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>
        <Icon size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13px] text-muted">{label}</span>
        <span className={`num text-[22px] font-bold ${valueCls}`}>{value}</span>
        <span className="text-xs text-faint">{sub}</span>
        {badge && <CifraBadge id={badge} className="mt-1.5" />}
      </div>
    </section>
  );
}

// Curva suave do patrimônio + linha tracejada do que saiu do bolso. Passe o mouse para ver o mês.
function FlowChart({ points }) {
  const [hover, setHover] = useState(-1);
  if (points.length < 2) return <p className="py-10 text-center text-sm text-muted">O gráfico aparece a partir do segundo mês com aportes.</p>;
  const vals = points.flatMap(p => [p.balance, p.invested]);
  const max = Math.max(...vals) * 1.05,
    min = Math.max(0, Math.min(...vals) * 0.9);
  const n = points.length;
  const x = i => (i / (n - 1)) * 600;
  const y = v => 190 - ((v - min) / (max - min || 1)) * 175;
  const line = arr =>
    arr.reduce((d, v, i) => (i ? `${d} C${(x(i - 1) + x(i)) / 2} ${y(arr[i - 1])} ${(x(i - 1) + x(i)) / 2} ${y(v)} ${x(i)} ${y(v)}` : `M0 ${y(v)}`), '');
  const bal = points.map(p => p.balance);
  const lineD = line(bal);
  const tip = hover >= 0 ? points[hover] : null;
  return (
    <>
      <div className="relative h-[210px]">
        <svg
          viewBox="0 0 600 200"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          role="img"
          aria-label="Evolução do patrimônio e do valor aportado"
        >
          <defs>
            <linearGradient id="painel-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#10B981" stopOpacity=".35" />
              <stop offset="1" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 50H600M0 100H600M0 150H600" stroke="rgb(var(--line))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={`${lineD} L600 200 L0 200 Z`} fill="url(#painel-area)" />
          <path
            d={line(points.map(p => p.invested))}
            fill="none"
            stroke="rgb(var(--faint))"
            strokeWidth="1.5"
            strokeDasharray="5 5"
            vectorEffect="non-scaling-stroke"
          />
          <path d={lineD} fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {tip && <path d={`M${x(hover)} 0V200`} stroke="rgb(var(--line))" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        </svg>
        {tip && (
          <div
            className="pointer-events-none absolute top-1 z-10 rounded-xl border border-line bg-surface px-3 py-2 shadow-lg"
            style={{ left: `clamp(0px, calc(${(hover / (n - 1)) * 100}% - 70px), calc(100% - 150px))` }}
          >
            <div className="text-xs text-muted">{monthLabel(tip.month)}</div>
            <div className="num font-bold">{brl(tip.balance)}</div>
            <div className="num text-xs text-muted">Aportado {brl(tip.invested)}</div>
          </div>
        )}
        <div className="absolute inset-0 flex" onMouseLeave={() => setHover(-1)}>
          {points.map((p, i) => (
            <button
              key={p.month}
              type="button"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              aria-label={`${monthLabel(p.month)}: ${brl(p.balance)}`}
              className="flex-1 bg-transparent"
            />
          ))}
        </div>
      </div>
      <div className="flex justify-between text-[11px] text-faint">
        {points.map(p => (
          <span key={p.month}>{shortM(p.month)}</span>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-3.5 rounded bg-emerald-500" />
          Patrimônio
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3.5 border-t-2 border-dashed border-faint" />
          Quanto saiu do seu bolso
        </span>
        <span>Passe o mouse no gráfico</span>
      </div>
    </>
  );
}

function Donut({ items, total }) {
  const [seg, setSeg] = useState(-1);
  const C = 2 * Math.PI * 60;
  const parts = items.filter(x => x.value > 0);
  let acc = 0;
  const segs = parts.map((x, i) => {
    const frac = total > 0 ? x.value / total : 0;
    const s = { ...x, i, frac, dash: `${frac * C} ${C}`, off: -acc * C };
    acc += frac;
    return s;
  });
  const sel = seg >= 0 ? segs[seg] : null;
  return (
    <section className="card rise flex flex-col gap-3.5 px-[22px] py-5">
      <span className="text-[15px] font-bold">Do que é feita sua carteira</span>
      <div className="flex flex-wrap items-center gap-5">
        <div className="relative h-40 w-40 flex-none">
          <svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="Divisão da carteira por bucket" className="-rotate-90">
            <circle cx="80" cy="80" r="60" fill="none" stroke="rgb(var(--muted) / 0.1)" strokeWidth="18" />
            {segs.map(s => (
              <circle
                key={s.b.id}
                cx="80"
                cy="80"
                r="60"
                fill="none"
                stroke={s.b.color}
                strokeWidth={seg === s.i ? 22 : 18}
                strokeDasharray={s.dash}
                strokeDashoffset={s.off}
                style={{ opacity: seg >= 0 && seg !== s.i ? 0.35 : 1, transition: 'all .2s' }}
              />
            ))}
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <span className="text-xs text-muted">{sel ? sel.b.name : 'Total'}</span>
            <span className="num text-[17px] font-bold">{brl(sel ? sel.value : total)}</span>
          </div>
        </div>
        <div className="flex flex-[1_1_180px] flex-col gap-0.5" onMouseLeave={() => setSeg(-1)}>
          {segs.map(s => (
            <button
              key={s.b.id}
              type="button"
              onMouseEnter={() => setSeg(s.i)}
              onFocus={() => setSeg(s.i)}
              className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] hover:bg-muted/10"
            >
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.b.color }} />
              <span className="flex-1 truncate">{s.b.name}</span>
              <span className="num font-semibold">{pctLabel(s.frac * 100)}</span>
              <span className="num w-[76px] whitespace-nowrap text-right text-faint">plano {pctLabel(s.b.percentage)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Moves({ acc, goTo }) {
  const rows = (acc.statement || []).slice(0, 6);
  return (
    <section className="card rise flex flex-col gap-1.5 px-[22px] py-5">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[15px] font-bold">Últimas movimentações</span>
        <button onClick={() => goTo('conta')} className="text-[13px] font-semibold text-accent">
          Ver todas
        </button>
      </div>
      {!rows.length && (
        <p className="py-4 text-sm text-muted">{acc.account ? 'Nenhuma movimentação ainda.' : 'Ative a conta corrente para ver as movimentações aqui.'}</p>
      )}
      {rows.map(r => {
        const inflow = r.amount > 0;
        return (
          <div key={r.id} className="flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-muted/10">
            <span
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${inflow ? 'bg-accent/10 text-accent' : r.transferTo || r.kind === 'aporte' ? 'bg-info/10 text-info' : 'bg-bad/10 text-bad'}`}
            >
              {inflow ? <ArrowDownRight size={15} /> : r.transferTo || r.kind === 'aporte' ? <Sprout size={15} /> : <ArrowUpRight size={15} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{r.label}</span>
              <span className="text-xs text-faint">
                {dateLabel(r.date).slice(0, 5)}
                {r.category ? ` · ${r.category}` : ''}
              </span>
            </span>
            <span className={`num whitespace-nowrap font-semibold ${inflow ? 'text-accent' : ''}`}>
              {inflow ? '+' : '−'}
              {brl(Math.abs(r.amount))}
            </span>
          </div>
        );
      })}
    </section>
  );
}
