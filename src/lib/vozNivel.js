// Quanto o Cifra está "abrindo a boca" agora (0 a 1), enquanto a voz toca. O desenho 2D e o 3D
// leem daqui a cada quadro, sem re-renderizar o React.
let nivel = 0;
let falando = false;
const ouvintes = new Set();

export const nivelVoz = () => nivel;
export const estaFalando = () => falando;

export function definirNivel(v) {
  nivel = Math.max(0, Math.min(1, Number(v) || 0));
}

export function definirFalando(v) {
  const novo = Boolean(v);
  if (!novo) nivel = 0;
  if (novo === falando) return;
  falando = novo;
  ouvintes.forEach(f => {
    try {
      f(falando);
    } catch {
      /* um ouvinte com erro não para os outros */
    }
  });
}

// Avisa quando começa e quando para de falar. Devolve a função para sair.
export function aoFalar(f) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}
