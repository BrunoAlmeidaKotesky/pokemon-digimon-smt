// Frankenstein: a configuração (atributos editáveis, opções, tempos), as ofertas de cada um (saco próprio, sem repetir
// personagem entre atributos), montar (escolher, trocar, nome, confirmar), fechar a fase (todos, tempo, host; sorteio
// do que faltou; fora da chave), desenhar (quem manda, fechar, folga, host encerrando), o mata-mata das criaturas, a
// visão de cada um, os casos de sala, as imagens que cada um recebe e as mensagens.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Catalogo } from '../catalog/model';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { CHAVE_PONTOS, dueloDaVez } from './chave';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import { tirarDoSaco } from './saco';
import {
  FRK_ATRIBUTOS, FRK_ENCERRAR_MS, FRK_GRACA_MS, FRK_NOMES, FRK_PADRAO, MAX_NOME_CRIATURA, frkAvisoFiltro, frkChaveDe, frkImagensPara,
  frkSettings, itensDa, limparNomeCriatura,
} from './frank';
import type { Action, ChaveDuelo, Ctx, FrankGame, FrankView, OnlineConfig, RoomState } from './types';
import { viewFor } from './view';

/** Congela tudo (o redutor que tentar mudar o estado de entrada lança TypeError). */
function deepFreeze<T>(o: T, seen = new WeakSet<object>()): T {
  if (o && typeof o === 'object' && !seen.has(o)) {
    seen.add(o);
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v, seen);
  }
  return o;
}

const LISTS: Record<string, Item[] | null> = deepFreeze({ pokemon: makeList('P', 40), digimon: makeList('D', 30), smt: makeList('S', 4), jojo: null });
const ATRS = FRK_ATRIBUTOS.padrao;
const IMG = 'data:image/webp;base64,AAAA';

let rand = mulberry32(5);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(deepFreeze(s), a, c);
const G = (s: RoomState) => s.game as FrankGame;
const Du = (s: RoomState) => dueloDaVez(G(s).chave) as ChaveDuelo;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as FrankView;

/** Sala do Frankenstein com o host + estes jogadores (id = nome em minúsculas). */
function sala(nomes: string[] = ['Ana', 'Bia'], frank: Partial<OnlineConfig['frank']> = {}, over: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, ...over, mode: 'frank', frank: { ...FRK_PADRAO, frs: ['pokemon', 'digimon'], ...frank } });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], frank?: Partial<OnlineConfig['frank']>, over?: Partial<OnlineConfig>) => R(sala(nomes, frank, over), { type: 'start' });
const escolher = (s: RoomState, id: string, atributo: number, opcao: number, jogo = G(s).jogo) => R(s, { type: 'frkEscolher', id, jogo, atributo, opcao });
const pronto = (s: RoomState, id: string, sim = true) => R(s, { type: 'frkPronto', id, jogo: G(s).jogo, pronto: sim });
const desenho = (s: RoomState, id: string, jogo = G(s).jogo) => R(s, { type: 'frkDesenho', id, jogo });
/** Escolhe a opção `op` em todos os atributos de `id`. */
function completa(s: RoomState, id: string, op = 0): RoomState {
  for (let i = 0; i < G(s).atributos.length; i++) s = escolher(s, id, i, op);
  return s;
}
/** Todos montam e confirmam: vai pro desenho. */
function todosMontam(s: RoomState): RoomState {
  for (const p of s.players) s = completa(s, p.id);
  for (const p of s.players) if (G(s).passo === 'montar') s = pronto(s, p.id);
  return s;
}
/** Todos montam e mandam o desenho: os duelos começam. */
function aosDuelos(s: RoomState): RoomState {
  s = todosMontam(s);
  for (const p of s.players) if (G(s).passo === 'desenhar') s = desenho(s, p.id);
  return s;
}
const votar = (s: RoomState, id: string, idx: number) => R(s, { type: 'vote', id, seq: Du(s).seq, idx });
function todosVotam(s: RoomState, idx: number): RoomState {
  for (const p of s.players.filter(x => x.online)) if (!Du(s).w) s = votar(s, p.id, idx);
  return s;
}
const nomesDe = (s: RoomState, id: string) => G(s).criaturas[id]!.ofertas.flat().map(e => `${e.fr}:${e.name}`);

