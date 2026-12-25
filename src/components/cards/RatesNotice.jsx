import { Landmark } from 'lucide-react';
import { Notice } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import { rateSuggestions } from '@/lib/rates';
import { brl, dateLabel, pct } from '@/lib/finance';
import { today } from '@/lib/dates';

// Quando a Selic ou o CDI do Banco Central muda, sugere atualizar os buckets que usam essa taxa.
// A mudança só é gravada com o seu clique, e entra no histórico de taxas a partir de hoje
// (o passado continua com a taxa antiga).
// A série da Selic (432) traz a meta com a data até quando ela vale (a próxima reunião do Copom),
// que pode ser no futuro. Aí o texto é "vigente até", e não "de".
export const rateDateLabel = (date, ref = today()) => (date && date > ref ? `vigente até ${dateLabel(date)}` : `de ${dateLabel(date)}`);

export default function RatesNotice({ market, buckets, updateRate, balances = {} }) {
  const run = useAction();
  const list = rateSuggestions(buckets, market.rates, { balances });
  if (!list.length) return null;
  const apply = items =>
    run(
      async () => {
        for (const s of items) await updateRate(s.bucket.id, { base_rate: s.to });
      },
      items.length > 1 ? 'Taxas atualizadas.' : 'Taxa atualizada.'
    );
  return (
    <Notice tone="info" icon={Landmark}>
      <p className="font-semibold">Taxa do Banco Central mudou: seu cadastro está com a taxa antiga</p>
      <ul className="mt-1 space-y-1">
        {list.map(s => (
          <li key={s.bucket.id} className="flex flex-wrap items-center gap-2">
            {s.bucket.icon} {s.bucket.name}: {pct(s.from)} → <strong>{pct(s.to)}</strong>{' '}
            <span className="text-xs opacity-80">
              ({s.label} {rateDateLabel(s.date)}
              {s.days != null ? `; cadastro sem mudar há ${s.days} dias` : ''}
              {s.monthly ? `; muda cerca de ${brl(Math.abs(s.monthly))} por mês no saldo` : ''})
            </span>{' '}
            <button className="font-semibold underline" onClick={() => apply([s])}>
              Atualizar
            </button>
          </li>
        ))}
      </ul>
      {list.length > 1 && (
        <button className="mt-2 font-semibold underline" onClick={() => apply(list)}>
          Atualizar todas
        </button>
      )}
    </Notice>
  );
}
