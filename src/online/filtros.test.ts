import { describe, expect, it } from 'vitest';
import type { Catalogo, Info } from '../catalog/model';
import { mulberry32 } from '../core/test-helpers';
import type { Filtros } from '../filtros/facetas';
import type { Item } from '../types';
import { desSettings } from './desenho';
import { avisoDoFiltro, ctxComFiltro, filtroDaSala, limparFiltrosDaConfig } from './filtros';
import { parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, CupGame, DesenhoGame, DraftGame, OnlineConfig, RankGame, RoomState } from './types';
import { viewFor } from './view';

const lista = (p: string, n: number): Item[] => Array.from({ length: n }, (_, i) => ({ name: `${p}${i}`, img: `${p}/${i}.png` }));
const cat = (chave: string, itens: Record<string, Info>): Catalogo =>
  ({ chave, fonte: 'teste', geradoEm: '2026-12-15', campos: [], itens: new Map(Object.entries(itens)), imagens: new Map() });

// Pokémon: P0..P5 da geração I, P6..P13 da II, P14..P19 da III
const POKEMON = lista('P', 20);
const CAT_P = cat('pokemon', Object.fromEntries(POKEMON.map((it, i) => [it.name, { geracao: i < 6 ? 'I' : i < 14 ? 'II' : 'III' }])));
const GEN_I = new Set(POKEMON.slice(0, 6).map(x => x.name));
// JoJo: J0..J3 da Parte 3, J4..J7 da Parte 4 (campo em lista, como no catálogo de verdade)
const JOJO = lista('J', 8);
const CAT_J = cat('jojo', Object.fromEntries(JOJO.map((it, i) => [it.name, { parte: [i < 4 ? 'Part 3' : 'Part 4'] }])));
const PARTE_4 = new Set(JOJO.slice(4).map(x => x.name));
const DIGIMON = lista('D', 10);
const LISTS: Record<string, Item[] | null> = { pokemon: POKEMON, digimon: DIGIMON, jojo: JOJO };
const SO_I: Filtros = { pokemon: { geracao: ['I'] } };

let rand = mulberry32(1);
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now: 1000, lists: LISTS, catalogos: { pokemon: CAT_P, jojo: CAT_J }, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()) => reduce(s, a, c);
function sala(cfg: Partial<OnlineConfig>, nomes = ['Ana', 'Bia']): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, ...cfg });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const nomes = (es: readonly { name: string }[]) => es.map(e => e.name);

describe('filtroDaSala / ctxComFiltro / limparFiltrosDaConfig', () => {
  it('o filtro do modo escolhido, só das franquias do modo e limpo', () => {
    const cup = { ...DEFAULT_CONFIG.cup, frs: ['pokemon', 'digimon'], filtros: { pokemon: { geracao: ['I'] }, jojo: { parte: ['Part 4'] }, xyz: { a: ['b'] } } };
    expect(filtroDaSala({ ...DEFAULT_CONFIG, mode: 'cup', cup })).toEqual({ frs: ['pokemon', 'digimon'], filtros: SO_I });
    // modo sem filtro, ou modo com filtro sem o campo
    expect(filtroDaSala({ ...DEFAULT_CONFIG, mode: 'duel', cup })).toEqual({ frs: [], filtros: {} });
    expect(filtroDaSala({ ...DEFAULT_CONFIG, mode: 'rank' }).filtros).toEqual({});
    expect(filtroDaSala({ ...DEFAULT_CONFIG, mode: 'desenho', desenho: { ...DEFAULT_CONFIG.desenho, frs: ['pokemon'], filtros: SO_I } }).filtros).toEqual(SO_I);
    expect(filtroDaSala({ ...DEFAULT_CONFIG, mode: 'draft', draft: { ...DEFAULT_CONFIG.draft, frs: ['pokemon'], filtros: 'lixo' as never } }).filtros).toEqual({});
  });

  it('ctxComFiltro: sem filtro, o mesmo ctx; com filtro, só a lista da franquia filtrada muda', () => {
    const c = ctx();
    expect(ctxComFiltro(c, { ...DEFAULT_CONFIG, mode: 'cup' })).toBe(c);
    const f = ctxComFiltro(c, { ...DEFAULT_CONFIG, mode: 'cup', cup: { ...DEFAULT_CONFIG.cup, frs: ['pokemon', 'digimon'], filtros: SO_I } });
    expect(nomes(f.lists.pokemon!)).toEqual([...GEN_I]);
    expect(f.lists.digimon).toBe(DIGIMON);
    expect(f.rand).toBe(c.rand);
  });

  it('limparFiltrosDaConfig: limpa o filtro de cada modo; vazio sai; sem filtro nenhum, o mesmo objeto', () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    expect(limparFiltrosDaConfig(cfg)).toBe(cfg);
    const sujo = {
      ...cfg,
      cup: { ...cfg.cup, filtros: { pokemon: { geracao: ['I', 3, ''] }, xyz: { a: ['b'] } } },
      rank: { ...cfg.rank, filtros: { xyz: { a: ['b'] } } },
      draft: { ...cfg.draft, filtros: 'lixo' },
    } as unknown as OnlineConfig;
    const limpo = limparFiltrosDaConfig(sujo);
    expect(limpo.cup.filtros).toEqual(SO_I);
    expect('filtros' in limpo.rank).toBe(false);
    expect('filtros' in limpo.draft).toBe(false);
    expect(limpo.duel).toBe(sujo.duel);
  });
});

