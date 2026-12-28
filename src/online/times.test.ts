// Time dos sonhos: papéis editáveis (itens.ts), montar o time em segredo (times.ts), fechar a fase (completando o time
// de quem não terminou), o mata-mata dos times (chave.ts: byes, roleta, W.O. e pontos), a visão de cada um (os donos só
// no fim), quem entra, cai, volta, sai ou é removido, e as mensagens.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Catalogo } from '../catalog/model';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { CHAVE_PONTOS, dueloDaVez } from './chave';
import { limparItens, mesmoItem, novoItem, renomearItem, tirarItem } from './itens';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import { MAX_NOME_TIME, TIM_NOMES, TIM_PADRAO, TIM_PAPEIS, limparNomeTime, timSettings } from './times';
import type { Action, ChaveDuelo, Ctx, OnlineConfig, RoomState, TimesGame, TimesView } from './types';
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

const LISTS: Record<string, Item[] | null> = deepFreeze({ pokemon: makeList('P', 12), digimon: makeList('D', 10), smt: makeList('S', 4), jojo: null });
const P = LISTS.pokemon!.map(x => x.name), D = LISTS.digimon!.map(x => x.name);

let rand = mulberry32(11);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(deepFreeze(s), a, c);
const G = (s: RoomState) => s.game as TimesGame;
const Du = (s: RoomState) => dueloDaVez(G(s).chave) as ChaveDuelo;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as TimesView;
const PAPEIS = TIM_PAPEIS.padrao;

/** Sala do Time dos sonhos com o host + estes jogadores (id = nome em minúsculas). */
function sala(nomes: string[] = ['Ana', 'Bia'], times: Partial<OnlineConfig['times']> = {}, over: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, ...over, mode: 'times', times: { ...TIM_PADRAO, ...times } });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], times?: Partial<OnlineConfig['times']>, over?: Partial<OnlineConfig>) => R(sala(nomes, times, over), { type: 'start' });
const escolher = (s: RoomState, id: string, papel: number, fr: string, nome: string, jogo = G(s).jogo) =>
  R(s, { type: 'timEscolher', id, jogo, papel, fr, nome });
const pronto = (s: RoomState, id: string, sim = true) => R(s, { type: 'timPronto', id, jogo: G(s).jogo, pronto: sim });
/** Preenche o time inteiro de `id` com personagens a partir de `de` na lista do Pokémon. */
function completo(s: RoomState, id: string, de = 0): RoomState {
  for (let i = 0; i < G(s).papeis.length; i++) s = escolher(s, id, i, 'pokemon', P[(de + i) % P.length]!);
  return s;
}
/** Todos montam o time completo (cada um com uma fatia da lista) e confirmam: os duelos começam. */
function todosMontam(s: RoomState): RoomState {
  s.players.forEach((p, i) => { s = completo(s, p.id, i); });
  for (const p of s.players) if (G(s).passo === 'montar') s = pronto(s, p.id);
  return s;
}
const votar = (s: RoomState, id: string, idx: number) => R(s, { type: 'vote', id, seq: Du(s).seq, idx });
function todosVotam(s: RoomState, idx: number): RoomState {
  for (const p of s.players.filter(x => x.online)) if (!Du(s).w) s = votar(s, p.id, idx);
  return s;
}

beforeEach(() => {
  rand = mulberry32(11);
  now = 10_000;
});

