// Central de avisos (sininho): junta num lugar só os avisos que antes ficavam empilhados no topo
// das telas: atualização do app, backup, relatório do mês, taxas desatualizadas, orçamento e a
// conferência com o banco do começo do mês. Os avisos continuam os mesmos componentes de antes;
// o sininho conta quantos estão aparecendo agora.
import { useEffect, useRef, useState } from 'react';
import { Bell, Scale, X } from 'lucide-react';
import UpdateBanner from '@/components/UpdateBanner';
import BackupBanner from '@/components/BackupBanner';
import MonthCloseBanner from '@/components/MonthCloseBanner';
import RatesNotice from '@/components/cards/RatesNotice';
import BudgetAlert from '@/components/cards/BudgetAlert';
import { Notice } from '@/components/ui/Bits';
import useMarketRates from '@/hooks/useMarketRates';
import useAssistant from '@/hooks/useAssistant';
import { bucketBalance } from '@/lib/finance';
import { checkedInMonth } from '@/lib/reminders';
import { monthKey } from '@/lib/dates';

const DISMISS_KEY = 'conferencia-dispensada';

// Dia 1 a 5: lembrete de conferir os saldos com o banco (some quando você confere ou dispensa).
function BankCheckNotice({ buckets, goTo, onGo }) {
  const month = monthKey();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === month;
    } catch {
      return false;
    }
  });
  if (new Date().getDate() > 5 || dismissed || checkedInMonth(buckets, month)) return null;
  return (
    <Notice tone="info" icon={Scale}>
      <strong>Conferência do mês:</strong> digite o saldo de cada banco numa tela só e veja se o app bate.{' '}
      <button
        className="font-semibold underline"
        onClick={() => {
          onGo();
          goTo('conta/conferencia');
        }}
      >
        Conferir agora
      </button>{' '}
      ·{' '}
      <button
        className="underline"
        onClick={() => {
          try {
            localStorage.setItem(DISMISS_KEY, month);
          } catch {
            /* sem localStorage */
          }
          setDismissed(true);
        }}
      >
        Este mês não
      </button>
    </Notice>
  );
}

export default function NoticeCenter({ data, tab, goTo }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const list = useRef(null);
  const box = useRef(null);
  const market = useMarketRates();
  const assistant = useAssistant();

  // Conta os avisos que estão aparecendo (cada um fica num <div> próprio dentro da lista).
  useEffect(() => {
    const el = list.current;
    if (!el) return undefined;
    const update = () => setCount([...el.children].filter(c => c.childElementCount > 0).length);
    update();
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  // Fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => box.current && !box.current.contains(e.target) && setOpen(false);
    const onKey = e => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = id => {
    setOpen(false);
    goTo(id);
  };
  const balances = Object.fromEntries(
    data.buckets.filter(b => b.kind !== 'stocks').map(b => [b.id, bucketBalance(b, data.records, data.extras, data.withdrawals).balance])
  );
  return (
    <div ref={box} className="relative print:hidden">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-label={count ? `Avisos: ${count}` : 'Avisos: nenhum'}
        title="Avisos"
        className="relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-muted transition hover:text-ink"
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
            {count}
          </span>
        )}
      </button>
      <div
        role="dialog"
        aria-label="Central de avisos"
        className={
          open
            ? 'absolute right-0 top-12 z-40 max-h-[70vh] w-[min(440px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-surface p-3 shadow-2xl'
            : 'hidden'
        }
      >
        <div className="mb-2 flex items-center justify-between px-1">
          <strong className="text-sm">Avisos</strong>
          <button className="btn-ghost p-1.5" onClick={() => setOpen(false)} aria-label="Fechar avisos">
            <X size={16} />
          </button>
        </div>
        <div ref={list} className="notice-list space-y-2 [&>div>*]:!mb-0">
          <div>
            <UpdateBanner />
          </div>
          <div>{tab !== 'backup' && <BackupBanner goTo={go} />}</div>
          <div>
            <MonthCloseBanner />
          </div>
          <div>
            <BankCheckNotice buckets={data.buckets} goTo={goTo} onGo={() => setOpen(false)} />
          </div>
          <div>
            <RatesNotice market={market} buckets={data.buckets} updateRate={data.updateRate} balances={balances} />
          </div>
          <div>
            <BudgetAlert assistant={assistant} goTo={go} />
          </div>
        </div>
        {count === 0 && <p className="px-1 py-3 text-sm text-muted">Nenhum aviso agora. Tudo em dia.</p>}
      </div>
    </div>
  );
}
