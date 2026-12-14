import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

async function activateAccount(page) {
  await goTo(page, 'conta');
  const download = page.waitForEvent('download');
  await page.getByRole('list').getByRole('button', { name: 'Baixar backup' }).click();
  await download;
  await page.getByRole('button', { name: 'Ativar conta corrente' }).click();
  await expect(page.getByText('Conta corrente ativada.')).toBeVisible();
}

// Depósito manual e ajuste de saldo: aparecem no extrato; o ajuste fica fora do "Entrou".
test('conta corrente: depósito manual, ajuste de saldo e filtros do extrato', async ({ page }) => {
  await startFresh(page);
  await activateAccount(page);

  await page.getByRole('button', { name: 'Depósito manual' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Valor (R$)').fill('150');
  await dialog.getByLabel('De quem / descrição').fill('Pix do João');
  await dialog.getByRole('button', { name: /^Lançar depósito/ }).click();
  await expect(page.getByText('Depósito de R$ 150,00 lançado na conta.')).toBeVisible();

  await page.getByRole('button', { name: 'Ajustar saldo' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Saldo real no banco agora (R$)').fill('151,45');
  await expect(dialog).toContainText('+R$ 1,45');
  await dialog.getByRole('button', { name: 'Lançar ajuste' }).click();
  await expect(page.getByText('Saldo ajustado.')).toBeVisible();

  const extrato = page.locator('section', { has: page.getByRole('heading', { name: 'Extrato' }) });
  await expect(extrato).toContainText('Pix do João');
  await expect(extrato).toContainText('Ajuste de saldo');
  // "Entrou" conta só o depósito, não o ajuste.
  await expect(page.getByText(/Entrou em/).locator('..')).toContainText('R$ 150,00');

  await extrato.getByRole('button', { name: 'Ajustes' }).click();
  await expect(extrato).not.toContainText('Pix do João');
  await expect(extrato).toContainText('Ajuste de saldo');
  await extrato.getByRole('button', { name: 'Tudo' }).click();
  await extrato.getByLabel('Buscar no extrato').fill('joao');
  await expect(extrato).toContainText('Pix do João');
  await expect(extrato).not.toContainText('Ajuste de saldo');
});

// Aba Aportes no menu; Gastos mensais mostra só o atalho.
test('aportes: aba no menu, simulador e atalho em Gastos mensais', async ({ page }) => {
  await startFresh(page);
  await activateAccount(page);

  await goTo(page, 'gastos');
  await page.getByRole('button', { name: /Abrir Aportes/ }).click();
  await expect(page.getByRole('heading', { name: 'Aportes', level: 1 })).toBeVisible();
  await expect(page.getByText('Quanto dá para aportar este mês?')).toBeVisible();
  await expect(page.getByText(/Aportes do mês · plano/)).toBeVisible();

  await page.getByLabel('Quanto você quer usar (R$)').fill('300');
  await expect(page.getByText('Saldo da conta no fim do mês')).toBeVisible();
  await page.getByRole('button', { name: 'Usar R$ 300,00 na divisão do mês' }).click();
  await expect(page.getByText(/Aportes do mês · simulação/)).toBeVisible();
  await page.getByRole('button', { name: 'Voltar ao plano' }).click();
  await expect(page.getByText(/Aportes do mês · plano/)).toBeVisible();

  await page.getByRole('button', { name: 'Recolher' }).click();
  await expect(page.getByLabel('Quanto você quer usar (R$)')).toHaveCount(0);
});
