import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

// Regra "Último dia do mês" e o Cifra trocando a data do salário só num mês (dezembro de 2026 → 28/12).
test('salário no último dia do mês e o Cifra muda só dezembro para o dia 28, sem duplicar', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 26, 10, 0));
  await startFresh(page);
  await goTo(page, 'conta');
  const download = page.waitForEvent('download');
  await page.getByRole('list').getByRole('button', { name: 'Baixar backup' }).click();
  await download;
  await page.getByRole('button', { name: 'Ativar conta corrente' }).click();
  await expect(page.getByText('Conta corrente ativada.')).toBeVisible();

  await goTo(page, 'conta/salario');
  await page.getByLabel('Líquido do pagamento (R$)').fill('666.90');
  await page.getByRole('button', { name: /Último dia do mês/ }).click();
  await page.getByRole('button', { name: 'Salvar salário' }).click();
  await expect(page.getByText('Salário salvo.')).toBeVisible();
  // 31/12 não tem banco: pela regra fica 30/12 e o Cifra vai confirmar.
  await expect(page.getByText('Salário líquido · 30/12')).toBeVisible();
  await expect(page.getByText('o Cifra vai confirmar a data')).toBeVisible();

  const input = page.getByLabel('Pergunte ou peça ao Cifra');
  await input.fill('não é para entrar dia 30 somente dia 28');
  await input.press('Enter');
  const conversa = page.getByRole('region', { name: 'Cifra nesta tela' });
  await expect(conversa.getByText(/Mudo só o salário de dezembro para segunda 28\/12/)).toBeVisible();
  await conversa.getByRole('button', { name: 'Confirmar' }).click();
  await expect(conversa.getByText('Data do salário trocada só neste mês.')).toBeVisible();
  await expect(page.getByText('Salário líquido · 28/12')).toBeVisible();
  await expect(page.getByText('data só deste mês')).toBeVisible();

  // Desfazer volta para a regra.
  await conversa.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Salário líquido · 30/12')).toBeVisible();
});
