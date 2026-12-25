// Investimentos > Visão geral (layout da prévia): hoje x plano de aporte e um cartão por bucket.
// As outras abas (FIIs e Ações e cada bucket) são as páginas de sempre.
import { useState } from 'react';
import { ArrowUpRight, Plus, Scale } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import BucketForm from '@/components/forms/BucketForm';
import { PageHeader } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import useInvestments from '@/hooks/useInvestments';
import BankCheckAll from '@/components/rendimento/BankCheckAll';
import QuickMoveForm from '@/components/rendimento/QuickMoveForm';
import useQuickMove from '@/components/rendimento/useQuickMove';
import { withdrawalCategories } from '@/lib/withdrawalCategories';
import { withCheck } from '@/lib/bankCheck';
import { brl, bucketBalance } from '@/lib/finance';
import { isAccount } from '@/lib/account';
import { portfolioNet } from '@/lib/goals';

const pctLabel = v => `${(Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export default function Investimentos({ data, goTo }) {
  const { list, total } = useInvestments(data);
  const run = useAction();
  const [adding, setAdding] = useState(false);
  const [checking, setChecking] = useState(false);
  const [move, setMove] = useState(null);
  const quick = useQuickMove(data);
  const net = portfolioNet(data);
  const netOf = id => net.items.find(x => x.b.id === id);
  const planSum = list.reduce((s, x) => s + (Number(x.b.percentage) || 0), 0) || 1;
  const rows = list.map(x => ({
    ...x,
    real: total > 0 ? Math.max(0, (x.value / total) * 100) : 0,
    plan: ((Number(x.b.percentage) || 0) / planSum) * 100
  }));
  // O bucket mais abaixo do plano (em pontos percentuais) recebe a dica.
  const behind = rows.filter(r => r.plan > 0).sort((a, b) => a.real - a.plan - (b.real - b.plan))[0];
  const open = x => goTo(x.stocks ? 'acoes' : `bucket/${x.b.id}`);

  return (
    <div className="space-y-5">
      <PageHeader title="Investimentos" subtitle="Tudo que você investiu, por bucket. Cada aba é a página do bucket.">
        <button onClick={() => setChecking(true)} className="btn-secondary min-h-[40px]">
          <Scale size={16} /> Conferir com o banco
        </button>
        <button onClick={() => setAdding(true)} className="btn-secondary min-h-[40px]">
          <Plus size={16} /> Novo bucket
        </button>
      </PageHeader>

      <section className="card rise flex flex-col gap-3.5 rounded-[20px] p-[22px]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[15px] font-bold">Hoje x plano de aporte</span>
          <span className="num text-[22px] font-extrabold">{brl(total)}</span>
        </div>
        <span className="text-xs text-muted">Hoje</span>
        <div className="flex h-[22px] gap-0.5 overflow-hidden rounded-lg">
          {rows
            .filter(r => r.real > 0)
            .map(r => (
              <div key={r.b.id} style={{ width: `${r.real}%`, background: r.b.color }} title={`${r.b.name}: ${pctLabel(r.real)}`} />
            ))}
        </div>
        <span className="text-xs text-muted">Plano</span>
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-md" style={{ opacity: 0.55 }}>
          {rows
            .filter(r => r.plan > 0)
            .map(r => (
              <div key={r.b.id} style={{ width: `${r.plan}%`, background: r.b.color }} title={`${r.b.name}: plano ${pctLabel(r.plan)}`} />
            ))}
        </div>
        <div className="flex flex-wrap gap-4 text-[13px]">
          {rows.map(r => (
            <span key={r.b.id} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: r.b.color }} />
              {r.b.name}{' '}
              <span className="num text-muted">
                {pctLabel(r.real)} · plano {pctLabel(r.plan)}
              </span>
            </span>
          ))}
        </div>
        {behind && behind.real < behind.plan - 1 && (
          <span className="tile text-[13px] text-muted">{behind.b.name} está abaixo do plano: o próximo aporte pode ir mais para lá.</span>
        )}
      </section>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
        {rows.map(r => (
          <article key={r.b.id} className="card rise flex flex-col gap-2.5 p-[18px]">
            <button type="button" onClick={() => open(r)} className="flex flex-col gap-2.5 text-left">
              <span className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.b.color }} />
                <span className="font-semibold">{r.b.name}</span>
              </span>
              <span className="num text-2xl font-bold">{brl(r.value)}</span>
              <span className="flex w-full justify-between text-xs">
                <span className="text-muted">
                  {pctLabel(r.b.percentage)} do aporte · {pctLabel(r.real)} da carteira
                </span>
                <span className={`num font-semibold ${r.gain < 0 ? 'text-bad' : 'text-accent'}`}>
                  {r.gain >= 0 ? '+' : '−'}
                  {brl(Math.abs(r.gain))}
                </span>
              </span>
              {netOf(r.b.id)?.tax > 0 && (
                <span className="text-xs text-muted">
                  Líquido se resgatar hoje: <strong className="num text-ink">{brl(netOf(r.b.id).net)}</strong>
                </span>
              )}
              <span className="text-[13px] font-semibold text-accent">Abrir página →</span>
            </button>
            {!r.stocks && r.b.rate_type !== 'fed' && (
              <div className="flex gap-2 border-t border-line pt-2.5">
                <button type="button" className="btn-secondary flex-1 py-1.5 text-xs" onClick={() => setMove({ bucket: r.b, value: r.value, kind: 'aporte' })}>
                  <Plus size={14} /> Aporte
                </button>
                <button type="button" className="btn-secondary flex-1 py-1.5 text-xs" onClick={() => setMove({ bucket: r.b, value: r.value, kind: 'saque' })}>
                  <ArrowUpRight size={14} /> Saque
                </button>
              </div>
            )}
          </article>
        ))}
      </div>

      <Modal open={!!move} title="Lançar aporte ou saque" subtitle={move?.bucket.name} onClose={() => setMove(null)}>
        {move && (
          <QuickMoveForm
            bucket={move.bucket}
            balance={move.value}
            initial={move.kind}
            categories={withdrawalCategories(data.withdrawals)}
            onCancel={() => setMove(null)}
            onSave={async f => {
              if (await quick.save(f, move.bucket.name)) setMove(null);
            }}
          />
        )}
      </Modal>

      <Modal open={checking} title="Conferir com o banco" subtitle="Todos os investimentos de uma vez" onClose={() => setChecking(false)} wide>
        {checking && (
          <BankCheckAll
            items={[
              // A conta corrente também confere com o banco (ela não entra no patrimônio investido).
              ...data.buckets.filter(isAccount).map(b => ({ b, value: bucketBalance(b, data.records, data.extras, data.withdrawals).balance })),
              ...rows.filter(r => !r.stocks && r.b.rate_type !== 'fed')
            ]}
            onCancel={() => setChecking(false)}
            onSave={async list => {
              const ok = await run(async () => {
                for (const { bucket, check, date } of list)
                  await data.updateBucket(bucket.id, {
                    bank_checks: withCheck(bucket, { date, bank: check.bank, app: check.app, diff: check.diff, status: check.status, adjusted: false })
                  });
              }, 'Conferência registrada.');
              if (ok) setChecking(false);
            }}
          />
        )}
      </Modal>

      <Modal open={adding} title="Novo bucket" onClose={() => setAdding(false)} wide>
        {adding && (
          <BucketForm
            onCancel={() => setAdding(false)}
            onSave={async f => {
              if (await run(() => data.addBucket(f), 'Bucket criado e percentuais rebalanceados.')) setAdding(false);
            }}
          />
        )}
      </Modal>
    </div>
  );
}
