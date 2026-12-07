import { useEffect } from 'react';
import { syncCredits } from '@/db/account';

// Lança o salário e o vale que já venceram: ao abrir o app, ao voltar para ele e a cada hora.
// O app desktop não fica ligado o tempo todo, então não existe um "robô" esperando o dia 30:
// quem abre o app no dia 3 vê o salário do dia 30 lançado com a data certa.
export default function useAccountSync(enabled) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => syncCredits().catch(() => {});
    run();
    const id = setInterval(run, 60 * 60 * 1000);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);
}