beforeEach(() => {
  rand = mulberry32(5);
  now = 10_000;
});

describe('saco de cada jogador', () => {
  it('passa por todos antes de repetir; o elegível só; refeito quando esvazia', () => {
    const todos = ['a', 'b', 'c', 'd'];
    const r = mulberry32(3);
    let saco: string[] = [];
    const vistos: string[] = [];
    for (let i = 0; i < 4; i++) {
      const x = tirarDoSaco(saco, todos, 1, () => true, r);
      saco = x.saco;
      vistos.push(...x.tirados);
    }
    expect([...vistos].sort()).toEqual(todos);
    // só os elegíveis saem; o que não existe mais some do saco
    const y = tirarDoSaco(['zz', 'a', 'b'], todos, 1, n => n === 'a', r);
    expect(y.tirados).toEqual(['a']);
    expect(y.saco).not.toContain('zz');
    // ninguém elegível: nada (sem travar)
    expect(tirarDoSaco([], todos, 2, () => false, r).tirados).toEqual([]);
  });
});

describe('configuração', () => {
  it('padrão: os 6 atributos do pedido, 3 opções, 2 min pra montar e pra desenhar', () => {
    expect(FRK_PADRAO).toMatchObject({ atributos: ['Força', 'Velocidade', 'Poder', 'Sorte', 'Traje', 'Arma'], x: 3, tempo: 120, tempoDesenho: 120 });
    expect(DEFAULT_CONFIG.frank).toEqual(FRK_PADRAO);
  });

  it('nos limites: opções de 2 a 6, tempos da lista, atributos limpos; a antiga (sem o modo) vira o padrão', () => {
    expect(frkSettings(undefined)).toEqual(FRK_PADRAO);
    expect(frkSettings(null)).toEqual(FRK_PADRAO);
    expect(frkSettings({ frs: ['jojo', 'jojo', 3 as unknown as string], x: 9, tempo: 7, tempoDesenho: 0, atributos: ['Um', 'Dois', 'um', 'Três'], filtros: {} }))
      .toEqual({ frs: ['jojo'], atributos: ['Um', 'Dois', 'Três'], x: FRK_PADRAO.x, tempo: FRK_PADRAO.tempo, tempoDesenho: 0 });
    expect(frkSettings({ x: 6 }).x).toBe(6);
    expect(frkSettings({ x: 1 }).x).toBe(3);
    expect(frkSettings({ x: 2.5 }).x).toBe(3);
    expect(frkSettings({ atributos: ['A', 'B'] }).atributos).toEqual(ATRS);
    expect(frkSettings({ atributos: Array.from({ length: 12 }, (_, i) => `A${i}`) }).atributos).toHaveLength(FRK_ATRIBUTOS.max);
    expect(frkSettings({ filtros: { pokemon: { geracao: ['1'] } } }).filtros).toEqual({ pokemon: { geracao: ['1'] } });
  });

  it('aviso do filtro: poucos personagens pra atributos × opções', () => {
    expect(frkAvisoFiltro(6, 3, ['pokemon', 'digimon'], { pokemon: 10, digimon: 8 })).toBe('');
    expect(frkAvisoFiltro(6, 3, ['pokemon'], { pokemon: 5 })).toBe('Com o filtro, só 5 personagens entram: cada um precisa de 18 diferentes (6 atributos × 3 opções), então os últimos atributos ficam com menos opções.');
  });
});

