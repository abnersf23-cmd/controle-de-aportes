// Situação da atualização automática do app desktop, lida de electron/updater.js.
// Pergunta a cada 30 s (a cada 3 s enquanto baixa, para a porcentagem andar).
// No navegador devolve { desktop: false } e para de perguntar.
import { useCallback, useEffect, useState } from 'react';
import { checkUpdate, updateStatus } from '@/services/appUpdate';

export default function useAppUpdate() {
  const [st, setSt] = useState(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let alive = true;
    let id = null;
    const tick = async () => {
      const s = await updateStatus();
      if (!alive) return;
      setSt(s);
      if (!s.desktop) return;
      id = setTimeout(tick, s.status === 'downloading' || s.status === 'checking' ? 3000 : 30000);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, []);
  const check = useCallback(async () => {
    setChecking(true);
    try {
      setSt({ desktop: true, ...(await checkUpdate()) });
    } catch {
      /* o estado de erro chega na próxima leitura */
    } finally {
      setChecking(false);
    }
  }, []);
  return { st, check, checking };
}

// Frase curta para a situação (card de Configurações e Cifra).
export function updateText(st) {
  if (!st?.desktop) return 'Atualização automática só existe no app instalado.';
  switch (st.status) {
    case 'checking':
      return 'Procurando versão nova...';
    case 'downloading':
      return `Baixando a versão ${st.version} (${st.progress || 0}%). Você pode continuar usando.`;
    case 'ready':
      return `Versão ${st.version} pronta para instalar.`;
    case 'none':
      return `Você está na versão mais nova (${st.current}).`;
    case 'error':
      return 'Não consegui procurar a atualização agora (sem internet ou GitHub fora do ar). Seus dados não foram afetados.';
    case 'dev':
      return 'Modo de desenvolvimento: sem atualização automática.';
    default:
      return 'Ainda não procurei versão nova.';
  }
}
