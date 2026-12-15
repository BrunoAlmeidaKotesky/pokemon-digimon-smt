import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import {
  BAT_BONUS, BAT_BONUS_FINAL, BAT_MIN_JOGADORES, BAT_PADRAO, BAT_RODADAS, batSettings, dueloAtual, limparNomeBicho,
  MAX_BATIZADO, nomeEtapa,
} from './batizado';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, BatDuelo, BatizadoGame, BatizadoView, Ctx, OnlineConfig, RoomState } from './types';
import { viewFor } from './view';

// ---------- fixtures ----------

/** Congela tudo (o redutor que tentar mudar o estado de entrada lança TypeError). */
function deepFreeze<T>(o: T, seen = new WeakSet<object>()): T {
  if (o && typeof o === 'object' && !seen.has(o)) {
    seen.add(o);
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v, seen);
  }
  return o;
}

const LISTS: Record<string, Item[] | null> = deepFreeze({
  pokemon: makeList('P', 12),
  digimon: makeList('D', 10),
});

let rand = mulberry32(3);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });

/** reduce com o estado de entrada congelado. */
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(deepFreeze(s), a, c);

const HOST = { id: 'h', name: 'Host' };
/** Sala do Batizado com o host + estes jogadores (id = nome em minúsculas). */
function room(names: string[] = ['Ana', 'Bia'], bat: Partial<OnlineConfig['batizado']> = {}, cfg: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, ...cfg, mode: 'batizado', batizado: { ...BAT_PADRAO, ...bat } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names?: string[], bat?: Partial<OnlineConfig['batizado']>, cfg?: Partial<OnlineConfig>) =>
  R(room(names, bat, cfg), { type: 'start' });

const G = (s: RoomState) => s.game as BatizadoGame;
const D = (s: RoomState) => dueloAtual(G(s)) as BatDuelo;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as BatizadoView;
const nome = (s: RoomState, id: string, n: string, c?: Ctx) => R(s, { type: 'nome', id, rodada: G(s).rodada, nome: n }, c);
function nomes(s: RoomState, ns: Record<string, string>): RoomState {
  for (const [id, n] of Object.entries(ns)) s = nome(s, id, n);
  return s;
}
const votar = (s: RoomState, id: string, idx: number, c?: Ctx) => R(s, { type: 'vote', id, seq: D(s).seq, idx }, c);
/** Todo mundo no ar vota em `idx` (o último voto apura). */
function todosVotam(s: RoomState, idx: number, c?: Ctx): RoomState {
  for (const p of s.players.filter(x => x.online)) if (!D(s).w) s = votar(s, p.id, idx, c);
  return s;
}
/** Lado do duelo da vez em que está `k` (id do autor, ou rodada na final); 0 se não está no duelo. */
const lado = (s: RoomState, k: string) => (D(s).b === k ? 1 : 0);
/** Joga a fase de duelos (rodada ou final) com todo mundo votando no lado de `favorito` quando ele está no duelo. */
function jogarDuelos(s: RoomState, favorito: string): RoomState {
  while (G(s).passo === 'duelo' || G(s).passo === 'final') {
    s = todosVotam(s, lado(s, favorito));
    s = R(s, { type: 'next' });
  }
  return s;
}
/** Uma rodada inteira: os nomes chegam, o host fecha (se faltar alguém) e `favorito` ganha os duelos dele. */
function jogarRodada(s: RoomState, ns: Record<string, string>, favorito: string): RoomState {
  s = nomes(s, ns);
  if (G(s).passo === 'nomear') s = R(s, { type: 'skip' });
  return jogarDuelos(s, favorito);
}

/** A visão de cada jogador passa na validação do protocolo. */
function confereProtocolo(s: RoomState) {
  for (const p of s.players) {
    expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, now) }), `visão de ${p.id} no passo ${G(s).passo}`).not.toBeNull();
  }
}

/** A roleta do duelo decidiu de um jeito que todos os aparelhos reproduzem. */
function giroCoerente(d: BatDuelo) {
  expect(d.giro).not.toBeNull();
  const g = d.giro!;
  expect(g.among).toEqual([0, 1]);
  expect(d.w).toBe((g.start + g.total) % 2 === 0 ? d.a : d.b);
}

beforeEach(() => {
  rand = mulberry32(3);
  now = 10_000;
});

// ---------- testes ----------

