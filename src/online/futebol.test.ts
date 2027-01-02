import { describe, expect, it } from 'vitest';
import type { Item } from '../types';
import type { ResumoFut } from '../futebol/jogo';
import { LADO } from '../components/desenho/pincel';
import { AREA_BANDEIRA, canalBandeira } from '../futebol/bandeira';
import { LIMITE_BOTOES } from '../futebol/tipos';
import { FUT_PADRAO, futCanais, futPodeDesenhar, futSettings, futView, type FutebolCfg, type FutebolGame } from './futebol';
import { MesaFutebol } from './futebol-mesa';
import { soMinhasOps } from './partes';
import { parseClientMsg, parseHostMsg } from './protocol';
import { ctxComFiltro } from './filtros';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, RoomState } from './types';
import { viewFor } from './view';

const lista = (fr: string): Item[] => Array.from({ length: 30 }, (_, i) => ({ name: `${fr}${i}`, img: `https://x/${fr}${i}.png` }));
const lists = { pokemon: lista('pokemon'), lol: lista('lol'), bakugan: lista('bakugan'), smt: [{ name: 'Jack Frost', img: '' }] };
let semente = 1;
const ctx: Ctx = { rand: () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; }, now: 0, lists };
const resumo: ResumoFut = {
  placar: [2, 1], vence: 0, disputa: null, gols: [],
  numeros: { posse: [1, 1], chutes: [1, 1], noGol: [1, 1], passes: [1, 1], certos: [1, 1], faltas: [0, 0], escanteios: [0, 0], impedimentos: [0, 0], amarelos: [0, 0], vermelhos: [0, 0], desarmes: [0, 0], defesas: [0, 0] },
};

function sala(ids = ['a', 'b', 'c'], cfg: Partial<FutebolCfg> = {}) {
  let s: RoomState = createRoom('X', { id: ids[0]!, name: ids[0]! }, { ...DEFAULT_CONFIG, mode: 'futebol', futebol: futSettings({ ...FUT_PADRAO, bandeira: false, frs: ['pokemon', 'lol'], ...cfg }) });
  for (const id of ids.slice(1)) s = reduce(s, { type: 'join', id, name: id }, ctx);
  s = reduce(s, { type: 'start' }, ctx);
  const t = {
    get s() { return s; },
    get g() { return s.game as FutebolGame; },
    faz(a: Action) { s = reduce(s, a, ctx); return t; },
    lado: (id: string, time: 0 | 1) => t.faz({ type: 'futLado', id, jogo: t.g.jogo, time }),
    escolhe: (id: string, nome: string, fr = 'pokemon', on = true) => t.faz({ type: 'futEscolher', id, jogo: t.g.jogo, fr, nome, on }),
    pronto: (...quem: string[]) => { for (const id of quem) t.faz({ type: 'futPronto', id, jogo: t.g.jogo, pronto: true }); return t; },
    bandeira: (id: string, pronto = true, partida?: number) => t.faz({ type: 'futBandeira', id, jogo: t.g.jogo, partida: partida ?? t.g.partida, pronto }),
    ve: (id: string) => futView(s, t.g, id),
  };
  return t;
}