describe('começar e as ofertas', () => {
  it('começa montando: cada um com X opções por atributo, sem repetir ninguém, das duas franquias, e um nome padrão diferente', () => {
    const s = comecada(['Ana', 'Bia'], { tempo: 60 });
    const g = G(s);
    expect(s.phase).toBe('play');
    expect(g).toMatchObject({ passo: 'montar', atributos: [...ATRS], x: 3, participantes: ['h', 'ana', 'bia'], prazo: now + 60_000 });
    for (const id of g.participantes) {
      const c = g.criaturas[id]!;
      expect(c.ofertas.map(o => o.length)).toEqual(ATRS.map(() => 3));
      expect(c.escolhas).toEqual(ATRS.map(() => null));
      const nomes = nomesDe(s, id);
      expect(new Set(nomes).size).toBe(nomes.length);
      // as franquias se espalham: as duas aparecem
      expect(new Set(c.ofertas.flat().map(e => e.fr))).toEqual(new Set(['pokemon', 'digimon']));
    }
    // as ofertas de cada um são próprias (sorteios diferentes)
    expect(nomesDe(s, 'ana')).not.toEqual(nomesDe(s, 'bia'));
    const padroes = Object.values(g.criaturas).map(c => c.padrao);
    expect(new Set(padroes).size).toBe(3);
    for (const p of padroes) expect(FRK_NOMES).toContain(p);
    // a chave do desenho é anônima e sorteada
    expect(new Set(Object.values(g.criaturas).map(c => c.chave))).toEqual(new Set(['c1', 'c2', 'c3']));
    expect(G(comecada(['Ana'], { tempo: 0 })).prazo).toBe(0);
  });

  it('opções por atributo do host; lista pequena: ninguém repete, os últimos atributos ficam com menos (ou nenhuma)', () => {
    expect(G(comecada(['Ana'], { x: 5 })).criaturas.ana!.ofertas.every(o => o.length === 5)).toBe(true);
    const s = comecada(['Ana'], { frs: ['smt'], x: 3 });
    const c = G(s).criaturas.ana!;
    expect(c.ofertas.map(o => o.length)).toEqual([3, 1, 0, 0, 0, 0]);
    expect(new Set(nomesDe(s, 'ana')).size).toBe(4);
  });

  it('avisa sem franquia, com lista que não carregou e com menos de 2 jogadores', () => {
    expect(comecada([], { frs: [] }).notice).toBe('Escolha pelo menos uma franquia.');
    expect(comecada(['Ana'], { frs: ['pokemon', 'jojo'] }).notice).toBe('Lista de JoJo ainda não carregou.');
    const s = comecada([]);
    expect(s.phase).toBe('lobby');
    expect(s.notice).toBe('O Frankenstein precisa de pelo menos 2 jogadores.');
  });

  it('o filtro por franquia do host vale nas ofertas', () => {
    const P = LISTS.pokemon!.map(x => x.name);
    const cat: Catalogo = { chave: 'pokemon', fonte: 't', geradoEm: '', campos: [], imagens: new Map(), itens: new Map(P.map((n, i) => [n, { geracao: i < 20 ? 'I' : 'II' }])) };
    const s = R(sala(['Ana'], { frs: ['pokemon'], filtros: { pokemon: { geracao: ['I'] } } }), { type: 'start' }, ctx({ catalogos: { pokemon: cat } }));
    for (const c of Object.values(G(s).criaturas)) for (const e of c.ofertas.flat()) expect(P.indexOf(e.name)).toBeLessThan(20);
  });
});

