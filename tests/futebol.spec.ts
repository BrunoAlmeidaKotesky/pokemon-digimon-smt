// Aba Futebol: a partida neste aparelho, sem criar sala. As regras têm os testes delas (src/futebol); aqui, a tela.
import { test, expect, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';
import { rabiscar, tinta } from './online-quadro';

test.use({ reducedMotion: 'reduce' });

async function abrir(page: Page, cfg: object = {}) {
  await mockApis(page.context());
  await seedRandom(page.context(), 7);
  await page.addInitScript(c => { if (!localStorage.getItem('pdx-futebol')) localStorage.setItem('pdx-futebol', c); }, JSON.stringify(cfg));
  await page.goto('./?aba=futebol');
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
}
/** Quantas cores diferentes o campo tem: tela vazia tem uma. */
const cores = (page: Page) => page.locator('.fut-tela').evaluate((c: HTMLCanvasElement) => {
  const g = document.createElement('canvas').getContext('2d')!;
  g.canvas.width = 80; g.canvas.height = 50;
  g.drawImage(c, 0, 0, 80, 50);
  const d = g.getImageData(0, 0, 80, 50).data, s = new Set<number>();
  for (let i = 0; i < d.length; i += 4) s.add(((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4));
  return s.size;
});

test('monta os times, troca o goleiro, entra em campo, pausa e sai', async ({ page }) => {
  await abrir(page);
  await expect(page.locator('#futBarra')).toContainText('5 contra 5');
  await page.locator('#futNMenos').click();
  await expect(page.locator('#futBarra')).toContainText('4 contra 4');
  await page.locator('#futEscalar').click();
  const time = page.locator('.fut-time[data-time="0"]'), nomes = time.locator('.nm b');
  await expect(nomes).toHaveCount(4);
  await expect(time.locator('.fut-notas').first()).toContainText('VEL');
  const antes = await nomes.allTextContents();
  await time.locator('li button').nth(0).click();
  await time.locator('li button').nth(2).click();
  await expect(nomes).toHaveText([antes[2]!, antes[1]!, antes[0]!, antes[3]!]);
  await page.locator('#futJogar').click();
  await expect(page.locator('.fut-tela')).toBeVisible();
  await expect.poll(() => cores(page)).toBeGreaterThan(12);
  // o cabeçalho sai da frente durante o jogo
  await expect(page.locator('nav')).toBeHidden();
  await page.keyboard.press('KeyP');
  await expect(page.locator('#futPausa')).toBeVisible();
  await page.locator('#futContinuar').click();
  await expect(page.locator('#futPausa')).toHaveCount(0);
  await page.locator('[data-acao="pausa"]').click();
  await page.locator('#futSair').click();
  await expect(page.locator('#futConfig')).toBeVisible();
});

test('time pronto e personagem escolhido aparecem na escalação, e a escolha fica guardada', async ({ page }) => {
  await abrir(page);
  await page.locator('#futBase1').selectOption('gelo');
  await page.locator('#futEscolher0').click();
  const item = page.locator('#futEscGrade [data-nome]').first(), nome = (await item.getAttribute('data-nome'))!;
  await item.click();
  await page.locator('#futEscPronto').click();
  await expect(page.locator('#futEscolher0')).toHaveText('Escolhidos: 1 de 5');
  await page.reload();
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  await expect(page.locator('#futEscolher0')).toHaveText('Escolhidos: 1 de 5');
  await expect(page.locator('#futBase1')).toHaveValue('gelo');
  await page.locator('#futEscalar').click();
  await expect(page.locator('.fut-time[data-time="0"] .nm b').first()).toHaveText(nome);
  await expect(page.locator('.fut-time[data-time="1"] .nm b')).toContainText(['Jack Frost']);
});

test('bandeira do time: desenha na escalação, fica guardada, dá pra mexer de novo e tirar', async ({ page }) => {
  await abrir(page);
  await page.locator('#futEscalar').click();
  const bandeiras = page.locator('.fut-bandeira');
  await expect(bandeiras).toHaveCount(0);
  await page.locator('#futDesenhar1').click();
  await expect(page.locator('#futBandeira h3')).toHaveText('Bandeira do Azul');
  await expect(page.locator('#futJogar')).toBeDisabled();
  await rabiscar(page, '#futBandeiraQuadro');
  await page.locator('#futBandeiraPronta').click();
  await expect(page.locator('.fut-time[data-time="1"] .fut-bandeira')).toHaveAttribute('src', /^data:image\/webp;base64,/);
  await expect(bandeiras).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  await page.locator('#futEscalar').click();
  await expect(bandeiras).toHaveCount(1);
  // os traços voltam pro quadro
  await page.locator('#futDesenhar1').click();
  await expect.poll(() => tinta(page, '#futBandeiraQuadro')).toBeGreaterThan(60);
  await page.locator('#futBandeiraDesistir').click();
  await page.locator('#futJogar').click();
  await expect.poll(() => cores(page)).toBeGreaterThan(12);
  await page.keyboard.press('KeyP');
  await page.locator('#futSair').click();
  await page.locator('#futEscalar').click();
  await page.locator('#futLisa1').click();
  await expect(bandeiras).toHaveCount(0);
});

test('placas do campo: escreve, tira, põe, guarda e volta ao padrão', async ({ page }) => {
  await abrir(page);
  const placas = page.locator('#futPlacas input');
  await expect(placas).toHaveCount(6);
  await placas.nth(0).fill('  Padaria   do Zé ');
  await placas.nth(0).press('Enter');
  await expect(placas.nth(0)).toHaveValue('Padaria do Zé');
  await page.getByRole('button', { name: 'Tirar VAI, TIME!' }).click();
  await page.locator('#futPlacasMais').click();
  await expect(placas.last()).toHaveValue('Sua mensagem aqui');
  await page.reload();
  await expect(placas).toHaveCount(6);
  await expect(placas.nth(0)).toHaveValue('Padaria do Zé');
  await expect(placas.nth(1)).toHaveValue('CRAQUE É CRAQUE');
  await page.locator('#futPlacasPadrao').click();
  await expect(placas.nth(0)).toHaveValue('JOGO LIMPO');
});

test('duas pessoas na mesma tela, a segunda no controle de videogame', async ({ page }) => {
  await page.addInitScript(() => {
    const botoes = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: botoes, timestamp: 0 };
    Object.assign(window, { pad });
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  await abrir(page);
  await page.evaluate(() => dispatchEvent(new Event('gamepadconnected')));
  await expect(page.locator('#futFontes')).toContainText('Controles ligados: Xbox');
  await page.locator('#futMais').click();
  const quem = page.locator('#futPessoas li');
  await expect(quem).toHaveCount(2);
  await expect(quem.nth(1).locator('select')).toHaveValue('controle:0');
  await expect(quem.nth(1).getByRole('radio', { name: 'Azul' })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Nome do jogador 2').fill('Beto');
  await page.locator('#futEscalar').click();
  await page.locator('#futJogar').click();
  await expect.poll(() => cores(page)).toBeGreaterThan(12);
  // Start no controle pausa
  await page.evaluate(() => { const b = (window as unknown as { pad: { buttons: { pressed: boolean; value: number }[] } }).pad.buttons[9]!; b.pressed = true; b.value = 1; });
  await expect(page.locator('#futPausa')).toBeVisible();
});

test('controle de videogame: a ajuda mostra as combinações, e trocar um botão fica guardado', async ({ page }) => {
  await page.addInitScript(() => {
    const botoes = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    Object.assign(window, { apertar: (n: number, on: boolean) => { botoes[n]!.pressed = on; botoes[n]!.value = on ? 1 : 0; } });
    navigator.getGamepads = () => [{ index: 0, id: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: botoes, timestamp: 0 } as unknown as Gamepad];
  });
  const apertar = (n: number, on: boolean) => page.evaluate(([b, o]) => (window as unknown as { apertar: (n: number, on: boolean) => void }).apertar(b, o), [n, on] as const);
  await abrir(page);
  await page.evaluate(() => dispatchEvent(new Event('gamepadconnected')));
  await page.locator('#futAjuda').click();
  const ajuda = page.getByRole('region', { name: 'No controle de videogame' }), linha = (t: string) => ajuda.getByRole('row').filter({ hasText: t }).getByRole('rowheader');
  await expect(linha('Chute (segure')).toHaveText('ZR');
  await expect(linha('Chute colocado')).toHaveText('ZL + ZR');
  await expect(linha('Lançamento')).toHaveText('R + Y');
  await ajuda.locator('[data-funcao="chutar"]').click();
  await expect(ajuda.locator('[data-funcao="chutar"]')).toContainText('aperte um botão');
  await apertar(2, true);
  await expect(ajuda.locator('[data-funcao="chutar"]')).toHaveText('Chute: Y');
  await apertar(2, false);
  await expect(linha('Passe rasteiro')).toHaveText('ZR');
  await page.reload();
  await page.evaluate(() => dispatchEvent(new Event('gamepadconnected')));
  await page.locator('#futAjuda').click();
  await expect(linha('Chute (segure')).toHaveText('Y');
  await ajuda.getByRole('button', { name: 'Voltar aos botões de fábrica' }).click();
  await expect(linha('Chute (segure')).toHaveText('ZR');
});

test('som: a torcida toca durante a partida e para ao sair; no mudo nada é baixado', async ({ page }) => {
  const pedidos: string[] = [];
  page.on('request', r => { if (r.url().includes('futebol/sons/')) pedidos.push(r.url()); });
  await page.addInitScript(() => {
    const w = window as unknown as { lacos: number }, comecar = AudioBufferSourceNode.prototype.start, parar = AudioBufferSourceNode.prototype.stop;
    w.lacos = 0;
    AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop) w.lacos++; comecar.apply(this, a); };
    AudioBufferSourceNode.prototype.stop = function (...a) { if (this.loop) w.lacos--; parar.apply(this, a); };
    localStorage.setItem('pdx-futebol-som', localStorage.getItem('pdx-futebol-som') ?? 'mudo');
  });
  const lacos = () => page.evaluate(() => (window as unknown as { lacos: number }).lacos);
  await abrir(page);
  await page.locator('#futEscalar').click();
  await page.locator('#futJogar').click();
  await expect.poll(() => cores(page)).toBeGreaterThan(12);
  expect(pedidos).toEqual([]);
  await page.getByRole('button', { name: 'Ligar o som' }).click();
  await expect(page.getByRole('button', { name: 'Desligar o som' })).toBeVisible();
  await expect.poll(lacos).toBe(2);
  expect(pedidos.some(u => u.endsWith('/gol-arena.mp3')) && !pedidos.some(u => u.endsWith('/gol-estadio.mp3'))).toBe(true);
  await page.locator('[data-acao="pausa"]').click();
  await page.locator('#futSair').click();
  await expect(page.locator('#futConfig')).toBeVisible();
  expect(await lacos()).toBe(0);
});

test('partida até o apito final: resumo, revanche', async ({ page }) => {
  await page.clock.install();
  // 10 quadros por segundo (o máximo que a partida anda por quadro): o teste desenha menos e acaba antes
  await page.addInitScript(() => { window.requestAnimationFrame = f => window.setTimeout(() => f(performance.now()), 100); window.cancelAnimationFrame = n => clearTimeout(n); });
  await abrir(page, { n: 2, minutos: 1, penaltis: false });
  await page.locator('#futEscalar').click();
  await page.locator('#futJogar').click();
  for (let i = 0; i < 20 && !(await page.locator('#futResumo').isVisible()); i++) await page.clock.runFor(10_000);
  await expect(page.locator('#futResumo')).toBeVisible();
  await expect(page.locator('#futPlacar')).toHaveAttribute('aria-label', /^Vermelho \d+, Azul \d+$/);
  const [a, b] = (await page.locator('#futPlacar').getAttribute('aria-label'))!.match(/\d+/g)!.map(Number);
  await expect(page.locator('#futGols li')).toHaveCount(a! + b!);
  await expect(page.locator('.fut-numeros')).toContainText('Posse de bola');
  await page.locator('#futRevanche').click();
  await expect(page.locator('#futJogo')).toBeVisible();
});

test('no celular, os botões na tela aparecem e mudam com e sem a bola', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await c.newPage();
  await abrir(page);
  await page.locator('#futEscalar').tap();
  await page.locator('#futJogar').tap();
  const chute = page.locator('.fut-botoes [data-botao="chute"]');
  await expect(chute).toBeVisible();
  await expect(chute).toHaveText(/Chute|Carrinho/);
  // nada passa da tela pros lados
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await c.close();
});