describe('itens editáveis (papéis)', () => {
  it('padrão: os 6 papéis do pedido', () => {
    expect(TIM_PADRAO.papeis).toEqual(['Líder', 'Braço direito', 'Faz tudo', 'Suporte', 'Atirador', 'Gostosinha da equipe']);
  });

  it('limpa a lista da configuração: sem vazio, sem repetido (nem por acento), até 8; com menos de 3, volta o padrão', () => {
    expect(limparItens(['  Líder ', 'Lider', '', 'Mago\u200b', 'Tanque', 3], TIM_PAPEIS)).toEqual(['Líder', 'Mago', 'Tanque']);
    expect(limparItens(['A', 'B'], TIM_PAPEIS)).toEqual(PAPEIS);
    expect(limparItens('Líder', TIM_PAPEIS)).toEqual(PAPEIS);
    expect(limparItens(Array.from({ length: 12 }, (_, i) => `P${i}`), TIM_PAPEIS)).toHaveLength(8);
    expect(limparItens(['x'.repeat(40), 'B', 'C'], TIM_PAPEIS)[0]).toHaveLength(24);
    expect(mesmoItem('Braço Direito', 'braco direito')).toBe(true);
  });

  it('renomear: nome vazio ou repetido não vale; o resto fica igual', () => {
    expect(renomearItem(PAPEIS, 0, '  Capitão  ', TIM_PAPEIS)).toEqual({ itens: ['Capitão', ...PAPEIS.slice(1)] });
    expect(renomearItem(PAPEIS, 0, '   ', TIM_PAPEIS)).toEqual({ erro: 'Escreva um nome.' });
    expect(renomearItem(PAPEIS, 0, 'suporte', TIM_PAPEIS)).toEqual({ erro: 'Já tem “suporte” na lista.' });
    // o próprio nome com outra grafia vale
    expect(renomearItem(PAPEIS, 0, 'LÍDER', TIM_PAPEIS)).toEqual({ itens: ['LÍDER', ...PAPEIS.slice(1)] });
  });

  it('pôr e tirar papel: de 3 a 8, o novo com nome que não repete', () => {
    const sete = novoItem(PAPEIS, TIM_PAPEIS);
    expect(sete.at(-1)).toBe('Novo papel');
    const oito = novoItem(sete, TIM_PAPEIS);
    expect(oito.at(-1)).toBe('Novo papel 2');
    expect(novoItem(oito, TIM_PAPEIS)).toEqual(oito);
    expect(tirarItem(PAPEIS, 1, TIM_PAPEIS)).toEqual(['Líder', 'Faz tudo', 'Suporte', 'Atirador', 'Gostosinha da equipe']);
    expect(tirarItem(['A', 'B', 'C'], 0, TIM_PAPEIS)).toEqual(['A', 'B', 'C']);
  });

  it('configuração nos limites: tempo da lista, franquias sem repetir, filtro vazio sai; a antiga (sem o modo) vira o padrão', () => {
    expect(timSettings(undefined)).toEqual(TIM_PADRAO);
    expect(timSettings({ frs: ['jojo', 'jojo', 3 as unknown as string], tempo: 7, papeis: ['Um', 'Dois', 'Três'], filtros: {} }))
      .toEqual({ frs: ['jojo'], papeis: ['Um', 'Dois', 'Três'], tempo: TIM_PADRAO.tempo });
    expect(timSettings({ tempo: 0 }).tempo).toBe(0);
    expect(timSettings({ filtros: { pokemon: { geracao: ['1'] } } }).filtros).toEqual({ pokemon: { geracao: ['1'] } });
  });
});

