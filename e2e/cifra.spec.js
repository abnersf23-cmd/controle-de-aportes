import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

const ativarConta = async page => {
  await goTo(page, 'conta');
  const download = page.waitForEvent('download');
  await page.getByRole('list').getByRole('button', { name: 'Baixar backup' }).click();
  await download;
  await page.getByRole('button', { name: 'Ativar conta corrente' }).click();
  await expect(page.getByText('Conta corrente ativada.')).toBeVisible();
};
const pedir = async (page, text) => {
  const input = page.getByLabel('Pergunte ou peça ao Cifra');
  await input.fill(text);
  await input.press('Enter');
};
const conversa = page => page.getByRole('region', { name: 'Cifra nesta tela' });

test('Cifra: gasto com Confirmar e Desfazer, plano de aporte e pergunta sem IA', async ({ page }) => {
  await startFresh(page);
  await ativarConta(page);
  await expect(page.getByLabel('Cifra de olho')).toBeVisible();

  // Gasto: só grava no Confirmar, e Desfazer apaga.
  await pedir(page, 'gastei 20 no uber');
  await expect(conversa(page).getByText('Gasto: Uber · R$ 20,00')).toBeVisible();
  await conversa(page).getByRole('button', { name: 'Confirmar' }).click();
  await expect(conversa(page).getByText('Uber: saiu da conta corrente.')).toBeVisible();
  await goTo(page, 'conta');
  await expect(page.getByText('Uber').first()).toBeVisible();
  await conversa(page).getByRole('button', { name: 'Desfazer' }).click();
  await expect(conversa(page).getByText('Desfeito. Ficou como antes.')).toBeVisible();

  // Plano de aporte: mostra R$ por parte e grava no Confirmar.
  await pedir(page, 'muda o plano para 1000');
  await expect(conversa(page).getByText(/Caixa 40% = R\$\s?400,00/)).toBeVisible();
  await conversa(page).getByRole('button', { name: 'Confirmar' }).click();
  await expect(conversa(page).getByText('Plano de aporte atualizado.')).toBeVisible();
  await goTo(page, 'aportes');
  await expect(page.getByText('R$ 1.000,00').first()).toBeVisible();

  // Pergunta aberta com a IA desligada: não chama nada, explica.
  let chamou = false;
  await page.route('**/__cifra/**', route => {
    chamou = true;
    return route.fulfill({ status: 500, json: {} });
  });
  await pedir(page, 'vale a pena antecipar uma parcela?');
  await expect(conversa(page).getByText(/ligue a IA em Configurações > Cifra/)).toBeVisible();
  expect(chamou).toBe(false);
});

test('Cifra: pergunta aberta usa a IA só quando ligada e soma o gasto', async ({ page }) => {
  await startFresh(page);
  await page.route('**/__cifra/status', route => route.fulfill({ json: { hasKey: true, source: 'salva', canSave: true } }));
  await page.route('**/__cifra/perguntar', async route => {
    const body = route.request().postDataJSON();
    expect(body.context).toHaveProperty('plano_de_aporte');
    expect(route.request().headers()['x-cifra']).toBe('1');
    await route.fulfill({ json: { text: 'Depende dos juros da parcela.', model: 'claude-opus-5-6', usage: { input: 3000, output: 900, usd: 0.03 } } });
  });
  await goTo(page, 'cifra');
  await expect(page.getByText('Chave da API guardada neste computador.')).toBeVisible();
  await page.getByRole('switch', { name: 'Usar IA' }).click();
  await expect(page.getByRole('switch', { name: 'Usar IA' })).toHaveAttribute('aria-checked', 'true');

  await pedir(page, 'vale a pena antecipar uma parcela?');
  await expect(conversa(page).getByText('Depende dos juros da parcela.')).toBeVisible();
  await expect(conversa(page).getByText(/análise com IA/)).toBeVisible();
  await expect(page.getByText('Perguntas com IA').locator('..')).toContainText('1');

  // Pergunta comum continua sem IA.
  await pedir(page, 'quanto vale meu patrimônio?');
  await expect(conversa(page).getByText(/Investido hoje/)).toBeVisible();
});

