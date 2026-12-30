// Início mais limpo (check-up de 29/12/2026, prévia aprovada): 3 números grandes à vista
// (conta corrente hoje, patrimônio investido e previsto no fim do mês) com o gasto rápido,
// a Cifra num lugar só, os próximos 7 dias, um gráfico só com os indicadores em chips e as
// seções Investimentos, Metas e reserva e Movimentações, que abrem e fecham e lembram como
// você deixou. Os avisos (taxas, orçamento, backup...) foram para o sininho no topo.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown, Sprout, Wallet } from 'lucide-react';
import { CifraHere } from '@/components/cifra/CifraStrip';
import { GLOW, useGlow } from '@/components/cifra/CifraContext';
import QuickExpense from '@/components/conta/QuickExpense';
import useAccount from '@/hooks/useAccount';
import useSetting from '@/hooks/useSetting';
import useInvestments from '@/hooks/useInvestments';
import useAssistant from '@/hooks/useAssistant';
import useGoalBasis from '@/hooks/useGoalBasis';
import { investedTimeline } from '@/hooks/useCifra';
import { goalCurrent, portfolioNet } from '@/lib/goals';
import ReserveThermometer from '@/components/cards/ReserveThermometer';
import { reserveSummary } from '@/lib/reserve';
import { db } from '@/db/database';
import { addMonths, monthKey } from '@/lib/dates';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';
import { MILESTONE_TARGETS, SNAPSHOT_KEY, nextMilestone } from '@/lib/history';
import { dayTag, nextDays } from '@/lib/nextDays';
import { brl, dateLabel, monthLabel, round } from '@/lib/finance';

const RANGES = [
  { value: 3, label: '3 meses' },
  { value: 12, label: '12 meses' }
];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const shortM = m => MONTHS[Number(m.slice(5, 7)) - 1];
const pctLabel = v => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const signed = v => `${v >= 0 ? '+' : '−'}${brl(Math.abs(v))}`;

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

// Seções que abrem e fecham: o estado fica neste computador.
const SECTIONS_KEY = 'inicio-secoes';
function useOpenSections() {
  const [open, setOpen] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(SECTIONS_KEY) || '{}') || {};
    } catch {
      return {};
    }
  });
  const toggle = (key, fallback) =>
    setOpen(o => {
      const next = { ...o, [key]: !(o[key] ?? fallback) };
      try {
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      } catch {
        /* sem localStorage: vale só até fechar */
      }
      return next;
    });
  return [open, toggle];
}

