// "Se você resgatar hoje": bruto, IOF, IR, líquido, ganho real e a próxima queda de alíquota.
// Em títulos do Tesouro com vencimento e taxa cadastrados, mostra também o valor de venda antecipada.
import { CalendarClock, Landmark, Pencil, Receipt, TrendingUp } from 'lucide-react';
import { brl, dateLabel, pct } from '@/lib/finance';
import { irRate } from '@/lib/tax';

const Row = ({ label, value, cls = '', hint }) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
    <span className="text-muted">
      {label}
      {hint && <span className="block text-[11px] text-faint">{hint}</span>}
    </span>
    <span className={`num font-semibold ${cls}`}>{value}</span>
  </div>
);

export default function NetYieldCard({ position, real, market, bond, onBond, selicBond = false }) {
  if (!position) return null;
  const p = position;
  const taxed = p.mode === 'regressive';
  const oldest = p.lots[0];
  const youngest = p.lots[p.lots.length - 1];
  const rateRange =
    taxed && p.lots.length
      ? irRate(oldest.days) === irRate(youngest.days)
        ? `${pct(irRate(oldest.days))}`
        : `${pct(irRate(oldest.days))} a ${pct(irRate(youngest.days))}`
      : null;
  return (
    <section className="card rise flex min-w-0 flex-col gap-1 p-6" aria-label="Se resgatar hoje">
      <div className="mb-1 flex items-center gap-2">
        <Receipt size={17} className="text-accent" />
        <span className="text-[15px] font-bold">Se resgatar tudo hoje</span>
      </div>
      <Row label="Saldo bruto" value={brl(p.gross)} />
      <Row label="Valor aplicado que ainda está aqui" value={brl(p.principal)} hint="cada saque tira primeiro dos aportes mais antigos" />
      <Row label="Rendimento bruto" value={`+${brl(p.gain)}`} cls="text-accent" />
      {taxed ? (
        <>
          <Row
            label="IOF"
            value={p.iof ? `−${brl(p.iof)}` : brl(0)}
            cls={p.iof ? 'text-bad' : 'text-muted'}
            hint={p.iof ? 'aportes com menos de 30 dias' : 'nenhum aporte com menos de 30 dias'}
          />
          <Row
            label="Imposto de Renda"
            value={`−${brl(p.ir)}`}
            cls="text-bad"
            hint={rateRange ? `alíquota de ${rateRange}, conforme o prazo de cada aporte` : null}
          />
        </>
      ) : (
        <Row label="Imposto" value={p.mode === 'exempt' ? 'isento' : 'não calculado'} cls="text-muted" />
      )}
      <div className="mt-1 flex items-baseline justify-between border-t border-line pt-2.5">
        <span className="text-sm font-semibold">Cai na conta (líquido)</span>
        <span className="num text-[22px] font-extrabold">{brl(p.net)}</span>
      </div>
      <Row label="Ganho líquido" value={`${p.netGain >= 0 ? '+' : '−'}${brl(Math.abs(p.netGain))}`} cls={p.netGain >= 0 ? 'text-accent' : 'text-bad'} />
      {real && (
        <Row
          label="Ganho real (descontando o IPCA)"
          value={`${real.real >= 0 ? '+' : '−'}${brl(Math.abs(real.real))}`}
          cls={real.real >= 0 ? 'text-accent' : 'text-bad'}
          hint={`a inflação comeu ${brl(real.inflation)} do poder de compra${real.estimated ? ' (meses sem IPCA divulgado: estimativa)' : ''}`}
        />
      )}
      {taxed && p.nextDrop && (
        <p className="tile mt-2 flex gap-2 text-[13px] text-muted">
          <CalendarClock size={16} className="mt-0.5 shrink-0 text-warn" />
          <span>
            {p.nextDrop.kind === 'iof' ? 'O IOF de um aporte zera' : `O IR de um aporte cai de ${pct(p.nextDrop.from)} para ${pct(p.nextDrop.to)}`} em{' '}
            <strong className="text-ink">{dateLabel(p.nextDrop.date)}</strong> ({p.nextDrop.inDays} {p.nextDrop.inDays === 1 ? 'dia' : 'dias'}). Se der para
            esperar, você paga {brl(p.nextDrop.saving)} a menos.
          </span>
        </p>
      )}
      {selicBond && (
        <p className="tile mt-3 flex gap-2 text-[13px] text-muted">
          <Landmark size={16} className="mt-0.5 shrink-0 text-info" />
          <span>
            No Tesouro Selic, vender antes do vencimento dá praticamente o mesmo valor do saldo (a diferença costuma ser de centavos). Não precisa cadastrar
            nada.
          </span>
        </p>
      )}
      {bond !== undefined && (
        <div className="mt-3 rounded-xl border border-line p-3.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Landmark size={15} className="text-info" /> Venda antecipada (marcação a mercado)
            </span>
            <button className="btn-ghost text-xs" onClick={onBond}>
              <Pencil size={13} /> {market ? 'Atualizar taxa' : 'Cadastrar'}
            </button>
          </div>
          {market ? (
            <>
              <Row label="Valor pela taxa contratada (levando até o vencimento)" value={brl(p.gross)} />
              <Row label={`Valor de venda hoje (taxa ${pct(bond.market_rate)})`} value={brl(market.value)} cls="text-ink" />
              <Row
                label="Diferença"
                value={`${market.diff >= 0 ? '+' : '−'}${brl(Math.abs(market.diff))}`}
                cls={market.diff >= 0 ? 'text-accent' : 'text-bad'}
                hint={`${market.businessDays} dias úteis até ${dateLabel(bond.maturity)}`}
              />
              {market.net != null && <Row label="Líquido se vender hoje" value={brl(market.net)} cls="font-bold" />}
              {market.stale && <p className="mt-1 text-xs text-warn">Taxa de venda de {dateLabel(bond.market_date)}. Confira a de hoje no app do Tesouro.</p>}
            </>
          ) : (
            <p className="text-[13px] text-muted">
              Cadastre o vencimento, a taxa que você contratou e a taxa de venda de hoje (está no app do Tesouro) para ver quanto receberia vendendo antes.
            </p>
          )}
        </div>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-faint">
        <TrendingUp size={12} /> Estimativa do app. O banco arredonda no centavo e pode ter regras próprias.
      </p>
    </section>
  );
}
