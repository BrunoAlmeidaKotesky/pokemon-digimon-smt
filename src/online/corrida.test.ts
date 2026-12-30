// Corrida de bolinhas: a configuração, as escolhas (segredo, limite da pista, repetidos, convidados), o palpite, o
// segredo da semente e do resultado, os pontos, o relógio do host, quem cai, entra e sai, o fim e as mensagens.
// O motor (src/bolinhas) fica de fora: aqui a corrida é inventada, na ordem dos índices.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTAGEM_MS, MAX_BOLINHAS, VERSAO_BOLINHAS } from '../bolinhas/tipos';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { COR_FOLGA_MS, COR_PADRAO, corSettings, corVenceu, corX, MIN_BOLINHAS, pontosDoPalpite } from './corrida';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, CorridaGame, CorridaView, Ctx, OnlineConfig, RoomState } from './types';
import { viewFor } from './view';

const { correr } = vi.hoisted(() => ({
  correr: vi.fn((_p: unknown, _s: number, n: number) => {
    const ordem = Array.from({ length: n }, (_, i) => i);
    return { ordem, tempos: ordem.map(i => 30_000 + i * 1000), duracao: 30_000 + (n - 1) * 1000 };
  }),
}));
vi.mock('../bolinhas/corrida', () => ({
  correr,
  sortearPista: (rand: () => number, tamanho: string, dificuldade: string) => ({ semente: Math.floor(rand() * 2 ** 31), tamanho, dificuldade }),
  medidasDaPista: () => ({ comprimento: 300, tempoPiloto: 40_000 }),
}));

function congelar<T>(o: T, vistos = new WeakSet<object>()): T {
  if (o && typeof o === 'object' && !vistos.has(o)) {
    vistos.add(o);
    Object.freeze(o);
    for (const v of Object.values(o)) congelar(v, vistos);
  }
  return o;
}
const LISTS: Record<string, Item[] | null> = congelar({ pokemon: makeList('P', 40), digimon: makeList('D', 30), jojo: null, lol: makeList('L', 2) });
let rand = mulberry32(5);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(congelar(s), a, c);
const G = (s: RoomState) => s.game as CorridaGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as CorridaView;

function sala(nomes: string[] = ['Ana', 'Bia'], corrida: Partial<OnlineConfig['corrida']> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, mode: 'corrida', corrida: { ...COR_PADRAO, ...corrida } });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], c?: Partial<OnlineConfig['corrida']>) => R(sala(nomes, c), { type: 'start' });
const escolher = (s: RoomState, id: string, nome: string, on = true, fr = nome.startsWith('D') ? 'digimon' : 'pokemon') =>
  R(s, { type: 'corEscolher', id, jogo: G(s).jogo, fr, nome, on });
const pronto = (s: RoomState, id: string, p = true) => R(s, { type: 'corPronto', id, jogo: G(s).jogo, pronto: p });
const palpite = (s: RoomState, id: string, ...p: number[]) => R(s, { type: 'corPalpite', id, jogo: G(s).jogo, corrida: G(s).corrida, palpite: p });
/** Host, Ana e Bia com dois cada; P1 é dos três. */
function aoPalpite(c?: Partial<OnlineConfig['corrida']>): RoomState {
  let s = comecada(['Ana', 'Bia'], c);
  for (const [id, outro] of [['h', 'P2'], ['ana', 'P3'], ['bia', 'D4']] as const) s = pronto(escolher(escolher(s, id, 'P1'), id, outro), id);
  expect(G(s).passo).toBe('palpite');
  return s;
}
const aoCorrer = (c?: Partial<OnlineConfig['corrida']>) => palpite(palpite(palpite(aoPalpite(c), 'h', 0, 1, 2), 'ana', 1, 0, 3), 'bia', 3, 4, 5);
const chegar = (s: RoomState) => {
  now = G(s).inicio + G(s).resultado!.duracao + COR_FOLGA_MS;
  return R(s, { type: 'tempo' });
};

beforeEach(() => {
  rand = mulberry32(5);
  now = 10_000;
  correr.mockClear();
});

