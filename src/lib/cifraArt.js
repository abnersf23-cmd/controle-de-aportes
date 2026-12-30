// Desenho do Cifra (o porquinho cofrinho do ícone do app) em SVG, como texto.
// Mesmo traço da prévia aprovada pelo Abner em 26/12/2026: de frente, com volume, bracinhos
// e a moeda na mão. Só tem formas fixas e números, nunca texto digitado pela pessoa.
// As animações ficam em src/index.css (classes .cf-*).
//
// Humores: feliz | pensando | alerta | comemorando | dormindo | ai | suor | olhando.

const INK = '#052e22';
const CX = 60;
const DX = 18;
const EYE = 58; // linha dos olhos
const MOUTH = 78; // linha da boca

export const MOODS = ['feliz', 'pensando', 'alerta', 'comemorando', 'dormindo', 'ai', 'suor', 'olhando'];

const defs = u => `<defs>
<radialGradient id="${u}b" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#6ee7b7"/><stop offset=".45" stop-color="#10b981"/><stop offset="1" stop-color="#047857"/></radialGradient>
<radialGradient id="${u}s" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#d1fae5"/><stop offset="1" stop-color="#34d399"/></radialGradient>
<radialGradient id="${u}c" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fef3c7"/><stop offset=".5" stop-color="#fbbf24"/><stop offset="1" stop-color="#d97706"/></radialGradient>
<linearGradient id="${u}e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#047857"/></linearGradient></defs>`;

const body = u => `<path d="M26 40 L28 12 L52 28Z" fill="url(#${u}e)"/><path d="M94 40 L92 12 L68 28Z" fill="url(#${u}e)"/>
<path d="M31 33 L32 20 L44 29Z" fill="#f9a8d4" opacity=".75"/><path d="M89 33 L88 20 L76 29Z" fill="#f9a8d4" opacity=".75"/>
<rect x="33" y="94" width="16" height="19" rx="7" fill="#065f46"/><rect x="71" y="94" width="16" height="19" rx="7" fill="#065f46"/>
<rect x="35" y="94" width="12" height="8" rx="4" fill="#059669"/><rect x="73" y="94" width="12" height="8" rx="4" fill="#059669"/>
<ellipse cx="60" cy="69" rx="46" ry="41" fill="#065f46"/>
<ellipse cx="60" cy="64" rx="46" ry="42" fill="url(#${u}b)"/>
<path d="M22 44 A44 40 0 0 1 56 23" stroke="#fff" stroke-width="4" opacity=".35" fill="none" stroke-linecap="round"/>
<ellipse cx="38" cy="36" rx="9" ry="4" fill="#fff" opacity=".35" transform="rotate(-25 38 36)"/>
<rect x="49" y="25" width="22" height="6" rx="3" fill="#064e3b"/><rect x="51" y="25" width="18" height="2" rx="1" fill="#022c22"/>`;

const snout = u =>
  `<ellipse cx="60" cy="75" rx="16" ry="10" fill="#047857" opacity=".55"/><ellipse cx="60" cy="71" rx="16" ry="11" fill="url(#${u}s)"/><ellipse cx="54" cy="71" rx="2.8" ry="4" fill="#065f46"/><ellipse cx="66" cy="71" rx="2.8" ry="4" fill="#065f46"/>`;

const armLeft = `<ellipse cx="13" cy="74" rx="7" ry="12" transform="rotate(18 13 74)" fill="#059669"/><ellipse cx="12" cy="70" rx="3.5" ry="5" transform="rotate(18 12 70)" fill="#34d399" opacity=".6"/>`;
const armRight = `<ellipse cx="107" cy="74" rx="7" ry="12" transform="rotate(-18 107 74)" fill="#059669"/><ellipse cx="108" cy="70" rx="3.5" ry="5" transform="rotate(-18 108 70)" fill="#34d399" opacity=".6"/>`;
const armsUp = ['M18 76 L2 50', 'M102 76 L118 50']
  .map(
    (d, i) =>
      `<g class="cf-arm ${i ? 'r' : 'l'}"><path d="${d}" stroke="#10b981" stroke-width="8" stroke-linecap="round"/><circle cx="${i ? 118 : 2}" cy="50" r="6" fill="#10b981"/></g>`
  )
  .join('');

