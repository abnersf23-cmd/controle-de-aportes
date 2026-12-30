// O Cifra: o porquinho cofrinho do ícone do app (desenho em src/lib/cifraArt.js).
// `mood` vem da tela: calma | pensando | alerta | feliz | comemorando.
// O resto (roupa da data comemorativa, moeda entrando ou saindo, dormindo, olhando o card,
// gordinho com o patrimônio, boca mexendo quando a voz fala) vem do CifraProvider, então
// aparece igual em todo lugar.
import { useEffect, useId, useRef } from 'react';
import { pigSvg } from '@/lib/cifraArt';
import { resolveFace } from '@/lib/cifraLook';
import { nivelVoz } from '@/lib/vozNivel';
import { useCifra } from './CifraContext';

const LABEL = {
  feliz: 'Cifra tranquilo',
  pensando: 'Cifra pensando',
  alerta: 'Cifra avisando',
  comemorando: 'Cifra comemorando',
  dormindo: 'Cifra cochilando',
  ai: 'Cifra: saiu dinheiro',
  suor: 'Cifra preocupado com o mês',
  olhando: 'Cifra olhando o card'
};

// `look` força a aparência (prévia nas Configurações); sem ele, lê do CifraProvider.
export default function Cifra({ size = 40, mood = 'calma', className = '', look }) {
  const c = useCifra();
  const l = look || c?.look || {};
  const uid = `cf${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const face = resolveFace(mood, l);
  const talk = Boolean(!look && c?.falando);
  const ref = useRef(null);
  const html = pigSvg({ mood: face.mood, u: uid, fat: l.fat, outfit: l.outfit, effect: face.effect, years: l.years, talk });

  // Enquanto fala: a boca acompanha o volume da voz (sem re-renderizar o React).
  useEffect(() => {
    if (!talk) return undefined;
    let raf = 0;
    const passo = () => {
      ref.current?.style.setProperty('--boca', nivelVoz().toFixed(2));
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [talk]);

  return (
    <svg
      ref={ref}
      // key: um aviso novo (aporte, gasto) remonta o desenho e a animação roda do começo.
      key={l.event?.id || 'cf'}
      className={`cf ${face.cls} shrink-0 overflow-visible ${className}`}
      data-m={face.mood}
      data-falando={talk ? '1' : undefined}
      width={size}
      height={size}
      viewBox="-14 -14 148 148"
      role="img"
      aria-label={talk ? 'Cifra falando' : LABEL[face.mood] || 'Cifra'}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
