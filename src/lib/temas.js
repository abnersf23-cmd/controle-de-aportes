// Datas comemorativas: quando cada tema aparece, a roupa da Cifra, a decoração do topo e a frase.
// Aprovado pelo Abner em 26/12/2026 (prévia "Nova Cifra"). Tudo calculado aqui, sem internet.
//
// Prioridade quando duas datas caem juntas: seu aniversário > aniversário da Cifra >
// datas de poucos dias > datas de mês inteiro (Natal e Festa Junina).

const D = (y, m, d) => new Date(y, m - 1, d);
const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano).
export function easter(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const dayOf = ((h + l - 7 * m + 114) % 31) + 1;
  return D(y, month, dayOf);
}
// n-ésimo domingo do mês (mês 1 a 12).
export const nthSunday = (y, month, n) => {
  const first = D(y, month, 1);
  return add(first, ((7 - first.getDay()) % 7) + 7 * (n - 1));
};
// Última sexta-feira do mês.
export const lastFriday = (y, month) => {
  const last = D(y, month + 1, 0);
  return add(last, -((last.getDay() + 2) % 7));
};

// `per(y)` devolve [início, fim] do tema no ano y (o fim pode cair no ano seguinte).
export const TEMAS = [
  {
    id: 'anonovo',
    acao: ['Revisar metas do ano', 'revisar minhas metas para o ano novo'],
    nome: 'Ano Novo',
    quando: 'De 27/12 a 02/01',
    per: y => [D(y, 12, 27), D(y + 1, 1, 2)],
    cor: '#fbbf24',
    deco: 'fogos',
    cores: ['#fbbf24', '#f8fafc', '#f472b6', '#60a5fa'],
    mood: 'comemorando',
    titulo: 'Feliz Ano Novo!',
    frase: 'Ano novo, metas novas. Quer revisar suas metas e o plano de aporte para o ano que vem?'
  },
  {
    id: 'carnaval',
    acao: ['Quanto posso gastar?', 'quanto posso gastar no carnaval?'],
    nome: 'Carnaval',
    quando: 'Da sexta antes até a Quarta-feira de Cinzas',
    per: y => {
      const e = easter(y);
      return [add(e, -51), add(e, -46)];
    },
    cor: '#d946ef',
    deco: 'confete',
    cores: ['#d946ef', '#facc15', '#22d3ee', '#34d399'],
    mood: 'feliz',
    titulo: 'Bom Carnaval!',
    frase: 'Folia com teto: quer separar um valor para o Carnaval? Eu aviso se passar.'
  },
  {
    id: 'pascoa',
    acao: ['Quanto sobra?', 'quanto sobra no fim do mês?'],
    nome: 'Páscoa',
    quando: 'Semana Santa, até o domingo de Páscoa',
    per: y => {
      const e = easter(y);
      return [add(e, -6), e];
    },
    cor: '#f9a8d4',
    deco: 'ovos',
    cores: ['#f9a8d4', '#a7f3d0', '#fde68a', '#c4b5fd'],
    mood: 'feliz',
    titulo: 'Feliz Páscoa!',
    frase: 'Chocolate com moderação, aporte sem moderação. Quer ver quanto sobra este mês?'
  },
  {
    id: 'trabalho',
    acao: ['Quanto rendeu no mês?', 'quanto meus investimentos renderam neste mês?'],
    nome: 'Dia do Trabalhador',
    quando: 'De 29/04 a 01/05',
    per: y => [D(y, 4, 29), D(y, 5, 1)],
    cor: '#facc15',
    deco: 'engrenagens',
    cores: ['#facc15', '#94a3b8'],
    mood: 'feliz',
    titulo: 'Bom feriado!',
    frase: 'Hoje é o seu dia, e o seu dinheiro também trabalha. Quer ver quanto os investimentos renderam no mês?'
  },
  {
    id: 'maes',
    acao: ['Quanto dá para o presente?', 'quanto posso gastar no presente do dia das mães?'],
    nome: 'Dia das Mães',
    quando: 'Na semana até o 2º domingo de maio',
    per: y => {
      const d = nthSunday(y, 5, 2);
      return [add(d, -6), d];
    },
    cor: '#f472b6',
    deco: 'coracoes',
    cores: ['#f472b6', '#fda4af'],
    mood: 'feliz',
    titulo: 'Feliz Dia das Mães!',
    frase: 'Quanto dá para gastar no presente sem mexer no aporte? Eu faço a conta com o previsto do mês.'
  },
  {
    id: 'namorados',
    acao: ['Quanto dá para gastar?', 'quanto posso gastar no dia dos namorados?'],
    nome: 'Dia dos Namorados',
    quando: 'De 10/06 a 12/06 (passa na frente da Festa Junina)',
    per: y => [D(y, 6, 10), D(y, 6, 12)],
    cor: '#fb7185',
    deco: 'coracoes',
    cores: ['#fb7185', '#f43f5e', '#fda4af'],
    mood: 'feliz',
    titulo: 'Feliz Dia dos Namorados!',
    frase: 'Jantar a dois? Eu mostro quanto cabe no mês e, depois, lanço em Comer fora.'
  },
  {
    id: 'junina',
    acao: ['Quanto posso gastar?', 'quanto posso gastar na festa junina?'],
    nome: 'Festa Junina',
    quando: 'Junho inteiro',
    per: y => [D(y, 6, 1), D(y, 6, 30)],
    mes: true,
    cor: '#f97316',
    deco: 'bandeiras',
    cores: ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316'],
    mood: 'feliz',
    titulo: 'Arraiá do Cofrinho',
    frase: 'Arraiá com pé no chão: quentão e pamonha cabem em Lazer este mês?'
  },
  {
    id: 'pais',
    acao: ['Quanto dá para o presente?', 'quanto posso gastar no presente do dia dos pais?'],
    nome: 'Dia dos Pais',
    quando: 'Na semana até o 2º domingo de agosto',
    per: y => {
      const d = nthSunday(y, 8, 2);
      return [add(d, -6), d];
    },
    cor: '#60a5fa',
    deco: 'confete',
    cores: ['#60a5fa', '#1d4ed8', '#93c5fd'],
    mood: 'feliz',
    titulo: 'Feliz Dia dos Pais!',
    frase: 'Quanto dá para gastar no presente do Dia dos Pais sem mexer no aporte? Eu faço a conta.'
  },
  {
    id: 'independencia',
    acao: ['Quanto falta para a meta?', 'quando chego na próxima meta?'],
    nome: 'Independência',
    quando: 'De 05/09 a 07/09',
    per: y => [D(y, 9, 5), D(y, 9, 7)],
    cor: '#22c55e',
    deco: 'bandeiras',
    cores: ['#16a34a', '#facc15'],
    mood: 'feliz',
    titulo: 'Feliz 7 de Setembro!',
    frase: 'Independência financeira também se conquista. Quer ver quanto falta para a próxima meta?'
  },
  {
    id: 'criancas',
    acao: ['Ver meu crescimento', 'quanto meu patrimônio cresceu?'],
    nome: 'Dia das Crianças',
    quando: 'De 10/10 a 12/10',
    per: y => [D(y, 10, 10), D(y, 10, 12)],
    cor: '#38bdf8',
    deco: 'baloes',
    cores: ['#38bdf8', '#f43f5e', '#facc15', '#34d399'],
    mood: 'comemorando',
    titulo: 'Feliz Dia das Crianças!',
    frase: 'Guardar moedinha desde cedo funciona. Eu sou a prova!'
  },
  {
    id: 'halloween',
    acao: ['O que vence?', 'o que vence?'],
    nome: 'Halloween',
    quando: 'De 29/10 a 31/10 (opcional, vem desligado)',
    per: y => [D(y, 10, 29), D(y, 10, 31)],
    opcional: true,
    cor: '#f97316',
    deco: 'morcegos',
    cores: ['#f97316'],
    mood: 'feliz',
    titulo: 'Halloween',
    frase: 'Assustador mesmo é conta atrasada. Quer conferir se está tudo em dia?'
  },
  {
    id: 'black',
    acao: ['Dá para comprar?', 'quanto posso gastar na black friday?'],
    nome: 'Black Friday',
    quando: 'Da segunda até a sexta da Black Friday (última sexta de novembro)',
    per: y => {
      const d = lastFriday(y, 11);
      return [add(d, -4), d];
    },
    cor: '#facc15',
    deco: 'etiquetas',
    cores: ['#facc15', '#f8fafc'],
    mood: 'pensando',
    titulo: 'Black Friday',
    frase: 'Desconto bom é o que cabe no orçamento. Antes de comprar, me pergunte se dá.'
  },
  {
    id: 'natal',
    acao: ['Quanto dá para presentes?', 'quanto posso gastar com presentes de natal?'],
    nome: 'Natal',
    quando: 'De 01/12 a 26/12',
    per: y => [D(y, 12, 1), D(y, 12, 26)],
    mes: true,
    cor: '#ef4444',
    deco: 'luzes',
    cores: ['#ef4444', '#22c55e', '#facc15', '#60a5fa'],
    mood: 'feliz',
    titulo: 'Feliz Natal!',
    frase: 'O 13º chegou? Posso sugerir quanto vai para os presentes e quanto vai para o aporte.'
  }
];