describe('montar', () => {
  it('escolhe e troca a escolha de cada atributo; só das próprias ofertas', () => {
    let s = comecada();
    s = escolher(s, 'ana', 0, 1);
    expect(G(s).criaturas.ana!.escolhas[0]).toBe(1);
    // a mesma: nada muda; trocar vale
    expect(escolher(s, 'ana', 0, 1)).toBe(s);
    s = escolher(s, 'ana', 0, 2);
    expect(itensDa(G(s).criaturas.ana!)[0]).toEqual(G(s).criaturas.ana!.ofertas[0]![2]);
    // opção ou atributo fora da lista, jogo anterior, quem não monta
    expect(escolher(s, 'ana', 0, 3)).toBe(s);
    expect(escolher(s, 'ana', 6, 0)).toBe(s);
    expect(escolher(s, 'ana', 1.5, 0)).toBe(s);
    expect(escolher(s, 'ana', 0, 0, G(s).jogo - 1)).toBe(s);
    expect(escolher(s, 'zed', 0, 0)).toBe(s);
  });

  it('o mesmo personagem não fica em dois atributos (as ofertas não se repetem; a escolha confere mesmo assim)', () => {
    let s = escolher(comecada(), 'ana', 0, 0);
    // força uma oferta repetida (não acontece no jogo) pra ver a escolha recusar
    const t = structuredClone(s);
    const c = G(t).criaturas.ana!;
    c.ofertas[1]![0] = { ...c.ofertas[0]![0]! };
    expect(escolher(t, 'ana', 1, 0)).toBe(t);
    s = escolher(s, 'ana', 1, 0);
    expect(G(s).criaturas.ana!.escolhas.slice(0, 2)).toEqual([0, 0]);
  });

  it('nome: limpo, até 30 letras, "" volta pro padrão; não muda depois de confirmar', () => {
    let s = comecada();
    s = R(s, { type: 'frkNome', id: 'ana', jogo: G(s).jogo, nome: '  Fera   do\u200b Brejo ' });
    expect(G(s).criaturas.ana!.nome).toBe('Fera do Brejo');
    expect(limparNomeCriatura('x'.repeat(50))).toHaveLength(MAX_NOME_CRIATURA);
    expect(V(s, 'ana').meu).toMatchObject({ nome: 'Fera do Brejo', padrao: G(s).criaturas.ana!.padrao });
    s = R(s, { type: 'frkNome', id: 'ana', jogo: G(s).jogo, nome: '' });
    expect(G(s).criaturas.ana!.nome).toBe('');
    s = pronto(completa(s, 'ana'), 'ana');
    expect(R(s, { type: 'frkNome', id: 'ana', jogo: G(s).jogo, nome: 'Outro' })).toBe(s);
  });

  it('confirmar só com tudo escolhido; confirmado não mexe; dá pra voltar a mexer', () => {
    let s = escolher(comecada(), 'ana', 0, 0);
    expect(pronto(s, 'ana')).toBe(s);
    s = pronto(completa(s, 'ana'), 'ana');
    expect(G(s).prontos).toEqual(['ana']);
    expect(escolher(s, 'ana', 0, 2)).toBe(s);
    s = pronto(s, 'ana', false);
    expect(G(s).prontos).toEqual([]);
    expect(G(escolher(s, 'ana', 0, 2)).criaturas.ana!.escolhas[0]).toBe(2);
  });

  it('atributo sem oferta (filtro apertado) não segura o confirmar', () => {
    let s = comecada(['Ana'], { frs: ['smt'], x: 3 });
    s = escolher(escolher(s, 'ana', 0, 0), 'ana', 1, 0);
    s = pronto(s, 'ana');
    expect(G(s).prontos).toEqual(['ana']);
  });

  it('a visão: as minhas ofertas e escolhas; dos outros, só quantos atributos escolheram', () => {
    const s = escolher(escolher(comecada(), 'ana', 0, 0), 'ana', 1, 2);
    const bia = V(s, 'bia');
    expect(bia.meu!.escolhas.every(e => e === null)).toBe(true);
    expect(bia.contagem).toEqual([{ id: 'h', n: 0 }, { id: 'ana', n: 2 }, { id: 'bia', n: 0 }]);
    expect(bia.jogam).toEqual(['h', 'ana', 'bia']);
    // as ofertas da Ana não saem pra Bia
    const daAna = G(s).criaturas.ana!.ofertas.flat().map(e => e.name).filter(n => !nomesDe(s, 'bia').some(x => x.endsWith(':' + n)));
    const txt = JSON.stringify(viewFor(s, 'bia', now));
    for (const n of daAna) expect(txt).not.toContain(`"${n}"`);
    expect(V(s, 'ana').meu!.escolhas.slice(0, 2)).toEqual([0, 2]);
    expect(V(s, 'ana').duelo).toBeNull();
    expect(V(s, 'ana').placar).toEqual([]);
  });
});

