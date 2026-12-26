// Configurações > Backup: versão do app e atualização. Mostra a versão instalada, o que o
// atualizador está fazendo e um botão para procurar agora (sem esperar a próxima procura).
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAction } from '@/components/ui/Toast';
import useAppUpdate, { updateText } from '@/hooks/useAppUpdate';
import { backupAndInstall } from '@/services/appUpdate';

export default function AppUpdateCard() {
  const run = useAction();
  const { st, check, checking } = useAppUpdate();
  const [busy, setBusy] = useState(false);
  if (!st?.desktop) return null;
  const when = st.lastCheck ? new Date(st.lastCheck).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;
  return (
    <section className="card space-y-3 p-5" aria-label="Versão do app">
      <h2 className="flex items-center gap-2 font-bold">
        <RefreshCw size={18} className="text-accent" /> Versão do app
      </h2>
      <p className="text-sm text-muted">
        Instalada: <b className="text-ink">v{st.current}</b>
        {when ? ` · última procura: ${when}` : ''}
      </p>
      <p className="text-sm" role="status">
        {updateText(st)}
      </p>
      {st.status === 'downloading' && (
        <div className="h-2 overflow-hidden rounded-full bg-muted/20" aria-hidden="true">
          <div className="h-full rounded-full bg-info transition-all" style={{ width: `${st.progress || 0}%` }} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {st.status === 'ready' ? (
          <button
            className="btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await run(() => backupAndInstall(), 'Backup gravado. O app vai fechar, atualizar e abrir de novo.');
              if (!ok) setBusy(false);
            }}
          >
            {busy ? 'Fazendo backup...' : 'Fazer backup e atualizar'}
          </button>
        ) : (
          <button className="btn-secondary" disabled={checking || st.status === 'downloading' || st.status === 'checking'} onClick={check}>
            {checking || st.status === 'checking' ? 'Procurando...' : 'Procurar atualização agora'}
          </button>
        )}
      </div>
      <p className="text-xs text-faint">
        O app procura sozinho ao abrir, a cada hora e quando você volta para a janela. Nada é instalado sem você clicar, e antes de instalar ele grava um backup
        completo.
      </p>
    </section>
  );
}
