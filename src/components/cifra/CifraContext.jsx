// O "cérebro" do Cifra na tela: a conversa, o que está esperando Confirmar e qual card
// ele está mexendo (brilho roxo). A faixa do topo, a barra de baixo, os selos dos cards
// e o card do menu leem daqui.
//
// Triagem (lib/cifraTriagem.js), do mais barato para o mais caro:
// 1. Calculadora e glossário: conta com os números da frase ou termo conhecido. Grátis.
// 2. Leitor local (lib/cifra.js): resposta pronta. Grátis. Ação que grava só grava no Confirmar.
// 3. Pergunta curta/confusa: "Você quis dizer?" com perguntas prontas + botão "Perguntar à IA".
// 4. IA (se ligada e dentro do teto), com esforço médio ou alto conforme a pergunta. A mesma
//    pergunta com os mesmos números no mesmo dia reaproveita a resposta, sem gastar.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import useSetting from '@/hooks/useSetting';
import { runCifraAction } from '@/db/cifra';
import { aiContext, badges, parseIntent, respond, watchList } from '@/lib/cifra';
import { CIFRA_DEFAULTS, CIFRA_KEY, addFree, addUsage, canUseAI, monthUsage, tetoNotice } from '@/lib/cifraUsage';
import { answerKey, calcAnswer, focusSections, parseCalc, parseGlossary, pedeAnalise, triage } from '@/lib/cifraTriagem';
import { usd } from '@/lib/finance';
import { askAI } from '@/services/cifraAI';
import { checkUpdate, updateStatus } from '@/services/appUpdate';
import { onCifraEvent } from '@/lib/cifraEvents';
import { climate, fatFor } from '@/lib/cifraLook';
import { activeTheme } from '@/lib/temas';
import { today as todayKey } from '@/lib/dates';
import { hasWebGL } from '@/lib/cifraViva';
import { aoFalar } from '@/lib/vozNivel';
import { falarVoz, pararVoz, prepararVoz } from '@/services/cifraVoz';
import { ouvir as ouvirFala, prepararOuvir, statusOuvir } from '@/services/cifraOuvir';
import { corrigirFala, respostaCurta } from '@/lib/vozNumeros';

// Depois de quanto tempo sem mexer no app o Cifra cochila (acorda no primeiro clique ou tecla).
const SLEEP_AFTER_MS = 3 * 60 * 1000;
export const PERFIL_KEY = 'perfil';
export const TEMAS_KEY = 'temas';
export const TEMAS_DEFAULTS = { modo: 'app', halloween: false };

const Ctx = createContext(null);
// Respostas da IA desta sessão (mesma pergunta + mesmos números = mesma resposta, sem gastar).
const memo = new Map();
const MEMO_MAX = 30;
const newId = () => Math.random().toString(36).slice(2);

