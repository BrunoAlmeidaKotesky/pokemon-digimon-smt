// Empurra-empurra: a configuração, escolher e largar, as quedas, a classificação com empate, os pontos, quem cai da sala,
// volta, entra e é removido, a rodada rodando de verdade no host (empurra-mesa.ts) e as mensagens.
import { beforeEach, describe, expect, it } from 'vitest';
import { CONTAGEM_MS } from '../bolinhas/tipos';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { EMP_FESTA_MS, EMP_PADRAO, empDePe, empSettings, empVenceu } from './empurra';
import { MesaEmpurra, PrevisaoDaSala } from './empurra-mesa';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, EmpurraGame, EmpurraView, OnlineConfig, RoomState } from './types';
import { viewFor } from './view';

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
const ctx = (): Ctx => ({ rand, now, lists: LISTS });
const R = (s: RoomState, a: Action): RoomState => reduce(congelar(s), a, ctx());
const G = (s: RoomState) => s.game as EmpurraGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as EmpurraView;

function sala(nomes: string[] = ['Ana', 'Bia'], empurra: Partial<OnlineConfig['empurra']> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, mode: 'empurra', empurra: { ...EMP_PADRAO, cpus: 0, ...empurra } });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], c?: Partial<OnlineConfig['empurra']>) => R(sala(nomes, c), { type: 'start' });
const largada = (nomes?: string[], c?: Partial<OnlineConfig['empurra']>) => R(comecada(nomes, c), { type: 'skip' });
const escolher = (s: RoomState, id: string, nome: string, fr = 'pokemon') => R(s, { type: 'empEscolher', id, jogo: G(s).jogo, fr, nome });
const pronto = (s: RoomState, id: string, p = true) => R(s, { type: 'empPronto', id, jogo: G(s).jogo, pronto: p });
const cair = (s: RoomState, ...quedas: [id: string, ms: number, por?: string][]) =>
  R(s, { type: 'empQuedas', jogo: G(s).jogo, rodada: G(s).rodada, quedas: quedas.map(([id, ms, por]) => ({ id, ms, por: por ?? null })) });
const festa = (s: RoomState) => { now = G(s).prazo; return R(s, { type: 'tempo' }); };
const tabela = (s: RoomState) => Object.fromEntries(G(s).classificacao.map(c => [c.id, [c.lugar, c.pontos]]));

beforeEach(() => { rand = mulberry32(5); now = 10_000; });

describe('configuração e largada', () => {
  it('limites e padrão', () => {
    expect(empSettings(undefined)).toEqual(EMP_PADRAO);
    expect(empSettings({ rodadas: 99, cpus: -3, tamanho: 'x' as never, ritmo: 'rapido', nivel: 'bravo', frs: ['a', 'a', 3 as never] }))
      .toMatchObject({ rodadas: 9, cpus: 0, tamanho: 'media', ritmo: 'rapido', nivel: 'bravo', frs: ['a'] });
  });
  it('avisa quando não dá pra começar', () => {
    for (const [s, aviso] of [
      [sala([], { frs: [] }), 'Escolha pelo menos uma franquia.'],
      [sala([], { frs: ['jojo'] }), 'ainda não carregou'],
      [sala([]), 'Precisa de pelo menos 2 bolinhas'],
    ] as const) {
      const t = R(s, { type: 'start' });
      expect(t.phase).toBe('lobby');
      expect(t.notice).toContain(aviso);
    }
  });
  it('escolher troca, recusa o que não existe, e todos prontos largam', () => {
    let s = comecada();
    expect(pronto(s, 'ana')).toBe(s);
    s = escolher(escolher(escolher(s, 'ana', 'P1'), 'ana', 'P2'), 'bia', 'P2');
    s = escolher(s, 'h', 'nada');
    expect(V(s, 'h')).toMatchObject({ meu: null, recusa: { nome: 'nada' } });
    s = escolher(s, 'h', 'D3', 'digimon');
    for (const id of ['h', 'ana']) s = pronto(s, id);
    expect(G(s).passo).toBe('escolher');
    s = pronto(s, 'bia');
    expect(G(s)).toMatchObject({ passo: 'jogar', rodada: 1, sorteados: [], arena: { n: 3, tamanho: 'media', ritmo: 'normal' } });
    expect([...G(s).participantes].sort()).toEqual(['ana', 'bia', 'h']);
    expect(V(s, 'ana').decorrido).toBe(-CONTAGEM_MS);
  });
  it('quem não escolhe é sorteado; o computador entra com personagem e cor próprios', () => {
    const s = largada(['Ana'], { cpus: 9 });
    expect(G(s).participantes).toHaveLength(11);
    expect(G(s).sorteados.sort()).toEqual(['ana', 'h']);
    const p = V(s, 'ana').participantes;
    expect(p.filter(x => x.cpu)).toHaveLength(9);
    expect(new Set(p.map(x => x.cor)).size).toBe(11);
    expect(new Set(p.map(x => x.e.name)).size).toBe(11);
    // só pessoas ficam na lista da sala
    expect(s.players.map(x => x.id)).toEqual(['h', 'ana']);
  });
});

