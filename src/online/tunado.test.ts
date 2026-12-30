// Tunado: a configuração, a distribuição dos trabalhos (parelha, sem devolver o próprio), as cinco fases (quem joga, fechar
// com todos, com o tempo e com o host, sorteios do que faltou), nada ficar de fora, os votos e os pontos, a final, quem
// cai, entra e sai, a visão de cada um (sem entregar os autores), as imagens que cada um recebe e as mensagens.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Catalogo } from '../catalog/model';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import {
  MAX_TEMA, MAX_TEXTO, TUN_ENCERRAR_MS, TUN_GRACA_MS, TUN_PADRAO, TUN_PONTOS, TUN_TEMAS, distribuir, tunImagensPara, tunSettings, tunVenceu,
} from './tunado';
import type { Action, Ctx, OnlineConfig, RoomState, TunPeca, TunadoGame, TunadoView } from './types';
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

const LISTS: Record<string, Item[] | null> = deepFreeze({ pokemon: makeList('P', 40), digimon: makeList('D', 30), jojo: null });
const IMG = 'data:image/webp;base64,AAAA';

let rand = mulberry32(5);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(deepFreeze(s), a, c);
const G = (s: RoomState) => s.game as TunadoGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as TunadoView;
const rodada = (s: RoomState) => G(s).rodadas.at(-1)!;
const pecas = (s: RoomState): TunPeca[] => rodada(s).pecas;

/** Sala do Tunado com o host + estes jogadores (id = nome em minúsculas). */
function sala(nomes: string[] = ['Ana', 'Bia'], tunado: Partial<OnlineConfig['tunado']> = {}, over: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, ...over, mode: 'tunado', tunado: { ...TUN_PADRAO, frs: ['pokemon', 'digimon'], ...tunado } });
  for (const n of nomes) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const comecada = (nomes?: string[], tunado?: Partial<OnlineConfig['tunado']>, over?: Partial<OnlineConfig>) => R(sala(nomes, tunado, over), { type: 'start' });
const tema = (s: RoomState, fr: string | null = null, id = rodada(s).dono, titulo = 'Eu casaria com...') =>
  R(s, { type: 'tunTema', id, jogo: G(s).jogo, titulo, pedido: 'Descreva', fr });
const texto = (s: RoomState, id: string, t = `texto de ${id}`) => R(s, { type: 'tunTexto', id, jogo: G(s).jogo, rodada: G(s).rodadas.length, texto: t });
const escolher = (s: RoomState, id: string, chave: string, nome = 'P1', fr = 'pokemon') => R(s, { type: 'tunEscolher', id, jogo: G(s).jogo, chave, fr, nome });
const desenho = (s: RoomState, id: string, chave: string) => R(s, { type: 'tunDesenho', id, jogo: G(s).jogo, chave });
const voto = (s: RoomState, id: string, idx: number) => R(s, { type: 'vote', id, seq: G(s).seq, idx });
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);

function todosEscrevem(s: RoomState): RoomState {
  for (const id of noAr(s)) if (G(s).passo === 'texto') s = texto(s, id);
  return s;
}
function todosEscolhem(s: RoomState): RoomState {
  pecas(s).forEach((p, i) => { if (G(s).passo === 'escolher' && noAr(s).includes(p.escolheu!)) s = escolher(s, p.escolheu!, p.chave, `P${i + 1}`); });
  return s;
}
function todosDesenham(s: RoomState): RoomState {
  for (const p of pecas(s)) if (G(s).passo === 'desenhar' && noAr(s).includes(p.desenhista!)) s = desenho(s, p.desenhista!, p.chave);
  return s;
}
function todosVotam(s: RoomState, idx: number): RoomState {
  for (const id of noAr(s)) if (G(s).passo === 'votar') s = voto(s, id, idx);
  return s;
}
const aoTexto = (nomes?: string[], t?: Partial<OnlineConfig['tunado']>, over?: Partial<OnlineConfig>) => tema(comecada(nomes, t, over));
const aEscolher = (nomes?: string[], t?: Partial<OnlineConfig['tunado']>, over?: Partial<OnlineConfig>) => todosEscrevem(aoTexto(nomes, t, over));
const aoDesenho = (nomes?: string[], t?: Partial<OnlineConfig['tunado']>, over?: Partial<OnlineConfig>) => todosEscolhem(aEscolher(nomes, t, over));
const aVotar = (nomes?: string[], t?: Partial<OnlineConfig['tunado']>, over?: Partial<OnlineConfig>) => todosDesenham(aoDesenho(nomes, t, over));
/** Joga a rodada inteira a partir do tema; todos votam no índice `idx`. */
const rodadaInteira = (s: RoomState, idx = 0) => todosVotam(todosDesenham(todosEscolhem(todosEscrevem(tema(s)))), idx);

