// Filtro por franquia (gerações do Pokémon...) nos modos que sorteiam personagens: sozinho (Ranking e Campeonato) e na
// sala online (Campeonato, com o filtro só do host e o resumo pra todos; Draft e Desenho têm o mesmo filtro).
// A lista de Pokémon vem com dez espécies das gerações I a III (pokemonDeVariasGeracoes), com o catálogo real delas.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { abrir, aba, lerStorage, mockApis, pokemonDeVariasGeracoes, prepare, seedRandom, type Franquia, LABEL } from './helpers';

test.use({ reducedMotion: 'reduce' });

const GEN_I = ['Bulbasaur', 'Charmander', 'Squirtle', 'Pikachu'];
const GEN_II = ['Chikorita', 'Cyndaquil', 'Totodile', 'Togepi'];
const ordem = (xs: string[]) => [...xs].sort();

/** Abre as opções de Pokémon do filtro `id` e desliga as gerações de `desligar`. */
async function filtrarPokemon(p: Page, id: string, desligar: string[]) {
  const pill = p.locator(`#${id}_pokemon`);
  await expect(pill).toContainText('Pokémon: tudo');
  await expect(pill).toHaveAttribute('aria-expanded', 'false');
  await pill.click();
  await expect(pill).toHaveAttribute('aria-expanded', 'true');
  const faceta = p.locator(`#${id}Painel [data-faceta="geracao"]`);
  await expect(faceta.locator('[data-valor]')).toHaveText(['✓I4', '✓II4', '✓III2']);
  for (const g of desligar) {
    await faceta.locator(`[data-valor="${g}"]`).click();
    await expect(faceta.locator(`[data-valor="${g}"]`)).toHaveAttribute('aria-pressed', 'false');
  }
}

test.describe('filtro por franquia, sozinho', () => {
  test('Ranking só com a geração I: aviso do top menor, só eles no top e o saco salvo intacto', async ({ page }) => {
    await prepare(page);
    await pokemonDeVariasGeracoes(page);
    await abrir(page);
    // o Duelo já sorteou Pokémon: o saco salvo da franquia inteira não pode mudar com o filtro
    // o lado A do Duelo sorteia Pokémon (o padrão depende do sorteio); espera o saco ser gravado
    await page.selectOption('#duelA', 'pokemon');
    await expect.poll(async () => (await lerStorage<Record<string, string[]>>(page, 'pdx-bags'))?.pokemon?.length ?? 0).toBeGreaterThan(4);
    const sacoAntes = (await lerStorage<Record<string, string[]>>(page, 'pdx-bags'))?.pokemon;
    expect(sacoAntes?.length).toBeGreaterThan(4);
    await aba(page, 'Ranking');
    await page.locator('#rank_digimon').setChecked(false);
    // só o Pokémon está marcado: um botão de filtro, sem filtro ainda
    await expect(page.locator('#rankFiltro .fr-filtro-pill')).toHaveCount(1);
    await expect(page.locator('#rankFiltroAviso')).toHaveCount(0);
    await filtrarPokemon(page, 'rankFiltro', ['II', 'III']);
    await expect(page.locator('#rankFiltro_pokemon')).toContainText('Pokémon: geração I');
    await expect(page.locator('#rankFiltroN')).toHaveText('4 personagens entram');
    await expect(page.locator('#rankFiltroAviso')).toHaveText('Com o filtro, só 4 personagens entram: o top fica com 4 em vez de 10.');
    // a última geração ligada não desliga
    await expect(page.locator('#rankFiltroPainel [data-valor="I"]')).toBeDisabled();
    // "Todas" volta ao padrão; liga de novo só a I
    await page.locator('#rankFiltroPainel [data-todas="geracao"]').click();
    await expect(page.locator('#rankFiltro_pokemon')).toContainText('Pokémon: tudo');
    await expect(page.locator('#rankFiltroN')).toHaveText('10 personagens entram');
    for (const g of ['II', 'III']) await page.locator(`#rankFiltroPainel [data-valor="${g}"]`).click();
    await expect(page.locator('#rankFiltro_pokemon')).toContainText('Pokémon: geração I');

    await page.locator('#rankStart').click();
    await expect(page.locator('#rankTitle')).toHaveText('Top 4 de Pokémon');
    const vistos: string[] = [];
    for (let i = 0; i < 4; i++) {
      vistos.push((await page.locator('#rankNow .card .name').textContent())!.trim());
      await page.locator(`#rankBoard li[data-pos="${i}"] button`).click();
    }
    await expect(page.locator('#rankEnd')).toBeVisible();
    expect(ordem(vistos)).toEqual(ordem(GEN_I));
    expect((await lerStorage<Record<string, string[]>>(page, 'pdx-bags'))?.pokemon).toEqual(sacoAntes);
  });

  test('Campeonato só com as gerações I e II: aviso da chave menor e o chaveamento só com eles', async ({ page }) => {
    await prepare(page);
    await pokemonDeVariasGeracoes(page);
    await abrir(page);
    await aba(page, 'Campeonato');
    for (const k of Object.keys(LABEL) as Franquia[]) {
      const cb = page.locator(`#cup_${k}`);
      if (await cb.count()) await cb.setChecked(k === 'pokemon');
    }
    await filtrarPokemon(page, 'cupFiltro', ['III']);
    // mais da metade ligada: o resumo diz o que ficou de fora
    await expect(page.locator('#cupFiltro_pokemon')).toContainText('Pokémon: menos geração III');
    await expect(page.locator('#cupFiltroN')).toHaveText('8 personagens entram');
    await expect(page.locator('#cupFiltroAviso')).toHaveText('Com o filtro, só 8 personagens entram: o campeonato fica com 8 em vez de 16.');
    await page.selectOption('#cupSize', '8');
    await expect(page.locator('#cupFiltroAviso')).toHaveCount(0);
    await page.locator('#cupStart').click();
    await expect(page.locator('#cupPlay')).toBeVisible();
    // os 4 confrontos da 1ª rodada (o chaveamento esconde os que ainda não chegaram)
    const nomes: string[] = [];
    for (let i = 0; i < 4; i++) {
      await expect(page.locator('#cupCount')).toHaveText(`confronto ${i + 1} de 4`);
      nomes.push(...(await page.locator('#cupRow .card .name').allTextContents()).map(s => s.trim()));
      await page.locator('#cupRow .card').first().click();
    }
    expect(ordem(nomes)).toEqual(ordem([...GEN_I, ...GEN_II]));
  });
});

