import { CheckCircle2, Circle } from 'lucide-react';
import { brl } from '@/lib/finance';

// Valor da conta num dia + botão para marcar como pago (só aparece se tiver valor).
// Com a conta corrente ativa: `paidAmount` mostra o que já saiu em pagamentos parciais
// e "parcial" abre a janela para pagar só uma parte.
export default function PayCell({ value, paid, paidAmount = 0, onChange, onBlur, onToggle, onPartial, label = 'conta' }) {
  const has = Number(value) > 0;
  const partial = has && !paid && paidAmount > 0;
  return (
    <div>
      <div className="flex items-center gap-1">
        <input
          type="number"
          step="0.01"
          value={value || ''}
          onChange={onChange}
          onBlur={onBlur}
          placeholder="0,00"
          aria-label={`Valor de ${label}`}
          className={`field mt-0 ${has && paid ? 'border-good/40 text-good line-through' : partial ? 'border-warn/50' : ''}`}
        />
        {has && (
          <button
            onClick={onToggle}
            className={`btn-ghost shrink-0 p-1.5 ${paid ? 'text-good' : ''}`}
            aria-pressed={!!paid}
            aria-label={paid ? `${label}: pago (clique para desmarcar)` : `Marcar ${label} como pago`}
            title={paid ? 'Pago' : partial ? 'Pagar o resto' : 'Marcar como pago'}
          >
            {paid ? <CheckCircle2 size={18} /> : <Circle size={18} />}
          </button>
        )}
        {!has && <span className="w-[30px] shrink-0" />}
      </div>
      {has && !paid && onPartial && (
        <button
          type="button"
          onClick={onPartial}
          className="mt-0.5 text-[11px] font-semibold text-muted hover:text-accent"
          aria-label={`Pagamento parcial de ${label}`}
        >
          {partial ? <span className="text-warn">pago {brl(paidAmount)} · +parcial</span> : 'parcial'}
        </button>
      )}
    </div>
  );
}