describe('fechar a fase de montar', () => {
  it('todos no ar confirmam: vai pro desenho, sem sorteio, com o relógio do desenho', () => {
    const s = todosMontam(comecada(['Ana', 'Bia'], { tempoDesenho: 90 }));
    expect(G(s)).toMatchObject({ passo: 'desenhar', prazo: now + 90_000, prontos: [], semCriatura: [] });
    expect(Object.values(G(s).criaturas).every(c => c.sorteados.length === 0)).toBe(true);
    expect(V(s, 'ana')).toMatchObject({ relogio: true, restante: 90_000, jogam: ['h', 'ana', 'bia'], prontos: [] });
    expect(V(s, 'ana').meu!.desenha).toBe(true);
    expect(G(todosMontam(comecada(['Ana'], { tempoDesenho: 0 }))).prazo).toBe(0);
  });

  it('tempo acabou: o que falta é sorteado entre as ofertas (marcado); quem não escolheu nada fica fora', () => {
    let s = comecada(['Ana', 'Bia'], { tempo: 60 });
    s = completa(s, 'h');
    s = escolher(escolher(s, 'ana', 0, 1), 'ana', 3, 2);
    // antes do prazo o relógio não fecha
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 59_000 }))).toBe(s);
    s = R(s, { type: 'tempo' }, ctx({ now: now + 60_000 }));
    const g = G(s);
    expect(g.passo).toBe('desenhar');
    const ana = g.criaturas.ana!;
    expect(ana.escolhas.every(e => e !== null)).toBe(true);
    expect([...ana.sorteados].sort()).toEqual([1, 2, 4, 5]);
    expect(ana.escolhas[0]).toBe(1);
    expect(ana.escolhas[3]).toBe(2);
    for (const [i, e] of ana.escolhas.entries()) expect(e!).toBeLessThan(ana.ofertas[i]!.length);
    expect(g.semCriatura).toEqual(['bia']);
    // quem ficou fora não desenha
    expect(V(s, 'bia').meu!.desenha).toBe(false);
    expect(V(s, 'bia').semCriatura).toEqual(['Bia']);
    expect(V(s, 'h').jogam).toEqual(['h', 'ana']);
    expect(desenho(s, 'bia')).toBe(s);
  });

  it('o host encerra sem esperar; ninguém montou nada: fim sem campeã', () => {
    let s = completa(comecada(), 'ana');
    s = R(s, { type: 'skip' });
    expect(G(s).passo).toBe('desenhar');
    expect(G(s).semCriatura.sort()).toEqual(['bia', 'h']);
    const v = R(comecada(), { type: 'skip' });
    expect(G(v).passo).toBe('fim');
    expect(G(v).chave.campeao).toBeNull();
    expect(V(v, 'h').campeao).toBeNull();
  });

  it('quem caiu não segura a fase (a criatura dele vai completada); a sala inteira caindo não fecha', () => {
    let s = comecada();
    s = escolher(s, 'bia', 0, 0);
    s = R(s, { type: 'online', id: 'bia', online: false });
    s = pronto(completa(s, 'h'), 'h');
    expect(G(s).passo).toBe('montar');
    s = pronto(completa(s, 'ana'), 'ana');
    expect(G(s).passo).toBe('desenhar');
    expect(G(s).criaturas.bia!.sorteados).toHaveLength(5);
  });
});

