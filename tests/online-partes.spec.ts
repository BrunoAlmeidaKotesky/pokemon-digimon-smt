// Monstro em partes online (transporte local), com 2 jogadores: a imagem do personagem é dividida em duas metades
// (uma em cima, outra embaixo), cada um vê o recorte da sua e desenha nela, num quadro compartilhado. Nada pinta fora
// da própria área. Com "ao vivo", os traços aparecem na hora no quadro do outro; sem, só na revelação. Os dois marcam
// "Terminei a minha parte" e aparece o monstro montado ao lado do original.
import { test, expect, type Page } from '@playwright/test';
import { rabiscar, sala, tinta, tracar, type Regiao } from './online-quadro';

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
/** Rabisca no meio da própria área. */
async function rabiscarNaArea(p: Page, a: Area) {
  const [cx, cy] = ponto(a, 0.5, 0.5);
  await rabiscar(p, Q, { cx, cy, r: 0.12 });
}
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