describe('configuração e textos', () => {
  it('batSettings: padrão, limites e franquias sem repetir', () => {
    expect(DEFAULT_CONFIG.batizado).toEqual(BAT_PADRAO);
    expect(batSettings(null)).toEqual(BAT_PADRAO);
    expect(batSettings(undefined)).toEqual(BAT_PADRAO);
    expect(batSettings({ frs: ['pokemon', 'pokemon', 3 as never, 'smt'], rodadas: 99, tempo: 7 })).toEqual({
      frs: ['pokemon', 'smt'], rodadas: BAT_RODADAS.max, tempo: 60,
    });
    expect(batSettings({ rodadas: 0.4, tempo: 0 })).toMatchObject({ rodadas: BAT_RODADAS.min, tempo: 0 });
    expect(batSettings({ rodadas: 2.6, tempo: 120 })).toMatchObject({ rodadas: 3, tempo: 120 });
    expect(batSettings({ rodadas: NaN }).rodadas).toBe(BAT_RODADAS.def);
    expect(batSettings({ rodadas: Infinity }).rodadas).toBe(BAT_RODADAS.def);
    expect(batSettings({ rodadas: '5' as never }).rodadas).toBe(BAT_RODADAS.def);
    expect(batSettings({ frs: 'pokemon' as never }).frs).toEqual(BAT_PADRAO.frs);
    // a cópia é nova: mexer nela não muda o padrão
    batSettings(null).frs.push('smt');
    expect(BAT_PADRAO.frs).toEqual(['pokemon', 'digimon']);
  });

  it('limparNomeBicho: espaços viram um, sem controle nem direção de texto, até 40 caracteres', () => {
    expect(limparNomeBicho('  Pika    chu  ')).toBe('Pika chu');
    expect(limparNomeBicho('\tFoo\nBar\r\n')).toBe('Foo Bar');
    expect(limparNomeBicho('a\u0007b‎c‮d⁦e')).toBe('abcde');
    expect(limparNomeBicho('x'.repeat(100))).toBe('x'.repeat(MAX_BATIZADO));
    expect(MAX_BATIZADO).toBe(40);
    // conta por caractere: emoji não é cortado no meio
    expect(Array.from(limparNomeBicho('🐉'.repeat(50)))).toHaveLength(40);
    // o corte não deixa espaço sobrando na ponta
    expect(limparNomeBicho('a'.repeat(39) + ' bcd')).toBe('a'.repeat(39));
    expect(limparNomeBicho('   ')).toBe('');
    expect(limparNomeBicho('\u0000‏')).toBe('');
  });

  it('nomeEtapa pelo número de nomes na fase', () => {
    expect([1, 2].map(nomeEtapa)).toEqual(['Final', 'Final']);
    expect([3, 4].map(nomeEtapa)).toEqual(['Semifinal', 'Semifinal']);
    expect([5, 8].map(nomeEtapa)).toEqual(['Quartas de final', 'Quartas de final']);
    expect([9, 16].map(nomeEtapa)).toEqual(['Oitavas de final', 'Oitavas de final']);
    expect(nomeEtapa(17)).toBe('Primeira fase');
  });
});

describe('começo', () => {
  it('avisos que deixam a sala no lobby', () => {
    const semFr = R(room(['Ana'], { frs: [] }), { type: 'start' });
    expect(semFr).toMatchObject({ phase: 'lobby', game: null, notice: 'Escolha pelo menos uma franquia.' });
    const semLista = R(room(['Ana'], { frs: ['pokemon', 'smt'] }), { type: 'start' });
    expect(semLista).toMatchObject({ phase: 'lobby', game: null, notice: 'Lista de SMT ainda não carregou.' });
    const vazia = R(room(['Ana']), { type: 'start' }, ctx({ lists: { pokemon: [], digimon: LISTS.digimon ?? null } }));
    expect(vazia.notice).toBe('Lista de Pokémon ainda não carregou.');
    const custom = R(room(['Ana'], { frs: ['c-meus'] }), { type: 'start' }, ctx({ labels: { 'c-meus': 'Meus bichos' } }));
    expect(custom.notice).toBe('Lista de Meus bichos ainda não carregou.');
    expect(BAT_MIN_JOGADORES).toBe(2);
    const sozinho = R(room([]), { type: 'start' });
    expect(sozinho).toMatchObject({ phase: 'lobby', game: null, notice: 'O Batizado precisa de pelo menos 2 jogadores.' });
  });

  it('sorteia o bicho, abre a rodada 1 pra escrever, com o prazo e o placar zerado', () => {
    const s = started(['Ana', 'Bia'], { rodadas: 2, tempo: 60 });
    const g = G(s);
    expect(s).toMatchObject({ phase: 'play', notice: '', vote: null });
    expect(g).toMatchObject({ mode: 'batizado', rodadas: 2, tempo: 60, rodada: 1, passo: 'nomear', prazo: now + 60_000, nomes: {}, etapas: [], grande: false });
    expect(['pokemon', 'digimon']).toContain(g.bicho.fr);
    expect(LISTS[g.bicho.fr]!.map(x => x.name)).toContain(g.bicho.name);
    expect(g.placar).toEqual({ h: 0, ana: 0, bia: 0 });
    const v = V(s, 'ana');
    expect(v).toMatchObject({ passo: 'nomear', img: g.bicho.img, fr: g.bicho.fr, restante: 60_000, prontos: 0, total: 3, meu: null, duelo: null, real: null });
    // o nome de verdade não vai pra ninguém
    for (const p of s.players) expect(JSON.stringify(viewFor(s, p.id, now))).not.toContain(`"${g.bicho.name}"`);
    now += 15_000;
    expect(V(s, 'ana').restante).toBe(45_000);
    confereProtocolo(s);
  });

  it('tempo 0 = sem limite: sem prazo, e o relógio do host não fecha', () => {
    const s = started(['Ana'], { tempo: 0 });
    expect(G(s).prazo).toBe(0);
    expect(V(s, 'h').restante).toBe(0);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 10_000_000 }))).toBe(s);
  });
});

