import { useMemo, useState } from 'react';
import { Flag } from 'lucide-react';
import { PageHeader, Segmented } from '@/components/ui/Bits';
import ProjectionChart from '@/components/charts/ProjectionChart';
import Slider from '@/components/ui/Slider';
import { compactBrl } from '@/components/charts/theme';
import useSetting from '@/hooks/useSetting';
import useGoalBasis from '@/hooks/useGoalBasis';
import { investmentsOf } from '@/hooks/useInvestments';
import { isAccount } from '@/lib/account';
import { PLAN_DEFAULTS } from '@/lib/plan';
import { goalCurrent, goalGrossRate, goalsPanel, investedMonthly, portfolioNet } from '@/lib/goals';
import { brl, pct, projectionData, effectiveRate, realRate, dateLabel } from '@/lib/finance';

const eta = months =>
  months == null
    ? 'mais de 50 anos'
    : months === 0
      ? 'já atingida 🎉'
      : `${months < 12 ? `${months} ${months === 1 ? 'mês' : 'meses'}` : `${(months / 12).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} anos`} (${new Date(new Date().getFullYear(), new Date().getMonth() + months, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })})`;

export default function Projecao({ data }) {
  const { records } = data;
  // Mesmas escolhas das metas do app inteiro (bruto/líquido, retorno de FIIs e Ações, inflação).
  const g = useGoalBasis();
  const o = g.projection;
  const saveOpts = g.saveProjection;
  const market = g.market;
  const [plan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const average = records.length ? records.reduce((s, r) => s + r.planned_total, 0) / records.length : 0;
  // Padrão: o aporte do plano (o mesmo das metas). Sem plano, a média dos meses registrados.
  const planMonthly = Number(plan?.monthly) || 0;
  const base = planMonthly > 0 ? planMonthly : average;
  const baseLabel = planMonthly > 0 ? 'seu plano' : 'sua média';
  const [manual, setManual] = useState('');
  const [horizon, setHorizon] = useState(12);
  const monthly = manual === '' ? base : Number(manual);
  const ipca = g.ipca;
  const inflation = g.inflation;
  // Só investimentos: a conta corrente fica de fora (é o dinheiro das contas), igual ao menu.
  const buckets = useMemo(() => data.buckets.filter(b => !isAccount(b) && !b.archived), [data.buckets]);
  const stockBucket = buckets.find(b => b.kind === 'stocks');
  const rates = useMemo(() => (stockBucket ? { [stockBucket.id]: Number(o.stockReturn) || 0 } : {}), [stockBucket, o.stockReturn]);
  // Saldo de hoje por investimento, como no menu (FIIs e Ações pela cotação).
  const inv = useMemo(() => investmentsOf(data), [data]);
  const start = useMemo(() => Object.fromEntries(inv.list.map(x => [x.b.id, x.value])), [inv]);
  const current = inv.total;
  // Parte do aporte que vai para investimentos (a parte da conta corrente fica na conta).
  const invMonthly = investedMonthly(data.buckets, monthly);
  const rows = useMemo(
    () =>
      projectionData(buckets, monthly, horizon, { start: o.fromCurrent ? start : {}, rates, inflation }).map((r, i) => ({
        ...r,
        'Você aportou': Math.round((invMonthly * (i + 1) + (o.fromCurrent ? current : 0)) * 100) / 100
      })),
    [buckets, monthly, invMonthly, horizon, o.fromCurrent, start, rates, inflation, current]
  );
  const avgRate = goalGrossRate(data.buckets, g.stockReturn);
  const net = useMemo(() => (g.basis === 'liquido' ? portfolioNet(data) : null), [g.basis, data]);
  const goalNow = goalCurrent(g.basis, { invested: current, net });
  const panel = goalsPanel({
    current: goalNow,
    monthly,
    buckets: data.buckets,
    inflation,
    basis: g.basis,
    stockReturn: g.stockReturn,
    extra: (data.goals || []).map(x => x.target_amount)
  });
  const goals = panel.rows;
  const marks = [6, 12, 24, 60, 120, 240, 360].filter(m => m <= horizon);

  return (
    <div className="space-y-5">
      <PageHeader title="Projeção de crescimento" subtitle="Simule seus aportes com a taxa atual de cada bucket, descontando a inflação.">
        <Segmented
          value={horizon}
          onChange={setHorizon}
          options={[
            { value: 12, label: '1 ano' },
            { value: 24, label: '2 anos' },
            { value: 60, label: '5 anos' },
            { value: 120, label: '10 anos' },
            { value: 360, label: '30 anos' }
          ]}
        />
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <section className="card space-y-4 p-5">
          <div className="space-y-1">
            {/* Arraste para ver na hora como o aporte muda o futuro. Em branco = sua média. */}
            <Slider
              label="Aporte mensal (R$)"
              value={manual === '' ? String(Math.round(base)) : manual}
              onChange={setManual}
              min={0}
              max={Math.max(5000, Math.ceil((base * 2) / 1000) * 1000)}
              step={50}
              format={compactBrl}
            />
            <p className="text-xs text-faint">
              {manual === '' ? (
                `Usando ${baseLabel}: ${brl(base)} por mês${planMonthly > 0 ? '' : ` (${records.length} meses registrados)`}.`
              ) : (
                <button type="button" onClick={() => setManual('')} className="font-semibold text-accent hover:underline">
                  Voltar para {baseLabel} ({brl(base)})
                </button>
              )}
            </p>
          </div>
          <label className="label">
            Inflação esperada (% a.a.)
            <input
              type="number"
              min="0"
              step="0.1"
              value={o.inflation ?? ''}
              onChange={e => saveOpts({ inflation: e.target.value === '' ? null : Number(e.target.value) })}
              placeholder={ipca ? `IPCA 12 meses: ${ipca.value}` : 'ex.: 4,5'}
              className="field"
            />
            <span className="mt-1 block font-normal text-faint">
              {o.inflation != null
                ? 'Apague para usar o IPCA do Banco Central.'
                : ipca
                  ? `Usando o IPCA de 12 meses do Banco Central (${pct(ipca.value)}, ${dateLabel(ipca.date)}).`
                  : market.loading
                    ? 'Buscando o IPCA no Banco Central…'
                    : 'Sem IPCA salvo: digite um valor.'}
            </span>
          </label>
          {stockBucket && (
            <label className="label">
              Retorno esperado de FIIs e Ações (% a.a.)
              <input
                type="number"
                min="0"
                step="0.1"
                value={o.stockReturn || ''}
                onChange={e => saveOpts({ stockReturn: Number(e.target.value) || 0 })}
                placeholder="0"
                className="field"
              />
              <span className="mt-1 block font-normal text-faint">Ex.: o dividend yield médio da sua carteira. Em branco, entra como 0%.</span>
            </label>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!o.fromCurrent}
              onChange={e => saveOpts({ fromCurrent: e.target.checked })}
              className="h-4 w-4 accent-[rgb(var(--accent))]"
            />
            Começar do patrimônio atual ({brl(current)})
          </label>
          <details className="group">
            <summary className="cursor-pointer text-sm font-semibold text-muted hover:text-ink">Taxas usadas (média {pct(avgRate)} a.a.)</summary>
            <div className="mt-2">
              <ul className="space-y-1.5">
                {buckets.map(b => (
                  <li key={b.id} className="flex justify-between text-sm">
                    <span className="text-muted">
                      {b.icon} {b.name} <span className="text-faint">({pct(b.percentage)})</span>
                    </span>
                    <strong>{pct(rates[b.id] ?? effectiveRate(b))} a.a.</strong>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between border-t border-line pt-2 text-sm">
                <span className="text-muted">Média da carteira</span>
                <strong>
                  {pct(avgRate)} → {pct(realRate(avgRate, inflation))} real
                </strong>
              </p>
            </div>
          </details>
        </section>
        <div className="space-y-2">
          <ProjectionChart data={rows} showReal={inflation > 0} />
          <p className="px-1 text-xs text-faint">
            Simulação: supõe que as taxas, o aporte e a inflação continuam iguais. "Em dinheiro de hoje" é quanto o valor do futuro compraria hoje.
          </p>
        </div>
      </div>
      <section className="card overflow-x-auto p-5">
        <h2 className="mb-2 font-bold">Marcos no caminho</h2>
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="p-2">Em</th>
              <th className="p-2 text-right">{o.fromCurrent ? 'Hoje + aportes' : 'Saiu do bolso'}</th>
              <th className="p-2 text-right">Você vai ter</th>
              <th className="p-2 text-right">Ganho dos juros</th>
              {inflation > 0 && <th className="p-2 text-right">Em dinheiro de hoje</th>}
            </tr>
          </thead>
          <tbody>
            {marks.map(m => {
              const row = rows[m - 1] || {},
                projected = row.Total || 0,
                contributed = row['Você aportou'] || 0;
              return (
                <tr key={m} className="border-t border-line">
                  <td className="p-2 font-semibold">{m >= 12 ? `${m / 12} ano${m > 12 ? 's' : ''}` : `${m} meses`}</td>
                  <td className="p-2 text-right text-muted">{brl(contributed)}</td>
                  <td className="p-2 text-right font-semibold">{brl(projected)}</td>
                  <td className="p-2 text-right text-good">{brl(projected - contributed)}</td>
                  {inflation > 0 && <td className="p-2 text-right">{brl(row['Total em valor de hoje'])}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-bold">
          <Flag size={18} className="text-accent" /> Metas de patrimônio
        </h2>
        <p className="text-sm text-muted">
          Partindo de {brl(goalNow)} ({g.basis === 'liquido' ? 'líquido de IR' : 'bruto'}), aportando {brl(panel.monthly)}/mês em investimentos com{' '}
          {pct(panel.rate)} a.a.{g.basis === 'liquido' ? ' (já sem 15% de IR)' : ''}. As mesmas contas do painel de metas.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-2">Meta</th>
                <th className="p-2">Quando (valor de nota)</th>
                <th className="p-2">Quando (poder de compra de hoje)</th>
              </tr>
            </thead>
            <tbody>
              {goals.map(g => (
                <tr key={g.target} className="border-t border-line">
                  <td className="p-2 font-bold">{brl(g.target)}</td>
                  <td className="p-2">{monthly > 0 || g.months === 0 ? eta(g.months) : '—'}</td>
                  <td className="p-2">{monthly > 0 || g.monthsReal === 0 ? eta(g.monthsReal) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-faint">
          "Poder de compra de hoje" usa a taxa real ({pct(realRate(panel.rate, inflation))} a.a., descontando {pct(inflation)} de inflação) e supõe que você
          reajusta o aporte pela inflação todo ano. É a meta que de fato compra o que R$ 1 milhão compra hoje.
        </p>
      </section>
    </div>
  );
}
