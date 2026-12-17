import { afterEach, describe, expect, it, vi } from 'vitest';
import { megaman, MEGAMAN_URL } from './megaman';
import { json, stubFetch, text, urls } from './test-utils';

afterEach(() => { vi.unstubAllGlobals(); });

describe('megaman', () => {
  it('rótulo e chave', () => {
    expect(megaman.key).toBe('megaman');
    expect(megaman.label).toBe('Mega Man');
    expect(megaman.optional).toBeUndefined();
  });

  it('lê a lista local', async () => {
    const f = stubFetch();
    await megaman.load();
    expect(urls(f)).toEqual([MEGAMAN_URL]);
    expect(MEGAMAN_URL).toBe('megaman/list.json');
  });

  it('40 personagens das duas séries; série, jogo e o resto ficam fora do item (são só pro catálogo)', async () => {
    stubFetch();
    const list = await megaman.load();
    expect(list).toHaveLength(40);
    expect(list[0]).toEqual({ name: 'Agile', img: expect.stringMatching(/^https:\/\/static\.wikia\.nocookie\.net\/megaman\/images\/.+Mmx2agile\.jpg/) });
    expect(Object.keys(list[0]!).sort()).toEqual(['img', 'name']);
    // nomes com ponto, hífen e uma letra só passam sem mudar
    expect(list.map(x => x.name)).toEqual(expect.arrayContaining(['Dr. Wily', 'Gigabolt Man-O-War', 'X', 'Zero', 'Splash Woman', 'Quint']));
    expect(new Set(list.map(x => x.name)).size).toBe(40);
  });

  it('falha se a lista vier vazia ou não carregar', async () => {
    stubFetch(() => json([]));
    await expect(megaman.load()).rejects.toThrow('vazio');
    stubFetch(() => text('not found', 404));
    await expect(megaman.load()).rejects.toThrow();
  });
});

type Linha = [nome: string, img: string, serie: string, jogo: string, numero: string, criadores: string[], arma: string, fraqueza: string];

describe('public/megaman/list.json (gerado pelo megaman.mjs)', async () => {
  const fs = await import('node:fs');
  const list = JSON.parse(fs.readFileSync(new URL('../../public/megaman/list.json', import.meta.url), 'utf8')) as Linha[];
  const linha = new Map(list.map(l => [l[0], l]));

  it('sem nome nem imagem repetidos, tudo com imagem da wiki e nada dos quadrinhos', () => {
    expect(list.length).toBeGreaterThan(200);
    expect(linha.size).toBe(list.length);
    expect(new Set(list.map(l => l[1])).size).toBe(list.length);
    for (const [n, img] of list) {
      // miniatura de 400 px (a imagem menor que isso vem no tamanho original)
      expect(img, n).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\/megaman\/images\/.+\/revision\/latest(\/scale-to-width-down\/400)?\?cb=/);
      // "Air Man/Archie Comics", "Sigma/Mega Man X": páginas dos quadrinhos e das formas de cada jogo
      expect(n, n).not.toContain('/');
    }
  });

  it('as duas séries, com os 8 Robot Masters de cada jogo numerado e os 8 Mavericks de cada X', () => {
    const porJogo = (j: string) => list.filter(l => l[3] === j).length;
    expect(list.filter(l => l[2] === 'Clássica').length).toBeGreaterThan(100);
    expect(list.filter(l => l[2] === 'X').length).toBeGreaterThan(90);
    for (const j of ['Mega Man 2', 'Mega Man 4', 'Mega Man 5', 'Mega Man 6', 'Mega Man 8', 'Mega Man 9', 'Mega Man 10', 'Mega Man 11', 'Mega Man X7']) expect(porJogo(j), j).toBeGreaterThanOrEqual(8);
    // o primeiro tem 6 Robot Masters (o Mega Man, a Roll e o Dr. Wily também estreiam nele)
    expect(list.filter(l => l[3] === 'Mega Man (1987)').map(l => l[0]).sort()).toEqual(['Bomb Man', 'Cut Man', 'Dr. Wily', 'Elec Man', 'Fire Man', 'Guts Man', 'Ice Man', 'Mega Man', 'Roll']);
    for (const [n, , serie, jogo] of list) {
      expect(['Clássica', 'X'], n).toContain(serie);
      expect(jogo, n).toMatch(/^Mega Man/);
    }
  });

  it('cada um no jogo em que estreou, com número, criador, arma e fraqueza da caixa de informações', () => {
    expect(linha.get('Metal Man')?.slice(2)).toEqual(['Clássica', 'Mega Man 2', 'DWN-009', ['Dr. Wily'], 'Metal Blade', 'Quick Boomerang']);
    // Cut Man também é chefe do Mega Man 8 e do Dr. Wily's Revenge: vale o primeiro
    expect(linha.get('Cut Man')?.[3]).toBe('Mega Man (1987)');
    // o número vem da página de redirecionamento (a caixa do Pharaoh Man não tem)
    expect(linha.get('Pharaoh Man')?.[4]).toBe('DWN-028');
    expect(linha.get('Gemini Man')?.[5]).toEqual(['Dr. Light', 'Dr. Wily']);
    expect(linha.get('Spark Mandrill')?.slice(2)).toEqual(['X', 'Mega Man X', '', ['Desconhecido'], 'Electric Spark', 'Shotgun Ice']);
    expect(linha.get('Sigma')?.[5]).toEqual(['Dr. Cain']);
    expect(linha.get('Zero')?.slice(2, 6)).toEqual(['X', 'Mega Man X', 'DWN-∞', ['Dr. Wily']]);
    // "None", "Varies" e "See below" não são fraqueza
    for (const [n, , , , , , , fraco] of list) expect(fraco, n).not.toMatch(/^(None|Varies|See below)/i);
  });

  it('os principais entram; máquinas do castelo, formas e chefes que não são Robot Master nem Maverick, não', () => {
    for (const n of ['Mega Man', 'Proto Man', 'Roll', 'Bass', 'Dr. Wily', 'X', 'Zero', 'Sigma', 'Vile', 'Quint', 'Sunstar', 'Enker', 'Ballade', 'Oil Man', 'Time Man', 'Colonel', 'Iris', 'Agile', 'Lumine']) {
      expect(linha.has(n), n).toBe(true);
    }
    for (const n of ['Yellow Devil', 'Wily Machine 2', 'Dark Man 1', 'King', 'Fake Man', 'Bospider', 'Velguarder', 'Vile MK-II', 'Zero Nightmare', 'Awakened Zero', 'Godkarmachine O Inary', 'Mega Scorpio', 'Twinkle Girl', 'Buster Rod G']) {
      expect(linha.has(n), n).toBe(false);
    }
  });

  it('X e Zero com a arte do X1, não com a foto do kit de montar', () => {
    expect(linha.get('X')?.[1]).toMatch(/\/MMXX\.png\//);
    expect(linha.get('Zero')?.[1]).toMatch(/\/X1_zero\.jpg\//);
    for (const [n, img] of list) expect(img, n).not.toMatch(/Kotobukiya/i);
  });
});
