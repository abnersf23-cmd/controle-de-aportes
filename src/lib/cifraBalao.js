// Balão do Cifra: quando a dica aparece inteira e quando vira só um sinal discreto.
//
// "Assinatura" da dica = tela + tema do dia + humor + texto sem os números. Assim, ocultar a
// dica do Início não volta a abrir só porque o saldo mudou alguns reais; ela volta quando
// aparece um assunto novo (uma conta atrasada, outro tema, outro aviso).
export function tipSignature(tab, { party, tip } = {}) {
  const text = String(tip?.text || '')
    .replace(/R\$\s?[\d.,]+|[\d.,]+%?/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
  return `${tab}|${party?.id || ''}|${tip?.mood || ''}|${text}`;
}

// Como mostrar a dica: 'inteira' | 'sinal-novo' (pontinho: tem algo que você não leu) | 'sinal'.
// `open`: você clicou no sinal nesta visita.
export function balloonState({ mode = 'aberto', sig, hidden, seen, open = false }) {
  if (open) return 'inteira';
  if (mode === 'discreto') return seen === sig ? 'sinal' : 'sinal-novo';
  if (hidden === sig) return 'sinal';
  return 'inteira';
}