export const coin = (u, x, y, cls = '') =>
  `<g class="${cls}"><circle cx="${x}" cy="${y + 2}" r="11" fill="#b45309"/><circle cx="${x}" cy="${y}" r="11" fill="url(#${u}c)"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="#92400e" font-family="Inter,sans-serif">$</text><ellipse cx="${x - 4}" cy="${y - 5}" rx="3.5" ry="2" fill="#fff" opacity=".7"/></g>`;

// A mão direita com a moeda: gira (feliz), joga para cima (pensando), agarra (alerta e parecidos)
// e, comemorando, a moeda voa por cima da cabeça.
function hand(u, m) {
  const toss = m === 'pensando' ? 'cf-toss' : m === 'comemorando' ? 'cf-toss-high' : '';
  const spin = m === 'feliz' || m === 'olhando' ? 'cf-spin-slow' : m === 'pensando' || m === 'comemorando' ? 'cf-spin' : '';
  const held = (x, y) => `<g class="${toss}">${coin(u, x, y, spin)}</g>`;
  if (m === 'comemorando') return held(60, -10);
  if (['alerta', 'dormindo', 'ai', 'suor'].includes(m))
    return `<ellipse cx="96" cy="78" rx="7" ry="12" transform="rotate(30 96 78)" fill="#059669"/>${held(88, 82)}<circle cx="94" cy="88" r="6" fill="#10b981"/>`;
  return `<ellipse cx="106" cy="64" rx="7" ry="13" transform="rotate(-38 106 64)" fill="#059669"/><ellipse cx="108" cy="60" rx="3.2" ry="5.5" transform="rotate(-38 108 60)" fill="#34d399" opacity=".6"/>${held(115, 40)}<circle cx="113" cy="52" r="6.5" fill="#10b981"/>`;
}

const line = (d, w = 4) => `<path d="${d}" stroke="${INK}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
const eye = (x, y, r) => `<circle class="cf-eye" cx="${x}" cy="${y}" r="${r}" fill="${INK}"/>`;
const spark = (x, y) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#fff"/>`;

function face(m) {
  const L = CX - DX;
  const R = CX + DX;
  const e = EYE;
  const o = MOUTH;
  const cheeks = `<circle cx="${L - 10}" cy="${e + 14}" r="5" fill="#f472b6" opacity=".8"/><circle cx="${R + 10}" cy="${e + 14}" r="5" fill="#f472b6" opacity=".8"/>`;
  if (m === 'dormindo')
    return (
      line(`M${L - 6} ${e - 4} Q${L} ${e + 2} ${L + 6} ${e - 4}`, 3.5) +
      line(`M${R - 6} ${e - 4} Q${R} ${e + 2} ${R + 6} ${e - 4}`, 3.5) +
      `<ellipse cx="${CX}" cy="${o + 13}" rx="3.5" ry="3" fill="${INK}"/>` +
      cheeks
    );
  if (m === 'olhando')
    return (
      eye(L + 5, e - 3, 6) +
      eye(R + 5, e - 3, 6) +
      spark(L + 7, e - 5) +
      spark(R + 7, e - 5) +
      line(`M${CX - 8} ${o + 9} Q${CX + 2} ${o + 17} ${CX + 12} ${o + 8}`) +
      cheeks
    );
  if (m === 'pensando')
    return (
      eye(L + 4, e - 6, 5.5) +
      eye(R + 4, e - 6, 5.5) +
      spark(L + 6, e - 8) +
      spark(R + 6, e - 8) +
      line(`M${R - 4} ${e - 17} L${R + 8} ${e - 20}`, 3.5) +
      line(`M${CX - 6} ${o + 12} L${CX + 9} ${o + 9}`) +
      cheeks
    );
  if (m === 'alerta' || m === 'ai' || m === 'suor')
    return (
      eye(L, e - 3, 7) +
      eye(R, e - 3, 7) +
      spark(L + 2, e - 5) +
      spark(R + 2, e - 5) +
      line(`M${L - 7} ${e - 14} L${L + 5} ${e - 18}`, 3.5) +
      line(`M${R + 7} ${e - 14} L${R - 5} ${e - 18}`, 3.5) +
      `<ellipse cx="${CX}" cy="${o + 13}" rx="5" ry="4.5" fill="none" stroke="${INK}" stroke-width="3.5"/>`
    );
  if (m === 'comemorando')
    return (
      line(`M${L - 6} ${e - 1} Q${L} ${e - 10} ${L + 6} ${e - 1}`) +
      line(`M${R - 6} ${e - 1} Q${R} ${e - 10} ${R + 6} ${e - 1}`) +
      `<path d="M${CX - 12} ${o + 6} Q${CX} ${o + 24} ${CX + 12} ${o + 6}Z" fill="${INK}"/>` +
      cheeks
    );
  return (
    eye(L, e - 4, 6) + eye(R, e - 4, 6) + spark(L + 2, e - 6) + spark(R + 2, e - 6) + line(`M${CX - 11} ${o + 8} Q${CX} ${o + 18} ${CX + 11} ${o + 8}`) + cheeks
  );
}

