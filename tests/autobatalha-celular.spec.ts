// Autobatalha no celular, com toque: em pé (390×844) e deitado (844×390). A suíte roda no computador; este spec troca
// o tamanho e liga o toque só aqui (test.use) e cobre o essencial: a partida cabe na tela sem rolagem lateral, compra
// por toque, toque longo abre a dica sem comprar, mover por toque (seleciona a peça e toca no destino), dica completa
// pela barra da seleção (abre e fecha), vender pela barra, menu, painel em tela cheia e a luta.
import { test, expect, type Locator, type Page } from '@playwright/test';
import { prepare, abrir, aba } from './helpers';

const CONFIG = { relogio: false, segundos: 35, velocidade: 4, dificuldade: 'facil', volume: 0 };
const TELAS = [
  { nome: 'em pé', tela: 'pe', viewport: { width: 390, height: 844 } },
  { nome: 'deitado', tela: 'deitado', viewport: { width: 844, height: 390 } },
] as const;

/** a página não rola de lado */
async function semRolagemLateral(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}

/** o elemento aparece inteiro dentro da janela */
async function dentroDaJanela(page: Page, el: Locator) {
  await expect(el).toBeVisible();
  const b = (await el.boundingBox())!;
  const v = page.viewportSize()!;
  const quem = String(el);
  expect(b.x, `${quem}: passa da esquerda`).toBeGreaterThanOrEqual(-1);
  expect(b.y, `${quem}: passa de cima`).toBeGreaterThanOrEqual(-1);
  expect(b.x + b.width, `${quem}: passa da direita`).toBeLessThanOrEqual(v.width + 1);
  expect(b.y + b.height, `${quem}: passa de baixo`).toBeLessThanOrEqual(v.height + 1);
}

/** dedo parado em cima do elemento (o Playwright só tem o toque curto: o longo vai pelo protocolo do Chromium) */
async function toqueLongo(page: Page, el: Locator, ms = 700) {
  const b = (await el.boundingBox())!;
  const ponto = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ponto] });
  await page.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