async function abrirJogador(ctx: BrowserContext, n: number, sala?: string): Promise<Page> {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}

test('online: Campeonato só com Pokémon da geração I; o filtro é do host e o resumo vale pra todos', async ({ context }) => {
  test.setTimeout(120_000);
  await mockApis(context);
  await pokemonDeVariasGeracoes(context);
  await seedRandom(context, 7);
  const ana = await abrirJogador(context, 1);
  await ana.locator('nav button', { hasText: 'Online' }).click();
  await ana.locator('#onName').fill('Ana');
  await ana.locator('#onCreate').click();
  await expect(ana.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const code = (await ana.locator('#onRoomCode').textContent())!;
  const beto = await abrirJogador(context, 2, code);
  await beto.locator('#onName').fill('Beto');
  await beto.locator('#onJoin').click();
  await expect(ana.locator('#onPlayers .chip')).toHaveCount(2);
  const todos = [ana, beto];

  // Draft e Desenho também têm o filtro
  await ana.locator('#onLobby [data-modo="draft"]').click();
  await expect(ana.locator('#onDraftFiltro_pokemon')).toContainText('Pokémon: tudo');
  await ana.locator('#onLobby [data-modo="desenho"]').click();
  await expect(ana.locator('#onDesFiltro_pokemon')).toContainText('Pokémon: tudo');

  await ana.locator('#onLobby [data-modo="cup"]').click();
  for (const k of Object.keys(LABEL) as Franquia[]) {
    const cb = ana.locator(`#onCup_${k}`);
    if (await cb.count()) await cb.setChecked(k === 'pokemon');
  }
  await ana.locator('#onCupSize button[data-n="8"]').click();
  await filtrarPokemon(ana, 'onCupFiltro', ['II', 'III']);
  await expect(ana.locator('#onCupFiltroN')).toHaveText('4 personagens entram');
  await expect(ana.locator('#onCupFiltroAviso')).toHaveText('Com o filtro, só 4 personagens entram: o campeonato fica com 4 em vez de 8.');
  for (const p of todos) {
    await expect(p.locator('#onCupFiltro_pokemon')).toContainText('Pokémon: geração I');
    await expect(p.locator('#onStartBar .resumo b')).toHaveText('Campeonato de 8 · 1 franquia · Pokémon: geração I');
  }
  // quem não é host vê as opções, mas não muda
  await beto.locator('#onCupFiltro_pokemon').click();
  await expect(beto.locator('#onCupFiltroPainel [data-valor="II"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(beto.locator('#onCupFiltroPainel [data-faceta="geracao"] [data-valor]')).toHaveCount(3);
  for (const g of ['I', 'II', 'III']) await expect(beto.locator(`#onCupFiltroPainel [data-valor="${g}"]`)).toBeDisabled();
  await expect(beto.locator('#onCupFiltroAviso')).toHaveText('Com o filtro, só 4 personagens entram: o campeonato fica com 4 em vez de 8.');

  await ana.locator('#onStart').click();
  // os 2 confrontos da 1ª rodada (o chaveamento esconde os que ainda não chegaram)
  const nomes: string[] = [];
  for (let i = 0; i < 2; i++) {
    for (const p of todos) await expect(p.locator('#onCount')).toHaveText(`confronto ${i + 1} de 2`);
    const par = (await ana.locator('#onArena .card .name').allTextContents()).map(s => s.trim());
    expect((await beto.locator('#onArena .card .name').allTextContents()).map(s => s.trim())).toEqual(par);
    nomes.push(...par);
    for (const p of todos) {
      await p.locator('#onArena .card').first().click();
      await expect(p.locator('#onArena .card').first()).toHaveClass(/mine/);
    }
    await ana.locator('#onNext').click();
  }
  expect(ordem(nomes)).toEqual(ordem(GEN_I));
  // a configuração salva do host guarda o filtro do Campeonato
  const cfg = await lerStorage<{ cup: { filtros?: unknown } }>(ana, 'pdx-online-cfg');
  expect(cfg?.cup.filtros).toEqual({ pokemon: { geracao: ['I'] } });
});
