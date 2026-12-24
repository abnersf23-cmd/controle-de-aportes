// Busca, filtro por tipo, período e páginas para qualquer lista do app, com o mesmo visual do
// extrato da conta corrente. Uso:
//   const lt = useListTools(lista, { types, getDate, getText, getType });
//   {lt.controls} ... lt.info.items.map(...) ... {lt.pager}
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import Pager from '@/components/ui/Pager';
import { paginate } from '@/lib/account';
import { PERIODS, filterList } from '@/lib/listFilter';

const SIZES = [10, 25, 50];
const chip = on =>
  `min-h-[34px] rounded-full border px-3 text-xs font-semibold transition ${on ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`;

// `periods: false` esconde o seletor de período (para páginas que já têm o próprio).
export default function useListTools(items, { types = [], getDate, getText, getType = () => 'tudo', size = 10, label = 'lista', periods = true }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('tudo');
  const [period, setPeriod] = useState('tudo');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(size);
  const filtered = useMemo(
    () => filterList(items, { query, type, period }, { getDate, getText, getType }),
    // as funções de leitura não mudam entre renderizações
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, query, type, period]
  );
  const info = paginate(filtered, page, perPage);
  const reset = fn => v => {
    fn(v);
    setPage(1);
  };
  const controls = (
    <div className="flex flex-col gap-2" role="search" aria-label={`Filtrar ${label}`}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={e => reset(setQuery)(e.target.value)}
            placeholder="Buscar por nota, categoria ou valor"
            aria-label={`Buscar em ${label}`}
            className="field py-1.5 pl-8 text-sm"
          />
        </label>
        {periods && (
          <select value={period} onChange={e => reset(setPeriod)(e.target.value)} className="field w-auto py-1.5 text-sm" aria-label="Período">
            {PERIODS.map(p => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        )}
        <select value={perPage} onChange={e => reset(setPerPage)(Number(e.target.value))} className="field w-auto py-1.5 text-sm" aria-label="Itens por página">
          {SIZES.map(s => (
            <option key={s} value={s}>
              {s} por página
            </option>
          ))}
        </select>
      </div>
      {types.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {[{ value: 'tudo', label: 'Todos' }, ...types].map(t => (
            <button key={t.value} type="button" aria-pressed={type === t.value} className={chip(type === t.value)} onClick={() => reset(setType)(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
  const pager = <Pager info={info} onPage={setPage} label={`Páginas de ${label}`} />;
  return { filtered, info, controls, pager, active: query !== '' || type !== 'tudo' || period !== 'tudo' };
}