describe('desenhar', () => {
  it('cada um manda (e manda de novo) o próprio desenho; quando todos no ar mandaram, os duelos começam', () => {
    let s = todosMontam(comecada());
    s = desenho(s, 'ana');
    s = desenho(s, 'ana');
    expect(G(s).criaturas.ana!.desenhos).toBe(2);
    expect(V(s, 'bia').prontos).toEqual(['ana']);
    // só a própria chave aparece pra quem mandou
    expect(V(s, 'ana').meu!.desenho).toBe(G(s).criaturas.ana!.chave);
    expect(V(s, 'bia').meu!.desenho).toBeNull();
    // jogo errado não vale
    expect(desenho(s, 'bia', G(s).jogo + 1)).toBe(s);
    s = desenho(s, 'h');
    expect(G(s).passo).toBe('desenhar');
    s = desenho(s, 'bia');
    expect(G(s).passo).toBe('duelo');
    // depois de fechar, não vale mais
    expect(desenho(s, 'bia')).toBe(s);
  });

  it('quem entrou no meio (ou não monta) não manda desenho', () => {
    let s = todosMontam(comecada());
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(desenho(s, 'caio')).toBe(s);
    expect(V(s, 'caio').meu).toBeNull();
  });

  it('tempo: fecha só depois da folga; sem desenho, a criatura entra na chave do mesmo jeito', () => {
    let s = todosMontam(comecada(['Ana'], { tempoDesenho: 60 }));
    s = desenho(s, 'ana');
    const prazo = G(s).prazo;
    expect(R(s, { type: 'tempo' }, ctx({ now: prazo + FRK_GRACA_MS - 1 }))).toBe(s);
    // o desenho do último segundo ainda vale na folga
    s = desenho(s, 'h');
    expect(G(s).passo).toBe('duelo');
    let r = todosMontam(comecada(['Ana'], { tempoDesenho: 60 }));
    r = R(r, { type: 'tempo' }, ctx({ now: G(r).prazo + FRK_GRACA_MS }));
    expect(G(r).passo).toBe('duelo');
    expect(V(r, 'h').duelo!.fichas.map(f => f.desenho)).toEqual([null, null]);
  });

  it('o host encerra o desenho: uns segundos de aviso, mesmo sem limite de tempo', () => {
    let s = todosMontam(comecada(['Ana'], { tempoDesenho: 0 }));
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 999_999 }))).toBe(s);
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ encerrando: true, prazo: now + FRK_ENCERRAR_MS });
    expect(V(s, 'ana')).toMatchObject({ relogio: true, encerrando: true });
    expect(R(s, { type: 'skip' })).toBe(s);
    s = R(s, { type: 'tempo' }, ctx({ now: now + FRK_ENCERRAR_MS + FRK_GRACA_MS }));
    expect(G(s).passo).toBe('duelo');
  });

  it('as imagens que cada um recebe: desenhando, só a própria (quem volta recupera); nos duelos, todas, as do duelo da vez primeiro', () => {
    let s = todosMontam(comecada(['Ana', 'Bia']));
    expect(frkImagensPara(s, 'ana')).toEqual([]);
    s = desenho(s, 'ana');
    expect(frkImagensPara(s, 'ana')).toEqual([frkChaveDe(s, 'ana')]);
    expect(frkImagensPara(s, 'bia')).toEqual([]);
    s = desenho(desenho(s, 'h'), 'bia');
    expect(G(s).passo).toBe('duelo');
    const d = Du(s);
    const lista = frkImagensPara(s, 'bia');
    expect(lista.slice(0, 2)).toEqual([frkChaveDe(s, d.a), frkChaveDe(s, d.b)]);
    expect(new Set(lista)).toEqual(new Set(['c1', 'c2', 'c3']));
    expect(frkImagensPara(comecada(), 'ana')).toEqual([]);
  });
});

describe('mata-mata das criaturas', () => {
  it('3 criaturas: uma passa direto; +1 por duelo e +2 pra campeã; o dono e os pontos só no fim', () => {
    let s = aosDuelos(comecada());
    const e1 = G(s).chave.etapas[0]!;
    expect(e1.duelos).toHaveLength(1);
    const folga = e1.folga!;
    const d1 = Du(s);
    const v = V(s, 'ana');
    expect(v.duelo!.titulo).toBe('Semifinal');
    expect(v.duelo!.fichas.map(f => f.dono)).toEqual([null, null]);
    expect(v.duelo!.fichas.map(f => f.itens.length)).toEqual([6, 6]);
    expect(v.duelo!.fichas.every(f => f.itens.every(Boolean))).toBe(true);
    // o desenho de cada lado é a chave anônima
    expect(v.duelo!.fichas.map(f => f.desenho)).toEqual([G(s).criaturas[d1.a]!.chave, G(s).criaturas[d1.b]!.chave]);
    expect(v.placar).toEqual([]);
    const meuLado = [d1.a, d1.b].indexOf('ana');
    if (meuLado >= 0) expect(v.duelo!.fichas[meuLado]!.meu).toBe(true);
    s = todosVotam(s, 0);
    expect(Du(s)).toMatchObject({ w: d1.a, como: 'votos' });
    s = R(s, { type: 'next' });
    expect(G(s).chave.etapas[1]!.ids).toEqual([folga, d1.a]);
    s = R(todosVotam(s, 1), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).placar[d1.a]).toBe(2 * CHAVE_PONTOS.duelo + CHAVE_PONTOS.campea);
    const fim = V(s, 'bia');
    expect(fim.campeao).toMatchObject({ dono: s.players.find(p => p.id === d1.a)!.name, vitorias: 2 });
    expect(fim.galeria!.map(f => f.dono)[0]).toBe(fim.campeao!.dono);
    expect(fim.galeria).toHaveLength(3);
    expect(fim.chave.map(e => e.titulo)).toEqual(['Semifinal', 'Final']);
    expect(fim.placar[0]).toMatchObject({ id: d1.a, pontos: 4 });
  });

  it('empate vai pra roleta; o host encerra (sem votos: roleta) e gira só com ela ligada; voto secreto', () => {
    let s = aosDuelos(comecada(['Ana']));
    s = votar(votar(s, 'h', 0), 'ana', 1);
    expect(Du(s)).toMatchObject({ como: 'empate' });
    expect(Du(s).giro).not.toBeNull();
    const r = R(aosDuelos(comecada(['Ana'])), { type: 'close' });
    expect(Du(r).como).toBe('sorteio');
    const semRoleta = aosDuelos(comecada(['Ana']));
    expect(R(semRoleta, { type: 'spin' })).toBe(semRoleta);
    let g = aosDuelos(comecada(['Ana'], {}, { roulette: true }));
    g = R(g, { type: 'spin' });
    expect(Du(g).como).toBe('roleta');
    const secreto = todosVotam(aosDuelos(comecada(['Ana'], {}, { secret: true })), 0);
    expect(V(secreto, 'ana').duelo!.resultado!.quem).toBeNull();
  });

  it('nomes iguais ganham " (2)" nos duelos', () => {
    let s = comecada(['Ana']);
    s = R(s, { type: 'frkNome', id: 'h', jogo: G(s).jogo, nome: 'Fera' });
    s = R(s, { type: 'frkNome', id: 'ana', jogo: G(s).jogo, nome: 'fera' });
    s = aosDuelos(s);
    expect(V(s, 'h').duelo!.fichas.map(f => f.nome).sort()).toEqual(['Fera', 'fera (2)']);
  });
});