export const NIVER = {
  id: 'niver',
  nome: 'Seu aniversário',
  quando: 'A semana do seu aniversário (3 dias antes até 3 dias depois)',
  cor: '#a78bfa',
  deco: 'baloes',
  cores: ['#a78bfa', '#f472b6', '#fbbf24', '#34d399'],
  mood: 'comemorando',
  titulo: 'Feliz aniversário!',
  acao: ['Quanto dá para um aporte extra?', 'quanto dá para aportar?']
};
export const APP_NIVER = {
  id: 'app',
  nome: 'Aniversário da Cifra',
  quando: 'No dia em que a Cifra faz anos e nos 2 dias seguintes',
  cor: '#10b981',
  deco: 'confete',
  cores: ['#10b981', '#fbbf24', '#60a5fa'],
  mood: 'comemorando',
  acao: ['Ver quanto cresceu', 'quanto meu patrimônio cresceu desde o começo?']
};

const within = (d, [a, b]) => d >= a && d <= b;

// "MM-DD" -> intervalo da semana do aniversário que contém `d` (ou null).
function birthdayWindow(d, mmdd) {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd || '');
  if (!m) return null;
  for (const y of [d.getFullYear() - 1, d.getFullYear(), d.getFullYear() + 1]) {
    // 29/02 em ano sem bissexto vira 28/02.
    const base = new Date(y, Number(m[1]) - 1, Math.min(Number(m[2]), new Date(y, Number(m[1]), 0).getDate()));
    const w = [add(base, -3), add(base, 3)];
    if (within(d, w)) return w;
  }
  return null;
}