describe('começar e montar', () => {
  it('começa com todo mundo montando, cada um com um time vazio e um nome padrão diferente (que não diz de quem é)', () => {
    const s = comecada(['Ana', 'Bia'], { tempo: 120 });
    const g = G(s);
    expect(s.phase).toBe('play');
    expect(g).toMatchObject({ passo: 'montar', papeis: [...PAPEIS], participantes: ['h', 'ana', 'bia'], prazo: now + 120_000 });
    expect(Object.values(g.times).map(t => t.slots)).toEqual([0, 1, 2].map(() => PAPEIS.map(() => null)));
    const padroes = Object.values(g.times).map(t => t.padrao);
    expect(new Set(padroes).size).toBe(3);
    for (const p of padroes) expect(TIM_NOMES).toContain(p);
    expect(G(comecada(['Ana'], { tempo: 0 })).prazo).toBe(0);
  });

  it('papéis do host: os da configuração (limpos) viram os do jogo', () => {
    expect(G(comecada(['Ana'], { papeis: ['Tanque', 'Curandeiro', 'Mago', 'tanque'] })).papeis).toEqual(['Tanque', 'Curandeiro', 'Mago']);
  });

  it('avisa sem franquia, com lista que não carregou e com menos de 2 jogadores', () => {
    expect(comecada([], { frs: [] }).notice).toBe('Escolha pelo menos uma franquia.');
    expect(comecada(['Ana'], { frs: ['pokemon', 'jojo'] }).notice).toBe('Lista de JoJo ainda não carregou.');
    const s = comecada([]);
    expect(s.phase).toBe('lobby');
    expect(s.notice).toBe('O Time dos sonhos precisa de pelo menos 2 jogadores.');
  });

  it('põe, troca e tira personagem; o mesmo personagem não fica em dois papéis (troca de lugar)', () => {
    let s = comecada();
    s = escolher(s, 'ana', 0, 'pokemon', P[0]!);
    s = escolher(s, 'ana', 1, 'digimon', D[0]!);
    expect(G(s).times.ana!.slots.slice(0, 2).map(e => e?.name)).toEqual([P[0], D[0]]);
    // o mesmo personagem no mesmo papel: nada muda
    expect(escolher(s, 'ana', 0, 'pokemon', P[0]!)).toBe(s);
    // trocar o líder
    s = escolher(s, 'ana', 0, 'pokemon', P[1]!);
    expect(G(s).times.ana!.slots[0]!.name).toBe(P[1]);
    // o braço direito vira líder: os dois trocam de lugar, e não fica repetido
    s = escolher(s, 'ana', 0, 'digimon', D[0]!);
    expect(G(s).times.ana!.slots.slice(0, 2).map(e => e?.name)).toEqual([D[0], P[1]]);
    // pra um papel vazio: o de onde saiu fica vazio
    s = escolher(s, 'ana', 3, 'pokemon', P[1]!);
    expect(G(s).times.ana!.slots.map(e => e?.name ?? null)).toEqual([D[0], null, null, P[1], null, null]);
    // tirar
    s = escolher(s, 'ana', 3, '', '');
    expect(G(s).times.ana!.slots[3]).toBeNull();
    expect(escolher(s, 'ana', 3, '', '')).toBe(s);
    // entre times pode repetir
    s = escolher(s, 'bia', 0, 'digimon', D[0]!);
    expect(G(s).times.bia!.slots[0]!.name).toBe(D[0]);
  });

  it('não aceita papel fora da lista, franquia de fora, jogo anterior, nem quem não monta; personagem fora da lista do host vira aviso', () => {
    const s = comecada();
    expect(escolher(s, 'ana', 6, 'pokemon', P[0]!)).toBe(s);
    expect(escolher(s, 'ana', 1.5, 'pokemon', P[0]!)).toBe(s);
    expect(escolher(s, 'ana', 0, 'smt', 'S1')).toBe(s);
    expect(escolher(s, 'ana', 0, 'pokemon', P[0]!, G(s).jogo - 1)).toBe(s);
    expect(escolher(s, 'zed', 0, 'pokemon', P[0]!)).toBe(s);
    const r = escolher(s, 'ana', 0, 'pokemon', 'Fakemon');
    expect(G(r).recusas.ana).toEqual({ fr: 'pokemon', nome: 'Fakemon' });
    expect(V(r, 'ana').recusa).toEqual({ fr: 'pokemon', nome: 'Fakemon' });
    expect(V(r, 'bia').recusa).toBeNull();
    expect(G(escolher(r, 'ana', 0, 'pokemon', P[0]!)).recusas.ana).toBeUndefined();
  });

  it('o filtro por franquia do host vale nas escolhas e no sorteio que completa o time', () => {
    const cat: Catalogo = { chave: 'pokemon', fonte: 't', geradoEm: '', campos: [], imagens: new Map(), itens: new Map(P.map((n, i) => [n, { geracao: i < 8 ? 'I' : 'II' }])) };
    const c = (over: Partial<Ctx> = {}) => ctx({ catalogos: { pokemon: cat }, ...over });
    let s = R(sala(['Ana'], { frs: ['pokemon'], filtros: { pokemon: { geracao: ['I'] } } }), { type: 'start' }, c());
    s = R(s, { type: 'timEscolher', id: 'ana', jogo: G(s).jogo, papel: 0, fr: 'pokemon', nome: P[9]! }, c());
    expect(G(s).recusas.ana).toEqual({ fr: 'pokemon', nome: P[9] });
    s = R(s, { type: 'timEscolher', id: 'ana', jogo: G(s).jogo, papel: 0, fr: 'pokemon', nome: P[1]! }, c());
    s = R(s, { type: 'timEscolher', id: 'h', jogo: G(s).jogo, papel: 0, fr: 'pokemon', nome: P[2]! }, c());
    s = R(s, { type: 'skip' }, c());
    for (const t of Object.values(G(s).times)) for (const e of t.slots) expect(P.indexOf(e!.name)).toBeLessThan(8);
  });

  it('nome do time: limpo, até 30 letras, "" volta pro padrão; não muda depois de confirmar', () => {
    let s = comecada();
    s = R(s, { type: 'timNome', id: 'ana', jogo: G(s).jogo, nome: '  Os   Brabos\u200b ' });
    expect(G(s).times.ana!.nome).toBe('Os Brabos');
    expect(limparNomeTime('x'.repeat(50))).toHaveLength(MAX_NOME_TIME);
    expect(V(s, 'ana').meu).toMatchObject({ nome: 'Os Brabos', padrao: G(s).times.ana!.padrao });
    s = R(s, { type: 'timNome', id: 'ana', jogo: G(s).jogo, nome: '' });
    expect(G(s).times.ana!.nome).toBe('');
    s = pronto(completo(s, 'ana'), 'ana');
    expect(R(s, { type: 'timNome', id: 'ana', jogo: G(s).jogo, nome: 'Outro' })).toBe(s);
  });

  it('confirmar só com o time completo; confirmado não mexe; dá pra voltar a mexer', () => {
    let s = escolher(comecada(), 'ana', 0, 'pokemon', P[0]!);
    expect(pronto(s, 'ana')).toBe(s);
    s = pronto(completo(s, 'ana'), 'ana');
    expect(G(s).prontos).toEqual(['ana']);
    expect(escolher(s, 'ana', 0, 'pokemon', P[9]!)).toBe(s);
    s = pronto(s, 'ana', false);
    expect(G(s).prontos).toEqual([]);
    expect(G(escolher(s, 'ana', 0, 'pokemon', P[9]!)).times.ana!.slots[0]!.name).toBe(P[9]);
  });

  it('a visão: o meu time; dos outros, só quantos papéis preencheram', () => {
    let s = escolher(escolher(comecada(), 'ana', 0, 'pokemon', P[0]!), 'ana', 1, 'pokemon', P[1]!);
    const bia = V(s, 'bia');
    expect(bia.meu!.slots.every(e => e === null)).toBe(true);
    expect(bia.contagem).toEqual([{ id: 'h', n: 0 }, { id: 'ana', n: 2 }, { id: 'bia', n: 0 }]);
    expect(JSON.stringify(viewFor(s, 'bia', now))).not.toContain(P[0]!);
    s = escolher(s, 'h', 0, 'digimon', D[3]!);
    expect(V(s, 'ana').meu!.slots.map(e => e?.name ?? null)).toEqual([P[0], P[1], null, null, null, null]);
    expect(V(s, 'ana').duelo).toBeNull();
    expect(V(s, 'ana').placar).toEqual([]);
  });
});

