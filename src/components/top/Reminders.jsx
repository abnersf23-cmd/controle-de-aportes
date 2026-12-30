// Lembretes do Windows: a cada minuto vê se tem conta vencendo, salário caindo ou a conferência
// do mês, e mostra uma notificação do sistema (uma vez por dia para cada aviso). Funciona com o
// app aberto, mesmo minimizado. Clicar na notificação traz o app para frente na tela certa.
// As regras estão em lib/reminders.js; as opções, em Configurações > Lembretes.
import { useEffect, useRef } from 'react';
import useAccount from '@/hooks/useAccount';
import useSetting from '@/hooks/useSetting';
import { REMINDERS_KEY, REMINDER_DEFAULTS, SENT_KEY, checkedInMonth, dueReminders, pruneSent } from '@/lib/reminders';
import { addMonths, monthKey, today as todayKey } from '@/lib/dates';

const readSent = () => {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) || '{}') || {};
  } catch {
    return {};
  }
};
const writeSent = sent => {
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
  } catch {
    /* sem localStorage: pode repetir o aviso no mesmo dia */
  }
};

export const canNotify = () => typeof window !== 'undefined' && 'Notification' in window;

// Mostra uma notificação. Devolve false se o sistema não deixou.
export async function notify({ title, body, go }, goTo) {
  if (!canNotify()) return false;
  try {
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return false;
    const n = new Notification(title, { body, tag: title });
    n.onclick = () => {
      window.focus();
      if (go && goTo) goTo(go);
    };
    return true;
  } catch {
    return false;
  }
}

export default function Reminders({ data, goTo }) {
  const month = monthKey();
  const cur = useAccount(data);
  const next = useAccount(data, addMonths(month, 1));
  const [settings] = useSetting(REMINDERS_KEY, REMINDER_DEFAULTS);
  const state = useRef({});
  state.current = { cur, next, settings, buckets: data.buckets, goTo };

  useEffect(() => {
    const tick = async () => {
      const { cur: a, next: b, settings: cfg, buckets, goTo: go } = state.current;
      if (!cfg || a.loading || b.loading || !canNotify()) return;
      const now = new Date();
      const sent = pruneSent(readSent(), now);
      const list = dueReminders({
        settings: cfg,
        now,
        sent,
        months: [
          { month: a.month, bills: a.bills, incomes: a.incomes },
          { month: b.month, bills: b.bills, incomes: b.incomes }
        ],
        checkedThisMonth: checkedInMonth(buckets, monthKey(now))
      });
      for (const r of list) if (await notify(r, go)) sent[r.key] = todayKey();
      writeSent(sent);
    };
    const first = setTimeout(tick, 5000); // deixa o app abrir primeiro
    const every = setInterval(tick, 60 * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  return null;
}
