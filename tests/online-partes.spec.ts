// Monstro em partes online (transporte local), com 2 jogadores: a imagem do personagem é dividida em duas metades
// (uma em cima, outra embaixo), cada um vê o recorte da sua e desenha nela, num quadro compartilhado. Nada pinta fora
// da própria área. Com "ao vivo", os traços aparecem na hora no quadro do outro; sem, só na revelação. Os dois marcam
// "Terminei a minha parte" e aparece o monstro montado ao lado do original.
import { test, expect, type Page } from '@playwright/test';
import { entrar, muitosTracos, rabiscar, sala, semRede, tinta, tracar, type Regiao } from './online-quadro';

const Q = '#onPtQuadro';
type Area = { x: number; y: number; w: number; h: number };

/** A área do jogador (frações da folha), tirada do recorte: um quadrado ampliado e deslocado até o pedaço dele. */
async function areaDe(p: Page): Promise<Area> {
  const s = await p.locator('#onPtRecorte > div').evaluate(el => {
    const st = (el as HTMLElement).style;
    return [st.width, st.height, st.left, st.top].map(v => parseFloat(v));
  });
  const [W, H, L, T] = s as [number, number, number, number];
  const w = 100 / W, h = 100 / H;
  return { x: Math.abs((-L / 100) * w), y: Math.abs((-T / 100) * h), w, h };
}
// Enquanto desenham, cada quadro enquadra a área do jogador: com metades, a folha inteira cabe e fica centrada com 94%
// do tamanho (3% de margem de cada lado). Na revelação, a folha inteira ocupa o quadro.
const naTela = (f: number) => 0.03 + 0.94 * f;
/** Ponto da área (frações dela) na tela de quem está desenhando. */
const ponto = (a: Area, fx: number, fy: number): [number, number] => [naTela(a.x + fx * a.w), naTela(a.y + fy * a.h)];
/** A área no canvas enquanto desenham. */
const regiao = (a: Area): Regiao => [naTela(a.x), naTela(a.y), naTela(a.x + a.w), naTela(a.y + a.h)];
/** Rabisca na própria área (no meio, ou com o centro em `fx` da largura dela). */
async function rabiscarNaArea(p: Page, a: Area, fx = 0.5, r = 0.12) {
  const [cx, cy] = ponto(a, fx, 0.5);
  await rabiscar(p, Q, { cx, cy, r });
}
/** Um pedaço da área (frações dela) na tela de quem está desenhando. */
const pedaco = (a: Area, fx0: number, fx1: number): Regiao => [naTela(a.x + fx0 * a.w), naTela(a.y), naTela(a.x + fx1 * a.w), naTela(a.y + a.h)];
/** O mesmo pedaço na revelação (a folha inteira ocupa o quadro). */
const pedacoNaRevelacao = (a: Area, fx0: number, fx1: number): Regiao => [a.x + fx0 * a.w, a.y, a.x + fx1 * a.w, a.y + a.h];
const CIMA: Regiao = [0, 0, 1, 0.5];
const BAIXO: Regiao = [0, 0.5, 1, 1];

/** Sala de 2 com 1 rodada e sem limite de tempo; devolve os jogadores e as áreas de cada um, já desenhando. */
async function comecar(context: Parameters<typeof sala>[0], aoVivo: boolean) {
  const [ana, beto] = await sala(context, ['Ana', 'Beto'], 'partes') as [Page, Page];
  await ana.locator('#onDesRodadasMenos').click(); // 2 -> 1 rodada (um Monstro)
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  if (!aoVivo) await ana.locator('#onPtAoVivo').uncheck();
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Desenho · Monstro em partes · Pokémon + Digimon · 1 rodada · sem limite de tempo');
  await expect(beto.locator('#onPtAoVivo')).toBeDisabled();
  await expect(beto.locator('#onPtAoVivo')).toBeChecked({ checked: aoVivo });
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator('#onPtRodada')).toHaveText('2 partes');
    // cada um vê só o recorte da sua parte; o original inteiro, só na revelação
    await expect(p.locator('#onPtRecorte')).toBeVisible();
    await expect(p.locator('#onPtRecorte img')).toHaveCount(1);
    await expect(p.locator('#onPtOriginal')).toHaveCount(0);
    // o recorte amplia no clique
    await p.locator('#onPtRecorte').click();
    await expect(p.locator('#refAmpliada .vv-recorte img')).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(p.locator('#refAmpliada')).toHaveCount(0);
    // quem já terminou (as áreas vêm em ordem sorteada)
    await expect(p.locator('#onPtProntos li')).toHaveCount(2);
    await expect(p.locator('#onPtProntos li.ok')).toHaveCount(0);
    await expect(p.locator('#onPtProntos')).toContainText(p === ana ? '… Ana (você)' : '… Beto (você)');
  }
  const aA = await areaDe(ana), aB = await areaDe(beto);
  // metades: uma em cima, a outra embaixo
  expect([aA, aB].map(a => [a.x, a.w, a.h])).toEqual([[0, 1, 0.5], [0, 1, 0.5]]);
  expect([aA.y, aB.y].sort()).toEqual([0, 0.5]);
  return { ana, beto, aA, aB };
}

