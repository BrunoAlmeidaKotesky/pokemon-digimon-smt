// Futebol com 2 aparelhos (transporte local): times, cotas, a bandeira que cada time desenha junto, escalação, a partida do host chegando no outro aparelho,
// encerrar, vitórias, jogar de novo, cair da sala e entrar no meio. As regras da partida têm os testes delas (src/futebol).
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';
import { rabiscar, tinta, tracar, type Regiao } from './online-quadro';

test.use({ reducedMotion: 'reduce' });

async function abrir(ctx: BrowserContext, n: number, sala?: string) {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}
async function entrar(ctx: BrowserContext, n: number, nome: string, codigo: string) {
  const p = await abrir(ctx, n, codigo);
  await p.locator('#onName').fill(nome);
  await p.locator('#onJoin').click();
  await expect(p.locator('#onPlayers')).toContainText(nome);
  return p;
}
async function salaFutebol(ctx: BrowserContext): Promise<[Page, Page, string]> {
  await mockApis(ctx);
  await seedRandom(ctx, 7);
  const ana = await abrir(ctx, 1);
  await ana.locator('nav button', { hasText: 'Online' }).click();
  await ana.locator('#onName').fill('Ana');
  await ana.locator('#onCreate').click();
  await expect(ana.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const codigo = (await ana.locator('#onRoomCode').textContent())!;
  const beto = await entrar(ctx, 2, 'Beto', codigo);
  await ana.locator('#onLobby [data-modo="futebol"]').click();
  return [ana, beto, codigo];
}
/** O campo está desenhado? Sem quadro do host, a tela fica de uma cor só. */
const desenhou = (p: Page) => expect.poll(() => p.locator('.fut-tela').evaluate((c: HTMLCanvasElement) => {
  const g = document.createElement('canvas').getContext('2d')!;
  g.canvas.width = 80; g.canvas.height = 50;
  g.drawImage(c, 0, 0, 80, 50);
  const d = g.getImageData(0, 0, 80, 50).data, s = new Set<number>();
  for (let i = 0; i < d.length; i += 4) s.add(((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4));
  return s.size;
}), { timeout: 20_000 }).toBeGreaterThan(12);
const passo = (p: Page, qual: string) => expect(p.locator('#onFut')).toHaveAttribute('data-passo', qual, { timeout: 15_000 });

test('do começo ao fim: times, escolha, escalação, partida, encerrar e jogar de novo', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await salaFutebol(context), todos = [ana, beto];
  await ana.locator('#onFutNMenos').click();
  await expect(beto.locator('#onStartBar .resumo b')).toContainText('4 contra 4');
  await expect(beto.locator('#onFutNMenos')).toBeDisabled();
  // as placas do campo são do host; os outros veem a lista
  const placa = ana.locator('#onFutPlacas input').first();
  await placa.fill('Pastel da Dona Lurdes');
  await placa.press('Enter');
  await expect(beto.locator('#onFutPlacas li').first()).toHaveText('Pastel da Dona Lurdes');
  await expect(beto.locator('#onFutPlacas input')).toHaveCount(0);
  await ana.locator('#onStart').click();
  for (const p of todos) await passo(p, 'times');
  await expect(ana.locator('#onPlayers [data-nome="Beto"]')).toContainText('Azul');
  // cada time é de quem está nele
  await expect(beto.locator('#onFutBase0')).toBeDisabled();
  await beto.locator('#onFutBase1').selectOption('gelo');
  await expect(ana.locator('#onFutBase1')).toHaveValue('gelo');
  await beto.locator('#onFutEscolher').click();
  const item = beto.locator('#onFutEscGrade [data-nome]').first(), nome = (await item.getAttribute('data-nome'))!;
  await item.click();
  await expect(beto.locator('#onFutEscPronto')).toContainText('1 de 4');
  await beto.locator('#onFutEscPronto').click();
  await expect(ana.locator('#onFutTimes')).toContainText('Já escolheram 1 personagem.');
  await beto.locator('#onFutPronto').click();
  await expect(ana.locator('#onPlayers [data-nome="Beto"]')).toContainText('✓ pronto');
  await ana.locator('#onFutPronto').click();
  // sem desenho nenhum, a bandeira é a lisa
  for (const p of todos) { await passo(p, 'bandeira'); await p.locator('#onFutBandeiraPronta').click(); }
  for (const p of todos) { await passo(p, 'escala'); await expect(p.locator('.fut-bandeira')).toHaveCount(0); }
  const nomes = beto.locator('.fut-time[data-time="1"] .nm b');
  await expect(nomes).toHaveCount(4);
  await expect(nomes.first()).toHaveText(nome);
  // o Beto tira o personagem dele do gol, e a Ana vê
  await beto.locator('.fut-time[data-time="1"] li button').nth(0).click();
  await beto.locator('.fut-time[data-time="1"] li button').nth(2).click();
  await expect(ana.locator('.fut-time[data-time="1"] .nm b').nth(2)).toHaveText(nome);
  await expect(beto.locator('#onFutJogar')).toHaveCount(0);
  await ana.locator('#onFutJogar').click();
  for (const p of todos) { await passo(p, 'jogar'); await desenhou(p); }
  await expect(beto.locator('.bol-rodape')).toContainText('Você joga no Azul');
  await expect(beto.locator('#onFutEncerrar')).toHaveCount(0);
  await ana.locator('#onFutEncerrar').click();
  for (const p of todos) { await passo(p, 'fim'); await expect(p.locator('#onFutPlacar li')).toHaveCount(2); }
  await ana.locator('#onFutDeNovo').click();
  for (const p of todos) await passo(p, 'times');
  await expect(beto.locator('#onFutEscolher')).toHaveText('Seus personagens: 1 de 4');
  await beto.locator('#onFutEntrar0').click();
  await expect(ana.locator('.fut-lado[data-time="0"] .fut-gente li')).toHaveCount(2);
  await ana.locator('#onLobbyBtn').click();
  for (const p of todos) await expect(p.locator('#onLobby [data-modo="futebol"]')).toHaveClass(/on/);
});

test('quem recarrega volta pra partida, e quem entra no meio assiste e joga a próxima', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto, codigo] = await salaFutebol(context);
  await ana.locator('#onStart').click();
  await ana.locator('#onFutPronto').click();
  // o Beto não mexe: o host fecha os times e ele joga com os sorteados
  await ana.locator('#onFutSeguir').click();
  await passo(beto, 'bandeira');
  await ana.locator('#onFutBandeiraSeguir').click();
  await ana.locator('#onFutJogar').click();
  await desenhou(beto);
  const caio = await entrar(context, 3, 'Caio', codigo);
  await desenhou(caio);
  await expect(caio.locator('.bol-rodape')).toContainText('Você está assistindo');
  await expect(ana.locator('#onPlayers [data-nome="Caio"]')).toContainText('assistindo');
  await beto.reload();
  await desenhou(beto);
  await expect(beto.locator('.bol-rodape')).toContainText('Você joga no Azul');
  await ana.locator('#onFutEncerrar').click();
  await passo(caio, 'fim');
  await ana.locator('#onFutDeNovo').click();
  await expect(caio.locator('#onFutPronto')).toBeVisible();
});

