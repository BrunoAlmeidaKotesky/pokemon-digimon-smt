// Top da galera: escolhas em segredo (galera.ts), junção sem repetir, um ranking por franquia, a final com os 3
// primeiros de cada uma, a visão de cada jogador e as mensagens; e a busca com filtros da grade (galera-grade.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import { montarLinhas, type Catalogo } from '../catalog/model';
import { makeList, mulberry32 } from '../core/test-helpers';
import { facetasDe } from '../filtros/facetas';
import type { Item } from '../types';
import { GAL_X, galX } from './galera';
import { filtrarGrade, gradeVazia, opcoesGrade, temFiltroGrade } from './galera-grade';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, GaleraGame, GaleraView, OnlineConfig, RoomState, Vote } from './types';
import { viewFor } from './view';

const LISTS: Record<string, Item[] | null> = { pokemon: makeList('P', 12), digimon: makeList('D', 10), smt: makeList('S', 6), jojo: null };
const P = LISTS.pokemon!.map(x => x.name), D = LISTS.digimon!.map(x => x.name), S = LISTS.smt!.map(x => x.name);

let rand = mulberry32(5);
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now: 1000, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()) => reduce(s, a, c);
const G = (s: RoomState) => s.game as GaleraGame;
const V = (s: RoomState) => s.vote as Vote;
const visao = (s: RoomState, id: string) => viewFor(s, id, 1000).game as GaleraView;

function sala(nomes: string[] = ['Ana', 'Bia'], galera: Partial<OnlineConfig['galera']> = {}, over: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, mode: 'galera', galera: { ...DEFAULT_CONFIG.galera, ...galera }, ...over });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], galera?: Partial<OnlineConfig['galera']>, over?: Partial<OnlineConfig>) => R(sala(nomes, galera, over), { type: 'start' });
const marcar = (s: RoomState, id: string, fr: string, nome: string, on = true, jogo = G(s).jogo) => R(s, { type: 'galEscolher', id, jogo, fr, nome, on });
const pronto = (s: RoomState, id: string, sim = true) => R(s, { type: 'galPronto', id, jogo: G(s).jogo, pronto: sim });
function escolhas(s: RoomState, por: Record<string, [string, string][]>): RoomState {
  for (const [id, l] of Object.entries(por)) for (const [fr, nome] of l) s = marcar(s, id, fr, nome);
  return s;
}
const todosProntos = (s: RoomState) => s.players.reduce((x, p) => (G(x).passo === 'escolher' ? pronto(x, p.id) : x), s);
/** Todos votam na primeira posição livre e o host avança. */
function decide(s: RoomState): RoomState {
  const { seq, pos } = V(s);
  for (const p of s.players) s = R(s, { type: 'vote', id: p.id, seq, idx: pos!.free[0]! });
  return R(s, { type: 'next' });
}
function ate(s: RoomState, passo: GaleraGame['passo']): RoomState {
  for (let i = 0; i < 100 && G(s).passo !== passo; i++) s = decide(s);
  expect(G(s).passo).toBe(passo);
  return s;
}
const nomes = (l: readonly ({ name: string } | null)[]) => l.map(e => e?.name);

beforeEach(() => {
  rand = mulberry32(5);
});