describe('times', () => {
  it('divide a gente: com 3, um fica sozinho; cada um recebe a cota do time', () => {
    const t = sala();
    expect(t.g.lados).toEqual({ a: 0, b: 1, c: 0 });
    expect(['a', 'b', 'c'].map(id => t.ve(id).cota)).toEqual([3, 5, 2]);
  });
  it('trocar de lado refaz as cotas e corta o que passou', () => {
    const t = sala();
    for (let i = 0; i < 5; i++) t.escolhe('b', `pokemon${i}`);
    expect(t.g.escolhas.b).toHaveLength(5);
    t.lado('a', 1);
    expect(t.g.escolhas.b!.length + t.ve('a').cota).toBeLessThanOrEqual(5);
  });
  it('recusa repetido, fora da lista e acima da cota', () => {
    const t = sala();
    t.escolhe('a', 'pokemon1').escolhe('b', 'pokemon1');
    expect(t.g.escolhas.b ?? []).toEqual([]);
    expect(t.ve('b').recusa).toEqual({ fr: 'pokemon', nome: 'pokemon1' });
    t.escolhe('b', 'nada');
    expect(t.g.escolhas.b ?? []).toEqual([]);
    t.escolhe('a', 'pokemon2').escolhe('a', 'pokemon3').escolhe('a', 'pokemon4');
    expect(t.g.escolhas.a).toHaveLength(3);
  });
  it('o outro time não vê quem eu escolhi, só quantos', () => {
    const t = sala().escolhe('a', 'pokemon1');
    expect(t.ve('b').outros).toBe(1);
    expect(JSON.stringify(t.ve('b'))).not.toContain('pokemon1');
    expect(t.ve('c').doTime.find(x => x.id === 'a')!.nomes).toEqual(['pokemon1']);
  });
  it('time pronto: só quem é do time muda; no time vazio, o host', () => {
    const t = sala(), base = (id: string, time: 0 | 1, b: string) => t.faz({ type: 'futBase', id, jogo: t.g.jogo, time, base: b });
    base('b', 0, 'gelo'); expect(t.g.bases[0]).toBe('sorteio');
    base('c', 0, 'gelo'); expect(t.g.bases[0]).toBe('gelo');
    base('c', 0, 'inventado'); expect(t.g.bases[0]).toBe('gelo');
    t.lado('b', 0); base('c', 1, 'fogo'); expect(t.g.bases[1]).toBe('sorteio');
    base('a', 1, 'fogo'); expect(t.g.bases[1]).toBe('fogo');
  });
  it('o time cresce quando a gente não cabe, e um lado só aceita 10', () => {
    const ids = Array.from({ length: 12 }, (_, i) => 'p' + i), t = sala(ids, { n: 2 });
    expect(t.ve('p0').n).toBe(7);
    for (const id of ids) t.lado(id, 0);
    expect(Object.values(t.g.lados).filter(x => x === 0)).toHaveLength(10);
    expect(t.ve('p0').n).toBe(11);
  });
});

describe('escalação, partida e fim', () => {
  const montado = () => sala().escolhe('b', 'lol3', 'lol').pronto('a', 'b', 'c');
  it('todos prontos: monta os dois times completos com atributos e um Bakugan na bola', () => {
    const t = montado();
    expect(t.g.passo).toBe('escala');
    expect(t.g.elencos.map(e => e.length)).toEqual([5, 5]);
    expect(t.g.elencos[1][0]!.e.name).toBe('lol3');
    expect(t.g.elencos[0][0]!.at.vel).toBeGreaterThanOrEqual(30);
    expect(t.g.bola!.fr).toBe('bakugan');
  });
  it('só o próprio time troca posições', () => {
    const t = montado(), troca = (id: string) => t.faz({ type: 'futTrocar', id, jogo: t.g.jogo, time: 1, a: 0, b: 2 });
    troca('a'); expect(t.g.elencos[1][0]!.e.name).toBe('lol3');
    troca('b'); expect(t.g.elencos[1][2]!.e.name).toBe('lol3');
  });
  it('o resumo só vale pra partida da vez, e a vitória conta pra quem jogou no time', () => {
    const t = montado().faz({ type: 'next' });
    expect(t.g.passo).toBe('jogar');
    expect(t.g.jogadores.map(p => p.id)).toEqual(['a', 'b', 'c']);
    t.faz({ type: 'futFim', jogo: t.g.jogo, partida: 99, resumo });
    expect(t.g.passo).toBe('jogar');
    t.faz({ type: 'futFim', jogo: t.g.jogo, partida: 1, resumo });
    expect(t.g.passo).toBe('fim');
    expect(t.g.placar).toEqual({ a: 1, b: 0, c: 1 });
    t.faz({ type: 'next' });
    expect([t.g.passo, t.g.prontos.length]).toEqual(['times', 0]);
  });
  it('quem entra no meio ganha um lado e assiste', () => {
    const t = montado().faz({ type: 'next' }).faz({ type: 'join', id: 'd', name: 'd' });
    expect(t.g.lados.d).toBe(1);
    expect(t.g.jogadores.some(p => p.id === 'd')).toBe(false);
  });
  it('quem cai não segura os outros', () => {
    const t = sala().pronto('a', 'b').faz({ type: 'online', id: 'c', online: false });
    expect(t.g.passo).toBe('escala');
  });
});

