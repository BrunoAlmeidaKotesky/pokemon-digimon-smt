// Batizado online (transporte local): todos veem o mesmo bicho e dão um nome; os nomes se enfrentam num mata-mata
// anônimo em que todo mundo vota (inclusive no próprio); empate vai pra roleta; depois da última rodada, a final dos
// campeões entre os campeões de cada rodada.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis } from './helpers';

async function abrir(ctx: BrowserContext, n: number, sala?: string) {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}
/** Sala com os jogadores (o primeiro é o host), já no modo Batizado. */
async function sala(context: BrowserContext, nomes: string[]): Promise<Page[]> {
  await mockApis(context);
  const host = await abrir(context, 1);
  await host.locator('nav button', { hasText: 'Online' }).click();
  await host.locator('#onName').fill(nomes[0]!);
  await host.locator('#onCreate').click();
  await expect(host.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const code = (await host.locator('#onRoomCode').textContent())!;
  const ps = [host];
  for (let i = 1; i < nomes.length; i++) {
    const p = await abrir(context, i + 1, code);
    await p.locator('#onName').fill(nomes[i]!);
    await p.locator('#onJoin').click();
    ps.push(p);
  }
  await expect(host.locator('#onPlayers .chip')).toHaveCount(nomes.length);
  await host.locator('#onLobby [data-modo="batizado"]').click();
  return ps;
}
const lado = (p: Page, i: 0 | 1) => p.locator(`#onBatDuelo .bat-nome[data-lado="${i}"]`);

test('3 jogadores, 2 rodadas: nomes escondidos, mata-mata com todos votando e a final dos campeões', async ({ context }) => {
  test.setTimeout(150_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio']);
  const [ana, beto, caio] = todos as [Page, Page, Page];
  await ana.locator('#onBatRodadasMenos').click(); // 3 -> 2 rodadas
  await ana.locator('#onBatTempo button[data-n="0"]').click();
  await expect(caio.locator('#onStartBar .resumo b')).toHaveText('Batizado · Pokémon + Digimon · 2 rodadas · sem limite de tempo');
  await ana.locator('#onStart').click();

  for (let rodada = 1; rodada <= 2; rodada++) {
    for (const p of todos) await expect(p.locator('#onBat')).toHaveAttribute('data-passo', 'nomear');
    // o nome de verdade não aparece enquanto escrevem; o dos outros também não
    await expect(beto.locator('#onBatReal')).toHaveCount(0);
    await ana.locator('#onBatNome').fill(`Bolinha ${rodada}`);
    await ana.locator('#onBatEnviar').click();
    await expect(ana.locator('#onBatMeu')).toContainText(`Bolinha ${rodada}`);
    await expect(beto.locator('#onBatProntos')).toHaveText('Mandaram 1 de 3');
    await expect(beto.locator('body')).not.toContainText(`Bolinha ${rodada}`);
    await beto.locator('#onBatNome').fill(`Pernas ${rodada}`);
    await beto.locator('#onBatNome').press('Enter');
    await caio.locator('#onBatNome').fill(`Glorbo ${rodada}`);
    await caio.locator('#onBatEnviar').click();
    // 3 nomes: um duelo com um de folga, depois a final da rodada
    for (let duelo = 0; duelo < 2; duelo++) {
      for (const p of todos) await expect(p.locator('#onBat')).toHaveAttribute('data-passo', 'duelo');
      // todo mundo vota, inclusive os autores; sem autor na tela antes do resultado
      for (const p of todos) await expect(lado(p, 0)).toBeEnabled();
      await expect(caio.locator('#onBatDuelo .autor')).toHaveCount(0);
      for (const p of todos) await lado(p, 0).click();
      await expect(ana.locator('#onBatResultado')).toContainText('venceu com 3 votos');
      await ana.locator('#onBatProximo').click();
    }
    for (const p of todos) await expect(p.locator('#onBat')).toHaveAttribute('data-passo', 'resultado');
    await expect(beto.locator('#onBatReal')).toBeVisible();
    await expect(beto.locator('#onBatTodos li')).toHaveCount(3);
    await ana.locator('#onBatProxima').click();
  }

  // final dos campeões: os campeões das 2 rodadas, cada lado com o próprio bicho
  for (const p of todos) await expect(p.locator('#onBat')).toHaveAttribute('data-passo', 'final');
  await expect(ana.locator('#onBatRodada')).toContainText('Final dos campeões');
  await expect(caio.locator('#onBatDuelo .bat-mini')).toHaveCount(2);
  for (const p of todos) await lado(p, 1).click();
  await expect(ana.locator('#onBatResultado')).toContainText('venceu com 3 votos');
  await ana.locator('#onBatProximo').click();
  for (const p of todos) await expect(p.locator('#onBat')).toHaveAttribute('data-passo', 'fim');
  await expect(beto.locator('#onBatCampeaoFinal')).toBeVisible();
  await expect(beto.locator('#onBatHistorico .card')).toHaveCount(2);
  // pontos: por rodada 3 + 3 votos e +2 do campeão; na final 3 votos e +3 = 2 × 8 + 6
  const total = (await beto.locator('#onBatPlacar li b').allTextContents()).reduce((n, x) => n + Number(x), 0);
  expect(total).toBe(22);
});

test.describe('roleta', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('2 jogadores: voto dividido vai pra roleta (a chave não entrega o vencedor enquanto gira)', async ({ context }) => {
    const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
    await ana.locator('#onBatRodadasMenos').click();
    await ana.locator('#onBatRodadasMenos').click(); // 1 rodada
    await ana.locator('#onStart').click();
    await ana.locator('#onBatNome').fill('Trovãozinho');
    await ana.locator('#onBatEnviar').click();
    await beto.locator('#onBatNome').fill('Pé de Pano');
    await beto.locator('#onBatEnviar').click();
    await expect(beto.locator('#onBat')).toHaveAttribute('data-passo', 'duelo');
    await lado(ana, 0).click();
    await lado(beto, 1).click();
    await expect(beto.locator('#onBatGirando')).toHaveText('Empate! A roleta decide…');
    await expect(beto.locator('#onBatChave .w')).toHaveCount(0);
    await expect(beto.locator('#onBatResultado')).toContainText('venceu na roleta, depois de um empate.', { timeout: 15000 });
  });

  test('com a roleta nos duelos ligada, o host gira em vez de esperar', async ({ context }) => {
    const [ana, beto, caio] = await sala(context, ['Ana', 'Beto', 'Caio']) as [Page, Page, Page];
    await ana.locator('#onBatRoleta').check();
    await ana.locator('#onStart').click();
    for (const [p, n] of [[ana, 'Um'], [beto, 'Dois'], [caio, 'Três']] as const) {
      await p.locator('#onBatNome').fill(n);
      await p.locator('#onBatEnviar').click();
    }
    await expect(ana.locator('#onBat')).toHaveAttribute('data-passo', 'duelo');
    await ana.locator('#onPlay .spin').click();
    await expect(caio.locator('#onBatGirando')).toHaveText('O host girou a roleta…');
    await expect(caio.locator('#onBatResultado')).toContainText('foi escolhido pela roleta do host.', { timeout: 15000 });
  });
});
