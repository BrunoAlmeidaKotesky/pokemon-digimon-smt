// Pilote a bolinha: a configuração, escolher (e sortear quem faltou), a largada, as chegadas que valem, quando a corrida
// fecha, a classificação e os pontos, quem cai, volta, entra e sai, as posições (fora do estado) e as mensagens.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTAGEM_MS, type EstadoBolinha } from '../bolinhas/tipos';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { PIL_CORES, PIL_FECHAR_MS, PIL_GRACA_MS, PIL_PADRAO, pilSettings, pilVenceu, pontosDoLugar } from './pilotos';
import { arredondar, chaveCorrida, lerPosicoes, limparPosicoes, receberPosicoes } from './posicoes';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, OnlineConfig, PilotosGame, PilotosView, RoomState } from './types';
import { viewFor } from './view';

const medidas = vi.hoisted(() => ({ comprimento: 300, tempoPiloto: 40_000 }));
vi.mock('../bolinhas/corrida', () => ({
  correr: () => { throw new Error('a corrida pilotada não usa'); },
  sortearPista: (rand: () => number, tamanho: string, dificuldade: string) => ({ semente: Math.floor(rand() * 2 ** 31), tamanho, dificuldade }),
  medidasDaPista: () => ({ ...medidas }),
}));

function congelar<T>(o: T, vistos = new WeakSet<object>()): T {
  if (o && typeof o === 'object' && !vistos.has(o)) {
    vistos.add(o);
    Object.freeze(o);
    for (const v of Object.values(o)) congelar(v, vistos);
  }
  return o;
}
const LISTS: Record<string, Item[] | null> = congelar({ pokemon: makeList('P', 40), digimon: makeList('D', 30), jojo: null });
let rand = mulberry32(5);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(congelar(s), a, c);
const G = (s: RoomState) => s.game as PilotosGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as PilotosView;

function sala(nomes: string[] = ['Ana', 'Bia'], pilotos: Partial<OnlineConfig['pilotos']> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, mode: 'pilotos', pilotos: { ...PIL_PADRAO, ...pilotos } });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], c?: Partial<OnlineConfig['pilotos']>) => R(sala(nomes, c), { type: 'start' });
const escolher = (s: RoomState, id: string, nome: string, fr = 'pokemon') => R(s, { type: 'pilEscolher', id, jogo: G(s).jogo, fr, nome });
const pronto = (s: RoomState, id: string, p = true) => R(s, { type: 'pilPronto', id, jogo: G(s).jogo, pronto: p });
const largada = (nomes?: string[], c?: Partial<OnlineConfig['pilotos']>) => R(comecada(nomes, c), { type: 'skip' });
const chegar = (s: RoomState, id: string, ms: number, c?: Ctx) => R(s, { type: 'pilChegou', id, jogo: G(s).jogo, corrida: G(s).corrida, ms }, c);
/** Põe o relógio do host `ms` depois da largada. */
const aos = (s: RoomState, ms: number) => { now = G(s).inicio + ms; };

beforeEach(() => {
  rand = mulberry32(5);
  now = 10_000;
  medidas.tempoPiloto = 40_000;
  limparPosicoes();
});

describe('configuração e escolha', () => {
  it('limites e padrão', () => {
    expect(pilSettings(undefined)).toEqual(PIL_PADRAO);
    expect(pilSettings({ corridas: 9, batem: false, ceu: 'noite', dificuldade: 'x' as never })).toMatchObject({ corridas: 5, batem: false, ceu: 'noite', dificuldade: 'media' });
    expect(new Set(PIL_CORES).size).toBe(16);
  });
  it('podem repetir; escolher de novo troca; todos prontos largam', () => {
    let s = comecada();
    expect(pronto(s, 'ana')).toBe(s);
    s = escolher(escolher(s, 'ana', 'P1'), 'ana', 'P2');
    s = escolher(escolher(s, 'bia', 'P2'), 'h', 'Pxx');
    expect(V(s, 'ana').meu).toMatchObject({ name: 'P2', fr: 'pokemon' });
    expect(V(s, 'h')).toMatchObject({ meu: null, recusa: { fr: 'pokemon', nome: 'Pxx' } });
    s = escolher(s, 'h', 'P3');
    expect(V(escolher(s, 'h', ''), 'h').meu).toBeNull();
    for (const id of ['ana', 'bia']) s = pronto(s, id);
    expect(escolher(s, 'ana', 'P5')).toBe(s);
    s = pronto(s, 'h');
    expect(G(s)).toMatchObject({ passo: 'correr', corrida: 1, pilotos: ['h', 'ana', 'bia'], sorteados: [] });
    expect(V(s, 'ana')).toMatchObject({ decorrido: -CONTAGEM_MS, fechando: false });
    expect(new Set(V(s, 'ana').pilotos.map(p => p.cor)).size).toBe(3);
  });
  it('o host larga sem esperar: quem não escolheu ganha um sorteado; sozinho também dá', () => {
    const s = R(escolher(comecada(), 'ana', 'P1'), { type: 'skip' });
    expect(G(s).sorteados.sort()).toEqual(['bia', 'h']);
    expect(V(s, 'bia')).toMatchObject({ sorteado: true });
    expect(G(largada([])).pilotos).toEqual(['h']);
  });
});