describe('Top da galera: escolher', () => {
  it('começa com todo mundo escolhendo, sem votação', () => {
    const s = comecada();
    expect(s.phase).toBe('play');
    expect(s.vote).toBeNull();
    expect(G(s)).toMatchObject({ mode: 'galera', passo: 'escolher', frs: ['pokemon', 'digimon'], x: 3, prontos: [], rank: null, final: null });
  });

  it('avisa sem franquia, com franquia desconhecida ou com lista que não carregou', () => {
    expect(comecada([], { frs: [] }).notice).toBe('Escolha pelo menos uma franquia.');
    expect(comecada([], { frs: [3 as unknown as string] }).notice).toBe('Franquia desconhecida no Top da galera.');
    const s = comecada([], { frs: ['pokemon', 'jojo'] });
    expect(s.phase).toBe('lobby');
    expect(s.notice).toBe('Lista de JoJo ainda não carregou.');
  });

  it('X fica nos limites', () => {
    expect([0, 99, 4.4, NaN, '3', undefined].map(galX)).toEqual([GAL_X.min, GAL_X.max, 4, 3, 3, 3]);
    expect(G(comecada([], { x: 99 })).x).toBe(GAL_X.max);
  });

  it('marca até X por franquia, desmarca, e não aceita repetido, franquia de fora nem jogo anterior', () => {
    let s = escolhas(comecada(), { ana: [['pokemon', P[0]!], ['pokemon', P[1]!], ['pokemon', P[2]!]] });
    expect(marcar(s, 'ana', 'pokemon', P[3]!)).toBe(s);
    expect(marcar(s, 'ana', 'pokemon', P[0]!)).toBe(s);
    expect(marcar(s, 'ana', 'smt', S[0]!)).toBe(s);
    expect(marcar(s, 'fulano', 'pokemon', P[0]!)).toBe(s);
    expect(marcar(s, 'ana', 'digimon', D[0]!, true, G(s).jogo - 1)).toBe(s);
    // o limite é por franquia
    s = marcar(s, 'ana', 'digimon', D[0]!);
    s = marcar(s, 'ana', 'pokemon', P[1]!, false);
    s = marcar(s, 'ana', 'pokemon', P[3]!);
    expect(visao(s, 'ana').minhas).toEqual({ pokemon: [P[0], P[2], P[3]], digimon: [D[0]] });
  });

  it('personagem que não está na lista do host: não entra e quem escolheu fica sabendo', () => {
    let s = marcar(comecada(), 'ana', 'pokemon', 'Missingno');
    expect(visao(s, 'ana')).toMatchObject({ minhas: { pokemon: [] }, recusa: { fr: 'pokemon', nome: 'Missingno' } });
    expect(visao(s, 'bia').recusa).toBeNull();
    s = marcar(s, 'ana', 'pokemon', P[0]!);
    expect(visao(s, 'ana').recusa).toBeNull();
  });

  it('o filtro do host vale nas escolhas', () => {
    const cat: Catalogo = { chave: 'pokemon', fonte: 't', geradoEm: '', campos: [], imagens: new Map(), itens: new Map(P.map((n, i) => [n, { geracao: i < 6 ? 'I' : 'II' }])) };
    const c = () => ctx({ catalogos: { pokemon: cat } });
    let s = R(sala(['Ana'], { frs: ['pokemon'], filtros: { pokemon: { geracao: ['I'] } } }), { type: 'start' }, c());
    s = R(s, { type: 'galEscolher', id: 'ana', jogo: G(s).jogo, fr: 'pokemon', nome: P[7]!, on: true }, c());
    s = R(s, { type: 'galEscolher', id: 'ana', jogo: G(s).jogo, fr: 'pokemon', nome: P[1]!, on: true }, c());
    expect(visao(s, 'ana').minhas).toEqual({ pokemon: [P[1]] });
  });

  it('as escolhas são secretas: os outros só veem quantas', () => {
    const s = escolhas(comecada(), { ana: [['pokemon', P[0]!], ['digimon', D[4]!]] });
    const v = viewFor(s, 'bia', 1000);
    expect((v.game as GaleraView).contagem).toEqual([{ id: 'h', n: 0 }, { id: 'ana', n: 2 }, { id: 'bia', n: 0 }]);
    expect(JSON.stringify(v.game)).not.toContain(`"${P[0]}"`);
    expect(JSON.stringify(v.game)).not.toContain(`"${D[4]}"`);
  });

  it('pronto precisa de uma escolha, trava as escolhas e dá pra voltar atrás', () => {
    let s = comecada();
    expect(pronto(s, 'ana')).toBe(s);
    s = pronto(marcar(s, 'ana', 'pokemon', P[0]!), 'ana');
    expect(G(s).prontos).toEqual(['ana']);
    expect(marcar(s, 'ana', 'pokemon', P[1]!)).toBe(s);
    s = marcar(pronto(s, 'ana', false), 'ana', 'pokemon', P[1]!);
    expect(visao(s, 'ana').minhas.pokemon).toEqual([P[0], P[1]]);
  });
});

