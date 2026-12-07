import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

// Fluxo da conta corrente: ativar (depois do backup), gasto rápido, "aportei" e conta paga saindo da conta.
test('conta corrente: ativar, gasto rápido, aporte e conta paga em partes saem da conta', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'conta');
  const ativar = page.getByRole('button', { name: 'Ativar conta corrente' });
  await expect(ativar).toBeDisabled(); // só libera depois do backup
  const download = page.waitForEvent('download');
  await page.getByRole('list').getByRole('button', { name: 'Baixar backup' }).click();
  await download;
  await ativar.click();
  await expect(page.getByText('Conta corrente ativada.')).toBeVisible();

  // Gasto rápido (fica no Início)
  await goTo(page, 'inicio');
  const rapido = page.getByRole('form', { name: 'Gasto rápido' });
  await rapido.getByLabel('O que foi').fill('Sorvete');
  await rapido.getByLabel('Valor em reais').fill('18');
  await rapido.getByRole('button', { name: 'Lançar gasto' }).click();
  await expect(page.getByText('Sorvete: R$ 18,00 saiu da conta corrente.')).toBeVisible();

  // "Aportei" no Tesouro Selic tira o dinheiro da conta
  await goTo(page, 'carteira/mes');
  await page.getByLabel('Quanto sobrou esse mês').fill('1000');
  await page.getByLabel('Quanto sobrou esse mês').press('Enter');
  await expect(page.getByText('fica na conta')).toBeVisible(); // a parte da conta não vira aporte
  await page.getByRole('button', { name: 'aportei' }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Confirmar/ })
    .click();

  // Conta da planilha paga em duas partes
  await goTo(page, 'gastos');
  await page.getByRole('button', { name: 'Ver como planilha' }).click();
  await page.getByRole('button', { name: 'Adicionar linha' }).click();
  const row = page
    .getByRole('row')
    .filter({ has: page.getByPlaceholder('Ex.: Internet') })
    .last();
  await row.getByPlaceholder('Ex.: Internet').fill('Luz');
  await row.getByPlaceholder('Ex.: Internet').blur();
  await row.getByPlaceholder('0,00').nth(1).fill('200');
  await row.getByPlaceholder('0,00').nth(1).blur();
  await row.getByLabel('Dia do vencimento de Luz').fill('10');
  await row.getByLabel('Dia do vencimento de Luz').blur();
  await row
    .getByRole('button', { name: /parcial/i })
    .last()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Quanto você pagou agora').fill('50');
  await dialog.getByRole('button', { name: 'Pagar R$ 50,00' }).click();
  await expect(page.getByText('R$ 50,00 pagos de "Luz".')).toBeVisible();

  await goTo(page, 'conta');
  const extrato = page.locator('section', { has: page.getByRole('heading', { name: 'Extrato' }) });
  await expect(extrato).toContainText('Sorvete');
  await expect(extrato).toContainText('Aporte em Tesouro Selic');
  await expect(extrato).toContainText('Luz');
});