describe('rodada, pontos e empate', () => {
  it('1 ponto por bolinha que caiu antes, mais 2 de quem vence; arena nova a cada rodada', () => {
    let s = largada(['Ana', 'Bia', 'Caio'], { rodadas: 2 });
    const semente = G(s).arena!.semente;
    s = cair(s, ['bia', 9000, 'ana']);
    expect(V(s, 'h').participantes.find(p => p.id === 'bia')).toMatchObject({ ms: 9000, por: 'ana' });
    s = cair(s, ['bia', 9500, 'h'], ['h', 12_000, 'ana']);
    expect(G(s).quedas.bia!.ms).toBe(9000);
    expect(G(s).prazo).toBe(0);
    s = cair(s, ['caio', 20_000, 'caio']);
    expect(G(s).quedas.caio!.por).toBeNull();
    expect(G(s).prazo).toBe(now + EMP_FESTA_MS);
    expect(empVenceu(G(s), now)).toBe(false);
    // depois de decidida, nada muda
    expect(cair(s, ['ana', 20_500])).toBe(s);
    s = festa(s);
    expect(tabela(s)).toEqual({ ana: [1, 5], caio: [2, 2], h: [3, 1], bia: [4, 0] });
    expect(G(s).classificacao[0]).toMatchObject({ ms: null, derrubou: 2 });
    expect(G(s).historico[0]!.vencedores.map(v => v.nome)).toEqual(['Ana']);
    s = escolher(s, 'bia', 'P7');
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ passo: 'jogar', rodada: 2, quedas: {}, corredores: { bia: { name: 'P7' } } });
    expect(G(s).arena!.semente).not.toBe(semente);
    s = R(festa(cair(s, ['ana', 1000], ['caio', 5000], ['h', 7000])), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(Object.fromEntries(V(s, 'h').placar.map(p => [p.id, p.pontos]))).toEqual({ ana: 5, bia: 5, caio: 3, h: 3 });
  });
  it('os últimos caem juntos: dividem a vitória; juntos no meio, dividem o lugar', () => {
    let s = festa(cair(largada(['Ana', 'Bia', 'Caio']), ['bia', 5000], ['ana', 9000], ['caio', 9000], ['h', 8950]));
    expect(tabela(s)).toEqual({ ana: [1, 3], caio: [1, 3], h: [1, 3], bia: [4, 0] });
    rand = mulberry32(5);
    s = festa(cair(largada(['Ana', 'Bia', 'Caio']), ['bia', 5000], ['ana', 5099], ['caio', 9000]));
    expect(tabela(s)).toEqual({ h: [1, 5], caio: [2, 2], ana: [3, 0], bia: [3, 0] });
  });
  it('o host encerra com gente de pé: dividem a vitória', () => {
    const s = R(cair(largada(), ['ana', 4000]), { type: 'skip' });
    expect(tabela(s)).toEqual({ h: [1, 3], bia: [1, 3], ana: [3, 0] });
  });
  it('queda de outra rodada, de outro jogo ou de quem não joga não vale', () => {
    const s = largada(), g = G(s);
    for (const a of [{ jogo: g.jogo + 1, rodada: 1 }, { jogo: g.jogo, rodada: 2 }]) expect(R(s, { type: 'empQuedas', ...a, quedas: [{ id: 'ana', ms: 1, por: null }] })).toBe(s);
    expect(cair(s, ['zé', 10])).toBe(s);
  });
});

