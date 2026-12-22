import { test, expect, type Page } from '@playwright/test';
import { prepare, abrir, statusEsperado, nomes, franquias, aba, fixture, LABEL, CONTAGEM, type Franquia } from './helpers';

test.describe('carregamento e status', () => {
  test('carrega todas as franquias e mostra a contagem', async ({ page }) => {
    const calls = await prepare(page);
    await abrir(page);
    await expect(page.locator('#status')).toHaveText(statusEsperado());
    // cabeçalho simples: só o título; a lista das franquias fica fora da tela (só pro leitor de tela) e, com tudo
    // carregado, não aparece aviso nenhum
    await expect(page.locator('h1')).toHaveText('Quem Você Prefere');
    await expect(page.locator('#status .st-fr')).toHaveCount(Object.keys(LABEL).length);
    expect((await page.locator('#status').boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
    await expect(page.locator('#avisoCarga')).toHaveCount(0);
    await expect(page.locator('#h1suji')).toHaveText(`Sujimon: ${CONTAGEM.sujimon}`);
    await expect(page.locator('meta[name=referrer]')).toHaveAttribute('content', 'no-referrer');
    await expect(page).toHaveTitle('Quem Você Prefere');
    // duelo padrão: Pokémon x Digimon
    await expect(page.locator('#duelRow .card')).toHaveCount(2);
    expect(await franquias(page, '#duelRow')).toEqual(['pokemon', 'digimon']);
    expect(calls.bloqueado ?? 0).toBe(0);
    // Digimon em duas páginas, JoJo e Bakugan com paginação "continue"
    expect(calls.digimon).toBe(2);
    expect(calls.bakugan).toBe(2);
    // LoL pede a lista de versões e depois os campeões da mais nova; Overwatch e Deadlock, uma chamada cada
    expect(calls.lol).toBe(1);
    expect(calls['lol-campeoes']).toBe(1);
    expect(calls.overwatch).toBe(1);
    expect(calls.deadlock).toBe(1);
    // Final Fantasy: um arquivo só, do próprio site
    expect(calls.ff).toBe(1);
    expect(calls.zelda).toBe(1);
    expect(calls.minecraft).toBe(1);
    expect(calls.brainrot).toBe(1);
    expect(calls.kamenrider).toBe(1);
    expect(calls.mario).toBe(1);
    expect(calls.dk).toBe(1);
    expect(calls.megaman).toBe(1);
    expect(calls.marvel).toBe(1);
    expect(calls.dc).toBe(1);
  });

  test('status mostra "carregando" enquanto a lista não chega', async ({ page }) => {
    await prepare(page, { atraso: { ygo: 2500 } });
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Yu-Gi-Oh!: carregando');
    await expect(page.locator('#avisoCarga')).toContainText('Carregando Yu-Gi-Oh!…');
    await expect(page.locator('#status')).toHaveText(statusEsperado(), { timeout: 10000 });
    // tudo carregado: o aviso some
    await expect(page.locator('#avisoCarga')).toHaveCount(0);
  });

  test('franquia que falha mostra "falhou" e não impede as outras', async ({ page }) => {
    await prepare(page, { falha: ['pokemon', 'bakugan', 'lol', 'overwatch', 'deadlock', 'ff'] });
    await abrir(page);
    await expect(page.locator('#status')).toHaveText(statusEsperado([], { pokemon: 'falhou', bakugan: 'falhou', lol: 'falhou', overwatch: 'falhou', deadlock: 'falhou', ff: 'falhou' }));
    await expect(page.locator('#avisoCarga .falhou')).toHaveText('Não deu pra carregar Pokémon, Bakugan, LoL, Overwatch, Deadlock e Final Fantasy: recarregue a página pra tentar de novo.');
    // o duelo padrão usa Pokémon, que falhou: fica esperando
    await expect(page.locator('#duelRow')).toContainText('Esperando as listas carregarem…');
    await page.selectOption('#duelA', 'smt');
    await expect(page.locator('#duelRow .card')).toHaveCount(2);
    expect(await franquias(page, '#duelRow')).toEqual(['smt', 'digimon']);
  });

  test('sem sujimon/list.json e sem a Yakuza Wiki o Sujimon some de tudo', async ({ page }) => {
    await prepare(page, { sujimon: 'ausente' });
    await abrir(page);
    await expect(page.locator('#status')).toHaveText(statusEsperado(['sujimon']));
    await expect(page.locator('#h1suji')).toBeHidden();
    await expect(page.locator('header')).not.toContainText('Sujimon', { useInnerText: true });
    await expect(page.locator('#status .st-fr')).toHaveCount(Object.keys(LABEL).length - 1);
    await expect(page.locator('option[value=sujimon]')).toHaveCount(0);
    await aba(page, 'Campeonato');
    await expect(page.locator('#cup_sujimon')).toHaveCount(0);
    await expect(page.locator('#cupFr label')).toHaveCount(Object.keys(LABEL).length - 1);
  });

  test('sem sujimon/list.json o Sujimon vem da Yakuza Wiki', async ({ page }) => {
    const calls = await prepare(page, { sujimon: 'ausente', sujimonWiki: true, atraso: { pokemon: 300, digimon: 300 } });
    await abrir(page);
    await expect(page.locator('#status')).toContainText('Sujimon: ');
    const n = Number((await page.locator('#status').textContent())!.match(/Sujimon: (\d+)/)![1]);
    expect(n).toBeGreaterThan(20);
    expect(calls.sujidex).toBeGreaterThanOrEqual(3);
    await expect(page.locator('#h1suji')).toHaveText(/^Sujimon: \d+$/);
    await page.selectOption('#duelB', 'sujimon');
    const card = page.locator('#duelRow .card').nth(1);
    await expect(card).toHaveAttribute('data-fr', 'sujimon');
    await expect(card.locator('img')).toHaveAttribute('src', /^https:\/\/static\.wikia\.nocookie\.net\/yakuza\//);
    await aba(page, 'Campeonato');
    await expect(page.locator('#cup_sujimon')).toBeChecked();
  });

  test('com list.json o Sujimon aparece nos seletores, no campeonato e no título', async ({ page }) => {
    await prepare(page);
    await abrir(page);
    for (const sel of ['#duelA', '#duelB', '#trio0', '#trio1', '#trio2'])
      await expect(page.locator(`${sel} option[value=sujimon]`)).toHaveText('Sujimon');
    await page.selectOption('#duelB', 'sujimon');
    await expect(page.locator('#duelRow .card').nth(1)).toHaveAttribute('data-fr', 'sujimon');
    await expect(page.locator('#duelRow .card').nth(1).locator('.fr')).toHaveText('Sujimon');
    const lista = fixture<[string, string][]>('sujimon-list.json').map(x => x[0]);
    expect(lista).toContain((await nomes(page, '#duelRow'))[1]);
    await aba(page, 'Campeonato');
    await expect(page.locator('#cup_sujimon')).toBeChecked();
  });

  // Listas salvas por script, sem nada de especial além de nomes com apóstrofo, parênteses ou acento
  for (const [fr, nomes] of [['zelda', ["Majora's Mask", 'Moldorm (Boss)']], ['brainrot', ['Tralalero Tralala', 'Lirilì Larilà']], ['minecraft', ['Creeper', 'Enderman']], ['kamenrider', ['Kamen Rider Kuuga', 'Kamen Rider Birth·Proto Type']], ['mario', ['Mario', 'Red & Blue Goomba Bros.']], ['dk', ['Donkey Kong', "Tsutan'ōmen"]], ['megaman', ['Dr. Wily', 'Gigabolt Man-O-War']], ['marvel', ['Spider-Man', 'Ant-Man (Scott Lang)']], ['dc', ['Batman', "Ra's al Ghul"]]] as [Franquia, string[]][]) {
    test(`${LABEL[fr]}: um arquivo só do próprio site, e o nome vira carta sem mudar`, async ({ page }) => {
      const calls = await prepare(page, { storage: { 'pdx-bags': { [fr]: nomes } } });
      await abrir(page);
      await expect(page.locator('#status')).toContainText(`${LABEL[fr]}: 40`);
      await page.selectOption('#duelA', fr);
      const carta = page.locator('#duelRow .card').first();
      await expect(carta).toHaveAttribute('data-fr', fr);
      await expect(carta.locator('.fr')).toHaveText(LABEL[fr]);
      await expect(carta.locator('.name')).toHaveText(nomes.at(-1)!);
      expect(calls[fr]).toBe(1);
    });
  }

  test('Super Mario e Donkey Kong: franquias separadas, lado a lado no Duelo, cada uma com a própria lista e cor', async ({ page }) => {
    // o Donkey Kong é da franquia dele; no Super Mario, o Mario (que estreou no Donkey Kong de 1981)
    const calls = await prepare(page, { storage: { 'pdx-bags': { mario: ['Mario'], dk: ['Donkey Kong'] } } });
    await abrir(page);
    await expect(page.locator('#status')).toContainText('Super Mario: 40');
    await expect(page.locator('#status')).toContainText('Donkey Kong: 40');
    await expect(page.locator('#duelA option[value=mario]')).toHaveText('Super Mario');
    await expect(page.locator('#duelA option[value=dk]')).toHaveText('Donkey Kong');
    await page.selectOption('#duelA', 'mario');
    await page.selectOption('#duelB', 'dk');
    expect(await franquias(page, '#duelRow')).toEqual(['mario', 'dk']);
    expect(await nomes(page, '#duelRow')).toEqual(['Mario', 'Donkey Kong']);
    const marioDk = await page.locator('#duelRow .card').evaluateAll(cs => cs.map(c => getComputedStyle(c).borderTopColor));
    expect(marioDk[0]).not.toBe(marioDk[1]);
    const nomesMario = fixture<[string, string][]>('mario-list.json').map(x => x[0]);
    const nomesDk = fixture<[string, string][]>('dk-list.json').map(x => x[0]);
    expect(nomesMario.filter(n => nomesDk.includes(n))).toEqual([]);
    expect(calls.mario).toBe(1);
    expect(calls.dk).toBe(1);
  });

  test('Final Fantasy: o mesmo monstro de jogos diferentes convive, com o jogo no nome', async ({ page }) => {
    // a fixture tem o Bomb do FF II, III, IV e V; o saco sai de trás pra frente: primeiro o do FF IV, depois o do FF III
    const calls = await prepare(page, { storage: { 'pdx-bags': { ff: ['Bomb (FF II)', 'Bomb (FF III)', 'Bomb (FF IV)'] } } });
    await abrir(page);
    await expect(page.locator('#status')).toContainText('Final Fantasy: 40');
    await expect(page.locator('#duelA option[value=ff]')).toHaveText('Final Fantasy');
    await page.selectOption('#duelA', 'ff');
    const carta = page.locator('#duelRow .card').nth(0);
    await expect(carta).toHaveAttribute('data-fr', 'ff');
    await expect(carta.locator('.fr')).toHaveText('Final Fantasy');
    await expect(carta.locator('.name')).toHaveText('Bomb (FF IV)');
    await expect(carta.locator('img')).toHaveAttribute('src', 'https://images.moogleapi.com/gen/monsters/8813.webp');
    await expect(carta.locator('img')).toHaveJSProperty('complete', true);
    // a carta da direita vence: o desafiante novo da esquerda é outro Bomb, de outro jogo
    await page.locator('#duelRow .card').nth(1).click();
    await expect(carta.locator('.name')).toHaveText('Bomb (FF III)');
    await expect(carta.locator('img')).toHaveAttribute('src', 'https://images.moogleapi.com/gen/monsters/8581.webp');
    expect(calls.ff).toBe(1);
    expect(calls.bloqueado ?? 0).toBe(0);
  });

  test('Persona é uma franquia à parte: as personas não aparecem mais no SMT', async ({ page }) => {
    // o saco sai de trás pra frente: no SMT o Arsène fica no topo, mas ele agora é do Persona e é ignorado
    const calls = await prepare(page, { storage: { 'pdx-bags': { persona: ['Arsène'], smt: ['Pixie', 'Arsène'] } } });
    await abrir(page);
    await expect(page.locator('#status')).toContainText(`SMT: ${CONTAGEM.smt} · Persona: ${CONTAGEM.persona}`);
    await expect(page.locator('#duelA option[value=persona]')).toHaveText('Persona');
    await expect(page.locator('#duelA option[value=smt]')).toHaveText('SMT');
    const carta = page.locator('#duelRow .card').nth(0);
    await page.selectOption('#duelA', 'persona');
    await expect(carta).toHaveAttribute('data-fr', 'persona');
    await expect(carta.locator('.name')).toHaveText('Arsène');
    await expect(carta.locator('.fr')).toHaveText(LABEL.persona);
    // as imagens do Persona ficam na mesma pasta das do SMT (public/smt/)
    await expect(carta.locator('img')).toHaveAttribute('src', 'smt/arsene.webp');
    await page.selectOption('#duelA', 'smt');
    await expect(carta).toHaveAttribute('data-fr', 'smt');
    await expect(carta.locator('.name')).toHaveText('Pixie');
    await expect(carta.locator('.fr')).toHaveText(LABEL.smt);
    // listas fixas do próprio site: nenhuma chamada a mais
    expect(calls.bloqueado ?? 0).toBe(0);
  });

  test('Digimon sem imagem busca o detalhe (resolve)', async ({ page }) => {
    // o saco de Digimon começa com o Betamon (sem imagem na listagem) no topo
    // Digimon carrega por último: assim nenhum desafiante é pré-sorteado (e descartado) antes de o duelo começar.
    const calls = await prepare(page, { atraso: { digimon: 500 }, storage: { 'pdx-bags': { digimon: ['Agumon', 'Betamon'] } } });
    await abrir(page);
    const card = page.locator('#duelRow .card').nth(1);
    await expect(card.locator('.name')).toHaveText('Betamon');
    await expect(card.locator('img')).toHaveAttribute('src', 'https://digi-api.com/images/digimon/w/Betamon.png');
    expect(calls['digimon-detalhe']).toBeGreaterThanOrEqual(1);
  });

  test('nomes de Pokémon passam por nice() e os filtros de JoJo/YGO/Bakugan/Deadlock valem', async ({ page }) => {
    // No topo de cada saco fica um nome que o filtro deveria ter tirado da lista: draw() ignora nome que não existe.
    const calls = await prepare(page, { atraso: { pokemon: 500 }, storage: { 'pdx-bags': {
      pokemon: ['Bulbasaur', 'Nidoran F'],
      jojo: ['Star Platinum', 'Star Platinum/Gallery', 'List of Stands', 'Stand sem imagem'],
      ygo: ['Dark Magician', 'Speed Duel Only Monster', 'Sheep Token', 'Spell Card'],
      bakugan: ['Drago', 'Angelo/Diablo Preyas'],
      deadlock: ['Infernus', 'Kali'],
      lol: ['Ahri'],
      overwatch: ['Ana'],
    } } });
    await abrir(page);
    await expect(page.locator('#duelRow .card').nth(0).locator('.name')).toHaveText('Nidoran F');
    await page.selectOption('#duelA', 'jojo');
    await expect(page.locator('#duelRow .card').nth(0).locator('.name')).toHaveText('Star Platinum');
    await page.selectOption('#duelA', 'ygo');
    await expect(page.locator('#duelRow .card').nth(0).locator('.name')).toHaveText('Dark Magician');
    await expect(page.locator('#duelRow .card').nth(0).locator('img')).toHaveAttribute('src', 'https://images.ygoprodeck.com/images/cards_cropped/900001.jpg');
    await page.selectOption('#duelA', 'bakugan');
    await expect(page.locator('#duelRow .card').nth(0).locator('.name')).toHaveText('Drago');
    // Deadlock: herói fora de seleção (player_selectable false) fica de fora
    await conferirRenders(page, RENDERS);
    expect(calls.renders).toBeGreaterThanOrEqual(2);
    expect(calls.bloqueado ?? 0).toBe(0);
  });

  test('wiki dos renders fora do ar: Overwatch e Deadlock ficam com a imagem da API', async ({ page }) => {
    const calls = await prepare(page, { semRenders: true, storage: { 'pdx-bags': { deadlock: ['Infernus'], lol: ['Ahri'], overwatch: ['Ana'] } } });
    await abrir(page);
    await expect(page.locator('#status')).toHaveText(statusEsperado());
    await conferirRenders(page, SEM_RENDERS);
    expect(calls.renders).toBeGreaterThanOrEqual(2);
    expect(calls.bloqueado ?? 0).toBe(0);
  });
});

// imagem esperada na carta de Infernus, Ahri e Ana (render da wiki, ou a imagem da API se a wiki falhar; o LoL não usa wiki)
const RENDERS = {
  deadlock: 'https://cdn.deadlock.wiki/thumb/Infernus_Render.png/500px-Infernus_Render.png',
  lol: 'https://cdn.communitydragon.org/latest/champion/103/splash-art/centered',
  overwatch: /^https:\/\/static\.wikia\.nocookie\.net\/overwatch_gamepedia\/images\/.+\/OW2_Ana\.png\//,
};
const SEM_RENDERS = {
  deadlock: 'https://assets-bucket.deadlock-api.com/assets-api-res/images/heroes/inferno_card.webp',
  lol: 'https://cdn.communitydragon.org/latest/champion/103/splash-art/centered',
  overwatch: /^https:\/\/d15f34w2p8l1cc\.cloudfront\.net\/overwatch\/985b06be[0-9a-f]+\.png$/,
};
async function conferirRenders(page: Page, img: Record<'deadlock' | 'lol' | 'overwatch', string | RegExp>) {
  const carta = page.locator('#duelRow .card').nth(0);
  for (const [fr, nome] of [['deadlock', 'Infernus'], ['lol', 'Ahri'], ['overwatch', 'Ana']] as const) {
    await page.selectOption('#duelA', fr);
    await expect(carta.locator('.name')).toHaveText(nome);
    await expect(carta.locator('img')).toHaveAttribute('src', img[fr]);
    // a imagem (com ou sem extensão no caminho) cai na rota de imagem falsa
    await expect(carta.locator('img')).toHaveJSProperty('complete', true);
    // a splash do LoL é horizontal e é recortada pra preencher a carta; as outras aparecem inteiras
    await expect(carta.locator('img')).toHaveCSS('object-fit', fr === 'lol' ? 'cover' : 'contain');
  }
}

test.describe('Pokémon: Megas e formas regionais', () => {
  test('entram depois das espécies, com nome oficial e a arte oficial da forma', async ({ page }) => {
    // o atraso faz a lista do Pokémon chegar depois da do Digimon, como no teste do nice(): o primeiro sorteio já é o do duelo
    const calls = await prepare(page, { pokemonFormas: true, atraso: { pokemon: 500 }, storage: { 'pdx-bags': { pokemon: ['Alolan Raichu'] } } });
    await abrir(page);
    // 40 espécies da fixture + 7 formas (a totem e o Pikachu de fantasia ficam de fora)
    await expect(page.locator('#status')).toContainText('Pokémon: 47');
    const carta = page.locator('#duelRow .card').nth(0);
    await expect(carta.locator('.name')).toHaveText('Alolan Raichu');
    await expect(carta.locator('img')).toHaveAttribute('src', /official-artwork\/10100\.png$/);
    expect(calls['pokemon-formas']).toBe(1);
    expect(calls.bloqueado ?? 0).toBe(0);
  });
});
