// O "cérebro" da Cifra na tela: a conversa, o que está esperando Confirmar e qual card
// ela está mexendo (brilho roxo). A faixa do topo, a barra de baixo, os selos dos cards
// e o card do menu leem daqui.
//
// 1. A frase passa primeiro pelo leitor local (lib/cifra.js): resposta pronta, custo zero.
// 2. Ação que grava: mostra o que vai mudar e só grava no Confirmar; depois oferece Desfazer.
// 3. Só o que não tem resposta pronta vai para a IA, se ela estiver ligada e dentro do teto.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import useSetting from '@/hooks/useSetting';
import { runCifraAction } from '@/db/cifra';
import { aiContext, badges, parseIntent, respond, watchList } from '@/lib/cifra';
import { CIFRA_DEFAULTS, CIFRA_KEY, addUsage, canUseAI } from '@/lib/cifraUsage';
import { usd } from '@/lib/finance';
import { askAI } from '@/services/cifraAI';
import { checkUpdate, updateStatus } from '@/services/appUpdate';

const Ctx = createContext(null);
const newId = () => Math.random().toString(36).slice(2);

export function CifraProvider({ facts, tab, goTo, children }) {
  const [settings, saveSettings] = useSetting(CIFRA_KEY, CIFRA_DEFAULTS);
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  // Lugares marcados para a faixa (abaixo do título). Só o primeiro mostra a faixa.
  const [slots, setSlots] = useState([]);
  const stripRef = useRef(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  const tabRef = useRef(tab);
  tabRef.current = tab;
  const push = m => setMsgs(list => [...list.slice(-11), { id: newId(), at: Date.now(), tab: tabRef.current, ...m }]);
  const patch = (id, p) => setMsgs(list => list.map(m => (m.id === id ? { ...m, ...p } : m)));
  const showStrip = () => setTimeout(() => stripRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 30);

  const send = useCallback(
    async raw => {
      const q = String(raw || '').trim();
      if (!q || busy || !facts || !settings) return;
      push({ role: 'user', text: q });
      showStrip();
      const intent = parseIntent(q, facts);
      // Versão do app: lê a situação do atualizador (e procura de novo, se não achou nada ainda).
      let update = null;
      if (intent.type === 'versao' || intent.type === 'versao-atualizar') {
        update = await updateStatus();
        if (update.desktop && !['ready', 'downloading', 'dev'].includes(update.status)) {
          try {
            update = { desktop: true, ...(await checkUpdate()) };
          } catch {
            /* responde com o que já tem */
          }
        }
      }
      const local = respond(intent, update ? { ...facts, update } : facts);
      if (local) {
        push({
          role: 'cifra',
          text: local.text,
          mood: local.mood,
          action: local.action,
          goTo: local.goTo,
          glow: local.glow,
          state: local.action ? 'pending' : null
        });
        if (intent.type === 'abrir') goTo(local.goTo);
        return;
      }
      const gate = canUseAI(settings, facts.month);
      if (!gate.ok) {
        push({
          role: 'cifra',
          mood: 'alerta',
          text:
            gate.reason === 'teto'
              ? `Essa precisaria da IA, mas o gasto deste mês chegou perto do teto de ${usd(settings.tetoUsd)}. Dá para aumentar o teto em Configurações > Cifra.`
              : 'Essa eu não sei responder só com as contas do app. Para perguntas abertas, ligue a IA em Configurações > Cifra. Digite "ajuda" para ver o que faço sem IA.',
          goTo: 'cifra'
        });
        return;
      }
      setBusy(true);
      try {
        const history = msgsRef.current.filter(m => !m.action && m.text).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));
        const res = await askAI({ question: q, context: aiContext(facts, tab), history });
        push({ role: 'cifra', text: res.text, mood: 'calma', ai: res.usage?.usd ?? 0 });
        await saveSettings({ uso: addUsage(settings, facts.month, res.usage) });
      } catch (e) {
        push({ role: 'cifra', text: e.message, mood: 'alerta' });
      } finally {
        setBusy(false);
      }
    },
    [busy, facts, settings, tab, goTo] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const confirm = async m => {
    patch(m.id, { state: 'running' });
    try {
      const done = await runCifraAction(m.action, { bills: facts.bills, month: facts.month });
      patch(m.id, { state: 'done', result: done.message, undo: done.undo, mood: 'feliz' });
    } catch (e) {
      patch(m.id, { state: 'error', result: e.message, mood: 'alerta' });
    }
  };
  const cancel = m => patch(m.id, { state: 'canceled', result: 'Cancelado. Nada mudou.', mood: 'calma' });
  const undo = async m => {
    patch(m.id, { state: 'running' });
    try {
      await m.undo();
      patch(m.id, { state: 'undone', result: 'Desfeito. Ficou como antes.', undo: null, mood: 'calma' });
    } catch (e) {
      patch(m.id, { state: 'error', result: e.message, mood: 'alerta' });
    }
  };
  const clear = () => setMsgs([]);

  const value = useMemo(() => {
    // A faixa mostra a última conversa desta tela (ou uma ação ainda esperando ok / com Desfazer).
    const last = [...msgs].reverse().find(m => m.role === 'cifra' && (m.tab === tab || m.state === 'pending' || (m.state === 'done' && m.undo)));
    const question = last && [...msgs.slice(0, msgs.indexOf(last))].reverse().find(m => m.role === 'user');
    const pending = msgs.find(m => m.state === 'pending');
    const watch = facts ? watchList(facts) : [];
    const mood = busy ? 'pensando' : pending ? 'alerta' : last?.mood || (watch.some(w => w.tone === 'bad' || w.tone === 'warn') ? 'alerta' : 'calma');
    const status = busy
      ? 'trabalhando…'
      : pending
        ? 'esperando seu ok'
        : last?.state === 'done'
          ? 'feito!'
          : watch.length
            ? `de olho em ${watch.length} ${watch.length === 1 ? 'coisa' : 'coisas'}`
            : 'tudo em dia';
    return {
      facts,
      tab,
      goTo,
      settings,
      msgs,
      busy,
      last,
      question,
      mood,
      status,
      watch,
      badges: facts ? badges(facts) : {},
      glow: busy ? null : last?.glow || null,
      send,
      confirm,
      cancel,
      undo,
      clear,
      stripRef,
      slots,
      addSlot: id => setSlots(list => [...list, id]),
      removeSlot: id => setSlots(list => list.filter(x => x !== id))
    };
  }, [facts, tab, goTo, settings, msgs, busy, send, slots]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCifra = () => useContext(Ctx);

// Classe do brilho roxo quando a Cifra está falando deste card.
export const GLOW = 'ring-2 ring-violet-500/60 shadow-[0_0_24px_rgba(139,92,246,0.25)]';
export function useGlow(key) {
  const c = useCifra();
  return Boolean(c && key && c.glow === key);
}

// Selo roxo num card: uma pergunta pronta para a Cifra (responde sem IA).
export function CifraBadge({ id, className = '' }) {
  const c = useCifra();
  const b = c?.badges?.[id];
  if (!b) return null;
  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        c.send(b.ask);
      }}
      className={`w-fit rounded-full bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-600 transition hover:bg-violet-500/25 dark:text-violet-300 print:hidden ${className}`}
    >
      {b.text}
    </button>
  );
}
