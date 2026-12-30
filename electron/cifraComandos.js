// Comandos que o Cifra executa (digitados ou falados, sempre com Confirmar). A mesma lista vai
// para a ajuda do app e para as instruções da IA (cifraAI.js), que nunca sugere comando que não existe.
export const COMANDOS = [
  ['Lançar gasto da conta corrente', 'gastei 20 no uber'],
  ['Aporte avulso num bucket', 'aportei 86 no cofrinho'],
  ['Depósito na conta corrente', 'depositei 100 na conta'],
  ['Saque/resgate de um bucket', 'saquei 200 do tesouro'],
  ['Transferir entre buckets ou para a conta', 'transferi 100 do cofrinho para a conta'],
  ['Provento recebido de FII/ação', 'recebi 12,50 de MXRF11'],
  ['Marcar conta do mês como paga', 'paguei a internet'],
  ['Valor mensal do plano de aporte', 'muda o plano para 600'],
  ['% de um bucket no plano', 'muda o Tesouro para 40%'],
  ['Dia do salário (regra)', 'meu salário cai no último dia do mês'],
  ['Dia do salário só neste mês', 'este mês o salário cai dia 28'],
  ['Dia do vale', 'o vale cai dia 20'],
  ['Desfazer a última ação feita', 'desfaz'],
  ['Atualizar o app (com backup antes)', 'atualiza o app']
];