describe('nomes', () => {
  it('cada um manda o seu (dá pra trocar); os outros só sabem que mandou', () => {
    let s = started();
    s = nome(s, 'ana', '  Pika   chu ');
    expect(G(s).nomes).toEqual({ ana: 'Pika chu' });
    expect(V(s, 'ana')).toMatchObject({ meu: 'Pika chu', prontos: 1, total: 3, quemMandou: ['ana'] });
    expect(V(s, 'bia').meu).toBeNull();
    expect(JSON.stringify(viewFor(s, 'bia', now))).not.toContain('Pika chu');
    // o mesmo nome (depois de limpo) não muda nada
    expect(nome(s, 'ana', 'Pika chu ')).toBe(s);
    s = nome(s, 'ana', 'Raichu');
    expect(G(s).nomes.ana).toBe('Raichu');
    expect(G(s).passo).toBe('nomear');
    confereProtocolo(s);
  });

  it('ignora rodada errada, nome vazio, só espaço ou só controle, jogador desconhecido e nome que não é texto', () => {
    const s = started();
    expect(R(s, { type: 'nome', id: 'ana', rodada: 2, nome: 'X' })).toBe(s);
    expect(nome(s, 'ana', '')).toBe(s);
    expect(nome(s, 'ana', '    ')).toBe(s);
    expect(nome(s, 'ana', '\u0007‎‮')).toBe(s);
    expect(nome(s, 'zz', 'Intruso')).toBe(s);
    expect(nome(s, 'ana', 42 as never)).toBe(s);
  });

  it('corta o nome em 40 caracteres', () => {
    const s = nome(started(), 'ana', 'x'.repeat(100));
    expect(G(s).nomes.ana).toBe('x'.repeat(40));
  });

  it('fecha sozinho quando todos no ar mandam; depois disso, nome não muda', () => {
    let s = started(['Ana', 'Bia']);
    s = nomes(s, { h: 'Alfa', ana: 'Beta' });
    expect(G(s).passo).toBe('nomear');
    s = nome(s, 'bia', 'Gama');
    expect(G(s).passo).toBe('duelo');
    expect(nome(s, 'bia', 'Delta')).toBe(s);
  });

  it('quem caiu ou saiu não segura a fase de escrever', () => {
    let s = started(['Ana', 'Bia']);
    s = nomes(s, { h: 'Alfa', ana: 'Beta' });
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s).passo).toBe('duelo');
    expect(G(s).etapas[0]!.ids.sort()).toEqual(['ana', 'h']);

    let t = started(['Ana', 'Bia']);
    t = nomes(t, { h: 'Alfa', ana: 'Beta' });
    t = R(t, { type: 'leave', id: 'bia' });
    expect(G(t).passo).toBe('duelo');
  });

  it('quem entra no meio entra no placar e precisa mandar também', () => {
    let s = started(['Ana']);
    s = nome(s, 'h', 'Alfa');
    s = R(s, { type: 'join', id: 'bia', name: 'Bia' });
    expect(G(s).placar).toEqual({ h: 0, ana: 0, bia: 0 });
    s = nome(s, 'ana', 'Beta');
    expect(G(s).passo).toBe('nomear');
    s = nome(s, 'bia', 'Gama');
    expect(G(s).passo).toBe('duelo');
  });

  it('o relógio do host fecha no prazo, com os nomes que chegaram', () => {
    let s = started(['Ana', 'Bia'], { tempo: 30 });
    s = nomes(s, { h: 'Alfa', ana: 'Beta' });
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 29_999 }))).toBe(s);
    now += 30_000;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('duelo');
    expect(Object.keys(G(s).nomes).sort()).toEqual(['ana', 'h']);
    // fora da fase de escrever o relógio não faz nada
    expect(R(s, { type: 'tempo' })).toBe(s);
  });

  it('o host pode encerrar a fase de escrever antes (skip); depois, skip não faz nada', () => {
    let s = started(['Ana', 'Bia']);
    s = nomes(s, { h: 'Alfa', ana: 'Beta' });
    s = R(s, { type: 'skip' });
    expect(G(s).passo).toBe('duelo');
    expect(R(s, { type: 'skip' })).toBe(s);
  });

  it('nenhum nome: rodada sem campeão, sem pontos', () => {
    const s = R(started(), { type: 'skip' });
    const g = G(s);
    expect(g).toMatchObject({ passo: 'resultado', campeao: null, placar: { h: 0, ana: 0, bia: 0 } });
    expect(g.historico).toEqual([{ rodada: 1, bicho: g.bicho, nome: '', autor: null }]);
    expect(V(s, 'ana')).toMatchObject({ campeao: null, todos: [], real: g.bicho, duelo: null });
    confereProtocolo(s);
  });

  it(`um nome só: ele é o campeão direto (+${BAT_BONUS})`, () => {
    let s = nome(started(), 'ana', 'Sozinho');
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'resultado', campeao: 'ana', etapas: [] });
    expect(G(s).placar).toEqual({ h: 0, ana: BAT_BONUS, bia: 0 });
    expect(V(s, 'h')).toMatchObject({ campeao: { nome: 'Sozinho', autor: 'Ana' }, todos: [{ nome: 'Sozinho', autor: 'Ana' }] });
    expect(G(s).historico[0]).toMatchObject({ rodada: 1, nome: 'Sozinho', autor: 'ana' });
  });
});