beforeEach(() => {
  rand = mulberry32(5);
  now = 10_000;
});

describe('configuração', () => {
  it('fora dos limites vira o padrão; o filtro fica limpo', () => {
    expect(tunSettings(undefined)).toEqual(TUN_PADRAO);
    expect(tunSettings({ frs: ['lol', 'lol', 3 as unknown as string], voltas: 99, tempoTema: 7, tempoTexto: 0, tempoEscolher: 45, tempoDesenho: 300, filtros: {} }))
      .toEqual({ frs: ['lol'], voltas: 3, tempoTema: 60, tempoTexto: 0, tempoEscolher: 45, tempoDesenho: 300 });
    expect(tunSettings({ voltas: 0 }).voltas).toBe(1);
  });
  it('avisa sem franquia, com lista que não carregou e com pouca gente', () => {
    expect(comecada(undefined, { frs: [] }).notice).toBe('Escolha pelo menos uma franquia.');
    expect(comecada(undefined, { frs: ['jojo'] }).notice).toBe('Lista de JoJo ainda não carregou.');
    expect(comecada([]).notice).toContain('pelo menos 2 jogadores');
  });
  it('os temas prontos cabem nos campos e não se repetem', () => {
    for (const t of TUN_TEMAS) expect(t.tema.length, t.tema).toBeLessThanOrEqual(MAX_TEMA);
    expect(new Set(TUN_TEMAS.map(t => t.tema)).size).toBe(TUN_TEMAS.length);
  });
});

describe('distribuir', () => {
  it('parelho e, com 3 ou mais, ninguém recebe o que fez nem o que escolheu', () => {
    const r = mulberry32(9);
    for (let n = 3; n <= 16; n++) {
      const ids = Array.from({ length: n }, (_, i) => `j${i}`);
      for (let vez = 0; vez < 15; vez++) {
        const escolhe = distribuir(n, ids, (i, p) => (ids[i] === p ? 1 : 0), r);
        expect(new Set(escolhe).size).toBe(n);
        escolhe.forEach((p, i) => expect(p).not.toBe(ids[i]));
        const desenha = distribuir(n, ids, (i, p) => (escolhe[i] === p ? 3 : 0) + (ids[i] === p ? 2 : 0), r);
        expect(new Set(desenha).size).toBe(n);
        desenha.forEach((p, i) => { expect(p).not.toBe(ids[i]); expect(p).not.toBe(escolhe[i]); });
      }
    }
  });
  it('mais trabalhos que gente: a diferença é de no máximo um; sem gente, vazio', () => {
    const d = distribuir(5, ['a', 'b', 'c'], () => 0, mulberry32(1));
    const n = ['a', 'b', 'c'].map(p => d.filter(x => x === p).length);
    expect(Math.max(...n) - Math.min(...n)).toBe(1);
    expect(distribuir(3, [], () => 0, mulberry32(1))).toEqual([]);
  });
});

