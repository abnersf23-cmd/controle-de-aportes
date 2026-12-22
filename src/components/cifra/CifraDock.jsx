// Barra da Cifra, fixa embaixo de todas as telas: pergunte ou peça.
// 1. A frase passa primeiro pelo leitor local (lib/cifra.js): resposta pronta, custo zero.
// 2. Ação que grava (gasto, conta paga, plano): mostra o que vai mudar e só grava no Confirmar;
//    depois oferece Desfazer.
// 3. Só o que não tem resposta pronta vai para a IA, se ela estiver ligada e dentro do teto.
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Settings2, Sparkles, Undo2, X } from 'lucide-react';
import Cifra from './Cifra';
import useSetting from '@/hooks/useSetting';
import { runCifraAction } from '@/db/cifra';
import { aiContext, parseIntent, respond } from '@/lib/cifra';
import { CIFRA_DEFAULTS, CIFRA_KEY, addUsage, canUseAI } from '@/lib/cifraUsage';
import { askAI } from '@/services/cifraAI';
import { usd } from '@/lib/finance';

const newId = () => Math.random().toString(36).slice(2);
const SUGGESTIONS = ['O que vence?', 'Quanto dá para aportar?'];

export default function CifraDock({ facts, tab, goTo, request }) {
  const [settings, saveSettings] = useSetting(CIFRA_KEY, CIFRA_DEFAULTS);
  const [text, setText] = useState('');
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const lastRequest = useRef(null);

  const push = m => setMsgs(list => [...list.slice(-11), { id: newId(), ...m }]);
  const patch = (id, p) => setMsgs(list => list.map(m => (m.id === id ? { ...m, ...p } : m)));

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs, busy]);
  // Esc fecha o painel.
  useEffect(() => {
    if (!open) return;
    const onKey = e => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async raw => {
    const q = String(raw ?? text).trim();
    if (!q || busy || !facts) return;
    setText('');
    setOpen(true);
    push({ role: 'user', text: q });
    const intent = parseIntent(q, facts);
    const local = respond(intent, facts);
    if (local) {
      push({ role: 'cifra', text: local.text, mood: local.mood, action: local.action, goTo: local.goTo, state: local.action ? 'pending' : null });
      if (intent.type === 'abrir') goTo(local.goTo);
      return;
    }
    // Sem resposta pronta: IA (se puder).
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
      const history = msgs.filter(m => !m.action && m.text).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));
      const res = await askAI({ question: q, context: aiContext(facts, tab), history });
      push({ role: 'cifra', text: res.text, mood: 'calma', ai: res.usage?.usd ?? 0 });
      await saveSettings({ uso: addUsage(settings, facts.month, res.usage) });
    } catch (e) {
      push({ role: 'cifra', text: e.message, mood: 'alerta' });
    } finally {
      setBusy(false);
    }
  };

  // Pedido vindo de fora (ex.: botão "O que você faz?" da faixa).
  useEffect(() => {
    if (request && request.id !== lastRequest.current) {
      lastRequest.current = request.id;
      send(request.text);
    }
  });

  const confirm = async m => {
    patch(m.id, { state: 'running' });
    try {
      const done = await runCifraAction(m.action, { bills: facts.bills, month: facts.month });
      patch(m.id, { state: 'done', result: done.message, undo: done.undo, mood: 'feliz' });
    } catch (e) {
      patch(m.id, { state: 'error', result: e.message, mood: 'alerta' });
    }
  };
  const undo = async m => {
    patch(m.id, { state: 'running' });
    try {
      await m.undo();
      patch(m.id, { state: 'undone', result: 'Desfeito. Ficou como antes.', undo: null, mood: 'calma' });
    } catch (e) {
      patch(m.id, { state: 'error', result: e.message, mood: 'alerta' });
    }
  };

  if (!facts || !settings) return null;
  const last = [...msgs].reverse().find(m => m.role === 'cifra');
  const mood = busy ? 'pensando' : last?.mood || 'calma';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[68px] z-40 px-3 print:hidden lg:bottom-4 lg:left-64">
      <div className="pointer-events-auto mx-auto flex max-w-2xl flex-col gap-2">
        {open && msgs.length > 0 && (
          <section className="card no-lift flex max-h-[min(60vh,460px)] flex-col overflow-hidden rounded-2xl shadow-2xl" aria-label="Conversa com a Cifra">
            <header className="flex items-center gap-2 border-b border-line px-4 py-2">
              <Cifra size={26} mood={mood} />
              <span className="flex-1 text-sm font-bold">Cifra</span>
              {busy && (
                <span className="flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-500 dark:text-violet-300">
                  <Sparkles size={12} /> usando IA
                </span>
              )}
              <button className="btn-ghost p-1.5" onClick={() => setMsgs([])} title="Limpar conversa">
                <span className="text-xs">Limpar</span>
              </button>
              <button className="btn-ghost p-1.5" onClick={() => setOpen(false)} aria-label="Fechar conversa">
                <X size={16} />
              </button>
            </header>
            <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3" aria-live="polite">
              {msgs.map(m =>
                m.role === 'user' ? (
                  <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-3 py-2 text-sm">
                    {m.text}
                  </p>
                ) : (
                  <Answer
                    key={m.id}
                    m={m}
                    goTo={goTo}
                    onConfirm={() => confirm(m)}
                    onCancel={() => patch(m.id, { state: 'canceled', result: 'Cancelado. Nada mudou.' })}
                    onUndo={() => undo(m)}
                  />
                )
              )}
              {busy && <p className="text-sm text-muted">Pensando com a IA…</p>}
            </div>
          </section>
        )}
        <form
          onSubmit={e => {
            e.preventDefault();
            send();
          }}
          className="card no-lift flex items-center gap-2 rounded-2xl px-2.5 py-2 shadow-xl focus-within:border-violet-500/50"
        >
          <button type="button" onClick={() => setOpen(o => !o)} aria-label={open ? 'Esconder conversa' : 'Mostrar conversa'} className="rounded-full">
            <Cifra size={34} mood={mood} />
          </button>
          <input
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onFocus={() => msgs.length && setOpen(true)}
            maxLength={500}
            aria-label="Pergunte ou peça à Cifra"
            placeholder='Pergunte ou peça à Cifra… ex.: "gastei 20 no uber"'
            className="min-h-[40px] min-w-0 flex-1 border-0 bg-transparent text-[14.5px] shadow-none outline-none ring-0 placeholder:text-faint focus:outline-none focus:ring-0 focus-visible:outline-none"
          />
          {!text && !msgs.length && (
            <div className="hidden gap-1 2xl:flex">
              {SUGGESTIONS.map(s => (
                <button type="button" key={s} onClick={() => send(s)} className="chip whitespace-nowrap text-xs">
                  {s}
                </button>
              ))}
            </div>
          )}
          <button className="btn-primary h-9 w-9 shrink-0 justify-center rounded-xl p-0" disabled={!text.trim() || busy} aria-label="Enviar para a Cifra">
            <ArrowUp size={18} />
          </button>
        </form>
      </div>
    </div>
  );
}