describe('Top da galera: quando o ranking começa', () => {
  const base = () => escolhas(comecada(), { h: [['pokemon', P[0]!]], ana: [['pokemon', P[1]!]], bia: [['pokemon', P[2]!]] });

  it('com todos prontos; quem está fora do ar não segura, mas o que marcou entra', () => {
    let s = pronto(pronto(base(), 'h'), 'ana');
    expect(G(s).passo).toBe('escolher');
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s).passo).toBe('ranking');
    expect(nomes(G(s).rank!.tops[0]!.queue).sort()).toEqual([P[0], P[1], P[2]].sort());
  });

  it('quem sai leva as escolhas', () => {
    const s = R(pronto(pronto(base(), 'h'), 'ana'), { type: 'leave', id: 'bia' });
    expect(G(s).passo).toBe('ranking');
    expect(nomes(G(s).rank!.tops[0]!.queue).sort()).toEqual([P[0], P[1]].sort());
  });

  it('quem entra no meio também escolhe', () => {
    let s = R(pronto(pronto(base(), 'h'), 'ana'), { type: 'join', id: 'caio', name: 'Caio' });
    s = pronto(s, 'bia');
    expect(G(s).passo).toBe('escolher');
    s = pronto(marcar(s, 'caio', 'digimon', D[0]!), 'caio');
    expect(G(s).passo).toBe('ranking');
    expect(G(s).rank!.tops.map(t => t.fr)).toEqual(['pokemon', 'digimon']);
  });

  it('o host pode começar sem esperar, se alguém já escolheu', () => {
    const vazio = R(comecada(), { type: 'skip' });
    expect(vazio.notice).toBe('Ninguém escolheu personagem ainda.');
    expect(G(vazio).passo).toBe('escolher');
    expect(G(R(base(), { type: 'skip' })).passo).toBe('ranking');
  });
});