describe('sala: o filtro vale nos sorteios de cada modo', () => {
  it('config guarda o filtro do modo', () => {
    let s = sala({ mode: 'cup' });
    s = R(s, { type: 'config', patch: { cup: { ...s.cfg.cup, filtros: SO_I } } });
    expect(s.cfg.cup.filtros).toEqual(SO_I);
    expect(viewFor(s, 'ana', 1000).cfg.cup.filtros).toEqual(SO_I);
  });

  it('Campeonato: só geração I, e a chave encolhe pro que sobrou', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      rand = mulberry32(seed);
      const s = R(sala({ mode: 'cup', cup: { size: 8, frs: ['pokemon'], even: true, mix: true, filtros: SO_I } }), { type: 'start' });
      const cup = (s.game as CupGame).cup;
      // 6 personagens da geração I: chave de 4
      expect(cup.round).toHaveLength(4);
      for (const n of nomes(cup.round)) expect(GEN_I.has(n), n).toBe(true);
    }
    // com outra franquia sem filtro, as vagas que faltam vão pra ela
    rand = mulberry32(9);
    const s = R(sala({ mode: 'cup', cup: { size: 16, frs: ['pokemon', 'digimon'], even: true, mix: false, filtros: SO_I } }), { type: 'start' });
    const r = (s.game as CupGame).cup.round;
    expect(r).toHaveLength(16);
    expect(r.filter(e => e.fr === 'pokemon').every(e => GEN_I.has(e.name))).toBe(true);
    expect(r.filter(e => e.fr === 'pokemon')).toHaveLength(6);
  });

  it('Ranking: o top só com geração I (e do tamanho do que sobrou)', () => {
    for (const seed of [1, 2, 3]) {
      rand = mulberry32(seed);
      let s = R(sala({ mode: 'rank', rank: { size: 10, frs: ['pokemon'], mix: false, filtros: SO_I } }), { type: 'start' });
      const t = (s.game as RankGame).rank.tops[0]!;
      expect(t.slots).toHaveLength(6);
      const vistos: string[] = [];
      for (let i = 0; i < 6; i++) {
        vistos.push(s.vote!.items[0]!.name);
        s = R(s, { type: 'close' });
        s = R(s, { type: 'next' });
      }
      expect(new Set(vistos)).toEqual(GEN_I);
    }
  });

  it('Draft: as opções de cada um saem só do filtro de cada franquia', () => {
    for (const seed of [1, 2, 3]) {
      rand = mulberry32(seed);
      const filtros: Filtros = { pokemon: { geracao: ['I'] }, jojo: { parte: ['Part 4'] } };
      const s = R(sala({ mode: 'draft', draft: { frs: ['pokemon', 'jojo', 'digimon'], x: 3, rounds: 1, filtros } }), { type: 'start' });
      const g = s.game as DraftGame;
      for (const t of Object.values(g.teams)) {
        expect(t.opts[0]).toHaveLength(3);
        for (const n of nomes(t.opts[0]!)) expect(GEN_I.has(n), n).toBe(true);
        for (const n of nomes(t.opts[1]!)) expect(PARTE_4.has(n), n).toBe(true);
        expect(t.opts[2]).toHaveLength(3);
      }
    }
  });

  it('Desenho: o personagem sai do filtro em todos os tipos, inclusive Ao vivo, Telefone e Monstro', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const tipo of ['tema', 'memoria', 'narracao', 'aovivo', 'telefone', 'partes'] as const) {
        rand = mulberry32(seed);
        const s = R(sala({ mode: 'desenho', desenho: { ...DEFAULT_CONFIG.desenho, frs: ['pokemon'], tipos: [tipo], filtros: SO_I } }), { type: 'start' });
        const g = s.game as DesenhoGame;
        expect(g.mode).toBe('desenho');
        const alvos = !g.sub ? [g.alvo] : g.sub.mode === 'telefone' ? g.sub.cadeias.map(c => c.alvo) : [g.sub.alvo];
        if (tipo === 'aovivo' || tipo === 'telefone' || tipo === 'partes') expect(g.sub?.mode).toBe(tipo);
        for (const a of alvos) expect(GEN_I.has(a.name), `${tipo}: ${a.name}`).toBe(true);
      }
    }
  });

  it('modo sem filtro ignora o filtro guardado em outro modo', () => {
    rand = mulberry32(4);
    const s = R(sala({ mode: 'rank', rank: { size: 20, frs: ['pokemon'], mix: false }, cup: { ...DEFAULT_CONFIG.cup, filtros: SO_I } }), { type: 'start' });
    expect((s.game as RankGame).rank.tops[0]!.slots).toHaveLength(20);
  });
});

