// Corrida de bolinhas com 2 participantes (transporte local): escolher, palpitar, a corrida, o resultado e o fim.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';

test.use({ reducedMotion: 'reduce' });

async function abrir(ctx: BrowserContext, n: number, sala?: string) {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}
/** Sem WebGL: a cena 3D sem placa de vídeo come o processador inteiro, e aqui o que se testa é a sala. */
const semCena = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const g = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, t: string, o?: unknown) => RenderingContext | null;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, o?: unknown) {
    return t.startsWith('webgl') ? null : g.call(this, t, o);
  } as typeof HTMLCanvasElement.prototype.getContext;
});
/** Host "Ana" cria a sala no modo Corrida de bolinhas (2 corridas curtas) e "Beto" entra pelo link. */
async function salaCorrida(ctx: BrowserContext): Promise<[Page, Page]> {
  await mockApis(ctx);
  await semCena(ctx);
  await seedRandom(ctx, 7);
  const ana = await abrir(ctx, 1);
  await ana.locator('nav button', { hasText: 'Online' }).click();
  await ana.locator('#onName').fill('Ana');
  await ana.locator('#onCreate').click();
  await expect(ana.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const beto = await abrir(ctx, 2, (await ana.locator('#onRoomCode').textContent())!);
  await beto.locator('#onName').fill('Beto');
  await beto.locator('#onJoin').click();
  await expect(ana.locator('#onPlayers .chip')).toHaveCount(2);
  await ana.locator('#onLobby [data-modo="corrida"]').click();
  await ana.locator('#onCorCorridas').fill('2');
  await ana.locator('#onCorTamanho [data-n="curta"]').click();
  await ana.locator('#onCorCeu').selectOption('noite');
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Corrida de bolinhas · 2 corridas · 2 personagens por pessoa · pista curta, dificuldade média · Pokémon, Digimon');
  await expect(beto.locator('#onCorCeu')).toHaveValue('noite');
  await expect(beto.locator('#onCorCeu')).toBeDisabled();
  return [ana, beto];
}
const carta = (p: Page, nome: string) => p.locator(`#onCorGrade [data-nome="${nome}"]`);
const bolinha = (p: Page, i: number) => p.locator(`#onCorBolinhas [data-i="${i}"]`);

test('do começo ao fim: escolhas, palpites, corrida, pontos e o placar', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await salaCorrida(context);
  const todos = [ana, beto];
  await ana.locator('#onStart').click();
  for (const p of todos) {
    await expect(p.locator('#onCorJanela')).toBeVisible();
    await expect(p.locator('#onCorPronto')).toBeDisabled();
  }
  const [p1, p2, p3] = await ana.locator('#onCorGrade [data-nome]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.nome!)) as [string, string, string];
  // o limite soma todas as franquias
  await carta(ana, p1).click();
  await expect(carta(ana, p1)).toHaveAttribute('aria-pressed', 'true');
  await ana.locator('#onCorJanela [data-aba="digimon"]').click();
  await ana.locator('#onCorGrade [data-nome]').first().click();
  await expect(ana.locator('#onCorMarcados .gal-tag')).toHaveCount(2);
  await ana.locator('#onCorGrade [data-nome]').nth(1).click();
  await expect(ana.locator('#onCorConta')).toHaveText('Você já escolheu 2. Tire um pra trocar.');
  await ana.locator('#onCorPronto').click();
  await expect(ana.locator('#onCorFaltam')).toHaveText('1 de 2 prontos. Falta: Beto.');
  // o mesmo personagem dos dois vira uma bolinha com dois donos
  await carta(beto, p1).click();
  await carta(beto, p3).click();
  await expect(beto.locator('#onCorMarcados .gal-tag')).toHaveCount(2);
  await beto.locator('#onCorPronto').click();

  for (const p of todos) {
    await expect(p.locator('#onCorEtapa')).toHaveText('Corrida 1 de 2');
    await expect(p.locator('#onCorBolinhas li')).toHaveCount(6);
    await expect(p.locator(`#onCorBolinhas [data-nome="${p1}"]`)).toContainText('de Ana e Beto');
    await expect(p.locator('#onCorBolinhas .bol-item', { hasText: 'convidado' })).toHaveCount(3);
    await expect(p.locator('.bol-palco')).toHaveCount(1);
    await expect(p.locator('#onCorConfirmar')).toBeDisabled();
  }
  expect(p2).not.toBe(p1);
  for (const i of [0, 1, 2]) await bolinha(ana, i).click();
  // tirar o 2º e pôr outro no lugar vago
  await ana.locator('#onCorLugares [data-lugar="2"] button').click();
  await bolinha(ana, 3).click();
  await expect(bolinha(ana, 3)).toContainText('2º');
  await ana.locator('#onCorConfirmar').click();
  await expect(ana.locator('#onCorConfirmar')).toHaveText('✓ Palpite enviado');
  await expect(beto.locator('#onPlayers [data-nome="Ana"]')).toContainText('✓ palpitou');
  for (const i of [4, 5, 0]) await bolinha(beto, i).click();
  await beto.locator('#onCorConfirmar').click();

  for (const p of todos) {
    await expect(p.locator('#onCor')).toHaveAttribute('data-passo', 'correr');
    await expect(p.locator('.bol-palco')).toHaveCount(1);
    await expect(p.locator('#onCorMeu')).toContainText('1º');
    await expect(p.locator('#onCorPodio')).toHaveCount(0);
  }
  await expect(beto.locator('#onCorPularResultado')).toHaveCount(0);
  await ana.locator('#onCorPularResultado').click();
  const ordens = await Promise.all(todos.map(async p => {
    await expect(p.locator('#onCorPodio li')).toHaveCount(3);
    await expect(p.locator('#onCorPalpites li')).toHaveCount(2);
    await expect(p.locator('#onCorOrdem li')).toHaveCount(6);
    return p.locator('#onCorOrdem .nm').allTextContents();
  }));
  expect(ordens[0]).toEqual(ordens[1]);

  await ana.locator('#onCorSeguir').click();
  for (const p of todos) await expect(p.locator('#onCorEtapa')).toHaveText('Corrida 2 de 2');
  // ninguém palpita: o host larga mesmo assim
  await ana.locator('#onCorLargar').click();
  await expect(beto.locator('#onCorMeu')).toHaveText('Você não deu palpite nesta corrida.');
  await ana.locator('#onCorPularResultado').click();
  await expect(beto.locator('#onCorMeusPontos')).toHaveText('Você não deu palpite nesta corrida.');
  await ana.locator('#onCorSeguir').click();
  for (const p of todos) {
    await expect(p.locator('#onBolVencedor')).toBeVisible();
    await expect(p.locator('#onFxPlacar li')).toHaveCount(2);
  }
  await ana.locator('#onLobbyBtn').click();
  for (const p of todos) await expect(p.locator('#onLobby [data-modo="corrida"]')).toHaveClass(/on/);
});

test('quem recarrega no meio da corrida volta pra ela', async ({ context }) => {
  const [ana, beto] = await salaCorrida(context);
  await ana.locator('#onStart').click();
  // ninguém escolheu: só convidados
  await ana.locator('#onCorFechar').click();
  await ana.locator('#onCorSeguir').click();
  await ana.locator('#onCorLargar').click();
  await expect(beto.locator('#onCor')).toHaveAttribute('data-passo', 'correr');
  await beto.reload();
  await expect(beto.locator('#onCor')).toHaveAttribute('data-passo', 'correr', { timeout: 15000 });
  await expect(beto.locator('.bol-palco')).toHaveCount(1);
});
