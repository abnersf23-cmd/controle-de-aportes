import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

test('carteira: clicar no bucket abre a página dele, sem botão de aporte no card', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'carteira/carteira');
  // O card não tem mais "Marcar aporte": o aporte do mês é feito no "Quanto sobrou esse mês?".
  await expect(page.getByRole('button', { name: /Marcar aporte/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir Caixa' }).click();
  await expect(page).toHaveURL(/#bucket\/.+/);
  await expect(page.getByRole('heading', { name: 'Caixa', level: 1 })).toBeVisible();
  await expect(page.getByText('Nenhum lançamento ainda neste bucket.')).toBeVisible();

  // Aporte avulso (botão "Aporte") feito pela página do bucket entra nos lançamentos e no saldo.
  await page.getByRole('button', { name: 'Aporte', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Valor (R$)').fill('100');
  await dialog.getByRole('button', { name: 'Lançar aporte' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('article', { hasText: 'Aporte avulso' })).toContainText('+R$ 100,00');
  await expect(page.locator('.card', { hasText: 'Total aportado' })).toContainText('R$ 100,00');

  // A aba "Visão geral" volta para Investimentos.
  await page.getByRole('button', { name: 'Visão geral' }).click();
  await expect(page).toHaveURL(/#investimentos$/);
});

test('"aportei" no Quanto sobrou registra o aporte e a página do bucket mostra feito', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'carteira/mes');
  await page.getByLabel('Quanto sobrou esse mês').fill('1000');
  await page.getByLabel('Quanto sobrou esse mês').press('Enter');
  await page.getByRole('button', { name: 'aportei' }).first().click(); // 💵 Caixa, 40%
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Confirmar/ })
    .click();
  await expect(page.getByText('Aporte de R$ 400,00 registrado em Caixa.')).toBeVisible();

  await goTo(page, 'carteira/carteira');
  const card = page.getByRole('button', { name: 'Abrir Caixa' });
  await expect(card).toContainText('Aporte do mês feito');
  await card.click();
  await expect(page.getByText('R$ 400,00 registrado', { exact: true })).toBeVisible();
  await expect(page.locator('article', { hasText: 'Aporte mensal' })).toContainText('+R$ 400,00');

  // Desmarcar pela página do bucket desfaz o aporte do mês.
  await page.getByRole('button', { name: 'Desmarcar' }).click();
  await expect(page.getByText('Aporte do mês desmarcado.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Aportes do mês/ })).toBeVisible();
});

test('desfazer o "aportei" direto no Quanto sobrou', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'carteira/mes');
  await page.getByLabel('Quanto sobrou esse mês').fill('1000');
  await page.getByLabel('Quanto sobrou esse mês').press('Enter');
  await page.getByRole('button', { name: 'aportei' }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Confirmar/ })
    .click();
  await expect(page.getByText('feito')).toBeVisible();
  await page.getByRole('button', { name: 'Desfazer aporte em Caixa' }).click();
  await expect(page.getByText('Aporte do mês desmarcado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'aportei' })).toHaveCount(3); // Caixa, Tesouro Selic, Dólar
});

test('menu lateral enxuto: FIIs e Ações e os buckets ficam dentro de Investimentos', async ({ page }) => {
  await startFresh(page);
  const menu = page.locator('aside nav');
  await expect(menu.getByRole('button', { name: 'Início' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'FIIs e Ações' })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Caixa' })).toHaveCount(0);

  await goTo(page, 'carteira/carteira');
  await page.getByRole('button', { name: /Ver ativos/ }).click();
  await expect(page).toHaveURL(/#acoes$/);
  await expect(page.getByRole('heading', { name: 'FIIs e Ações' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Investimentos' })).toHaveClass(/text-accent/); // Investimentos fica marcado
});

test('"aportei" deixa corrigir o valor e o previsto x realizado conta o valor real', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'carteira/mes');
  await page.getByLabel('Quanto sobrou esse mês').fill('1000');
  await page.getByLabel('Quanto sobrou esse mês').press('Enter');
  await page.getByRole('button', { name: 'aportei' }).first().click(); // 💵 Caixa: divisão de R$ 400
  const dialog = page.getByRole('dialog');
  const valor = dialog.getByLabel('Quanto você aportou (R$)');
  await expect(valor).toHaveValue('400');
  await valor.fill('410');
  await expect(dialog).toContainText('R$ 10,00 a mais');
  await dialog.getByRole('button', { name: 'Confirmar R$ 410,00' }).click();
  await expect(page.getByText('Aporte de R$ 410,00 registrado em Caixa.')).toBeVisible();

  // Plano padrão de R$ 600: Caixa previsto R$ 240, realizado R$ 410.
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Previsto x realizado' }) });
  await expect(card.getByRole('row', { name: /Caixa/ })).toContainText('R$ 410,00');

  // Um aporte avulso no mesmo mês também entra no realizado.
  await goTo(page, 'carteira/carteira');
  await page.getByRole('button', { name: 'Abrir Caixa' }).click();
  await page.getByRole('button', { name: 'Aporte', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Valor (R$)').fill('50');
  await page.getByRole('dialog').getByRole('button', { name: 'Lançar aporte' }).click();
  await expect(page.locator('section', { hasText: 'Aporte de' })).toContainText('R$ 460,00');
});

test('editar o bucket grava o "Quando rende" (ex.: só após 30 dias parado)', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'gerenciar');
  const row = page.locator('article, li, div.card', { hasText: 'Caixa' }).last();
  await row.getByRole('button', { name: 'Editar' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Quando rende').selectOption('cycle30');
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Bucket atualizado.')).toBeVisible();

  await page.reload();
  await page.locator('article, li, div.card', { hasText: 'Caixa' }).last().getByRole('button', { name: 'Editar' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Quando rende')).toHaveValue('cycle30');
});