describe('casos de sala', () => {
  it('quem entra no meio não monta, mas vota nos duelos', () => {
    let s = comecada();
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(G(s).participantes).not.toContain('caio');
    expect(V(s, 'caio').meu).toBeNull();
    expect(escolher(s, 'caio', 0, 0)).toBe(s);
    s = aosDuelos(s);
    expect(G(s).passo).toBe('duelo');
    expect(G(s).chave.etapas[0]!.ids).not.toContain('caio');
    expect(V(s, 'caio').duelo!.possoVotar).toBe(true);
    expect(V(s, 'caio').duelo!.podem).toBe(4);
  });

  it('quem cai e volta continua com a criatura (escolhas, nome e desenho); "Sair" no meio conta como cair', () => {
    let s = escolher(comecada(), 'ana', 0, 2);
    s = R(s, { type: 'frkNome', id: 'ana', jogo: G(s).jogo, nome: 'Bicho' });
    s = R(s, { type: 'leave', id: 'ana' });
    expect(s.players.find(p => p.id === 'ana')).toMatchObject({ online: false });
    s = R(s, { type: 'join', id: 'ana', name: 'Ana' });
    expect(V(s, 'ana').meu).toMatchObject({ nome: 'Bicho' });
    expect(V(s, 'ana').meu!.escolhas[0]).toBe(2);
    s = todosMontam(s);
    s = desenho(s, 'ana');
    s = R(R(s, { type: 'leave', id: 'ana' }), { type: 'join', id: 'ana', name: 'Ana' });
    expect(V(s, 'ana').meu!.desenho).toBe(frkChaveDe(s, 'ana'));
    expect(frkImagensPara(s, 'ana')).toEqual([frkChaveDe(s, 'ana')]);
  });

  it('removido montando ou desenhando: leva a criatura e não segura a fase', () => {
    let s = pronto(completa(comecada(), 'h'), 'h');
    s = pronto(completa(s, 'ana'), 'ana');
    s = R(s, { type: 'kick', id: 'bia' });
    expect(G(s).criaturas.bia).toBeUndefined();
    expect(G(s).passo).toBe('desenhar');
    s = desenho(s, 'h');
    s = R(s, { type: 'kick', id: 'ana' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).chave.campeao).toBe('h');
  });

  it('removido nos duelos: perde por W.O. (sem ponto) e o outro segue', () => {
    let s = aosDuelos(comecada(['Ana', 'Bia', 'Caio']));
    const d = Du(s);
    const fora = d.a === 'h' ? d.b : d.a;
    const fica = fora === d.a ? d.b : d.a;
    s = R(s, { type: 'kick', id: fora });
    expect(Du(s)).toMatchObject({ w: fica, como: 'wo' });
    expect(G(s).placar[fica]).toBe(0);
    expect(V(s, 'h').duelo!.resultado!.como).toBe('wo');
  });
});