export function CifraProvider({ facts, ops = null, tab, goTo, children }) {
  const [settings, saveSettings] = useSetting(CIFRA_KEY, CIFRA_DEFAULTS);
  const [perfil] = useSetting(PERFIL_KEY, { nome: '', aniversario: '' });
  const [temas] = useSetting(TEMAS_KEY, TEMAS_DEFAULTS);
  const [instalado, saveInstalado] = useSetting('instalado', { em: '' });
  const [event, setEvent] = useState(null);
  const [sleeping, setSleeping] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const [busy, setBusy] = useState(false);
  // Lugares marcados para a faixa (abaixo do título). Só o primeiro mostra a faixa.
  const [slots, setSlots] = useState([]);
  const stripRef = useRef(null);
  // O Cifra vivo (3D) se registra aqui para mostrar o que está fazendo (andar até o menu, apertar).
  const vivaRef = useRef(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  const tabRef = useRef(tab);
  tabRef.current = tab;
  const push = m => setMsgs(list => [...list.slice(-11), { id: newId(), at: Date.now(), tab: tabRef.current, ...m }]);
  const patch = (id, p) => setMsgs(list => list.map(m => (m.id === id ? { ...m, ...p } : m)));
  const showStrip = () => setTimeout(() => stripRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 30);

  // Configurações mais novas, mesmo antes do banco devolver a gravação (duas perguntas seguidas
  // não podem somar o gasto em cima de um valor velho).
  const settingsRef = useRef(settings);
  if (settings && settings !== settingsRef.lastSeen) {
    // O banco pode devolver uma leitura de antes da última gravação: o gasto nunca volta para trás.
    const mine = settingsRef.current?.uso || {};
    const uso = { ...(settings.uso || {}) };
    for (const [m, u] of Object.entries(mine)) if ((u?.n || 0) + (u?.gratis || 0) > (uso[m]?.n || 0) + (uso[m]?.gratis || 0)) uso[m] = u;
    settingsRef.current = { ...settings, uso };
    settingsRef.lastSeen = settings;
  }
  const saveUso = uso => {
    settingsRef.current = { ...settingsRef.current, uso };
    return saveSettings({ uso });
  };
  const countFree = () => saveUso(addFree(settingsRef.current, facts.month)).catch(() => {});

  // opts.forceAI: o botão "Perguntar à IA" do "Você quis dizer?" pula a triagem.
  const send = useCallback(
    async (raw, opts = {}) => {
      const q = String(raw || '').trim();
      if (!q || busy || !facts || !settings) return;
      if (!opts.forceAI) {
        push({ role: 'user', text: q });
        showStrip();
        // "sim" / "não" com uma ação esperando ok, e "desfaz" depois de uma ação feita (escrito ou falado).
        const curta = q.split(/\s+/).length <= 3 ? respostaCurta(q) : null;
        const pend = msgsRef.current.find(m => m.state === 'pending');
        const feita = [...msgsRef.current].reverse().find(m => m.state === 'done' && m.undo);
        if (curta === 'sim' && pend) return confirmRef.current(pend);
        if (curta === 'nao' && pend) return cancelRef.current(pend);
        if (curta === 'desfazer') {
          if (feita) return undoRef.current(feita);
          push({ role: 'cifra', text: 'Não tem nada para desfazer agora.', mood: 'calma', fonte: 'pronta' });
          return;
        }
        // Nível 1: calculadora (frase com todos os números) e glossário.
        const calc = parseCalc(q, facts) || parseGlossary(q);
        if (calc) {
          const a = calc.type === 'glossario' ? { text: calc.text, mood: 'calma' } : calcAnswer(calc, facts);
          push({ role: 'cifra', text: a.text, mood: a.mood, fonte: 'calculo' });
          countFree();
          return;
        }
        const intent = parseIntent(q, facts);
        // "repete" fala de novo a última resposta; "cancela" com ação esperando ok cancela ela.
        if (intent.type === 'conversa' && intent.kind === 'repete') {
          const ultima = [...msgsRef.current].reverse().find(m => m.role === 'cifra' && m.text);
          push({ role: 'cifra', text: ultima ? ultima.result || ultima.text : 'Ainda não falei nada nesta conversa.', mood: 'calma', fonte: 'pronta' });
          return;
        }
        if (intent.type === 'conversa' && intent.kind === 'cancela' && pend) return cancelRef.current(pend);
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
        // Nível 2: resposta pronta (a não ser que a frase peça análise sobre aquele número).
        const local = pedeAnalise(q, intent) ? null : respond(intent, update ? { ...facts, update } : facts);
        if (local) {
          const msg = {
            id: newId(),
            role: 'cifra',
            text: local.text,
            mood: local.mood,
            action: local.action,
            goTo: local.goTo,
            glow: local.glow,
            quadro: local.quadro,
            sugestoes: local.sugestoes,
            state: local.action ? 'pending' : null,
            fonte: 'pronta'
          };
          push(msg);
          // Ações de tela (tema, zoom, buscar cotações) não precisam de Confirmar: rodam na hora
          // e a resposta mostra o Desfazer.
          if (local.action?.auto) confirmRef.current(msg);
          // Com o Cifra vivo, ele anda até o menu e aperta; a tela abre quando ele aperta.
          if (intent.type === 'abrir') (vivaRef.current?.pressNav || ((id, go) => go()))(local.goTo, () => goTo(local.goTo));
          countFree();
          return;
        }
      }
      // Nível 3: pergunta curta/confusa vira "Você quis dizer?" (só gasta se clicar em Perguntar à IA).
      const tri = opts.forceAI ? { nivel: 'ia', esforco: opts.esforco || triage(q).esforco || 'medio' } : triage(q);
      if (tri.nivel === 'sugestao') {
        push({
          role: 'cifra',
          mood: 'pensando',
          text: 'Não tenho certeza do que você quis dizer. É alguma destas?',
          sugestoes: tri.sugestoes,
          perguntaIA: q,
          fonte: 'pronta'
        });
        return;
      }
      // Nível 4: IA.
      const cur = settingsRef.current;
      const gate = canUseAI(cur, facts.month);
      if (!gate.ok) {
        push({
          role: 'cifra',
          mood: 'alerta',
          text:
            gate.reason === 'teto'
              ? `Essa é uma pergunta difícil e precisa da IA, mas atingi o teto de ${usd(cur.tetoUsd)} deste mês. Não consigo mais responder perguntas difíceis até o mês virar (ou até você aumentar o teto em Configurações > Cifra). Continuo respondendo de graça as perguntas do app e as contas: digite "ajuda" para ver quais.`
              : 'Essa precisa da IA (é uma pergunta de análise, não de conta pronta). Para usar, ligue a IA em Configurações > Cifra. Digite "ajuda" para ver o que faço sem IA.',
          goTo: 'cifra'
        });
        return;
      }
      const context = aiContext(facts, tab);
      const key = answerKey(q, context);
      if (memo.has(key)) {
        push({ role: 'cifra', text: memo.get(key), mood: 'calma', fonte: 'repetida' });
        countFree();
        return;
      }
      setBusy(tri.esforco === 'alto' ? 'alto' : 'medio');
      try {
        const history = msgsRef.current
          .filter(m => !m.action && !m.sugestoes && m.fonte !== 'calculo' && m.text)
          .map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));
        const left = Number(cur.tetoUsd) > 0 ? Math.max(0.01, Number(cur.tetoUsd) - monthUsage(cur, facts.month).usd) : null;
        const res = await askAI({ question: q, context, focus: focusSections(q), history, esforco: tri.esforco, maxUsd: left });
        const before = settingsRef.current;
        const uso = addUsage(before, facts.month, res.usage);
        const aviso = tetoNotice(before, { ...before, uso }, facts.month);
        push({
          role: 'cifra',
          text: res.text,
          mood: aviso ? 'alerta' : 'calma',
          ai: res.usage?.usd ?? 0,
          fonte: 'ia',
          esforco: tri.esforco,
          aviso,
          goTo: aviso ? 'cifra' : undefined
        });
        if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value);
        memo.set(key, res.text);
        await saveUso(uso);
      } catch (e) {
        push({ role: 'cifra', text: e.message, mood: 'alerta' });
      } finally {
        setBusy(false);
      }
    },
    [busy, facts, settings, tab, goTo] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Data da primeira vez que o app abriu com o Cifra novo: vira o "aniversário do Cifra".
  useEffect(() => {
    if (instalado && !instalado.em) saveInstalado({ em: todayKey() });
  }, [instalado]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aporte, gasto, meta: o Cifra reage por uns 2,6 s e volta ao normal.
  useEffect(() => {
    let timer;
    const off = onCifraEvent(e => {
      if (e.type === 'planilha') return; // aviso para a tela de Gastos mensais, não é reação
      clearTimeout(timer);
      setEvent(e);
      setSleeping(false);
      timer = setTimeout(() => setEvent(null), 2700);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, []);

  // Passou de uma meta (10 mil, 25 mil...): comemora uma vez. Na primeira leitura só guarda o nível.
  const level = useRef(null);
  const invested = facts?.invested;
  useEffect(() => {
    if (invested == null) return;
    const now = fatFor(invested);
    if (level.current != null && now > level.current) {
      setEvent({ type: 'meta', id: Date.now() });
      setTimeout(() => setEvent(null), 4000);
    }
    level.current = now;
  }, [invested]);

  // Cochilo: sem clique, tecla ou movimento por alguns minutos.
  useEffect(() => {
    let lastMove = Date.now();
    const wake = () => {
      lastMove = Date.now();
      setSleeping(s => (s ? false : s));
    };
    const evs = ['pointerdown', 'keydown', 'pointermove', 'wheel'];
    evs.forEach(e => window.addEventListener(e, wake, { passive: true }));
    const iv = setInterval(() => {
      if (Date.now() - lastMove > SLEEP_AFTER_MS && !document.hidden) setSleeping(true);
    }, 20000);
    return () => {
      evs.forEach(e => window.removeEventListener(e, wake));
      clearInterval(iv);
    };
  }, []);

  const confirm = async m => {
    patch(m.id, { state: 'running' });
    try {
      const done = await runCifraAction(m.action, { bills: facts.bills, month: facts.month, ops });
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
  // Para o send (definido antes) chamar as versões atuais.
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  const undoRef = useRef(undo);
  undoRef.current = undo;
  const clear = () => {
    pararVoz();
    setMsgs([]);
  };

  // Voz (Configurações > Cifra > Voz): o Cifra fala cada resposta nova. Falhou? Fica em silêncio
  // (o texto já está na tela). Nunca usa a voz do Windows.
  const [falando, setFalando] = useState(false);
  useEffect(() => aoFalar(setFalando), []);
  const vozLigada = Boolean(settings?.voz);
  useEffect(() => {
    if (vozLigada) prepararVoz();
    else pararVoz();
  }, [vozLigada]);
  const falado = useRef(new Set());
  const textoFalado = m => (m.result && ['done', 'undone', 'error', 'canceled'].includes(m.state) ? m.result : m.text);
  useEffect(() => {
    const m = msgs[msgs.length - 1];
    if (!m || m.role !== 'cifra' || m.state === 'running') return;
    const key = `${m.id}:${m.state || ''}`;
    if (falado.current.has(key)) return;
    falado.current.add(key);
    if (falado.current.size > 60) falado.current = new Set([...falado.current].slice(-30));
    if (vozLigada) falarVoz(textoFalado(m), { velocidade: Number(settings?.vozVelocidade) || 1 });
  }, [msgs]); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvir = m => (falando ? pararVoz() : falarVoz(textoFalado(m), { velocidade: Number(settings?.vozVelocidade) || 1 }));

  // Pedir com voz (🎤 ou Ctrl+Espaço): o microfone só abre aqui, a pedido, e fecha sozinho.
  // Com uma ação esperando ok, ouve só "sim" / "não"; "desfazer" desfaz a última ação feita.
  const [ouvirPronto, setOuvirPronto] = useState(false);
  const [ouvido, setOuvido] = useState(null); // { texto } ou { erro }: aviso na barra do Cifra
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      statusOuvir().then(s => {
        if (!vivo) return;
        setOuvirPronto(Boolean(s.desktop && s.temPacote));
        if (s.desktop && s.temPacote && s.status !== 'pronto') prepararOuvir();
      });
    ler();
    window.addEventListener('cifra-ouvir-status', ler);
    return () => {
      vivo = false;
      window.removeEventListener('cifra-ouvir-status', ler);
    };
  }, []);
  const pedirComVoz = async () => {
    const pend = msgs.find(m => m.state === 'pending');
    const desfazivel = [...msgs].reverse().find(m => m.state === 'done' && m.undo);
    setOuvido(null);
    const r = await ouvirFala({ modo: pend ? 'curto' : 'livre' });
    if (r.erro) return setOuvido({ erro: r.erro });
    const bruto = r.texto;
    if (!bruto) return setOuvido({ erro: 'Não ouvi nada. Clique no microfone e fale de novo, ou escreva.' });
    const curta = respostaCurta(bruto);
    if (pend && curta === 'sim') {
      setOuvido({ texto: 'sim' });
      return confirm(pend);
    }
    if (pend && curta === 'nao') {
      setOuvido({ texto: 'não' });
      return cancel(pend);
    }
    if (pend) return setOuvido({ erro: `Ouvi "${bruto}". Para esta ação, diga "sim" ou "não" (ou use os botões).` });
    // Logo depois de uma ação, o reconhecedor costuma ouvir "desfazer" como "fazer" / "de fazer".
    if (desfazivel && (curta === 'desfazer' || /^((de|des|dis|e)\s*)?(fazer|faz|faze)$|^(desfaz\w*|refazer)$/i.test(bruto.trim()))) {
      setOuvido({ texto: 'desfazer' });
      return undo(desfazivel);
    }
    const texto = corrigirFala(bruto);
    setOuvido({ texto });
    return send(texto);
  };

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
    const mode = temas?.modo || 'app';
    const theme =
      mode === 'off' || !perfil || !instalado
        ? null
        : activeTheme(new Date(), { aniversario: perfil.aniversario, nome: perfil.nome, instalado: instalado.em, halloween: temas?.halloween });
    const look = {
      outfit: theme?.id || null,
      years: theme?.anos || 1,
      fat: facts ? fatFor(facts.invested) : 1,
      event,
      sleeping: sleeping && !busy && !pending,
      looking: Boolean(!busy && last?.glow),
      climate: climate(facts),
      pending: Boolean(pending)
    };
    return {
      facts,
      tab,
      goTo,
      settings,
      saveSettings,
      perfil,
      theme,
      themeMode: mode,
      look,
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
      voz: vozLigada,
      falando,
      ouvir,
      ouvirPronto,
      ouvido,
      limparOuvido: () => setOuvido(null),
      pedirComVoz,
      stripRef,
      vivaRef,
      viva: Boolean(settings && settings.viva !== false && hasWebGL()),
      slots,
      addSlot: id => setSlots(list => [...list, id]),
      removeSlot: id => setSlots(list => list.filter(x => x !== id))
    };
  }, [facts, tab, goTo, settings, msgs, busy, send, slots, perfil, temas, instalado, event, sleeping, falando, ouvirPronto, ouvido]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCifra = () => useContext(Ctx);

// Classe do brilho roxo quando o Cifra está falando deste card.
export const GLOW = 'ring-2 ring-violet-500/60 shadow-[0_0_24px_rgba(139,92,246,0.25)]';
export function useGlow(key) {
  const c = useCifra();
  return Boolean(c && key && c.glow === key);
}

// Selo roxo num card: uma pergunta pronta para o Cifra (responde sem IA).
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