describe('quem cai da sala, volta, entra e é removido', () => {
  it('entrou no meio: assiste e joga a próxima', () => {
    let s = R(largada(), { type: 'join', id: 'dani', name: 'Dani' });
    expect(G(s).participantes).not.toContain('dani');
    expect(V(s, 'dani').participantes).toHaveLength(3);
    s = R(festa(cair(s, ['ana', 1000], ['h', 2000])), { type: 'next' });
    expect(G(s).participantes).toContain('dani');
  });
  it('removido pelo host sai da arena; caiu da sala continua nela', () => {
    let s = R(largada(['Ana', 'Bia', 'Caio']), { type: 'online', id: 'bia', online: false });
    expect(empDePe(G(s))).toContain('bia');
    now = G(s).inicio + 3000;
    s = R(s, { type: 'kick', id: 'ana' });
    expect(G(s).quedas.ana).toEqual({ ms: 3000, por: null });
    // na rodada seguinte quem está fora do ar não entra
    s = R(festa(cair(s, ['bia', 5000], ['h', 6000])), { type: 'next' });
    expect([...G(s).participantes].sort()).toEqual(['caio', 'h']);
  });
  it('sobrou só o host: entra um do computador pra rodada existir', () => {
    let s = festa(cair(largada(['Ana']), ['ana', 1000]));
    s = R(R(s, { type: 'online', id: 'ana', online: false }), { type: 'next' });
    expect([...G(s).participantes].sort()).toEqual(['cpu1', 'h']);
  });
});

describe('a rodada no host e no aparelho dos outros', () => {
  it('roda até o fim; quem caiu da sala joga pelo computador até voltar', () => {
    let s = largada(['Ana', 'Bia'], { cpus: 2 });
    const mesa = new MesaEmpurra(), eu = new PrevisaoDaSala();
    mesa.acompanhar(s, now);
    eu.acompanhar(V(s, 'ana'), 'ana', now, now);
    expect(mesa.viva).toBe(true);
    const i = G(s).participantes.indexOf('bia');
    let andou = 0, dif = 0;
    for (let t = 0; t < 130_000 && !G(s).prazo; t += 33) {
      now += 33;
      if (t > 3000 && t < 3040) { s = R(s, { type: 'online', id: 'bia', online: false }); mesa.acompanhar(s, now); andou = mesa.quadro()!.x[i]!; }
      const q = mesa.avancar(G(s), now);
      if (q) { s = R(s, q); mesa.acompanhar(s, now); }
      if (t % 66 === 0) eu.receber(G(s).jogo, 1, mesa.foto()!, now);
      const a = mesa.quadro(), b = eu.quadro(now);
      if (t > 1000 && t < 7000 && a && b) dif = Math.max(dif, Math.abs(a.x[i]! - b.x[i]!));
      if (t > 7000 && t < 7040) andou = Math.abs(andou - a!.x[i]!) + Math.abs(a!.z[i]!);
    }
    expect(G(s).prazo).toBeGreaterThan(0);
    expect(empDePe(G(s)).length).toBeLessThanOrEqual(1);
    expect(andou).toBeGreaterThan(0.3);
    expect(dif).toBeLessThan(0.6);
    s = festa(s);
    mesa.acompanhar(s, now);
    expect(mesa.viva).toBe(false);
  });
  it('o comando de outra rodada ou de quem não joga é ignorado; o certo anda', () => {
    const s = largada(['Ana']), mesa = new MesaEmpurra(), i = G(s).participantes.indexOf('ana'), { jogo } = G(s);
    mesa.acompanhar(s, now);
    const x0 = mesa.quadro()!.x[i]!;
    const rodar = (rodada: number, id: string) => { for (let t = 0; t < 30; t++) { now += 33; mesa.receber(id, jogo, rodada, t + 1, 0.1, 0, false, now); mesa.avancar(G(s), now); } };
    for (let t = 0; t < CONTAGEM_MS + 200; t += 50) { now += 50; mesa.avancar(G(s), now); }
    rodar(2, 'ana');
    rodar(1, 'zé');
    expect(mesa.quadro()!.x[i]!).toBeCloseTo(x0, 1);
    rodar(1, 'ana');
    expect(mesa.quadro()!.x[i]! - x0).toBeGreaterThan(0.2);
  });
  it('a pessoa desiste: o resto termina na hora', () => {
    let s = largada([], { cpus: 3 });
    const mesa = new MesaEmpurra();
    mesa.acompanhar(s, now);
    s = R(s, mesa.terminar(G(s), id => id === 'h')!);
    expect(G(s).quedas.h).toBeDefined();
    expect(G(s).prazo).toBeGreaterThan(0);
  });
});