describe('mata-mata dos nomes', () => {
  it('dois nomes: um duelo só, a Final', () => {
    const s = nomes(started(['Ana']), { h: 'Alfa', ana: 'Beta' });
    const g = G(s);
    expect(g.etapas).toHaveLength(1);
    expect(g.etapas[0]!.duelos).toHaveLength(1);
    expect(g.etapas[0]!.folga).toBeNull();
    expect([D(s).a, D(s).b].sort()).toEqual(['ana', 'h']);
    const v = V(s, 'ana');
    expect(v.duelo).toMatchObject({ titulo: 'Final', autores: null, resultado: null, mine: null, podem: 2, votaram: 0 });
    expect([...v.duelo!.nomes].sort()).toEqual(['Alfa', 'Beta']);
    expect(v.chave).toEqual([{ titulo: 'Final', duelos: [{ a: g.nomes[D(s).a], b: g.nomes[D(s).b], w: null }], folga: null }]);
    // o bicho é o mesmo pra todos e não vem por lado
    expect(v.duelo!.bichos).toBeUndefined();
    confereProtocolo(s);
  });

  it('número ímpar: o último da chave passa direto (folga) pra próxima fase', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta', bia: 'Gama' });
    const e = G(s).etapas[0]!;
    expect(e.ids).toHaveLength(3);
    expect(e.duelos).toEqual([expect.objectContaining({ a: e.ids[0], b: e.ids[1] })]);
    expect(e.folga).toBe(e.ids[2]);
    expect(V(s, 'h').duelo!.titulo).toBe('Semifinal');
    expect(V(s, 'h').chave[0]!.folga).toBe(G(s).nomes[e.folga!]);
    s = todosVotam(s, 0);
    const w1 = D(s).w;
    expect(w1).toBe(e.ids[0]);
    s = R(s, { type: 'next' });
    const e2 = G(s).etapas[1]!;
    expect(e2.ids).toEqual([w1, e.folga]);
    expect(V(s, 'h').duelo!.titulo).toBe('Final');
    expect(V(s, 'h').chave.map(x => x.titulo)).toEqual(['Semifinal', 'Final']);
    s = todosVotam(s, 1);
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ passo: 'resultado', campeao: e.folga });
    confereProtocolo(s);
  });

  it('cinco nomes: quartas com dois duelos, um de cada vez; "next" só depois de decidir', () => {
    let s = nomes(started(['Ana', 'Bia', 'Caio', 'Duda']), { h: 'A1', ana: 'A2', bia: 'A3', caio: 'A4', duda: 'A5' });
    const e = G(s).etapas[0]!;
    expect(e.duelos).toHaveLength(2);
    expect(e.folga).toBe(e.ids[4]);
    expect(V(s, 'h').duelo!.titulo).toBe('Quartas de final · duelo 1 de 2');
    // duelo aberto: o host não pula
    expect(R(s, { type: 'next' })).toBe(s);
    const seq1 = D(s).seq;
    s = todosVotam(s, 1);
    s = R(s, { type: 'next' });
    expect(G(s).atual).toBe(1);
    expect(V(s, 'h').duelo!.titulo).toBe('Quartas de final · duelo 2 de 2');
    expect(D(s).seq).toBeGreaterThan(seq1);
    // voto atrasado (do duelo anterior) é ignorado
    expect(R(s, { type: 'vote', id: 'ana', seq: seq1, idx: 0 })).toBe(s);
    s = todosVotam(s, 0);
    s = R(s, { type: 'next' });
    expect(G(s).etapas[1]!.ids).toEqual([e.ids[1], e.ids[2], e.ids[4]]);
    expect(V(s, 'h').duelo!.titulo).toBe('Semifinal');
    expect(V(s, 'h').chave[0]!.duelos.map(x => x.w)).toEqual([1, 0]);
    confereProtocolo(s);
  });
});

