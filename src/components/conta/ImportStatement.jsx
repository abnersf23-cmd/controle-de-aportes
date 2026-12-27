// Importar extrato do banco (CSV ou OFX). Passo 1: escolher o arquivo. Passo 2: conferir cada
// linha (Novo / Parecido / Já importado), escolher a categoria das saídas e só então importar.
// As contas estão em lib/extrato.js; a gravação em db/account.js > importStatement.
import { useState } from 'react';
import { FileUp } from 'lucide-react';
import { importStatement } from '@/db/account';
import { importSummary, parseStatementFile, reviewImport } from '@/lib/extrato';
import { EXPENSE_CATEGORIES, guessExpenseCategory } from '@/lib/cifra';
import { brl, dateLabel } from '@/lib/finance';

const MAX_BYTES = 2 * 1024 * 1024;
const CHIP = {
  novo: ['Novo', 'bg-good/15 text-good'],
  parecido: ['Parecido', 'bg-amber-500/15 text-amber-500'],
  importado: ['Já importado', 'bg-surface2 text-faint']
};
const cap = s => s[0].toUpperCase() + s.slice(1);

// Lê como UTF-8; se aparecer "�", o banco gravou em Windows-1252 (Latin-1): lê de novo assim.
async function readText(file) {
  const buf = await file.arrayBuffer();
  const utf = new TextDecoder('utf-8').decode(buf);
  return utf.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : utf;
}

export default function ImportStatement({ statement = [], onDone, onCancel }) {
  const [rows, setRows] = useState(null);
  const [file, setFile] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pickFile = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    try {
      if (f.size > MAX_BYTES) throw new Error('Arquivo grande demais (mais de 2 MB). Exporte um período menor.');
      const parsed = parseStatementFile(f.name, await readText(f));
      if (!parsed.length) throw new Error('Não achei lançamentos neste arquivo.');
      setFile(f.name);
      setRows(reviewImport(parsed, statement).map(r => ({ ...r, category: r.amount < 0 ? guessExpenseCategory(r.note) : null })));
    } catch (err) {
      setRows(null);
      setError(err.message);
    }
  };
  const set = (i, patch) => setRows(list => list.map(r => (r.i === i ? { ...r, ...patch } : r)));
  const sum = rows ? importSummary(rows) : null;

  const submit = async () => {
    setBusy(true);
    try {
      const res = await importStatement(rows);
      onDone?.(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!rows)
    return (
      <div className="space-y-4">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-line p-8 text-center transition hover:border-accent">
          <FileUp size={28} className="text-accent" />
          <span className="font-semibold">Escolher o arquivo do extrato</span>
          <span className="text-sm text-muted">OFX ou CSV, exportado pelo app ou site do banco</span>
          <input type="file" accept=".ofx,.csv,.txt,text/csv,application/x-ofx" className="sr-only" onChange={pickFile} aria-label="Arquivo do extrato" />
        </label>
        {error && <p className="rounded-xl bg-bad/10 p-3 text-sm text-bad">{error}</p>}
        <p className="text-xs text-faint">
          Nada é gravado agora: primeiro você confere cada linha. O arquivo é lido só neste computador. Linhas já importadas antes são reconhecidas e ficam de
          fora.
        </p>
        <div className="flex justify-end">
          <button className="btn-secondary" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </div>
    );

  const counts = rows.reduce((o, r) => ({ ...o, [r.status]: (o[r.status] || 0) + 1 }), {});
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        <strong className="text-ink">{file}</strong> · {rows.length} lançamentos: {counts.novo || 0} novos
        {counts.parecido ? `, ${counts.parecido} parecidos com algo que já está no app (vêm desmarcados)` : ''}
        {counts.importado ? `, ${counts.importado} já importados` : ''}.
      </p>
      <div className="max-h-[48vh] overflow-auto rounded-xl border border-line">
        <table className="w-full min-w-[620px] text-[13px]">
          <thead className="sticky top-0 bg-surface">
            <tr className="text-left text-muted">
              <th className="p-2">
                <input
                  type="checkbox"
                  aria-label="Marcar todos os novos"
                  checked={rows.filter(r => r.status !== 'importado').every(r => r.pick)}
                  onChange={e => setRows(list => list.map(r => (r.status === 'importado' ? r : { ...r, pick: e.target.checked })))}
                />
              </th>
              <th className="p-2">Data</th>
              <th className="p-2">Descrição</th>
              <th className="p-2 text-right">Valor</th>
              <th className="p-2">Categoria</th>
              <th className="p-2">Situação</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.i} className={`border-t border-line ${r.status === 'importado' ? 'opacity-50' : ''}`}>
                <td className="p-2">
                  <input
                    type="checkbox"
                    aria-label={`Importar ${r.note}`}
                    disabled={r.status === 'importado'}
                    checked={r.pick}
                    onChange={e => set(r.i, { pick: e.target.checked })}
                  />
                </td>
                <td className="whitespace-nowrap p-2">{dateLabel(r.date)}</td>
                <td className="max-w-[220px] truncate p-2" title={r.note}>
                  {r.note}
                </td>
                <td className={`num whitespace-nowrap p-2 text-right font-semibold ${r.amount > 0 ? 'text-good' : 'text-bad'}`}>
                  {r.amount > 0 ? '+' : '−'}
                  {brl(Math.abs(r.amount))}
                </td>
                <td className="p-2">
                  {r.amount < 0 ? (
                    <select
                      className="field mt-0 min-h-[32px] rounded-lg py-0 text-[12.5px]"
                      value={r.category}
                      onChange={e => set(r.i, { category: e.target.value })}
                      aria-label="Categoria"
                    >
                      {EXPENSE_CATEGORIES.map(c => (
                        <option key={c} value={c}>
                          {cap(c)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-faint">Entrada</span>
                  )}
                </td>
                <td className="p-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHIP[r.status][1]}`} title={r.twin ? `No app: ${r.twin}` : undefined}>
                    {CHIP[r.status][0]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="rounded-xl bg-bad/10 p-3 text-sm text-bad">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          {sum.count} marcados: <span className="text-good">+{brl(sum.inn)}</span> · <span className="text-bad">−{brl(sum.out)}</span> · efeito no saldo{' '}
          <strong className="num">{brl(sum.net)}</strong>
        </p>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setRows(null)}>
            Outro arquivo
          </button>
          <button className="btn-primary" disabled={!sum.count || busy} onClick={submit}>
            {busy ? 'Importando…' : `Importar ${sum.count} ${sum.count === 1 ? 'lançamento' : 'lançamentos'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