describe('Top da galera: rankings e final', () => {
  const tres = () => todosProntos(escolhas(comecada(['Ana', 'Bia'], { frs: ['pokemon', 'digimon', 'smt'] }), {
    h: [['pokemon', P[0]!], ['pokemon', P[1]!], ['digimon', D[0]!]],
    ana: [['pokemon', P[1]!], ['pokemon', P[2]!], ['digimon', D[1]!], ['smt', S[0]!]],
    bia: [['pokemon', P[1]!], ['pokemon', P[3]!]],
  }));

  it('repetido entra uma vez só e a votação é a do Ranking', () => {
    const s = tres();
    expect(G(s).rank!.tops.map(t => [t.fr, t.slots.length])).toEqual([['pokemon', 4], ['digimon', 2], ['smt', 1]]);
    expect(nomes(G(s).rank!.tops[0]!.queue).sort()).toEqual([P[0], P[1], P[2], P[3]].sort());
    expect(V(s).pos).toEqual({ n: 4, free: [0, 1, 2, 3] });
    expect(V(s).items).toEqual([G(s).rank!.tops[0]!.queue[0]]);
  });

  it('franquia com um personagem só não tem votação; franquia sem escolha fica de fora', () => {
    let s = tres();
    expect(nomes(G(s).rank!.tops[2]!.slots)).toEqual([S[0]]);
    s = ate(s, 'previa');
    expect(s.vote).toBeNull();
    const so = todosProntos(escolhas(comecada([]), { h: [['digimon', D[0]!], ['digimon', D[1]!]] }));
    expect(G(so).rank!.tops.map(t => t.fr)).toEqual(['digimon']);
  });

  it('a final tem os 3 primeiros de cada franquia e termina com o top pronto', () => {
    let s = ate(tres(), 'previa');
    const esperados = G(s).rank!.tops.flatMap(t => nomes(t.slots.slice(0, 3)));
    expect(esperados).toHaveLength(6);
    expect(viewFor(s, 'ana', 1000).vote).toBeNull();
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('final');
    expect(nomes(G(s).final!.tops[0]!.queue).sort()).toEqual([...esperados].sort());
    s = ate(s, 'fim');
    expect(s.vote).toBeNull();
    expect(nomes(G(s).final!.tops[0]!.slots).sort()).toEqual([...esperados].sort());
    expect(R(s, { type: 'next' })).toBe(s);
  });

  it('com uma franquia só, o top dela já é o fim', () => {
    const s = ate(todosProntos(escolhas(comecada(['Ana'], { frs: ['pokemon'] }), { h: [['pokemon', P[0]!]], ana: [['pokemon', P[1]!]] })), 'fim');
    expect(G(s).final).toBeNull();
    expect(visao(s, 'ana').autores).toHaveLength(1);
  });

  it('um personagem só no jogo inteiro: vai direto pro fim', () => {
    const s = todosProntos(escolhas(comecada(['Ana']), { h: [['pokemon', P[0]!]], ana: [['pokemon', P[0]!]] }));
    expect(G(s).passo).toBe('fim');
    expect(visao(s, 'ana').autores).toEqual(['Host', 'Ana']);
  });

  it('quem escolheu só aparece depois da votação, e a fila nunca sai do host', () => {
    let s = tres();
    const e = V(s).items[0]!;
    const fila = nomes(G(s).rank!.tops[0]!.queue).slice(1);
    const v = visao(s, 'bia');
    expect(v.autores).toEqual([]);
    expect(v.tops[0]).toMatchObject({ fr: 'pokemon', slots: [null, null, null, null], left: 4 });
    // só as próprias escolhas aparecem na visão
    for (const n of fila) if (!v.minhas.pokemon!.includes(n!)) expect(JSON.stringify(viewFor(s, 'bia', 1000).game)).not.toContain(`"${n}"`);
    s = R(s, { type: 'close' });
    const quem = { [P[0]!]: ['Host'], [P[1]!]: ['Host', 'Ana', 'Bia'], [P[2]!]: ['Ana'], [P[3]!]: ['Bia'] };
    expect(visao(s, 'bia').autores).toEqual(quem[e.name]);
  });

  it('a roleta do host e a volta ao lobby funcionam', () => {
    let s = todosProntos(escolhas(comecada([], {}, { roulette: true }), { h: [['pokemon', P[0]!], ['pokemon', P[1]!]] }));
    s = R(s, { type: 'spin' });
    expect(V(s).result?.how).toBe('roleta');
    s = R(s, { type: 'lobby' });
    expect(s.game).toBeNull();
    // o próximo jogo tem outro nº: escolha atrasada do anterior não vale
    expect(G(R(s, { type: 'start' })).jogo).toBeGreaterThan(1);
  });
});

describe('Top da galera: mensagens', () => {
  it('valida o que vem do jogador', () => {
    const ok = { t: 'galEscolher', jogo: 1, fr: 'pokemon', nome: 'Pikachu', on: true };
    expect(parseClientMsg({ ...ok, lixo: 1 })).toEqual(ok);
    for (const x of [{ jogo: -1 }, { fr: 3 }, { nome: '' }, { nome: 'x'.repeat(500) }, { on: 'sim' }]) expect(parseClientMsg({ ...ok, ...x })).toBeNull();
    expect(parseClientMsg({ t: 'galPronto', jogo: 1, pronto: false })).toEqual({ t: 'galPronto', jogo: 1, pronto: false });
    expect(parseClientMsg({ t: 'galPronto', jogo: 1 })).toBeNull();
  });

  it('o jogador aceita a visão de cada passo e recusa a torta', () => {
    let s = comecada(['Ana']);
    const aceita = (x: RoomState) => expect(parseHostMsg({ t: 'state', view: JSON.parse(JSON.stringify(viewFor(x, 'ana', 1000))) })).not.toBeNull();
    aceita(s);
    s = todosProntos(escolhas(s, { h: [['pokemon', P[0]!], ['digimon', D[0]!]], ana: [['pokemon', P[1]!], ['digimon', D[1]!]] }));
    aceita(s);
    s = ate(s, 'previa');
    aceita(s);
    s = R(s, { type: 'next' });
    aceita(s);
    aceita(ate(s, 'fim'));
    const v = viewFor(s, 'ana', 1000);
    for (const x of [{ final: null }, { passo: 'xyz' }, { minhas: { pokemon: [1] } }, { tops: [{}] }, { recusa: {} }])
      expect(parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, ...x } } })).toBeNull();
    // host de versão anterior não manda a configuração do modo
    const { galera: _, ...cfg } = v.cfg;
    expect(parseHostMsg({ t: 'state', view: { ...v, cfg, game: null, vote: null } })).not.toBeNull();
  });
});