test('Cifra: triagem decide o que é grátis e o que vai para a IA', async ({ page }) => {
  await startFresh(page);
  let chamadas = 0;
  await page.route('**/__cifra/status', route => route.fulfill({ json: { hasKey: true, source: 'salva', canSave: true } }));
  await page.route('**/__cifra/perguntar', async route => {
    chamadas++;
    const body = route.request().postDataJSON();
    expect(body.esforco).toBe('alto');
    expect(body.focus).toContain('contas_do_mes');
    await route.fulfill({
      json: {
        text: 'Com juros de 3% ao mês, antecipar compensa.',
        usage: { input: 2000, cached: 1500, output: 400, usd: 0.02 },
        rounds: 2,
        tools: ['antecipar_ou_investir']
      }
    });
  });
  await goTo(page, 'cifra');
  await page.getByRole('switch', { name: 'Usar IA' }).click();
  await expect(page.getByRole('switch', { name: 'Usar IA' })).toHaveAttribute('aria-checked', 'true');

  // Calculadora: conta com os números da frase, sem IA.
  await pedir(page, 'quanto rende 1000 em 12 meses a 1%?');
  await expect(conversa(page).getByText(/vira R\$\s?1\.126,83/)).toBeVisible();
  await expect(conversa(page).getByText('calculadora do app · grátis')).toBeVisible();

  // Erro de digitação: o app corrige sozinho e responde sem IA, dizendo o que entendeu.
  await pedir(page, 'saldoo da contaa');
  await expect(conversa(page).getByText(/Entendi: "saldo da conta"/)).toBeVisible();

  // Pergunta curta e vaga: "Você quis dizer?", e a sugestão responde sem IA.
  await pedir(page, 'meu dinheirinho');
  await expect(conversa(page).getByText(/É alguma destas/)).toBeVisible();
  await expect(conversa(page).getByRole('button', { name: 'Perguntar à IA' })).toBeVisible();
  await conversa(page).getByRole('button', { name: 'Saldo da conta' }).click();
  await expect(conversa(page).getByText('resposta do app · grátis')).toBeVisible();

  // Análise: vai para a IA com esforço alto; repetir a mesma pergunta não gasta de novo.
  await pedir(page, 'vale a pena antecipar as parcelas do consignado?');
  await expect(conversa(page).getByText('Com juros de 3% ao mês, antecipar compensa.')).toBeVisible();
  await expect(conversa(page).getByText(/análise com IA/)).toBeVisible();
  await pedir(page, 'vale a pena antecipar as parcelas do consignado?');
  await expect(conversa(page).getByText('resposta repetida · grátis')).toBeVisible();
  expect(chamadas).toBe(1);
  await expect(page.getByText('Resolvidas sem IA').locator('..')).toContainText('3');
});

test('Cifra: avisa ao chegar no teto da IA e segue com as grátis', async ({ page }) => {
  await startFresh(page);
  await page.route('**/__cifra/status', route => route.fulfill({ json: { hasKey: true, source: 'salva', canSave: true } }));
  await page.route('**/__cifra/perguntar', route => route.fulfill({ json: { text: 'Resposta da análise.', usage: { input: 1000, output: 100, usd: 3.9 } } }));
  await goTo(page, 'cifra');
  await page.getByRole('switch', { name: 'Usar IA' }).click();
  await expect(page.getByRole('switch', { name: 'Usar IA' })).toHaveAttribute('aria-checked', 'true');

  await pedir(page, 'vale a pena antecipar as parcelas do consignado?');
  await expect(conversa(page).getByText(/Atingi o teto de US\$ 4,00/)).toBeVisible();
  // Próxima pergunta difícil: não chama a IA e explica.
  await pedir(page, 'qual a melhor estratégia para quitar dívidas?');
  await expect(conversa(page).getByText(/Não consigo mais responder perguntas difíceis/)).toBeVisible();
  // As grátis continuam.
  await pedir(page, 'quanto rende 1000 em 12 meses a 1%?');
  await expect(conversa(page).getByText('calculadora do app · grátis')).toBeVisible();
});