describe('mensagens', () => {
  it('do jogador', () => {
    const cmd = { t: 'empCmd', jogo: 1, rodada: 1, n: 3, x: 0.5, z: -1, impulso: false };
    for (const m of [cmd, { t: 'empEscolher', jogo: 1, fr: 'pokemon', nome: '' }, { t: 'empPronto', jogo: 1, pronto: true }]) expect(parseClientMsg(m)).toEqual(m);
    for (const p of [{ x: 2 }, { z: NaN }, { z: '1' }, { n: -1 }, { impulso: 1 }, { rodada: 1.5 }]) expect(parseClientMsg({ ...cmd, ...p })).toBeNull();
  });
  it('a foto do host', () => {
    const s = largada(), mesa = new MesaEmpurra();
    mesa.acompanhar(s, now);
    const foto = { t: 'empFoto', jogo: 1, rodada: 1, ...mesa.foto()! };
    expect(parseHostMsg(structuredClone(foto))).toEqual(foto);
    expect(JSON.stringify(foto).length).toBeLessThan(900);
    for (const p of [{ k: 0.5 }, { fim: 1e9 }, { b: [[1, 2]] }, { b: [foto.b[0]!.map(() => NaN)] }, { b: Array.from({ length: 17 }, () => foto.b[0]) }]) expect(parseHostMsg({ ...foto, ...p })).toBeNull();
  });
  it('foto com bolinhas a menos ou de um futuro distante não quebra a previsão', () => {
    const s = largada(), mesa = new MesaEmpurra(), eu = new PrevisaoDaSala();
    mesa.acompanhar(s, now);
    eu.acompanhar(V(s, 'ana'), 'ana', now, now);
    const f = mesa.foto()!;
    eu.receber(G(s).jogo, 1, { ...f, b: f.b.slice(1) }, now);
    eu.receber(G(s).jogo, 1, { ...f, k: 900_000 }, now);
    const t = performance.now();
    expect(eu.quadro(now + 16)!.x).toHaveLength(3);
    expect(performance.now() - t).toBeLessThan(500);
  });
  it('a visão passa em todos os passos, e só com a arena do tamanho certo', () => {
    let s = comecada(['Ana'], { cpus: 2 });
    const ok = (x: RoomState) => parseHostMsg(JSON.parse(JSON.stringify({ t: 'state', view: viewFor(x, 'ana', now) })));
    expect(ok(s)).not.toBeNull();
    s = R(s, { type: 'skip' });
    const m = ok(s);
    expect(m).not.toBeNull();
    for (const arena of [null, { ...G(s).arena, n: 500 }, { ...G(s).arena, n: 2 }, { ...G(s).arena, tamanho: 'enorme' }]) {
      const v = structuredClone(viewFor(s, 'ana', now));
      (v.game as { arena: unknown }).arena = arena;
      expect(parseHostMsg({ t: 'state', view: v })).toBeNull();
    }
    s = R(s, { type: 'skip' });
    expect(G(s).passo).toBe('resultado');
    expect(ok(s)).not.toBeNull();
  });
});
