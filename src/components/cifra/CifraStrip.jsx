// Faixa do Cifra logo abaixo do título de cada tela (como na prévia v3).
// Sem conversa: uma dica calculada pelo app e atalhos. Com conversa: a pergunta, a resposta,
// os passos e, se for uma ação, Confirmar / Cancelar e depois Desfazer, tudo aqui mesmo.
import { useEffect, useState } from 'react';
import { Calculator, ChevronLeft, ChevronRight, EyeOff, Repeat2, Settings2, Sparkles, Square, Undo2, Volume2, X, Zap } from 'lucide-react';
import Cifra from './Cifra';
import TextoCifra from './TextoCifra';
import { useCifra } from './CifraContext';
import { pageTip } from '@/lib/cifra';
import { balloonState, tipSignature } from '@/lib/cifraBalao';
import { usd } from '@/lib/finance';

// Atalhos da faixa: [texto do botão, pergunta que vai para o Cifra].
const SHORTCUTS = {
  inicio: f => [
    ...(f.hasAccount && f.projected < 0 ? [['Por que negativo?', 'quanto sobra no fim do mês?']] : [['Quanto sobra?', 'quanto sobra no fim do mês?']]),
    ['Quanto dá para aportar?', 'quanto dá para aportar?']
  ],
  conta: () => [
    ['Quando recebo?', 'quando recebo o salário?'],
    ['Quanto sobra?', 'quanto sobra no fim do mês?']
  ],
  saques: () => [['Onde mais gasto?', 'onde mais gasto?']],
  gastos: () => [
    ['O que vence?', 'o que vence?'],
    ['Onde mais gasto?', 'onde mais gasto?']
  ],
  aportes: () => [
    ['Quanto dá para aportar?', 'quanto dá para aportar?'],
    ['E se eu aportar 300?', 'e se eu aportar 300?']
  ],
  investimentos: () => [
    ['Como estão os aportes?', 'como estão os aportes?'],
    ['Carteira x plano', 'o que está fora do plano?']
  ],
  acoes: () => [['Por que o rendimento está negativo?', 'por que o rendimento está negativo?']],
  plano: () => [['Como estão os aportes?', 'como estão os aportes?']]
};

const TONE = {
  calma: 'border-violet-500/25 bg-violet-500/[0.06]',
  feliz: 'border-emerald-500/30 bg-emerald-500/[0.07]',
  pensando: 'border-violet-500/45 bg-violet-500/[0.12]',
  alerta: 'border-amber-500/35 bg-amber-500/[0.07]'
};

function steps(m) {
  if (!m?.action) return [];
  const ok = {
    done: '✓ Gravado',
    undone: '↺ Desfeito',
    canceled: '✕ Cancelado',
    error: '! Não deu certo',
    running: '… Gravando',
    pending: '⏳ Esperando seu ok'
  }[m.state];
  return ['✓ Entendi o pedido', '✓ Fiz as contas com os números do app', ok];
}

