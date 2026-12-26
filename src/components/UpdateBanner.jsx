// Faixa no topo quando há versão nova do app: mostra o download e, quando pronta, um botão que
// faz o backup completo e só então instala. Só aparece no app desktop instalado.
import { useState } from 'react';
import { AlertTriangle, Download, RefreshCw, X } from 'lucide-react';
import { useAction } from '@/components/ui/Toast';
import { backupAndInstall } from '@/services/appUpdate';
import useAppUpdate from '@/hooks/useAppUpdate';

export default function UpdateBanner() {
  const run = useAction();
  const { st, check, checking } = useAppUpdate();
  const [busy, setBusy] = useState(false);
  const [hideError, setHideError] = useState(null);
  // Erro ao procurar ou baixar (sem internet, GitHub fora do ar...). Some ao fechar, até o próximo erro diferente.
  if (st?.desktop && st.status === 'error' && hideError !== st.error)
    return (
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-warn/30 bg-warn/10 p-3 text-sm text-warn">
        <AlertTriangle size={18} className="shrink-0" />
        <span className="flex-1">Não consegui procurar ou baixar a atualização do app agora. Seus dados não foram afetados.</span>
        <button className="btn-secondary py-1.5" disabled={checking} onClick={check}>
          {checking ? 'Procurando...' : 'Tentar de novo'}
        </button>
        <button className="btn-ghost p-1.5" aria-label="Fechar aviso" onClick={() => setHideError(st.error)}>
          <X size={16} />
        </button>
      </div>
    );
  if (!st?.desktop || !['downloading', 'ready'].includes(st.status)) return null;
  if (st.status === 'downloading')
    return (
      <div className="mb-5 flex items-center gap-3 rounded-2xl border border-info/30 bg-info/10 p-3 text-sm text-info">
        <Download size={18} className="shrink-0" />
        <span className="flex-1">
          Baixando a versão {st.version} do app ({st.progress || 0}%). Você pode continuar usando.
        </span>
      </div>
    );
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-good/30 bg-good/10 p-3 text-sm text-good">
      <RefreshCw size={18} className="shrink-0" />
      <span className="flex-1">
        Versão {st.version} pronta (você está na {st.current}). Antes de instalar, o app grava um backup completo dos seus dados.
      </span>
      <button
        className="btn-primary py-1.5"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const ok = await run(() => backupAndInstall(), 'Backup gravado. O app vai fechar, atualizar e abrir de novo.');
          if (!ok) setBusy(false);
        }}
      >
        {busy ? 'Fazendo backup...' : 'Fazer backup e atualizar'}
      </button>
    </div>
  );
}
