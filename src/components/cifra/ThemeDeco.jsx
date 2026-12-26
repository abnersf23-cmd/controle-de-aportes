// Decoração do topo nas datas comemorativas (Natal, Festa Junina, seu aniversário...).
// Só aparece com "Temas comemorativos: app inteiro" em Configurações > Aparência.
import { decoSvg } from '@/lib/cifraArt';
import { useCifra } from './CifraContext';

export default function ThemeDeco() {
  const c = useCifra();
  const t = c?.theme;
  if (!t || c.themeMode !== 'app') return null;
  return (
    <div className="mb-4 print:hidden" aria-label={`Tema: ${t.nome}`}>
      <svg
        className="block h-11 w-full"
        viewBox="0 0 600 44"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: decoSvg(t.deco, t.cores) }}
      />
      <div className="h-0.5 w-full rounded-full" style={{ background: t.cor, opacity: 0.6 }} />
    </div>
  );
}