describe('fechar a fase de montar', () => {
  it('todos no ar confirmam: os duelos começam, sem sorteio', () => {
    const s = todosMontam(comecada());
    expect(G(s).passo).toBe('duelo');
    expect(Object.values(G(s).times).every(t => t.sorteados.length === 0)).toBe(true);
    expect(G(s).chave.etapas[0]!.ids).toHaveLength(3);
  });

  it('tempo acabou: time incompleto é completado com sorteio (marcado), sem repetir; quem não escolheu ninguém fica fora', () => {
    let s = comecada(['Ana', 'Bia'], { tempo: 120 });
    s = completo(s, 'h');
    s = escolher(escolher(s, 'ana', 0, 'pokemon', P[0]!), 'ana', 2, 'digimon', D[0]!);
    // antes do prazo o relógio não fecha
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 119_000 }))).toBe(s);
    s = R(s, { type: 'tempo' }, ctx({ now: now + 120_000 }));
    const g = G(s);
    expect(g.passo).toBe('duelo');
    const ana = g.times.ana!;
    expect(ana.slots.every(Boolean)).toBe(true);
    expect([...ana.sorteados].sort()).toEqual([1, 3, 4, 5]);
    expect(ana.slots[0]!.name).toBe(P[0]);
    const chaves = ana.slots.map(e => `${e!.fr}:${e!.name}`);
    expect(new Set(chaves).size).toBe(chaves.length);
    expect(g.semTime).toEqual(['bia']);
    // 2 times: a final direto
    expect(g.chave.etapas[0]!.ids.sort()).toEqual(['ana', 'h']);
    expect(V(s, 'bia').semTime).toEqual(['Bia']);
    expect(V(s, 'ana').duelo!.fichas.find(f => f.meu)!.sorteados.sort()).toEqual([1, 3, 4, 5]);
  });

  it('o host encerra sem esperar; ninguém montou nada: fim sem campeão', () => {
    let s = completo(comecada(), 'ana');
    s = R(s, { type: 'skip' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).chave.campeao).toBe('ana');
    expect(G(s).placar.ana).toBe(CHAVE_PONTOS.campea);
    const v = R(comecada(), { type: 'skip' });
    expect(G(v).passo).toBe('fim');
    expect(G(v).chave.campeao).toBeNull();
    expect(V(v, 'h').campeao).toBeNull();
  });

  it('quem caiu não segura a fase (o time dele vai completado); a sala inteira caindo não fecha', () => {
    let s = comecada();
    s = escolher(s, 'bia', 0, 'pokemon', P[5]!);
    s = R(s, { type: 'online', id: 'bia', online: false });
    s = pronto(completo(s, 'h'), 'h');
    expect(G(s).passo).toBe('montar');
    s = pronto(completo(s, 'ana', 3), 'ana');
    expect(G(s).passo).toBe('duelo');
    expect(G(s).times.bia!.sorteados).toHaveLength(5);
  });
});

