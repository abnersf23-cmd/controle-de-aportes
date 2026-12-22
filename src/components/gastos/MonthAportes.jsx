// "Aportes do mês" (layout da prévia): uma linha por bucket com o plano, quanto já foi e o botão
// "Aportei" / "Parcial · continuar" / "Aportado". A parte da conta corrente fica na conta.
import { CifraBadge, GLOW, useGlow } from '@/components/cifra/CifraContext';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import MarkForm from '@/components/forms/MarkForm';
import { useAction } from '@/components/ui/Toast';
import useSetting from '@/hooks/useSetting';
import { PLAN_DEFAULTS, contributionPlan } from '@/lib/plan';
import { today } from '@/lib/dates';
import { brl, monthKey, round } from '@/lib/finance';

// `override`: valor vindo do simulador da aba Aportes (só nesta tela, não muda o plano salvo).
export default function MonthAportes({ data, hasAccount, goTo, override = null, onClearOverride }) {
  const { buckets, records, extras, stocks } = data;
  const run = useAction();
  const [plan, savePlan] = useSetting('contributionPlan', PLAN_DEFAULTS);
  const [modal, setModal] = useState(null); // { kind: 'mark' | 'partial', bucket, left }
  const [editing, setEditing] = useState(false);
  if (!plan) return null;
  const month = monthKey();
  const planTotal = Number(plan.monthly) || 0;
  const total = override > 0 ? override : planTotal;
  const st = contributionPlan(buckets, { records, extras, stocks }, month, total);
  const record = records.find(r => r.month === month);
  const marked = id => (record?.allocations || []).some(a => a.bucket_id === id);
  const account = buckets.find(b => b.kind === 'account');
  const close = () => setModal(null);
  const done = async (fn, msg) => {
    if (await run(fn, msg)) close();
  };

  return (
    <section className="card rise flex flex-col gap-2 rounded-[20px] px-[22px] py-5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 text-[15px] font-bold">
          Aportes do mês · {override > 0 ? 'simulação' : 'plano'} {brl(total)}
          <button onClick={() => setEditing(v => !v)} className="btn-ghost p-1 text-muted" aria-label="Mudar o valor do plano">
            <Pencil size={14} />
          </button>
        </span>
        <span className="text-xs text-faint">FII no parcial: você digita cotas × preço</span>
      </div>
      {override > 0 && (
        <p className="tile flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>
            Mostrando a divisão de {brl(override)} do simulador. Seu plano salvo continua {brl(planTotal)}.
          </span>
          <button onClick={onClearOverride} className="font-semibold text-accent underline">
            Voltar ao plano
          </button>
        </p>
      )}
      {editing && (
        <form
          className="tile flex flex-wrap items-end gap-2"
          onSubmit={async e => {
            e.preventDefault();
            const v = Number(new FormData(e.currentTarget).get('monthly')) || 0;
            if (await run(() => savePlan({ monthly: v }), 'Plano de aporte salvo.')) setEditing(false);
          }}
        >
          <label className="label flex-1">
            Quanto você quer aportar por mês (R$)
            <input name="monthly" type="number" min="0" step="10" defaultValue={planTotal || ''} className="field" autoFocus />
          </label>
          <button className="btn-primary min-h-[44px]">Salvar</button>
        </form>
      )}
      {account && Number(account.percentage) > 0 && (
        <p className="px-1 text-xs text-muted">
          {account.name}: {brl(round((total * account.percentage) / 100))} ({account.percentage}%) fica na conta corrente.
        </p>
      )}
      {st.rows.map(r => {
        const b = buckets.find(x => x.id === r.id);
        const full = r.actual >= r.planned - 0.004 && r.planned > 0;
        const isStock = b.kind === 'stocks';
        const left = Math.max(0, round(r.planned - r.actual));
        return (
          <AporteRow key={r.id} id={r.id}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: r.color }} />
            <span className="flex flex-[1_1_160px] flex-col gap-1 font-semibold">
              {r.name}
              <CifraBadge id={`aporte-${r.id}`} />
            </span>
            <div className="h-1.5 flex-[1_1_140px] overflow-hidden rounded-full bg-muted/10">
              <div className="h-full rounded-full" style={{ width: `${r.progress}%`, background: r.color }} />
            </div>
            <span className="num min-w-[150px] text-right text-[13px]">
              {brl(r.actual)} de {brl(r.planned)}
            </span>
            {full ? (
              marked(r.id) ? (
                <button
                  onClick={() => run(() => data.unmark(r.id), 'Aporte do mês desmarcado.')}
                  className="min-h-[40px] min-w-[150px] rounded-[10px] border border-line px-3.5 text-[13px] font-semibold text-accent"
                  title="Clique para desfazer"
                  aria-label={`Desfazer aporte em ${r.name}`}
                >
                  Aportado ✓
                </button>
              ) : (
                <span className="min-w-[150px] text-center text-[13px] font-semibold text-accent">Aportado ✓</span>
              )
            ) : (
              <span className="flex gap-1.5">
                {isStock ? (
                  <button
                    onClick={() => goTo('acoes')}
                    className="min-h-[40px] rounded-[10px] border border-line px-3.5 text-[13px] font-semibold hover:bg-muted/10"
                  >
                    Comprar cotas
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => setModal({ kind: 'partial', bucket: b, left })}
                      className="min-h-[40px] rounded-[10px] border border-line px-3 text-[13px] font-semibold text-muted hover:bg-muted/10"
                    >
                      {r.actual > 0 ? 'Parcial · continuar' : 'Parcial'}
                    </button>
                    <button
                      onClick={() => setModal({ kind: 'mark', bucket: b, left })}
                      className="min-h-[40px] rounded-[10px] border border-line bg-surface2 px-3.5 text-[13px] font-semibold hover:border-accent hover:text-accent"
                    >
                      Aportei
                    </button>
                  </>
                )}
              </span>
            )}
          </AporteRow>
        );
      })}
      {!total && <p className="px-1 text-sm text-muted">Defina quanto quer aportar por mês no lápis acima para ver a divisão.</p>}
      <Modal open={!!modal} title={modal?.kind === 'mark' ? 'Confirmar aporte do mês' : 'Aporte parcial'} subtitle={modal?.bucket?.name} onClose={close}>
        {modal?.kind === 'mark' && (
          <MarkForm
            bucket={modal.bucket}
            suggested={modal.left}
            onCancel={close}
            onSave={f => done(() => data.mark(modal.bucket, total, f.dollarRate, f.amount), `Aporte de ${brl(f.amount)} registrado em ${modal.bucket.name}.`)}
          />
        )}
        {modal?.kind === 'partial' && (
          <PartialForm
            bucket={modal.bucket}
            suggested={modal.left}
            hasAccount={hasAccount}
            onCancel={close}
            onSave={amount =>
              done(
                () =>
                  data.addExtraContribution({
                    bucket_id: modal.bucket.id,
                    amount,
                    date: today(),
                    note: 'Aporte parcial do mês',
                    fromAccount: hasAccount,
                    partial: true
                  }),
                `Aporte parcial de ${brl(amount)} em ${modal.bucket.name}.`
              )
            }
          />
        )}
      </Modal>
    </section>
  );
}

// Aporte parcial: só parte do valor agora. Vira um aporte avulso do mês no bucket e conta no previsto x realizado.
function PartialForm({ bucket, suggested, hasAccount, onSave, onCancel }) {
  const [amount, setAmount] = useState('');
  const value = Number(amount) || 0;
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (value > 0) onSave(value);
      }}
      className="space-y-3"
    >
      <label className="label">
        Quanto você aportou agora em {bucket.name} (R$)
        <input required autoFocus type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="field" />
      </label>
      <p className="text-xs text-muted">
        Falta do plano: {brl(suggested)}.{value > 0 && value < suggested ? ` Depois deste, faltam ${brl(round(suggested - value))}.` : ''}
        {hasAccount ? ' O valor sai da conta corrente.' : ''}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
        <button className="btn-primary">Confirmar {value > 0 ? brl(value) : ''}</button>
      </div>
    </form>
  );
}

// Linha de um bucket nos Aportes do mês; brilha quando a Cifra mexe no plano.
function AporteRow({ children }) {
  const glow = useGlow('plano');
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-[14px] border border-line px-3.5 py-3 transition-shadow hover:bg-muted/10 ${glow ? GLOW : ''}`}>
      {children}
    </div>
  );
}
