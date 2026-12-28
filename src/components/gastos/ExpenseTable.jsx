import { Copy, Plus, Trash2 } from 'lucide-react';
import PayCell from '@/components/gastos/PayCell';
import { ParcelChip } from '@/components/gastos/Parcels';
import { brl } from '@/lib/finance';
import { CATEGORIES, categoryOf } from '@/lib/categories';

const num = v => Number(v) || 0;
// Linha toda paga: cada dia que tem valor está com o ✓.
const isDone = i => (num(i.vale) > 0 || num(i.pagamento) > 0) && (!(num(i.vale) > 0) || i.paid_15) && (!(num(i.pagamento) > 0) || i.paid_30);

// A planilha: entradas do dia 15 e 30 em cima, uma linha por conta, totais embaixo.
// Toda a lógica de salvar fica na página; aqui só desenha e avisa o que mudou.
// Tipo da conta: única (só este mês), fixa (repete todo mês) ou parcelada (repete até a última parcela).
export const billType = (i, fixed = []) => (!i.fixed_id ? 'unica' : fixed.find(f => f.id === i.fixed_id)?.parcels ? 'parcelada' : 'fixa');

export default function ExpenseTable({ data, totals, fixed, month, learned, on, paidAmount = () => 0, plan, incomes = null, className = '' }) {
  // Padrão do mês: o que o app lança (já com o mês de férias, se houver).
  const auto = kind => incomes?.find(i => i.kind === kind)?.amount;
  const ph = (kind, fallback) => (auto(kind) != null ? `${auto(kind)} (padrão)` : incomes ? '0,00' : fallback);
  return (
    <section className={`card no-lift overflow-hidden ${className}`}>
      <div className="grid grid-cols-2 gap-3 border-b border-line p-4">
        <label className="label">
          Entrada do vale
          <input
            type="number"
            step="0.01"
            value={data.income_15}
            onChange={e => on.income('income_15', e.target.value)}
            onBlur={on.commit}
            className="field"
            placeholder={ph('vale', plan?.hasVale && plan?.vale ? `${plan.vale} (padrão)` : '0,00')}
          />
        </label>
        <label className="label">
          Entrada do pagamento
          <input
            type="number"
            step="0.01"
            value={data.income_30}
            onChange={e => on.income('income_30', e.target.value)}
            onBlur={on.commit}
            className="field"
            placeholder={ph('salario', plan?.net ? `${plan.net} (padrão)` : '0,00')}
          />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="min-w-[180px] p-3">Dívida / conta</th>
              <th className="w-32 p-3">Tipo</th>
              <th className="w-20 p-3">Vence dia</th>
              <th className="w-36 p-3">Categoria</th>
              <th className="w-36 p-3">Vale</th>
              <th className="w-36 p-3">Pagamento</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {data.items.map(i => (
              <tr key={i.id} className={`border-t border-line transition ${isDone(i) ? 'opacity-60' : ''}`}>
                <td className="p-2">
                  <div className="flex items-center gap-1">
                    <input
                      value={i.name}
                      onChange={e => on.update(i.id, { name: e.target.value })}
                      onBlur={() => on.commitRow(i)}
                      placeholder="Ex.: Internet"
                      className="field mt-0"
                    />
                    {i.fixed_id && <ParcelChip f={fixed.find(f => f.id === i.fixed_id)} month={month} onClick={on.parcels} />}
                  </div>
                </td>
                <td className="p-2">
                  <select
                    value={billType(i, fixed)}
                    onChange={e => on.type(i, e.target.value)}
                    className="field mt-0 py-2 text-xs"
                    aria-label={`Tipo de ${i.name || 'conta'}`}
                    title="Única: só este mês · Fixa: repete todo mês · Parcelada: repete até a última parcela"
                  >
                    <option value="unica">Única</option>
                    <option value="fixa">Fixa</option>
                    <option value="parcelada">Parcelada</option>
                  </select>
                </td>
                <td className="p-2">
                  <input
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    value={i.due || ''}
                    onChange={e => on.update(i.id, { due: e.target.value })}
                    onBlur={() => on.commitRow(i)}
                    placeholder="—"
                    aria-label={`Dia do vencimento de ${i.name || 'conta'}`}
                    className="field mt-0 text-center"
                  />
                </td>
                <td className="p-2">
                  <select
                    value={categoryOf(i, learned)}
                    onChange={e => on.category(i, e.target.value)}
                    className={`field mt-0 py-2 text-xs ${i.category ? '' : 'text-muted'}`}
                    aria-label={`Categoria de ${i.name || 'conta'}`}
                    title={i.category ? '' : 'Sugerida automaticamente'}
                  >
                    {CATEGORIES.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-2">
                  <PayCell
                    value={i.vale}
                    paid={i.paid_15}
                    paidAmount={paidAmount(i, 15)}
                    label={`${i.name || 'conta'} (vale)`}
                    onChange={e => on.update(i.id, { vale: e.target.value })}
                    onBlur={() => on.commitRow(i)}
                    onToggle={() => on.paid(i.id, 'paid_15')}
                    onPartial={on.partial && (() => on.partial(i, 15))}
                  />
                </td>
                <td className="p-2">
                  <PayCell
                    value={i.pagamento}
                    paid={i.paid_30}
                    paidAmount={paidAmount(i, 30)}
                    label={`${i.name || 'conta'} (pagamento)`}
                    onChange={e => on.update(i.id, { pagamento: e.target.value })}
                    onBlur={() => on.commitRow(i)}
                    onToggle={() => on.paid(i.id, 'paid_30')}
                    onPartial={on.partial && (() => on.partial(i, 30))}
                  />
                </td>
                <td className="p-2">
                  <button onClick={() => on.remove(i.id)} className="btn-ghost p-2 hover:text-bad" aria-label="Remover linha">
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
            <tr className="border-t border-line bg-surface2 font-semibold">
              <td className="p-3">Total</td>
              <td />
              <td />
              <td />
              <td className="p-3">{brl(totals.bills15)}</td>
              <td className="p-3">{brl(totals.bills30)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
        <button onClick={on.add} className="btn-secondary">
          <Plus size={16} /> Adicionar linha
        </button>
        <button onClick={on.copyPrevious} className="btn-ghost">
          <Copy size={16} /> Copiar do mês anterior
        </button>
        <p className="ml-auto text-xs text-faint">Salva sozinho ao sair da célula · Tipo: única, fixa ou parcelada · ○ marca como pago</p>
      </div>
    </section>
  );
}
