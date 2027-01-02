// A cena 3D das bolinhas de verdade (WebGL por software, numa tela pequena pra não pesar): monta a pista, a bolinha
// obedece ao teclado e o céu troca. As regras da sala ficam em online-corrida.spec.ts, online-pilotos.spec.ts e online-empurra.spec.ts.
import { test, expect } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';

test.use({ viewport: { width: 420, height: 520 }, launchOptions: { args: ['--enable-unsafe-swiftshader'], ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) } });

test('treino sozinho: a pista aparece, a bolinha anda e o céu troca só nesta tela', async ({ page, context }) => {
  test.setTimeout(120_000);
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(e.message));
  await mockApis(context);
  await seedRandom(context, 7);
  await page.goto('./?transporte=local&jogador=1');
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  await page.locator('nav button', { hasText: 'Online' }).click();
  await page.locator('#onName').fill('Ana');
  await page.locator('#onCreate').click();
  await page.locator('#onLobby [data-modo="pilotos"]').click();
  await page.locator('#onPilTamanho [data-n="curta"]').click();
  await page.locator('#onPilDificuldade [data-n="facil"]').click();
  await page.locator('#onStart').click();
  await page.locator('#onPilGrade [data-nome]').first().click();
  await page.locator('#onPilPronto').click();
  const palco = page.locator('.bol-palco');
  await expect(palco).toHaveAttribute('data-pronto', '', { timeout: 40_000 });
  await expect(palco.locator('canvas.bol-tela')).toHaveCount(1);
  await page.keyboard.down('ArrowUp');
  const falta = async () => parseInt((await palco.locator('.falta').textContent({ timeout: 30_000 })) ?? '999');
  const antes = await falta();
  await expect.poll(falta, { timeout: 40_000 }).toBeLessThan(antes - 15);
  await page.keyboard.up('ArrowUp');
  await palco.locator('[data-acao="ceu"]').click();
  await palco.locator('[data-ceu="espaco"]').click();
  await expect(palco.locator('.bol-menu')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('pdx-ceu'))).toBe('espaco');
  await palco.locator('[data-acao="tela"]').click();
  await expect(palco).toHaveClass(/cheia/);
  await page.keyboard.press('Escape');
  await expect(palco).not.toHaveClass(/cheia/);
  expect(erros).toEqual([]);
});

test('Empurra-empurra: a arena aparece e a rodada vai até o fim', async ({ page, context }) => {
  test.setTimeout(120_000);
  const erros: string[] = [];
  page.on('pageerror', e => erros.push(e.message));
  await mockApis(context);
  await seedRandom(context, 7);
  await page.goto('./?aba=bolinhas');
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  await page.locator('#bolConfig [data-modo="empurra"]').click();
  await page.locator('#onEmpCpus').fill('1');
  await page.locator('#onEmpNivel [data-n="calmo"]').click();
  await page.locator('#onEmpRitmo [data-n="calmo"]').click();
  await page.locator('#bolComecar').click();
  await page.locator('#onEmpGrade [data-nome]').first().click();
  await page.locator('#onEmpPronto').click();
  const palco = page.locator('.bol-palco');
  await expect(palco).toHaveAttribute('data-pronto', '', { timeout: 40_000 });
  await expect(palco.locator('canvas.bol-tela')).toHaveCount(1);
  const impulso = palco.locator('[data-acao="impulso"]');
  await expect(impulso).toBeVisible();
  await expect(palco).toContainText('2 de pé');
  // a rodada anda sozinha até o resultado, com a cena de verdade
  await expect(page.locator('#onEmpOrdem li')).toHaveCount(2, { timeout: 100_000 });
  expect(erros).toEqual([]);
});