// Qual tema vale no dia `date`.
// opts: { aniversario: 'MM-DD', nome, instalado: 'AAAA-MM-DD', halloween: bool }
export function activeTheme(date, opts = {}) {
  const d = day(date);
  if (birthdayWindow(d, opts.aniversario)) {
    const nome = String(opts.nome || '').trim();
    return {
      ...NIVER,
      titulo: nome ? `Feliz aniversário, ${nome}!` : NIVER.titulo,
      frase: `${nome ? `Feliz aniversário, ${nome}!` : 'Feliz aniversário!'} Esta semana o porquinho está de festa por você. Que tal um presente para o seu futuro, com um aporte extra?`
    };
  }
  const inst = /^(\d{4})-(\d{2})-(\d{2})$/.exec(opts.instalado || '');
  if (inst) {
    const years = d.getFullYear() - Number(inst[1]);
    const anniv = D(d.getFullYear(), Number(inst[2]), Number(inst[3]));
    if (years > 0 && within(d, [anniv, add(anniv, 2)]))
      return {
        ...APP_NIVER,
        anos: years,
        titulo: `A Cifra faz ${years} ${years === 1 ? 'ano' : 'anos'}!`,
        frase: `Hoje é o aniversário da Cifra: ${years} ${years === 1 ? 'ano' : 'anos'} cuidando do seu dinheiro com você! Quer ver quanto o patrimônio cresceu desde o começo?`
      };
  }
  const on = TEMAS.filter(t => !t.opcional || (t.id === 'halloween' && opts.halloween));
  const hit = t => [d.getFullYear() - 1, d.getFullYear()].some(y => within(d, t.per(y)));
  return on.find(t => !t.mes && hit(t)) || on.find(t => t.mes && hit(t)) || null;
}

// Próxima vez que o tema aparece, a partir de `date`: { inicio, fim, agora }.
export function nextOccurrence(t, date) {
  const d = day(date);
  for (const y of [d.getFullYear() - 1, d.getFullYear(), d.getFullYear() + 1]) {
    const [a, b] = t.per(y);
    if (b >= d) return { inicio: a, fim: b, agora: a <= d };
  }
  return null;
}