for (const t of TELAS) {
  test.describe(`Autobatalha no celular ${t.nome}`, () => {
    test.use({ viewport: t.viewport, hasTouch: true, isMobile: true });

    test('partida por toque: compra, move, dica, vende e luta, tudo dentro da tela', async ({ page }) => {
      await prepare(page, { storage: { 'pdx-autobatalha-config': CONFIG } });
      await abrir(page);
      await aba(page, 'Autobatalha');
      await expect(page.locator('#abNova')).toBeEnabled({ timeout: 15000 });
      await expect(page.locator('section#autobatalha')).toHaveAttribute('data-tela', t.tela);
      await semRolagemLateral(page);
      await page.locator('#abNova').tap();

      const noTab = page.locator('#abTabuleiro .ab-peca');
      const noBanco = page.locator('#abBanco .ab-peca');
      const dica = page.locator('#abDica');
      const selecao = page.locator('#abSelecao');
      const lojaBtn = page.locator('#abLojaBtn');
      await expect(noTab).toHaveCount(1);
      await expect(page.locator('#abOuro')).toHaveText('1');
      // a partida cabe na janela: topo, tabuleiro, banco e loja (deitado ela é uma gaveta, aberta no planejamento)
      await semRolagemLateral(page);
      for (const sel of ['#abTopo', '#abPronto', '#abMenuBtn', '#abTabuleiro', '#abBanco', '#abLoja', '#abCartas']) await dentroDaJanela(page, page.locator(sel));
      await expect(page.locator('#abCartas .ab-carta[data-campeao]')).toHaveCount(7);

      // toque longo numa carta: a dica completa abre e nada é comprado; o × fecha
      const carta = page.locator('#abCartas .ab-carta[data-custo="1"]:not([data-campeao^="jojo:"])').first();
      await carta.scrollIntoViewIfNeeded();
      await toqueLongo(page, carta);
      await expect(dica).toHaveClass(/fixa/);
      await expect(dica).toContainText('na loja: estrela 1');
      await dentroDaJanela(page, dica);
      await expect(page.locator('#abOuro')).toHaveText('1');
      await expect(noBanco).toHaveCount(0);
      await dentroDaJanela(page, page.locator('#abDicaFechar'));
      await page.locator('#abDicaFechar').tap();
      await expect(dica).toBeHidden();

      // toque simples compra: vai pro banco
      await carta.tap();
      await expect(page.locator('#abOuro')).toHaveText('0');
      await expect(noBanco).toHaveCount(1);

      // deitado, a loja sai da frente do tabuleiro pelo botão do topo
      if (t.tela === 'deitado') {
        await expect(lojaBtn).toHaveAttribute('aria-expanded', 'true');
        await lojaBtn.tap();
        await expect(page.locator('#abLoja')).toBeHidden();
      } else await expect(lojaBtn).toHaveCount(0);

      // mover por toque: tocar na peça seleciona (a barra da seleção toma o lugar do topo), tocar no destino move
      await noTab.first().tap();
      await expect(selecao).toBeVisible();
      await expect(noTab.first()).toHaveClass(/selecionada/);
      await dentroDaJanela(page, selecao);
      await page.locator('#abBanco .ab-vaga[data-i="5"]').tap();
      await expect(noTab).toHaveCount(0);
      await expect(noBanco).toHaveCount(2);
      await expect(page.locator('#abBanco .ab-vaga[data-i="5"] .ab-peca')).toHaveCount(1);
      await expect(selecao).toHaveCount(0);
      await page.locator('#abBanco .ab-vaga[data-i="5"] .ab-peca').tap();
      await page.locator('#abTabuleiro .ab-casa[data-col="3"][data-lin="1"]').tap();
      await expect(noTab).toHaveCount(1);
      await expect(noBanco).toHaveCount(1);
      const casa = (await page.locator('#abTabuleiro .ab-casa[data-col="3"][data-lin="1"]').boundingBox())!;
      const peca = (await noTab.first().locator('.ab-foto').boundingBox())!;
      expect(Math.abs(peca.x + peca.width / 2 - (casa.x + casa.width / 2))).toBeLessThan(3);
      expect(Math.abs(peca.y + peca.height / 2 - (casa.y + casa.height / 2))).toBeLessThan(3);

      // tocar em outra peça com uma selecionada: as duas trocam de lugar
      const doBanco = (await noBanco.first().getAttribute('data-uid'))!;
      await noTab.first().tap();
      await noBanco.first().tap();
      await expect(noTab.first()).toHaveAttribute('data-uid', doBanco);
      await expect(noTab).toHaveCount(1);
      await expect(noBanco).toHaveCount(1);

      // dica completa pela barra da seleção: abre com os atributos, fecha no × e a peça continua selecionada
      await noTab.first().tap();
      await page.locator('#abSelDetalhes').tap();
      await expect(dica).toHaveClass(/fixa/);
      await expect(dica.locator('.ab-d-at')).toContainText('Alcance');
      await dentroDaJanela(page, dica);
      await page.locator('#abDicaFechar').tap();
      await expect(dica).toBeHidden();
      await expect(selecao).toBeVisible();
      await page.locator('#abSelCancelar').tap();
      await expect(selecao).toHaveCount(0);

      // vender pela barra da seleção
      await noBanco.first().tap();
      await page.locator('#abSelVender').tap();
      await expect(noBanco).toHaveCount(0);
      await expect(page.locator('#abOuro')).toHaveText('1');
      await expect(selecao).toHaveCount(0);

      // menu do topo: Informações em tela cheia, com o fechar à vista
      await page.locator('#abMenuBtn').tap();
      await dentroDaJanela(page, page.locator('#abMenu'));
      await page.locator('#abInfoBtn').tap();
      const info = page.locator('#abInfo');
      await dentroDaJanela(page, info);
      expect((await info.boundingBox())!.width).toBeGreaterThanOrEqual(t.viewport.width - 1);
      await dentroDaJanela(page, page.locator('#abInfoFechar'));
      await page.locator('#abInfoFechar').tap();
      await expect(info).toHaveCount(0);

      // gaveta de jogadores: os 8, com o fechar
      await page.locator('#abJogBtn').tap();
      await expect(page.locator('#abJogadores .ab-jog .nm').first()).toBeVisible();
      await expect(page.locator('#abJogadores .ab-jog')).toHaveCount(8);
      await page.locator('#abJogFechar').tap();
      await expect(page.locator('#abJogFechar')).toBeHidden();

      // luta: o tabuleiro inteiro e os botões do topo dentro da janela; tocar num lutador abre a dica
      await page.locator('#abPronto').tap();
      await expect(page.locator('#abLuta')).toBeVisible();
      await expect(page.locator('#abClash')).toContainText('VS');
      for (const sel of ['#abTopo', '#abLuta', '#abPular', '#abMenuBtn']) await dentroDaJanela(page, page.locator(sel));
      await semRolagemLateral(page);
      await page.locator('#abPular').tap();
      await expect(page.locator('#abPlacar')).toBeVisible();
      await dentroDaJanela(page, page.locator('#abPlacar'));
      await expect(page.locator('#abRodada')).toHaveAttribute('data-rodada', '1-2', { timeout: 10000 });
      await expect(page.locator('#abPronto')).toBeVisible();
      await semRolagemLateral(page);
    });
  });
}
