// Paginação simples: "Mostrando 1–10 de 42", Anterior, números e Próxima.
// Recebe o resultado de paginate() (lib/account.js). Some quando só há uma página.
export default function Pager({ info, onPage, label = 'Páginas', prevLabel = '‹ Anterior', nextLabel = 'Próxima ›' }) {
  if (!info || info.pages <= 1) return info?.total ? <span className="text-xs text-faint">{info.total} no total</span> : null;
  const { page, pages } = info;
  // Até 7 botões: primeira, última e as vizinhas da atual.
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
  const btn = active =>
    `min-h-[34px] min-w-[34px] rounded-full border px-3 text-xs font-semibold transition disabled:opacity-40 ${active ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-faint">
        Mostrando {info.from}–{info.to} de {info.total}
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn(false)} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {prevLabel}
        </button>
        {nums.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5">
            {i > 0 && n - nums[i - 1] > 1 && <span className="text-xs text-faint">…</span>}
            <button type="button" className={btn(n === page)} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>
              {n}
            </button>
          </span>
        ))}
        <button type="button" className={btn(false)} disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {nextLabel}
        </button>
      </span>
    </nav>
  );
}
