// O Cifra conhecendo o app inteiro: telas, perguntas com número pronto e ações novas.
// Só lê a frase e diz o que a pessoa quer (funções puras, sem IA). As respostas ficam em
// lib/cifraAppRespostas.js e as gravações (sempre depois do Confirmar) em db/cifraApp.js.
//
// Ordem: este leitor roda ANTES dos antigos do lib/cifra.js, porque várias frases daqui eram
// lidas errado por eles ("comprei uma tv em 10x" virava gasto único, "taxa do cofrinho 102%"
// virava % do plano, "quanto sobra do vale?" dava o total do mês).
import { nameKey } from './text';

export const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const pad = n => String(n).padStart(2, '0');
const addDays = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};
const lastDay = month => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
const addMonthsKey = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const x = new Date(y, m - 1 + n, 1);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}`;
};
const weekday = date => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

// Números da frase, na ordem ("1.234,56", "9,80", "10x" → 10). Ignora os dígitos de tickers (MXRF11).
export function numbersIn(text) {
  const out = [];
  const re = /(^|[^a-z0-9])(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?=$|[^0-9a-z]|x\b|k\b|mil\b)/gi;
  let m;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    const raw = m[2];
    const v = raw.includes(',') ? Number(raw.replace(/\./g, '').replace(',', '.')) : /\.\d{3}$/.test(raw) ? Number(raw.replace(/\./g, '')) : Number(raw);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 5).toLowerCase();
    if (Number.isFinite(v)) out.push(/^\s*mil\b/.test(after) || /^k\b/.test(after) ? v * 1000 : v);
  }
  return out;
}

// Período citado na frase. Devolve { from, to, label } (datas AAAA-MM-DD) ou null.
export function parsePeriod(t, today) {
  const month = today.slice(0, 7);
  const y = Number(today.slice(0, 4));
  if (/\bhoje\b/.test(t)) return { from: today, to: today, label: 'hoje' };
  if (/\banteontem\b/.test(t)) return { from: addDays(today, -2), to: addDays(today, -2), label: 'anteontem' };
  if (/\bontem\b/.test(t)) return { from: addDays(today, -1), to: addDays(today, -1), label: 'ontem' };
  const dias = /ultimos (\d{1,3}) dias/.exec(t);
  if (dias) return { from: addDays(today, 1 - Number(dias[1])), to: today, label: `nos últimos ${dias[1]} dias` };
  if (/semana passada|ultima semana/.test(t)) {
    const mon = addDays(today, -((weekday(today) + 6) % 7) - 7);
    return { from: mon, to: addDays(mon, 6), label: 'na semana passada' };
  }
  if (/\b(esta|essa|nesta|nessa|na|da|desta|dessa) semana\b|\bsemana\b/.test(t))
    return { from: addDays(today, -((weekday(today) + 6) % 7)), to: today, label: 'nesta semana' };
  if (/mes passado|ultimo mes|mes anterior/.test(t)) {
    const p = addMonthsKey(month, -1);
    return { from: `${p}-01`, to: `${p}-${pad(lastDay(p))}`, label: 'no mês passado', month: p };
  }
  const nomeMes = MESES.findIndex(n => new RegExp(`\\b${n}\\b`).test(t));
  if (nomeMes >= 0) {
    const ano = /\b(20\d{2})\b/.exec(t);
    let yy = ano ? Number(ano[1]) : y;
    if (!ano && nomeMes + 1 > Number(month.slice(5))) yy -= 1;
    const mk = `${yy}-${pad(nomeMes + 1)}`;
    return { from: `${mk}-01`, to: `${mk}-${pad(lastDay(mk))}`, label: `em ${MESES[nomeMes].replace('marco', 'março')}${ano ? ` de ${yy}` : ''}`, month: mk };
  }
  const ano = /\b(?:em|de|no ano de) (20\d{2})\b/.exec(t) || /^(20\d{2})$/.exec(t);
  if (ano) return { from: `${ano[1]}-01-01`, to: `${ano[1]}-12-31`, label: `em ${ano[1]}`, year: Number(ano[1]) };
  if (/\b(este|neste|esse|nesse|no|do|deste|desse) ano\b|\bano todo\b/.test(t)) return { from: `${y}-01-01`, to: today, label: `em ${y}`, year: y };
  if (/\b(este|neste|esse|nesse|no|do|deste|desse) mes\b/.test(t)) return { from: `${month}-01`, to: today, label: 'neste mês', month };
  return null;
}

// Dia de um lançamento: "ontem", "anteontem", "dia 12", "12/11". null = hoje.
export function parseDay(t, today) {
  if (/\banteontem\b/.test(t)) return addDays(today, -2);
  if (/\bontem\b/.test(t)) return addDays(today, -1);
  const dm = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (dm) {
    const yy = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : Number(today.slice(0, 4));
    const d = `${yy}-${pad(dm[2])}-${pad(dm[1])}`;
    return d <= today ? d : `${yy - 1}-${pad(dm[2])}-${pad(dm[1])}`;
  }
  const dia = /\b(?:no |em )?dia (\d{1,2})\b/.exec(t);
  if (dia) {
    const n = Number(dia[1]);
    const month = today.slice(0, 7);
    if (n >= 1 && n <= lastDay(month) && `${month}-${pad(n)}` <= today) return `${month}-${pad(n)}`;
    const prev = addMonthsKey(month, -1);
    if (n >= 1 && n <= lastDay(prev)) return `${prev}-${pad(n)}`;
  }
  return null;
}

// Mês citado para marcar férias, duplicar a planilha etc. ("março", "mês que vem", "janeiro de 2027").
export function parseMonthWord(t, today, { future = true } = {}) {
  const month = today.slice(0, 7);
  if (/mes que vem|proximo mes|mes seguinte/.test(t)) return addMonthsKey(month, 1);
  if (/(este|esse|neste|nesse) mes/.test(t)) return month;
  const i = MESES.findIndex(n => new RegExp(`\\b${n}\\b`).test(t));
  if (i < 0) return null;
  const ano = /\b(20\d{2})\b/.exec(t);
  let y = ano ? Number(ano[1]) : Number(month.slice(0, 4));
  const mk = `${y}-${pad(i + 1)}`;
  if (!ano && future && mk < month) y += 1;
  if (!ano && !future && mk > month) y -= 1;
  return `${y}-${pad(i + 1)}`;
}

// Acha um nome (conta, bucket) na frase: nome inteiro, ou uma palavra dele com 4+ letras.
export function findName(list, text, name = x => x.name) {
  const t = ` ${nameKey(text).replace(/[?!.,:;]/g, ' ')} `.replace(/\s+/g, ' ');
  const whole = [...list]
    .sort((a, b) => nameKey(name(b)).length - nameKey(name(a)).length)
    .find(x => nameKey(name(x)).length >= 2 && t.includes(` ${nameKey(name(x))} `));
  if (whole) return whole;
  return list.find(x =>
    nameKey(name(x))
      .split(/[^a-z0-9]+/)
      .some(w => w.length >= 4 && !STOP_NOMES.has(w) && t.includes(` ${w} `))
  );
}
// Palavras comuns demais para identificar um bucket ou conta sozinhas.
const STOP_NOMES = new Set(['conta', 'contas', 'mensal', 'fundo', 'banco', 'meu', 'minha', 'rende', 'rendimento', 'mais']);

const buckets = f => (f.buckets || []).filter(b => b.kind !== 'account');
const items = f => (f.raw?.expenses || []).find(r => r.month === f.month)?.items?.filter(i => String(i.name || '').trim()) || [];
const tickerIn = (t, f) => (f.stocks || []).find(s => s.ticker && new RegExp(`\\b${nameKey(s.ticker)}\\b`).test(t));

const Q = /^(quanto|quantos|quantas|qual|quais|quando|como|onde|o que|que|ja|me (diz|fala|mostra)|mostra|ve|veja|tem|cade)\b/;

// ---------- Telas ----------
// [aba, palavras]. Subtelas primeiro: "simulador de consignado" abre o consignado, não a lista.
export const TELAS = [
  ['simuladores/consignado', ['consignado', 'simulador de consignado', 'emprestimo consignado']],
  ['simuladores/aposentadoria', ['aposentadoria', 'simulador de aposentadoria', 'aposentar']],
  ['simuladores/antecipar', ['antecipar parcelas', 'antecipar', 'antecipacao']],
  ['simuladores/comparador', ['onde investir', 'comparador', 'comparar investimentos']],
  ['carteira/metas', ['metas', 'minhas metas', 'meta']],
  ['ferias', ['mes de ferias', 'ferias']],
  ['saques', ['saques e gastos', 'saques', 'retiradas', 'resgates']],
  ['relatorio', ['relatorio', 'relatorios']],
  ['retrospectiva', ['retrospectiva', 'meu ano']],
  ['ir', ['ajudante do ir', 'ajudante do imposto', 'imposto de renda', 'declaracao', 'irpf', 'ir']],
  ['gerenciar', ['ativos', 'gerenciar', 'gerenciar ativos', 'buckets']],
  ['aparencia', ['aparencia', 'tema', 'temas']],
  ['perfil', ['perfil', 'meu perfil']],
  ['lembretes', ['lembretes', 'lembrete', 'avisos', 'notificacoes']],
  ['carteira', ['metas e assistente', 'assistente']],
  ['gastos', ['gastos mensais', 'gastos', 'planilha', 'contas do mes', 'contas']],
  ['conta', ['conta corrente', 'extrato', 'conta']],
  ['aportes', ['aportes', 'aporte']],
  ['investimentos', ['investimentos', 'carteira']],
  ['acoes', ['fiis e acoes', 'fiis', 'acoes', 'fii']],
  ['evolucao', ['evolucao', 'analises', 'linha do tempo', 'marcos']],
  ['fechamento', ['fechamento', 'fechamento do mes']],
  ['projecao', ['projecao']],
  ['simuladores', ['simuladores', 'simulador']],
  ['plano', ['plano de aporte', 'plano']],
  ['backup', ['backup', 'backups']],
  ['cifra', ['configuracoes do cifra', 'configuracoes da cifra', 'cifra', 'configuracoes']],
  ['inicio', ['inicio', 'painel', 'tela inicial']]
];
const NAV =
  /^(abre|abrir|abra|abri|ir para|ir pra|ir pro|ir no|ir na|vai para|vai pra|vai pro|vai no|vai na|vamos para|vamos pra|leva para|leva pra|me leva (para|pra|pro|no|na)|entra (em|no|na)|entrar (em|no|na)|mostra|mostrar|mostre|quero ver)\s+(a |o |as |os |tela |aba |pagina |do |da |de )*(.+)$/;

export function parseTela(t, f = {}) {
  const nav = NAV.exec(t);
  if (!nav) return null;
  const alvo = nav[nav.length - 1].replace(/[?!.]+$/, '').trim();
  for (const [tab, words] of TELAS) if (words.some(w => alvo === w || alvo.startsWith(`${w} `) || alvo.endsWith(` ${w}`))) return { type: 'abrir', tab };
  // Um bucket ou ativo pelo nome: "abre o tesouro selic", "abre o MXRF11".
  const s = tickerIn(alvo, f);
  if (s) return { type: 'abrir', tab: 'acoes' };
  const b = findName(buckets(f), alvo);
  if (b) return { type: 'abrir', tab: b.kind === 'stocks' ? 'acoes' : `bucket/${b.id}` };
  return null;
}

// ---------- Leitor ----------
export function parseApp(input, f = {}) {
  const text = String(input || '').trim();
  const t = nameKey(text).replace(/[?!]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  // Pedido de opinião ("vale a pena antecipar?", "devo vender?"): análise, quem responde é a IA.
  if (/\b(vale a pena|compensa|devo|deveria|e melhor|seria melhor|o que voce acha|recomenda)\b/.test(t)) return null;
  const today = f.today || new Date().toISOString().slice(0, 10);
  const nums = numbersIn(text);
  const pergunta = Q.test(t) || /\?\s*$/.test(text);

  // "paguei a internet" quando ela já está paga: o leitor antigo não acha conta em aberto e
  // mandava para a IA. Com conta em aberto, quem lança o pagamento continua sendo o leitor antigo.
  if (/^(paguei|pago|quitei|ja paguei)\b/.test(t) && !nums.length) {
    const aberta = findName(
      (f.bills || []).filter(b => b.left > 0),
      t
    );
    const item = findName(items(f), t);
    if (!aberta && item) return { type: 'conta-ja-paga', name: item.name };
  }

  // ----- Conversa -----
  if (/^(muito )?(obrigad[oa]|obg|valeu|vlw|brigad[oa]|agradeco|thanks)\b/.test(t)) return { type: 'conversa', kind: 'obrigado' };
  if (/^(tudo (bem|bom|certo|joia)|como (vai|voce esta|voce ta|ta voce)|beleza|blz|e ai)\b/.test(t)) return { type: 'conversa', kind: 'tudo-bem' };
  if (/(quem (e|eh) (voce|o cifra)|qual (e )?(o )?seu nome|o que (e|eh) (o|a) cifra|voce (e|eh) (quem|o que))/.test(t))
    return { type: 'conversa', kind: 'quem' };
  if (/(que dia (e|eh) hoje|qual (e )?(a )?data( de hoje)?|hoje (e|eh) (que|qual) dia|que horas sao|dia de hoje)/.test(t))
    return { type: 'conversa', kind: 'hoje' };
  if (/^(repete|repita|repetir|fala de novo|diz de novo|o que voce disse|nao entendi o que voce disse)$/.test(t)) return { type: 'conversa', kind: 'repete' };
  if (/^(cancela|cancelar|esquece|deixa (pra|para) la|deixa|nada|nao|nao precisa|deixa quieto)$/.test(t)) return { type: 'conversa', kind: 'cancela' };
  if (/^(bom|boa|legal|show|otimo|perfeito|massa|top|beleza entao|ok|okay|certo|entendi|blz)$/.test(t)) return { type: 'conversa', kind: 'ok' };

  // ----- Telas ("abre o relatório", "abre o MXRF11", "abre a aposentadoria") -----
  const tela = parseTela(t, f);
  if (tela) return tela;

  // ----- Taxas de mercado ("qual a selic hoje?", "quanto está o dólar?") -----
  const taxa =
    /^(qual|quanto|como)( (e|eh|esta|ta|anda|fica|ficou))?( (a|o))? (selic|cdi|ipca|inflacao|dolar)( hoje| agora| atual| do mes)?$/.exec(t) ||
    /^(selic|cdi|ipca|dolar)( hoje| agora)?$/.exec(t);
  if (taxa)
    return {
      type: 'taxa-mercado',
      qual: taxa[taxa.length - 2] === 'inflacao' ? 'ipca' : taxa.find(x => ['selic', 'cdi', 'ipca', 'dolar'].includes(x)) || 'selic'
    };
  if (/(atualiza|atualizar|busca|buscar|puxa) (a |as )?(cotacao do dolar|dolar)/.test(t)) return { type: 'dolar-atualizar' };
  if (/(atualiza|atualizar|busca|buscar|puxa) (a |as |o )?(taxas|selic|cdi|ipca|(cotacao|taxa) (da |do )?(selic|cdi|ipca))/.test(t))
    return { type: 'taxas-atualizar' };
  if (/(atualiza|atualizar|busca|buscar|puxa) (a |as )?(cotacoes|cotacao|precos dos (fiis|ativos)|precos)/.test(t)) return { type: 'cotacoes-atualizar' };

  // ----- Configurações (sem Confirmar: é só tela) -----
  if (/(tema|modo) (escuro|noturno|dark)|(liga|ativa|coloca|poe|muda para|muda pro) (o )?(tema |modo )?(escuro|dark)/.test(t))
    return { type: 'config', kind: 'tema', value: 'escuro' };
  if (/(tema|modo) claro|(liga|ativa|coloca|poe|muda para|muda pro) (o )?(tema |modo )?claro/.test(t)) return { type: 'config', kind: 'tema', value: 'claro' };
  if (/(esconde|esconder|oculta|ocultar|some com|tira) (os |meus )?(valores|numeros|saldos)|modo (privado|discreto)/.test(t))
    return { type: 'config', kind: 'valores', value: false };
  if (/(mostra|mostrar|exibe|exibir|volta|voltar|aparece|aparecer) (os |meus )?(valores|numeros|saldos)/.test(t))
    return { type: 'config', kind: 'valores', value: true };
  if (/(desliga|desligar|tira|tirar|para|parar|sem) (as )?animac/.test(t)) return { type: 'config', kind: 'animacoes', value: false };
  if (/(liga|ligar|volta|voltar|ativa|ativar) (as )?animac/.test(t)) return { type: 'config', kind: 'animacoes', value: true };
  if (/\b(zoom|tela|letra|letras|fonte)\b/.test(t) && /(aumenta|aumentar|maior|maiores|amplia|mais zoom|aproxima)/.test(t))
    return { type: 'config', kind: 'zoom', value: 'mais' };
  if (/\b(zoom|tela|letra|letras|fonte)\b/.test(t) && /(diminui|diminuir|menor|menores|reduz|menos zoom|afasta)/.test(t))
    return { type: 'config', kind: 'zoom', value: 'menos' };
  const zoomPct = /zoom (em |de |para |pra )?(80|90|100|110)\s*%?/.exec(t);
  if (zoomPct) return { type: 'config', kind: 'zoom', value: Number(zoomPct[2]) / 100 };
  if (/(modo )?compacto/.test(t) && /(liga|ativa|usa|coloca)/.test(t)) return { type: 'config', kind: 'compacto', value: true };
  if (/(modo )?compacto/.test(t) && /(desliga|tira|sai)/.test(t)) return { type: 'config', kind: 'compacto', value: false };
  if (/(liga|ligar|ativa|ativar) (a )?(sua )?voz|(fala|falar) (comigo|em voz alta)|responde falando/.test(t))
    return { type: 'config', kind: 'voz', value: true };
  if (/(desliga|desligar|tira|cala|para de falar|silencio|fica quieto|sem voz)/.test(t) && /(voz|falar|quieto|silencio|cala)/.test(t))
    return { type: 'config', kind: 'voz', value: false };
  if (/(fala|falar|voz) (mais )?(devagar|lento|lentamente|mais devagar)/.test(t)) return { type: 'config', kind: 'velocidade', value: 0.9 };
  if (/(fala|falar|voz) (mais )?(rapido|depressa|ligeiro)/.test(t)) return { type: 'config', kind: 'velocidade', value: 1.1 };
  if (/(fala|falar|voz) (na velocidade )?normal/.test(t)) return { type: 'config', kind: 'velocidade', value: 1 };

  // ----- Perfil -----
  const nome = /^(me chama de|me chame de|pode me chamar de|meu nome (e|eh)|eu me chamo)\s+(.+)$/.exec(t);
  if (nome) {
    const original = String(input).trim().split(/\s+/).slice(-nome[3].split(' ').length).join(' ');
    return { type: 'perfil', nome: original.replace(/[.!?]+$/, '').slice(0, 40) };
  }
  const aniv = /(meu )?aniversario (e|eh|cai|sera|e dia|e no dia|dia)?\s*(dia )?(\d{1,2})( de |\/)(\d{1,2}|[a-z]+)/.exec(t);
  if (aniv && /aniversario/.test(t) && !/(gabi|esposa|mae|pai|filh)/.test(t)) {
    const mes = /^\d+$/.test(aniv[6]) ? Number(aniv[6]) : MESES.indexOf(aniv[6]) + 1;
    if (mes >= 1 && mes <= 12) return { type: 'perfil', aniversario: `${pad(mes)}-${pad(Math.min(Number(aniv[4]), 31))}` };
  }

  // ----- Backup e IA -----
  if (/^(faz|faca|fazer|faça|roda|rodar|cria|criar|gera|gerar|salva|salvar) (um |o )?backup/.test(t)) return { type: 'backup-agora' };
  if (/(ultimo|quando foi o) backup|backup (esta|ta) em dia|fiz backup/.test(t)) return { type: 'backup-quando' };
  if (/(quanto|qto) (eu )?(ja )?(gastei|usei|paguei|foi) (de|com|na) (ia|inteligencia artificial|tokens|api)|gasto (de|com) (ia|tokens)|uso da ia/.test(t))
    return { type: 'ia-gasto' };

  // ----- Lembretes ("me lembra de pagar a luz dia 10") -----
  if (/^(me )?(lembra|lembre|avisa|avise|notifica)\b/.test(t) && !/(como|quanto|o que|qual)/.test(t.split(' ').slice(0, 2).join(' '))) {
    const bill = findName(items(f), t);
    const dia = /\bdia (\d{1,2})\b/.exec(t);
    return {
      type: 'lembrete',
      bill: bill ? { id: bill.id, name: bill.name, due: bill.due || null } : null,
      due: dia ? Number(dia[1]) : null,
      salario: /salario|vale|pagamento/.test(t)
    };
  }

  // ----- Salário: vale (dia 15) e pagamento (dia 30) sempre separados -----
  if (/(sobra|sobrar|sobrou|resta|fica|livre)\b.*\b(do |no |com o |depois do )?vale\b|\bvale\b.*\b(sobra|sobrar|resta|fica)\b/.test(t))
    return { type: 'sobra-metade', half: 15 };
  if (/(sobra|sobrar|sobrou|resta|fica|livre)\b.*\b(do |no |com o |depois do )?(pagamento|salario)\b|\b(pagamento|salario)\b.*\b(sobra|sobrar|resta)\b/.test(t))
    return { type: 'sobra-metade', half: 30 };
  if (/(vale|salario) e (o )?(pagamento|salario)|separado|cada (data|metade|parte)/.test(t) && /(sobra|quanto|entra)/.test(t))
    return { type: 'sobra-metade', half: 'ambos' };
  const salVal =
    /^(o )?(meu )?(salario|pagamento)( liquido)? (agora )?(e|eh|vai ser|ficou|passou (a ser|para|pra)|subiu (para|pra)|mudou (para|pra)|caiu (para|pra)|de|esta|ta|virou)( de)? (r\$ ?)?(\d[\d.,]*)/.exec(
      t
    );
  if (salVal && !/\b(dia|cai no|cai dia)\b/.test(t.replace(/caiu (para|pra)/, ''))) return { type: 'salario-valor', net: numbersIn(text).slice(-1)[0] };
  const valeVal =
    /^(o )?(meu )?vale (agora )?(e|eh|vai ser|ficou|passou (a ser|para|pra)|subiu (para|pra)|mudou (para|pra)|de|esta|ta|virou)( de)? (r\$ ?)?(\d[\d.,]*)/.exec(
      t
    );
  if (valeVal && !/\bdia\b/.test(t)) return { type: 'vale-valor', vale: numbersIn(text).slice(-1)[0] };
  if (/(nao (tenho|recebo) (mais )?vale|sem vale|tira o vale|acabou o vale)/.test(t)) return { type: 'vale-valor', vale: 0 };

  // ----- Conta corrente -----
  const ajuste =
    /(ajusta|ajustar|ajuste|corrige|corrigir|acerta|acertar|arruma|arrumar|bate|bater|iguala|igualar) (o )?saldo( da conta)?( corrente)? (para|pra|com|em|=)/.test(
      t
    ) ||
    /(meu )?saldo (no banco|do banco|real|de verdade|certo|correto|no app deveria ser) (e|eh|esta|ta|da|deu|ficou|=)/.test(t) ||
    /^(no banco|na conta do banco) (eu )?(tenho|tem|esta|ta)/.test(t);
  if (ajuste && nums.length) return { type: 'ajuste-saldo', target: nums[nums.length - 1] };

  const gastoAlvo = /(?:gasto|lancamento|compra)(?: d[aeo]s?| n[ao]s?| com)?\s+([a-z0-9 ]+?)(?:\s+(?:para|pra|de|por|=)\s+\d|$)/.exec(t);
  if (
    /^(corrige|corrigir|arruma|arrumar|muda|mudar|altera|alterar|troca|trocar|edita|editar|conserta|consertar)\b.*\b(gasto|lancamento|compra)\b/.test(t) &&
    nums.length
  )
    return { type: 'gasto-editar', query: cleanQuery(gastoAlvo?.[1]), amount: nums[nums.length - 1] };
  if (/^(apaga|apagar|exclui|excluir|remove|remover|deleta|deletar|cancela|cancelar|desfaz o|tira)\b.*\b(gasto|lancamento)\b/.test(t))
    return { type: 'gasto-apagar', query: /ultimo|ultima/.test(t) && !gastoAlvo?.[1]?.trim() ? '' : cleanQuery(gastoAlvo?.[1]) };

  if (/(quanto|qto) (a |minha )?conta( corrente)? (rendeu|rende|ta rendendo|esta rendendo)|(a )?conta( corrente)? rendeu|rendimento da conta/.test(t))
    return { type: 'conta-rendeu' };
  if (/^(quanto|qto) (ja )?(entrou|recebi|caiu|ganhei)\b/.test(t) && !tickerIn(t, f) && !/provento|dividendo|ferias|isent|informe|declar/.test(t))
    return { type: 'entrou-periodo', period: parsePeriod(t, today) || { from: `${today.slice(0, 7)}-01`, to: today, label: 'neste mês' } };
  const saldoDia =
    /(saldo|quanto (vou ter|terei|vai ter|vai ficar|fica|tenho|sobra))( na conta)? (do|no|para o|pro|em|no dia|ate o|ate dia|dia)\s*(dia )?(\d{1,2})\b(?!\s*(anos?|meses|mes)\b)/.exec(
      t
    );
  if (saldoDia) return { type: 'saldo-dia', day: Number(saldoDia[6]) };
  if (/(importa|importar|importe|subir|sobe|carrega|carregar) (o )?(extrato|ofx|csv)/.test(t))
    return { type: 'abrir-explicando', tab: 'conta', kind: 'importar' };

  // ----- Gastos (perguntas) -----
  if (/^(quanto|qto|o que|com o que|onde) (eu )?(ja )?(gastei|gasto|saiu|torrei|paguei)\b/.test(t) && !/(mais|menos) (do )?que/.test(t)) {
    const q =
      /(?:com|no|na|nos|nas|de|em) (?!(?:hoje|ontem|anteontem|este|esse|neste|nesse|esta|essa|nesta|nessa|semana|mes|ano|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|20\d\d|ultimos)\b)([a-z0-9 ]+?)(?= (?:hoje|ontem|anteontem|este|esse|neste|nesse|esta|essa|nesta|nessa|na semana|no mes|em|de|desde|nos ultimos)\b|$)/.exec(
        t
      );
    return {
      type: 'gastos-periodo',
      period: parsePeriod(t, today) || { from: `${today.slice(0, 7)}-01`, to: today, label: 'neste mês', month: today.slice(0, 7) },
      query: cleanQuery(q?.[1])
    };
  }
  if (
    /(gastei|gastando|gasto|gastos) (mais|menos) (do )?que (o |no )?mes (passado|anterior)|comparad[oa] (ao|com o) mes (passado|anterior)|(mais|menos) que (o )?mes passado/.test(
      t
    )
  )
    return { type: 'comparar-mes' };
  if (
    /(quanto|qto|total) (eu )?(pago|gasto|tenho|sao|e|da)? ?(de |das |em )?contas? fixas|contas fixas (somam|dao|sao)|quais (sao )?(as |minhas )?contas fixas/.test(
      t
    )
  )
    return { type: 'contas-fixas' };
  if (/(maior|mais cara|mais alta) (conta|despesa)|conta mais (cara|alta)/.test(t)) return { type: 'maior-conta' };
  if (
    /(parcela|parcelas|parcelamento|parcelad)/.test(t) &&
    /(falta|faltam|acaba|termina|quando|quantas|quais|restam|resta|tenho)/.test(t) &&
    !/(antecip|quitar)/.test(t)
  ) {
    const bill = findName(items(f), t);
    return { type: 'parcelas', name: bill?.name || null };
  }
  if (
    /(estourei|estourou|passei do|passou do|acima do|dentro do) (o )?orcamento|orcamento (estourou|do mes|de |da |do |por categoria)|qual (e )?(o |meu )?orcamento|como (esta|ta) (o |meu )?orcamento/.test(
      t
    )
  ) {
    const cat = /orcamento (?:de|da|do|com) ([a-z ]+)$/.exec(t)?.[1] || null;
    return { type: 'orcamento', cat };
  }
  if (
    /(onde|como|em que|no que|o que) (eu )?(posso|da pra|da para|consigo|devo|dava pra) (economizar|cortar|reduzir|gastar menos)|economizar|cortar gastos|reduzir (os )?gastos|gastar menos/.test(
      t
    ) &&
    !/(vale a pena|compensa)/.test(t)
  )
    return { type: 'economizar' };

  // ----- Gastos mensais (ações) -----
  const parc = /\b(?:em|de|por) (\d{1,3}) ?(?:x|vezes|parcelas|meses)\b|\b(\d{1,3}) ?x\b/.exec(t);
  if (
    parc &&
    /\b(comprei|compra|comprar|gastei|paguei|parcelei|parcelar|parcelado|parcelada|financiei|dividi|passei no cartao|vou pagar|adiciona|adicionar|cria|criar|nova|novo|lanca|lancar|coloca|bota)\b/.test(
      t
    ) &&
    !pergunta
  ) {
    const n = Number(parc[1] || parc[2]);
    const valores = nums.filter(v => v !== n);
    const de = /\b(\d+) ?x de (r\$ ?)?(\d[\d.,]*)/.exec(t);
    const parcela = de ? numbersIn(de[0]).slice(-1)[0] : null;
    const total = parcela ? null : valores[0] || null;
    return { type: 'conta-nova', tipo: 'parcelada', parcels: n, total, parcela, name: billName(text, 'parcelada'), due: dueIn(t), half: halfIn(t) };
  }
  if (
    /^(adiciona|adicionar|adicione|cria|criar|crie|nova|novo|inclui|incluir|inclua|cadastra|cadastrar|coloca|colocar|bota|botar|poe|lanca|lancar|anota|anotar)\b.*\b(conta|despesa|boleto|mensalidade|assinatura)\b/.test(
      t
    ) ||
    /^(nova|novo) (conta|despesa)/.test(t)
  ) {
    const tipo = /\b(fixa|fixo|todo mes|todos os meses|mensal|mensalidade|assinatura|sempre)\b/.test(t) ? 'fixa' : 'unica';
    return {
      type: 'conta-nova',
      tipo,
      total: nums.filter(v => v !== dueIn(t))[0] || null,
      name: billName(text, tipo),
      due: dueIn(t),
      half: halfIn(t),
      mes: parseMonthWord(t, today)
    };
  }

  const bill = findName(items(f), t);
  if (bill) {
    const ref = { id: bill.id, name: bill.name };
    if (/(vence|vencimento|vencer|venc)\b/.test(t) && /\bdia (\d{1,2})\b/.test(t) && !pergunta)
      return { type: 'conta-vencimento', bill: ref, due: Number(/\bdia (\d{1,2})\b/.exec(t)[1]) };
    if (/^(desmarca|desmarcar|desmarque|nao paguei|ainda nao paguei|tira o pago|tira (o )?(check|visto)|despaga)/.test(t))
      return { type: 'conta-desmarcar', bill: ref };
    if (/^(tira|tirar|remove|remover|apaga|apagar|exclui|excluir|cancelei|cancela|cancelar|deleta|deletar|nao tenho mais|acabou)\b/.test(t))
      return { type: 'conta-remover', bill: ref, sempre: !/(so|somente|apenas) (este|esse|neste|nesse) mes/.test(t) };
    const valor =
      /(veio|vai vir|ficou|subiu (para|pra)|desceu (para|pra)|baixou (para|pra)|mudou (para|pra)|custou|deu|chegou|esta|ta|agora e|e de)\s*(de )?(r\$ ?)?\d/.test(
        t
      ) || /^(muda|mudar|altera|alterar|ajusta|ajustar|coloca|colocar|poe|bota|troca|trocar|corrige|corrigir)\b/.test(t);
    if (valor && nums.length && !/%/.test(t) && !pergunta)
      return {
        type: 'conta-valor',
        bill: ref,
        value: nums[nums.length - 1],
        sempre: /(todo mes|todos os meses|sempre|daqui (pra|para) frente|a partir de agora)/.test(t)
      };
  }
  if (/^(duplica|duplicar|duplique|copia|copiar|copie|repete|repetir|replica|replicar|leva|levar|passa|passar)\b.*\b(mes|contas|planilha|gastos)\b/.test(t)) {
    const para = parseMonthWord(t.replace(/(do|de) mes passado/, ''), today) || null;
    return { type: 'duplicar-mes', from: /(do|de) mes passado|(do|de) mes anterior/.test(t) ? 'anterior' : 'atual', to: para };
  }

  // ----- Mês de férias -----
  if (/\bferias\b/.test(t)) {
    if (/(quanto|qto|qual) (eu )?(vou |vai )?(receber|recebo|vem|cai|entra|e o valor|valor)|valor das ferias/.test(t))
      return { type: 'ferias-info', kind: 'valor' };
    if (
      /(quanto|qto) (eu )?(preciso|tenho que|devo|vou ter que)? ?(separar|guardar|reservar)|separar (para|pra) (as |o mes de )?ferias|mes descoberto|buraco/.test(
        t
      )
    )
      return { type: 'ferias-info', kind: 'separar' };
    const mes = parseMonthWord(t, today);
    const vender = /vend(er|o|i|endo) (os )?10 dias|abono/.test(t);
    const adiant = /adiant(ar|o|ando|amento) (o |a )?(1a |primeira )?(parcela do )?13|decimo terceiro|13o/.test(t);
    if (mes && /(vou tirar|tiro|marca|marcar|minhas ferias|ferias (em|de|no|comecam|sao|vao ser)|tirar ferias|entro de ferias|saio de ferias)/.test(t))
      return { type: 'ferias-marcar', month: mes, vender, adiant13: adiant, dias: diasIn(t) };
    if (/(tira|desmarca|remove|cancela|cancelei|nao vou mais tirar)/.test(t)) return { type: 'ferias-remover', month: mes };
    if (vender || adiant) return { type: 'ferias-marcar', month: mes, vender, adiant13: adiant, dias: diasIn(t), soOpcoes: true };
    if (pergunta) return { type: 'ferias-info', kind: 'quando' };
  }

  // ----- FIIs e ações -----
  const ativo = tickerIn(t, f);
  const tickerNovo = /\b([a-z]{4}\d{1,2})\b/.exec(t)?.[1];
  const op = /^(comprei|compra|comprar|compre|vendi|venda|vender|venda de|vende|vendo)\b/.exec(t);
  if (op && /\b(cotas?|acoes|acao|papeis|papel)\b|\b[a-z]{4}\d{1,2}\b/.test(t) && (ativo || tickerNovo) && !pergunta) {
    const qtd =
      /(\d+(?:[.,]\d+)?)\s*(cotas?|acoes|acao|papeis|papel)?\s*(de |do |da )?\b[a-z]{4}\d{1,2}\b/.exec(t) ||
      /(\d+(?:[.,]\d+)?)\s*(cotas?|acoes|papeis)/.exec(t);
    const quantity = qtd ? Number(qtd[1].replace(',', '.')) : null;
    const preco = /\b(a|por|de|cada uma (a|por)|cada a|preco de|pagando)\s+(r\$ ?)?(\d[\d.,]*)( cada)?/.exec(t.replace(/\b[a-z]{4}\d{1,2}\b/g, ' '));
    const total = /(total|no total|tudo) (de |por )?(r\$ ?)?(\d[\d.,]*)/.exec(t);
    return {
      type: /^vend/.test(op[1]) ? 'venda-cotas' : 'compra-cotas',
      stockId: ativo?.id || null,
      ticker: (ativo?.ticker || tickerNovo || '').toUpperCase(),
      quantity,
      price: preco ? numbersIn(preco[0]).slice(-1)[0] : null,
      total: total ? numbersIn(total[0]).slice(-1)[0] : null
    };
  }
  if (/^(cadastra|cadastrar|adiciona|adicionar|inclui|incluir|cria|criar|coloca|colocar|segue|seguir|acompanha|acompanhar)\b/.test(t) && (tickerNovo || ativo))
    return {
      type: 'ativo-novo',
      ticker: (ativo?.ticker || tickerNovo).toUpperCase(),
      tipo: /\bfii\b|fundo/.test(t) || /11$/.test(ativo?.ticker || tickerNovo) ? 'fii' : 'acao'
    };
  if (/\b(dy|dividend yield|yield|yoc|yield on cost)\b/.test(t)) return { type: 'dy', stockId: ativo?.id || null };
  if (/quantas cotas (eu )?(preciso|para|pra|de)|cotas (para|pra) (ganhar|receber|ter)/.test(t))
    return { type: 'cotas-para-renda', stockId: ativo?.id || null, target: nums.filter(v => v > 0).slice(-1)[0] || null };
  if (ativo && (pergunta || /\b(cotas|preco medio|cotacao|lucro|prejuizo)\b/.test(t))) {
    const aspect =
      /quando|que mes|meses|paga|pagamento|data com/.test(t) && !/quanto (paga|pagou|rende)/.test(t)
        ? 'meses'
        : /preco medio|\bpm\b|paguei em media|media/.test(t)
          ? 'pm'
          : /cotacao|quanto (esta|ta|vale|custa)|preco (hoje|atual|de hoje)|valendo/.test(t)
            ? 'cotacao'
            : /lucro|prejuizo|ganhando|perdendo|resultado|valoriz|desvaloriz|positivo|negativo/.test(t)
              ? 'resultado'
              : 'tudo';
    return { type: 'ativo-info', stockId: ativo.id, aspect };
  }
  if (/(lucro|prejuizo|ganhando|perdendo|resultado|no positivo|no negativo|no vermelho|no verde)/.test(t) && /\b(fiis?|acoes|fundos|bolsa|ativos)\b/.test(t))
    return { type: 'ativos-resultado' };

  // ----- Investimentos -----
  const bk = findName(buckets(f), t);
  const taxaFrase =
    /\btaxa\b/.test(t) && /\b(para|pra|em|=|agora|mudou|subiu|caiu|virou)\b/.test(t) && /\d/.test(t) && !pergunta
      ? true
      : bk && /\b(esta|ta|rende|rendendo|paga|pagando|passou a render|agora rende)\b (a |em )?\d[\d.,]*\s*(%|por cento)/.test(t) && !pergunta;
  if (taxaFrase && bk && bk.kind !== 'stocks') {
    const v = numbersIn(text.replace(/%/g, ' % '))
      .filter(x => x > 0)
      .slice(-1)[0];
    return { type: 'taxa-bucket', bucketId: bk.id, value: v, cdi: /\bcdi\b/.test(t) };
  }
  const confere = /(confer|confira|bate|bater|no banco|extrato)/.test(t) && bk && nums.length && !pergunta;
  if (confere) return { type: 'conferir-registrar', bucketId: bk.id, bank: nums[nums.length - 1] };
  if (/^(arquiva|arquivar|arquive|esconde|esconder)\b/.test(t) && bk) return { type: 'bucket-arquivar', bucketId: bk.id };
  if (/^(cria|criar|crie|adiciona|adicionar|novo|nova|abre|abrir|abri)\b.*\b(bucket|investimento|caixinha|cofrinho novo|aplicacao)\b/.test(t) && !bk)
    return { type: 'abrir-explicando', tab: 'investimentos', kind: 'bucket-novo' };
  if (
    /(qual|quais|que) (investimento|bucket|aplicacao|caixinha)s? (rende|rendem|paga|pagam|esta rendendo|ta rendendo) mais|o que (mais )?rende mais|ranking|melhor rendimento|rende mais/.test(
      t
    ) &&
    !/(tesouro ou|cdb ou|lci ou| ou )/.test(t)
  )
    return { type: 'ranking-rendimento' };
  if (
    bk &&
    bk.kind !== 'stocks' &&
    (pergunta || /\b(saldo|taxa|rendimento)\b/.test(t)) &&
    /(quanto|saldo|tem|tenho|rend|taxa|juros|como (esta|ta)|qual)/.test(t) &&
    !/(resgat|sacar|saque|liquido|imposto|bate|banco|conferi|falta aportar|aportar)/.test(t) &&
    !/\b(ou|vs|versus)\b/.test(t)
  )
    return {
      type: 'bucket-info',
      bucketId: bk.id,
      aspect: /taxa|juros|quanto (rende|paga)\b|rende (por|ao) (mes|ano)/.test(t) ? 'taxa' : /rend/.test(t) ? 'rendimento' : 'tudo'
    };
  if (
    /^(quanto|qto) (eu )?(ja )?(rendi|ganhei de rendimento|ganhei de juros|os investimentos renderam|a carteira rendeu|rendeu)\b|quanto (rendeu|renderam) (sozinho|sozinhos|de juros)|rendeu sozinho/.test(
      t
    ) &&
    !tickerIn(t, f) &&
    !/\b(liquido|real|acima da inflacao|imposto)\b/.test(t)
  )
    return { type: 'rendeu-periodo', period: parsePeriod(t, today), sozinho: /sozinho|desde o (comeco|inicio)|total/.test(t) };
  if (/(quanto|qto) (eu )?(tenho|ha|tem) (em |de )?dolar|(meus )?dolares|saldo em dolar/.test(t)) return { type: 'dolar-saldo' };

  // ----- Patrimônio no mês, saques, aportes por período -----
  if (
    /(patrimonio|carteira|investimentos?|dinheiro investido) (subiu|cresceu|aumentou|caiu|variou|mudou|diminuiu|evoluiu)( quanto)? (este|neste|esse|nesse|no|em|do) mes|quanto (o patrimonio|a carteira|o investido) (subiu|cresceu|caiu|variou) (este|neste|esse|no) mes|variacao do patrimonio/.test(
      t
    )
  )
    return { type: 'patrimonio-mes' };
  if (
    /(saques?|retiradas?|resgates?) (por|de cada) categoria|quanto (eu )?(ja )?(saquei|resgatei|retirei|tirei dos investimentos|tirei dos buckets)|o que (eu )?(saquei|resgatei|tirei)|para onde foram os saques/.test(
      t
    )
  )
    return {
      type: 'saques-resumo',
      period: parsePeriod(t, today) || { from: `${today.slice(0, 7)}-01`, to: today, label: 'neste mês', month: today.slice(0, 7) }
    };
  if (
    /(quanto|qto|o que) (eu )?(ja )?aportei|total aportado|aportes (do|deste|desse|de|em|no) (ano|20\d\d|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|mes passado)/.test(
      t
    )
  ) {
    const p = parsePeriod(t, today);
    if (p && !(p.month === today.slice(0, 7) && !p.year)) return { type: 'aportes-periodo', period: p };
  }
  if (/(quantos|qtos) meses (seguidos|em sequencia|sem parar|consecutivos)|sequencia de aportes|meses seguidos/.test(t)) return { type: 'sequencia' };
  if (/(mes mais forte|melhor mes|mes que mais aportei|maior aporte do ano|mes com mais aporte)/.test(t)) return { type: 'mes-forte' };
  if (/(proximo marco|qual (e )?o proximo marco|marcos (que )?(eu )?(bati|atingi|alcancei|conquistei)|quais marcos|marcos do patrimonio)/.test(t))
    return { type: 'marcos' };

  // ----- Plano de aporte -----
  const divide = /(divide|dividir|divida|reparte|distribui|distribuir|separa|separar) (os |o |r\$ ?)?(\d[\d.,]*)/.exec(t);
  if (divide && /(plano|percent|buckets|investimentos|carteira|%)/.test(t)) return { type: 'divisao-plano', amount: numbersIn(divide[0]).slice(-1)[0] };
  if (
    /(quanto vai (para|pra) cada|divisao do plano|como (fica|esta|ta) (a )?divisao|qual (a )?divisao|quanto (vai|cai) em cada|valores do plano|plano em reais)/.test(
      t
    )
  )
    return { type: 'divisao-plano', amount: nums[0] || null };
  if (
    /^(faz|faca|fazer|faça|lanca|lancar|registra|registrar|marca|marcar)\b.*\b(aporte|aportes) do mes\b|^aporta (o plano|tudo|o mes)|^(aportei|ja aportei) (o plano|tudo|o mes todo)|aporta(r)? o plano( do mes)?( inteiro)?$/.test(
      t
    )
  )
    return { type: 'aporte-mes' };
  if (/^(desfaz|desfazer|desfaca|apaga|apagar|cancela|cancelar|tira|tirar|remove|remover)\b.*\baporte\b/.test(t)) {
    if (bk) return { type: 'aporte-desfazer', bucketId: bk.id };
  }
  const colchao = /colchao|(deixar|deixo|manter|mantenho|guardar) (na|em) conta|minimo na conta/.test(t);
  if (colchao && nums.length && /(muda|mudar|coloca|colocar|deixa|deixar|quero|ajusta|ajustar|poe|bota|para|pra|define|definir)/.test(t) && !pergunta) {
    const v = nums[nums.length - 1];
    return /%/.test(text) ? { type: 'colchao-mudar', keepPct: v } : { type: 'colchao-mudar', keepMin: v };
  }
  if (colchao) return { type: 'colchao' };

  // ----- Metas -----
  if (/renda passiva/.test(t) && /\b(meta|objetivo|quero|muda|mudar|coloca|define|definir|ajusta|para|pra)\b/.test(t) && nums.length && !pergunta)
    return { type: 'meta-renda', target: nums[nums.length - 1], label: /(cobrir|pagar) (a |o |as |os |minha |meu )?([a-z ]+)$/.exec(t)?.[3] || '' };
  const metaNova = /^(cria|criar|crie|nova|novo|adiciona|adicionar|quero|coloca|colocar|poe|bota|define|definir|registra|registrar)\b.*\bmeta\b/.test(t);
  if (metaNova && nums.length) {
    const nomeMeta = /\b(?:para|pra|de|da|do) ([a-z ]{3,30})$/.exec(
      t
        .replace(/\d[\d.,]*\s*(mil|k)?/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    );
    return { type: 'meta-nova', target: nums[nums.length - 1], name: nomeMeta ? capital(nomeMeta[1].replace(/^(uma|um|a|o|minha|meu) /, '')) : '' };
  }
  if (/^(apaga|apagar|exclui|excluir|remove|remover|tira|tirar)\b.*\bmeta\b/.test(t)) return { type: 'meta-remover', target: nums[nums.length - 1] || null };

  // ----- Análises -----
  if (/previsto (x|vs|versus|e|contra) realizado|previsto e o realizado|planejado (x|vs) (real|gasto)/.test(t)) return { type: 'previsto-realizado' };
  if (
    /^(relatorio|me (da|de|mostra) (o |um )?relatorio|resumo) (do|de|deste|desse|no|em) (ano|20\d\d|periodo)|relatorio (do|deste) ano|relatorio anual/.test(t)
  )
    return {
      type: 'relatorio',
      period: parsePeriod(t, today) || { from: `${today.slice(0, 4)}-01-01`, to: today, label: `em ${today.slice(0, 4)}`, year: Number(today.slice(0, 4)) }
    };
  if (/(exporta|exportar|baixa|baixar|gera|gerar|salva|salvar) .*(csv|planilha|excel)/.test(t))
    return { type: 'abrir-explicando', tab: /fechamento/.test(t) ? 'fechamento' : /(ir|imposto)/.test(t) ? 'ir' : 'relatorio', kind: 'csv' };
  if (/(imprime|imprimir|pdf)/.test(t)) return { type: 'abrir-explicando', tab: 'fechamento', kind: 'pdf' };
  if (/retrospectiva|como foi (o )?(meu |o )?ano|resumo do ano|meu ano em numeros|balanco do ano/.test(t))
    return { type: 'retrospectiva', year: parsePeriod(t, today)?.year || null };

  // ----- Projeção e simuladores -----
  const anos = /(?:em|daqui a|daqui|por|durante|depois de|apos) (\d{1,2}) anos?\b/.exec(t);
  const meses = /(?:em|daqui a|daqui|por|durante|depois de|apos) (\d{1,3}) meses\b/.exec(t);
  if (
    /(quanto|qto) (eu )?(vou ter|terei|teria|vai ter|vai dar|tera)|projecao|projeta|projetar|onde (eu )?(vou )?chego|quanto (vira|viraria|vai virar)/.test(t) &&
    (anos || meses || /projec|projet/.test(t))
  ) {
    const prazo = anos ? Number(anos[1]) * 12 : meses ? Number(meses[1]) : 12;
    const mensal = /(\d[\d.,]*)\s*(reais )?(por mes|ao mes|mensal|todo mes|mensais)/.exec(t);
    return { type: 'projecao', meses: prazo, mensal: mensal ? numbersIn(mensal[0])[0] : null };
  }
  if (/consignado/.test(t)) {
    const n = /(\d{1,3}) ?(x|vezes|parcelas|meses)\b/.exec(t);
    const r = /(\d+(?:[.,]\d+)?)\s*(%|por cento)/.exec(t);
    const valor = nums.filter(v => v !== Number(n?.[1]) && v !== Number(r?.[1]?.replace(',', '.'))).sort((a, b) => b - a)[0];
    if (valor) return { type: 'consignado', amount: valor, months: n ? Number(n[1]) : null, rate: r ? Number(r[1].replace(',', '.')) : null };
  }
  if (/(antecip|quitar|adiantar) .*parcela|parcelas? .*(antecip|quitar|adiantar)|vale (a pena )?antecipar|quanto (eu )?economizo antecipando/.test(t)) {
    const r = /(\d+(?:[.,]\d+)?)\s*(%|por cento)/.exec(t);
    const k = /(\d{1,2}) (ultimas )?parcelas/.exec(t);
    return { type: 'antecipar', name: findName(items(f), t)?.name || null, count: k ? Number(k[1]) : null, rate: r ? Number(r[1].replace(',', '.')) : null };
  }
  if (/(aposentar|aposentadoria|viver de renda|parar de trabalhar)/.test(t) && /(quanto|preciso|consigo|quando|da pra|da para|posso)/.test(t)) {
    const renda = /(\d[\d.,]*\s*(mil|k)?)\s*(reais )?(por mes|ao mes|mensais|de renda)/.exec(t);
    const idade = /(com|aos) (\d{2}) anos/.exec(t);
    return { type: 'aposentadoria', income: renda ? numbersIn(renda[0])[0] : null, retireAge: idade ? Number(idade[2]) : null };
  }
  const tipos = ['tesouro', 'cdb', 'lci', 'lca', 'poupanca', 'fii', 'fiis', 'acoes'].filter(x => new RegExp(`\\b${x}\\b`).test(t));
  if (
    (tipos.length >= 2 && /\b(ou|x|vs|versus|com|e)\b/.test(t) && /(rende|melhor|compar|mais|qual|vale)/.test(t)) ||
    /^compara(r)? (o |a )?(cdb|lci|lca|tesouro)/.test(t)
  ) {
    const pc = [...t.matchAll(/(cdb|lci|lca)\s*(?:de |a )?(\d+(?:[.,]\d+)?)\s*%/g)];
    const cdb = pc.find(m => m[1] === 'cdb'),
      lci = pc.find(m => m[1] !== 'cdb');
    const valor = nums.filter(v => !pc.some(m => Number(m[2].replace(',', '.')) === v)).filter(v => v >= 50)[0] || null;
    return {
      type: 'comparar-investimentos',
      amount: valor,
      months: anos ? Number(anos[1]) * 12 : meses ? Number(meses[1]) : null,
      cdbPct: cdb ? Number(cdb[2].replace(',', '.')) : null,
      lciPct: lci ? Number(lci[2].replace(',', '.')) : null
    };
  }

  // ----- Imposto de renda -----
  if (
    /(bens e direitos|rendimentos isentos|isentos|declarar|declaracao|imposto de renda|irpf|informe de rendimentos)/.test(t) &&
    !/(resgat|sacar|saque|liquido)/.test(t)
  ) {
    const yy = parsePeriod(t, today)?.year || null;
    return { type: 'ir-resumo', kind: /isent|rendimentos/.test(t) ? 'rendimentos' : /bens/.test(t) ? 'bens' : 'tudo', year: yy, bucketId: bk?.id || null };
  }

  return null;
}

// ---------- Ajudantes do leitor ----------
const capital = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
function cleanQuery(q) {
  const s = String(q || '')
    .replace(/\b(o|a|os|as|um|uma|ultimo|ultima|gasto|gastos|lancamento|meu|minha|este|esse|neste|nesse|mes|semana|ano|hoje|ontem)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length >= 2 ? s : '';
}
const dueIn = t => {
  const m = /\b(?:todo |no |vence |vencimento |vence no |pagar )?dia (\d{1,2})\b/.exec(t);
  const n = m ? Number(m[1]) : null;
  return n >= 1 && n <= 31 ? n : null;
};
const halfIn = t =>
  /\b(no|do|pelo|com o) vale\b|\bdia 15\b(?! de)/.test(t) && /\bvale\b/.test(t) ? 15 : /\b(no|do|pelo|com o) (pagamento|salario)\b/.test(t) ? 30 : null;
const diasIn = t => {
  const m = /\b(30|20|15|14|10|5) dias\b/.exec(t);
  return m && !/vend\w* (os )?10 dias/.test(t) ? Number(m[1]) : null;
};
// Nome da conta: o que vem depois de "conta (fixa) de" ou de "comprei um(a)", sem números, dias e "em 10x".
export function billName(text, tipo) {
  let s = String(text || '')
    .replace(/r\$\s*/gi, '')
    .replace(/\?|!|\./g, ' ');
  s = s.replace(/\b(em|de|por)\s+\d{1,3}\s*(x|vezes|parcelas|meses)\b/gi, ' ').replace(/\b\d{1,3}\s*x\b(\s*de\s*[\d.,]+)?/gi, ' ');
  s = s.replace(/\b(todo|no|para|pra|vence|vencimento|com vencimento)?\s*dia\s+\d{1,2}\b/gi, ' ');
  s = s.replace(/\b(no|do|pelo|com o)\s+(vale|pagamento|salário|salario)\b/gi, ' ');
  s = s.replace(/[\d.,]+\s*(reais|mil)?/gi, ' ');
  s = s.replace(
    /^\s*(adiciona|adicionar|adicione|cria|criar|crie|nova|novo|inclui|incluir|inclua|cadastra|cadastrar|coloca|colocar|bota|botar|põe|poe|lança|lanca|lançar|lancar|anota|anotar|comprei|compra|comprar|parcelei|parcelar|financiei|dividi|vou pagar|passei no cartão|passei no cartao)\b/i,
    ' '
  );
  s = s.replace(/\b(uma|um|a|o|as|os)\b\s+(conta|despesa|boleto|mensalidade|assinatura)\b/gi, ' $2 ');
  s = s.replace(/\b(conta|despesa)\s+(fixa|fixo|única|unica|parcelada|mensal)\b/gi, ' ');
  s = s.replace(/^\s*(conta|despesa|boleto)\b/i, ' ');
  s = s.replace(
    /\b(fixa|fixo|mensal|todo mês|todo mes|todos os meses|sempre|parcelada|parcelado|única|unica|no cartão|no cartao|na planilha|nos gastos)\b/gi,
    ' '
  );
  s = s.replace(/^\s*(de|da|do|uma|um|a|o)\b/i, ' ').replace(/\b(de|da|do|em|por|no|na|e|com)\s*$/i, ' ');
  s = s.replace(/^\s*(de|da|do|uma|um|a|o)\b/i, ' ').replace(/\b(de|da|do|em|por|no|na|e|com)\s*$/i, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return tipo === 'parcelada' ? 'Compra parcelada' : '';
  return capital(s.slice(0, 40));
}