describe('bandeira', () => {
  const desenhando = (ids?: string[]) => { const t = sala(ids, { bandeira: true }); return t.pronto(...t.s.players.map(p => p.id)); };
  it('vem ligada, e entra entre os times e a escalação; anda quando todos terminam ou o host segue', () => {
    expect(futSettings(null).bandeira).toBe(true);
    const t = desenhando();
    expect([t.g.passo, t.g.prontos]).toEqual(['bandeira', []]);
    t.bandeira('a').bandeira('b').bandeira('b', false).bandeira('c');
    expect([t.g.passo, t.g.prontos]).toEqual(['bandeira', ['a', 'c']]);
    // pronto de outra partida e troca de posição não valem aqui
    t.bandeira('b', true, 9).faz({ type: 'futTrocar', id: 'b', jogo: t.g.jogo, time: 1, a: 0, b: 2 }).faz({ type: 'next' });
    expect(t.g.passo).toBe('bandeira');
    expect(t.bandeira('b').g.passo).toBe('escala');
    expect(desenhando().faz({ type: 'skip' }).g.passo).toBe('escala');
  });
  it('quem cai não segura o desenho', () => {
    expect(desenhando().bandeira('a').bandeira('b').faz({ type: 'online', id: 'c', online: false }).g.passo).toBe('escala');
  });
  it('cada um só abre o quadro do próprio time; o do time sem ninguém é do host', () => {
    const t = desenhando(), q = ([0, 1] as const).map(x => canalBandeira(t.g.jogo, x)), abre = (id: string) => futCanais(t.s, t.g, id);
    expect([abre('a'), abre('b'), abre('c')]).toEqual([[q[0]], [q[1]], [q[0]]]);
    expect([futPodeDesenhar(t.s, 'a', q[0]!), futPodeDesenhar(t.s, 'a', q[1]!), futPodeDesenhar(t.s, 'b', q[1]!), futPodeDesenhar(t.s, 'x', q[0]!)]).toEqual([true, false, true, false]);
    const so = desenhando(['a']), r = ([0, 1] as const).map(x => canalBandeira(so.g.jogo, x));
    expect(futCanais(so.s, so.g, 'a')).toEqual(r);
    // fechou: só o último traço, que já vinha a caminho
    t.faz({ type: 'skip' });
    expect(abre('a')).toEqual([]);
    expect([futPodeDesenhar(t.s, 'a', q[0]!), futPodeDesenhar(t.s, 'a', q[0]!, true), futPodeDesenhar(t.s, 'a', q[1]!, true)]).toEqual([false, true, false]);
  });
  it('num quadro de vários, ninguém apaga nem muda o que é do outro', () => {
    const recorte = { x: 0, y: AREA_BANDEIRA.y * LADO, w: LADO, h: AREA_BANDEIRA.h * LADO }, obj = { type: 'TracoQuadro', recorte };
    const meu = { t: 'add' as const, id: 'a:1', obj };
    expect(soMinhasOps(AREA_BANDEIRA, 'a', [meu, { t: 'mod', id: 'c:1', obj }, { t: 'limpar' }, { t: 'del', ids: ['a:1', 'c:1'] }, { t: 'add', id: 'a:2', obj: { type: 'TracoQuadro' } }])).toEqual([meu, { t: 'del', ids: ['a:1'] }]);
  });
});

it('sem franquia ou com lista faltando, avisa e fica no lobby', () => {
  expect(sala(['a'], { frs: [] }).s.notice).toContain('franquia');
  expect(sala(['a'], { frs: ['dk'] }).s.notice).toContain('ainda não carregou');
});
it('a visão passa pela sala', () => { expect(viewFor(sala().s, 'b', 0).game).toMatchObject({ mode: 'futebol', passo: 'times' }); });

