import { useState } from 'react';
import { Moon } from 'lucide-react';
import { Field } from '@/components/ui/Bits';
import { ESCALAS, nightBonus, workOf } from '@/lib/ferias';
import { brl } from '@/lib/finance';

// "Seu trabalho": salário na carteira, horário e escala. Do horário o app descobre sozinho se
// há adicional noturno (22h às 5h, hora de 52 min 30 s). Serve para estimar as férias.
// Os detalhes da CLT ficam escondidos em "Ajustes avançados".
const fmt = n => String(Math.round(n * 10) / 10).replace('.', ',');

export default function WorkForm({ plan, onSave }) {
  const [w, setW] = useState(() => workOf(plan));
  const set = (k, v) => setW(f => ({ ...f, [k]: v }));
  const n = nightBonus({ ...w, bruto: Number(w.bruto) || 0 });
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave(w);
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Salário na carteira (bruto, R$)" hint="Antes dos descontos. Só para estimar as férias.">
          <input type="number" min="0" step="0.01" value={w.bruto || ''} onChange={e => set('bruto', e.target.value)} className="field" placeholder="0,00" />
        </Field>
        <Field label="Começo às">
          <input type="time" value={w.inicio} onChange={e => set('inicio', e.target.value)} className="field" aria-label="Horário de início" />
        </Field>
        <Field label="Termino às">
          <input type="time" value={w.fim} onChange={e => set('fim', e.target.value)} className="field" aria-label="Horário de término" />
        </Field>
      </div>
      <fieldset>
        <legend className="label mb-1">Sua escala</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(ESCALAS).map(([k, e]) => (
            <button
              type="button"
              key={k}
              onClick={() => set('escala', k)}
              aria-pressed={w.escala === k}
              className={`min-h-[40px] rounded-xl border px-3.5 text-sm font-semibold transition ${w.escala === k ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {e.label}
            </button>
          ))}
        </div>
        {w.escala === 'outra' && (
          <Field label="Dias trabalhados por semana" className="mt-2 max-w-[220px]">
            <input type="number" min="1" max="7" value={w.diasSemana} onChange={e => set('diasSemana', e.target.value)} className="field" />
          </Field>
        )}
      </fieldset>
      {w.inicio && w.fim && (
        <div className="tile flex items-start gap-3 text-[13px]">
          <Moon size={18} className="mt-0.5 shrink-0 text-accent" />
          {n.has ? (
            <div>
              <b className="block text-[15px] text-ink">Você tem adicional noturno: ≈ {brl(n.monthly)} por mês</b>
              <span className="text-muted">
                {fmt(n.minutes / 60)} h no relógio entre 22h e 5h por dia (já sem o intervalo) = {fmt(n.hours)} h noturnas, em ≈ {fmt(n.days)} dias trabalhados
                no mês.{n.fromPayslip ? ' Usando o valor do holerite.' : ''} Na média das férias entra {brl(n.average)}.
              </span>
            </div>
          ) : (
            <b className="text-ink">Seu horário não passa das 22h: sem adicional noturno.</b>
          )}
        </div>
      )}
      <details className="rounded-xl border border-dashed border-line px-4 py-2">
        <summary className="min-h-[36px] cursor-pointer py-2 text-sm font-semibold">Ajustes avançados (padrão da CLT)</summary>
        <div className="grid gap-3 pb-2 pt-1 sm:grid-cols-3">
          <Field label="Adicional noturno (%)">
            <input type="number" min="0" max="100" value={w.pct} onChange={e => set('pct', e.target.value)} className="field" />
          </Field>
          <Field label="Horas no mês (divisor)">
            <input type="number" min="1" value={w.divisor} onChange={e => set('divisor', e.target.value)} className="field" />
          </Field>
          <Field label="Intervalo dentro do noturno (min)">
            <input type="number" min="0" value={w.intervalo} onChange={e => set('intervalo', e.target.value)} className="field" />
          </Field>
          <Field label="Meses com adicional nos últimos 12" hint="Entra na média das férias.">
            <input type="number" min="0" max="12" value={w.mesesAdicional} onChange={e => set('mesesAdicional', e.target.value)} className="field" />
          </Field>
          <Field label="Adicional do último holerite (R$)" hint="Preenchido, ele manda no lugar da estimativa.">
            <input
              type="number"
              min="0"
              step="0.01"
              value={w.adicionalHolerite}
              onChange={e => set('adicionalHolerite', e.target.value)}
              className="field"
              placeholder="vazio = estimativa"
            />
          </Field>
        </div>
      </details>
      <div className="flex justify-end">
        <button className="btn-primary">Salvar trabalho</button>
      </div>
    </form>
  );
}