describe('votação', () => {
  it('todo mundo no ar vota, inclusive os autores no próprio nome; dá pra trocar o voto', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta' });
    s = R(s, { type: 'skip' });
    // a Bia não mandou nome mas vota; Host e Ana são os autores e votam também
    for (const id of ['h', 'ana', 'bia']) expect(V(s, id).duelo).toMatchObject({ possoVotar: true, podem: 3 });
    expect(V(s, 'h').duelo!.souAutor).toBe(true);
    expect(V(s, 'ana').duelo!.souAutor).toBe(true);
    expect(V(s, 'bia').duelo!.souAutor).toBe(false);
    const meu = lado(s, 'ana');
    s = votar(s, 'ana', meu);
    expect(D(s).votos).toEqual({ ana: meu });
    expect(V(s, 'ana').duelo).toMatchObject({ mine: meu, votaram: 1 });
    expect(V(s, 'bia').duelo!.mine).toBeNull();
    // o mesmo voto de novo não muda nada; trocar muda
    expect(votar(s, 'ana', meu)).toBe(s);
    s = votar(s, 'ana', 1 - meu);
    expect(D(s).votos).toEqual({ ana: 1 - meu });
    confereProtocolo(s);
  });

  it('ignora índice fora de 0/1, seq errado, jogador desconhecido ou fora do ar', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta', bia: 'Gama' });
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(votar(s, 'h', 2)).toBe(s);
    expect(votar(s, 'h', -1)).toBe(s);
    expect(R(s, { type: 'vote', id: 'h', seq: D(s).seq + 1, idx: 0 })).toBe(s);
    expect(votar(s, 'zz', 0)).toBe(s);
    expect(votar(s, 'bia', 0)).toBe(s);
  });

  it('mais votado vence; cada voto vale 1 ponto pro autor e o campeão da rodada ganha +2', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta' });
    s = R(s, { type: 'skip' });
    const { a, b } = D(s);
    s = votar(s, 'h', 0);
    s = votar(s, 'ana', 0);
    expect(D(s).w).toBeNull();
    s = votar(s, 'bia', 1);
    expect(D(s)).toMatchObject({ w: a, como: 'votos', giro: null });
    expect(G(s).placar[a]).toBe(2);
    expect(G(s).placar[b]).toBe(1);
    expect(G(s).placar.bia).toBe(0);
    // decidido: não aceita mais voto
    expect(votar(s, 'bia', 0)).toBe(s);
    expect(R(s, { type: 'close' })).toBe(s);
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ passo: 'resultado', campeao: a });
    expect(G(s).placar[a]).toBe(2 + BAT_BONUS);
    expect(G(s).placar[b]).toBe(1);
    confereProtocolo(s);
  });

  it('quem caiu não segura a votação (os votos dados contam)', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta', bia: 'Gama' });
    s = votar(s, 'h', 1);
    s = votar(s, 'ana', 1);
    expect(D(s).w).toBeNull();
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(D(s)).toMatchObject({ w: D(s).b, como: 'votos' });
    // e quem sai depois de votar continua na contagem
    let t = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta', bia: 'Gama' });
    t = votar(t, 'bia', 0);
    t = R(t, { type: 'leave', id: 'bia' });
    t = votar(t, 'h', 1);
    t = votar(t, 'ana', 1);
    expect(D(t)).toMatchObject({ w: D(t).b, como: 'votos' });
    expect(V(t, 'h').duelo!.resultado!.votos).toEqual([1, 2]);
  });

  it('empate vai pra roleta (como = empate), com um plano que todos reproduzem', () => {
    let s = nomes(started(['Ana']), { h: 'Alfa', ana: 'Beta' });
    s = votar(s, 'h', 0);
    s = votar(s, 'ana', 1);
    const d = D(s);
    expect(d.como).toBe('empate');
    giroCoerente(d);
    expect(G(s).placar).toEqual({ h: 1, ana: 1 });
    now += 700;
    const r = V(s, 'ana').duelo!.resultado!;
    expect(r).toMatchObject({ votos: [1, 1], como: 'empate', w: d.w === d.a ? 0 : 1 });
    expect(r.giro).toMatchObject({ among: [0, 1], start: d.giro!.start, total: d.giro!.total, age: 700 });
    confereProtocolo(s);
  });

  it('a roleta é a mesma conta pra qualquer sorteio: rand 0 para no primeiro nome', () => {
    let s = nomes(started(['Ana']), { h: 'Alfa', ana: 'Beta' });
    s = votar(s, 'h', 0);
    s = votar(s, 'ana', 1, ctx({ rand: () => 0 }));
    expect(D(s).giro).toMatchObject({ start: 0, total: 6 });
    expect(D(s).w).toBe(D(s).a);
  });

  it('o host fecha sem votos: roleta (sorteio); com votos, vale o mais votado', () => {
    let s = nomes(started(['Ana']), { h: 'Alfa', ana: 'Beta' });
    s = R(s, { type: 'close' });
    expect(D(s).como).toBe('sorteio');
    giroCoerente(D(s));
    expect(G(s).placar).toEqual({ h: 0, ana: 0 });
    expect(V(s, 'h').duelo!.resultado).toMatchObject({ votos: [0, 0], como: 'sorteio' });

    let t = nomes(started(['Ana']), { h: 'Alfa', ana: 'Beta' });
    t = votar(t, 'ana', 1);
    t = R(t, { type: 'close' });
    expect(D(t)).toMatchObject({ w: D(t).b, como: 'votos', giro: null });
  });

  it('ninguém no ar pra votar: o duelo já abre decidido na roleta (sorteio)', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta' });
    for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'online', id, online: false });
    expect(G(s).passo).toBe('nomear');
    s = R(s, { type: 'skip' });
    expect(D(s).como).toBe('sorteio');
    giroCoerente(D(s));
    expect(V(s, 'h').duelo).toMatchObject({ possoVotar: false, podem: 0 });
    confereProtocolo(s);
  });

  it('a roleta do host (spin) só com a roleta nas rodadas ligada; os votos já dados contam ponto', () => {
    const sem = nomes(started(['Ana']), { h: 'Alfa', ana: 'Beta' });
    expect(R(sem, { type: 'spin' })).toBe(sem);

    let s = nomes(started(['Ana'], {}, { roulette: true }), { h: 'Alfa', ana: 'Beta' });
    const { a } = D(s);
    s = votar(s, 'h', 0);
    s = R(s, { type: 'spin' });
    expect(D(s).como).toBe('roleta');
    giroCoerente(D(s));
    expect(G(s).placar[a]).toBe(1);
    expect(V(s, 'ana').duelo!.resultado).toMatchObject({ votos: [1, 0], como: 'roleta' });
    // já decidido: nem voto, nem outra roleta, nem fechar
    expect(votar(s, 'ana', 1)).toBe(s);
    expect(R(s, { type: 'spin' })).toBe(s);
    expect(R(s, { type: 'close' })).toBe(s);
    confereProtocolo(s);
  });
});

