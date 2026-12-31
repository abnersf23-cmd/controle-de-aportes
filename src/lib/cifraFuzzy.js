// Tolerância a erro de digitação na triagem do Cifra (sem IA).
//
// Corrige só palavras de 4+ letras que não existem no vocabulário do app e que ficam a 1 erro
// (até 5 letras) ou 2 erros (6+ letras) de uma palavra conhecida: verbos dos comandos, palavras
// das perguntas prontas e os nomes reais de buckets, contas e ativos. Troca de letras vizinhas
// conta como 1 erro ("aprotei" → "aportei"). Números por extenso viram algarismos.
// Quem chama decide o que fazer: o Cifra só usa a frase corrigida quando a original não foi
// entendida, e mostra o que entendeu antes de qualquer ação (que sempre pede Confirmar).
import { falaParaTexto } from './vozNumeros';
import { nameKey } from './text';

// Distância de Damerau-Levenshtein (versão "optimal string alignment"), com corte.
export function distancia(a, b, max = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let menor = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      menor = Math.min(menor, d[i][j]);
    }
    if (menor > max) return max + 1;
  }
  return d[a.length][b.length];
}
export const limiteErros = palavra => (palavra.length <= 5 ? 1 : 2);

// Palavras que o Cifra entende (sem acento). Os nomes do app entram por `facts`.
export const VOCABULARIO = [
  // comandos
  'aportei',
  'aporte',
  'aportar',
  'aporto',
  'aportes',
  'guardei',
  'apliquei',
  'investi',
  'coloquei',
  'botei',
  'gastei',
  'gasto',
  'gastos',
  'comprei',
  'paguei',
  'pagar',
  'quitei',
  'torrei',
  'lanca',
  'lancar',
  'anota',
  'anotar',
  'depositei',
  'deposito',
  'depositar',
  'entrou',
  'caiu',
  'recebi',
  'receber',
  'saquei',
  'sacar',
  'resgatei',
  'resgatar',
  'resgate',
  'tirei',
  'retirei',
  'transferi',
  'transferir',
  'passei',
  'mandei',
  'desfaz',
  'desfazer',
  'desfaca',
  'cancela',
  'cancelar',
  'confirma',
  'confirmo',
  'muda',
  'mudar',
  'mude',
  'coloca',
  'deixa',
  'passa',
  'altera',
  'ajusta',
  'abre',
  'abrir',
  'mostra',
  'mostrar',
  'simula',
  'simular',
  'quanto',
  'quando',
  'tenho',
  'posso',
  'falta',
  'sobra',
  'sobrou',
  // coisas do app
  'conta',
  'corrente',
  'saldo',
  'plano',
  'mensal',
  'reserva',
  'emergencia',
  'cofrinho',
  'tesouro',
  'selic',
  'prefixado',
  'dolar',
  'meta',
  'metas',
  'patrimonio',
  'investido',
  'carteira',
  'salario',
  'vale',
  'provento',
  'proventos',
  'dividendo',
  'dividendos',
  'rendimento',
  'rendeu',
  'faculdade',
  'internet',
  'aluguel',
  'mercado',
  'almoco',
  'jantar',
  'lanche',
  'uber',
  'gasolina',
  'reais',
  'centavos',
  'hoje',
  'ontem',
  'mes',
  'ajuda',
  'versao',
  'atualizar',
  'vencimentos',
  'categoria'
];
// Palavras comuns que nunca são "corrigidas" (para não virar comando sem querer).
const NAO_MEXER = new Set(
  'para pela pelo pelos como isso esse essa este esta meus minha minhas mais menos muito pouco tudo nada todo toda agora depois antes ainda sobre entre onde qual quais porque obrigado valeu bom dia tarde noite certo errado acho quero queria gostaria preciso pode podia seria hoje amanha semana dinheiro valor total'.split(
    ' '
  )
);

function vocabulario(facts = {}) {
  const extra = [...(facts.buckets || []).map(b => b.name), ...(facts.bills || []).map(b => b.name), ...(facts.stocks || []).map(s => s.ticker)]
    .flatMap(n => nameKey(n).split(/[^a-z0-9]+/))
    .filter(w => w.length >= 4);
  return [...new Set([...VOCABULARIO, ...extra])];
}

// Corrige a frase. Devolve { texto, trocas: [[errada, certa], ...] }.
export function corrigirFrase(input, facts = {}) {
  const vocab = vocabulario(facts);
  const conhecidas = new Set(vocab);
  const trocas = [];
  const base = falaParaTexto(String(input || ''));
  if (base !== String(input || '').trim()) trocas.push([String(input || '').trim(), base]);
  const texto = base.replace(/(?<![A-Za-zÀ-ÿ0-9])[A-Za-zÀ-ÿ]{4,}(?![A-Za-zÀ-ÿ0-9])/g, palavra => {
    const k = nameKey(palavra);
    if (conhecidas.has(k) || NAO_MEXER.has(k)) return palavra;
    const max = limiteErros(k);
    let melhor = null;
    let dMelhor = max + 1;
    let empate = false;
    for (const v of vocab) {
      const d = distancia(k, v, max);
      if (d < dMelhor) {
        melhor = v;
        dMelhor = d;
        empate = false;
      } else if (melhor && d === dMelhor && v.slice(0, 4) !== melhor.slice(0, 4)) empate = true;
    }
    // Empate entre palavras diferentes (não só flexões do mesmo verbo): não arrisca.
    if (!melhor || dMelhor > max || empate) return palavra;
    trocas.push([palavra, melhor]);
    return melhor;
  });
  return { texto, trocas };
}