describe('tema', () => {
  it('só o dono define; a franquia tem que ser das marcadas; texto invisível não vale', () => {
    const s = comecada();
    const dono = rodada(s).dono;
    const outro = noAr(s).find(id => id !== dono)!;
    expect(tema(s, null, outro)).toBe(s);
    expect(tema(s, 'jojo')).toBe(s);
    expect(tema(s, null, dono, ' ​ ')).toBe(s);
    const t = tema(s, 'digimon');
    expect(G(t).passo).toBe('texto');
    expect(rodada(t).tema).toEqual({ titulo: 'Eu casaria com...', pedido: 'Descreva', fr: 'digimon', sorteado: false });
  });
  it('com uma franquia só na sala, o tema é dela', () => {
    expect(rodada(aoTexto(undefined, { frs: ['pokemon'] })).tema!.fr).toBe('pokemon');
  });
  it('o tempo e o host sorteiam um tema pronto', () => {
    const s = comecada();
    expect(R(s, { type: 'tempo' })).toBe(s);
    now += 60_000;
    const t = R(s, { type: 'tempo' });
    expect(rodada(t).tema).toMatchObject({ fr: null, sorteado: true });
    expect(TUN_TEMAS.map(x => x.tema)).toContain(rodada(t).tema!.titulo);
    expect(rodada(R(s, { type: 'skip' })).tema!.sorteado).toBe(true);
  });
  it('o dono caiu: a vez passa, e ele é dono depois', () => {
    let s = comecada();
    // o host não cai: se a primeira vez for dele, joga até a de outro
    if (rodada(s).dono === 'h') s = R(rodadaInteira(s), { type: 'next' });
    const dono = rodada(s).dono;
    s = R(s, { type: 'online', id: dono, online: false });
    expect(rodada(s).dono).not.toBe(dono);
    expect(G(s).vezes[dono] ?? 0).toBe(0);
    s = R(s, { type: 'join', id: dono, name: s.players.find(p => p.id === dono)!.name });
    const donos = new Set<string>();
    for (let i = 0; i < 5 && G(s).passo === 'tema'; i++) { donos.add(rodada(s).dono); s = R(rodadaInteira(s), { type: 'next' }); }
    expect(donos).toContain(dono);
  });
});