describe('o que cada um vê', () => {
  it('durante o duelo, anônimo; depois, os autores e quem votou em quem', () => {
    let s = nomes(started(['Ana', 'Bia']), { h: 'Alfa', ana: 'Beta' });
    s = R(s, { type: 'skip' });
    for (const id of ['h', 'ana', 'bia']) {
      const v = V(s, id);
      expect(v.duelo!.autores).toBeNull();
      expect(v.campeao).toBeNull();
      expect(v.todos).toBeNull();
      expect(v.real).toBeNull();
      expect(v.quemMandou).toEqual([]);
      expect(JSON.stringify(viewFor(s, id, now))).not.toContain(`"${G(s).bicho.name}"`);
    }
    const { a } = D(s);
    s = todosVotam(s, 0);
    const autorA = a === 'h' ? 'Host' : 'Ana', autorB = a === 'h' ? 'Ana' : 'Host';
    expect(V(s, 'bia').duelo!.autores).toEqual([autorA, autorB]);
    expect(V(s, 'bia').duelo!.resultado!.quem).toEqual([['Host', 'Ana', 'Bia'], []]);
    s = R(s, { type: 'next' });
    expect(V(s, 'bia').real).toEqual(G(s).bicho);
    expect(V(s, 'bia').todos).toEqual(expect.arrayContaining([{ nome: 'Alfa', autor: 'Host' }, { nome: 'Beta', autor: 'Ana' }]));
  });

  it('com voto secreto, ninguém vê quem votou em quem', () => {
    let s = nomes(started(['Ana'], {}, { secret: true }), { h: 'Alfa', ana: 'Beta' });
    s = todosVotam(s, 0);
    expect(V(s, 'ana').duelo!.resultado!.quem).toBeNull();
    confereProtocolo(s);
  });
});

