// Prepara a resposta do Cifra para virar fala: valores e números por extenso em português do
// Brasil (R$ 2.184,37 → "dois mil, cento e oitenta e quatro reais e trinta e sete centavos"),
// percentuais, datas, sem emojis nem símbolos, e dividida em frases curtas (a 1ª já toca
// enquanto a próxima é gerada). Só funções puras; testadas em vozTexto.test.js.

const UNI = [
  'zero',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'catorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove'
];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ORD = ['', 'primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono', 'décimo'];

function ate999(n) {
  if (n < 20) return UNI[n];
  if (n < 100) return DEZ[Math.floor(n / 10)] + (n % 10 ? ` e ${UNI[n % 10]}` : '');
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100);
  const r = n % 100;
  return CEN[c] + (r ? ` e ${ate999(r)}` : '');
}

const GRUPOS = [
  ['', ''],
  ['mil', 'mil'],
  ['milhão', 'milhões'],
  ['bilhão', 'bilhões'],
  ['trilhão', 'trilhões']
];

// Inteiro por extenso (masculino). Ex.: 2184 → "dois mil, cento e oitenta e quatro".
export function extenso(numero) {
  let n = Math.floor(Math.abs(Number(numero)));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'zero';
  if (n >= 1e15) return String(n);
  const partes = [];
  for (let g = 0; n > 0; g++) {
    const v = n % 1000;
    n = Math.floor(n / 1000);
    if (!v) continue;
    const [sing, plur] = GRUPOS[g];
    if (g === 0) partes.unshift({ txt: ate999(v), v, g });
    else if (g === 1) partes.unshift({ txt: v === 1 ? 'mil' : `${ate999(v)} mil`, v, g });
    else partes.unshift({ txt: `${ate999(v)} ${v === 1 ? sing : plur}`, v, g });
  }
  // Junta: "e" antes do último grupo quando ele é < 100 ou centena redonda; senão vírgula.
  let out = '';
  partes.forEach((p, i) => {
    if (i === 0) out = p.txt;
    else if (i === partes.length - 1 && (p.v < 100 || p.v % 100 === 0)) out += ` e ${p.txt}`;
    else out += `, ${p.txt}`;
  });
  return (Number(numero) < 0 ? 'menos ' : '') + out;
}

// "milhão"/"bilhão" redondo pede "de": "dois milhões de reais".
const precisaDe = n => n >= 1e6 && n % 1e6 === 0;

export function reais(valor) {
  const neg = valor < 0;
  const total = Math.round(Math.abs(valor) * 100);
  const r = Math.floor(total / 100);
  const c = total % 100;
  const partes = [];
  if (r) partes.push(`${extenso(r)}${precisaDe(r) ? ' de' : ''} ${r === 1 ? 'real' : 'reais'}`);
  if (c) partes.push(`${extenso(c)} ${c === 1 ? 'centavo' : 'centavos'}`);
  if (!partes.length) partes.push('zero real');
  return (neg ? 'menos ' : '') + partes.join(' e ');
}