describe('texto e personagem', () => {
  it('todos escrevem, dá pra trocar, e fecha quando todos no ar mandam', () => {
    let s = aoTexto();
    s = texto(s, 'h', 'um');
    s = texto(s, 'h', `  dois   ${'x'.repeat(200)}`);
    expect(G(s).textos.h!.length).toBe(MAX_TEXTO);
    s = texto(s, 'ana');
    expect(G(s).passo).toBe('texto');
    s = texto(s, 'bia');
    expect(G(s).passo).toBe('escolher');
    expect(pecas(s)).toHaveLength(3);
    expect(new Set(pecas(s).map(p => p.escolheu)).size).toBe(3);
    for (const p of pecas(s)) expect(p.escolheu).not.toBe(p.autorTexto);
  });
  it('texto atrasado de outra rodada ou de outro jogo não vale', () => {
    const s = aoTexto();
    expect(R(s, { type: 'tunTexto', id: 'h', jogo: G(s).jogo, rodada: 2, texto: 'x' })).toBe(s);
    expect(R(s, { type: 'tunTexto', id: 'h', jogo: G(s).jogo + 1, rodada: 1, texto: 'x' })).toBe(s);
  });
  it('quem não escreveu continua no jogo: um texto vai pra mais de uma pessoa', () => {
    let s = texto(aoTexto(['Ana', 'Bia', 'Caio']), 'ana', 'só eu');
    s = R(s, { type: 'skip' });
    expect(pecas(s).map(p => p.texto)).toEqual(['só eu', 'só eu', 'só eu', 'só eu']);
    expect(new Set(pecas(s).map(p => p.escolheu)).size).toBe(4);
  });
  it('ninguém escreveu: a rodada passa sem vencedor', () => {
    let s = R(aoTexto(), { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: null, como: 'nenhum' });
    expect(V(s, 'h').votacao!.itens).toEqual([]);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('tema');
  });
  it('só vale personagem da franquia do tema, da lista do host, no trabalho que é meu', () => {
    let s = todosEscrevem(tema(comecada(), 'digimon'));
    const p = pecas(s)[0]!;
    expect(escolher(s, p.escolheu!, p.chave, 'P1', 'pokemon')).toBe(s);
    expect(escolher(s, p.autorTexto, p.chave, 'D1', 'digimon')).toBe(s);
    s = escolher(s, p.escolheu!, p.chave, 'Zé', 'digimon');
    expect(V(s, p.escolheu!).recusa).toEqual({ fr: 'digimon', nome: 'Zé' });
    s = escolher(s, p.escolheu!, p.chave, 'D1', 'digimon');
    expect(V(s, p.escolheu!)).toMatchObject({ recusa: null, minhas: [{ chave: p.chave, personagem: { name: 'D1' } }] });
  });
  it('quem não escolhe ganha um sorteado da franquia do tema, marcado', () => {
    const s = R(todosEscrevem(tema(comecada(), 'digimon')), { type: 'skip' });
    expect(G(s).passo).toBe('desenhar');
    for (const p of pecas(s)) expect(p).toMatchObject({ sorteado: true, personagem: { fr: 'digimon' } });
  });
  it('o filtro da sala vale na escolha', () => {
    const cat = { fr: 'pokemon', facetas: [], personagens: {} } as unknown as Catalogo;
    const s = aEscolher();
    const p = pecas(s)[0]!;
    // lista do host sem o P9: não vale
    const c = ctx({ lists: { ...LISTS, pokemon: LISTS.pokemon!.filter(x => x.name !== 'P9') }, catalogos: { pokemon: cat } });
    expect(G(R(s, { type: 'tunEscolher', id: p.escolheu!, jogo: G(s).jogo, chave: p.chave, fr: 'pokemon', nome: 'P9' }, c)).recusas[p.escolheu!]).toBeTruthy();
  });
});

describe('desenho', () => {
  it('embaralha de novo: ninguém desenha o texto que escreveu nem o personagem que escolheu', () => {
    const s = aoDesenho(['Ana', 'Bia', 'Caio', 'Duda']);
    expect(new Set(pecas(s).map(p => p.desenhista)).size).toBe(5);
    for (const p of pecas(s)) { expect(p.desenhista).not.toBe(p.autorTexto); expect(p.desenhista).not.toBe(p.escolheu); }
  });
  it('com 2 jogadores, cada um desenha o próprio texto com o personagem do outro', () => {
    const s = aoDesenho(['Ana']);
    for (const p of pecas(s)) expect(p.desenhista).not.toBe(p.escolheu);
  });
  it('alguém caiu na escolha: o trabalho dele não se perde, e quem ficou com dois tem o tempo dobrado', () => {
    let s = R(aEscolher(), { type: 'online', id: 'bia', online: false });
    s = todosEscolhem(s);
    expect(G(s).passo).toBe('desenhar');
    expect(pecas(s)).toHaveLength(3);
    expect(pecas(s).every(p => p.personagem && p.desenhista && p.desenhista !== 'bia')).toBe(true);
    expect(G(s).prazo).toBe(now + 240_000);
    s = todosDesenham(s);
    expect(V(s, 'h').votacao!.itens).toHaveLength(3);
  });
  it('só o dono do trabalho manda; o tempo tem folga; sem desenho entra na votação do mesmo jeito', () => {
    let s = aoDesenho();
    const [p, q] = pecas(s) as [TunPeca, TunPeca];
    expect(desenho(s, q.desenhista!, p.chave)).toBe(s);
    s = desenho(s, p.desenhista!, p.chave);
    now += 120_000;
    expect(tunVenceu(G(s), now)).toBe(false);
    expect(R(s, { type: 'tempo' })).toBe(s);
    now += TUN_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('votar');
    const itens = V(s, 'h').votacao!.itens;
    expect(itens).toHaveLength(3);
    expect(itens.filter(f => f.desenho)).toHaveLength(1);
  });
  it('o host encerra: uns segundos pra mandar', () => {
    let s = R(aoDesenho(), { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'desenhar', encerrando: true, prazo: now + TUN_ENCERRAR_MS });
    expect(R(s, { type: 'skip' })).toBe(s);
    now += TUN_ENCERRAR_MS + TUN_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('votar');
  });
  it('sem limite de tempo, não vence nunca', () => {
    const s = aoDesenho(undefined, { tempoDesenho: 0 });
    expect(G(s).prazo).toBe(0);
    now += 1e9;
    expect(R(s, { type: 'tempo' })).toBe(s);
  });
});

