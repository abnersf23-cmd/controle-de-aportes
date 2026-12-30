// Texto do Cifra com o markdown básico que a IA usa: **negrito**, listas com "-", "*", "•" ou "1.".
// Monta elementos React (nunca HTML), então nada do texto vira código na página.
const negrito = linha =>
  linha
    .split(/(\*\*[^*]+\*\*|__[^_]+__)/g)
    .map((parte, i) =>
      /^(\*\*|__).+(\*\*|__)$/.test(parte) ? (
        <strong key={i}>{parte.slice(2, -2)}</strong>
      ) : (
        parte.replace(/(^|\s)[*_](\S[^*_]*\S|\S)[*_](?=\s|$|[.,!?])/g, '$1$2')
      )
    );

export function blocos(texto) {
  const out = [];
  for (const bruta of String(texto || '').split('\n')) {
    const linha = bruta.replace(/^#{1,6}\s+/, '');
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(linha);
    const ultimo = out[out.length - 1];
    if (item) {
      const tipo = /^\s*\d/.test(linha) ? 'ol' : 'ul';
      if (ultimo?.tipo === tipo) ultimo.itens.push(item[1]);
      else out.push({ tipo, itens: [item[1]] });
    } else if (!linha.trim()) out.push({ tipo: 'espaco' });
    else if (ultimo?.tipo === 'p') ultimo.linhas.push(linha);
    else out.push({ tipo: 'p', linhas: [linha] });
  }
  return out.filter((b, i, a) => b.tipo !== 'espaco' || (i > 0 && i < a.length - 1 && a[i - 1].tipo !== 'espaco'));
}

export default function TextoCifra({ texto, className = '' }) {
  const bs = blocos(texto);
  return (
    <div className={`space-y-1.5 ${className}`}>
      {bs.map((b, i) => {
        if (b.tipo === 'espaco') return null;
        if (b.tipo === 'p')
          return (
            <p key={i} className="whitespace-pre-line">
              {negrito(b.linhas.join('\n'))}
            </p>
          );
        const Lista = b.tipo === 'ol' ? 'ol' : 'ul';
        return (
          <Lista key={i} className={`space-y-0.5 pl-5 ${b.tipo === 'ol' ? 'list-decimal' : 'list-disc'}`}>
            {b.itens.map((it, k) => (
              <li key={k}>{negrito(it)}</li>
            ))}
          </Lista>
        );
      })}
    </div>
  );
}