export default function Painel({ data, goTo }) {
  const { buckets, records, extras, withdrawals, stocks } = data;
  const acc = useAccount(data);
  const month = monthKey();
  const nextAcc = useAccount(data, addMonths(month, 1));
  const glowConta = useGlow('conta');
  const [range, setRange] = useState(12);
  const [open, toggle] = useOpenSections();
  const assistant = useAssistant();
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const snapshots = useLiveQuery(async () => (await db.settings.get(SNAPSHOT_KEY))?.value || {}, []);

  const { list: invest, total: totalInvested, gain: totalGain } = useInvestments(data);

  // Linha do tempo do patrimônio investido (total menos a conta corrente). A mesma da Cifra.
  const points = useMemo(
    () => investedTimeline({ buckets, records, extras, withdrawals, stocks }, month, snapshots || {}, acc.account?.id || null),
    [buckets, records, extras, withdrawals, stocks, snapshots, month, acc.account?.id]
  );
  const shown = points.slice(-range);
  const prev = points.length > 1 ? points[points.length - 2] : null;
  // A variação do mês separa o que você aportou do que o dinheiro rendeu. Só dá para chamar de
  // "rendimento" quando o fim do mês anterior tem a foto (ações pela cotação); sem foto, mostra
  // só a variação, que inclui os aportes.
  const monthDelta = prev ? round(totalInvested - prev.balance) : null;
  const monthFlow = points.length ? points[points.length - 1].flow || 0 : 0;
  const hasStocks = stocks.some(st => (st.contributions || []).length);
  const earnedOk = prev?.source === 'foto' || !hasStocks;
  const monthEarned = monthDelta != null ? round(monthDelta - monthFlow) : null;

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
  const nextGoals = MILESTONE_TARGETS.filter(t => t > (goal?.target || Infinity));
  const week = nextDays({
    today: acc.today,
    months: [
      { month: acc.month, incomes: acc.incomes, bills: acc.bills },
      { month: nextAcc.month, incomes: nextAcc.incomes, bills: nextAcc.bills }
    ]
  });
  const openBills = (acc.bills || []).filter(b => b.left > 0);
  const isOpen = (key, fallback = true) => open[key] ?? fallback;

  return (
    <div className="space-y-6">
      <div className="rise">
        <p className="text-[13px] text-muted">
          {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())}
        </p>
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">{greeting()}</h1>
      </div>
      <CifraHere />

      {/* 1. Faixa de resumo: 3 números grandes + gasto rápido */}
      {acc.account ? (
        <section aria-label="Resumo" className={`card hero rise flex flex-col gap-5 p-6 transition-shadow ${glowConta ? GLOW : ''}`}>
          <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))]">
            <Big label="Conta corrente hoje" value={brl(acc.balance)} cls={acc.balance < 0 ? 'text-bad' : ''} onClick={() => goTo('conta')}>
              <IncomeLine acc={acc} />
            </Big>
            <Big label="Patrimônio investido" value={brl(totalInvested)} onClick={() => goTo('investimentos')}>
              {monthDelta != null && (
                <span className="text-[12.5px] text-faint">
                  {earnedOk ? (
                    <>
                      <span className={`num font-semibold ${monthEarned >= 0 ? 'text-accent' : 'text-bad'}`}>{signed(monthEarned)}</span> de rendimento no mês
                    </>
                  ) : (
                    <>
                      <span className="num font-semibold">{signed(monthDelta)}</span> no mês (inclui aportes)
                    </>
                  )}
                </span>
              )}
            </Big>
            <Big
              label="Previsto no fim do mês"
              value={brl(acc.projected ?? acc.balance)}
              cls={(acc.projected ?? 0) < 0 ? 'text-bad' : ''}
              onClick={() => goTo('conta')}
            >
              <span className="text-[12.5px] text-faint">
                {openBills.length ? `depois de ${openBills.length} ${openBills.length === 1 ? 'conta' : 'contas'} a vencer` : 'todas as contas do mês pagas'}
              </span>
            </Big>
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
        <section aria-label="Resumo" className="card hero rise grid gap-5 p-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
          <Big label="Patrimônio investido" value={brl(totalInvested)} onClick={() => goTo('investimentos')} />
          <button onClick={() => goTo('conta')} className="flex items-center gap-4 rounded-2xl border border-line p-4 text-left hover:bg-surface2">
            <Wallet size={26} className="shrink-0 text-accent" />
            <span>
              <strong>Ative a conta corrente</strong>
              <span className="block text-sm text-muted">Salário entra sozinho; contas pagas e aportes saem sozinhos.</span>
            </span>
          </button>
        </section>
      )}

      {/* 4. Próximos 7 dias */}
      <section className="card rise flex flex-col gap-2 p-5" aria-label="Próximos 7 dias">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold">Próximos 7 dias</h2>
          <button onClick={() => goTo('conta/calendario')} className="btn-secondary min-h-[36px] px-3 text-[13px]">
            <CalendarDays size={15} /> Calendário completo
          </button>
        </div>
        {!week.length ? (
          <p className="py-2 text-sm text-muted">Nada entra nem vence nos próximos 7 dias.</p>
        ) : (
          <ul className="divide-y divide-line">
            {week.map(i => (
              <li key={i.key} className="flex items-center gap-3 py-2.5">
                <span className={`w-16 shrink-0 text-xs ${i.kind === 'atrasada' ? 'font-semibold text-bad' : 'text-faint'}`}>
                  {i.kind === 'atrasada' ? 'Atrasada' : dayTag(i.date, acc.today)}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {i.label}{' '}
                  <span className="text-xs text-faint">
                    {i.kind === 'entra' ? 'entra' : i.kind === 'atrasada' ? `venceu ${dayTag(i.due, acc.today)}` : 'vence'}
                    {i.partial ? ' · falta o resto' : ''}
                  </span>
                </span>
                <span className={`num whitespace-nowrap font-semibold ${i.amount > 0 ? 'text-accent' : ''}`}>{signed(i.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 6. Um gráfico só, com os indicadores em chips */}
      <section className="card rise flex flex-col gap-4 p-6" aria-label="Evolução do patrimônio">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold">Evolução do patrimônio</h2>
          <div className="flex items-center gap-2">
            <div className="flex gap-1 rounded-xl border border-line bg-surface p-1" role="group" aria-label="Período do gráfico">
              {RANGES.map(r => (
                <button
                  key={r.value}
                  onClick={() => setRange(r.value)}
                  aria-pressed={range === r.value}
                  className={`min-h-[32px] rounded-lg px-3 text-[12.5px] font-semibold transition ${range === r.value ? 'bg-accent/15 text-accent' : 'text-muted hover:text-ink'}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <button onClick={() => goTo('evolucao')} className="btn-ghost min-h-[36px] px-2 text-[13px]">
              Ver tudo →
            </button>
          </div>
        </div>
        <FlowChart points={shown} />
        <div className="flex flex-wrap gap-2">
          <Chip label="Rendimento total" value={brl(totalGain)} cls={totalGain >= 0 ? 'text-accent' : 'text-bad'} />
          <Chip
            label="Aporte do mês"
            value={brl(st.actual)}
            sub={st.planned > 0 ? `${Math.round((st.actual / st.planned) * 100)}% do plano` : 'defina o plano'}
          />
          {acc.account && <Chip label="Conta rendeu" value={brl(acc.yield)} sub={acc.pending > 0 ? `${brl(acc.pending)} a creditar` : null} />}
        </div>
      </section>

      {/* 5. Seções que abrem e fecham */}
      <Section
        id="investimentos"
        title="Investimentos"
        hint={`${invest.length} ${invest.length === 1 ? 'investimento' : 'investimentos'} · ${brl(totalInvested)}`}
        open={isOpen('investimentos')}
        onToggle={() => toggle('investimentos', true)}
      >
        <ul className="divide-y divide-line">
          {invest.map(x => {
            const share = totalInvested > 0 ? Math.max(0, (x.value / totalInvested) * 100) : 0;
            return (
              <li key={x.b.id}>
                <button
                  onClick={() => goTo(x.stocks ? 'acoes' : `bucket/${x.b.id}`)}
                  className="flex w-full items-center gap-3 rounded-lg px-1 py-3 text-left hover:bg-surface2"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.b.color }} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{x.b.name}</span>
                      <span className="num text-xs text-faint">
                        {pctLabel(share)} da carteira · plano {pctLabel(x.b.percentage)}
                      </span>
                    </span>
                    <span className="block h-1 w-full max-w-[320px] overflow-hidden rounded-full bg-muted/10">
                      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, share)}%`, background: x.b.color }} />
                    </span>
                  </span>
                  <span className={`num hidden whitespace-nowrap text-xs font-semibold sm:block ${x.gain >= 0 ? 'text-accent' : 'text-bad'}`}>
                    {signed(x.gain)}
                  </span>
                  <span className="num w-[110px] whitespace-nowrap text-right font-bold">{brl(x.value)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        id="metas"
        title="Metas e reserva"
        hint={goal ? `${pctLabel(goal.progress)} dos ${brl(goal.target).replace(',00', '')}` : ''}
        open={isOpen('metas')}
        onToggle={() => toggle('metas', true)}
      >
        <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
          {goal && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-bold">Rumo aos {brl(goal.target).replace(',00', '')}</span>
                <span className="num text-[13px] text-muted">
                  {brl(goalNow)}
                  {goalCfg.basis === 'liquido' ? ' líquido' : ''} · faltam {brl(goal.missing)}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted/10">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-700 to-emerald-400" style={{ width: `${goal.progress}%` }} />
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-xs text-faint">
                <span>{pctLabel(goal.progress)} da meta</span>
                {nextGoals.length > 0 && <span>Próximas: {nextGoals.map(t => (t >= 1e6 ? 'R$ 1 milhão' : `R$ ${t / 1000} mil`)).join(' · ')}</span>}
              </div>
            </div>
          )}
          {reserve && <ReserveThermometer summary={reserve} onOpen={() => goTo('carteira/metas')} bare />}
        </div>
      </Section>

      <Section id="movimentacoes" title="Movimentações" hint="últimas 6" open={isOpen('movimentacoes', false)} onToggle={() => toggle('movimentacoes', false)}>
        <Moves acc={acc} goTo={goTo} />
      </Section>
    </div>
  );
}

// Número grande da faixa de resumo, com uma linha pequena embaixo.
function Big({ label, value, cls = '', onClick, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <button type="button" onClick={onClick} className="w-fit text-left text-[13px] font-medium text-muted hover:text-ink">
        {label}
      </button>
      <span className={`num num-hero whitespace-nowrap text-[clamp(28px,3.2vw,38px)] font-extrabold leading-none tracking-tight ${cls}`}>{value}</span>
      {children}
    </div>
  );
}

function Chip({ label, value, sub, cls = '' }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5 rounded-full border border-line px-3 py-1.5 text-[12.5px] text-muted">
      {label} <strong className={`num text-ink ${cls}`}>{value}</strong>
      {sub && <span className="text-faint">· {sub}</span>}
    </span>
  );
}

function Section({ id, title, hint, open, onToggle, children }) {
  return (
    <section className="card no-compact rise overflow-hidden p-0" aria-labelledby={`sec-${id}`}>
      <button
        type="button"
        id={`sec-${id}`}
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`sec-${id}-body`}
        className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 text-left"
      >
        <span className="text-[15px] font-bold">{title}</span>
        <span className="flex items-center gap-2 text-[13px] text-faint">
          <span className="num">{hint}</span>
          <ChevronDown size={18} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
        </span>
      </button>
      {open && (
        <div id={`sec-${id}-body`} className="px-5 pb-5">
          {children}
        </div>
      )}
    </section>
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
      <div className="money relative h-[210px]">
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

function Moves({ acc, goTo }) {
  const rows = (acc.statement || []).slice(0, 6);
  return (
    <div className="flex flex-col gap-1">
      {!rows.length && (
        <p className="py-2 text-sm text-muted">{acc.account ? 'Nenhuma movimentação ainda.' : 'Ative a conta corrente para ver as movimentações aqui.'}</p>
      )}
      {rows.map(r => {
        const inflow = r.amount > 0;
        return (
          <div key={r.id} className="flex items-center gap-3 rounded-lg px-1 py-2 hover:bg-muted/10">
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
      {rows.length > 0 && (
        <button onClick={() => goTo('conta')} className="mt-1 w-fit text-[13px] font-semibold text-accent">
          Ver o extrato completo
        </button>
      )}
    </div>
  );
}
