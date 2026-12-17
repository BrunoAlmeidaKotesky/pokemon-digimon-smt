import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mario, MARIO_URL } from './mario';
import { json, stubFetch, text, urls } from './test-utils';

afterEach(() => { vi.unstubAllGlobals(); });

describe('mario', () => {
  it('rótulo e chave', () => {
    expect(mario.key).toBe('mario');
    expect(mario.label).toBe('Super Mario');
    expect(mario.optional).toBeUndefined();
  });

  it('lê a lista local', async () => {
    const f = stubFetch();
    await mario.load();
    expect(urls(f)).toEqual([MARIO_URL]);
    expect(MARIO_URL).toBe('mario/list.json');
  });

  it('40 na fixture, só nome e imagem; nomes com &, ???, acento e parênteses passam iguais', async () => {
    stubFetch();
    const m = await mario.load();
    expect(m).toHaveLength(40);
    expect(m[0]).toEqual({ name: 'Mario', img: 'https://mario.wiki.gallery/images/thumb/d/d9/HoM_Mario_2025.png/400px-HoM_Mario_2025.png' });
    expect(m.map(x => x.name)).toEqual(expect.arrayContaining(['Bowser???', 'Red & Blue Goomba Bros.', 'Udetate and Banzāi', 'Blooper (Paper Mario: The Thousand-Year Door boss)', 'Big Boo (character)']));
    expect(new Set(m.map(x => x.name)).size).toBe(40);
    for (const x of m) expect(Object.keys(x).sort()).toEqual(['img', 'name']);
  });

  it('falha se a lista vier vazia ou não carregar', async () => {
    stubFetch(() => json([]));
    await expect(mario.load()).rejects.toThrow('vazio');
    stubFetch(() => text('not found', 404));
    await expect(mario.load()).rejects.toThrow();
  });
});