/** Os dois marcam "Terminei a minha parte" e o desenho montado aparece ao lado do original. */
async function terminar(ana: Page, beto: Page) {
  await ana.locator('#onPtPronto').click();
  await expect(ana.locator('#onPtPronto')).toHaveText('Voltar a mexer');
  await expect(ana.locator(`${Q}[data-travado]`)).toHaveCount(1);
  await expect(beto.locator('#onPtProntos li.ok')).toHaveText('✓ Ana');
  await expect(beto.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  await beto.locator('#onPtPronto').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
    await expect(p.locator('#onPtOriginal')).toBeVisible();
    await expect(p.locator('#onPtRecorte')).toHaveCount(0);
    await expect(p.locator('#onPtPronto')).toHaveCount(0);
    await expect(p.locator('.vv-faixa .vv-pedido')).toContainText('Era ');
  }
}

test('Monstro em partes ao vivo: cada um na sua metade, os traços aparecem no do outro e nada pinta fora da área', async ({ context }) => {
  test.setTimeout(120_000);
  const { ana, beto, aA, aB } = await comecar(context, true);

  // Ana risca na metade do Beto (fora da área dela: não pinta) e depois rabisca na dela
  await tracar(ana, Q, ponto(aB, 0.15, 0.5), ponto(aB, 0.6, 0.45));
  await rabiscarNaArea(ana, aA);
  expect(await tinta(ana, Q, regiao(aA))).toBeGreaterThan(100);
  expect(await tinta(ana, Q, regiao(aB))).toBe(0);
  // ao vivo: o rabisco dela aparece no quadro do Beto; o traço de fora chegou antes e também não pinta lá
  await expect.poll(() => tinta(beto, Q, regiao(aA)), { timeout: 10_000 }).toBeGreaterThan(100);
  expect(await tinta(beto, Q, regiao(aB))).toBe(0);

  // e o do Beto aparece no da Ana
  await rabiscarNaArea(beto, aB);
  expect(await tinta(beto, Q, regiao(aB))).toBeGreaterThan(100);
  await expect.poll(() => tinta(ana, Q, regiao(aB)), { timeout: 10_000 }).toBeGreaterThan(100);

  await terminar(ana, beto);
  // a folha inteira no quadro: as duas metades desenhadas, nos dois
  for (const p of [ana, beto]) {
    await expect.poll(() => tinta(p, Q, CIMA), { timeout: 10_000 }).toBeGreaterThan(100);
    await expect.poll(() => tinta(p, Q, BAIXO), { timeout: 10_000 }).toBeGreaterThan(100);
  }
  const nome = (await ana.locator('.vv-faixa .vv-pedido b').textContent())!.trim();

  // cada aparelho guarda a imagem do monstro montado um pouco depois da revelação (pra galeria do fim)
  await ana.waitForTimeout(1500);
  await expect(beto.locator('#onPtProxima')).toHaveCount(0);
  await expect(ana.locator('#onPtProxima')).toHaveText('Ver todos os monstros');
  await ana.locator('#onPtProxima').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('.vv-par')).toHaveCount(1);
    await expect(p.locator('.vv-par img')).toHaveCount(2);
    await expect(p.locator('.vv-par img').first()).toHaveAttribute('src', /^data:image\//);
    await expect(p.locator('.vv-par figcaption')).toHaveText(`Rodada 1: ${nome}`);
  }
});