describe('votação e pontos', () => {
  it('todos os trabalhos concorrem; vale votar no próprio; os pontos vão pra quem desenhou, escreveu e escolheu', () => {
    let s = aVotar();
    expect(G(s).urna).toHaveLength(3);
    const venc = pecas(s).find(p => p.chave === G(s).urna[1])!;
    s = todosVotam(s, 1);
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: venc.chave, como: 'votos' });
    expect(G(s).placar).toEqual({
      [venc.desenhista!]: 3 * TUN_PONTOS.voto + TUN_PONTOS.desenho, [venc.autorTexto]: TUN_PONTOS.texto, [venc.escolheu!]: TUN_PONTOS.personagem,
    });
  });
  it('dá pra trocar o voto; voto de outra votação ou fora da lista não vale', () => {
    let s = voto(aVotar(), 'h', 0);
    s = voto(s, 'h', 2);
    expect(V(s, 'h').votacao).toMatchObject({ mine: 2, votaram: 1, podem: 3 });
    expect(voto(s, 'h', 9)).toBe(s);
    expect(R(s, { type: 'vote', id: 'h', seq: G(s).seq + 1, idx: 0 })).toBe(s);
  });
  it('empate vai pra roleta, e o vencedor é um dos empatados', () => {
    let s = voto(voto(aVotar(), 'h', 0), 'ana', 1);
    s = R(s, { type: 'close' });
    const g = G(s);
    expect(g.como).toBe('empate');
    expect(g.giro!.among.sort()).toEqual([0, 1]);
    expect(g.urna.slice(0, 2)).toContain(g.vencedor);
    const r = V(s, 'h').votacao!.resultado!;
    expect(r.w).toBe(r.giro!.among[(r.giro!.start + r.giro!.total) % 2]);
  });
  it('personagem sorteado não dá ponto de escolha', () => {
    let s = todosDesenham(R(aEscolher(), { type: 'skip' }));
    s = todosVotam(s, 0);
    expect(Object.values(G(s).placar).reduce((a, b) => a + b, 0)).toBe(3 + TUN_PONTOS.desenho + TUN_PONTOS.texto);
  });
  it('vencedor sem desenho: só o texto e o personagem dão ponto', () => {
    let s = R(aoDesenho(), { type: 'skip' });
    now += TUN_ENCERRAR_MS + TUN_GRACA_MS;
    s = todosVotam(R(s, { type: 'tempo' }), 0);
    const p = pecas(s).find(x => x.chave === G(s).vencedor)!;
    expect(G(s).placar).toEqual({ [p.desenhista!]: 0, [p.autorTexto]: TUN_PONTOS.texto, [p.escolheu!]: TUN_PONTOS.personagem });
  });
  it('voto secreto não diz quem votou', () => {
    expect(V(todosVotam(aVotar(), 0), 'h').votacao!.resultado!.quem![0]).toHaveLength(3);
    rand = mulberry32(5);
    expect(V(todosVotam(aVotar(undefined, {}, { secret: true }), 0), 'h').votacao!.resultado!.quem).toBeNull();
  });
});

