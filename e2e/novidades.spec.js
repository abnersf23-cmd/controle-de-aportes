import { expect, test } from '@playwright/test';
import { startFresh } from './helpers';

// Ano Novo: o botão do tema faz o Cifra revisar as metas; dá para ocultar só a mensagem.
test('tema do Ano Novo: Cifra revisa as metas e o balão pode ser ocultado', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-28T10:00:00-03:00'));
  await startFresh(page);
  const strip = page.getByLabel('Cifra nesta tela').first();
  await strip.getByRole('button', { name: 'Revisar metas do ano' }).click();
  await expect(strip.getByText(/Revisão para o ano novo/)).toBeVisible();
  await strip.getByLabel('Fechar resposta do Cifra').click();
  await strip.getByLabel('Ocultar a mensagem do Cifra').click();
  await expect(page.getByRole('button', { name: 'Mostrar a dica do Cifra' })).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar a dica do Cifra' }).click();
  await expect(page.getByText('Feliz Ano Novo!')).toBeVisible();
});

test('balão discreto: o Cifra mostra um sinal e abre no clique', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#cifra');
  await page.getByRole('button', { name: 'Discreto' }).click();
  await page.goto('/#inicio');
  const signal = page.getByRole('button', { name: /O Cifra tem algo novo/ });
  await expect(signal).toBeVisible();
  await signal.click();
  await expect(page.getByLabel('Ocultar a mensagem do Cifra')).toBeVisible();
});

test('Cifra responde reserva e resumo do mês sem IA', async ({ page }) => {
  await startFresh(page);
  const bar = page.getByPlaceholder(/Pede pro Cifra/);
  await bar.fill('como está minha reserva?');
  await bar.press('Enter');
  await expect(page.getByText(/Termômetro da reserva|Preencha suas contas/).first()).toBeVisible();
  await bar.fill('resumo do mês');
  await bar.press('Enter');
  await expect(page.getByText(/Parcial de|Fechamento de/)).toBeVisible();
});

test('backup no Google Drive pede senha antes de escolher a pasta', async ({ page }) => {
  await startFresh(page);
  await page.goto('/#backup');
  const card = page.getByLabel('Backup na nuvem com senha');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /Escolher a pasta do Google Drive/ })).toBeDisabled();
});