test('bandeira: o time desenha junto, o outro só vê na escalação, e ela vai pro campo', async ({ context }) => {
  test.setTimeout(150_000);
  const [ana, beto, codigo] = await salaFutebol(context), caio = await entrar(context, 3, 'Caio', codigo), todos = [ana, beto, caio];
  await ana.locator('#onStart').click();
  for (const p of todos) await p.locator('#onFutPronto').click();
  for (const p of todos) await passo(p, 'bandeira');
  await expect(ana.locator('#onFutDesenhar h3')).toHaveText('Desenhem a bandeira do Vermelho');
  await expect(beto.locator('#onFutDesenhar h3')).toHaveText('Desenhe a bandeira do Azul');
  // a Ana desenha de um lado e o Caio do outro, no mesmo quadro; o Beto, sozinho, no dele
  const esq: Regiao = [0, 0.17, 0.5, 0.83], dir: Regiao = [0.5, 0.17, 1, 0.83];
  await rabiscar(ana, '#onFutQuadro0', { cx: 0.25, r: 0.14 });
  await rabiscar(caio, '#onFutQuadro0', { cx: 0.75, r: 0.14 });
  for (const p of [ana, caio]) for (const r of [esq, dir]) await expect.poll(() => tinta(p, '#onFutQuadro0', r)).toBeGreaterThan(60);
  await tracar(beto, '#onFutQuadro1', [0.1, 0.5], [0.9, 0.5]);
  await expect(beto.locator('#onFutQuadro0')).toHaveCount(0);
  await expect(beto.locator('#onFutDesenhar .fut-bandeira')).toHaveCount(0);
  // quem recarrega volta com o desenho do time
  await caio.reload();
  for (const r of [esq, dir]) await expect.poll(() => tinta(caio, '#onFutQuadro0', r), { timeout: 20_000 }).toBeGreaterThan(60);
  await ana.locator('#onFutBandeiraPronta').click();
  await expect(beto.locator('#onFutBandeiraFaltam')).toContainText('1 de 3 prontos. Falta: Beto, Caio.');
  await ana.locator('#onFutBandeiraSeguir').click();
  const imagens = (p: Page) => p.locator('.fut-bandeira').evaluateAll(l => l.map(x => (x as HTMLImageElement).src));
  for (const p of todos) { await passo(p, 'escala'); await expect(p.locator('.fut-bandeira')).toHaveCount(2); }
  const vistas = await imagens(ana);
  expect(vistas[0]).toMatch(/^data:image\/webp;base64,/);
  expect(vistas[0]).not.toBe(vistas[1]);
  for (const p of [beto, caio]) expect(await imagens(p)).toEqual(vistas);
  await ana.locator('#onFutJogar').click();
  await desenhou(beto);
  // na próxima, o desenho continua lá pra quem quiser mexer
  await ana.locator('#onFutEncerrar').click();
  await ana.locator('#onFutDeNovo').click();
  await ana.locator('#onFutSeguir').click();
  for (const r of [esq, dir]) await expect.poll(() => tinta(ana, '#onFutQuadro0', r)).toBeGreaterThan(60);
  // desligada pelo host, a etapa some
  await ana.locator('#onLobbyBtn').click();
  await ana.locator('#onFutBandeira').uncheck();
  await ana.locator('#onStart').click();
  await ana.locator('#onFutSeguir').click();
  await passo(beto, 'escala');
  await expect(beto.locator('.fut-bandeira')).toHaveCount(0);
});
