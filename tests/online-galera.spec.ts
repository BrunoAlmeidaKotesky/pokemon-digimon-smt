// Top da galera com 2 participantes (transporte local): escolher na janela, rankings por franquia e a final.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';

test.use({ reducedMotion: 'reduce' });

async function abrir(ctx: BrowserContext, n: number, sala?: string) {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}
/** Host "Ana" cria a sala no modo Top da galera e "Beto" entra pelo link. */
async function salaGalera(ctx: BrowserContext, x: number): Promise<[Page, Page]> {
  await mockApis(ctx);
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
  await ana.locator('#onLobby [data-modo="galera"]').click();
  await ana.locator('#onGalX').fill(String(x));
  await expect(beto.locator('#onGalX')).toHaveValue(String(x));
  await expect(beto.locator('#onGalX')).toBeDisabled();
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText(`Top da galera · ${x} de cada franquia por pessoa · Pokémon, Digimon`);
  return [ana, beto];
}
const carta = (p: Page, nome: string) => p.locator(`#onGalGrade [data-nome="${nome}"]`);
const aba = (p: Page, fr: string) => p.locator(`#onGalJanela [data-aba="${fr}"]`);
async function marcar(p: Page, ...nomes: string[]) {
  for (const n of nomes) {
    await carta(p, n).click();
    await expect(carta(p, n)).toHaveAttribute('aria-pressed', 'true');
  }
}
const nomesDaGrade = (p: Page) => p.locator('#onGalGrade [data-nome]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.nome!));
/** Todos votam na primeira posição livre e o host avança; devolve quem foi posicionado. */
async function votar(todos: Page[]): Promise<string> {
  const [ana] = todos as [Page];
  const seq = await ana.locator('#onRankPlay').getAttribute('data-seq');
  const nome = (await ana.locator('#onRankNow .card .name').textContent())!.trim();
  for (const p of todos) {
    await expect(p.locator('#onRankPlay')).toHaveAttribute('data-seq', seq!);
    await p.locator('#onRankBoard li.free button').first().click();
  }
  await expect(ana.locator('#onResult')).toContainText('com 2 votos.');
  await expect(ana.locator('#onGalAutores')).toContainText('Escolha de ');
  await ana.locator('#onNext').click();
  return nome;
}

test('do começo ao fim: escolhas em segredo, repetido entra uma vez, um ranking por franquia e a final', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await salaGalera(context, 2);
  const todos = [ana, beto];
  await ana.locator('#onStart').click();
  // a janela abre sozinha pra todos, na primeira franquia
  for (const p of todos) {
    await expect(p.locator('#onGalJanela')).toBeVisible();
    await expect(aba(p, 'pokemon')).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#onGalGrade [data-nome]')).toHaveCount(40);
    await expect(p.locator('#onGalPronto')).toBeDisabled();
  }
  const [p1, p2, p3] = await nomesDaGrade(ana) as [string, string, string];
  await marcar(ana, p1, p2);
  await expect(aba(ana, 'pokemon')).toContainText('2/2');
  // cheio: outro não entra e a tela diz por quê
  await carta(ana, p3).click();
  await expect(ana.locator('#onGalConta')).toHaveText('Você já escolheu 2 de Pokémon. Tire um pra trocar.');
  await expect(carta(ana, p3)).toHaveAttribute('aria-pressed', 'false');
  // o Beto não vê o que a Ana marcou, só quantos
  await expect(beto.locator('#onPlayers [data-nome="Ana"]')).toContainText('escolhendo… 2');
  await expect(beto.locator('#onGalGrade [aria-pressed="true"]')).toHaveCount(0);

  await ana.locator('#onGalProxima').click();
  await expect(aba(ana, 'digimon')).toHaveAttribute('aria-selected', 'true');
  const [d1, d2] = await nomesDaGrade(ana) as [string, string];
  await marcar(ana, d1);
  await ana.locator('#onGalPronto').click();
  await expect(ana.locator('#onGalJanela')).toHaveCount(0);
  await expect(ana.locator('#onGalFaltam')).toHaveText('1 de 2 prontos. Falta: Beto.');

  await marcar(beto, p2, p3);
  await aba(beto, 'digimon').click();
  await marcar(beto, d1, d2);
  await beto.locator('#onGalPronto').click();

  // Pokémon: p1, p2 (dos dois) e p3; depois Digimon: d1 (dos dois) e d2
  for (const p of todos) await expect(p.locator('#onGalTitle')).toHaveText('Top 3 de Pokémon');
  const pk = [await votar(todos), await votar(todos), await votar(todos)];
  expect([...pk].sort()).toEqual([p1, p2, p3].sort());
  for (const p of todos) await expect(p.locator('#onGalTitle')).toHaveText('Top 2 de Digimon');
  const dg = [await votar(todos), await votar(todos)];
  expect([...dg].sort()).toEqual([d1, d2].sort());

  for (const p of todos) {
    await expect(p.locator('#onGalPrevia h2')).toHaveText('5 finalistas');
    await expect(p.locator('#onGalTops .rank-top h3')).toHaveText(['Top 3 de Pokémon', 'Top 2 de Digimon']);
    await expect(p.locator('#onGalTops .gal-passa')).toHaveCount(5);
  }
  await expect(beto.locator('#onGalFinal')).toHaveCount(0);
  await ana.locator('#onGalFinal').click();
  for (const p of todos) await expect(p.locator('#onGalTitle')).toHaveText('Final: top 5');
  const final: string[] = [];
  for (let i = 0; i < 5; i++) final.push(await votar(todos));
  expect([...final].sort()).toEqual([...pk, ...dg].sort());
  for (const p of todos) {
    await expect(p.locator('#onGalFim .gal-campeao .name')).toHaveText(final[0]!);
    expect((await p.locator('#onGalTopFinal li .nm').allTextContents()).map(s => s.trim())).toEqual(final);
  }
  await ana.locator('#onLobbyBtn').click();
  for (const p of todos) await expect(p.locator('#onLobby [data-modo="galera"]')).toHaveClass(/on/);
});