// "2.184,37" ou "2184.37" (só quando claro) → número.
function numeroBR(s) {
  const t = s.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Número decimal falado: 12,5 → "doze vírgula cinco"; 0,05 → "zero vírgula zero cinco".
function decimal(s) {
  const [int, frac] = s.replace(/\./g, '').split(',');
  if (!frac) return extenso(Number(int));
  const fracTxt = /^0/.test(frac) || frac.length > 2 ? [...frac].map(d => UNI[Number(d)]).join(' ') : extenso(Number(frac));
  return `${extenso(Number(int))} vírgula ${fracTxt}`;
}

const EMOJI = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\u{FE0F}|\u{200D}|\u{20E3}/gu;

// Texto da resposta → texto que soa bem falado.
export function textoParaFala(texto) {
  let t = String(texto || '');
  t = t
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(EMOJI, ' ')
    .replace(/\*\*|__|`|#+\s/g, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/[→⇒➜]/g, ', ')
    .replace(/\s[·•|]\s/g, ', ')
    .replace(/[<>[\]{}~^=_\\]/g, ' ');

  // Dinheiro: R$ 2.184,37 · R$ -50,00 · -R$ 50 · R$ 1,2 mil · US$ 4,00
  t = t.replace(
    /(-\s?)?(R|US)\$\s?(-\s?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(\s?(mil|milhão|milhões|mi)\b)?/g,
    (m, neg1, moeda, neg2, int, cent, _e, escala) => {
      let v = numeroBR(int + (cent ? `,${cent.padEnd(2, '0')}` : ''));
      if (v == null) return m;
      const neg = Boolean(neg1 || neg2);
      if (escala) {
        const mult = /^mil$/.test(escala) ? 1e3 : 1e6;
        v = Math.round(v * mult);
      }
      if (moeda === 'US') {
        const total = Math.round(v * 100);
        const d = Math.floor(total / 100);
        const c = total % 100;
        const txt =
          [d ? `${extenso(d)} ${d === 1 ? 'dólar' : 'dólares'}` : '', c ? `${extenso(c)} ${c === 1 ? 'centavo' : 'centavos'}` : '']
            .filter(Boolean)
            .join(' e ') || 'zero dólar';
        return (neg ? 'menos ' : '') + txt;
      }
      return reais(neg ? -v : v);
    }
  );

  // Datas: 30/12/2026 · 30/12 · 2026-12-30
  t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, a, mo, d) => `${Number(d)}/${Number(mo)}/${a}`);
  t = t.replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (m, d, mo, a) => {
    const dia = Number(d);
    const mes = Number(mo);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return m;
    const ano = a ? (a.length === 2 ? 2000 + Number(a) : Number(a)) : null;
    return `${dia === 1 ? 'primeiro' : extenso(dia)} de ${MESES[mes - 1]}${ano ? ` de ${extenso(ano)}` : ''}`;
  });

  // Horas: 14h30 · 9h
  t = t.replace(
    /\b(\d{1,2})h(\d{2})?\b/g,
    (m, h, mi) => `${extenso(Number(h))} ${Number(h) === 1 ? 'hora' : 'horas'}${mi && Number(mi) ? ` e ${extenso(Number(mi))}` : ''}`
  );

  // Percentual: 12,5% · 100% · -0,3%
  t = t.replace(/(-)?(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s?%/g, (m, neg, n) => `${neg ? 'menos ' : ''}${decimal(n)} por cento`);

  // Vezes: 10x
  t = t.replace(/\b(\d+)\s?x\b/gi, (m, n) => `${extenso(Number(n))} vezes`);

  // Ordinais: 1º, 2ª
  t = t.replace(/\b(\d{1,2})\s?[ºª°]/g, (m, n) => ORD[Number(n)] || extenso(Number(n)));

  // Números soltos: 2.184 · 12,5 · 1500
  t = t.replace(/(^|[^\d,.])(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+|\d+)(?!\d)/g, (m, pre, n) => `${pre}${decimal(n)}`);

  return t
    .replace(/[%$#@&*+]/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/([,.!?;:]){2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Divide em frases curtas (até ~200 caracteres), cortando em vírgula ou ponto e vírgula se preciso.
export function frasesParaFala(texto, max = 200) {
  const limpo = textoParaFala(texto);
  if (!limpo) return [];
  const frases = limpo.match(/[^.!?…]+[.!?…]*/g) || [];
  const out = [];
  for (const f0 of frases) {
    const f = f0.trim();
    if (!f) continue;
    if (f.length <= max) {
      out.push(f);
      continue;
    }
    let atual = '';
    for (const parte of f.split(/(?<=[,;:])\s+/)) {
      if (atual && `${atual} ${parte}`.length > max) {
        out.push(atual.trim());
        atual = parte;
      } else atual = atual ? `${atual} ${parte}` : parte;
    }
    while (atual.length > max) {
      const corte = atual.lastIndexOf(' ', max);
      const i = corte > 40 ? corte : max;
      out.push(atual.slice(0, i).trim());
      atual = atual.slice(i).trim();
    }
    if (atual.trim()) out.push(atual.trim());
  }
  return out.filter(f => /[\p{L}\d]/u.test(f));
}