describe('configuração', () => {
  it('fora dos limites volta ao padrão ou ao limite; o céu desconhecido vira sorteado', () => {
    expect(corSettings(null)).toEqual(COR_PADRAO);
    expect(corSettings({ frs: ['pokemon', 'pokemon', 3 as never], x: 99, corridas: 0, tamanho: 'enorme' as never, dificuldade: 'dificil', ceu: 'xis' as never, tempoPalpite: 7 }))
      .toEqual({ frs: ['pokemon'], x: 5, corridas: 1, tamanho: 'media', dificuldade: 'dificil', ceu: 'sorteado', tempoPalpite: 60 });
    expect(corSettings({ ceu: 'espaco', tempoPalpite: 0 })).toMatchObject({ ceu: 'espaco', tempoPalpite: 0 });
  });
  it('nunca passa do limite de bolinhas, qualquer que seja a sala', () => {
    for (let n = 1; n <= 16; n++) for (let x = 1; x <= 5; x++) {
      expect(corX(x, n) * n).toBeLessThanOrEqual(MAX_BOLINHAS);
      expect(corX(x, n)).toBeGreaterThanOrEqual(1);
    }
    expect(corX(5, 8)).toBe(5);
    expect(corX(5, 9)).toBe(4);
  });
  it('avisos em vez de começar', () => {
    expect(comecada([], { frs: [] })).toMatchObject({ phase: 'lobby', notice: 'Escolha pelo menos uma franquia.' });
    expect(comecada([], { frs: ['jojo'] })).toMatchObject({ phase: 'lobby', notice: 'Lista de JoJo ainda não carregou.' });
    expect(comecada([], { frs: ['lol'] }).notice).toContain('pelo menos 3');
  });
});