const CONFETTI = [
  [8, '#f472b6', 0],
  [26, '#fbbf24', 0.5],
  [48, '#34d399', 0.2],
  [72, '#60a5fa', 0.9],
  [94, '#f472b6', 0.35],
  [114, '#fbbf24', 1.1],
  [38, '#a78bfa', 1.3],
  [84, '#34d399', 0.7]
];

function extras(m) {
  if (m === 'pensando')
    return `<g><circle class="cf-dot" cx="104" cy="16" r="3.5" fill="#cbd5e1"/><circle class="cf-dot" cx="114" cy="6" r="4.5" fill="#cbd5e1"/><circle class="cf-dot" cx="126" cy="-6" r="6" fill="#cbd5e1"/></g>`;
  if (m === 'alerta')
    return `<g class="cf-badge"><circle cx="104" cy="22" r="13" fill="#ef4444"/><text x="104" y="28" text-anchor="middle" font-size="17" font-weight="700" fill="#fff" font-family="Inter,sans-serif">!</text></g>`;
  if (m === 'comemorando')
    return CONFETTI.map(
      ([x, c, d]) => `<rect class="cf-confetti" x="${x}" y="-10" width="6" height="9" rx="1.5" fill="${c}" style="animation-delay:${d}s"/>`
    ).join('');
  if (m === 'dormindo')
    return [
      [98, 30, 10, 0],
      [106, 17, 13, 0.6],
      [115, 3, 16, 1.2]
    ]
      .map(
        ([x, y, f, d]) =>
          `<text class="cf-zz" x="${x}" y="${y}" font-size="${f}" font-weight="700" fill="#a5b4fc" font-family="Inter,sans-serif" style="animation-delay:${d}s">z</text>`
      )
      .join('');
  if (m === 'suor') return `<path class="cf-drop" d="M92 26 q6 8 0 12 q-6 -4 0 -12Z" fill="#7dd3fc"/>`;
  return '';
}

