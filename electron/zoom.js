// Tamanho da tela (zoom) do app desktop. Funções puras, testadas em zoom.test.js.
//
// O app abre em 90% (um pouco "mais longe" que o padrão do Chromium) e lembra o tamanho
// escolhido: pelo menu Exibir, por Ctrl + / Ctrl − / Ctrl 0, por Ctrl + rodinha do mouse
// ou pela tela Configurações › Aparência. O valor fica num arquivo zoom.json na pasta de
// dados do app (não entra no backup: é uma preferência deste computador).

export const DEFAULT_ZOOM = 0.9;
export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 1.5;
export const ZOOM_STEP = 0.1;

// Arredonda para 2 casas (0.1 + 0.2 = 0.30000000000000004) e mantém dentro dos limites.
export function clampZoom(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_ZOOM;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, n)) * 100) / 100;
}

// Um passo para cima (+1) ou para baixo (-1).
export const stepZoom = (current, direction) => clampZoom(clampZoom(current) + direction * ZOOM_STEP);

// Lê o conteúdo do zoom.json (ou nada, na primeira vez). Arquivo estragado volta ao padrão.
export function parseZoomFile(text) {
  try {
    return clampZoom(JSON.parse(text)?.zoom);
  } catch {
    return DEFAULT_ZOOM;
  }
}