describe('escolher', () => {
  it('em segredo, até X no total somando as franquias; nome de fora da lista vira aviso', () => {
    let s = escolher(escolher(comecada(), 'ana', 'P1'), 'ana', 'D1');
    expect(escolher(s, 'ana', 'P2')).toBe(s);
    expect(V(s, 'ana').minhas).toEqual([{ fr: 'pokemon', nome: 'P1' }, { fr: 'digimon', nome: 'D1' }]);
    expect(V(s, 'bia').minhas).toEqual([]);
    expect(JSON.stringify(V(s, 'bia'))).not.toContain('P1');
    expect(V(s, 'bia').contagem.find(c => c.id === 'ana')!.n).toBe(2);
    s = escolher(escolher(s, 'ana', 'D1', false), 'ana', 'Pxx');
    expect(V(s, 'ana').recusa).toEqual({ fr: 'pokemon', nome: 'Pxx' });
    expect(escolher(s, 'ana', 'P5', true, 'lol')).toBe(s);
    expect(escolher(s, 'fulano', 'P5')).toBe(s);
  });
  it('pronto precisa de alguém escolhido; repetido entra uma vez com todos os donos; completa com convidados', () => {
    const vazio = comecada();
    expect(pronto(vazio, 'ana')).toBe(vazio);
    const s = aoPalpite();
    const g = G(s);
    expect(g.bolinhas).toHaveLength(MIN_BOLINHAS);
    expect(g.bolinhas.find(b => b.e.name === 'P1')!.donos).toEqual(['h', 'ana', 'bia']);
    expect(g.bolinhas.filter(b => !b.donos.length)).toHaveLength(2);
    expect(new Set(g.bolinhas.map(b => b.e.fr + b.e.name)).size).toBe(6);
    const v = V(s, 'ana').bolinhas.find(b => b.e.name === 'P3')!;
    expect(v).toMatchObject({ donos: ['Ana'], minha: true });
  });
  it('o host começa sem ninguém ter escolhido: só convidados', () => {
    const s = R(comecada(), { type: 'skip' });
    expect(G(s).passo).toBe('palpite');
    expect(G(s).bolinhas).toHaveLength(6);
    expect(G(s).bolinhas.every(b => !b.donos.length)).toBe(true);
  });
  it('a sala enche no meio: X cai, a última escolha sai e a sala é avisada', () => {
    let s = comecada(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'], { x: 5 });
    for (const n of ['P1', 'P2', 'P3', 'P4', 'P5']) s = escolher(s, 'h', n);
    s = R(s, { type: 'join', id: 'a8', name: 'A8' });
    expect(V(s, 'h')).toMatchObject({ x: 4, reduzido: true });
    expect(V(s, 'h').minhas).toHaveLength(4);
    expect(s.notice).toContain('cabem 4 personagens');
  });
  it('quem cai não segura; quem o host remove leva as escolhas', () => {
    let s = pronto(escolher(comecada(), 'h', 'P1'), 'h');
    s = pronto(escolher(s, 'ana', 'P2'), 'ana');
    s = escolher(s, 'bia', 'P9');
    const caiu = R(s, { type: 'leave', id: 'bia' });
    expect(G(caiu).passo).toBe('palpite');
    expect(caiu.players.find(p => p.id === 'bia')).toMatchObject({ online: false });
    expect(G(caiu).bolinhas.some(b => b.donos.includes('bia'))).toBe(true);
    const tirada = R(s, { type: 'kick', id: 'bia' });
    expect(G(tirada).bolinhas.some(b => b.donos.includes('bia'))).toBe(false);
  });
});

describe('palpite', () => {
  it('três diferentes, dá pra trocar, e larga quando todos no ar mandam', () => {
    let s = aoPalpite();
    for (const p of [[0, 0, 1], [0, 1], [0, 1, 6], [0, 1, -1], [0, 1, 1.5]]) expect(palpite(s, 'ana', ...p)).toBe(s);
    expect(R(s, { type: 'corPalpite', id: 'ana', jogo: G(s).jogo, corrida: 2, palpite: [0, 1, 2] })).toBe(s);
    s = palpite(s, 'ana', 0, 1, 2);
    s = palpite(s, 'ana', 2, 1, 0);
    expect(V(s, 'ana').meuPalpite).toEqual([2, 1, 0]);
    expect(V(s, 'bia')).toMatchObject({ meuPalpite: null, palpitaram: ['ana'], palpites: null });
    s = palpite(s, 'bia', 0, 1, 2);
    expect(G(s).passo).toBe('palpite');
    s = R(s, { type: 'online', id: 'h', online: false });
    expect(G(s).passo).toBe('correr');
  });
  it('o relógio do host fecha; sem limite, não fecha sozinho', () => {
    let s = aoPalpite({ tempoPalpite: 30 });
    expect(V(s, 'h')).toMatchObject({ relogio: true, restante: 30_000 });
    now += 29_000;
    expect(R(s, { type: 'tempo' })).toBe(s);
    now += 1000;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('correr');
    now = 10_000;
    const livre = aoPalpite({ tempoPalpite: 0 });
    now += 1e7;
    expect(corVenceu(G(livre), now)).toBe(false);
  });
});

describe('corrida', () => {
  it('a semente da corrida só sai na largada, e o resultado só quando ela acaba', () => {
    const antes = V(aoPalpite(), 'ana');
    expect(antes.pista).not.toBeNull();
    expect(antes).toMatchObject({ semente: null, resultado: null, versao: VERSAO_BOLINHAS });
    expect(correr).not.toHaveBeenCalled();
    let s = aoCorrer();
    expect(correr).toHaveBeenCalledTimes(1);
    expect(correr).toHaveBeenCalledWith(G(s).pista, G(s).semente, 6);
    for (const id of ['h', 'ana']) {
      expect(V(s, id)).toMatchObject({ semente: G(s).semente, resultado: null, palpites: null, decorrido: -CONTAGEM_MS });
      expect(JSON.stringify(V(s, id))).not.toContain('tempos');
    }
    now += CONTAGEM_MS + 5000;
    expect(V(s, 'ana').decorrido).toBe(5000);
    now = G(s).inicio + 35_000 + COR_FOLGA_MS - 1;
    expect(R(s, { type: 'tempo' })).toBe(s);
    s = chegar(s);
    expect(V(s, 'ana')).toMatchObject({ passo: 'resultado', resultado: { ordem: [0, 1, 2, 3, 4, 5], duracao: 35_000 } });
  });
  it('pontos: lugar certo, pódio trocado, os três exatos', () => {
    expect(pontosDoPalpite([0, 1, 2], [0, 1, 2, 3])).toBe(12);
    expect(pontosDoPalpite([1, 0, 3], [0, 1, 2, 3])).toBe(2);
    expect(pontosDoPalpite([0, 2, 5], [0, 1, 2, 3])).toBe(4);
    expect(pontosDoPalpite([3, 4, 5], [0, 1, 2, 3, 4, 5])).toBe(0);
    const s = chegar(aoCorrer());
    expect(V(s, 'bia').palpites).toEqual([
      { id: 'h', nome: 'Host', palpite: [0, 1, 2], pontos: 12 }, { id: 'ana', nome: 'Ana', palpite: [1, 0, 3], pontos: 2 }, { id: 'bia', nome: 'Bia', palpite: [3, 4, 5], pontos: 0 },
    ]);
    expect(V(s, 'bia').placar.map(p => p.pontos)).toEqual([12, 2, 0]);
  });
  it('o host pula pro resultado; a próxima corrida tem outra pista e os mesmos personagens; depois da última, o fim', () => {
    let s = R(aoCorrer({ corridas: 2 }), { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'resultado', corrida: 1 });
    expect(R(s, { type: 'skip' })).toBe(s);
    const { pista, bolinhas } = G(s);
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ passo: 'palpite', corrida: 2, palpites: {}, resultado: null });
    expect(V(s, 'ana')).toMatchObject({ semente: null, resultado: null });
    expect(G(s).pista).not.toEqual(pista);
    const nomes = (bs: CorridaGame['bolinhas']) => bs.map(b => b.e.name).sort();
    expect(nomes(G(s).bolinhas)).toEqual(nomes(bolinhas));
    s = R(R(R(s, { type: 'skip' }), { type: 'skip' }), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(V(s, 'ana').historico.map(h => h.podio.length)).toEqual([3, 3]);
    expect(R(s, { type: 'next' })).toBe(s);
  });
  it('quem entra no meio já palpita; quem sai com pontos continua no placar', () => {
    let s = aoPalpite();
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    s = palpite(s, 'caio', 0, 1, 2);
    expect(V(s, 'caio').meuPalpite).toEqual([0, 1, 2]);
    s = chegar(R(s, { type: 'skip' }));
    s = R(s, { type: 'kick', id: 'caio' });
    expect(V(s, 'h').placar[0]).toEqual({ id: 'caio', nome: 'Caio', pontos: 12 });
    expect(R(s, { type: 'lobby' })).toMatchObject({ phase: 'lobby', game: null });
  });
});

