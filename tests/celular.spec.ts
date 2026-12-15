// Celular em pé (390×844, toque): só o essencial do layout estreito. O resto da suíte roda no tamanho de computador.
// Confere: cabeçalho compacto, abas alcançáveis numa faixa só, nenhuma aba com rolagem lateral da página, a rodada do
// Duelo, do Trio e do Quarteto cabendo na tela, o chaveamento, o Clássico do Adivinha e o lobby online.
import { test, expect, type Page } from '@playwright/test';
import { prepare, abrir, aba, mockApis, seedRandom, LABEL } from './helpers';

const LARGURA = 390, ALTURA = 844;
test.use({ viewport: { width: LARGURA, height: ALTURA }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

const ABAS = ['Duelo', 'Trio', 'Quarteto', 'Campeonato', 'Ranking', 'Placar', 'Personalizar', 'Catálogo', 'Autobatalha', 'Adivinha', 'Online'] as const;

/** Quanto a página passa da largura da tela (0 = sem rolagem lateral). */
const sobra = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function semRolagemLateral(page: Page, onde: string) {
  expect(await sobra(page), `rolagem lateral em ${onde}`).toBeLessThanOrEqual(1);
}
const caixa = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
/** Caixas das cartas de uma arena, já com a imagem (ou o aviso) no lugar. */
async function cartas(page: Page, arena: string, n: number) {
  await expect(page.locator(`${arena} .card`)).toHaveCount(n);
  await expect(page.locator(`${arena} .card .img`, { hasText: 'carregando' })).toHaveCount(0);
  return page.locator(`${arena} .card`).evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
}

test.describe('celular', () => {
  test('cabeçalho compacto: título curto e franquias numa linha que abre', async ({ page }) => {
    await prepare(page);
    await abrir(page);
    await expect(page.locator('h1')).toHaveText('Quem Você Prefere');
    const status = page.locator('#status');
    const fechado = (await status.boundingBox())!;
    expect(fechado.height).toBeLessThan(30);
    // o cabeçalho inteiro (título, franquias e abas) ocupa pouco da tela
    const nav = await caixa(page, 'nav');
    expect(nav.y + nav.height).toBeLessThan(140);
    await semRolagemLateral(page, 'cabeçalho fechado');

    const mais = page.locator('.frs-mais');
    await expect(mais).toHaveAttribute('aria-expanded', 'false');
    const botao = (await mais.boundingBox())!;
    expect(Math.min(botao.width, botao.height)).toBeGreaterThanOrEqual(40);
    await mais.tap();
    await expect(mais).toHaveAttribute('aria-expanded', 'true');
    // aberta: todas as franquias dentro da tela, em várias linhas
    expect((await status.boundingBox())!.height).toBeGreaterThan(fechado.height * 2);
    const itens = page.locator('#status .st-fr');
    await expect(itens).toHaveCount(Object.keys(LABEL).length);
    for (const r of await itens.evaluateAll(els => els.map(e => e.getBoundingClientRect().right))) expect(r).toBeLessThanOrEqual(LARGURA);
    await semRolagemLateral(page, 'cabeçalho aberto');
    await mais.tap();
    await expect(mais).toHaveAttribute('aria-expanded', 'false');
  });

  test('abas numa faixa só: todas alcançáveis, a aberta fica à vista e nenhuma aba dá rolagem lateral', async ({ page }) => {
    await prepare(page);
    await abrir(page);
    // uma linha só
    const tops = await page.locator('nav button').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    for (const nome of ABAS) {
      await aba(page, nome);
      const on = page.locator('nav button.on');
      await expect(on).toHaveText(nome);
      const nav = await caixa(page, 'nav'), b = (await on.boundingBox())!;
      expect(b.x, `${nome} à vista`).toBeGreaterThanOrEqual(nav.x - 1);
      expect(b.x + b.width, `${nome} à vista`).toBeLessThanOrEqual(nav.x + nav.width + 1);
      expect(b.height, 'alvo de toque').toBeGreaterThanOrEqual(40);
      // a Autobatalha tem os testes dela (tests/autobatalha*.spec.ts)
      if (nome !== 'Autobatalha') await semRolagemLateral(page, nome);
    }
  });

  test('Duelo, Trio e Quarteto: a rodada cabe na primeira tela', async ({ page }) => {
    await prepare(page);
    await abrir(page);
    const duelo = await cartas(page, '#duelRow', 2);
    expect(duelo[0]!.y).toBe(duelo[1]!.y);
    expect((await caixa(page, '#duel .spin')).y + (await caixa(page, '#duel .spin')).height).toBeLessThan(ALTURA);

    await aba(page, 'Trio');
    const trio = await cartas(page, '#trioRow', 3);
    // as três lado a lado, dentro da tela
    expect(new Set(trio.map(c => Math.round(c.y))).size).toBe(1);
    for (const c of trio) { expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x + c.w).toBeLessThanOrEqual(LARGURA); expect(c.w).toBeGreaterThan(100); }
    expect((await caixa(page, '#trio .spin')).y + (await caixa(page, '#trio .spin')).height).toBeLessThan(ALTURA);

    await aba(page, 'Quarteto');
    const quarteto = await cartas(page, '#quartetRow', 4);
    // grade 2×2, com as quatro cartas inteiras na primeira tela
    expect(Math.round(quarteto[0]!.y)).toBe(Math.round(quarteto[1]!.y));
    expect(Math.round(quarteto[2]!.y)).toBe(Math.round(quarteto[3]!.y));
    expect(quarteto[2]!.y).toBeGreaterThan(quarteto[0]!.y);
    for (const c of quarteto) expect(c.y + c.h).toBeLessThan(ALTURA);
    await semRolagemLateral(page, 'Quarteto');
  });

  test('Campeonato: a configuração some na partida e o chaveamento rola dentro do painel', async ({ page }) => {
    await prepare(page);
    await abrir(page);
    await aba(page, 'Campeonato');
    // os chips de franquia e os interruptores têm tamanho de toque
    for (const sel of ['#cupFr .fr-toggle', '#cupSize', '#cupStart']) expect((await caixa(page, sel)).height, sel).toBeGreaterThanOrEqual(40);
    await page.selectOption('#cupSize', '16');
    await page.locator('#cupStart').tap();
    await expect(page.locator('#cupPlay')).toBeVisible();
    await expect(page.locator('#cupSetup')).toBeHidden();
    await cartas(page, '#cupRow', 2);
    await semRolagemLateral(page, 'Campeonato em andamento');
    const rol = page.locator('#cupLogBody');
    expect(await rol.evaluate(e => e.scrollWidth > e.clientWidth)).toBe(true);
    // decide a primeira rodada: o confronto da vez (2ª coluna) vem pra área visível do chaveamento
    for (let i = 0; i < 8; i++) await page.locator('#cupRow .card').first().tap();
    await expect(page.locator('#cupRound')).toHaveText('Quartas de final');
    await expect.poll(async () => {
      const a = (await page.locator('#cupLogBody .match.now').boundingBox())!, o = (await rol.boundingBox())!;
      return a.x >= o.x - 1 && a.x + a.width <= o.x + o.width + 1;
    }).toBe(true);
    await semRolagemLateral(page, 'Campeonato nas quartas');
  });

  test('Adivinha Clássico: cada chute mostra todas as pistas sem rolar de lado', async ({ page }) => {
    await prepare(page, { adivinha: true });
    await abrir(page, './?aba=adivinha');
    await page.locator('#advGrupos [data-grupo="pokemon"]').tap();
    await page.locator('#advRodada button[data-n="livre"]').tap();
    await page.locator('#advSubmodo button[data-n="classico"]').tap();
    // o segmentado dos submodos fica numa linha só
    const subs = await page.locator('#advSubmodo button').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(subs).size).toBe(1);
    const campo = page.locator('#advChute');
    await campo.fill('a');
    await expect(page.locator('#advChuteLista li').first()).toBeVisible();
    await campo.press('Enter');
    const linha = page.locator('#advTabela tbody tr').first();
    await expect(linha).toBeVisible();
    const pistas = linha.locator('td.adv-c');
    await expect(pistas).toHaveCount(9);
    // cada pista leva o nome da coluna e fica inteira dentro da tela
    expect(await pistas.evaluateAll(els => els.map(e => (e as HTMLElement).dataset.rotulo))).toEqual(['Tipo 1', 'Tipo 2', 'Geração', 'Estágio', 'Cor', 'Forma', 'Habitat', 'Altura', 'Peso']);
    for (const r of await pistas.evaluateAll(els => els.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.right]; }))) {
      expect(r[0]).toBeGreaterThanOrEqual(0);
      expect(r[1]).toBeLessThanOrEqual(LARGURA);
    }
    expect(await page.locator('.adv-tabela-wrap').evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await semRolagemLateral(page, 'Adivinha Clássico');
  });

  test('Catálogo e Online: lista, entrada e lobby sem rolagem lateral', async ({ page }) => {
    await mockApis(page, { semBase: true });
    await seedRandom(page, 7);
    await abrir(page, './?transporte=local&jogador=1');
    await aba(page, 'Catálogo');
    await expect(page.locator('#catList .cat-row').first()).toBeVisible();
    await semRolagemLateral(page, 'Catálogo com a lista');
    for (const b of await page.locator('#catFr .cat-fr').evaluateAll(els => els.map(e => e.getBoundingClientRect().height))) expect(b).toBeGreaterThanOrEqual(40);

    await aba(page, 'Online');
    await semRolagemLateral(page, 'Online, entrada');
    await page.locator('#onName').fill('Ana');
    await page.locator('#onCreate').tap();
    await expect(page.locator('#onLobby')).toBeVisible();
    for (const m of ['duel', 'trio', 'quartet', 'cup', 'draft', 'rank', 'adivinha']) {
      await page.locator(`#onLobby [data-modo="${m}"]`).tap();
      await expect(page.locator(`#onLobby [data-modo="${m}"]`)).toHaveClass(/\bon\b/);
      await semRolagemLateral(page, `lobby online, ${m}`);
    }
    // o "Começar" fica preso embaixo, à vista
    const comecar = await caixa(page, '#onStart');
    expect(comecar.y + comecar.height).toBeLessThanOrEqual(ALTURA);
    expect(comecar.height).toBeGreaterThanOrEqual(40);
  });
});