// Chapéu de festa (só nos aniversários: o seu e o do Cifra).
const HAT = `<g transform="rotate(-16 60 26)"><path d="M45 30 L60 -10 L75 30Z" fill="#f472b6"/><path d="M50 17 L70 17 L72 23 L48 23Z" fill="#fde68a"/><path d="M54 5 L66 5 L67 9 L53 9Z" fill="#60a5fa"/><circle cx="60" cy="-11" r="5" fill="#fbbf24"/></g>`;
const heart = (x, y, s, c, cls = '', delay = 0) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path class="${cls}" style="animation-delay:${delay}s" d="M0 3 C0 -2 -7 -2 -7 3 C-7 7 0 11 0 13 C0 11 7 7 7 3 C7 -2 0 -2 0 3Z" fill="${c}"/></g>`;

// Roupas das datas comemorativas. `hand: false` tira a moeda da mão (a roupa usa a mão ou os braços).
export const OUTFITS = {
  niver: { svg: HAT, hand: false },
  app: { svg: HAT, hand: false, ribbon: true },
  // Ano Novo: cartola preta com faixa dourada e óculos dourados (sem o chapéu de festa, que é dos aniversários).
  anonovo: {
    svg: `<g fill="none" stroke="#fbbf24" stroke-width="3.5"><circle cx="42" cy="54" r="11"/><circle cx="78" cy="54" r="11"/><path d="M53 53 Q60 49 67 53"/></g><g transform="rotate(-10 60 24)"><ellipse cx="60" cy="27" rx="27" ry="5" fill="#111827"/><rect x="45" y="-6" width="30" height="32" rx="3" fill="#111827"/><rect x="45" y="17" width="30" height="6" fill="#fbbf24"/><ellipse cx="60" cy="-6" rx="15" ry="3" fill="#1f2937"/><path class="cf-twinkle" d="M84 -8 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5Z" fill="#fde68a"/></g>`,
    hand: false
  },
  carnaval: {
    svg: `<path fill-rule="evenodd" d="M24 50 Q32 38 46 44 Q60 50 74 44 Q88 38 96 50 Q92 66 76 63 Q66 61 60 57 Q54 61 44 63 Q28 66 24 50Z M34 54 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0Z M70 54 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0Z" fill="#a21caf"/><circle cx="30" cy="50" r="2" fill="#facc15"/><circle cx="90" cy="50" r="2" fill="#facc15"/><circle cx="60" cy="52" r="2" fill="#22d3ee"/><path d="M90 44 Q104 22 94 4 Q108 22 98 46Z" fill="#facc15"/><path d="M94 48 Q116 32 116 14 Q118 36 100 50Z" fill="#22d3ee"/>`
  },
  pascoa: {
    svg: `<ellipse cx="44" cy="0" rx="9" ry="22" fill="#f8fafc" transform="rotate(-12 44 0)"/><ellipse cx="44" cy="2" rx="4.5" ry="15" fill="#f9a8d4" transform="rotate(-12 44 2)"/><ellipse cx="76" cy="0" rx="9" ry="22" fill="#f8fafc" transform="rotate(12 76 0)"/><ellipse cx="76" cy="2" rx="4.5" ry="15" fill="#f9a8d4" transform="rotate(12 76 2)"/><rect x="36" y="20" width="48" height="7" rx="3.5" fill="#f9a8d4"/>`
  },
  trabalho: {
    svg: `<path d="M32 32 Q32 6 60 6 Q88 6 88 32Z" fill="#facc15"/><rect x="26" y="28" width="68" height="8" rx="4" fill="#eab308"/><rect x="56" y="6" width="8" height="24" rx="3" fill="#fde047"/>`
  },
  maes: {
    svg:
      [0, 72, 144, 216, 288]
        .map(
          a =>
            `<circle cx="${(92 + 6 * Math.cos((a * Math.PI) / 180)).toFixed(1)}" cy="${(24 + 6 * Math.sin((a * Math.PI) / 180)).toFixed(1)}" r="5" fill="#f472b6"/>`
        )
        .join('') +
      `<circle cx="92" cy="24" r="4" fill="#fde68a"/>` +
      heart(104, 0, 0.9, '#f472b6', 'cf-heart')
  },
  namorados: {
    svg:
      heart(100, 4, 1, '#fb7185', 'cf-heart') +
      heart(112, -8, 0.8, '#f43f5e', 'cf-heart', 0.8) +
      heart(92, -14, 0.7, '#fda4af', 'cf-heart', 1.6) +
      heart(26, 66, 0.7, '#fb7185')
  },
  junina: {
    svg:
      `<path d="M38 26 Q40 4 60 4 Q80 4 82 26Z" fill="#eab308"/><ellipse cx="60" cy="27" rx="46" ry="8" fill="#ca8a04"/><path d="M39 19 H81" stroke="#dc2626" stroke-width="4"/><rect x="66" y="8" width="8" height="7" fill="#a16207" transform="rotate(12 70 11)"/>` +
      [
        [34, 74],
        [39, 78],
        [36, 81],
        [86, 74],
        [81, 78],
        [84, 81]
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="#78350f"/>`)
        .join('')
  },
  pais: { svg: `<path d="M60 100 L45 91 L45 109Z M60 100 L75 91 L75 109Z" fill="#1d4ed8"/><circle cx="60" cy="100" r="4.5" fill="#1e3a8a"/>` },
  independencia: {
    svg: `<line x1="104" y1="74" x2="112" y2="10" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/><rect x="112" y="8" width="28" height="20" rx="2" fill="#16a34a"/><path d="M126 10 L138 18 L126 26 L114 18Z" fill="#facc15"/><circle cx="126" cy="18" r="4.5" fill="#1d4ed8"/><ellipse cx="107" cy="74" rx="7" ry="10" fill="#059669"/>`,
    hand: false
  },
  criancas: {
    svg: `<path d="M34 30 Q36 8 60 8 Q84 8 86 30Z" fill="#38bdf8"/><path d="M60 8 Q74 9 82 20 L86 30 L60 30Z" fill="#f43f5e"/><rect x="58" y="-2" width="4" height="11" fill="#94a3b8"/><ellipse class="cf-prop" cx="60" cy="-3" rx="16" ry="3.5" fill="#facc15"/>`,
    hand: false
  },
  halloween: {
    svg: `<path d="M30 30 L70 -16 L60 6 L90 30Z" fill="#1f1b2e"/><ellipse cx="60" cy="30" rx="42" ry="7" fill="#2e1065"/><rect x="38" y="21" width="44" height="6" fill="#f97316"/>`
  },
  black: {
    svg: `<g fill="#0a0a0a"><rect x="29" y="45" width="26" height="17" rx="6"/><rect x="65" y="45" width="26" height="17" rx="6"/><rect x="53" y="49" width="14" height="4"/></g><path d="M33 49 L43 49 M69 49 L79 49" stroke="#fff" stroke-width="2" opacity=".55"/><g transform="rotate(14 104 30)"><rect x="94" y="20" width="22" height="16" rx="3" fill="#facc15"/><text x="105" y="33" text-anchor="middle" font-size="12" font-weight="700" fill="#0a0a0a" font-family="Inter,sans-serif">%</text></g>`,
    hand: false
  },
  natal: {
    svg: `<path d="M30 34 Q34 8 62 4 Q86 2 100 20 L92 30Z" fill="#dc2626"/><rect x="26" y="26" width="70" height="12" rx="6" fill="#f8fafc"/><circle cx="101" cy="19" r="7" fill="#f8fafc"/>`
  }
};

