import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

// Excluir uma compra paga pela conta corrente devolve o dinheiro; "Desfazer" tira de novo.
test('desfazer a exclusão de uma compra devolve também a saída da conta corrente', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'conta');
  const download = page.waitForEvent('download');
  await page.getByRole('list').getByRole('button', { name: 'Baixar backup' }).click();
  await download;
  await page.getByRole('button', { name: 'Ativar conta corrente' }).click();
  await expect(page.getByText('Conta corrente ativada.')).toBeVisible();
  const saldo = page.locator('p', { hasText: /^Conta corrente$/ }).locator('xpath=following-sibling::p[1]');
  await expect(saldo).toHaveText('R$ 0,00');

  await goTo(page, 'acoes');
  await page.getByRole('button', { name: 'Registrar compra' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Valor pago (R$)').fill('1000');
  await form.getByLabel('O dinheiro saiu da conta corrente').check();
  await form.getByRole('button', { name: 'Registrar compra' }).click();
  await expect(saldo).toHaveText('-R$ 1.000,00');

  await page.getByRole('button', { name: 'Ver em cartões' }).click();
  await page.getByRole('button', { name: /Ver 1 operação/ }).click();
  await page.getByRole('button', { name: 'Excluir operação' }).click();
  await expect(saldo).toHaveText('R$ 0,00');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(saldo).toHaveText('-R$ 1.000,00');
  await expect(page.getByRole('button', { name: /Ver 1 operação|Ocultar 1 operação/ })).toBeVisible();
});
