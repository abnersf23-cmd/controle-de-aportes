// Salva um lançamento rápido (aporte ou saque) e mostra o aviso com "Desfazer".
import { useCallback } from 'react';
import { useToast } from '@/components/ui/Toast';
import { brl } from '@/lib/finance';

export default function useQuickMove(data) {
  const toast = useToast();
  // Devolve true se salvou (para fechar a janela).
  const save = useCallback(
    async (f, bucketName) => {
      try {
        const isAporte = f.kind === 'aporte';
        const row = isAporte ? await data.addExtraContribution(f) : await data.addWithdrawal(f);
        toast(`${isAporte ? 'Aporte' : 'Saque'} de ${brl(row?.amount ?? f.amount)} lançado em ${bucketName}.`, {
          duration: 9000,
          action: row?.id && {
            label: 'Desfazer',
            onClick: () => (isAporte ? data.deleteExtraContribution(row.id) : data.deleteWithdrawal(row.id)).then(() => toast('Lançamento desfeito.'))
          }
        });
        return true;
      } catch (e) {
        toast(e?.message || 'Não foi possível lançar.', { type: 'error' });
        return false;
      }
    },
    [data, toast]
  );
  // Apaga um lançamento da lista e oferece "Desfazer" (volta a linha, e o movimento ligado na conta corrente).
  const remove = useCallback(
    async ev => {
      try {
        if (ev.ref?.table === 'records') await data.unmark(ev.asset);
        else {
          const row = ev.ref.table === 'extras' ? data.extras.find(e => e.id === ev.ref.id) : data.withdrawals.find(w => w.id === ev.ref.id);
          if (ev.ref.table === 'extras') await data.deleteExtraContribution(ev.ref.id);
          else await data.deleteWithdrawal(ev.ref.id);
          toast(`Lançamento de ${brl(Math.abs(ev.amount))} apagado.`, {
            duration: 9000,
            action: row && { label: 'Desfazer', onClick: () => data.restore(ev.ref.table, row) }
          });
          return;
        }
        toast('Aporte do mês desmarcado.');
      } catch (e) {
        toast(e?.message || 'Não foi possível apagar.', { type: 'error' });
      }
    },
    [data, toast]
  );
  return { save, remove };
}