// Onde a faixa aparece: depois do título da tela. Se a tela não tiver o lugar marcado,
// o App mostra a faixa no topo.
export function CifraHere() {
  const c = useCifra();
  const [id] = useState(() => Math.random().toString(36).slice(2));
  const { addSlot, removeSlot } = c || {};
  useEffect(() => {
    if (!addSlot) return undefined;
    addSlot(id);
    return () => removeSlot(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Com o Cifra vivo (3D), a faixa vira o balão que acompanha o porquinho (CifraViva.jsx).
  return c?.slots?.[0] === id && !c.viva ? <CifraStrip /> : null;
}

// Etiqueta de onde veio a resposta: grátis (app) ou IA (com o custo).
const FONTES = {
  pronta: [Zap, 'resposta do app · grátis'],
  calculo: [Calculator, 'calculadora do app · grátis'],
  repetida: [Repeat2, 'resposta repetida · grátis']
};
export function Fonte({ m }) {
  if (m?.fonte === 'ia' || (m?.ai != null && !m?.fonte)) {
    return (
      <p className="flex items-center gap-1 text-[11px] text-faint">
        <Sparkles size={11} /> {m.esforco === 'alto' ? 'análise com IA' : 'respondido com IA'} · {usd(m.ai || 0)}
      </p>
    );
  }
  const f = FONTES[m?.fonte];
  if (!f) return null;
  const [Icon, label] = f;
  return (
    <p className="flex items-center gap-1 text-[11px] text-faint">
      <Icon size={11} /> {label}
    </p>
  );
}

// variant 'balao': o mesmo conteúdo, compacto, dentro do balão do Cifra vivo.
export default function CifraStrip({ variant }) {
  const balloon = variant === 'balao';
  const c = useCifra();
  // Assinatura da dica que você abriu clicando no sinal (só nesta visita).
  const [openSig, setOpenSig] = useState(null);
  // No Início, o Cifra fala num lugar só: uma frase por vez, com "1 de N" para ver as outras
  // (o que antes eram os selos roxos espalhados pelos cards).
  const [page, setPage] = useState(0);
  if (!c?.facts || c.settings?.faixa === false) return null;
  const { facts, tab, last, question, busy } = c;
  const tip = pageTip(tab, facts);
  // Data comemorativa: a frase do dia aparece no Início, antes da dica de sempre.
  const party = c.theme && c.themeMode !== 'off' && tab === 'inicio' ? c.theme : null;
  const showing = busy || last;
  if (!showing && !tip && !party) return null;
  const mood = busy ? 'pensando' : showing ? last.mood || 'calma' : party && !(tip && tip.mood === 'alerta') ? party.mood : tip?.mood || 'calma';
  const m = showing ? last : null;
  const extras = tab === 'inicio' && !m && !busy ? Object.values(c.badges || {}).filter((b, i, all) => all.findIndex(x => x.text === b.text) === i) : [];
  const pages = 1 + extras.length;
  const at = Math.min(page, pages - 1);
  const extra = at > 0 ? extras[at - 1] : null;

  // Balão: conversa sempre aparece inteira; a dica da tela pode ficar oculta ou discreta.
  const sig = tipSignature(tab, { party, tip });
  const balao = c.settings?.balao || 'aberto';
  const view =
    m || busy ? 'inteira' : balloonState({ mode: balao, sig, hidden: c.settings?.ocultas?.[tab], seen: c.settings?.vistas?.[tab], open: openSig === sig });
  const mark = patch => c.saveSettings?.(patch);
  const openTip = () => {
    setOpenSig(sig);
    mark({ vistas: { ...(c.settings?.vistas || {}), [tab]: sig }, ocultas: { ...(c.settings?.ocultas || {}), [tab]: null } });
  };
  const hideTip = () => {
    setOpenSig(null);
    mark({ vistas: { ...(c.settings?.vistas || {}), [tab]: sig }, ocultas: { ...(c.settings?.ocultas || {}), [tab]: balao === 'aberto' ? sig : null } });
  };

  if (view !== 'inteira') {
    const novo = view === 'sinal-novo';
    // No balão: só um pontinho perto do Cifra (clique para ler).
    if (balloon)
      return (
        <section aria-label="Cifra nesta tela" className="print:hidden">
          <button
            type="button"
            onClick={openTip}
            className={`cv-dot ${novo ? 'cv-dot-new' : ''}`}
            aria-label={novo ? 'O Cifra tem algo novo para dizer. Clique para ver.' : 'Mostrar a dica do Cifra'}
            title={novo ? 'Tenho algo novo para te dizer' : 'Mostrar a dica'}
          />
        </section>
      );
    return (
      <section ref={c.stripRef} aria-label="Cifra nesta tela" className="rise flex items-center gap-3 print:hidden">
        <button
          type="button"
          onClick={openTip}
          className={`group flex items-center gap-2.5 rounded-full border py-1 pl-1 pr-4 text-left transition hover:-translate-y-0.5 ${novo ? 'border-amber-400/50 bg-amber-400/[0.08]' : 'border-line bg-surface/60'}`}
          aria-label={novo ? 'O Cifra tem algo novo para dizer. Clique para ver.' : 'Mostrar a dica do Cifra'}
        >
          <span className="relative">
            <Cifra size={40} mood={mood} />
            {novo && <span className="absolute right-0 top-0 h-3 w-3 animate-pulse rounded-full bg-amber-400 ring-2 ring-[rgb(var(--bg))]" />}
          </span>
          <span className="text-[13px] font-semibold">
            {novo ? (party ? `${party.titulo} Tenho algo para te dizer` : 'Tenho algo novo para te dizer') : 'Cifra'}
            <span className="font-normal text-muted"> · clique para ver</span>
          </span>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={balloon ? undefined : c.stripRef}
      aria-label="Cifra nesta tela"
      className={
        balloon
          ? 'flex flex-col gap-2.5 print:hidden'
          : `rise flex flex-wrap items-center gap-4 rounded-[18px] border px-[18px] py-3.5 transition-colors print:hidden ${TONE[mood] || TONE.calma}`
      }
      style={!balloon && party && !m && !busy && c.themeMode === 'app' ? { borderColor: `${party.cor}88`, background: `${party.cor}14` } : undefined}
    >
      {!balloon && <Cifra size={64} mood={mood} />}
      <div className={balloon ? 'space-y-1.5 pr-1' : 'min-w-[240px] flex-1 space-y-1.5'} aria-live="polite">
        {busy ? (
          <>
            {question && <p className="text-xs text-muted">Você: {msgsLastUser(c)}</p>}
            <p className="flex items-center gap-2 text-[15px] font-semibold">
              <Sparkles size={15} className="text-violet-500" /> {busy === 'alto' ? 'Analisando com a IA…' : 'Pensando com a IA…'}
            </p>
          </>
        ) : m ? (
          <>
            {question && <p className="text-xs text-muted">Você: {question.text}</p>}
            <TextoCifra texto={m.text} className="text-[15px] font-semibold leading-relaxed" />
            {m.action && (
              <div className="space-y-0.5 rounded-xl border border-violet-500/30 bg-surface/60 px-3 py-2 text-sm">
                <p className="font-semibold">{m.action.label}</p>
                {m.action.details.map(d => (
                  <p key={d} className="text-[13px] text-muted">
                    {d}
                  </p>
                ))}
              </div>
            )}
            {m.action && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                {steps(m).map(s => (
                  <span
                    key={s}
                    className={s.startsWith('⏳') ? 'font-semibold text-amber-500' : s.startsWith('✓ Grav') ? 'font-semibold text-accent' : 'text-muted'}
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
            {m.result && (
              <p className={`text-[13px] font-medium ${m.state === 'error' ? 'text-bad' : m.state === 'done' ? 'text-accent' : 'text-muted'}`}>{m.result}</p>
            )}
            {m.sugestoes && (
              <div className="flex flex-wrap gap-2 pt-0.5">
                {m.sugestoes.map(([label, ask]) => (
                  <button key={label} className="btn-secondary min-h-[34px] px-3 text-[13px]" onClick={() => c.send(ask)}>
                    {label}
                  </button>
                ))}
                {m.perguntaIA && (
                  <button
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-violet-500/40 px-3 text-[13px] font-semibold text-violet-500 hover:bg-violet-500/10"
                    onClick={() => c.send(m.perguntaIA, { forceAI: true })}
                    title="Manda a sua pergunta como está para a IA (usa tokens)"
                  >
                    <Sparkles size={13} /> Perguntar à IA
                  </button>
                )}
              </div>
            )}
            {m.aviso && (
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/[0.08] px-3 py-2 text-[13px] font-medium text-amber-600 dark:text-amber-400">
                {m.aviso}
              </p>
            )}
            <Fonte m={m} />
          </>
        ) : extra ? (
          <p className="text-[15px] font-semibold leading-relaxed">{extra.text.replace(/^Cifra:\s*/, '').replace(/^./, ch => ch.toUpperCase())}.</p>
        ) : (
          <>
            {party && (
              <p className="text-[15px] font-semibold leading-relaxed">
                <span className="mr-2 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-bold" style={{ background: `${party.cor}33` }}>
                  {party.titulo}
                </span>
                {party.frase}
              </p>
            )}
            {tip && <p className={`whitespace-pre-line font-semibold leading-relaxed ${party ? 'text-[13.5px] text-muted' : 'text-[15px]'}`}>{tip.text}</p>}
          </>
        )}
        {pages > 1 && (
          <div className="flex items-center gap-1.5 pt-0.5 text-xs text-faint">
            <button type="button" className="btn-ghost h-8 w-8 p-0" onClick={() => setPage((at + pages - 1) % pages)} aria-label="Frase anterior do Cifra">
              <ChevronLeft size={15} />
            </button>
            <span className="num" aria-live="polite">
              {at + 1} de {pages}
            </span>
            <button type="button" className="btn-ghost h-8 w-8 p-0" onClick={() => setPage((at + 1) % pages)} aria-label="Próxima frase do Cifra">
              <ChevronRight size={15} />
            </button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {m?.state === 'pending' && (
          <>
            <button className="btn-primary min-h-[40px] px-4" onClick={() => c.confirm(m)}>
              Confirmar
            </button>
            <button className="btn-secondary min-h-[40px] px-4" onClick={() => c.cancel(m)}>
              Cancelar
            </button>
          </>
        )}
        {m?.state === 'done' && m.undo && (
          <button className="btn-secondary min-h-[40px] px-4" onClick={() => c.undo(m)}>
            <Undo2 size={15} /> Desfazer
          </button>
        )}
        {m && !m.action && m.goTo && m.goTo !== tab && (
          <button className="btn-secondary min-h-[40px] px-4" onClick={() => c.goTo(m.goTo)}>
            {m.goTo === 'cifra' ? (
              <>
                <Settings2 size={15} /> Configurações do Cifra
              </>
            ) : (
              'Abrir a tela'
            )}
          </button>
        )}
        {extra && (
          <button className="btn-primary min-h-[40px] px-4 text-[13px]" onClick={() => c.send(extra.ask)}>
            Me explica
          </button>
        )}
        {!extra && !m && !busy && party?.acao && (
          <button
            className="min-h-[40px] rounded-xl px-4 text-[13px] font-bold text-slate-900 transition hover:brightness-110"
            style={{ background: party.cor }}
            onClick={() => c.send(party.acao[1])}
          >
            {party.acao[0]}
          </button>
        )}
        {!extra &&
          !m &&
          !busy &&
          (SHORTCUTS[tab]?.(facts) || []).slice(0, party?.acao ? 1 : 2).map(([label, ask], i) => (
            <button
              key={label}
              className={i === 0 ? 'btn-secondary min-h-[40px] px-4 text-[13px]' : 'btn-primary min-h-[40px] px-4 text-[13px]'}
              onClick={() => c.send(ask)}
            >
              {label}
            </button>
          ))}
        {!m && !busy && (
          <button className="btn-ghost p-2" onClick={hideTip} aria-label="Ocultar a mensagem do Cifra" title="Ocultar a mensagem (o Cifra continua aqui)">
            <EyeOff size={16} />
          </button>
        )}
        {m && c.voz && m.text && (
          <button
            className="btn-ghost p-2"
            onClick={() => c.ouvir(m)}
            aria-label={c.falando ? 'Parar a voz do Cifra' : 'Ouvir a resposta do Cifra'}
            title={c.falando ? 'Parar' : 'Ouvir de novo'}
          >
            {c.falando ? <Square size={15} /> : <Volume2 size={16} />}
          </button>
        )}
        {m && m.state !== 'pending' && m.state !== 'running' && (
          <button className="btn-ghost p-2" onClick={c.clear} aria-label="Fechar resposta do Cifra">
            <X size={16} />
          </button>
        )}
      </div>
    </section>
  );
}

const msgsLastUser = c => [...c.msgs].reverse().find(m => m.role === 'user')?.text || '';
