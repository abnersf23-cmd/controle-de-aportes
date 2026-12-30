// Configurações > Cifra: liga/desliga a IA, guarda a chave da API (no app desktop, cifrada
// pelo Windows) e mostra o teto e o gasto do mês.
import { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import Cifra from '@/components/cifra/Cifra';
import OuvirConfig from '@/components/cifra/OuvirConfig';
import VozConfig from '@/components/cifra/VozConfig';
import { Field, Notice, PageHeader, Segmented, Stat } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import useSetting from '@/hooks/useSetting';
import { monthKey } from '@/lib/dates';
import { monthLabel, usd } from '@/lib/finance';
import { CIFRA_DEFAULTS, CIFRA_KEY, monthUsage } from '@/lib/cifraUsage';
import { HELP_TEXT } from '@/lib/cifra';
import { aiStatus, removeKey, saveKey } from '@/services/cifraAI';

export default function CifraConfig() {
  const run = useAction();
  const [settings, save] = useSetting(CIFRA_KEY, CIFRA_DEFAULTS);
  const [status, setStatus] = useState(null);
  const [key, setKey] = useState('');
  const [teto, setTeto] = useState('');
  const refresh = () => aiStatus().then(setStatus);
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (settings) setTeto(String(settings.tetoUsd ?? ''));
  }, [settings?.tetoUsd]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!settings) return null;
  const month = monthKey();
  const used = monthUsage(settings, month);

  const onSaveKey = async e => {
    e.preventDefault();
    if (await run(() => saveKey(key), 'Chave guardada neste computador.')) {
      setKey('');
      refresh();
    }
  };
  const onTeto = () => {
    const v = Number(String(teto).replace(',', '.'));
    if (Number.isFinite(v) && v >= 0) run(() => save({ tetoUsd: v }), 'Teto salvo.');
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Cifra" subtitle="Seu assistente. Responde com as contas do próprio app e só usa IA quando a pergunta é aberta." />

      <section className="card rise flex items-center gap-4 rounded-[20px] px-[22px] py-5">
        <Cifra size={64} mood={settings.ia ? 'feliz' : 'calma'} />
        <div className="flex-1 space-y-1 text-sm">
          <p className="font-semibold">O que é grátis (sem IA)</p>
          <p className="text-muted">{HELP_TEXT}</p>
        </div>
      </section>

      <section className="card rise space-y-4 rounded-[20px] px-[22px] py-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 font-semibold">
              <Sparkles size={16} className="text-violet-500" /> IA para perguntas abertas
            </p>
            <p className="text-sm text-muted">Ex.: “vale a pena antecipar uma parcela?”. Cada pergunta assim tem custo na sua conta da Anthropic.</p>
          </div>
          <button
            role="switch"
            aria-checked={!!settings.ia}
            aria-label="Usar IA"
            onClick={() => save({ ia: !settings.ia })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${settings.ia ? 'bg-accent' : 'bg-line'}`}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${settings.ia ? 'left-6' : 'left-1'}`} />
          </button>
        </div>

        {status && !status.desktop && <Notice>A IA só funciona no app desktop instalado. Aqui (navegador) o Cifra responde só com as contas do app.</Notice>}

        {status?.desktop && (
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm">
              <KeyRound size={15} className={status.hasKey ? 'text-accent' : 'text-faint'} />
              {status.hasKey
                ? status.source === 'env'
                  ? 'Usando a chave do arquivo .env (modo desenvolvimento).'
                  : 'Chave da API guardada neste computador.'
                : 'Nenhuma chave guardada ainda.'}
            </p>
            <form onSubmit={onSaveKey} className="flex flex-wrap gap-2">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={e => setKey(e.target.value)}
                placeholder={status.hasKey ? 'Trocar a chave (sk-ant-…)' : 'Cole aqui a chave da API (sk-ant-…)'}
                aria-label="Chave da API da Anthropic"
                className="field mt-0 flex-[1_1_260px]"
              />
              <button className="btn-primary" disabled={!key.trim()}>
                Guardar chave
              </button>
              {status.hasKey && status.source === 'salva' && (
                <button type="button" className="btn-secondary" onClick={() => run(() => removeKey(), 'Chave apagada deste computador.').then(refresh)}>
                  Apagar chave
                </button>
              )}
            </form>
            <p className="flex items-start gap-1.5 text-xs text-faint">
              <ShieldCheck size={13} className="mt-0.5 shrink-0" />A chave fica cifrada pelo Windows na pasta do app, não entra no backup e a tela nunca a lê de
              volta.
            </p>
          </div>
        )}
      </section>

      <VozConfig settings={settings} save={save} />
      <OuvirConfig />

      <section className="card rise space-y-4 rounded-[20px] px-[22px] py-5">
        <p className="font-semibold">Gasto da IA · {monthLabel(month)}</p>
        <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))]">
          <Stat label="Resolvidas sem IA" value={String(used.gratis)} hint="resposta pronta ou calculadora · grátis" />
          <Stat label="Perguntas com IA" value={String(used.n)} />
          <Stat
            label="Gasto estimado"
            value={usd(used.usd)}
            hint={`teto ${usd(settings.tetoUsd)}`}
            tone={used.usd >= settings.tetoUsd * 0.8 ? 'warn' : 'ink'}
          />
        </div>
        <Field label="Teto por mês (US$)" hint="Perto do teto o Cifra para de chamar a IA até o mês virar. Use o mesmo limite do painel da Anthropic.">
          <div className="flex gap-2">
            <input type="number" min="0" step="0.5" value={teto} onChange={e => setTeto(e.target.value)} className="field mt-0 max-w-[140px]" />
            <button className="btn-secondary" onClick={onTeto} disabled={Number(teto) === Number(settings.tetoUsd)}>
              Salvar teto
            </button>
          </div>
        </Field>
        <p className="text-xs text-muted">
          Como o Cifra decide: primeiro tenta a calculadora e as respostas prontas do app (grátis). Pergunta curta ou confusa vira "Você quis dizer?" com opções
          prontas; só gasta se você clicar em Perguntar à IA. A IA entra só em perguntas de análise ou dúvidas livres, recebe só a parte do resumo que importa e
          pede as contas ao código do app. Mesma pergunta com os mesmos números reaproveita a resposta.
        </p>
        <p className="text-xs text-faint">
          O gasto é uma estimativa feita com os tokens que a Anthropic informa em cada resposta (modelo Claude Opus 5.6). O valor oficial está no painel da
          Anthropic.
        </p>
      </section>

      <section className="card rise space-y-3 rounded-[20px] px-[22px] py-5">
        <p className="font-semibold">Privacidade</p>
        <p className="text-sm text-muted">
          Quando uma pergunta vai para a IA, sai do computador só um resumo com os números do mês (saldo, contas com nome e valor, plano de aporte e saldo de
          cada investimento). Histórico completo, backup e a chave não saem. As perguntas com resposta pronta nunca saem do computador.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={settings.viva !== false} onChange={e => save({ viva: e.target.checked })} />
          Cifra vivo em 3D: ele anda pelas telas, senta nos cards, leva o balão junto e pode ser arrastado
        </label>
        <p className="text-xs text-faint">
          Desligado, o Cifra volta a ser o desenho na faixa do topo. Solte o Cifra num lugar vazio e ele flutua na nota de R$ 100 até você pôr num card.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={settings.faixa !== false} onChange={e => save({ faixa: e.target.checked })} />
          Mostrar a faixa do Cifra no topo das telas (ou o balão, com o Cifra vivo)
        </label>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold">Balão do Cifra</p>
          <Segmented
            value={settings.balao || 'aberto'}
            onChange={v => save({ balao: v, ocultas: {} })}
            options={[
              { value: 'aberto', label: 'Sempre aberto' },
              { value: 'discreto', label: 'Discreto' }
            ]}
          />
          <p className="text-xs text-faint">
            Sempre aberto: a dica de cada tela aparece inteira e você pode ocultá-la no ícone do olho (volta quando surgir um assunto novo). Discreto: o Cifra
            fica pequeno no topo e acende um pontinho quando tem algo novo para dizer; você clica para ler. Respostas às suas perguntas sempre aparecem
            inteiras.
          </p>
        </div>
      </section>
    </div>
  );
}
