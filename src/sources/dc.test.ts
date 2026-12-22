import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dc, DC_URL } from './dc';
import { json, stubFetch, text, urls } from './test-utils';

afterEach(() => { vi.unstubAllGlobals(); });

describe('dc', () => {
  it('rótulo e chave', () => {
    expect(dc.key).toBe('dc');
    expect(dc.label).toBe('DC');
    expect(dc.optional).toBeUndefined();
  });

  it('lê a lista local', async () => {
    const f = stubFetch();
    await dc.load();
    expect(urls(f)).toEqual([DC_URL]);
    expect(DC_URL).toBe('dc/list.json');
  });

  it('40 personagens; lado, equipes e o resto ficam fora do item (são só pro catálogo)', async () => {
    stubFetch();
    const list = await dc.load();
    expect(list).toHaveLength(40);
    expect(list.every(x => x.img)).toBe(true);
    expect(Object.keys(list[0]!).sort()).toEqual(['img', 'name']);
    // nomes com parênteses, ponto, apóstrofo e acento passam sem mudar
    expect(list.map(x => x.name)).toEqual(expect.arrayContaining(['Batman', 'Flash (Wally West)', 'Captain Marvel Jr.', "Ra's al Ghul"]));
    expect(new Set(list.map(x => x.name)).size).toBe(40);
  });

  it('falha se a lista vier vazia ou não carregar', async () => {
    stubFetch(() => json([]));
    await expect(dc.load()).rejects.toThrow('vazio');
    stubFetch(() => text('not found', 404));
    await expect(dc.load()).rejects.toThrow();
  });
});

type Linha = [
  nome: string, img: string, lado: string, equipes: string[], ano: number, nomeReal: string, genero: string, especies: string[], identidade: string,
  olhos: string, cabelo: string, criadores: string[], aparicoes: number,
];
const ler = <T>(arquivo: string) => JSON.parse(fs.readFileSync(new URL(`../../public/${arquivo}`, import.meta.url), 'utf8')) as T;

describe('public/dc/list.json (gerado pelo marvel-dc.mjs)', () => {
  const list = ler<Linha[]>('dc/list.json');
  const linha = new Map(list.map(l => [l[0], l]));

  it('de 250 a 350, sem nome nem imagem repetidos, tudo com imagem da wiki', () => {
    expect(list.length).toBeGreaterThanOrEqual(250);
    expect(list.length).toBeLessThanOrEqual(350);
    expect(linha.size).toBe(list.length);
    expect(new Set(list.map(l => l[1])).size).toBe(list.length);
    for (const [n, img] of list) {
      expect(img, n).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\/marvel_dc\/images\/.+\/revision\/latest(\/scale-to-width-down\/400)?\?cb=/);
      // "Peter Parker (Earth-616)" é o nome da página, não o do site
      expect(n, n).not.toMatch(/Earth|\/|_/);
    }
  });

  it('todo mundo tem lado, equipe, ano de estreia, gênero e aparições', () => {
    for (const [n, , lado, equipes, ano, , genero, , , , , , aparicoes] of list) {
      expect(['Herói', 'Vilão', 'Anti-herói'], n).toContain(lado);
      expect(equipes.length, n).toBeGreaterThan(0);
      if (equipes.length > 1) expect(equipes, n).not.toContain('Outra ou nenhuma');
      expect(ano, n).toBeGreaterThanOrEqual(1935);
      expect(ano, n).toBeLessThanOrEqual(2026);
      expect(['Masculino', 'Feminino', 'Outro', ''], n).toContain(genero);
      expect(aparicoes, n).toBeGreaterThan(0);
    }
    const lado = (l: string) => list.filter(x => x[2] === l).length;
    expect(lado('Herói')).toBeGreaterThan(150);
    expect(lado('Vilão')).toBeGreaterThan(100);
    expect(lado('Anti-herói')).toBeGreaterThan(15);
  });

  it('os principais, cada um do seu lado', () => {
    for (const n of ['Superman', 'Batman', 'Wonder Woman', 'Flash', 'Flash (Wally West)', 'Green Lantern', 'Aquaman', 'Nightwing', 'Supergirl', 'Shazam', 'Raven']) expect(linha.get(n)?.[2], n).toBe('Herói');
    for (const n of ['Joker', 'Lex Luthor', 'Darkseid', 'Bane', 'Penguin', 'Riddler', 'Sinestro', 'Deathstroke', 'Brainiac', "Ra's al Ghul"]) expect(linha.get(n)?.[2], n).toBe('Vilão');
    for (const n of ['Catwoman', 'Harley Quinn', 'Poison Ivy', 'Red Hood', 'John Constantine', 'Lobo']) expect(linha.get(n)?.[2], n).toBe('Anti-herói');
  });

  it('civil, equipe e lugar ficam de fora', () => {
    for (const n of ['Lois Lane', 'Jimmy Olsen', 'Alfred Pennyworth', 'James Gordon', 'Perry White', 'Steve Trevor', 'Justice League', 'Gotham City', 'Krypton', 'Daily Planet']) expect(linha.has(n), n).toBe(false);
  });

  it('ano de estreia do personagem que se conhece, não o da versão atual', () => {
    expect(Object.fromEntries(Object.keys(ANOS).map(n => [n, linha.get(n)?.[4]]))).toEqual(ANOS);
  });
});

const ANOS: Record<string, number> = { Superman: 1938, Batman: 1939, Joker: 1940, Riddler: 1948, Batgirl: 1967, Raven: 1980, 'Killer Croc': 1983, Mogo: 1985, 'Booster Gold': 1986, 'Harley Quinn': 1992 };

describe('catálogo da DC (catalogo/dc.mjs)', () => {
  const cat = ler<{ campos: { id: string }[]; itens: Record<string, Record<string, unknown>> }>('catalogo/dc.json');

  it('os mesmos personagens da lista, com a década calculada do ano e sem campo vazio', () => {
    expect(Object.keys(cat.itens).sort()).toEqual(ler<Linha[]>('dc/list.json').map(l => l[0]).sort());
    for (const [n, info] of Object.entries(cat.itens)) {
      expect(info.decada, n).toBe(`Anos ${Math.floor(Number(info.ano) / 10) * 10}`);
      for (const [campo, v] of Object.entries(info)) expect(v === '' || v === 0 || (Array.isArray(v) && v.length < 2), `${n}.${campo}`).toBe(false);
    }
    // a DC Database não tem espécie confiável
    expect(cat.campos.map(c => c.id)).not.toContain('especie');
    expect(cat.itens['Batman']).toMatchObject({ lado: 'Herói', decada: 'Anos 1930', ano: 1939 });
    expect(cat.itens['Mon-El']?.equipe).toContain('Legião dos Super-Heróis');
  });
});
