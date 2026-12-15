import { describe, expect, it } from 'vitest';
import type { Catalogo, Info } from '../catalog/model';
import type { Item } from '../types';
import type { Filtros } from './facetas';
import {
  avisoCampeonato, avisoDraft, avisoRanking, chaveCom, comFiltro, comFiltros, contagemComFiltro, listaComFiltro,
  listasComFiltro, problemaDoFiltro,
} from './listas';

const lista = (p: string, n: number): Item[] => Array.from({ length: n }, (_, i) => ({ name: `${p}${i}`, img: '' }));
const cat = (chave: string, itens: Record<string, Info>): Catalogo =>
  ({ chave, fonte: 'teste', geradoEm: '2026-12-15', campos: [], itens: new Map(Object.entries(itens)), imagens: new Map() });

// Pokémon: P0..P4 da geração I, P5..P7 da II, P8 e P9 da III; P10 e P11 fora do catálogo
const POKEMON = lista('P', 12);
const CAT_P = cat('pokemon', Object.fromEntries(POKEMON.slice(0, 10).map((it, i) => [it.name, { geracao: i < 5 ? 'I' : i < 8 ? 'II' : 'III' }])));
const DIGIMON = lista('D', 6);
const LISTAS: Record<string, Item[] | null> = { pokemon: POKEMON, digimon: DIGIMON, jojo: null };
const SO_I: Filtros = { pokemon: { geracao: ['I'] } };
const rotulo = (fr: string) => ({ pokemon: 'Pokémon', digimon: 'Digimon', jojo: 'JoJo' })[fr] ?? fr;