describe('public/mario/list.json e public/dk/list.json (gerados pelo mario.mjs)', () => {
  const ler = (fr: string) => JSON.parse(fs.readFileSync(new URL(`../../public/${fr}/list.json`, import.meta.url), 'utf8')) as [string, string][];
  const listaMario = ler('mario'), listaDk = ler('dk');
  const m = new Map(listaMario), d = new Map(listaDk);

  it('tamanho, sem nome nem imagem repetidos, tudo da Super Mario Wiki', () => {
    expect(listaMario.length).toBeGreaterThan(1000);
    expect(listaDk.length).toBeGreaterThan(500);
    for (const [lista, mapa] of [[listaMario, m], [listaDk, d]] as const) {
      expect(mapa.size).toBe(lista.length);
      expect(new Set(lista.map(([, img]) => img)).size).toBe(lista.length);
      for (const [n, img] of lista) expect(img, n).toMatch(/^https:\/\/mario\.wiki\.gallery\/images\//);
    }
  });

  it('ninguém nas duas franquias: cada um fica na de origem', () => {
    expect(listaMario.filter(([n]) => d.has(n)).map(([n]) => n)).toEqual([]);
    for (const n of ['Mario', 'Pauline', 'Luigi', 'Princess Peach', 'Bowser', 'Waluigi', 'Rosalina', 'Geno', 'Fawful']) expect(m.has(n), n).toBe(true);
    for (const n of ['Donkey Kong', 'Diddy Kong', 'Cranky Kong', 'Funky Kong', 'Dixie Kong', 'Donkey Kong Jr.', 'King K. Rool', 'Kritter', 'Rambi']) {
      expect(d.has(n), n).toBe(true);
      expect(m.has(n), n).toBe(false);
    }
  });

  it('fora: transformação dos heróis, personagem de outra série, revanche "X", Mini do Mario vs. Donkey Kong e obstáculo', () => {
    for (const n of ['Fire Mario', 'Cat Peach', 'Gold Mario', 'Tanooki Mario', 'Link', 'Inkling', 'PAC-MAN', 'Sonic', 'Antasma X', 'Grinder', 'Falling spike'])
      expect(m.has(n), n).toBe(false);
    for (const n of ['Mini-Mario', 'Mini Donkey Kong', 'Rabbid Kong', 'Kaptain Skurvy', 'Banjo', 'Conker']) expect(d.has(n), n).toBe(false);
    // ficam: forma de chefe (luta própria) e o Metal Mario (piloto do Mario Kart); os do Doki Doki Panic que viraram Mario
    for (const n of ['Fury Bowser', 'Meowser', 'Metal Mario', 'Birdo', 'Wart', 'Shy Guy']) expect(m.has(n), n).toBe(true);
  });

  it('"(boss)" e "(enemy)" saem do nome quando não confundem; ficam quando há duas páginas com o mesmo nome', () => {
    expect(m.has('Cake')).toBe(true);
    expect(m.has('Cake (boss)')).toBe(false);
    expect(m.has('Big Boo')).toBe(true);
    expect(m.has('Big Boo (character)')).toBe(true);
    expect(d.has('Buzzard (character)')).toBe(true);
    expect(d.has('Buzzard (enemy)')).toBe(true);
    expect(d.has('Buzzard')).toBe(false);
  });

  it('imagem escolhida à mão quando a da ficha não serve', () => {
    expect(d.get('King K. Rool')).toMatch(/MSS_King_K_Rool_Artwork\.png$/);
  });
});

describe('catálogo do Super Mario e do Donkey Kong (catalogo/mario.mjs e dk.mjs)', () => {
  const cat = (fr: string) => JSON.parse(fs.readFileSync(new URL(`../../public/catalogo/${fr}.json`, import.meta.url), 'utf8')) as {
    chave: string; campos: { id: string }[]; itens: Record<string, Record<string, unknown>>;
  };
  const lista = (fr: string) => (JSON.parse(fs.readFileSync(new URL(`../../public/${fr}/list.json`, import.meta.url), 'utf8')) as [string][]).map(([n]) => n);

  it('um item por personagem da lista, com tipo, série e estreia', () => {
    for (const fr of ['mario', 'dk']) {
      const c = cat(fr);
      expect(c.chave).toBe(fr);
      expect(c.campos.map(x => x.id)).toEqual(['tipo', 'especie', 'serie', 'estreia', 'ano']);
      expect(Object.keys(c.itens).sort()).toEqual(lista(fr).sort());
      for (const [n, info] of Object.entries(c.itens)) {
        expect(info.tipo, n).toBeTruthy();
        expect(info.serie, n).toBeTruthy();
        expect(info.estreia, n).toBeTruthy();
      }
    }
  });

  it('os de sempre', () => {
    const m = cat('mario').itens, d = cat('dk').itens;
    expect(m['Mario']).toMatchObject({ serie: 'Arcade', estreia: 'Donkey Kong', ano: 1981, especie: 'Humano' });
    expect(m['Goomba']).toMatchObject({ serie: 'Super Mario Bros.', estreia: 'Super Mario Bros.', ano: 1985, especie: 'Goomba' });
    expect(m['Bowser']!.tipo).toEqual(expect.arrayContaining(['Jogável', 'Chefe']));
    expect(m['Fawful']).toMatchObject({ serie: 'Mario & Luigi', especie: 'Beanish' });
    // estreou num mangá: vale o primeiro jogo, sem o ano do mangá
    expect(m['Yoshi']).toMatchObject({ serie: 'Super Mario World', estreia: 'Super Mario World' });
    expect(m['Yoshi']!.ano).toBeUndefined();
    expect(d['Donkey Kong']).toMatchObject({ serie: 'Arcade e Game & Watch', ano: 1981, especie: 'Kong' });
    expect(d['King K. Rool']).toMatchObject({ serie: 'Donkey Kong Country', ano: 1994, especie: 'Kremling' });
  });
});
