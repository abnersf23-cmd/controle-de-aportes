import { expect, test } from '@playwright/test';
import { goTo, startFresh } from './helpers';

const shot = process.env.FERIAS_PRINTS;
const print = async (page, name) => {
  if (!shot) return;
  for (const b of await page.getByRole('button', { name: 'Fechar aviso' }).all()) await b.click({ timeout: 500 }).catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${shot}/${name}.png`, fullPage: true });
};

async function addBill(page, name, value) {
  await page.getByRole('button', { name: 'Adicionar linha' }).click();
  const row = page
    .getByRole('row')
    .filter({ has: page.getByPlaceholder('Ex.: Internet') })
    .last();
  await row.getByPlaceholder('Ex.: Internet').fill(name);
  await row.getByPlaceholder('Ex.: Internet').blur();
  await row.getByPlaceholder('0,00').nth(1).fill(String(value));
  await row.getByPlaceholder('0,00').nth(1).blur();
}

// Férias a partir de 05/04/2027, pagamento do mês anterior: abril recebe férias + vale + salário
// normais; maio e junho vêm menores, e o Cifra manda separar o valor das contas.
test('mês de férias: entradas sozinhas, salário menor no mês descoberto e quanto separar', async ({ page }) => {
  test.setTimeout(60000);
  await page.clock.setFixedTime(new Date(2027, 2, 20, 10, 0));
  await startFresh(page);
  await goTo(page, 'conta');
  const download = page.waitForEvent('download');
  await page.getByRole('list').getByRole('button', { name: 'Baixar backup' }).click();
  await download;
  await page.getByRole('button', { name: 'Ativar conta corrente' }).click();
  await expect(page.getByText('Conta corrente ativada.')).toBeVisible();

  await goTo(page, 'conta/salario');
  await page.getByLabel('Líquido do pagamento (R$)').fill('1470');
  await page.getByText('Recebo vale (adiantamento)').click();
  await page.getByLabel('Valor do vale (R$)').fill('980');
  await page.getByRole('button', { name: /Último dia do mês/ }).click();
  await page.getByRole('button', { name: /Do mês anterior/ }).click();
  await page.getByRole('button', { name: 'Salvar salário' }).click();
  await expect(page.getByText('Salário salvo.')).toBeVisible();

  await page.getByLabel('Salário na carteira (bruto, R$)').fill('2800');
  await page.getByLabel('Horário de início').fill('18:40');
  await page.getByLabel('Horário de término').fill('03:30');
  await expect(page.getByText(/Você tem adicional noturno: ≈ R\$\s?284,6/)).toBeVisible();
  await page.getByRole('button', { name: 'Salvar trabalho' }).click();
  await expect(page.getByText('Trabalho salvo.')).toBeVisible();
  await print(page, '01-salario-e-trabalho');

  await goTo(page, 'gastos');
  await page.getByRole('button', { name: 'Ver como planilha' }).click();
  await addBill(page, 'Aluguel', 850);
  await addBill(page, 'Mercado', 650);
  await addBill(page, 'Internet', 100);
  await page.getByRole('button', { name: 'Ver como lista' }).click();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(page.getByText('abril de 2027', { exact: false }).first()).toBeVisible();
  await print(page, '02-gastos-marcar');
  await page.getByLabel('Mês de férias').click();
  await expect(page.getByText(/Anotado: abril é mês de férias/)).toBeVisible();

  // Tela do mês atípico
  await expect(page.getByRole('heading', { name: /Mês de férias · abril de 2027/i })).toBeVisible();
  await page.getByLabel('Data de início').fill('2027-04-05');
  await expect(page.getByText('02/04/2027')).toBeVisible();
  await expect(page.getByText('Salário (menor):').first()).toBeVisible();
  // maio: vale 980 + salário 196 (4 dias de abril); contas 1.600 → separar 424. Junho: 980 + 1.274 ≥ 1.600.
  await expect(page.getByText('Separar para maio')).toBeVisible();
  await print(page, '03-mes-de-ferias');

  // Editar: valor real das férias vence a estimativa
  await page.getByLabel('Valor real das férias (holerite ou extrato)').fill('3100');
  await page.getByRole('button', { name: 'Usar este valor' }).click();
  await expect(page.getByText('(valor do holerite)')).toBeVisible();

  await goTo(page, 'gastos');
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(page.getByText(/Abril é mês de férias\./)).toBeVisible();
  await print(page, '04-gastos-marcado');
});
