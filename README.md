# Controle de Aportes

[![Testes](https://github.com/abnersf23-cmd/controle-de-aportes/actions/workflows/testes.yml/badge.svg)](https://github.com/abnersf23-cmd/controle-de-aportes/actions/workflows/testes.yml)

Aplicativo web para organizar **aportes mensais, investimentos e gastos pessoais**, funcionando
**100% no navegador e offline**: os dados ficam no próprio computador (IndexedDB), sem login e
sem servidor na nuvem.

Nasceu como um protótipo no Base44 (plataforma no-code) e foi **reescrito do zero em React** para
ter controle total do código, dos dados e dos cálculos.

![Tela inicial](docs/screenshots/inicio.png)

> Todos os valores das imagens são **fictícios**, gerados só para demonstração
> (arquivo [`exemplo/carteira-ficticia.json`](exemplo/carteira-ficticia.json)).

## O problema

Todo mês sobra um valor do salário e ele precisa ser dividido entre reserva de emergência,
Tesouro, dólar e renda variável, cada um com uma porcentagem. Fazer isso em planilha dava trabalho
e não mostrava quanto cada parte realmente rendeu. O app responde a três perguntas:

1. **Quanto sobrou este mês e para onde vai cada real?**
2. **Quanto eu tenho hoje, considerando os juros de cada investimento?**
3. **Quando chego na minha meta?**

## Funcionalidades

| Aba | O que faz |
|---|---|
| **Início** | Três abas para não misturar tudo: **Este mês** (quanto sobrou e para onde vai, assistente de aporte, previsto x realizado, saldo até o fim do mês, avisos de orçamento e de Selic/CDI novos), **Carteira** (patrimônio, onde está o dinheiro comparado com o plano e **patrimônio líquido**: investimentos menos dívidas) e **Metas** (meta de patrimônio e reserva de emergência) |
| **Página de cada bucket** | Abre ao clicar no bucket em **Carteira** (não fica no menu lateral). Saldo, aportado, rendimento, aporte do mês previsto x realizado, curva de evolução e lançamentos. Lá ficam aporte avulso, saque, taxa, cotação e edição. O aporte do mês é feito no Início, em *Quanto sobrou esse mês?* → **aportei** |
| **FIIs e Ações** | Abre ao clicar em FIIs e Ações na **Carteira**. Compra e venda, preço médio, cotação automática (Yahoo Finance), **dividend yield** dos últimos 12 meses e sobre o preço pago (*yield on cost*), renda mensal estimada e calendário de dividendos |
| **Saques e gastos** | Histórico com filtro, gráfico por categoria e exportação CSV |
| **Gastos mensais** | Planilha por quinzena (dia 15 e dia 30) com "duplicar mês" para até 12 meses contas fixas (📌) que se repetem sozinhas, parcelas com fim, categorias com gráfico, **orçamento por categoria** (aviso a 80% e ao passar do limite), um único **resumo do mês** (sobra, % da renda em contas, dia 15 x dia 30) e marcação de contas pagas |
| **Relatório** | Lançamentos por dia, semana ou mês, evolução do patrimônio e CSV |
| **Fechamento do mês** | Resumo do mês comparado com o anterior: entradas, contas e sobra, gastos por categoria contra o orçamento, aportes previsto x realizado, saques e variação do patrimônio. Botão **Imprimir / PDF** |
| **Projeção** | Simulação de 1 a 10 anos a partir do patrimônio atual, **descontando a inflação** (IPCA do Banco Central) e **metas de R$ 10 mil, 100 mil, 500 mil e 1 milhão** |
| **Simuladores** | **Antecipar parcelas** (juros economizados antecipando ou quitando, e se vale mais antecipar ou investir), **consignado** (parcela, CET, IOF e margem do salário), **aposentadoria** (quanto juntar com a regra dos 4%) e **onde investir** (Tesouro x CDB x LCI x FIIs x ações já sem o IR). Cada um pede só 2 ou 3 coisas e responde numa frase; o resto fica em *Ajustar detalhes* |
| **Gerenciar ativos** | Buckets, taxas (CDI, Selic, Fed, personalizada), bucket protegido e rebalanceamento automático para 100% |
| **Backup** | Exportar/restaurar `.json` (dados **e configurações**), **backup com senha** (AES-256) e backup automático diário numa pasta escolhida |

**Sliders e animações:** os simuladores e a Projeção têm controles deslizantes (arraste para explorar, ou digite o número exato). As telas entram em cascata, os valores "contam" até o número novo e as barras enchem ao aparecer. Quem ativa *reduzir movimento* no sistema não vê as animações.

**Busca rápida:** `Ctrl + K` (ou o botão *Buscar* no menu) abre uma busca por aba, conta, ativo ou simulador. O menu lateral é agrupado em *Dia a dia*, *Análises* e *Ajustes*.

Também tem tema claro/escuro, layout responsivo (menu lateral no computador, barra inferior no
celular), confirmação antes de excluir e botão "Desfazer".

<table>
  <tr>
    <td><img src="docs/screenshots/acoes.png" alt="FIIs e Ações"></td>
    <td><img src="docs/screenshots/gastos.png" alt="Gastos mensais"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/relatorio.png" alt="Relatório"></td>
    <td><img src="docs/screenshots/projecao.png" alt="Projeção"></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/mobile-inicio.png" alt="Versão celular" width="260"></p>

## Tecnologias

| Camada | Escolha | Por quê |
|---|---|---|
| Interface | **React 18** + **Vite** | Componentes reaproveitáveis e servidor de desenvolvimento rápido |
| Estilo | **Tailwind CSS** | Tema claro/escuro com variáveis CSS (*design tokens*) |
| Dados | **IndexedDB** via **Dexie** | Banco que já vem no navegador: funciona offline e os dados não saem do computador |
| Reatividade | `dexie-react-hooks` (`useLiveQuery`) | A tela atualiza sozinha quando o banco muda |
| Gráficos | **Recharts** | Linha e área com estilo único em `charts/theme.js`; composição da carteira em rosca com o total no meio |
| Ícones | **lucide-react** | |
| Testes | **Vitest** + `fake-indexeddb` | Testa cálculos e banco sem abrir navegador |
| Testes de interface | **Playwright** | Abre o app no Chromium e testa os fluxos como um usuário |
| App desktop | **Electron** + **electron-builder** | Mesmo app React numa janela própria, com instalador `.exe` para Windows |
| Qualidade | **ESLint** + **Prettier** | O ESLint acha erros comuns (variável sem uso, hook no lugar errado); o Prettier deixa a formatação igual em todo arquivo |

## Como rodar

Pré-requisito: [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
git clone https://github.com/abnersf23-cmd/controle-de-aportes.git
cd controle-de-aportes
npm install
npm run dev        # abre http://127.0.0.1:5173
```

No Windows também dá para dar dois cliques em `abrir-app.bat`.

**Quer ver o app com dados?** Na tela de boas-vindas, clique em *Importar meus dados* e escolha
[`exemplo/carteira-ficticia.json`](exemplo/carteira-ficticia.json). Ou clique em *Começar do zero*.

Outros comandos:

```bash
npm test           # testes automáticos
npm run test:e2e   # testes de interface (Playwright)
npm run lint       # ESLint
npm run format     # formata o código com o Prettier
npm run build      # versão de produção em dist/
```

### App desktop (Windows)

O mesmo app também roda como programa de Windows, com ícone na área de trabalho e sem precisar
do terminal aberto.

```bash
npm run desktop    # gera o dist/ e abre o app numa janela do Electron
npm run dist:win   # gera o instalador em release/Controle-de-Aportes-Setup-<versão>.exe
```

O instalador também é gerado pelo GitHub Actions: aba **Actions** > **Instalador Windows** >
**Run workflow**, e o `.exe` aparece em *Artifacts* no fim da execução.

> **Os dados não passam sozinhos do navegador para o app desktop.** Cada um tem o seu IndexedDB.
> Para migrar: no navegador, aba Backup > *Exportar*; no app desktop, *Importar meus dados*.
> No app desktop os dados ficam em `%APPDATA%\Controle de Aportes` e **não** são apagados ao desinstalar.

## Decisões técnicas

**Dados só no navegador (local-first).** Como são dados financeiros pessoais, a decisão foi não ter
servidor: não há senha para vazar nem banco na nuvem para proteger. O custo é que limpar os dados
do navegador apaga tudo, por isso existe a aba Backup, com backup automático via
[File System Access API](https://developer.mozilla.org/docs/Web/API/File_System_API) (Chrome/Edge)
e lembrete após 7 dias sem backup nos outros navegadores.

**Cálculos em funções puras.** Toda a matemática está em [`src/lib/finance.js`](src/lib/finance.js),
sem React e sem banco: recebe dados, devolve números. Isso permite testar cada fórmula isoladamente.
Os principais cálculos:

- **Juros compostos diários** com histórico de taxas: quando a taxa muda, o passado continua com a
  taxa antiga. A taxa é anual efetiva: por dia útil o saldo cresce `(1 + taxa)^(1/252)`
  (CDI, Selic, Tesouro, CDB; fim de semana e feriado nacional não rendem) e, em buckets em dias
  corridos (padrão do dólar), `(1 + taxa)^(1/365)` por dia. Aporte feito em dia não útil só começa a
  render no próximo dia útil, e saque feito em dia não útil não leva rendimento. Cada bucket escolhe
  em "Quando rende". "% do CDI" aplica o percentual sobre o CDI de cada dia (121% de 13,65% = 16,74% a.a.).
- **Bucket em dólar:** cada aporte é convertido pela cotação do dia, rende em US$, e o app separa o
  rendimento do ativo da variação cambial.
- **Preço médio** de ações e FIIs considerando compras e vendas.
- **Rebalanceamento:** ao criar ou excluir um bucket, as porcentagens dos outros são ajustadas para
  a soma continuar 100%, sem mexer no bucket "protegido".

**Datas no fuso local.** O protótipo original usava `toISOString()` (UTC). No Brasil (UTC−3), depois
das 21h o app achava que já era o dia seguinte e, no último dia do mês, registrava o aporte no mês
errado. A versão nova trata datas como texto `AAAA-MM-DD` no fuso local, com testes específicos em
[`src/lib/dates.test.js`](src/lib/dates.test.js).

**Proxy para cotações.** O navegador bloqueia chamadas diretas ao Yahoo Finance (regra de
[CORS](https://developer.mozilla.org/docs/Web/HTTP/CORS)). O servidor do Vite faz a chamada no lugar
do navegador ([`vite.config.js`](vite.config.js)). Só o **ticker** (ex.: `MXRF11`) sai do computador,
nunca valores. Sem internet, o app usa as últimas cotações salvas.

**Proxy no app desktop.** No instalador não existe servidor do Vite. Quem faz o papel do proxy é o
processo principal do Electron ([`electron/main.js`](electron/main.js)): o app é servido num endereço
próprio (`app://controle-aportes/`) e, quando a tela pede `/api/bcb/...`, o processo principal busca
na internet e devolve a resposta. As rotas ficam num arquivo só, [`electron/proxyRoutes.js`](electron/proxyRoutes.js),
usado pelo Vite e pelo Electron, e só três destinos são aceitos. A janela roda com `contextIsolation`,
`sandbox` e sem `nodeIntegration`: a página não tem acesso ao Node nem a arquivos do computador.

**Taxas do Banco Central.** Selic (série 432), CDI (4389) e IPCA 12 meses (13522) vêm da
[API SGS](https://dadosabertos.bcb.gov.br/) do Banco Central, também pelo proxy (Vite ou Electron), no máximo
uma vez a cada 12 horas. O app **não muda a taxa sozinho**: ele avisa e você confirma com um clique,
e a taxa nova entra no histórico a partir de hoje.

**Inflação na projeção.** O valor "de hoje" usa a taxa real pela equação de Fisher:
`(1 + juros) / (1 + inflação) − 1`. Com 14% de juros e 4,5% de inflação, o ganho real é 9,09%, não 9,5%.

**Backup com senha.** Usa a [Web Crypto API](https://developer.mozilla.org/docs/Web/API/Web_Crypto_API)
do navegador, sem biblioteca: PBKDF2 (SHA-256, 310 mil iterações, sal aleatório) gera a chave e
AES-GCM de 256 bits criptografa. O GCM detecta arquivo alterado ou senha errada. A senha não é
guardada em lugar nenhum ([`src/lib/crypto.js`](src/lib/crypto.js)).

**Transações no banco.** Importar backup e duplicar meses usam `db.transaction`: ou tudo é gravado,
ou nada. Um erro no meio não deixa dados pela metade.

**Segurança.** O servidor local escuta só em `127.0.0.1` (não fica acessível pela rede) e o
`.gitignore` bloqueia arquivos de dados (`dados-*.json`, `backup-*.json`) para que nunca entrem no
repositório.

## Testes

```bash
npm test
npm run test:e2e   # testes de interface (Playwright); na 1ª vez: npx playwright install chromium
```

Os testes também rodam sozinhos no GitHub Actions a cada push
([`.github/workflows/testes.yml`](.github/workflows/testes.yml)): os de lógica duas vezes (fuso UTC e
fuso de Brasília, para pegar erros de data que só aparecem em um deles), os de interface no Chromium
e um job de qualidade que roda o ESLint e confere a formatação do Prettier.

**120 testes de lógica** (Vitest) cobrindo:

- juros compostos diários e troca de taxa no meio do período;
- conversão e rendimento em dólar;
- rebalanceamento das porcentagens;
- preço médio, quantidade e dividendos;
- tempo estimado para atingir a meta;
- datas no fuso local (incluindo o horário depois das 21h);
- importação/exportação de backup (incluindo o formato antigo do Base44);
- duplicação da planilha de gastos;
- previsto x realizado, saldo projetado do mês e orçamento por categoria;
- leitura da API do Banco Central e taxa real (inflação);
- backup com senha (senha errada, arquivo alterado, senha curta);
- simulador de antecipar parcelas x investir (valor presente e IR regressivo);
- fechamento do mês (comparação com o mês anterior, aportes e patrimônio);
- nomes com acento ou maiúscula diferente ("MÃE" e "Mae" são a mesma conta);
- juros economizados ao antecipar ou quitar, consignado (Price, CET e IOF), aposentadoria e comparador de investimentos com IR;
- dividend yield por ativo, patrimônio líquido, resumo da planilha e busca rápida.

**14 testes de interface** (Playwright, em [`e2e/`](e2e)) que abrem o app e clicam como um usuário:
plano de aportes, aviso de Selic nova, orçamento estourado, simulador de parcelas, projeção com metas, fechamento do mês, backup com senha,
busca com Ctrl+K, abas do Início, antecipar parcelas (com e sem juros), aposentadoria, onde investir, patrimônio líquido e o slider do consignado.
As respostas do Banco Central e do Yahoo são simuladas, então os testes não dependem da internet.

## Estrutura do código

```
src/
  lib/          cálculos puros + testes: finance.js, debt.js, loan.js, retirement.js, compare.js, stocks.js, networth.js, sheet.js…
  db/           database.js (tabelas Dexie), backup.js, expenses.js + testes
  hooks/        useFinanceData, useExpenses, useAutoBackup (ligam banco e tela)
  services/     quotes.js (Yahoo / dólar), rates.js (Banco Central), autoBackup.js
electron/       main.js (janela + proxy do app desktop), proxyRoutes.js (rotas de internet, usadas também pelo Vite)
build/          ícone do app desktop (icon.png, gerado de icones/b-cofrinho.svg) e outras opções em icones/
  pages/        uma tela por aba
  components/   cards, formulários, gráficos (charts/), planilha de gastos (gastos/), simuladores/ e peças de interface
exemplo/        carteira fictícia para testar o app
docs/           imagens deste README
```

## Próximos passos

- [x] Versão desktop instalável (Electron)
- [x] Testes de interface (Playwright)
- [ ] Importar extrato da corretora (CSV)
- [x] Integração contínua com GitHub Actions rodando os testes a cada push

---

Feito por **Abner** como projeto de estudo em Análise e Desenvolvimento de Sistemas.