describe('mata-mata dos times', () => {
  it('3 times: um passa direto; a final; +1 por duelo vencido e +2 pro campeão; o dono e os pontos só no fim', () => {
    let s = todosMontam(comecada());
    const e1 = G(s).chave.etapas[0]!;
    expect(e1.duelos).toHaveLength(1);
    const folga = e1.folga!;
    const d1 = Du(s);
    // ninguém vê de quem é cada time nem os pontos durante os duelos
    const v = V(s, 'ana');
    expect(v.duelo!.titulo).toBe('Semifinal');
    expect(v.duelo!.fichas.map(f => f.dono)).toEqual([null, null]);
    expect(v.duelo!.fichas.map(f => f.itens.length)).toEqual([6, 6]);
    expect(v.duelo!.possoVotar).toBe(true);
    expect(v.placar).toEqual([]);
    // o meu time aparece marcado só pra mim
    const meuLado = [d1.a, d1.b].indexOf('ana');
    if (meuLado >= 0) expect(v.duelo!.fichas[meuLado]!.meu).toBe(true);
    s = todosVotam(s, 0);
    expect(Du(s)).toMatchObject({ w: d1.a, como: 'votos' });
    expect(V(s, 'bia').duelo!.resultado).toMatchObject({ w: 0, votos: [3, 0], como: 'votos' });
    s = R(s, { type: 'next' });
    // a final: quem passou direto entra primeiro
    expect(G(s).chave.etapas[1]!.ids).toEqual([folga, d1.a]);
    expect(V(s, 'h').duelo!.titulo).toBe('Final');
    s = todosVotam(s, 1);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).chave.campeao).toBe(d1.a);
    expect(G(s).placar[d1.a]).toBe(2 * CHAVE_PONTOS.duelo + CHAVE_PONTOS.campea);
    expect(G(s).placar[folga]).toBe(0);
    const fim = V(s, 'bia');
    expect(fim.campeao).toMatchObject({ dono: s.players.find(p => p.id === d1.a)!.name, vitorias: 2 });
    expect(fim.galeria!.map(f => f.dono)[0]).toBe(fim.campeao!.dono);
    expect(fim.galeria).toHaveLength(3);
    expect(fim.chave.map(e => e.titulo)).toEqual(['Semifinal', 'Final']);
    expect(fim.placar[0]).toMatchObject({ id: d1.a, pontos: 4 });
  });

  it('5 times: ninguém passa direto duas vezes seguidas', () => {
    let s = todosMontam(comecada(['Ana', 'Bia', 'Caio', 'Duda']));
    const folga1 = G(s).chave.etapas[0]!.folga!;
    for (let i = 0; i < 2; i++) s = R(todosVotam(s, 0), { type: 'next' });
    const e2 = G(s).chave.etapas[1]!;
    expect(e2.ids[0]).toBe(folga1);
    expect(e2.folga).not.toBe(folga1);
    expect(e2.duelos[0]!.a).toBe(folga1);
    for (let i = 0; i < 10 && G(s).passo === 'duelo'; i++) s = R(todosVotam(s, 1), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).chave.etapas.map(e => e.ids.length)).toEqual([5, 3, 2]);
  });

  it('empate vai pra roleta (ponto pro vencedor); voto trocado vale o último; voto atrasado não vale', () => {
    let s = todosMontam(comecada(['Ana']));
    const d = Du(s);
    expect(votar(s, 'h', 2)).toBe(s);
    expect(R(s, { type: 'vote', id: 'h', seq: d.seq - 1, idx: 0 })).toBe(s);
    s = votar(s, 'h', 0);
    s = votar(s, 'h', 1);
    expect(Du(s).votos.h).toBe(1);
    s = votar(s, 'ana', 0);
    expect(Du(s)).toMatchObject({ como: 'empate' });
    expect(Du(s).giro).not.toBeNull();
    expect(G(s).placar[Du(s).w!]).toBe(CHAVE_PONTOS.duelo);
    expect(V(s, 'h').duelo!.resultado!.giro).toMatchObject({ among: [0, 1], age: 0 });
  });

  it('o host encerra a votação (sem votos: sorteio pela roleta); gira a roleta só com ela ligada', () => {
    let s = todosMontam(comecada(['Ana']));
    expect(R(s, { type: 'spin' })).toBe(s);
    s = R(s, { type: 'close' });
    expect(Du(s).como).toBe('sorteio');
    let r = todosMontam(comecada(['Ana'], {}, { roulette: true }));
    r = votar(r, 'h', 0);
    r = R(r, { type: 'spin' });
    expect(Du(r).como).toBe('roleta');
    expect(V(r, 'ana').duelo!.resultado!.votos).toEqual([1, 0]);
  });

  it('voto secreto: o resultado não diz quem votou em quem', () => {
    const aberto = todosVotam(todosMontam(comecada(['Ana'])), 0);
    expect(V(aberto, 'ana').duelo!.resultado!.quem).toEqual([['Host', 'Ana'], []]);
    const secreto = todosVotam(todosMontam(comecada(['Ana'], {}, { secret: true })), 0);
    expect(V(secreto, 'ana').duelo!.resultado!.quem).toBeNull();
  });
});