describe('rodadas e final', () => {
  it('uma rodada por jogador, cada um dono uma vez; os vencedores vão pra final; depois, o fim', () => {
    let s = comecada();
    const donos: string[] = [];
    for (let i = 1; i <= 3; i++) {
      expect(V(s, 'h')).toMatchObject({ rodada: i, total: 3 });
      donos.push(rodada(s).dono);
      s = R(rodadaInteira(s), { type: 'next' });
    }
    expect(new Set(donos).size).toBe(3);
    expect(G(s)).toMatchObject({ passo: 'votar', final: true });
    expect([...G(s).urna].sort()).toEqual(G(s).rodadas.map(r => r.vencedor).sort());
    const soma = () => Object.values(G(s).placar).reduce((a, b) => a + b, 0);
    const antes = soma();
    s = todosVotam(s, 0);
    expect(soma() - antes).toBe(3 + TUN_PONTOS.final);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    const v = V(s, 'ana');
    expect(v.campea!.chave).toBe(G(s).vencedor);
    // a galeria tem todos os trabalhos de todas as rodadas
    expect(v.galeria!.map(r => r.pecas.length)).toEqual([3, 3, 3]);
  });
  it('voltas 2: cada um é dono duas vezes, sem repetir antes de todos', () => {
    let s = comecada(['Ana'], { voltas: 2 });
    const donos: string[] = [];
    while (G(s).passo === 'tema') { donos.push(rodada(s).dono); s = R(rodadaInteira(s), { type: 'next' }); }
    expect(donos).toHaveLength(4);
    expect(new Set(donos.slice(0, 2)).size).toBe(2);
    expect(new Set(donos.slice(2)).size).toBe(2);
  });
  it('só uma rodada com vencedor: sem final', () => {
    let s = R(rodadaInteira(comecada(['Ana'])), { type: 'next' });
    s = R(R(tema(s), { type: 'skip' }), { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(V(s, 'h').campea!.chave).toBe(G(s).rodadas[0]!.vencedor);
  });
});

describe('sala: entrar, cair e sair', () => {
  it('quem entra no meio pega a próxima fase e ainda vai ser dono', () => {
    let s = R(aEscolher(), { type: 'join', id: 'caio', name: 'Caio' });
    expect(V(s, 'caio')).toMatchObject({ minhas: [], total: 4 });
    s = todosEscolhem(s);
    // 3 trabalhos e 4 pessoas: um fica assistindo o desenho, mas vota
    s = todosVotam(todosDesenham(s), 0);
    expect(G(s).passo).toBe('resultado');
    expect(Object.keys(G(s).votos)).toContain('caio');
  });
  it('quem entra na fase de texto escreve; quem cai não segura', () => {
    let s = R(aoTexto(), { type: 'join', id: 'caio', name: 'Caio' });
    for (const id of ['h', 'ana', 'caio']) s = texto(s, id);
    expect(G(s).passo).toBe('texto');
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s).passo).toBe('escolher');
  });
  it('"Sair" no meio conta como cair; o host remover tira o desenho, mas o trabalho fica', () => {
    let s = aVotar();
    s = R(s, { type: 'leave', id: 'ana' });
    expect(s.players.find(p => p.id === 'ana')!.online).toBe(false);
    s = R(s, { type: 'kick', id: 'bia' });
    const p = pecas(s).find(x => x.desenhista === null)!;
    expect(p.desenhos).toBe(0);
    expect(V(s, 'h').votacao!.itens).toHaveLength(3);
    s = voto(s, 'h', 0);
    expect(G(s).passo).toBe('resultado');
  });
  it('removido na fase de texto leva o texto', () => {
    let s = texto(aoTexto(), 'bia', 'some');
    s = R(s, { type: 'kick', id: 'bia' });
    s = todosEscrevem(s);
    expect(pecas(s).map(p => p.texto)).not.toContain('some');
  });
});