describe('chegadas', () => {
  it('só de quem corre, uma vez, com tempo possível', () => {
    let s = largada();
    aos(s, 20_000);
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(V(s, 'caio').pilotos.some(p => p.id === 'caio')).toBe(false);
    for (const [id, ms] of [['caio', 19_000], ['ana', 100], ['ana', 25_000], ['ana', NaN]] as const) expect(chegar(s, id, ms)).toBe(s);
    expect(R(s, { type: 'pilChegou', id: 'ana', jogo: G(s).jogo, corrida: 2, ms: 19_000 })).toBe(s);
    s = chegar(s, 'ana', 19_000);
    expect(chegar(s, 'ana', 18_000)).toBe(s);
    expect(V(s, 'bia')).toMatchObject({ fechando: true, restante: PIL_FECHAR_MS });
    expect(V(s, 'bia').pilotos.find(p => p.id === 'ana')!.ms).toBe(19_000);
  });
  it('todos chegaram: classifica pelo tempo, não pela ordem das mensagens', () => {
    let s = largada();
    aos(s, 30_000);
    s = chegar(chegar(chegar(s, 'ana', 29_000), 'h', 25_000), 'bia', 27_000);
    expect(V(s, 'ana').resultado!.map(p => [p.id, p.ms, p.pontos])).toEqual([['h', 25_000, 10], ['bia', 27_000, 8], ['ana', 29_000, 6]]);
    expect(V(s, 'ana').placar.map(p => p.pontos)).toEqual([10, 8, 6]);
  });
  it('quem não chega fica depois, pelo progresso, sem pontos', () => {
    let s = largada(['Ana', 'Bia', 'Caio']);
    aos(s, 30_000);
    s = chegar(s, 'bia', 28_000);
    aos(s, 30_000 + PIL_FECHAR_MS + PIL_GRACA_MS - 1);
    expect(pilVenceu(G(s), now)).toBe(false);
    expect(R(s, { type: 'tempo' })).toBe(s);
    now++;
    s = R(s, { type: 'tempo' }, ctx({ progressos: { ana: 120, caio: 250.5, h: NaN } }));
    expect(V(s, 'h').resultado!.map(p => [p.id, p.progresso, p.pontos])).toEqual([['bia', 300, 10], ['caio', 250.5, 0], ['ana', 120, 0], ['h', 0, 0]]);
  });
  it('sem ninguém chegar, o limite geral: 90 segundos ou 4 vezes o piloto automático', () => {
    const s = largada();
    expect(G(s).limite - G(s).inicio).toBe(160_000);
    medidas.tempoPiloto = 10_000;
    const curta = largada();
    expect(G(curta).limite - G(curta).inicio).toBe(90_000);
    aos(curta, 90_000 + PIL_GRACA_MS);
    expect(V(R(curta, { type: 'tempo' }), 'h').resultado!.every(p => p.ms === null && p.pontos === 0)).toBe(true);
  });
  it('pontos por lugar', () => {
    expect([0, 1, 2, 7, 8, 15].map(pontosDoLugar)).toEqual([10, 8, 6, 1, 1, 1]);
  });
});

