import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { marvel, MARVEL_URL } from './marvel';
import { json, stubFetch, text, urls } from './test-utils';

afterEach(() => { vi.unstubAllGlobals(); });

describe('marvel', () => {
  it('rótulo e chave', () => {
    expect(marvel.key).toBe('marvel');
    expect(marvel.label).toBe('Marvel');
    expect(marvel.optional).toBeUndefined();
  });

  it('lê a lista local', async () => {
    const f = stubFetch();
    await marvel.load();
    expect(urls(f)).toEqual([MARVEL_URL]);
    expect(MARVEL_URL).toBe('marvel/list.json');
  });

  it('40 personagens; lado, equipes e o resto ficam fora do item (são só pro catálogo)', async () => {
    stubFetch();
    const list = await marvel.load();
    expect(list).toHaveLength(40);
    expect(list.every(x => x.img)).toBe(true);
    expect(Object.keys(list[0]!).sort()).toEqual(['img', 'name']);
    // nomes com parênteses, ponto, apóstrofo e acento passam sem mudar
    expect(list.map(x => x.name)).toEqual(expect.arrayContaining(['Spider-Man', 'Ant-Man (Scott Lang)', 'U.S. Agent', 'Araña', 'MODOK']));
    expect(new Set(list.map(x => x.name)).size).toBe(40);
  });

  it('falha se a lista vier vazia ou não carregar', async () => {
    stubFetch(() => json([]));
    await expect(marvel.load()).rejects.toThrow('vazio');
    stubFetch(() => text('not found', 404));
    await expect(marvel.load()).rejects.toThrow();
  });
});

type Linha = [
  nome: string, img: string, lado: string, equipes: string[], ano: number, nomeReal: string, genero: string, especies: string[], identidade: string,
  olhos: string, cabelo: string, criadores: string[], aparicoes: number,
];
const ler = <T>(arquivo: string) => JSON.parse(fs.readFileSync(new URL(`../../public/${arquivo}`, import.meta.url), 'utf8')) as T;

describe('public/marvel/list.json (gerado pelo marvel-dc.mjs)', () => {
  const list = ler<Linha[]>('marvel/list.json');
  const linha = new Map(list.map(l => [l[0], l]));

  it('de 250 a 350, sem nome nem imagem repetidos, tudo com imagem da wiki', () => {
    expect(list.length).toBeGreaterThanOrEqual(250);
    expect(list.length).toBeLessThanOrEqual(350);
    expect(linha.size).toBe(list.length);
    expect(new Set(list.map(l => l[1])).size).toBe(list.length);
    for (const [n, img] of list) {
      expect(img, n).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\/marveldatabase\/images\/.+\/revision\/latest(\/scale-to-width-down\/400)?\?cb=/);
      // "Peter Parker (Earth-616)" é o nome da página, não o do site
      expect(n, n).not.toMatch(/Earth|Prime|\/|_/);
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
    for (const n of ['Spider-Man', 'Spider-Man (Miles Morales)', 'Spider-Gwen', 'Iron Man', 'Captain America', 'Thor', 'Hulk', 'Storm', 'Black Panther', 'Doctor Strange', 'Daredevil']) expect(linha.get(n)?.[2], n).toBe('Herói');
    for (const n of ['Doctor Doom', 'Thanos', 'Magneto', 'Loki', 'Green Goblin', 'Doctor Octopus', 'Galactus', 'Red Skull', 'Ultron', 'Kingpin']) expect(linha.get(n)?.[2], n).toBe('Vilão');
    for (const n of ['Wolverine', 'Punisher', 'Deadpool', 'Venom', 'Ghost Rider', 'Black Cat']) expect(linha.get(n)?.[2], n).toBe('Anti-herói');
  });

  it('civil, equipe e lugar ficam de fora', () => {
    for (const n of ['Mary Jane Watson', 'J. Jonah Jameson', 'Aunt May', 'Uncle Ben', 'Foggy Nelson', 'Pepper Potts', 'Avengers', 'X-Men', 'Hydra', 'Wakanda', 'Stan Lee', 'Conan']) expect(linha.has(n), n).toBe(false);
  });

  it('ano de estreia do personagem que se conhece, não o da versão atual nem o do deus dos anos 40', () => {
    expect(Object.fromEntries(Object.keys(ANOS).map(n => [n, linha.get(n)?.[4]]))).toEqual(ANOS);
  });
});

const ANOS: Record<string, number> = { 'Captain America': 1940, 'Spider-Man': 1962, Thor: 1962, Loki: 1962, Hercules: 1965, Wolverine: 1974, Deadpool: 1990, 'Spider-Man (Miles Morales)': 2011 };

describe('catálogo da Marvel (catalogo/marvel.mjs)', () => {
  const cat = ler<{ campos: { id: string }[]; itens: Record<string, Record<string, unknown>> }>('catalogo/marvel.json');

  it('os mesmos personagens da lista, com a década calculada do ano e sem campo vazio', () => {
    expect(Object.keys(cat.itens).sort()).toEqual(ler<Linha[]>('marvel/list.json').map(l => l[0]).sort());
    for (const [n, info] of Object.entries(cat.itens)) {
      expect(info.decada, n).toBe(`Anos ${Math.floor(Number(info.ano) / 10) * 10}`);
      for (const [campo, v] of Object.entries(info)) expect(v === '' || v === 0 || (Array.isArray(v) && v.length < 2), `${n}.${campo}`).toBe(false);
    }
    expect(cat.campos.map(c => c.id)).toContain('especie');
    expect(cat.itens['Spider-Man']).toMatchObject({ lado: 'Herói', decada: 'Anos 1960', ano: 1962, nomeReal: 'Peter Benjamin Parker', criador: ['Stan Lee', 'Steve Ditko'] });
    expect(cat.itens['Wolverine']).toMatchObject({ especie: 'Mutante' });
  });
});