function Answer({ m, goTo, onConfirm, onCancel, onUndo }) {
  return (
    <div className="flex items-start gap-2">
      <Cifra size={24} mood={m.mood} float={false} className="mt-0.5" />
      <div className="min-w-0 max-w-[90%] space-y-2">
        <p className="whitespace-pre-line text-sm leading-relaxed">{m.text}</p>
        {m.action && (
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/[0.06] p-3 text-sm">
            <p className="font-semibold">{m.action.label}</p>
            {m.action.details.map(d => (
              <p key={d} className="mt-0.5 text-[13px] text-muted">
                {d}
              </p>
            ))}
            {m.state === 'pending' && (
              <div className="mt-2.5 flex gap-2">
                <button className="btn-primary px-3 py-1.5 text-sm" onClick={onConfirm}>
                  Confirmar
                </button>
                <button className="btn-secondary px-3 py-1.5 text-sm" onClick={onCancel}>
                  Cancelar
                </button>
              </div>
            )}
            {m.state === 'running' && <p className="mt-2 text-[13px] text-muted">Gravando…</p>}
            {m.result && (
              <p className={`mt-2 text-[13px] font-medium ${m.state === 'error' ? 'text-bad' : m.state === 'done' ? 'text-accent' : 'text-muted'}`}>
                {m.result}
              </p>
            )}
            {m.state === 'done' && m.undo && (
              <button className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold text-violet-500 dark:text-violet-300" onClick={onUndo}>
                <Undo2 size={14} /> Desfazer
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {m.goTo && !m.action && (
            <button className="flex items-center gap-1 text-xs font-semibold text-accent" onClick={() => goTo(m.goTo)}>
              {m.goTo === 'cifra' ? <Settings2 size={12} /> : null} Abrir {m.goTo === 'cifra' ? 'Configurações da Cifra' : 'a tela'}
            </button>
          )}
          {m.ai != null && (
            <span className="flex items-center gap-1 text-[11px] text-faint">
              <Sparkles size={11} /> respondido com IA · {usd(m.ai)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
