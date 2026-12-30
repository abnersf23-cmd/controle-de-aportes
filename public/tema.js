// Aplica o tema escuro antes do React carregar (evita o "flash" branco ao abrir).
// Fica num arquivo separado (e não dentro do index.html) por segurança: a política de
// conteúdo (CSP) do app desktop só deixa rodar scripts que são arquivos do próprio app.
try {
  if ((localStorage.getItem('tema') || 'escuro') === 'escuro') document.documentElement.classList.add('dark');
  // Animações desligadas em Configurações > Aparência.
  if (localStorage.getItem('animacoes') === 'off') document.documentElement.classList.add('no-motion');
  // Valores escondidos (botão de olho) e modo compacto (Configurações > Aparência).
  if (localStorage.getItem('ocultar-valores') === 'on') document.documentElement.classList.add('hide-values');
  if (localStorage.getItem('modo-compacto') === 'on') document.documentElement.classList.add('compact');
} catch {
  document.documentElement.classList.add('dark');
}