test('a janela: busca, filtro, só os escolhidos, tirar, fechar, mudar de ideia e o host começar sem esperar', async ({ context }) => {
  const [ana, beto] = await salaGalera(context, 3);
  await ana.locator('#onStart').click();
  const nomes = await nomesDaGrade(ana);
  await marcar(ana, nomes[0]!, nomes[1]!);

  // busca: o nome inteiro vem primeiro; sem ninguém, a tela avisa
  await ana.locator('#onGalBusca').fill(nomes[5]!.toLowerCase());
  await expect(ana.locator('#onGalGrade [data-nome]').first()).toHaveAttribute('data-nome', nomes[5]!);
  await ana.locator('#onGalBusca').fill('zzzz');
  await expect(ana.locator('#onGalNada')).toBeVisible();
  await ana.locator('#onGalLimpar').click();
  await expect(ana.locator('#onGalGrade [data-nome]')).toHaveCount(40);

  // filtro do catálogo: menos gente, e a contagem diz quantos
  const filtro = ana.locator('.gal-filtros select').first();
  await filtro.selectOption({ index: 1 });
  await expect(ana.locator('#onGalConta')).toHaveText(/^\d+ de 40 personagens$/);
  await ana.locator('#onGalLimpar').click();

  await ana.locator('#onGalSoMeus').click();
  expect(await nomesDaGrade(ana)).toEqual([nomes[0], nomes[1]]);
  await ana.locator('#onGalMarcados .gal-tag').first().click();
  await expect(ana.locator('#onGalGrade [data-nome]')).toHaveCount(1);
  await ana.locator('#onGalSoMeus').click();

  // Esc fecha sem perder nada; dá pra abrir de novo
  await ana.keyboard.press('Escape');
  await expect(ana.locator('#onGalJanela')).toHaveCount(0);
  await expect(ana.locator('#onGalMinhas')).toContainText(nomes[1]!);
  await ana.locator('#onGalAbrir').click();
  await expect(carta(ana, nomes[1]!)).toHaveAttribute('aria-pressed', 'true');
  await ana.locator('#onGalPronto').click();
  await expect(ana.locator('#onPlayers [data-nome="Ana"]')).toContainText('✓ pronto');
  await ana.locator('#onGalAbrir').click();
  await expect(ana.locator('#onPlayers [data-nome="Ana"]')).toContainText('escolhendo… 1');
  await marcar(ana, nomes[2]!);
  await ana.locator('#onGalFechar').click();

  // o Beto não escolheu ninguém: o host começa só com as da Ana
  await expect(beto.locator('#onGalSeguir')).toHaveCount(0);
  await ana.locator('#onGalSeguir').click();
  for (const p of [ana, beto]) await expect(p.locator('#onGalTitle')).toHaveText('Top 2 de Pokémon');
  await expect(beto.locator('#onGalJanela')).toHaveCount(0);
});

test('celular: a janela ocupa a tela, com três por linha e sem rolagem de lado', async ({ context }) => {
  const [ana] = await salaGalera(context, 3);
  await ana.setViewportSize({ width: 390, height: 844 });
  await ana.locator('#onStart').click();
  await expect(ana.locator('#onGalGrade [data-nome]')).toHaveCount(40);
  const m = await ana.locator('#onGalJanela').evaluate(d => {
    const c = [...d.querySelectorAll('.gal-grade li')].map(x => Math.round(x.getBoundingClientRect().top));
    const rolo = d.querySelector('.gal-rolo')!;
    return { w: d.getBoundingClientRect().width, h: d.getBoundingClientRect().height, linha: c.filter(y => y === c[0]).length, sobra: rolo.scrollWidth - rolo.clientWidth, grade: rolo.clientHeight };
  });
  expect(m).toMatchObject({ w: 390, h: 844, linha: 3, sobra: 0 });
  // sobra pelo menos metade da tela pra grade
  expect(m.grade).toBeGreaterThan(422);
});