test('Monstro em partes sem "ao vivo": ninguém vê a parte do outro até a revelação', async ({ context }) => {
  test.setTimeout(120_000);
  const { ana, beto, aA, aB } = await comecar(context, false);

  // Ana desenha e termina; o Beto não vê nada
  await rabiscarNaArea(ana, aA);
  expect(await tinta(ana, Q, regiao(aA))).toBeGreaterThan(100);
  await ana.locator('#onPtPronto').click();
  await expect(beto.locator('#onPtProntos li.ok')).toHaveText('✓ Ana');
  await beto.bringToFront();
  await beto.waitForTimeout(1000);
  expect(await tinta(beto, Q)).toBe(0);

  // Beto desenha; a Ana (o host, que repassa os traços) também não vê
  await rabiscarNaArea(beto, aB);
  expect(await tinta(beto, Q, regiao(aB))).toBeGreaterThan(100);
  expect(await tinta(beto, Q, regiao(aA))).toBe(0);
  await ana.bringToFront();
  await ana.waitForTimeout(1000);
  expect(await tinta(ana, Q, regiao(aB))).toBe(0);

  // revelação: o quadro inteiro chega pros dois
  await beto.locator('#onPtPronto').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
    await expect(p.locator('#onPtOriginal')).toBeVisible();
    await expect.poll(() => tinta(p, Q, CIMA), { timeout: 10_000 }).toBeGreaterThan(100);
    await expect.poll(() => tinta(p, Q, BAIXO), { timeout: 10_000 }).toBeGreaterThan(100);
  }
});

test('jogo novo depois do lobby começa com o quadro limpo pra todos (nada do jogo anterior)', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await sala(context, ['Ana', 'Beto'], 'partes') as [Page, Page];
  await ana.locator('#onDesRodadasMenos').click(); // 1 rodada
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15_000 });
    // a área de cada um é sorteada: rabisca nas duas metades (fora da sua não pinta)
    await rabiscar(p, Q, { cx: 0.5, cy: 0.25, r: 0.1 });
    await rabiscar(p, Q, { cx: 0.5, cy: 0.75, r: 0.1 });
  }
  for (const p of [ana, beto]) await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBeGreaterThan(1000);
  for (const p of [ana, beto]) await p.locator('#onPtPronto').click();
  await expect(ana.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
  await ana.locator('#onPtProxima').click();
  await ana.locator('#onPtProximaPartida').click();
  await ana.locator('#onLobbyBtn').click();
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15_000 });
  }
  await ana.waitForTimeout(1500); // tempo pra qualquer traço velho chegar, se fosse chegar
  for (const p of [ana, beto]) expect(await tinta(p, Q)).toBe(0);
});

test('Monstro sem "ao vivo" com mais de 200 traços: na revelação o outro recebe todos (a lista vai em lotes)', async ({ context }) => {
  test.setTimeout(240_000);
  const { ana, beto, aA, aB } = await comecar(context, false);
  // a Ana (host) faz 210 traços: a lista inteira passa de uma mensagem. Os 11 últimos ficam à direita da área dela
  // (são os que vão no segundo lote)
  await muitosTracos(ana, Q, 199, pedaco(aA, 0.05, 0.6));
  await muitosTracos(ana, Q, 11, pedaco(aA, 0.72, 0.95));
  await rabiscarNaArea(beto, aB);
  await ana.locator('#onPtPronto').click();
  await expect(beto.locator('#onPtProntos li.ok')).toHaveCount(1);
  await beto.locator('#onPtPronto').click();
  for (const p of [ana, beto]) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
  const tudo = pedacoNaRevelacao(aA, 0, 1), ultimos = pedacoNaRevelacao(aA, 0.7, 1);
  await expect.poll(() => tinta(ana, Q, ultimos), { timeout: 10_000 }).toBeGreaterThan(100);
  const naAna = { tudo: await tinta(ana, Q, tudo), ultimos: await tinta(ana, Q, ultimos) };
  // o Beto vê a parte da Ana inteira, inclusive os últimos traços
  await expect.poll(() => tinta(beto, Q, ultimos), { timeout: 10_000 }).toBeGreaterThan(naAna.ultimos * 0.95);
  expect(await tinta(beto, Q, tudo)).toBeGreaterThan(naAna.tudo * 0.95);
  await expect.poll(() => tinta(ana, Q, aB.y < 0.5 ? CIMA : BAIXO), { timeout: 10_000 }).toBeGreaterThan(100);
});

