// Regras de segurança da janela do app desktop, separadas do main.js para poderem ser testadas.

// Política de segurança de conteúdo (CSP): diz ao Chromium o que a página pode carregar.
// Se um dia um texto malicioso conseguir virar código na tela (XSS), o navegador recusa
// rodar scripts de fora, enviar dados para outros sites ou abrir a página dentro de outra.
//  - script-src 'self': só os arquivos .js do próprio app (nenhum script inline ou de outro site);
//  - connect-src 'self': fetch só para app://controle-aportes (a internet passa pelo proxy do main.js);
//  - style-src 'unsafe-inline': necessário para os gráficos (Recharts) e o React, que usam style="".
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'"
].join('; ');

// Permissões do Chromium que o app realmente usa. Todo o resto (câmera, microfone,
// localização, ler a área de transferência...) é negado, mesmo para o app.
// 'notifications': os lembretes de vencimento (Configurações > Lembretes) aparecem no Windows.
export const ALLOWED_PERMISSIONS = new Set(['fileSystem', 'persistent-storage', 'clipboard-sanitized-write', 'fullscreen', 'notifications']);

// Microfone ("pedir com voz"): 'media' fica FORA da lista acima e só é liberado aqui, para o
// próprio app e só áudio (câmera e captura de tela continuam negadas). Quem abre o microfone é
// a página, e só quando você clica no 🎤 do Cifra ou aperta Ctrl+Espaço.
export function permissaoPermitida(permission, details = {}, ehDoApp = false) {
  if (!ehDoApp) return false;
  if (ALLOWED_PERMISSIONS.has(permission)) return true;
  if (permission !== 'media') return false;
  const tipos = Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
  return tipos.length > 0 && tipos.every(t => t === 'audio');
}