describe('mensagens', () => {
  it('do jogador', () => {
    const ok = [
      { t: 'corEscolher', jogo: 1, fr: 'pokemon', nome: 'P1', on: true }, { t: 'corPronto', jogo: 1, pronto: false },
      { t: 'corPalpite', jogo: 1, corrida: 2, palpite: [3, 1, 0] },
    ];
    for (const m of ok) expect(parseClientMsg({ ...m, lixo: 1 })).toEqual(m);
    for (const m of [{ ...ok[0], nome: '' }, { ...ok[0], on: 1 }, { ...ok[1], pronto: 'x' }, { ...ok[2], palpite: [1, 2] }, { ...ok[2], palpite: [1, 2, -1] }, { ...ok[2], palpite: '123' }])
      expect(parseClientMsg(m)).toBeNull();
  });
  it('a visão de cada passo passa na conferência; torta, não', () => {
    const fases = [comecada(), aoPalpite(), aoCorrer(), chegar(aoCorrer()), R(chegar(aoCorrer({ corridas: 1 })), { type: 'next' })];
    expect(fases.map(s => G(s).passo)).toEqual(['escolher', 'palpite', 'correr', 'resultado', 'fim']);
    for (const s of fases) expect(parseHostMsg({ t: 'state', view: viewFor(s, 'ana', now) })).not.toBeNull();
    const torta = (s: RoomState, p: object) => { const v = viewFor(s, 'ana', now); return parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, ...p } } }); };
    expect(torta(fases[1]!, { pista: null })).toBeNull();
    expect(torta(fases[2]!, { semente: null })).toBeNull();
    expect(torta(fases[3]!, { resultado: null })).toBeNull();
    expect(torta(fases[3]!, { resultado: { ordem: [0, 0, 1, 2, 3, 4], tempos: [1, 1, 1, 1, 1, 1], duracao: 1 } })).toBeNull();
  });
  it('configuração sem os modos ou sem o céu (host antigo) passa; pista inválida, não', () => {
    const com = (corrida: unknown) => { const v = viewFor(sala(), 'ana', now); return parseHostMsg({ t: 'state', view: { ...v, cfg: { ...v.cfg, corrida } } }); };
    expect(com(undefined)).not.toBeNull();
    expect(com({ ...COR_PADRAO, ceu: undefined })).not.toBeNull();
    expect(com({ ...COR_PADRAO, tamanho: 'enorme' })).toBeNull();
  });
});
