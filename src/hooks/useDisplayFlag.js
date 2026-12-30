// Preferências de tela que ficam neste computador (não entram no backup) e viram uma classe no
// <html>: o olho de esconder valores ('ocultar-valores' → .hide-values) e o modo compacto
// ('modo-compacto' → .compact). O public/tema.js aplica a classe antes do React carregar.
// Vários botões podem mexer na mesma preferência: todos ficam sabendo pelo evento abaixo.
import { useEffect, useState } from 'react';

const EVENT = 'preferencia-de-tela';
const read = key => {
  try {
    return localStorage.getItem(key) === 'on';
  } catch {
    return false;
  }
};

export default function useDisplayFlag(key, className) {
  const [on, setOn] = useState(() => read(key) || document.documentElement.classList.contains(className));
  useEffect(() => {
    const sync = e => e.detail?.key === key && setOn(e.detail.on);
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, [key]);
  const set = next => {
    const value = typeof next === 'function' ? next(on) : next;
    document.documentElement.classList.toggle(className, value);
    try {
      localStorage.setItem(key, value ? 'on' : 'off');
    } catch {
      /* sem localStorage: vale só até fechar */
    }
    setOn(value);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { key, on: value } }));
  };
  return [on, set];
}

export const useHideValues = () => useDisplayFlag('ocultar-valores', 'hide-values');
export const useCompact = () => useDisplayFlag('modo-compacto', 'compact');
