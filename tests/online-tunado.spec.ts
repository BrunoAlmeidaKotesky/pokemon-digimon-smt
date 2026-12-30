// Tunado online (transporte local): o dono dá o tema (com franquia fixa ou livre), todos escrevem um texto, cada um escolhe
// um personagem pro texto de outra pessoa, cada um desenha por cima da imagem do personagem, e todos votam; os créditos
// só aparecem no resultado; os vencedores das rodadas fazem a final; no fim, o campeão, o placar e tudo o que foi feito.
// E os casos de sala: o host seguindo cada fase (sorteios, desenho que vai sozinho, quem ficou sem desenho concorre), quem
// entra no meio, quem sai e volta com o desenho, e o celular sem rolagem de lado.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';
import { abrir, entrar, rabiscar, tinta } from './online-quadro';

test.use({ reducedMotion: 'reduce' });

/** Sala com os jogadores (o primeiro é o host), já no modo Tunado, sem limite de tempo. */
async function sala(context: BrowserContext, nomes: string[]): Promise<Page[]> {
  await mockApis(context);
  await seedRandom(context, 7);
  const host = await abrir(context, 1);
  await host.locator('nav button', { hasText: 'Online' }).click();
  await host.locator('#onName').fill(nomes[0]!);
  await host.locator('#onCreate').click();
  await expect(host.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const code = (await host.locator('#onRoomCode').textContent())!;
  const ps = [host];
  for (let i = 1; i < nomes.length; i++) ps.push(await entrar(context, i + 1, code, nomes[i]!));
  await expect(host.locator('#onPlayers .chip')).toHaveCount(nomes.length);
  await host.locator('#onLobby [data-modo="tunado"]').click();
  for (const id of ['Tema', 'Texto', 'Escolher', 'Desenho']) await host.locator(`#onTunTempo${id} button[data-n="0"]`).click();
  return ps;
}
const chip = (p: Page, nome: string) => p.locator(`#onPlayers [data-nome="${nome}"]`);
const naFase = async (ps: Page[], passo: string) => { for (const p of ps) await expect(p.locator('#onTun')).toHaveAttribute('data-passo', passo, { timeout: 15_000 }); };
/** A página de quem é o dono do tema da rodada. */
async function donoDe(ps: Page[]): Promise<Page> {
  await naFase(ps, 'tema');
  for (const p of ps) if (await p.locator('#onTunCriar').count()) return p;
  throw new Error('ninguém é o dono do tema');
}
async function darTema(ps: Page[], tema: string, fr = 'livre') {
  const p = await donoDe(ps);
  await p.locator('#onTunTitulo').fill(tema);
  await p.locator(`#onTunTemaFr [data-fr="${fr}"]`).click();
  await p.locator('#onTunTemaOk').click();
  await naFase(ps, 'texto');
}
async function escrever(p: Page, t: string) {
  await p.locator('#onTunTexto').fill(t);
  await p.locator('#onTunTexto').press('Enter');
}
/** Escolhe na janela (que abre sozinha) o `n`-ésimo personagem; devolve o nome. */
async function escolher(p: Page, n = 0): Promise<string> {
  const carta = p.locator('#onTunJanela .gal-p').nth(n);
  await carta.click();
  const nome = (await carta.getAttribute('data-nome'))!;
  await expect(p.locator('#onTunMarcado')).toContainText(nome);
  await p.locator('#onTunConfirmar').click();
  await expect(p.locator('#onTunJanela')).toHaveCount(0);
  return nome;
}
async function desenhar(p: Page, cx = 0.5) {
  await rabiscar(p, '#onTunQuadro', { cx, cy: 0.5, r: 0.2 });
  await expect(p.locator('#onTunEnviar')).toBeEnabled();
  await p.locator('#onTunEnviar').click();
}
const carta = (p: Page, texto: string) => p.locator('#onTunCartas .tun-carta', { hasText: texto });
const votar = async (p: Page, texto: string) => { await carta(p, texto).locator('.btn').click(); };
/** O desenho na carta: o personagem embaixo e os traços por cima, carregados e transparentes nos cantos. */
async function temDesenho(c: ReturnType<Page['locator']>) {
  await expect(c.locator('.tun-base')).toBeVisible();
  const img = c.locator('.tun-tracos');
  await expect(img).toHaveAttribute('src', /^data:image\/(webp|png);base64,/);
  await expect.poll(() => img.evaluate(i => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await img.evaluate(i => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 100;
    const x = cv.getContext('2d')!;
    x.drawImage(i as HTMLImageElement, 0, 0, 100, 100);
    const d = x.getImageData(0, 0, 100, 100).data;
    let n = 0;
    for (let k = 3; k < d.length; k += 4) if (d[k]! > 100) n++;
    return { canto: d[3], tinta: n > 20 };
  })).toEqual({ canto: 0, tinta: true });
}

test('2 jogadores, a partida inteira: tema com franquia, textos trocados, desenho por cima, créditos, final e fim', async ({ context }) => {
  test.setTimeout(180_000);
  const ps = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  const [ana, beto] = ps;
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Tunado · cada um dá 1 tema · Pokémon, Digimon, JoJo · desenhar sem limite');
  await ana.locator('#onStart').click();

  // 1ª rodada: só Pokémon
  const dono = await donoDe(ps);
  const outro = dono === ana ? beto : ana;
  await expect(outro.locator('#onTunEspera')).toContainText('está criando o tema');
  await expect(dono.locator('#onTunTemaOk')).toBeDisabled();
  await dono.locator('#onTunSugerir').click();
  await expect(dono.locator('#onTunTitulo')).not.toHaveValue('');
  await darTema(ps, 'Eu casaria com...', 'pokemon');
  for (const p of ps) {
    await expect(p.locator('#onTunTema')).toContainText('Eu casaria com...');
    await expect(p.locator('#onTunTema')).toContainText('Só Pokémon');
  }
  await escrever(ana, 'verde e com asas');
  await expect(ana.locator('#onTunValendo')).toContainText('verde e com asas');
  await expect(chip(beto, 'Ana')).toContainText('✓ escreveu');
  await escrever(beto, 'rico e educado');

  // cada um recebe o texto do outro; só a franquia do tema, sem abas
  await naFase(ps, 'escolher');
  await expect(ana.locator('#onTunJanelaT')).toContainText('rico e educado');
  await expect(beto.locator('#onTunJanelaT')).toContainText('verde e com asas');
  await expect(ana.locator('#onTunJanela .gal-aba')).toHaveCount(0);
  await expect(ana.locator('#onTunGrade')).toHaveAttribute('data-fr', 'pokemon');
  const daAna = await escolher(ana, 1);
  await expect(chip(beto, 'Ana')).toContainText('✓ escolheu');
  const doBeto = await escolher(beto, 3);

  // o desenho: o texto e o personagem que o outro escolheu, com a imagem já no quadro
  await naFase(ps, 'desenhar');
  await expect(ana.locator('#onTunOrdem')).toContainText(doBeto);
  await expect(ana.locator('#onTunOrdem')).toContainText('verde e com asas');
  await expect(beto.locator('#onTunOrdem')).toContainText(daAna);
  await expect(ana.locator('#onTunEnviar')).toBeDisabled();
  await desenhar(ana, 0.4);
  await expect(ana.locator('#onTunEnviar')).toHaveText('✓ Enviado');
  await desenhar(beto, 0.6);

  // a votação: os dois, sem dizer de quem é cada um
  await naFase(ps, 'votar');
  for (const p of ps) {
    await expect(p.locator('#onTunCartas .tun-carta')).toHaveCount(2);
    await temDesenho(carta(p, 'verde e com asas'));
    await temDesenho(carta(p, 'rico e educado'));
    await expect(p.locator('#onTunCartas')).not.toContainText('Ana');
    await expect(p.locator('#onTunCartas')).not.toContainText('Beto');
  }
  await expect(carta(ana, 'verde e com asas').locator('.tun-meu')).toHaveText('seu desenho');
  await votar(ana, 'verde e com asas');
  await votar(beto, 'verde e com asas');
  await naFase(ps, 'resultado');
  await expect(beto.locator('#onTunVencedor')).toHaveText('O desenho de Ana venceu com 2 votos.');
  await expect(carta(beto, 'verde e com asas').locator('.tun-creditos li')).toHaveText([/desenho\s*Ana/, /texto\s*Ana/, /personagem\s*Beto/]);
  await expect(carta(beto, 'verde e com asas')).toHaveClass(/win/);
  // Ana: 2 votos + 2 do desenho + 1 do texto; Beto: 1 do personagem
  await expect(chip(beto, 'Ana')).toContainText('5 pontos');
  await expect(chip(beto, 'Beto')).toContainText('1 ponto');

  // 2ª rodada: o outro é o dono; franquia livre, com abas
  await ana.locator('#onTunSeguir').click();
  expect(await donoDe(ps)).toBe(outro);
  await darTema(ps, 'O pior colega de quarto');
  await escrever(ana, 'ronca muito');
  await escrever(beto, 'come tudo');
  await naFase(ps, 'escolher');
  await expect(ana.locator('#onTunJanela .gal-aba')).toHaveCount(3);
  await ana.locator('#onTunJanela [data-aba="jojo"]').click();
  await escolher(ana);
  await escolher(beto);
  await naFase(ps, 'desenhar');
  await desenhar(ana);
  await expect(ana.locator('#onTunEnviar')).toHaveText('✓ Enviado');
  await desenhar(beto);
  await naFase(ps, 'votar');
  await votar(ana, 'come tudo');
  await votar(beto, 'come tudo');
  await naFase(ps, 'resultado');
  await ana.locator('#onTunSeguir').click();

  // a final: os vencedores das duas rodadas
  await naFase(ps, 'votar');
  await expect(beto.locator('#onTunEtapa')).toHaveText('Final: os vencedores das rodadas');
  await temDesenho(carta(beto, 'verde e com asas'));
  await temDesenho(carta(beto, 'come tudo'));
  await votar(ana, 'come tudo');
  await votar(beto, 'come tudo');
  await naFase(ps, 'resultado');
  await ana.locator('#onTunSeguir').click();
  await naFase(ps, 'fim');
  for (const p of ps) {
    await expect(p.locator('#onTunCampea .tun-frase')).toContainText('come tudo');
    await expect(p.locator('#onTunCampea .tun-arte')).toHaveCount(2);
    await expect(p.locator('#onTunFim [data-galeria] .tun-carta')).toHaveCount(4);
    await expect(p.locator('#onTunFim [data-galeria] .tun-tracos')).toHaveCount(4);
  }
});

test('o host segue sem esperar e nada fica de fora: tema e personagem sorteados, desenho sozinho, quem entra no meio', async ({ context }) => {
  test.setTimeout(180_000);
  const ps = await sala(context, ['Ana', 'Beto', 'Caio']) as [Page, Page, Page];
  const [ana, beto, caio] = ps;
  await ana.locator('#onStart').click();
  await naFase(ps, 'tema');
  await expect(caio.locator('#onTunEncerrar')).toHaveCount(0);
  await ana.locator('#onTunEncerrar').click();
  await naFase(ps, 'texto');
  await expect(caio.locator('#onTunTema')).toContainText('Tema sorteado');
  // só o Beto escreve: o texto vai pros três
  await escrever(beto, 'cabeça de abacaxi');
  await expect(ana.locator('#onTunFaltam')).toContainText('Falta: Ana, Caio.');
  await ana.locator('#onTunEncerrar').click();
  await naFase(ps, 'escolher');
  for (const p of ps) await expect(p.locator('#onTunJanelaT')).toContainText('cabeça de abacaxi');
  // a Duda entra no meio: espera a próxima fase
  const duda = await entrar(context, 4, (await ana.locator('#onRoomCode').textContent())!, 'Duda');
  await expect(duda.locator('#onTunPlateia')).toBeVisible();
  await escolher(beto);
  await ana.locator('#onTunFechar').click();
  await ana.locator('#onTunEncerrar').click();
  // três trabalhos pra quatro pessoas: três desenham, uma assiste
  const todos = [ana, beto, caio, duda];
  await naFase(todos, 'desenhar');
  const com: Page[] = [];
  for (const p of todos) if (await p.locator('#onTunQuadro').count()) com.push(p);
  expect(com).toHaveLength(3);
  // um manda, um rabisca e não manda (vai sozinho quando o host encerra), um não faz nada
  await desenhar(com[0]!);
  await expect(com[0]!.locator('#onTunEnviar')).toHaveText('✓ Enviado');
  await rabiscar(com[1]!, '#onTunQuadro');
  await expect(com[1]!.locator('#onTunEnviar')).toBeEnabled();
  await ana.bringToFront();
  await ana.locator('#onTunEncerrar').click();
  await naFase(todos, 'votar');
  await expect(duda.locator('#onTunCartas .tun-carta')).toHaveCount(3);
  await expect(duda.locator('#onTunCartas [data-desenho="pronto"]')).toHaveCount(2);
  await expect(duda.locator('#onTunCartas [data-desenho="nenhum"]')).toHaveCount(1);
  for (const p of todos) await p.locator('#onTunCartas .tun-carta .btn').first().click();
  await naFase(todos, 'resultado');
  await expect(duda.locator('#onTunCartas')).toContainText('🎲 sorteado');
});

test('quem sai no meio volta com o desenho no quadro', async ({ context }) => {
  test.setTimeout(120_000);
  const ps = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  const [ana, beto] = ps;
  const code = (await ana.locator('#onRoomCode').textContent())!;
  await ana.locator('#onStart').click();
  await darTema(ps, 'Virou meu chefe');
  await escrever(ana, 'bravo');
  await escrever(beto, 'calmo');
  await naFase(ps, 'escolher');
  await escolher(ana);
  await escolher(beto);
  await naFase(ps, 'desenhar');
  await desenhar(beto);
  await expect(beto.locator('#onTunEnviar')).toHaveText('✓ Enviado');
  const antes = await tinta(beto, '#onTunQuadro');
  expect(antes).toBeGreaterThan(50);
  await beto.locator('#onLeave').click();
  await expect(chip(ana, 'Beto')).toHaveClass(/off/);
  await beto.locator('#onCode').fill(code);
  await beto.locator('#onJoin').click();
  await naFase([beto], 'desenhar');
  await expect(beto.locator('#onTunEnviar')).toHaveText('✓ Enviado');
  await expect.poll(() => tinta(beto, '#onTunQuadro'), { timeout: 15_000 }).toBeGreaterThan(antes / 2);
  await desenhar(ana);
  await naFase(ps, 'votar');
  await expect(beto.locator('#onTunCartas [data-desenho="pronto"]')).toHaveCount(2);
});

test('celular: todas as fases cabem na largura, sem rolagem de lado', async ({ context }) => {
  test.setTimeout(120_000);
  const ps = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  const [ana, beto] = ps;
  await beto.setViewportSize({ width: 390, height: 844 });
  const cabe = async () => expect(await beto.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await ana.locator('#onStart').click();
  await naFase(ps, 'tema');
  await cabe();
  await darTema(ps, 'Um tema comprido pra ver se cabe na tela do celular de pé');
  await cabe();
  await escrever(ana, 'umtextosemespaçonenhumquenãotemondequebraralinhadeumavez');
  await escrever(beto, 'curto');
  await naFase(ps, 'escolher');
  await expect(beto.locator('#onTunJanela .gal-p').first()).toBeVisible();
  await cabe();
  await escolher(ana);
  await escolher(beto);
  await naFase(ps, 'desenhar');
  await expect(beto.locator('#onTunQuadro .qd-folha')).toBeVisible();
  await cabe();
  await desenhar(beto);
  await expect(beto.locator('#onTunEnviar')).toHaveText('✓ Enviado');
  await desenhar(ana);
  await naFase(ps, 'votar');
  await cabe();
  await votar(ana, 'curto');
  await votar(beto, 'curto');
  await naFase(ps, 'resultado');
  await cabe();
});