describe('grade de escolha: busca e filtros', () => {
  const itens: [string, Record<string, string | string[]>][] = [
    ['Charizard', { geracao: 'I', tipo: ['Fire', 'Flying'] }], ['Mega Charizard', { geracao: 'VI', tipo: ['Fire', 'Dragon'] }],
    ['Flabébé', { geracao: 'VI', tipo: ['Fairy'] }], ['Squirtle', { geracao: 'I', tipo: ['Water'] }],
  ];
  const cat: Catalogo = { chave: 'pokemon', fonte: 't', geradoEm: '', campos: [{ id: 'tipo', rotulo: 'Tipo' }], itens: new Map(itens), imagens: new Map() };
  const linhas = montarLinhas(itens.map(([name]) => ({ name, img: '' })), cat);
  const acha = (q: string, facetas: Record<string, string> = {}) => filtrarGrade('pokemon', linhas, { q, facetas }, cat).map(l => l.nome);

  it('busca sem acento, por nome e informação, com quem começa pelo texto na frente', () => {
    expect(acha('flabebe')).toEqual(['Flabébé']);
    expect(filtrarGrade('pokemon', [...linhas].reverse(), { q: 'char', facetas: {} }, cat).map(l => l.nome)).toEqual(['Charizard', 'Mega Charizard']);
    expect(acha('water')).toEqual(['Squirtle']);
    expect(acha('charizard dragon')).toEqual(['Mega Charizard']);
    expect(acha('nada')).toEqual([]);
    expect(acha('')).toHaveLength(4);
  });

  it('as facetas somam com a busca; sem catálogo, não filtram', () => {
    expect(acha('', { geracao: 'I' })).toEqual(['Charizard', 'Squirtle']);
    expect(acha('char', { geracao: 'VI', tipo: 'Fire' })).toEqual(['Mega Charizard']);
    expect(filtrarGrade('pokemon', linhas, { q: '', facetas: { geracao: 'I' } }, null)).toHaveLength(4);
    expect([temFiltroGrade(gradeVazia()), temFiltroGrade({ q: ' ', facetas: { a: '' } }), temFiltroGrade({ q: '', facetas: { a: 'x' } })]).toEqual([false, false, true]);
  });

  it('cada opção conta com as outras facetas ligadas; as vazias somem, menos a escolhida', () => {
    const ops = (facetas: Record<string, string>) => Object.fromEntries(opcoesGrade('pokemon', linhas, facetasDe('pokemon', cat), { q: '', facetas }, cat).map(f => [f.id, f.valores.map(v => `${v.id}:${v.n}`)]));
    expect(ops({})).toEqual({ geracao: ['I:2', 'VI:2'], tipo: ['Fire:2', 'Water:1', 'Flying:1', 'Dragon:1', 'Fairy:1'] });
    expect(ops({ geracao: 'I' })).toEqual({ geracao: ['I:2', 'VI:2'], tipo: ['Fire:1', 'Water:1', 'Flying:1'] });
    expect(ops({ geracao: 'I', tipo: 'Dragon' }).tipo).toContain('Dragon:0');
  });
});