describe('listaComFiltro / listasComFiltro', () => {
  it('só quem passa no filtro; sem filtro ou sem catálogo, a própria lista', () => {
    expect(listaComFiltro('pokemon', POKEMON, SO_I, CAT_P).map(x => x.name)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4']);
    expect(listaComFiltro('pokemon', POKEMON, { pokemon: { geracao: ['II', 'III'] } }, CAT_P)).toHaveLength(5);
    expect(listaComFiltro('pokemon', POKEMON, {}, CAT_P)).toBe(POKEMON);
    expect(listaComFiltro('pokemon', POKEMON, SO_I, null)).toBe(POKEMON);
    expect(listaComFiltro('pokemon', POKEMON, SO_I, undefined)).toBe(POKEMON);
    // franquia sem facetas não filtra
    expect(listaComFiltro('sujimon', DIGIMON, { sujimon: { x: ['y'] } }, CAT_P)).toBe(DIGIMON);
  });

  it('guarda a lista filtrada enquanto lista, filtro e catálogo forem os mesmos', () => {
    const a = listaComFiltro('pokemon', POKEMON, SO_I, CAT_P);
    expect(listaComFiltro('pokemon', POKEMON, { pokemon: { geracao: ['I'] } }, CAT_P)).toBe(a);
    expect(listaComFiltro('pokemon', POKEMON, { pokemon: { geracao: ['II'] } }, CAT_P)).not.toBe(a);
  });

  it('listasComFiltro troca só as franquias filtradas (sem filtro: o mesmo objeto)', () => {
    expect(listasComFiltro(LISTAS, {}, { pokemon: CAT_P })).toBe(LISTAS);
    expect(listasComFiltro(LISTAS, undefined, {})).toBe(LISTAS);
    const l = listasComFiltro(LISTAS, SO_I, { pokemon: CAT_P });
    expect(l).not.toBe(LISTAS);
    expect(l.pokemon).toHaveLength(5);
    expect(l.digimon).toBe(DIGIMON);
    expect(l.jojo).toBeNull();
    // filtro de franquia sem lista: fica como estava
    expect(listasComFiltro(LISTAS, { jojo: { parte: ['Part 3'] } }, {}).jojo).toBeNull();
  });

  it('contagem por franquia (lista que não carregou = 0)', () => {
    expect(contagemComFiltro(['pokemon', 'digimon', 'jojo'], LISTAS, SO_I, { pokemon: CAT_P })).toEqual({ pokemon: 5, digimon: 6, jojo: 0 });
    expect(contagemComFiltro(['pokemon'], LISTAS, {}, { pokemon: CAT_P })).toEqual({ pokemon: 12 });
  });

  it('comFiltro e comFiltros', () => {
    expect(comFiltro(['pokemon', 'digimon'], SO_I)).toEqual(['pokemon']);
    expect(comFiltro(['digimon'], SO_I)).toEqual([]);
    expect(comFiltro(['pokemon'], null)).toEqual([]);
    const cup = { size: 8, frs: ['pokemon'], even: true, mix: true };
    expect(comFiltros(cup, SO_I)).toEqual({ ...cup, filtros: SO_I });
    // filtro vazio: sem o campo (igual à configuração antiga)
    expect(comFiltros({ ...cup, filtros: SO_I }, {})).toEqual(cup);
    expect('filtros' in comFiltros({ ...cup, filtros: SO_I }, {})).toBe(false);
  });
});

describe('problemaDoFiltro (o que impede de começar)', () => {
  it('nada sem filtro, ou com o filtro deixando alguém', () => {
    expect(problemaDoFiltro(['pokemon', 'digimon'], LISTAS, {}, {}, rotulo)).toBe('');
    expect(problemaDoFiltro(['pokemon', 'digimon'], LISTAS, SO_I, { pokemon: CAT_P }, rotulo)).toBe('');
    // filtro de franquia fora do modo não conta
    expect(problemaDoFiltro(['digimon'], LISTAS, SO_I, {}, rotulo)).toBe('');
  });
  it('catálogo que ainda não chegou ou que não existe', () => {
    expect(problemaDoFiltro(['pokemon'], LISTAS, SO_I, {}, rotulo)).toBe('As informações de Pokémon pro filtro ainda não carregaram. Tente de novo em instantes.');
    expect(problemaDoFiltro(['pokemon'], LISTAS, SO_I, { pokemon: null }, rotulo)).toBe('Não consegui carregar as informações de Pokémon pro filtro. Tire o filtro de Pokémon pra começar.');
  });
  it('filtro que não deixa ninguém', () => {
    expect(problemaDoFiltro(['pokemon'], LISTAS, { pokemon: { geracao: ['IX'] } }, { pokemon: CAT_P }, rotulo)).toBe('Nenhum personagem de Pokémon passa no filtro. Ligue mais opções.');
  });
  it('lista que ainda não carregou fica pro aviso do modo', () => {
    expect(problemaDoFiltro(['jojo'], LISTAS, { jojo: { parte: ['Part 3'] } }, {}, rotulo)).toBe('');
  });
});

describe('avisos de configuração', () => {
  it('chaveCom: a maior potência de 2 que cabe', () => {
    expect([2, 3, 7, 8, 9, 16, 31, 100].map(chaveCom)).toEqual([2, 2, 4, 8, 8, 16, 16, 64]);
  });

  it('Campeonato: soma das franquias contra o tamanho', () => {
    expect(avisoCampeonato(16, ['pokemon', 'digimon'], { pokemon: 5, digimon: 11 })).toBe('');
    expect(avisoCampeonato(16, ['pokemon', 'digimon'], { pokemon: 5, digimon: 6 })).toBe('Com o filtro, só 11 personagens entram: o campeonato fica com 8 em vez de 16.');
    expect(avisoCampeonato(8, ['pokemon'], { pokemon: 1 })).toBe('Com o filtro, sobra só 1 personagem: não dá pra montar o campeonato.');
    expect(avisoCampeonato(8, ['pokemon'], { pokemon: 0 })).toBe('Com o filtro, não sobra ninguém: não dá pra montar o campeonato.');
  });

  it('Ranking misturado (ou de uma franquia): o top fica do tamanho do que sobrou', () => {
    expect(avisoRanking(10, true, ['pokemon', 'digimon'], { pokemon: 5, digimon: 6 }, ['pokemon'], rotulo)).toBe('');
    expect(avisoRanking(10, false, ['pokemon'], { pokemon: 5 }, ['pokemon'], rotulo)).toBe('Com o filtro, só 5 personagens entram: o top fica com 5 em vez de 10.');
    expect(avisoRanking(10, true, ['pokemon', 'digimon'], { pokemon: 3, digimon: 4 }, ['pokemon'], rotulo)).toBe('Com o filtro, só 7 personagens entram: o top fica com 7 em vez de 10.');
    expect(avisoRanking(10, true, ['pokemon'], { pokemon: 0 }, ['pokemon'], rotulo)).toBe('Com o filtro, não sobra ninguém pro ranking.');
    expect(avisoRanking(10, true, [], {}, [], rotulo)).toBe('');
  });

  it('Ranking separado: cada franquia filtrada curta', () => {
    expect(avisoRanking(5, false, ['pokemon', 'digimon'], { pokemon: 5, digimon: 3 }, ['pokemon'], rotulo)).toBe('');
    expect(avisoRanking(10, false, ['pokemon', 'digimon'], { pokemon: 5, digimon: 6 }, ['pokemon'], rotulo))
      .toBe('Com o filtro, Pokémon tem só 5 personagens: o top de Pokémon fica com 5 em vez de 10.');
    expect(avisoRanking(10, false, ['pokemon', 'jojo'], { pokemon: 5, jojo: 4 }, ['pokemon', 'jojo'], rotulo))
      .toBe('Com o filtro, Pokémon (5) e JoJo (4) têm menos de 10 personagens: os tops dessas franquias ficam menores.');
  });

  it('Draft: franquia filtrada com menos personagens que as opções', () => {
    expect(avisoDraft(3, ['pokemon', 'digimon'], { pokemon: 5, digimon: 2 }, ['pokemon'], rotulo)).toBe('');
    expect(avisoDraft(6, ['pokemon', 'digimon'], { pokemon: 5, digimon: 2 }, ['pokemon'], rotulo)).toBe('Com o filtro, Pokémon tem só 5 personagens: cada um vê menos de 6 opções dessa franquia.');
    expect(avisoDraft(3, ['pokemon'], { pokemon: 1 }, ['pokemon'], rotulo)).toBe('Com o filtro, Pokémon tem só 1 personagem: cada um vê menos de 3 opções dessa franquia.');
    expect(avisoDraft(6, ['pokemon', 'jojo'], { pokemon: 5, jojo: 0 }, ['pokemon', 'jojo'], rotulo))
      .toBe('Com o filtro, Pokémon (5) e JoJo (0) têm menos de 6 personagens: cada um vê menos opções dessas franquias.');
  });
});
