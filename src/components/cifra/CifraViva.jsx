// O Cifra vivo: o porquinho em 3D andando pelas telas (Configurações > Cifra liga e desliga).
// O 3D (three.js) só carrega quando ele está ligado; sem WebGL, fica a faixa de sempre.
import { Suspense, lazy } from 'react';
import { useCifra } from './CifraContext';

const Scene = lazy(() => import('./CifraVivaScene'));

export default function CifraViva({ navFor }) {
  const c = useCifra();
  if (!c?.facts || !c.viva) return null;
  return (
    <Suspense fallback={null}>
      <Scene navFor={navFor} />
    </Suspense>
  );
}
