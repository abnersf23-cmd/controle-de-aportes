// Configurações > Cifra > Voz: baixar o pacote da voz, ligar "Responder falando", ouvir um
// exemplo e a velocidade. A voz é gerada no computador (sem internet, sem tokens) e nunca cai
// para a voz do Windows: se der problema, o Cifra fica em silêncio e o motivo aparece aqui.
import { useEffect, useState } from 'react';
import { Download, Square, Trash2, Volume2 } from 'lucide-react';
import { Notice, Segmented } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import { apagarVoz, baixarVoz, cancelarDownloadVoz, falarVoz, pararVoz, statusVoz } from '@/services/cifraVoz';
import { useCifra } from './CifraContext';

const EXEMPLO = 'Oi! Eu sou o Cifra. Você tem R$ 2.184,37 na conta corrente e faltam R$ 4.169,00 para a meta de R$ 20.000,00. Tô contigo!';
const TAMANHO = '≈ 310 MB';

const FRASE = {
  'sem-pacote': 'Pacote da voz não baixado.',
  baixando: 'Baixando o pacote da voz…',
  baixado: 'Pacote baixado. Carrega quando o Cifra for falar.',
  carregando: 'Carregando a voz…',
  pronto: 'Voz pronta.',
  erro: 'A voz deu problema. Enquanto isso, o Cifra responde só com texto.'
};

export default function VozConfig({ settings, save }) {
  const run = useAction();
  const c = useCifra();
  const [st, setSt] = useState(null);

  useEffect(() => {
    let vivo = true;
    let timer;
    const ler = async () => {
      const s = await statusVoz();
      if (!vivo) return;
      setSt(s);
      // Enquanto baixa ou carrega, atualiza a cada segundo.
      if (['baixando', 'carregando'].includes(s.status)) timer = setTimeout(ler, 1000);
    };
    ler();
    const reler = () => {
      clearTimeout(timer);
      ler();
    };
    window.addEventListener('cifra-voz-status', reler);
    return () => {
      vivo = false;
      clearTimeout(timer);
      window.removeEventListener('cifra-voz-status', reler);
    };
  }, []);
  const atualizar = () => window.dispatchEvent(new Event('cifra-voz-status'));

  if (!st) return null;
  const temPacote = Boolean(st.temPacote);
  const ligada = Boolean(settings.voz);

  const baixar = () => run(() => baixarVoz().then(atualizar), 'Baixando a voz. Pode continuar usando o app.');
  const ligar = v => {
    if (v && !temPacote) return;
    save({ voz: v });
    if (!v) pararVoz();
  };

  return (
    <section className="card rise space-y-4 rounded-[20px] px-[22px] py-5" aria-label="Voz do Cifra">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-semibold">
            <Volume2 size={16} className="text-violet-500" /> Voz: responder falando
          </p>
          <p className="text-sm text-muted">Voz masculina natural (Santa), gerada aqui no computador: não usa internet nem tokens.</p>
        </div>
        <button
          role="switch"
          aria-checked={ligada}
          aria-label="Responder falando"
          disabled={!st.desktop || (!temPacote && !ligada)}
          title={!temPacote ? 'Baixe a voz primeiro' : undefined}
          onClick={() => ligar(!ligada)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${ligada ? 'bg-accent' : 'bg-line'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${ligada ? 'left-6' : 'left-1'}`} />
        </button>
      </div>

      {!st.desktop ? (
        <Notice>A voz só funciona no app desktop instalado.</Notice>
      ) : (
        <>
          <div className="space-y-2">
            <p className="text-sm" role="status" aria-live="polite">
              <span className={st.status === 'erro' ? 'font-semibold text-bad' : st.status === 'pronto' ? 'font-semibold text-accent' : 'font-semibold'}>
                {FRASE[st.status] || 'Verificando a voz…'}
              </span>
              {st.status === 'baixando' && ` ${Number(st.progresso || 0).toLocaleString('pt-BR')}%`}
              {st.status === 'baixando' && st.aviso && <span className="block text-xs font-semibold text-amber-500">Download {st.aviso}…</span>}
              {st.erro && st.status !== 'baixando' && <span className="block text-xs text-muted">Motivo: {st.erro}</span>}
            </p>
            {st.status === 'baixando' && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-line" aria-hidden="true">
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.min(100, st.progresso || 0)}%` }} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {!temPacote && st.status !== 'baixando' && (
                <button className="btn-primary" onClick={baixar}>
                  <Download size={15} /> {st.status === 'erro' ? 'Tentar baixar de novo' : `Baixar voz (${TAMANHO})`}
                </button>
              )}
              {st.status === 'baixando' && (
                <button className="btn-secondary" onClick={() => run(() => cancelarDownloadVoz().then(atualizar), 'Download pausado. Continua de onde parou.')}>
                  Pausar download
                </button>
              )}
              {temPacote && (
                <button
                  className="btn-secondary"
                  onClick={() => (c?.falando ? pararVoz() : falarVoz(EXEMPLO, { velocidade: Number(settings.vozVelocidade) || 1 }).then(atualizar))}
                >
                  {c?.falando ? <Square size={14} /> : <Volume2 size={15} />} {c?.falando ? 'Parar' : 'Ouvir exemplo'}
                </button>
              )}
              {temPacote && (
                <button
                  className="btn-ghost text-sm"
                  onClick={() =>
                    run(async () => {
                      pararVoz();
                      await save({ voz: false });
                      await apagarVoz();
                      atualizar();
                    }, 'Pacote da voz apagado deste computador.')
                  }
                >
                  <Trash2 size={14} /> Apagar pacote
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-semibold">Velocidade</p>
            <Segmented
              value={String(settings.vozVelocidade ?? 1)}
              onChange={v => save({ vozVelocidade: Number(v) })}
              options={[
                { value: '0.9', label: 'Mais devagar' },
                { value: '1', label: 'Normal' },
                { value: '1.1', label: 'Mais rápido' }
              ]}
            />
          </div>
          <p className="text-xs text-faint">
            O pacote é baixado uma vez e conferido (SHA-256) antes de ser usado; fica na pasta do app neste computador e não entra no backup. Se a voz falhar, o
            Cifra fica em silêncio e continua respondendo por texto: ele nunca usa a voz do Windows. Diagnóstico em %APPDATA%\controle-aportes-local\voz.log.
          </p>
        </>
      )}
    </section>
  );
}