describe('rodadas e final dos campeões', () => {
  it('cada rodada sorteia outro bicho; a final é entre os campeões de cada rodada (rodada sem nome fica fora)', () => {
    let s = started(['Ana'], { rodadas: 3 });
    const bichos = [G(s).bicho];
    // rodada 1: a Ana ganha
    s = jogarRodada(s, { h: 'Alfa', ana: 'Beta' }, 'ana');
    expect(G(s)).toMatchObject({ passo: 'resultado', campeao: 'ana' });
    expect(G(s).placar).toEqual({ h: 0, ana: 2 + BAT_BONUS });
    confereProtocolo(s);
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ rodada: 2, passo: 'nomear', nomes: {}, etapas: [], campeao: null });
    bichos.push(G(s).bicho);
    // rodada 2: ninguém dá nome
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'resultado', campeao: null });
    s = R(s, { type: 'next' });
    bichos.push(G(s).bicho);
    // rodada 3: o Host ganha
    s = jogarRodada(s, { h: 'Gama', ana: 'Delta' }, 'h');
    expect(G(s).placar).toEqual({ h: 2 + BAT_BONUS, ana: 2 + BAT_BONUS });
    expect(new Set(bichos.map(b => b.name)).size).toBe(3);
    expect(G(s).historico.map(h => [h.rodada, h.nome, h.autor])).toEqual([[1, 'Beta', 'ana'], [2, '', null], [3, 'Gama', 'h']]);
    expect(G(s).historico.map(h => h.bicho)).toEqual(bichos);

    // final dos campeões: rodadas 1 e 3
    s = R(s, { type: 'next' });
    const g = G(s);
    expect(g).toMatchObject({ passo: 'final', grande: true, atual: 0 });
    expect(g.etapas).toHaveLength(1);
    expect([D(s).a, D(s).b].sort()).toEqual(['1', '3']);
    const v = V(s, 'h');
    const porRodada: Record<string, { nome: string; autor: string }> = { 1: { nome: 'Beta', autor: 'Ana' }, 3: { nome: 'Gama', autor: 'Host' } };
    expect(v.duelo).toMatchObject({
      titulo: 'Final',
      nomes: [porRodada[D(s).a]!.nome, porRodada[D(s).b]!.nome],
      // na final os autores já são conhecidos
      autores: [porRodada[D(s).a]!.autor, porRodada[D(s).b]!.autor],
      bichos: [bichos[Number(D(s).a) - 1], bichos[Number(D(s).b) - 1]],
      souAutor: true,
      possoVotar: true,
    });
    expect(v.chave).toEqual([{ titulo: 'Final', duelos: [{ a: porRodada[D(s).a]!.nome, b: porRodada[D(s).b]!.nome, w: null }], folga: null }]);
    expect(v.real).toBeNull();
    confereProtocolo(s);

    // todos votam no nome da rodada 1 (da Ana): os votos e o bônus vão pra autora
    s = todosVotam(s, lado(s, '1'));
    expect(D(s)).toMatchObject({ w: '1', como: 'votos' });
    expect(G(s).placar).toEqual({ h: 4, ana: 6 });
    confereProtocolo(s);
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ passo: 'fim', campeaoFinal: '1' });
    expect(G(s).placar).toEqual({ h: 4, ana: 6 + BAT_BONUS_FINAL });
    const fim = V(s, 'h');
    expect(fim.campeaoFinal).toEqual({ rodada: 1, bicho: bichos[0], nome: 'Beta', autor: 'Ana' });
    expect(fim.duelo).toBeNull();
    expect(fim.real).toEqual(bichos[2]);
    expect(fim.placar).toEqual([{ id: 'ana', nome: 'Ana', pontos: 9 }, { id: 'h', nome: 'Host', pontos: 4 }]);
    expect(fim.historico.map(h => [h.rodada, h.nome, h.autor])).toEqual([[1, 'Beta', 'Ana'], [2, '', ''], [3, 'Gama', 'Host']]);
    confereProtocolo(s);
    // acabou: o host não segue mais
    expect(R(s, { type: 'next' })).toBe(s);
    expect(R(s, { type: 'close' })).toBe(s);
  });

  it('três campeões: a final também tem folga e passa por mais de uma fase', () => {
    let s = started(['Ana'], { rodadas: 3 });
    s = jogarRodada(s, { h: 'A', ana: 'B' }, 'ana');
    s = R(s, { type: 'next' });
    s = jogarRodada(s, { h: 'C', ana: 'D' }, 'h');
    s = R(s, { type: 'next' });
    s = jogarRodada(s, { h: 'E', ana: 'F' }, 'h');
    s = R(s, { type: 'next' });
    const e = G(s).etapas[0]!;
    expect(G(s).passo).toBe('final');
    expect([...e.ids].sort()).toEqual(['1', '2', '3']);
    expect(e.folga).toBe(e.ids[2]);
    expect(V(s, 'h').duelo!.titulo).toBe('Semifinal');
    s = jogarDuelos(s, '2');
    expect(G(s)).toMatchObject({ passo: 'fim', campeaoFinal: '2' });
    expect(V(s, 'ana').campeaoFinal).toMatchObject({ rodada: 2, nome: 'C', autor: 'Host' });
    confereProtocolo(s);
  });

  it('menos de 2 campeões: sem final e sem bônus; o único já é o campeão dos campeões', () => {
    let s = started(['Ana'], { rodadas: 1 });
    s = nome(s, 'ana', 'Único');
    s = R(s, { type: 'skip' });
    expect(G(s).placar).toEqual({ h: 0, ana: BAT_BONUS });
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ passo: 'fim', campeaoFinal: '1', etapas: [] });
    expect(G(s).placar).toEqual({ h: 0, ana: BAT_BONUS });
    expect(V(s, 'h').campeaoFinal).toEqual({ rodada: 1, bicho: G(s).bicho, nome: 'Único', autor: 'Ana' });
    confereProtocolo(s);

    // nenhuma rodada com nome: nem campeão dos campeões
    let t = started(['Ana'], { rodadas: 2 });
    t = R(t, { type: 'skip' });
    t = R(t, { type: 'next' });
    t = R(t, { type: 'skip' });
    t = R(t, { type: 'next' });
    expect(G(t)).toMatchObject({ passo: 'fim', campeaoFinal: null });
    expect(V(t, 'h').campeaoFinal).toBeNull();
    confereProtocolo(t);
  });

  it('empate na final também vai pra roleta, entre as duas rodadas', () => {
    let s = started(['Ana'], { rodadas: 2 });
    s = jogarRodada(s, { h: 'A', ana: 'B' }, 'ana');
    s = R(s, { type: 'next' });
    s = jogarRodada(s, { h: 'C', ana: 'D' }, 'h');
    s = R(s, { type: 'next' });
    s = votar(s, 'h', 0);
    s = votar(s, 'ana', 1);
    expect(D(s).como).toBe('empate');
    giroCoerente(D(s));
    // cada autor de nome campeão ganhou o voto que recebeu
    expect(G(s).placar).toEqual({ h: 5, ana: 5 });
    confereProtocolo(s);
  });
});