describe('casos de sala', () => {
  it('quem entra no meio não tem time, mas vota nos duelos', () => {
    let s = comecada();
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(G(s).participantes).not.toContain('caio');
    expect(V(s, 'caio').meu).toBeNull();
    expect(escolher(s, 'caio', 0, 'pokemon', P[0]!)).toBe(s);
    // não segura a fase: os 3 que montam confirmam e começa
    s = todosMontam(s);
    expect(G(s).passo).toBe('duelo');
    expect(G(s).chave.etapas[0]!.ids).not.toContain('caio');
    expect(V(s, 'caio').duelo!.possoVotar).toBe(true);
    expect(V(s, 'caio').duelo!.podem).toBe(4);
    s = votar(s, 'caio', 1);
    expect(Du(s).votos.caio).toBe(1);
  });

  it('quem cai e volta continua com o time; "Sair" no meio conta como cair', () => {
    let s = escolher(comecada(), 'ana', 0, 'pokemon', P[4]!);
    s = R(s, { type: 'leave', id: 'ana' });
    expect(s.players.find(p => p.id === 'ana')).toMatchObject({ online: false });
    s = R(s, { type: 'join', id: 'ana', name: 'Ana' });
    expect(V(s, 'ana').meu!.slots[0]!.name).toBe(P[4]);
    expect(G(s).participantes).toContain('ana');
  });

  it('removido montando: leva o time e não segura a fase', () => {
    let s = pronto(completo(comecada(), 'h'), 'h');
    s = pronto(completo(s, 'ana'), 'ana');
    s = escolher(s, 'bia', 0, 'pokemon', P[3]!);
    s = R(s, { type: 'kick', id: 'bia' });
    expect(G(s).times.bia).toBeUndefined();
    expect(G(s).passo).toBe('duelo');
    expect(G(s).chave.etapas[0]!.ids.sort()).toEqual(['ana', 'h']);
  });

  it('removido nos duelos: o time dele perde por W.O. (sem ponto pra ninguém) e o outro segue', () => {
    let s = todosMontam(comecada(['Ana', 'Bia', 'Caio']));
    const d = Du(s);
    const fora = d.a === 'h' ? d.b : d.a;
    const fica = fora === d.a ? d.b : d.a;
    s = votar(s, fora, 0);
    s = R(s, { type: 'kick', id: fora });
    expect(Du(s)).toMatchObject({ w: fica, como: 'wo' });
    expect(G(s).placar[fica]).toBe(0);
    expect(V(s, 'h').duelo!.resultado!.como).toBe('wo');
    expect(V(s, 'h').chave[0]!.duelos[0]!.wo).toBe(true);
    s = R(s, { type: 'next' });
    expect(Du(s).a === fora || Du(s).b === fora).toBe(false);
  });

  it('removido com o duelo dele ainda por vir: o duelo fica decidido por W.O. e é pulado', () => {
    let s = todosMontam(comecada(['Ana', 'Bia', 'Caio']));
    const [, d2] = G(s).chave.etapas[0]!.duelos as [ChaveDuelo, ChaveDuelo];
    const fora = d2.a === 'h' ? d2.b : d2.a;
    s = R(s, { type: 'kick', id: fora });
    expect(G(s).chave.etapas[0]!.duelos[1]!.como).toBe('wo');
    s = R(todosVotam(s, 0), { type: 'next' });
    // o 2º duelo já estava decidido: vai direto pra final
    expect(G(s).chave.etapas).toHaveLength(2);
    expect(G(s).chave.etapas[1]!.ids).not.toContain(fora);
  });
});