test('Monstro sem "ao vivo": quem recarrega a página no meio continua vendo a própria parte (e não a dos outros)', async ({ context }) => {
  test.setTimeout(120_000);
  const { ana, beto, aA, aB } = await comecar(context, false);
  await rabiscarNaArea(ana, aA);
  await rabiscarNaArea(beto, aB);
  const antes = await tinta(beto, Q, regiao(aB));
  expect(antes).toBeGreaterThan(100);
  await beto.reload();
  await expect(beto.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar', { timeout: 20_000 });
  await expect(beto.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(() => tinta(beto, Q, regiao(aB)), { timeout: 10_000 }).toBeGreaterThan(antes * 0.95);
  expect(await tinta(beto, Q, regiao(aA))).toBe(0);
  // continua desenhando por cima do que voltou; na revelação, a Ana vê a parte dele inteira
  await rabiscarNaArea(beto, aB, 0.8, 0.08);
  await beto.locator('#onPtPronto').click();
  await ana.locator('#onPtPronto').click();
  for (const p of [ana, beto]) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
  await expect.poll(() => tinta(ana, Q, pedacoNaRevelacao(aB, 0, 0.66)), { timeout: 10_000 }).toBeGreaterThan(100);
  await expect.poll(() => tinta(ana, Q, pedacoNaRevelacao(aB, 0.75, 0.9)), { timeout: 10_000 }).toBeGreaterThan(20);
});

test('Monstro ao vivo: o que foi feito ou desfeito com a conexão caída chega quando ela volta', async ({ context }) => {
  test.setTimeout(120_000);
  const { ana, beto, aB } = await comecar(context, true);
  const esquerda = pedaco(aB, 0, 0.45), direita = pedaco(aB, 0.55, 1);
  // um rabisco à esquerda, com a conexão boa: a Ana vê
  await rabiscarNaArea(beto, aB, 0.25, 0.08);
  await expect.poll(() => tinta(ana, Q, esquerda), { timeout: 10_000 }).toBeGreaterThan(50);
  // a rede do Beto cai: o host percebe e o Beto tenta reconectar
  await semRede(beto);
  await expect(beto.locator('#onBanner')).toContainText('reconectar', { timeout: 15_000 });
  // sem conexão, ele desfaz o da esquerda (o círculo e o risco; o ponteiro ainda está sobre o quadro) e faz outro à direita
  await beto.bringToFront();
  await beto.keyboard.press('Control+z');
  await beto.keyboard.press('Control+z');
  await expect.poll(() => tinta(beto, Q, esquerda)).toBe(0);
  await rabiscarNaArea(beto, aB, 0.75, 0.08);
  expect(await tinta(ana, Q, direita)).toBe(0);
  // a rede volta: a Ana passa a ver o quadro do Beto como ele está
  await semRede(beto, false);
  await expect(beto.locator('#onBanner')).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(() => tinta(ana, Q, direita), { timeout: 10_000 }).toBeGreaterThan(50);
  await expect.poll(() => tinta(ana, Q, esquerda), { timeout: 10_000 }).toBe(0);
  // e o Beto continua com o dele
  expect(await tinta(beto, Q, direita)).toBeGreaterThan(50);
  expect(await tinta(beto, Q, esquerda)).toBe(0);
});

test('Monstro: quem entra na revelação vê o monstro, e quem entra no fim vê a imagem dele na galeria', async ({ context }) => {
  test.setTimeout(120_000);
  const { ana, beto, aA, aB } = await comecar(context, false);
  const code = (await ana.locator('#onRoomCode').textContent())!;
  await rabiscarNaArea(ana, aA);
  await rabiscarNaArea(beto, aB);
  await terminar(ana, beto);
  const caio = await entrar(context, 3, code, 'Caio');
  await expect(caio.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
  for (const r of [CIMA, BAIXO]) await expect.poll(() => tinta(caio, Q, r), { timeout: 10_000 }).toBeGreaterThan(100);
  // o host guarda a imagem do monstro montado um pouco depois da revelação
  await ana.waitForTimeout(1500);
  await ana.locator('#onPtProxima').click();
  const davi = await entrar(context, 4, code, 'Davi');
  for (const p of [ana, beto, caio, davi]) {
    await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('.vv-par .vv-carregando')).toHaveCount(0);
    await expect(p.locator('.vv-par img').first()).toHaveAttribute('src', /^data:image\//);
  }
  // quem chegou recarregando também
  await davi.reload();
  await expect(davi.locator('#onPt')).toHaveAttribute('data-passo', 'fim', { timeout: 20_000 });
  await expect(davi.locator('.vv-par img').first()).toHaveAttribute('src', /^data:image\//);
});

test('quem estava fora quando o host voltou ao lobby não traz o quadro do jogo anterior pro novo', async ({ context }) => {
  test.setTimeout(180_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'partes');
  const [ana, , caio] = todos as [Page, Page, Page];
  await ana.locator('#onDesRodadasMenos').click(); // 1 rodada
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  await ana.locator('#onPtAoVivo').uncheck();
  await ana.locator('#onStart').click();
  for (const p of todos) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  for (const p of todos) await rabiscarNaArea(p, await areaDe(p), 0.5, 0.08);
  for (const p of todos) await p.locator('#onPtPronto').click();
  for (const p of todos) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
  await expect.poll(() => tinta(caio, Q), { timeout: 10_000 }).toBeGreaterThan(300);
  // a rede do Caio cai; enquanto isso o host fecha o jogo, volta ao lobby e começa outro (o mesmo nº de partida)
  await semRede(caio);
  await expect(caio.locator('#onBanner')).toContainText('reconectar', { timeout: 15_000 });
  await ana.locator('#onPtProxima').click();
  await ana.locator('#onPtProximaPartida').click();
  await ana.locator('#onLobbyBtn').click();
  await ana.locator('#onStart').click();
  await expect(ana.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  // a rede volta: o Caio cai no jogo novo (assistindo: entrou depois) com o quadro em branco
  await semRede(caio, false);
  await expect(caio.locator('#onBanner')).toHaveCount(0, { timeout: 20_000 });
  await expect(caio.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  await expect(caio.locator('.vv-faixa .vv-pedido')).toContainText('Você entrou depois');
  await expect(caio.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15_000 });
  await caio.waitForTimeout(1500);
  expect(await tinta(caio, Q)).toBe(0);
});

test('Monstro com tempo: no fim do tempo o relógio fica em 0 e o quadro trava até a revelação, mesmo com o estado chegando de novo', async ({ context }) => {
  test.setTimeout(150_000);
  const [ana, beto] = await sala(context, ['Ana', 'Beto'], 'partes') as [Page, Page];
  await ana.locator('#onDesRodadasMenos').click(); // 1 rodada
  await ana.locator('#onDesTempo button[data-n="45"]').click();
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  await rabiscarNaArea(beto, await areaDe(beto));
  await expect(beto.locator(`${Q}[data-travado]`)).toHaveCount(0);
  // o tempo acaba: 0 s, quadro travado, "Terminei" desligado; a folga (2 s) corre antes da revelação
  await expect(beto.locator('#onPtTempoResta')).toHaveText('0 s', { timeout: 60_000 });
  await expect(beto.locator(`${Q}[data-travado]`)).toHaveCount(1);
  await expect(beto.locator('#onPtPronto')).toBeDisabled();
  // na folga, um pedido de troca faz o host mandar o estado de novo (com restante 0): o relógio continua e o quadro, travado
  await beto.locator('#onPtTroca').click();
  await expect(beto.locator('#onPtTrocaStatus')).toContainText('1 de 2');
  await expect(beto.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  await expect(beto.locator('#onPtTempoResta')).toHaveText('0 s');
  await expect(beto.locator(`${Q}[data-travado]`)).toHaveCount(1);
  for (const p of [ana, beto]) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'revelar');
});
