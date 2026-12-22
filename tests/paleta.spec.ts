// Aba Paleta: a imagem aparece por alguns segundos; depois a figura fica sem cor, dividida nas partes das cores
// principais, e a pessoa pinta cada parte (a figura recolorida muda junto). As imagens do Pokémon viram aqui um PNG
// sintético de três faixas (vermelho 50%, azul 30%, amarelo 20%, fundo transparente) com CORS liberado, então a paleta
// real e as partes são lidas no navegador e são conhecidas. Sem CORS, não dá pra recolorir: as franquias sem CORS ficam
// de fora, e personagem cuja imagem não deixa ler é trocado por outro.
import { test, expect, type Page } from '@playwright/test';
import zlib from 'node:zlib';
import { abrir, lerStorage, prepare, type MockOpts } from './helpers';

test.use({ reducedMotion: 'reduce' });

const VERMELHO = '#d6302a', AZUL = '#1f6fd1', AMARELO = '#f5d142';

/** PNG RGBA w×h a partir de `px(x, y)`. */
function png(w: number, h: number, px: (x: number, y: number) => [number, number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (w * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const rgb = (hex: string): [number, number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
/** Personagem de três faixas num quadrado de 40×40 no meio de 64×64 transparente. */
const TRES_FAIXAS = png(64, 64, (x, y) => {
  if (x < 12 || x >= 52 || y < 12 || y >= 52) return [0, 0, 0, 0];
  const f = (y - 12) / 40;
  return rgb(f < 0.5 ? VERMELHO : f < 0.8 ? AZUL : AMARELO);
});

type Cfg = { frs: string[]; rodadas: number; cores: number; olhar: number };
async function inicio(page: Page, cfg: Cfg, opts: MockOpts & { cors?: boolean; rotas?: (p: Page) => Promise<void> } = {}) {
  await prepare(page, { ...opts, storage: { 'pdx-paleta-v1': { v: 1, cfg, recordes: {}, partidas: 0 } } });
  if (opts.cors !== false) {
    // a arte oficial do Pokémon (raw.githubusercontent.com): a imagem sintética, com CORS
    await page.route(u => u.hostname === 'raw.githubusercontent.com', r =>
      r.fulfill({ status: 200, contentType: 'image/png', body: TRES_FAIXAS, headers: { 'access-control-allow-origin': '*' } }));
  }
  await opts.rotas?.(page);
  await abrir(page, './?aba=paleta');
  await expect(page.locator('#paleta')).toBeVisible();
}
/** Cor (RGBA) do pixel do canvas `sel` na posição relativa (fx, fy), de 0 a 1. */
function pixel(page: Page, sel: string, fx: number, fy: number) {
  return page.locator(sel).evaluate((c: HTMLCanvasElement, [fx, fy]) => {
    const d = c.getContext('2d')!.getImageData(Math.floor(fx! * c.width), Math.floor(fy! * c.height), 1, 1).data;
    return [d[0]!, d[1]!, d[2]!, d[3]!];
  }, [fx, fy]);
}
const imagemDoCanvas = (page: Page, sel: string) => page.locator(sel).evaluate((c: HTMLCanvasElement) => c.toDataURL());
/** Distância simples entre duas cores RGB (0 a 441). */
const dist = (a: number[], hex: string) => Math.hypot(a[0]! - parseInt(hex.slice(1, 3), 16), a[1]! - parseInt(hex.slice(3, 5), 16), a[2]! - parseInt(hex.slice(5, 7), 16));
/** Na imagem sintética, o meio de cada faixa (posição relativa no canvas de 64×64): vermelho, azul, amarelo. */
const MEIO = { vermelho: [0.5, 0.5 - 0.15], azul: [0.5, 0.6], amarelo: [0.5, 0.75] } as const;

/** Pinta a casa `i` com `hex` pelo campo hexadecimal. */
async function pintar(page: Page, i: number, hex: string) {
  await page.locator('#palCasas button').nth(i).click();
  await page.locator('#palHex').fill(hex);
  await expect(page.locator('#palCasas button').nth(i)).toHaveAttribute('data-cor', hex);
}

test.describe('Paleta', () => {
  test('link direto, configuração salva e franquias', async ({ page }) => {
    await inicio(page, { frs: ['pokemon', 'zelda'], rodadas: 5, cores: 4, olhar: 5 });
    await expect(page.locator('nav button.on')).toHaveText('Paleta');
    await expect(page.locator('#palRodadas button.on')).toHaveText('5');
    await expect(page.locator('#palCores button.on')).toHaveText('4');
    await expect(page.locator('#palOlhar button.on')).toHaveText('5 s');
    await expect(page.locator('#pal_pokemon')).toBeChecked();
    await expect(page.locator('#pal_zelda')).toBeChecked();
    await expect(page.locator('#pal_digimon')).not.toBeChecked();
    await expect(page.locator('#palRecordes')).toContainText('Recorde com 4 cores e 5 s: nenhum ainda');

    await page.locator('#palCores button[data-n="3"]').click();
    await page.locator('#palOlhar button[data-n="8"]').click();
    await page.locator('#palRodadas button[data-n="10"]').click();
    await page.locator('#pal_zelda').uncheck();
    await page.locator('#pal_digimon').check();
    await expect(page.locator('#palRecordes')).toContainText('Recorde com 3 cores e 8 s');
    const s = await lerStorage<{ cfg: Cfg }>(page, 'pdx-paleta-v1');
    expect(s!.cfg).toEqual({ frs: ['pokemon', 'digimon'], rodadas: 10, cores: 3, olhar: 8 });
    await page.reload();
    await expect(page.locator('#palCores button.on')).toHaveText('3');
    await expect(page.locator('#pal_digimon')).toBeChecked();

    // nenhuma franquia: não começa
    await page.locator('#pal_pokemon').uncheck();
    await page.locator('#pal_digimon').uncheck();
    await expect(page.locator('#palComecar')).toBeDisabled();
  });

  test('partida de 3 rodadas: olhar, pintar a figura, nota parte a parte, resumo e recorde', async ({ page }) => {
    await inicio(page, { frs: ['pokemon'], rodadas: 3, cores: 3, olhar: 3 });
    await page.locator('#palComecar').click();

    // olhando: nome, imagem e o tempo correndo
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'olhando');
    await expect(page.locator('#palRodada')).toHaveText('Rodada 1 de 3');
    await expect(page.locator('#palOlhando .pal-img img')).toBeVisible();
    await expect(page.locator('#palNome .fr')).toHaveText('Pokémon');
    await expect(page.locator('#palSegundos')).toHaveText(/^[1-3] s$/);
    const nome1 = (await page.locator('#palNome b').textContent())!;
    await page.locator('#palDecorei').click();

    // montando: a imagem original some e fica a figura recolorida, sem cor; 3 casas, uma por parte (da maior pra menor)
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'montando');
    await expect(page.locator('#palJogo img')).toHaveCount(0);
    const figura = page.locator('#palRecolorida');
    await expect(figura).toBeVisible();
    await expect(page.locator('#palCasas button')).toHaveCount(3);
    await expect(page.locator('#palCasas button').first()).toHaveAttribute('aria-pressed', 'true');
    // sem cor: cinza (r = g = b) com a forma, fundo transparente
    await expect.poll(async () => (await pixel(page, '#palRecolorida', ...MEIO.vermelho))[3]).toBe(255);
    for (const [fx, fy] of Object.values(MEIO)) {
      const [r, g, b] = await pixel(page, '#palRecolorida', fx, fy);
      expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThanOrEqual(3);
    }
    expect((await pixel(page, '#palRecolorida', 0.05, 0.05))[3]).toBe(0);
    // as casas começam sem cor (nada de ponto de graça): só confirma com todas pintadas
    await expect(page.locator('#palCasas button.vazia')).toHaveCount(3);
    await expect(page.locator('#palConfirmar')).toBeDisabled();
    await expect(page.locator('#palFaltam')).toHaveText('Falta pintar as casas 1, 2 e 3.');

    // tocar numa parte da figura escolhe a casa dela (e o contorno dela aparece na camada de cima)
    const caixa = (await figura.boundingBox())!;
    await figura.click({ position: { x: caixa.width * MEIO.amarelo[0], y: caixa.height * MEIO.amarelo[1] } });
    await expect(page.locator('#palCasas button').nth(2)).toHaveAttribute('aria-pressed', 'true');
    await figura.click({ position: { x: caixa.width * MEIO.azul[0], y: caixa.height * MEIO.azul[1] } });
    await expect(page.locator('#palCasas button').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#palCasas button').nth(2)).toHaveAttribute('aria-pressed', 'false');
    const realce = await page.locator('#palMontar .pal-realce').evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    });
    expect(realce).toBeGreaterThan(20);
    // tocar no fundo, longe da figura, não muda nada
    await figura.click({ position: { x: 2, y: 2 } });
    await expect(page.locator('#palCasas button').nth(1)).toHaveAttribute('aria-pressed', 'true');

    // a figura muda junto com a cor: pintar a casa 1 deixa a faixa azul azul, e só ela
    const antes = await imagemDoCanvas(page, '#palRecolorida');
    const vermelhoAntes = await pixel(page, '#palRecolorida', ...MEIO.vermelho);
    await page.locator('#palHex').fill(AZUL);
    await expect(page.locator('#palCasas button').nth(1)).toHaveAttribute('data-cor', AZUL);
    await expect.poll(() => imagemDoCanvas(page, '#palRecolorida')).not.toBe(antes);
    await expect.poll(async () => dist(await pixel(page, '#palRecolorida', ...MEIO.azul), AZUL)).toBeLessThan(12);
    expect(await pixel(page, '#palRecolorida', ...MEIO.vermelho)).toEqual(vermelhoAntes);
    // trocar de novo muda de novo
    const depois = await imagemDoCanvas(page, '#palRecolorida');
    await page.locator('#palHex').fill('#00aa00');
    await expect.poll(() => imagemDoCanvas(page, '#palRecolorida')).not.toBe(depois);
    await expect.poll(async () => dist(await pixel(page, '#palRecolorida', ...MEIO.azul), '#00aa00')).toBeLessThan(12);

    await pintar(page, 0, VERMELHO);
    await pintar(page, 1, AZUL);
    await expect(page.locator('#palFaltam')).toHaveText('Falta pintar a casa 3.');
    await pintar(page, 2, AMARELO);
    await expect(page.locator('#palFaltam')).toHaveCount(0);
    await expect.poll(async () => dist(await pixel(page, '#palRecolorida', ...MEIO.amarelo), AMARELO)).toBeLessThan(12);
    await page.locator('#palConfirmar').click();

    // resultado: o original ao lado da versão com as cores da pessoa; a real ao lado da sua, parte a parte; nota 10
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'resultado');
    await expect(page.locator('#palOriginal img')).toBeVisible();
    await expect(page.locator('#palOriginal')).toContainText('Original');
    await expect(page.locator('#palSuaVersao')).toBeVisible();
    await expect(page.locator('#palSua')).toContainText('Com as suas cores');
    for (const [k, hex] of [['vermelho', VERMELHO], ['azul', AZUL], ['amarelo', AMARELO]] as const) {
      await expect.poll(async () => dist(await pixel(page, '#palSuaVersao', MEIO[k][0], MEIO[k][1]), hex)).toBeLessThan(12);
    }
    await expect(page.locator('#palNota b')).toHaveText('10,0');
    const pares = page.locator('#palPares li');
    await expect(pares).toHaveCount(3);
    for (const [i, hex, pct] of [[0, VERMELHO, '50%'], [1, AZUL, '30%'], [2, AMARELO, '20%']] as const) {
      await expect(pares.nth(i)).toHaveAttribute('data-real', hex);
      await expect(pares.nth(i)).toHaveAttribute('data-sua', hex);
      await expect(pares.nth(i)).toContainText(`${pct} da figura`);
      await expect(pares.nth(i).locator('.pal-dica')).toHaveText('quase igual');
    }
    await expect(page.locator('#palPlacar')).toHaveText('10,0 pontos');

    // rodada 2: outro personagem, e a imagem some sozinha depois de 3 s
    await page.locator('#palSeguir').click();
    await expect(page.locator('#palRodada')).toHaveText('Rodada 2 de 3');
    await expect(page.locator('#palNome b')).not.toHaveText(nome1);
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'olhando');
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'montando', { timeout: 6000 });
    // tudo errado: preto, branco e verde
    await pintar(page, 0, '#000000');
    await pintar(page, 1, '#ffffff');
    await pintar(page, 2, '#00aa00');
    await page.locator('#palConfirmar').click();
    const nota2 = Number((await page.locator('#palNota b').textContent())!.replace(',', '.'));
    expect(nota2).toBeLessThan(3);
    await expect(page.locator('#palPares .pal-dica').first()).not.toHaveText('quase igual');

    // rodada 3: só o vermelho certo
    await page.locator('#palSeguir').click();
    await expect(page.locator('#palRodada')).toHaveText('Rodada 3 de 3');
    await page.locator('#palDecorei').click();
    await pintar(page, 0, VERMELHO);
    await pintar(page, 1, '#000000');
    await pintar(page, 2, '#ffffff');
    await page.locator('#palConfirmar').click();
    await expect(page.locator('#palSeguir')).toHaveText('Ver o resultado');
    await page.locator('#palSeguir').click();

    // resumo: total, média, novo recorde e as três rodadas
    await expect(page.locator('#palFinal')).toBeVisible();
    await expect(page.locator('#palTotal')).toContainText('de 30');
    await expect(page.locator('#palRecorde')).toContainText('Novo recorde com 3 cores e 3 s!');
    await expect(page.locator('#palLista li')).toHaveCount(3);
    await expect(page.locator('#palLista li').first()).toHaveAttribute('data-nome', nome1);
    await expect(page.locator('#palLista li').first().locator('.pal-lista-nota')).toHaveText('10,0');
    const s = await lerStorage<{ recordes: Record<string, { media: number; rodadas: number }>; partidas: number }>(page, 'pdx-paleta-v1');
    expect(s!.partidas).toBe(1);
    expect(s!.recordes['3c-3s']!.rodadas).toBe(3);
    expect(s!.recordes['3c-3s']!.media).toBeGreaterThan(3);

    // jogar de novo começa outra partida; abandonar volta pra configuração, com o recorde
    await page.locator('#palDeNovo').click();
    await expect(page.locator('#palRodada')).toHaveText('Rodada 1 de 3');
    await page.locator('#palSair').click();
    await expect(page.locator('#palConfig')).toBeVisible();
    await expect(page.locator('#palRecordes')).toContainText('Recorde com 3 cores e 3 s:');
    await expect(page.locator('#palRecordes')).toContainText('1 partida jogada');
  });

  test('personagem com menos cores que o pedido: só as casas que existem', async ({ page }) => {
    await inicio(page, { frs: ['pokemon'], rodadas: 3, cores: 5, olhar: 3 });
    await page.locator('#palComecar').click();
    await page.locator('#palDecorei').click();
    await expect(page.locator('#palCasas button')).toHaveCount(3);
    await expect(page.locator('#palMontar')).toContainText('Pinte as 3 cores principais');
  });

  test('imagem que não deixa ler os pixels (sem CORS): sorteia outro e, sem nenhum, avisa', async ({ page }) => {
    await inicio(page, { frs: ['pokemon'], rodadas: 3, cores: 3, olhar: 3 }, { cors: false });
    await page.locator('#palComecar').click();
    await expect(page.locator('#palErro')).toContainText('Não consegui ler as cores');
    await expect(page.locator('#palConfig')).toBeVisible();
  });

  test('franquias cujas imagens não deixam recolorir ficam de fora, com o aviso', async ({ page }) => {
    // configuração salva de antes, com o Final Fantasy e o JoJo marcados
    await inicio(page, { frs: ['ff', 'jojo', 'pokemon'], rodadas: 3, cores: 3, olhar: 3 });
    for (const k of ['jojo', 'ygo', 'ff', 'brainrot', 'deadlock']) {
      const chip = page.locator('#pal_' + k);
      await expect(chip).toBeDisabled();
      await expect(chip).not.toBeChecked();
      await expect(page.locator('#palFr label', { has: chip })).toHaveAttribute('title', 'a imagem dessa franquia não deixa recolorir');
    }
    // o LoL também fica de fora: a splash é uma cena com fundo, sem partes do personagem
    await expect(page.locator('#pal_lol')).toBeDisabled();
    await expect(page.locator('#palFr label', { has: page.locator('#pal_lol') })).toHaveAttribute('title', 'a arte dessa franquia é uma cena com fundo, sem partes do personagem pra pintar');
    for (const k of ['pokemon', 'digimon', 'zelda', 'minecraft', 'mario', 'dk', 'bakugan', 'kamenrider', 'overwatch', 'megaman', 'marvel', 'dc', 'smt', 'persona']) {
      await expect(page.locator('#pal_' + k)).toBeEnabled();
    }
    await expect(page.locator('#pal_pokemon')).toBeChecked();
    await expect(page.locator('#palFora')).toHaveText(/^Fora da Paleta: JoJo, Yu-Gi-Oh!, .*\(a imagem dessa franquia não deixa recolorir\); LoL \(a arte dessa franquia é uma cena com fundo, sem partes do personagem pra pintar\)\.$/);
    // só com elas marcadas, não começa
    await page.locator('#pal_pokemon').uncheck();
    await expect(page.locator('#palComecar')).toBeDisabled();
    await page.locator('#pal_pokemon').check();
    // e o sorteio nunca cai nelas
    await page.locator('#palComecar').click();
    await expect(page.locator('#palNome .fr')).toHaveText('Pokémon');
  });
});