describe('visão, imagens e mensagens', () => {
  it('não entrega os autores antes do resultado', () => {
    let s = aEscolher();
    const p = pecas(s)[0]!;
    expect(V(s, p.escolheu!).minhas).toEqual([{ chave: p.chave, texto: p.texto, personagem: null, desenho: null }]);
    s = todosDesenham(todosEscolhem(s));
    expect(V(s, 'h').votacao!.itens.every(f => f.creditos === null)).toBe(true);
    expect(V(s, 'h').votacao!.itens.filter(f => f.meu)).toHaveLength(1);
    s = todosVotam(s, 0);
    const nomes = new Set(['Host', 'Ana', 'Bia']);
    for (const f of V(s, 'h').votacao!.itens) {
      expect(new Set([f.creditos!.texto, f.creditos!.personagem, f.creditos!.desenho])).toEqual(nomes);
    }
  });
  it('cada um recebe só as imagens que precisa', () => {
    let s = aoDesenho();
    const p = pecas(s)[0]!;
    s = desenho(s, p.desenhista!, p.chave);
    expect(tunImagensPara(s, p.desenhista!)).toEqual([p.chave]);
    expect(tunImagensPara(s, p.autorTexto)).toEqual([]);
    s = todosDesenham(s);
    expect([...tunImagensPara(s, 'h')].sort()).toEqual(pecas(s).map(x => x.chave).sort());
    s = R(todosVotam(s, 0), { type: 'next' });
    expect(tunImagensPara(s, 'h')).toEqual([]);
  });
  it('a visão de todas as fases passa na validação de quem recebe', () => {
    const passa = (s: RoomState) => {
      for (const p of s.players) {
        const view = JSON.parse(JSON.stringify(viewFor(s, p.id, now)));
        expect(parseHostMsg({ t: 'state', view }), G(s).passo).not.toBeNull();
      }
      return s;
    };
    let s = passa(comecada(['Ana']));
    for (let i = 0; i < 2; i++) {
      s = passa(tema(s));
      s = passa(todosEscrevem(s));
      s = passa(todosEscolhem(s));
      s = passa(todosDesenham(s));
      s = passa(R(voto(s, 'h', 0), { type: 'close' }));
      s = passa(R(s, { type: 'next' }));
    }
    s = passa(todosVotam(s, 0));
    s = passa(R(s, { type: 'next' }));
    expect(G(s).passo).toBe('fim');
  });
  it('visão quebrada é recusada', () => {
    const view = JSON.parse(JSON.stringify(viewFor(aVotar(), 'h', now)));
    view.game.votacao.mine = 50;
    expect(parseHostMsg({ t: 'state', view })).toBeNull();
    view.game.votacao = null;
    expect(parseHostMsg({ t: 'state', view })).toBeNull();
  });
  it('mensagens do jogador', () => {
    const ok = [
      { t: 'tunTema', jogo: 1, titulo: 'a', pedido: '', fr: null },
      { t: 'tunTema', jogo: 1, titulo: 'a', pedido: 'b', fr: 'lol' },
      { t: 'tunTexto', jogo: 1, rodada: 1, texto: 'a' },
      { t: 'tunEscolher', jogo: 1, chave: 'r1p1', fr: 'lol', nome: 'Ahri' },
      { t: 'tunDesenho', jogo: 1, chave: 'r1p1', data: IMG },
    ];
    for (const m of ok) expect(parseClientMsg({ ...m, extra: 1 })).toEqual(m);
    const ruins = [
      { t: 'tunTema', jogo: 1, titulo: 'a', pedido: '' },
      { t: 'tunTexto', jogo: 1, rodada: -1, texto: 'a' },
      { t: 'tunEscolher', jogo: 1, chave: 'comprida demais', fr: 'lol', nome: 'Ahri' },
      { t: 'tunDesenho', jogo: 1, chave: 'r1p1', data: 'data:image/svg+xml;base64,AAAA' },
    ];
    for (const m of ruins) expect(parseClientMsg(m)).toBeNull();
  });
});
