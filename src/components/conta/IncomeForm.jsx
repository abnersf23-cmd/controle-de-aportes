import { useState } from 'react';
import { Field } from '@/components/ui/Bits';
import { PAY_RULES, payDate, salaryDate } from '@/lib/account';
import { brl } from '@/lib/finance';
import { monthKey } from '@/lib/dates';
import { payRefOf } from '@/lib/ferias';

// O salário, digitado uma vez. O app lança sozinho todo mês na data certa.
const WEEK = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const dayLabel = date => {
  const [y, m, d] = date.split('-').map(Number);
  return `${WEEK[new Date(y, m - 1, d).getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
};
const RULE_HINT = {
  ultimo_dia:
    'Cai no último dia do mês. Se ele for segunda, sábado ou domingo, cai na sexta antes (nunca na segunda). Se essa sexta ou o último dia for feriado, a Cifra pergunta antes; sem resposta, entra no dia útil anterior.',
  fim_mes: 'Dia 30 (ou o último dia em fevereiro). Em fim de semana ou feriado, entra no dia útil anterior.',
  quinto_dia_util: 'Conta segunda a sexta, sem feriados nacionais.'
};

// Data do salário só num mês (13º, empresa adiantou, mês atípico). Não muda a regra.
function MonthDate({ plan, month, onSaveDate }) {
  const fixed = plan.payDates?.[month] || '';
  const rule = salaryDate(month, { ...plan, payDates: {} });
  const [date, setDate] = useState(fixed || rule.date);
  return (
    <fieldset className="rounded-xl border border-line p-3">
      <legend className="label px-1">Só este mês (mês atípico)</legend>
      <p className="text-xs text-muted">
        Pela regra, o salário deste mês cai {dayLabel(rule.date)}
        {rule.doubt ? ' (a Cifra vai te perguntar)' : ''}.{fixed ? ` Você trocou para ${dayLabel(fixed)}.` : ''}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Data do salário só este mês"
          min={`${month}-01`}
          max={`${month}-31`}
          value={date}
          onChange={e => setDate(e.target.value)}
          className="field w-auto"
        />
        <button
          type="button"
          className="btn-secondary"
          disabled={!date || date === (fixed || rule.date)}
          onClick={() => onSaveDate(month, date === rule.date ? null : date)}
        >
          Usar esta data
        </button>
        {fixed && (
          <button type="button" className="btn-ghost" onClick={() => onSaveDate(month, null)}>
            Voltar à regra
          </button>
        )}
      </div>
    </fieldset>
  );
}

export default function IncomeForm({ plan, onSave, onSaveDate }) {
  const [form, setForm] = useState({
    net: plan.net || '',
    hasVale: !!plan.hasVale,
    vale: plan.vale || '',
    valeDay: plan.valeDay || 15,
    payRule: plan.payRule || 'fim_mes',
    payRef: payRefOf(plan)
  });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const month = monthKey();
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave(form);
      }}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Líquido do pagamento (R$)" hint="O valor que cai na conta, já com os descontos.">
          <input type="number" min="0" step="0.01" value={form.net} onChange={e => set('net', e.target.value)} className="field" placeholder="0,00" />
        </Field>
        <div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.hasVale} onChange={e => set('hasVale', e.target.checked)} className="h-5 w-5 accent-[rgb(var(--accent))]" />
            Recebo vale (adiantamento)
          </label>
          {form.hasVale && (
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <Field label="Valor do vale (R$)">
                <input type="number" min="0" step="0.01" value={form.vale} onChange={e => set('vale', e.target.value)} className="field" placeholder="0,00" />
              </Field>
              <Field label="Dia">
                <input type="number" min="1" max="31" value={form.valeDay} onChange={e => set('valeDay', e.target.value)} className="field" />
              </Field>
            </div>
          )}
        </div>
      </div>
      <fieldset>
        <legend className="label mb-1">Quando cai o pagamento?</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(PAY_RULES).map(([v, l]) => (
            <button
              type="button"
              key={v}
              onClick={() => set('payRule', v)}
              aria-pressed={form.payRule === v}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${form.payRule === v ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {l}{' '}
              <span className="font-normal text-faint">
                · este mês: {payDate(month, v).slice(8)}/{month.slice(5)}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted">{RULE_HINT[form.payRule]}</p>
      </fieldset>
      <fieldset>
        <legend className="label mb-1">O pagamento é de qual mês trabalhado?</legend>
        <div className="flex flex-wrap gap-2">
          {[
            ['atual', 'Do mês atual', 'trabalho dezembro, recebo em dezembro'],
            ['anterior', 'Do mês anterior', 'trabalho novembro, recebo em dezembro']
          ].map(([v, l, ex]) => (
            <button
              type="button"
              key={v}
              onClick={() => set('payRef', v)}
              aria-pressed={form.payRef === v}
              className={`rounded-xl border px-3 py-2 text-left text-sm font-semibold transition ${form.payRef === v ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {l} <span className="font-normal text-faint">· {ex}</span>
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted">Serve para o Mês de férias: o app descobre em qual mês o salário vem menor.</p>
      </fieldset>
      {onSaveDate && <MonthDate plan={plan} month={month} onSaveDate={onSaveDate} />}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Por mês: {brl((Number(form.net) || 0) + (form.hasVale ? Number(form.vale) || 0 : 0))}. Mês diferente (13º, hora extra)? Corrija só aquele mês abaixo.
        </p>
        <button className="btn-primary">Salvar salário</button>
      </div>
    </form>
  );
}
