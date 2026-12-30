// Configurações > Cifra > Voz: pedir com voz. Baixa o reconhecimento de fala (Vosk pt-BR,
// ≈ 31 MB, sem internet depois), mostra a situação e tem "Testar microfone" (mostra o texto
// entendido, sem mandar nada ao Cifra). O microfone só abre quando você clica.
import { useEffect, useState } from 'react';
import { Download, Mic, MicOff, Trash2 } from 'lucide-react';
import { Notice } from '@/components/ui/Bits';
import { useAction } from '@/components/ui/Toast';
import { corrigirFala } from '@/lib/vozNumeros';
import { aoMudarOuvir, apagarOuvir, baixarOuvir, cancelarDownloadOuvir, estadoOuvir, ouvir, pararOuvir, statusOuvir } from '@/services/cifraOuvir';

const FRASE = {
  'sem-pacote': 'Reconhecimento de fala não baixado.',
  baixando: 'Baixando o reconhecimento de fala…',
  baixado: 'Reconhecimento baixado. Carrega quando você usar o microfone.',
  carregando: 'Carregando o reconhecimento…',
  pronto: 'Pronto para ouvir.',
  erro: 'O reconhecimento deu problema. O Cifra continua por texto.'
};

export default function OuvirConfig() {
  const run = useAction();
  const [st, setSt] = useState(null);
  const [teste, setTeste] = useState(null); // { texto, convertido } ou { erro }
  const [mic, setMic] = useState(estadoOuvir());
  useEffect(() => aoMudarOuvir(setMic), []);

  useEffect(() => {
    let vivo = true;
    let timer;
    const ler = async () => {
      const s = await statusOuvir();
      if (!vivo) return;
      setSt(s);
      if (['baixando', 'carregando'].includes(s.status)) timer = setTimeout(ler, 1000);
    };
    ler();
    const reler = () => {
      clearTimeout(timer);
      ler();
    };
    window.addEventListener('cifra-ouvir-status', reler);
    return () => {
      vivo = false;
      clearTimeout(timer);
      window.removeEventListener('cifra-ouvir-status', reler);
    };
  }, []);
  const avisar = () => window.dispatchEvent(new Event('cifra-ouvir-status'));

  if (!st) return null;
  const ativo = mic.fase !== 'parado';
  const testar = async () => {
    if (ativo) return pararOuvir();
    setTeste(null);
    const r = await ouvir({ modo: 'livre' });
    setTeste(r.erro ? { erro: r.erro } : { texto: r.texto, convertido: corrigirFala(r.texto) });
    avisar();
  };

  return (
    <section className="card rise space-y-4 rounded-[20px] px-[22px] py-5" aria-label="Pedir com voz">
      <div>
        <p className="flex items-center gap-2 font-semibold">
          <Mic size={16} className="text-violet-500" /> Pedir com voz
        </p>
        <p className="text-sm text-muted">
          Clique no microfone da barra do Cifra (ou Ctrl+Espaço) e fale. A fala vira texto aqui no computador: sem internet e sem tokens.
        </p>
      </div>

      {!st.desktop ? (
        <Notice>O microfone do Cifra só funciona no app desktop instalado.</Notice>
      ) : (
        <>
          <div className="space-y-2">
            <p className="text-sm" role="status" aria-live="polite">
              <span className={st.status === 'erro' ? 'font-semibold text-bad' : st.status === 'pronto' ? 'font-semibold text-accent' : 'font-semibold'}>
                {FRASE[st.status] || 'Verificando…'}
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
              {!st.temPacote && st.status !== 'baixando' && (
                <button
                  className="btn-primary"
                  onClick={() => run(() => baixarOuvir().then(avisar), 'Baixando o reconhecimento. Pode continuar usando o app.')}
                >
                  <Download size={15} /> {st.status === 'erro' ? 'Tentar baixar de novo' : 'Baixar reconhecimento (≈ 31 MB)'}
                </button>
              )}
              {st.status === 'baixando' && (
                <button className="btn-secondary" onClick={() => run(() => cancelarDownloadOuvir().then(avisar), 'Download pausado. Continua de onde parou.')}>
                  Pausar download
                </button>
              )}
              {st.temPacote && (
                <button className={ativo ? 'btn-primary bg-rose-600 hover:bg-rose-500' : 'btn-secondary'} onClick={testar}>
                  {ativo ? <MicOff size={15} /> : <Mic size={15} />}{' '}
                  {ativo ? (mic.fase === 'entendendo' ? 'Entendendo…' : 'Ouvindo… (clique para parar)') : 'Testar microfone'}
                </button>
              )}
              {st.temPacote && !ativo && (
                <button className="btn-ghost text-sm" onClick={() => run(() => apagarOuvir().then(avisar), 'Reconhecimento apagado deste computador.')}>
                  <Trash2 size={14} /> Apagar reconhecimento
                </button>
              )}
            </div>
            {ativo && mic.fase === 'ouvindo' && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-line" aria-label="Volume do microfone">
                <div className="h-full rounded-full bg-rose-500 transition-[width] duration-75" style={{ width: `${Math.round((mic.nivel || 0) * 100)}%` }} />
              </div>
            )}
            {teste && (
              <p className="rounded-xl border border-line px-3 py-2 text-sm" role="status">
                {teste.erro ? (
                  <span className="text-bad">{teste.erro}</span>
                ) : teste.texto ? (
                  <>
                    Entendi: <strong>"{teste.texto}"</strong>
                    {teste.convertido !== teste.texto && <span className="block text-xs text-muted">O Cifra recebe: "{teste.convertido}"</span>}
                  </>
                ) : (
                  'Não ouvi nada. Fale mais perto do microfone e tente de novo.'
                )}
              </p>
            )}
          </div>
          <p className="text-xs text-faint">
            O microfone fica fechado: só abre quando você clica e fecha sozinho quando você para de falar, quando clica de novo ou em 15 segundos. O áudio não é
            gravado. Ações que mudam seus dados (como lançar um gasto) continuam pedindo "sim" — por voz ou no botão — e "desfazer" também funciona falando.
          </p>
        </>
      )}
    </section>
  );
}
