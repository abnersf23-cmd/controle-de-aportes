import { expect, test } from '@playwright/test';
import { startFresh } from './helpers';

// Datas comemorativas: no Natal o app ganha o pisca-pisca e a frase do dia; o aniversário
// cadastrado em Perfil passa na frente; em Aparência dá para desligar.
test('temas comemorativos: Natal, aniversário do Perfil e desligar em Aparência', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-20T10:00:00-03:00'));
  await startFresh(page);
  await expect(page.getByLabel('Tema: Natal')).toBeVisible();
  await expect(page.getByText('Feliz Natal!')).toBeVisible();

  await page.goto('/#perfil');
  await page.locator('#perfil-nome').fill('Ana');
  await page.locator('#perfil-mes').selectOption('12');
  await page.locator('#perfil-dia').selectOption('21');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByLabel('Tema: Seu aniversário')).toBeVisible();

  await page.goto('/#aparencia');
  await page.getByRole('button', { name: /Desligado/ }).click();
  await expect(page.getByLabel('Tema: Seu aniversário')).toHaveCount(0);
  await page.goto('/#inicio');
  await expect(page.getByText('Feliz Natal!')).toHaveCount(0);
});