describe('sala: o que impede de começar', () => {
  const cup = (filtros: Filtros) => sala({ mode: 'cup', cup: { size: 8, frs: ['pokemon', 'digimon'], even: true, mix: true, filtros } });

  it('catálogo que o host ainda não carregou: aviso e continua no lobby', () => {
    const s = R(cup(SO_I), { type: 'start' }, ctx({ catalogos: {} }));
    expect(s.phase).toBe('lobby');
    expect(s.notice).toBe('As informações de Pokémon pro filtro ainda não carregaram. Tente de novo em instantes.');
  });

  it('catálogo que não existe: pede pra tirar o filtro', () => {
    const s = R(cup(SO_I), { type: 'start' }, ctx({ catalogos: { pokemon: null } }));
    expect(s.phase).toBe('lobby');
    expect(s.notice).toBe('Não consegui carregar as informações de Pokémon pro filtro. Tire o filtro de Pokémon pra começar.');
  });

  it('filtro que não deixa ninguém (vale pra todos os modos com filtro)', () => {
    const nada: Filtros = { pokemon: { geracao: ['IX'] } };
    expect(R(cup(nada), { type: 'start' }).notice).toBe('Nenhum personagem de Pokémon passa no filtro. Ligue mais opções.');
    const des = R(sala({ mode: 'desenho', desenho: { ...DEFAULT_CONFIG.desenho, frs: ['pokemon'], filtros: nada } }), { type: 'start' });
    expect(des.phase).toBe('lobby');
    expect(des.notice).toBe('Nenhum personagem de Pokémon passa no filtro. Ligue mais opções.');
    expect(avisoDoFiltro({ ...DEFAULT_CONFIG, mode: 'draft', draft: { frs: ['pokemon'], x: 3, rounds: 1, filtros: nada } }, ctx(), k => k))
      .toBe('Nenhum personagem de pokemon passa no filtro. Ligue mais opções.');
  });

  it('depois de corrigir, começa (e o aviso some)', () => {
    let s = R(cup(SO_I), { type: 'start' }, ctx({ catalogos: {} }));
    s = R(s, { type: 'start' });
    expect(s.phase).toBe('play');
    expect(s.notice).toBe('');
  });
});

describe('protocolo e configuração do Desenho', () => {
  const view = (cfg: unknown) => ({
    code: 'ABCD', me: 'p1', hostId: 'h1', phase: 'lobby', notice: '', game: null, vote: null, cfg,
    players: [{ id: 'h1', name: 'Host', host: true, online: true, voted: false }],
  });

  it('visão sem filtro volta a mesma; com filtro, limpo', () => {
    const v = view(structuredClone(DEFAULT_CONFIG));
    const m = parseHostMsg({ t: 'state', view: v });
    expect(m?.t === 'state' && m.view).toBe(v);
    const cfg = { ...structuredClone(DEFAULT_CONFIG), cup: { ...DEFAULT_CONFIG.cup, filtros: { pokemon: { geracao: ['I', 7] }, franquiaNova: { x: ['y'] } } } };
    const r = parseHostMsg({ t: 'state', view: view(cfg) });
    expect(r?.t === 'state' && r.view.cfg.cup.filtros).toEqual(SO_I);
    // a visão original não muda
    expect(cfg.cup.filtros.franquiaNova).toEqual({ x: ['y'] });
  });

  it('filtro que não é objeto derruba a visão (como os outros campos tortos)', () => {
    for (const m of ['cup', 'draft', 'rank', 'desenho'] as const) {
      const cfg = { ...structuredClone(DEFAULT_CONFIG), [m]: { ...DEFAULT_CONFIG[m], filtros: ['pokemon'] } };
      expect(parseHostMsg({ t: 'state', view: view(cfg) }), m).toBeNull();
      const ok = { ...structuredClone(DEFAULT_CONFIG), [m]: { ...DEFAULT_CONFIG[m], filtros: SO_I } };
      expect(parseHostMsg({ t: 'state', view: view(ok) }), m).not.toBeNull();
    }
  });

  it('desSettings guarda o filtro limpo (vazio sai)', () => {
    expect(desSettings({ ...DEFAULT_CONFIG.desenho, filtros: SO_I }).filtros).toEqual(SO_I);
    expect('filtros' in desSettings({ ...DEFAULT_CONFIG.desenho, filtros: { xyz: { a: ['b'] } } })).toBe(false);
    expect('filtros' in desSettings(DEFAULT_CONFIG.desenho)).toBe(false);
  });
});
