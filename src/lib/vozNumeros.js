// Fala -> texto que o Cifra entende: números falados por extenso viram algarismos.
// "gastei trinta e dois e cinquenta no almoço" -> "gastei 32,50 no almoço"
// "quanto falta para a meta de vinte mil" -> "quanto falta para a meta de 20000"
// Regras de valor: "X e Y" em que Y não cabe em X (ex.: 32 e 50) vira X,Y (centavos);
// "X reais e Y centavos" também. "vírgula" e "ponto" viram a vírgula decimal.

const UNIDADES = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  catorze: 14,
  quatorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezasseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19
};
const DEZENAS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CENTENAS = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900
};
const ESCALAS = { mil: 1000, milhao: 1e6, milhoes: 1e6, bilhao: 1e9, bilhoes: 1e9 };

const sem = s =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

// Valor e "nível" de uma palavra: 1 = unidade (0-19), 2 = dezena, 3 = centena, 4 = escala.
function palavra(p) {
  const k = sem(p);
  if (k in UNIDADES) return { v: UNIDADES[k], nivel: 1 };
  if (k in DEZENAS) return { v: DEZENAS[k], nivel: 2 };
  if (k in CENTENAS) return { v: CENTENAS[k], nivel: 3 };
  if (k in ESCALAS) return { v: ESCALAS[k], nivel: 4 };
  if (/^\d+$/.test(k)) return { v: Number(k), nivel: 0 };
  return null;
}

// Lê um número a partir de tokens[i]. Devolve { valor, fim } ou null.
function lerNumero(tokens, i) {
  let total = 0; // parte já fechada por escala (mil, milhão)
  let grupo = 0; // 0..999 em montagem
  let ultimo = 9; // nível do último termo do grupo (para saber se o próximo "cabe")
  let j = i;
  let leu = false;
  while (j < tokens.length) {
    let k = j;
    const temE = sem(tokens[k]) === 'e' && leu;
    if (temE) k += 1;
    const w = tokens[k] && palavra(tokens[k]);
    if (!w) break;
    if (w.nivel === 0) {
      if (leu) break;
      grupo = w.v;
      ultimo = 1;
      leu = true;
      j = k + 1;
      continue;
    }
    if (w.nivel === 4) {
      if (!leu && w.v !== 1000) break;
      const base = leu ? grupo || 1 : 1;
      total += base * w.v;
      grupo = 0;
      ultimo = 4;
      leu = true;
      j = k + 1;
      continue;
    }
    // Termo de 0 a 900: só entra se tiver nível menor que o anterior no grupo
    // (cento e vinte e três: 3 > 2 > 1). "trinta e dois e cinquenta": 50 não cabe depois do 2.
    if (leu && w.nivel >= ultimo) break;
    if (leu && ultimo !== 4 && !temE) break; // "trinta dois" sem "e" não junta
    if (sem(tokens[k]) === 'cem' && tokens[k + 1] && sem(tokens[k + 1]) === 'e') break;
    grupo += w.v;
    ultimo = w.nivel;
    leu = true;
    j = k + 1;
  }
  if (!leu) return null;
  return { valor: total + grupo, fim: j };
}

const fmt = (inteiro, cent) => (cent == null ? String(inteiro) : `${inteiro},${String(cent).padStart(2, '0')}`);

// Troca os números por extenso do texto reconhecido por algarismos.
export function falaParaTexto(texto) {
  const tokens = String(texto || '')
    .replace(/\bpor\s+cento\b/gi, '%')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const n = lerNumero(tokens, i);
    // "um"/"uma" sozinho costuma ser artigo ("um gasto"): só vira número antes de escala/moeda.
    if (n && n.fim === i + 1 && ['um', 'uma'].includes(sem(tokens[i])) && !/^(rea(l|is)|centavos?|%|mil|milhao|vez)$/.test(sem(tokens[i + 1] || ''))) {
      out.push(tokens[i]);
      i += 1;
      continue;
    }
    if (!n) {
      out.push(tokens[i]);
      i += 1;
      continue;
    }
    let j = n.fim;
    let cent = null;
    const prox = k => sem(tokens[k] || '');
    // "X reais (e) Y (centavos)"
    if (/^rea(l|is)$/.test(prox(j))) {
      let k = j + 1;
      if (prox(k) === 'e') k += 1;
      const c = lerNumero(tokens, k);
      if (c && c.valor < 100 && k > j + 1) {
        cent = c.valor;
        j = c.fim;
        if (/^centavos?$/.test(prox(j))) j += 1;
      } else j += 1; // só "reais"
    } else if (prox(j) === 'e' || prox(j) === 'virgula' || prox(j) === 'ponto') {
      // "trinta e dois e cinquenta" / "dez vírgula cinco"
      const c = lerNumero(tokens, j + 1);
      if (c && c.valor < 100) {
        cent = prox(j) === 'e' ? c.valor : null;
        if (prox(j) !== 'e') {
          out.push(`${n.valor},${c.valor}`);
          i = c.fim;
          continue;
        }
        j = c.fim;
        if (/^centavos?$/.test(prox(j))) j += 1;
      }
    } else if (n.valor < 10000 && palavra(tokens[j] || '')?.nivel === 2) {
      // O reconhecedor às vezes come o "e": "trinta e dois cinquenta" = 32,50.
      const c = lerNumero(tokens, j);
      if (c && c.valor >= 10 && c.valor < 100) {
        cent = c.valor;
        j = c.fim;
      }
    }
    out.push(fmt(n.valor, cent));
    i = j;
  }
  return out.join(' ').replace(/ %/g, '%');
}

// Erros típicos do reconhecedor em pt-BR nas perguntas do Cifra (medidos com o Vosk small).
const CORRECOES = [
  [/^(e\s+)?enquanto\s+(falta|tenho|posso|sobra|rende|custa|gastei|vence|entra)\b/i, 'quanto $2'],
  [/\bquanto\s+tempo\s+(na|no|em)\s+(conta|caixa|reserva)\b/i, 'quanto tenho $1 $2'],
  [/\bquanto\s+tem\s+uma\s+conta\b/i, 'quanto tenho na conta'],
  [/^(castei|gastej|gaste)\b/i, 'gastei'],
  // "aportei" sai como "a porta e" / "a porte"; "cofrinho" como "cofre".
  [/^((a\s+)?porta\s+e|a\s+porte\s+i|a\s+porte|aporta\s+e)\b/i, 'aportei'],
  [/\b(no|do|pro)\s+cofre\b/i, '$1 cofrinho'],
  [/^(e\s+)?(saque\s+e|sake)\b/i, 'saquei'],
  [/\bver\s+são\s+nova\b/i, 'versão nova']
];

// Texto que o reconhecedor devolveu -> texto para o Cifra (correções + números em algarismos).
export function corrigirFala(texto) {
  let t = String(texto || '')
    .replace(/[?!.]+$/g, '')
    .trim();
  for (const [re, troca] of CORRECOES) t = t.replace(re, troca);
  return falaParaTexto(t);
}

// Respostas curtas de confirmação.
export function respostaCurta(texto) {
  const t = sem(String(texto || ''))
    .replace(/[^a-z ]/g, ' ')
    .trim();
  if (/^(sim|pode|confirmo|confirma|isso|ok|certo|pode sim|sim pode|claro)( .*)?$/.test(t)) return 'sim';
  if (/^(nao|cancela|cancelar|negativo|deixa|para)( .*)?$/.test(t)) return 'nao';
  if (/^(desfaz|desfazer|desfaca|desfaze)( .*)?$/.test(t)) return 'desfazer';
  return null;
}