describe('mensagens', () => {
  it('jogador: as três mensagens do Time dos sonhos', () => {
    expect(parseClientMsg({ t: 'timEscolher', jogo: 3, papel: 1, fr: 'pokemon', nome: 'Pikachu', x: 1 })).toEqual({ t: 'timEscolher', jogo: 3, papel: 1, fr: 'pokemon', nome: 'Pikachu' });
    expect(parseClientMsg({ t: 'timEscolher', jogo: 3, papel: 1, fr: '', nome: '' })).toEqual({ t: 'timEscolher', jogo: 3, papel: 1, fr: '', nome: '' });
    expect(parseClientMsg({ t: 'timEscolher', jogo: 3, papel: -1, fr: 'pokemon', nome: 'P' })).toBeNull();
    expect(parseClientMsg({ t: 'timEscolher', jogo: 3, papel: 0, fr: 'pokemon', nome: 'x'.repeat(500) })).toBeNull();
    expect(parseClientMsg({ t: 'timNome', jogo: 3, nome: 'Os Brabos' })).toEqual({ t: 'timNome', jogo: 3, nome: 'Os Brabos' });
    expect(parseClientMsg({ t: 'timNome', jogo: 3 })).toBeNull();
    expect(parseClientMsg({ t: 'timPronto', jogo: 3, pronto: true })).toEqual({ t: 'timPronto', jogo: 3, pronto: true });
    expect(parseClientMsg({ t: 'timPronto', jogo: 3, pronto: 1 })).toBeNull();
  });

  it('host: a visão de cada fase passa; visão torta não', () => {
    let s = escolher(comecada(), 'ana', 0, 'pokemon', P[0]!);
    const ok = (x: RoomState, id = 'ana') => parseHostMsg({ t: 'state', view: viewFor(x, id, now) });
    expect(ok(s)).not.toBeNull();
    s = todosMontam(s);
    expect(ok(s)).not.toBeNull();
    s = R(todosVotam(s, 0), { type: 'next' });
    expect(ok(s)).not.toBeNull();
    s = R(todosVotam(s, 0), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(ok(s)).not.toBeNull();
    const v = viewFor(s, 'ana', now);
    expect(parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, galeria: [{ nome: 1 }] } } })).toBeNull();
    const d = viewFor(todosMontam(comecada()), 'ana', now);
    expect(parseHostMsg({ t: 'state', view: { ...d, game: { ...d.game, duelo: null } } })).toBeNull();
  });

  it('configuração: com o modo e sem ele (host de antes)', () => {
    const v = viewFor(sala(), 'ana', now);
    expect(parseHostMsg({ t: 'state', view: v })).not.toBeNull();
    const { times: _, ...antiga } = v.cfg;
    void _;
    expect(parseHostMsg({ t: 'state', view: { ...v, cfg: antiga } })).not.toBeNull();
    expect(parseHostMsg({ t: 'state', view: { ...v, cfg: { ...v.cfg, times: { ...v.cfg.times, papeis: 'Líder' } } } })).toBeNull();
  });
});
