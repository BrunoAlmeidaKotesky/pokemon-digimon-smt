// Aba Bolinhas: a Corrida de bolinhas, o Pilote a bolinha e o Empurra-empurra neste aparelho, sem criar sala.
import { test, expect, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';

test.use({ reducedMotion: 'reduce' });

/** Sem WebGL: a cena 3D tem o teste dela (online-bolinhas-cena.spec.ts); aqui o que se testa é a partida. */
async function abrir(page: Page) {
  await mockApis(page.context());
  await page.addInitScript(() => {
    const g = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, t: string, o?: unknown) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, o?: unknown) {
      return t.startsWith('webgl') ? null : g.call(this, t, o);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await seedRandom(page.context(), 7);
  await page.goto('./?aba=bolinhas');
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
}
async function pistaCurta(page: Page, pre: string) {
  await page.locator(`#${pre}Corridas`).fill('1');
  await page.locator(`#${pre}Tamanho [data-n="curta"]`).click();
  await page.locator(`#${pre}Dificuldade [data-n="facil"]`).click();
}

test('corrida com duas pessoas na mesma tela: a vez passa na escolha e no palpite', async ({ page }) => {
  await abrir(page);
  await pistaCurta(page, 'onCor');
  // sem sala não tem relógio
  await expect(page.locator('#onCorTempo')).toHaveCount(0);
  await page.locator('#bolPessoas').fill('2');
  await page.getByLabel('Nome do jogador 1').fill('Ana');
  await page.getByLabel('Nome do jogador 2').fill('Beto');
  await page.locator('#bolComecar').click();
  for (const [i, nome] of ['Ana', 'Beto'].entries()) {
    await expect(page.locator('#onCorJanelaT')).toHaveText(`${nome}: escolha até 2 personagens`);
    await expect(page.locator('#onCorMarcados')).toHaveText('Ninguém ainda.');
    await page.locator('#onCorGrade [data-nome]').nth(i).click();
    await page.locator('#onCorPronto').click();
  }
  for (const nome of ['Ana', 'Beto']) {
    await expect(page.locator('#onCorPalpitar h2')).toHaveText(`${nome}, quem chega no pódio?`);
    await expect(page.locator('#onCorConfirmar')).toBeDisabled();
    for (const l of [0, 1, 2]) await page.locator('#onCorBolinhas button').nth(l).click();
    await page.locator('#onCorConfirmar').click();
  }
  await expect(page.locator('#onCor')).toHaveAttribute('data-passo', 'correr');
  await expect(page.locator('#onCorMeu')).toContainText('Ana:');
  await expect(page.locator('#onCorMeu')).toContainText('Beto:');
  await page.locator('#onCorPularResultado').click();
  await expect(page.locator('#onCorPalpites li')).toHaveCount(2);
  await expect(page.locator('#onCorOrdem li')).toHaveCount(6);
  await page.locator('#onCorSeguir').click();
  await expect(page.locator('#onFxPlacar li')).toHaveCount(2);
  await page.locator('#bolDeNovo').click();
  await expect(page.locator('#onCorJanelaT')).toHaveText('Ana: escolha até 2 personagens');
  await page.locator('#onCorFechar').click();
  await page.locator('#bolSair').click();
  // a configuração fica guardada
  await page.reload();
  await expect(page.locator('#bolPessoas')).toHaveValue('2');
  await expect(page.getByLabel('Nome do jogador 1')).toHaveValue('Ana');
});

test('pilotada contra o computador: escolher, desistir e o resultado', async ({ page }) => {
  await abrir(page);
  await page.locator('#bolConfig [data-modo="pilotos"]').click();
  await pistaCurta(page, 'onPil');
  await page.locator('#bolRivais').fill('3');
  await page.locator('#bolNivel [data-n="veloz"]').click();
  await page.locator('#bolComecar').click();
  const meu = (await page.locator('#onPilGrade [data-nome]').first().getAttribute('data-nome'))!;
  await page.locator('#onPilGrade [data-nome]').first().click();
  await page.locator('#onPilPronto').click();
  await expect(page.locator('#onPil')).toHaveAttribute('data-passo', 'correr');
  await expect(page.locator('#onPilEncerrar')).toHaveText('Desistir da corrida');
  await page.locator('#onPilEncerrar').click();
  await expect(page.locator('#onPilOrdem li')).toHaveCount(4);
  await expect(page.locator('#onPilPodio li')).toHaveCount(3);
  await expect(page.locator('#onPilOrdem li.meu')).toContainText(`Você ${meu}`);
  await expect(page.locator('#onPilOrdem li.meu')).toContainText('parou em');
  await page.locator('#onPilSeguir').click();
  await expect(page.locator('#bolDeNovo')).toBeVisible();
  await page.locator('#bolSair').click();
  await expect(page.locator('#bolConfig')).toBeVisible();
});

test('Empurra-empurra contra o computador: escolher, desistir e o resultado', async ({ page }) => {
  await abrir(page);
  await page.locator('#bolConfig [data-modo="empurra"]').click();
  await page.locator('#onEmpRodadas').fill('1');
  await page.locator('#onEmpCpus').fill('4');
  await page.locator('#onEmpNivel [data-n="bravo"]').click();
  await page.locator('#bolComecar').click();
  const meu = (await page.locator('#onEmpGrade [data-nome]').first().getAttribute('data-nome'))!;
  await page.locator('#onEmpGrade [data-nome]').first().click();
  await page.locator('#onEmpPronto').click();
  await expect(page.locator('#onEmp')).toHaveAttribute('data-passo', 'jogar');
  await expect(page.locator('#onEmpDePe')).toHaveText('5 de 5 de pé');
  await expect(page.locator('#onEmpEncerrar')).toHaveText('Desistir da rodada');
  await page.locator('#onEmpEncerrar').click();
  await expect(page.locator('#onEmpOrdem li')).toHaveCount(5);
  await expect(page.locator('#onEmpOrdem li.meu')).toContainText(`Você ${meu}`);
  await page.locator('#onEmpSeguir').click();
  await expect(page.locator('#onFxPlacar li')).toHaveCount(5);
  await page.locator('#bolDeNovo').click();
  await expect(page.locator('#onEmpJanela')).toBeVisible();
  await page.locator('#onEmpFechar').click();
  await page.locator('#bolSair').click();
  await page.reload();
  await expect(page.locator('#bolConfig [data-modo="empurra"]')).toHaveClass(/on/);
  await expect(page.locator('#onEmpCpus')).toHaveValue('4');
});
