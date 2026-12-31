// Avisos rápidos para o Cifra reagir: 'aporte' (moeda entra na fenda), 'gasto' (moeda sai)
// e 'meta' (comemora). Quem grava chama cifraEvent; o CifraProvider escuta.
const listeners = new Set();
const last = {};

export function cifraEvent(type) {
  const now = Date.now();
  // O mesmo aviso repetido em seguida (ex.: aporte que também debita a conta) conta uma vez só.
  // 'planilha' (o Cifra mexeu em Gastos mensais) sempre passa: a tela precisa reler.
  if (type !== 'planilha' && last[type] && now - last[type] < 1500) return;
  last[type] = now;
  for (const fn of listeners) {
    try {
      fn({ type, id: now });
    } catch {
      /* reação é enfeite: nunca atrapalha quem gravou */
    }
  }
}

export function onCifraEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
