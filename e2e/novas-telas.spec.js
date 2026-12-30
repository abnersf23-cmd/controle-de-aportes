import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

// Telas novas do PR do Início limpo: Ajudante do IR, Retrospectiva, Lembretes e Conferência.
test('telas novas abrem: IR, Retrospectiva e Lembretes', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'ir');
  await expect(page.getByRole('heading', { name: /^Ajudante do IR/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bens e direitos' })).toBeVisible();

  await goTo(page, 'retrospectiva');
  await expect(page.getByRole('heading', { name: /^Retrospectiva/ })).toBeVisible();
  await expect(page.getByText('Meses seguidos aportando')).toBeVisible();

  await goTo(page, 'lembretes');
  const sw = page.getByRole('switch', { name: 'Contas um dia antes' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
});

test('aporte no Tesouro aparece no Ajudante do IR com o código 04-02', async ({ page }) => {
  await startFresh(page);
  await goTo(page, 'investimentos');
  const card = page.locator('article', { hasText: 'Tesouro Selic' });
  await card.getByRole('button', { name: 'Aporte', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Valor/).first().fill('500');
  await dialog.getByRole('button', { name: /Salvar|Lançar/ }).click();
  await goTo(page, 'ir');
  const row = page.getByRole('row', { name: /Tesouro Selic/ });
  await expect(row).toContainText('R$ 500');
  await expect(row.getByRole('combobox')).toHaveValue('04-02');
});