describe('gente que cai, volta, entra e sai', () => {
  it('quem cai não segura a corrida e, se volta, ainda chega', () => {
    let s = largada();
    aos(s, 30_000);
    s = R(s, { type: 'leave', id: 'bia' });
    s = chegar(s, 'ana', 28_000);
    const voltou = chegar(R(s, { type: 'join', id: 'bia', name: 'Bia' }), 'bia', 29_500);
    expect(G(voltou).chegadas).toEqual({ ana: 28_000, bia: 29_500 });
    expect(G(chegar(s, 'h', 29_000)).passo).toBe('resultado');
  });
  it('removido sai da corrida, mas quem já chegou fica na classificação', () => {
    let s = largada();
    aos(s, 30_000);
    s = chegar(s, 'ana', 28_000);
    s = R(R(s, { type: 'kick', id: 'ana' }), { type: 'kick', id: 'bia' });
    expect(G(s).pilotos).toEqual(['h', 'ana']);
    s = chegar(s, 'h', 29_000);
    expect(V(s, 'h').resultado!.map(p => p.nome)).toEqual(['Ana', 'Host']);
  });
  it('troca de personagem entre corridas (não mexe no resultado que está na tela); quem entrou no meio corre a próxima', () => {
    let s = escolher(comecada(['Ana'], { corridas: 2 }), 'ana', 'P1');
    s = R(s, { type: 'skip' });
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    aos(s, 30_000);
    s = chegar(chegar(s, 'ana', 28_000), 'h', 29_000);
    s = escolher(s, 'ana', 'P7');
    expect(escolher(s, 'ana', '')).toBe(s);
    expect(V(s, 'ana').resultado![0]!.e.name).toBe('P1');
    expect(V(s, 'ana').meu!.name).toBe('P7');
    const pista = G(s).pista;
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ corrida: 2, passo: 'correr', pilotos: ['h', 'ana', 'caio'], chegadas: {} });
    expect(G(s).pista).not.toEqual(pista);
    expect(V(s, 'h').pilotos.find(p => p.id === 'ana')!.e.name).toBe('P7');
    s = R(s, { type: 'skip' });
    expect(escolher(s, 'ana', 'P8')).toBe(s);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(V(s, 'h').historico.map(h => h.podio.map(p => p.e.name))).toEqual([['P1', expect.any(String)], []]);
  });
});

describe('posições e mensagens', () => {
  const e: EstadoBolinha = [1.005, -2, 3.14159, 0, 0, -9.8, 42.4242];
  it('guarda só as dos outros, só da corrida da vez', () => {
    receberPosicoes(chaveCorrida(1, 1), [['ana', ...e], ['eu', ...e]], 'eu', 500);
    expect([...lerPosicoes()]).toEqual([['ana', { e: [...e], em: 500 }]]);
    receberPosicoes(chaveCorrida(1, 2), [['bia', ...e]], 'eu', 600);
    expect([...lerPosicoes().keys()]).toEqual(['bia']);
    limparPosicoes();
    expect(lerPosicoes().size).toBe(0);
    expect(arredondar(e)).toEqual([1, -2, 3.14, 0, 0, -9.8, 42.42]);
  });
  it('do jogador e do host', () => {
    const pos = { t: 'pilPos', jogo: 1, corrida: 1, e: [...e] };
    for (const m of [pos, { t: 'pilEscolher', jogo: 1, fr: 'pokemon', nome: '' }, { t: 'pilPronto', jogo: 1, pronto: true }, { t: 'pilChegou', jogo: 1, corrida: 1, ms: 31_000 }])
      expect(parseClientMsg({ ...m, lixo: 1 })).toEqual(m);
    for (const ruim of [[1, 2, 3], [...e, 1], [1, 2, 3, 4, 5, 6, NaN], [1, 2, 3, 4, 5, 6, Infinity], [1, 2, 3, 4, 5, 6, 1e9], [1, 2, 3, 4, 5, 6, '7'], null])
      expect(parseClientMsg({ ...pos, e: ruim })).toBeNull();
    expect(parseClientMsg({ t: 'pilChegou', jogo: 1, corrida: 1, ms: -5 })).toBeNull();
    const lista = { t: 'pilPosicoes', jogo: 1, corrida: 1, lista: [['ana', ...e]] };
    expect(parseHostMsg(lista)).toEqual(lista);
    expect(parseHostMsg({ ...lista, lista: [['ana', 1, 2]] })).toBeNull();
    expect(parseHostMsg({ ...lista, lista: Array.from({ length: 33 }, () => ['ana', ...e]) })).toBeNull();
  });
  it('a visão de cada passo passa na conferência; torta, não', () => {
    const corr = largada(['Ana'], { corridas: 1 });
    const res = R(corr, { type: 'skip' });
    for (const s of [comecada(['Ana']), corr, res, R(res, { type: 'next' })]) expect(parseHostMsg({ t: 'state', view: viewFor(s, 'ana', now) })).not.toBeNull();
    const v = viewFor(corr, 'ana', now);
    expect(parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, pista: null } } })).toBeNull();
    expect(parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, pilotos: [{ id: 'x' }] } } })).toBeNull();
  });
});