describe('placar', () => {
  it('quem saiu com ponto continua; quem saiu sem ponto some; mais pontos primeiro, empate na ordem da sala', () => {
    let s = started(['Ana', 'Bia', 'Caio']);
    s = nome(s, 'ana', 'Sozinho');
    s = R(s, { type: 'skip' });
    s = R(s, { type: 'leave', id: 'ana' });
    s = R(s, { type: 'leave', id: 'bia' });
    expect(V(s, 'h').placar).toEqual([
      { id: 'ana', nome: 'Ana', pontos: BAT_BONUS },
      { id: 'h', nome: 'Host', pontos: 0 },
      { id: 'caio', nome: 'Caio', pontos: 0 },
    ]);
    expect(V(s, 'h').historico[0]).toMatchObject({ nome: 'Sozinho', autor: 'Ana' });
    confereProtocolo(s);
  });
});

describe('protocolo: mensagem "nome" do jogador', () => {
  it('aceita só rodada inteira >= 0 e nome não vazio até 120 caracteres', () => {
    expect(parseClientMsg({ t: 'nome', rodada: 1, nome: 'Pika' })).toEqual({ t: 'nome', rodada: 1, nome: 'Pika' });
    expect(parseClientMsg({ t: 'nome', rodada: 0, nome: 'x'.repeat(120), extra: 1 })).toEqual({ t: 'nome', rodada: 0, nome: 'x'.repeat(120) });
    expect(parseClientMsg({ t: 'nome', rodada: 1, nome: '' })).toBeNull();
    expect(parseClientMsg({ t: 'nome', rodada: 1, nome: '   ' })).toBeNull();
    expect(parseClientMsg({ t: 'nome', rodada: 1, nome: 'x'.repeat(121) })).toBeNull();
    expect(parseClientMsg({ t: 'nome', rodada: -1, nome: 'Pika' })).toBeNull();
    expect(parseClientMsg({ t: 'nome', rodada: 1.5, nome: 'Pika' })).toBeNull();
    expect(parseClientMsg({ t: 'nome', rodada: '1', nome: 'Pika' })).toBeNull();
    expect(parseClientMsg({ t: 'nome', rodada: 1, nome: 5 })).toBeNull();
    expect(parseClientMsg({ t: 'nome', nome: 'Pika' })).toBeNull();
  });
});
