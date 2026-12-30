// Pilote a bolinha com 2 participantes (transporte local): escolher, a corrida, encerrar, trocar de personagem e o fim.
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
/** Host "Ana" cria a sala no modo Pilote a bolinha (2 corridas curtas) e "Beto" entra pelo link. */
async function salaPilotos(ctx: BrowserContext): Promise<[Page, Page]> {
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
  await ana.locator('#onLobby [data-modo="pilotos"]').click();
  await ana.locator('#onPilCorridas').fill('2');
  await ana.locator('#onPilTamanho [data-n="curta"]').click();
  await ana.locator('#onPilDificuldade [data-n="facil"]').click();
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Pilote a bolinha · 2 corridas · pista curta, dificuldade fácil · Pokémon, Digimon');
  return [ana, beto];
}
const carta = (p: Page, i: number) => p.locator('#onPilGrade [data-nome]').nth(i);

test('do começo ao fim: escolher, correr, encerrar, trocar de personagem e o placar', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await salaPilotos(context);
  const todos = [ana, beto];
  await ana.locator('#onStart').click();
  for (const p of todos) await expect(p.locator('#onPilJanela')).toBeVisible();
  // clicar em outro troca
  await carta(ana, 0).click();
  await expect(ana.locator('#onPilMarcados .gal-tag')).toHaveCount(1);
  await carta(ana, 2).click();
  await expect(carta(ana, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(carta(ana, 0)).toHaveAttribute('aria-pressed', 'false');
  await ana.locator('#onPilPronto').click();
  await expect(beto.locator('#onPlayers [data-nome="Ana"]')).toContainText('✓ pronto');
  // o Beto não escolhe: o host larga e ele corre com um sorteado
  await ana.locator('#onPilSeguir').click();
  for (const p of todos) {
    await expect(p.locator('#onPil')).toHaveAttribute('data-passo', 'correr');
    await expect(p.locator('#onPilJanela')).toHaveCount(0);
    await expect(p.locator('.bol-palco')).toHaveCount(1);
    await expect(p.locator('#onPlayers [data-nome="Beto"]')).toContainText('correndo…');
  }
  await expect(beto.locator('#onPilEncerrar')).toHaveCount(0);
  await ana.locator('#onPilEncerrar').click();
  for (const p of todos) {
    await expect(p.locator('#onPilNinguem')).toBeVisible();
    await expect(p.locator('#onPilOrdem li')).toHaveCount(2);
    await expect(p.locator('#onPilOrdem li').first()).toContainText('parou em');
  }
  await beto.locator('#onPilTrocar').click();
  const novo = (await carta(beto, 4).getAttribute('data-nome'))!;
  await carta(beto, 4).click();
  await expect(beto.locator('#onPilMarcados')).toContainText(novo);
  await beto.locator('#onPilPronto').click();
  await expect(beto.locator('#onPilProxima')).toContainText(`Você corre a próxima com ${novo}`);

  await ana.locator('#onPilSeguir').click();
  for (const p of todos) await expect(p.locator('#onPil')).toHaveAttribute('data-corrida', '2');
  await ana.locator('#onPilEncerrar').click();
  await expect(ana.locator('#onPilOrdem [data-nome="Beto"]')).toContainText(novo);
  await expect(beto.locator('#onPilProxima')).toHaveCount(0);
  await ana.locator('#onPilSeguir').click();
  for (const p of todos) await expect(p.locator('#onBolVencedor')).toHaveText('Ninguém pontuou desta vez.');
  await ana.locator('#onLobbyBtn').click();
  for (const p of todos) await expect(p.locator('#onLobby [data-modo="pilotos"]')).toHaveClass(/on/);
});