describe('mensagens', () => {
  it('jogador: as quatro mensagens do Frankenstein (o desenho só imagem, até o tamanho máximo)', () => {
    expect(parseClientMsg({ t: 'frkEscolher', jogo: 3, atributo: 1, opcao: 2, x: 1 })).toEqual({ t: 'frkEscolher', jogo: 3, atributo: 1, opcao: 2 });
    expect(parseClientMsg({ t: 'frkEscolher', jogo: 3, atributo: -1, opcao: 0 })).toBeNull();
    expect(parseClientMsg({ t: 'frkEscolher', jogo: 3, atributo: 0, opcao: 0.5 })).toBeNull();
    expect(parseClientMsg({ t: 'frkNome', jogo: 3, nome: 'Fera' })).toEqual({ t: 'frkNome', jogo: 3, nome: 'Fera' });
    expect(parseClientMsg({ t: 'frkNome', jogo: 3, nome: 'x'.repeat(500) })).toBeNull();
    expect(parseClientMsg({ t: 'frkPronto', jogo: 3, pronto: false })).toEqual({ t: 'frkPronto', jogo: 3, pronto: false });
    expect(parseClientMsg({ t: 'frkPronto', jogo: 3, pronto: 'sim' })).toBeNull();
    expect(parseClientMsg({ t: 'frkDesenho', jogo: 3, data: IMG })).toEqual({ t: 'frkDesenho', jogo: 3, data: IMG });
    expect(parseClientMsg({ t: 'frkDesenho', jogo: 3, data: 'data:image/svg+xml;base64,AAAA' })).toBeNull();
    expect(parseClientMsg({ t: 'frkDesenho', jogo: 3, data: 'data:image/png;base64,' + 'A'.repeat(800_000) })).toBeNull();
  });

  it('host: a visão de cada fase passa; visão torta não', () => {
    let s = escolher(comecada(), 'ana', 0, 0);
    const ok = (x: RoomState, id = 'ana') => parseHostMsg({ t: 'state', view: viewFor(x, id, now) });
    expect(ok(s)).not.toBeNull();
    s = todosMontam(s);
    expect(ok(s)).not.toBeNull();
    s = desenho(desenho(s, 'ana'), 'h');
    expect(ok(s)).not.toBeNull();
    s = desenho(s, 'bia');
    expect(ok(s)).not.toBeNull();
    s = R(todosVotam(s, 0), { type: 'next' });
    s = R(todosVotam(s, 0), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(ok(s)).not.toBeNull();
    const v = viewFor(s, 'ana', now);
    expect(parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, galeria: [{ nome: 1 }] } } })).toBeNull();
    expect(parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, campeao: { ...(v.game as FrankView).campeao, desenho: 7 } } } })).toBeNull();
    const d = viewFor(aosDuelos(comecada()), 'ana', now);
    expect(parseHostMsg({ t: 'state', view: { ...d, game: { ...d.game, duelo: null } } })).toBeNull();
    const m = viewFor(comecada(), 'ana', now);
    const meu = (m.game as FrankView).meu!;
    expect(parseHostMsg({ t: 'state', view: { ...m, game: { ...m.game, meu: { ...meu, ofertas: meu.ofertas.slice(1) } } } })).toBeNull();
  });

  it('configuração: com o modo e sem ele (host de antes)', () => {
    const v = viewFor(sala(), 'ana', now);
    expect(parseHostMsg({ t: 'state', view: v })).not.toBeNull();
    const { frank: _, ...antiga } = v.cfg;
    void _;
    expect(parseHostMsg({ t: 'state', view: { ...v, cfg: antiga } })).not.toBeNull();
    expect(parseHostMsg({ t: 'state', view: { ...v, cfg: { ...v.cfg, frank: { ...v.cfg.frank, atributos: 'Força' } } } })).toBeNull();
    expect(parseHostMsg({ t: 'state', view: { ...v, cfg: { ...v.cfg, frank: { ...v.cfg.frank, tempoDesenho: -1 } } } })).toBeNull();
  });
});