// Monta o miolo do <svg viewBox="-14 -14 148 148">.
// `u`: prefixo único dos gradientes. `fat`: 1 a 1,16 (engorda com o patrimônio).
// `effect`: 'aporte' (moeda entra na fenda) | 'gasto' (moeda sai da fenda). `years`: faixa "N anos".
// `talk`: o Cifra está falando (voz ligada): boca aberta que abre e fecha com o volume (--boca no CSS).
export function pigSvg({ mood = 'feliz', u = 'cf', fat = 1, outfit = null, effect = null, years = 1, talk = false } = {}) {
  const m = MOODS.includes(mood) ? mood : 'feliz';
  const wear = outfit ? OUTFITS[outfit] : null;
  const noHand = effect || (wear && wear.hand === false);
  const f = Math.min(1.16, Math.max(1, Number(fat) || 1));
  const ribbon =
    wear?.ribbon && years > 0
      ? `<rect x="34" y="100" width="52" height="16" rx="8" fill="#fbbf24"/><text x="60" y="112" text-anchor="middle" font-size="11" font-weight="700" fill="#78350f" font-family="Inter,sans-serif">${Math.round(years)} ${years === 1 ? 'ano' : 'anos'}</text>`
      : '';
  const inner =
    (m === 'comemorando' ? armsUp : '') +
    body(u) +
    (m !== 'comemorando' ? armLeft : '') +
    face(m) +
    snout(u) +
    (talk ? `<ellipse class="cf-boca" cx="${CX}" cy="${MOUTH + 13}" rx="8" ry="6.5" fill="${INK}"/>` : '') +
    (noHand ? (m === 'comemorando' ? '' : armRight) : hand(u, m)) +
    (wear ? wear.svg : '') +
    ribbon;
  const grown = f > 1 ? `<g transform="translate(60 106) scale(${f} ${(1 + (f - 1) * 0.3).toFixed(3)}) translate(-60 -106)">${inner}</g>` : inner;
  const fx = effect === 'aporte' ? coin(u, 60, 8, 'cf-coin-in') : effect === 'gasto' ? coin(u, 60, 8, 'cf-coin-out') : '';
  return `${defs(u)}<ellipse class="cf-shadow" cx="60" cy="124" rx="${(30 * f).toFixed(1)}" ry="5" fill="#000" opacity=".3"/><g class="cf-body">${grown}</g>${m === 'alerta' && effect ? '' : extras(m)}${fx}`;
}

