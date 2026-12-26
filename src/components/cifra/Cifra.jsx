// A Cifra: o porquinho cofrinho do ícone do app (desenho em src/lib/cifraArt.js).
// `mood` vem da tela: calma | pensando | alerta | feliz | comemorando.
// O resto (roupa da data comemorativa, moeda entrando ou saindo, dormindo, olhando o card,
// gordinho com o patrimônio) vem do CifraProvider, então aparece igual em todo lugar.
import { useId } from 'react';
import { pigSvg } from '@/lib/cifraArt';
import { resolveFace } from '@/lib/cifraLook';
import { useCifra } from './CifraContext';

const LABEL = {
  feliz: 'Cifra tranquila',
  pensando: 'Cifra pensando',
  alerta: 'Cifra avisando',
  comemorando: 'Cifra comemorando',
  dormindo: 'Cifra cochilando',
  ai: 'Cifra: saiu dinheiro',
  suor: 'Cifra preocupada com o mês',
  olhando: 'Cifra olhando o card'
};

// `look` força a aparência (prévia nas Configurações); sem ele, lê do CifraProvider.
export default function Cifra({ size = 40, mood = 'calma', className = '', look }) {
  const c = useCifra();
  const l = look || c?.look || {};
  const uid = `cf${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const face = resolveFace(mood, l);
  const html = pigSvg({ mood: face.mood, u: uid, fat: l.fat, outfit: l.outfit, effect: face.effect, years: l.years });
  return (
    <svg
      // key: um aviso novo (aporte, gasto) remonta o desenho e a animação roda do começo.
      key={l.event?.id || 'cf'}
      className={`cf ${face.cls} shrink-0 overflow-visible ${className}`}
      data-m={face.mood}
      width={size}
      height={size}
      viewBox="-14 -14 148 148"
      role="img"
      aria-label={LABEL[face.mood] || 'Cifra'}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
