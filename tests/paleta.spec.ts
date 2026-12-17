// Aba Paleta: a imagem aparece por alguns segundos, some, e a pessoa monta as cores principais do personagem.
// As imagens do Pokémon viram aqui um PNG sintético de três faixas (vermelho 50%, azul 30%, amarelo 20%, fundo
// transparente) com CORS liberado, então a paleta real é lida no navegador e é conhecida. Sem CORS e sem arquivo
// pré-calculado, não há paleta; com o arquivo (public/paleta/<chave>.json), vale o arquivo.
import { test, expect, type Page } from '@playwright/test';
import zlib from 'node:zlib';
import { abrir, fixture, lerStorage, prepare, type MockOpts } from './helpers';
import { hashTexto } from '../src/paleta/cor';
import { codificar } from '../src/paleta/extrair';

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
/** Pinta a casa `i` com `hex` pelo campo hexadecimal. */
async function pintar(page: Page, i: number, hex: string) {
  await page.locator('#palCasas button').nth(i).click();
  await page.locator('#palHex').fill(hex);
  await expect(page.locator('#palCasas button').nth(i)).toHaveAttribute('data-cor', hex);
}

test.describe('Paleta', () => {
  test('link direto, configuração salva e franquias', async ({ page }) => {
    await inicio(page, { frs: ['pokemon', 'lol'], rodadas: 5, cores: 4, olhar: 5 });
    await expect(page.locator('nav button.on')).toHaveText('Paleta');
    await expect(page.locator('#palRodadas button.on')).toHaveText('5');
    await expect(page.locator('#palCores button.on')).toHaveText('4');
    await expect(page.locator('#palOlhar button.on')).toHaveText('5 s');
    await expect(page.locator('#pal_pokemon')).toBeChecked();
    await expect(page.locator('#pal_lol')).toBeChecked();
    await expect(page.locator('#pal_digimon')).not.toBeChecked();
    await expect(page.locator('#palRecordes')).toContainText('Recorde com 4 cores e 5 s: nenhum ainda');

    await page.locator('#palCores button[data-n="3"]').click();
    await page.locator('#palOlhar button[data-n="8"]').click();
    await page.locator('#palRodadas button[data-n="10"]').click();
    await page.locator('#pal_lol').uncheck();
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

  test('partida de 3 rodadas: olhar, montar, nota cor a cor, resumo e recorde', async ({ page }) => {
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

    // montando: a imagem some; 3 casas; a ordem não importa
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'montando');
    await expect(page.locator('#palJogo img')).toHaveCount(0);
    await expect(page.locator('#palCasas button')).toHaveCount(3);
    await expect(page.locator('#palCasas button').first()).toHaveAttribute('aria-pressed', 'true');
    // as casas começam sem cor (nada de ponto de graça): só confirma com todas pintadas
    await expect(page.locator('#palCasas button.vazia')).toHaveCount(3);
    await expect(page.locator('#palConfirmar')).toBeDisabled();
    await expect(page.locator('#palFaltam')).toHaveText('Falta pintar as casas 1, 2 e 3.');
    await pintar(page, 0, AMARELO);
    await pintar(page, 1, VERMELHO);
    await expect(page.locator('#palFaltam')).toHaveText('Falta pintar a casa 3.');
    await pintar(page, 2, AZUL);
    await expect(page.locator('#palFaltam')).toHaveCount(0);
    await page.locator('#palConfirmar').click();

    // resultado: a imagem de novo, a real ao lado da sua (da que ocupa mais área pra menos), nota 10
    await expect(page.locator('#palJogo')).toHaveAttribute('data-fase', 'resultado');
    await expect(page.locator('#palResultado .pal-img img')).toBeVisible();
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
    await expect(page.locator('#palMontar')).toContainText('Monte as 3 cores principais');
  });

  test('imagem sem CORS e sem arquivo pré-calculado: não dá pra jogar, e avisa', async ({ page }) => {
    await inicio(page, { frs: ['pokemon'], rodadas: 3, cores: 3, olhar: 3 }, { cors: false });
    await page.locator('#palComecar').click();
    await expect(page.locator('#palErro')).toContainText('Não consegui ler as cores');
    await expect(page.locator('#palConfig')).toBeVisible();
  });

  test('franquia sem CORS usa o arquivo pré-calculado, conferindo o endereço da imagem', async ({ page }) => {
    // Final Fantasy com 3 monstros: as imagens (aqui, o PNG cinza dos mocks) não deixam ler os pixels; o arquivo tem a
    // paleta dos 3, mas a de um deles é de outra imagem (hash errado), então ele não pode ser sorteado
    const lista = fixture<[string, string, string][]>('ff-list.json').slice(0, 3);
    const nome = ([n, j]: [string, string, string]) => `${n} (${j})`;
    const bons = lista.slice(0, 2), ruim = lista[2]!;
    const itens: Record<string, string> = Object.fromEntries(bons.map(x => [nome(x), codificar(hashTexto(x[2]), [{ hex: '#112233', w: 0.6 }, { hex: '#ddeeff', w: 0.4 }])]));
    itens[nome(ruim)] = codificar(hashTexto(ruim[2] + '?outra'), [{ hex: '#ff0000', w: 0.5 }, { hex: '#00ff00', w: 0.5 }]);
    const corpo = (b: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    await inicio(page, { frs: ['ff'], rodadas: 3, cores: 3, olhar: 3 }, {
      cors: false,
      rotas: async p => {
        await p.route(u => u.pathname.endsWith('/ff/list.json'), r => r.fulfill(corpo(lista)));
        await p.route(u => u.pathname.endsWith('/paleta/index.json'), r => r.fulfill(corpo({ v: 1, frs: ['ff'] })));
        await p.route(u => u.pathname.endsWith('/paleta/ff.json'), r => r.fulfill(corpo({ v: 1, itens })));
      },
    });
    await page.locator('#palComecar').click();
    for (let i = 1; i <= 2; i++) {
      await page.locator('#palDecorei').click();
      expect(bons.map(nome)).toContain(await page.locator('#palNome b').textContent());
      await expect(page.locator('#palCasas button')).toHaveCount(2);
      await pintar(page, 0, '#ddeeff');
      await pintar(page, 1, '#112233');
      await page.locator('#palConfirmar').click();
      await expect(page.locator('#palNota b')).toHaveText('10,0');
      await expect(page.locator('#palPares li').first()).toHaveAttribute('data-real', '#112233');
      if (i === 1) await page.locator('#palSeguir').click();
    }
    // sem um 3º personagem com paleta válida: a partida não segue e avisa
    await page.locator('#palSeguir').click();
    await expect(page.locator('#palErro')).toContainText('Não consegui ler as cores');
  });
});