// Faixa de decoração do topo do app nas datas comemorativas.
export function decoSvg(kind, colors) {
  const c = colors?.length ? colors : ['#10b981'];
  let g = '';
  for (let i = 0; i < 15; i++) {
    const x = 20 + i * 40;
    const cc = c[i % c.length];
    if (kind === 'luzes')
      g += `<circle class="cf-twinkle" cx="${x}" cy="${(16 + 6 * Math.sin(i)).toFixed(1)}" r="5" fill="${cc}" style="animation-delay:${(i % 4) * 0.4}s"/>`;
    if (kind === 'bandeiras') g += `<path d="M${x - 16} 4 L${x + 16} 4 L${x} 30Z" fill="${cc}"/>`;
    if (kind === 'fogos' && i % 2 === 0)
      g += `<g class="cf-twinkle" style="animation-delay:${(i % 5) * 0.3}s" stroke="${cc}" stroke-width="2.5" stroke-linecap="round">${[
        0, 45, 90, 135, 180, 225, 270, 315
      ]
        .map(a => {
          const r = (a * Math.PI) / 180;
          return `<line x1="${(x + 5 * Math.cos(r)).toFixed(1)}" y1="${(20 + 5 * Math.sin(r)).toFixed(1)}" x2="${(x + 13 * Math.cos(r)).toFixed(1)}" y2="${(20 + 13 * Math.sin(r)).toFixed(1)}"/>`;
        })
        .join('')}</g>`;
    if (kind === 'confete')
      g += `<rect x="${x}" y="${6 + ((i * 7) % 22)}" width="7" height="10" rx="2" fill="${cc}" transform="rotate(${i * 37} ${x} ${12 + ((i * 7) % 22)})"/><circle cx="${x + 20}" cy="${8 + ((i * 11) % 22)}" r="3" fill="${c[(i + 1) % c.length]}"/>`;
    if (kind === 'coracoes') g += heart(x, 8 + (i % 3) * 6, 1.1, cc);
    if (kind === 'ovos')
      g += `<ellipse cx="${x}" cy="22" rx="9" ry="12" fill="${cc}"/><path d="M${x - 9} 22 Q${x} 16 ${x + 9} 22" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/>`;
    if (kind === 'baloes' && i % 2 === 0)
      g += `<path d="M${x} 30 Q${x + 4} 38 ${x - 2} 44" stroke="#94a3b8" fill="none"/><ellipse cx="${x}" cy="17" rx="10" ry="13" fill="${cc}"/>`;
    if (kind === 'morcegos')
      g +=
        i % 2
          ? `<circle cx="${x}" cy="24" r="10" fill="#f97316"/><rect x="${x - 1.5}" y="11" width="3" height="5" fill="#16a34a"/>`
          : `<path d="M${x - 14} 14 Q${x - 7} 8 ${x} 16 Q${x + 7} 8 ${x + 14} 14 Q${x + 8} 18 ${x} 22 Q${x - 8} 18 ${x - 14} 14Z" fill="#a855f7"/>`;
    if (kind === 'etiquetas')
      g += `<g transform="rotate(${i % 2 ? 10 : -10} ${x} 20)"><rect x="${x - 14}" y="10" width="28" height="20" rx="4" fill="${cc}"/><text x="${x}" y="25" text-anchor="middle" font-size="12" font-weight="700" fill="#0a0a0a" font-family="Inter,sans-serif">%</text></g>`;
    if (kind === 'engrenagens') g += `<circle cx="${x}" cy="20" r="${i % 2 ? 6 : 9}" fill="none" stroke="${cc}" stroke-width="4" stroke-dasharray="4 3"/>`;
  }
  const wire =
    kind === 'luzes'
      ? `<path d="M0 14 ${Array.from({ length: 15 }, (_, i) => `Q${20 + i * 40} 26 ${40 + i * 40} 14`).join(' ')}" stroke="#334155" stroke-width="2" fill="none"/>`
      : kind === 'bandeiras'
        ? `<line x1="0" y1="4" x2="600" y2="4" stroke="#94a3b8" stroke-width="2"/>`
        : '';
  return wire + g;
}
