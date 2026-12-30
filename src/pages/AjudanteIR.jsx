// Análises > Ajudante do IR: "Bens e direitos" com o saldo em 31/12 dos dois anos e os
// rendimentos do ano, com os números do app. Exporta CSV. As contas estão em lib/ir.js.
import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Notice, PageHeader } from '@/components/ui/Bits';
import useSetting from '@/hooks/useSetting';
import { IR_CODES, IR_CODES_KEY, irCsv, irReport } from '@/lib/ir';
import { brl } from '@/lib/finance';
import { downloadFile } from '@/lib/csv';

// Em janeiro a maio o normal é declarar o ano que passou; depois, o ano corrente já vai se formando.
const defaultYear = (now = new Date()) => (now.getMonth() <= 4 ? now.getFullYear() - 1 : now.getFullYear());

export default function AjudanteIR({ data }) {
  const now = new Date();
  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];
  const [year, setYear] = useState(() => (now.getMonth() === 11 ? now.getFullYear() : defaultYear(now)));
  const [codes, saveCodes] = useSetting(IR_CODES_KEY, {});
  const report = useMemo(() => irReport(data, year, { codes: codes || {} }), [data, year, codes]);
  return (
    <div className="space-y-5">
      <PageHeader title={`Ajudante do IR ${year + 1}`} subtitle={`Declaração de ${year + 1}, ano de ${year}: saldos em 31/12/${year - 1} e 31/12/${year}.`}>
        <select id="ir-ano" aria-label="Ano declarado" className="field w-auto" value={year} onChange={e => setYear(Number(e.target.value))}>
          {years.map(y => (
            <option key={y} value={y}>
              Ano de {y} (declaração {y + 1})
            </option>
          ))}
        </select>
        <button className="btn-primary" onClick={() => downloadFile(`ir-${year + 1}-ano-${year}.csv`, `\uFEFF${irCsv(report)}`, 'text/csv;charset=utf-8')}>
          <Download size={16} /> Exportar CSV
        </button>
      </PageHeader>
      {report.partial && (
        <Notice tone="info">
          O ano de {year} ainda não fechou: a coluna de 31/12/{year} mostra o saldo de hoje. Volte depois do dia 31 para os números finais.
        </Notice>
      )}

      <section className="card rise space-y-3 p-5" aria-label="Bens e direitos">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">Bens e direitos</h2>
          <span className="num text-sm text-muted">
            Total: {brl(report.totals.start)} → {brl(report.totals.end)}
          </span>
        </div>
        {!report.bens.length ? (
          <p className="text-sm text-muted">Nada com saldo nesses dois anos.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1.5 font-medium">Grupo / código</th>
                  <th className="py-1.5 font-medium">Discriminação</th>
                  <th className="py-1.5 text-right font-medium">31/12/{year - 1}</th>
                  <th className="py-1.5 text-right font-medium">31/12/{year}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.bens.map(b => (
                  <tr key={b.id}>
                    <td className="py-2 pr-3">
                      <select
                        aria-label={`Código de ${b.name}`}
                        className="field w-48 py-1 text-[13px]"
                        value={b.code}
                        onChange={e => saveCodes({ [b.id]: e.target.value })}
                      >
                        {IR_CODES.map(c => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 pr-3">{b.text}</td>
                    <td className="num py-2 text-right">{brl(b.start)}</td>
                    <td className="num py-2 text-right font-semibold">{brl(b.end)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card rise space-y-3 p-5" aria-label="Rendimentos">
        <h2 className="font-bold">Rendimentos de {year}</h2>
        {!report.rendimentos.length ? (
          <p className="text-sm text-muted">
            Sem rendimentos lançados neste ano. Proventos de FIIs aparecem aqui quando você usa "Recebi provento" em FIIs e Ações.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1.5 font-medium">Ficha</th>
                  <th className="py-1.5 font-medium">Origem</th>
                  <th className="py-1.5 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.rendimentos.map(r => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3">{r.ficha}</td>
                    <td className="py-2 pr-3">{r.text}</td>
                    <td className="num py-2 text-right font-semibold">{brl(r.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="text-xs text-faint">
        Os códigos seguem o programa da Receita; confira cada um ao preencher, e troque aqui se precisar (o app lembra a sua escolha). FIIs e ações entram pelo
        custo de compra, como a Receita pede. O valor oficial dos rendimentos é o do informe do banco e da corretora: este resumo serve para conferir e copiar,
        não envia nada para a Receita.
      </p>
    </div>
  );
}