describe('pela rede', () => {
  const vai = (s: RoomState, id = 'b') => parseHostMsg(JSON.parse(JSON.stringify({ t: 'state', view: viewFor(s, id, 0) })));
  it('a visão de cada passo passa na conferência; a torta, não', () => {
    const t = sala(undefined, { bandeira: true }).escolhe('b', 'lol3', 'lol').escolhe('b', 'nada');
    expect(vai(t.s)).toMatchObject({ view: { game: { passo: 'times' } } });
    t.pronto('a', 'b', 'c'); expect(vai(t.s)).toMatchObject({ view: { game: { passo: 'bandeira' } } });
    t.faz({ type: 'skip' }); expect(vai(t.s)).toMatchObject({ view: { game: { passo: 'escala' } } });
    t.faz({ type: 'next' }); expect(vai(t.s)).not.toBeNull();
    t.faz({ type: 'futFim', jogo: t.g.jogo, partida: 1, resumo: { ...resumo, vence: 1, disputa: [[true, false], [true, true]], gols: [{ j: 2, time: 1, minuto: 12.5, contra: false, passe: -1 }] } });
    expect(vai(t.s)).toMatchObject({ view: { game: { passo: 'fim' } } });
    const torta = structuredClone(viewFor(t.s, 'b', 0));
    (torta.game as { elencos: unknown[][] }).elencos[0]!.pop();
    expect(parseHostMsg({ t: 'state', view: torta })).toBeNull();
  });
  it('um resumo de partida de verdade também passa', () => {
    const t = sala().pronto('a', 'b', 'c').faz({ type: 'next' }), m = new MesaFutebol();
    m.acompanhar(t.s, 0);
    for (let k = 1; k < 200; k++) m.avancar(k * 100);
    t.faz({ type: 'futFim', jogo: t.g.jogo, partida: 1, resumo: m.encerrar()! });
    expect(vai(t.s)).toMatchObject({ view: { game: { passo: 'fim' } } });
    m.acompanhar(t.s, 0);
    expect(m.viva).toBe(false);
  });
  it('mensagens: as boas passam iguais, as tortas somem', () => {
    const boas = [
      { t: 'futLado', jogo: 1, time: 1 }, { t: 'futBase', jogo: 1, time: 0, base: 'gelo' }, { t: 'futEscolher', jogo: 1, fr: 'lol', nome: 'Jinx', on: true },
      { t: 'futPronto', jogo: 1, pronto: true }, { t: 'futTrocar', jogo: 1, time: 1, a: 0, b: 3 }, { t: 'futCmd', jogo: 1, partida: 2, x: -1, y: 0.5, b: 3 },
      { t: 'futBandeira', jogo: 1, partida: 2, pronto: true },
    ];
    for (const m of boas) expect(parseClientMsg({ ...m, lixo: 1 })).toEqual(m);
    for (const m of [{ ...boas[0], time: 2 }, { ...boas[1], base: 7 }, { ...boas[4], a: -1 }, { ...boas[5], x: 9 }, { ...boas[5], x: NaN }, { ...boas[5], b: 1e9 }, { ...boas[5], b: LIMITE_BOTOES }, { ...boas[6], partida: 'x' }]) expect(parseClientMsg(m)).toBeNull();
    // todos os botões do controle juntos ainda passam
    expect(parseClientMsg({ ...boas[5], b: LIMITE_BOTOES - 1 })).not.toBeNull();
    const pano = { t: 'futPano', jogo: 1, time: 1, img: 'data:image/webp;base64,AAAA' };
    for (const img of [pano.img, '']) expect(parseHostMsg({ ...pano, img })).toEqual({ ...pano, img });
    for (const r of [{ img: 'https://x/a.png' }, { img: 'data:image/svg+xml;base64,AAAA' }, { time: 3 }]) expect(parseHostMsg({ ...pano, ...r })).toBeNull();
    const q = { t: 'futQuadro', jogo: 1, partida: 1, q: { b: 'AAAA', n: [1], l: [] } };
    expect(parseHostMsg(q)).toEqual(q);
    for (const r of [null, { ...q.q, b: 'x'.repeat(601) }, { ...q.q, n: Array(81).fill(0) }, { ...q.q, l: 3 }]) expect(parseHostMsg({ ...q, q: r })).toBeNull();
  });
  it('o filtro vale pro sorteio, não pra quem escolhe', () => {
    const c = { ...ctx, catalogos: {} } as Ctx;
    expect(ctxComFiltro(c, { ...DEFAULT_CONFIG, mode: 'futebol', futebol: { ...FUT_PADRAO, filtros: { pokemon: { geracao: ['1'] } } } })).toBe(c);
  });
});
