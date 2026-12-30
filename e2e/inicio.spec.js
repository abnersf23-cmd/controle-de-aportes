import { expect, test } from '@playwright/test';
import { SELIC, goTo, startFresh } from './helpers';

test('previsto x realizado divide o plano de R$ 600 pelos percentuais', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'carteira/mes');
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Previsto x realizado' }) });
  await expect(card.getByRole('row', { name: /Caixa/ })).toContainText('R$ 240,00');
  await expect(card.getByRole('row', { name: /Total/ })).toContainText('R$ 600,00');

  // Muda o plano para R$ 1.000 e confere a nova divisão.
  await card.getByRole('button', { name: 'Mudar o aporte planejado' }).click();
  await card.getByLabel('Aporte planejado por mês (R$)').fill('1000');
  await card.getByRole('button', { name: 'Salvar' }).click();
  await expect(card.getByRole('row', { name: /Caixa/ })).toContainText('R$ 400,00');
  await expect(card).toContainText('Faltam R$ 1.000,00');
});

test('avisa quando a Selic do Banco Central muda e atualiza o bucket com um clique', async ({ page }) => {
  await startFresh(page);
  // O aviso mora no sininho do topo: o contador mostra que tem aviso.
  const bell = page.getByRole('button', { name: /^Avisos: [1-9]/ });
  await expect(bell).toBeVisible();
  await bell.click();
  const notice = page.getByText('Taxa do Banco Central mudou').locator('..');
  await expect(notice).toContainText(`Tesouro Selic: 14,25% → ${SELIC}%`);
  await notice.getByRole('button', { name: 'Atualizar', exact: true }).first().click();
  await expect(page.getByText('Taxa atualizada.')).toBeVisible();
  await expect(page.getByText('Taxa do Banco Central mudou')).toBeHidden(); // nada mais para atualizar
});

test('Início limpo: olho esconde os valores e as seções lembram se estão abertas', async ({ page }) => {
  await startFresh(page);
  await expect(page.getByRole('heading', { name: 'Próximos 7 dias' })).toBeVisible();
  await page.getByRole('button', { name: 'Esconder valores' }).click();
  await expect(page.locator('html')).toHaveClass(/hide-values/);
  await page.getByRole('button', { name: 'Mostrar valores' }).click();
  await expect(page.locator('html')).not.toHaveClass(/hide-values/);

  const inv = page.locator('#sec-investimentos');
  await expect(inv).toHaveAttribute('aria-expanded', 'true');
  await inv.click();
  await expect(inv).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(page.locator('#sec-investimentos')).toHaveAttribute('aria-expanded', 'false');
});
