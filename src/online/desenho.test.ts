import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { MAX_DESENHO } from './artes';
import {
  DES_ENCERRAR_MS, DES_GRACA_MS, DES_PADRAO, DES_RODADAS, DES_TIPOS, desChaves, desPartidas, desSettings, esconderNome,
  limparChat, MAX_CHAT, rotuloTipo,
} from './desenho';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, DesenhoGame, DesenhoView, OnlineConfig, RoomState } from './types';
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
  pokemon: makeList('Poke', 12),
  digimon: makeList('Digi', 10),
});

let rand = mulberry32(3);
let now = 50_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });

/** Gerador que devolve exatamente estes valores (erro se pedir mais). */
function seqRand(values: number[]): () => number {
  let i = 0;
  return () => {
    if (i >= values.length) throw new Error('rand chamado demais');
    return values[i++] as number;
  };
}

/** reduce com o estado de entrada congelado. */
const R = (s: RoomState, a: Action, c: Ctx = ctx()) => reduce(deepFreeze(s), a, c);

const HOST = { id: 'h', name: 'Host' };
/** Sala no modo Desenho com o host + estes jogadores (id = nome em minúsculas). */
function room(names: string[] = ['Ana', 'Bia'], des: Partial<OnlineConfig['desenho']> = {}, cfg: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, ...cfg, mode: 'desenho', desenho: { ...DES_PADRAO, ...des } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names?: string[], des?: Partial<OnlineConfig['desenho']>, cfg?: Partial<OnlineConfig>, c?: Ctx) =>
  R(room(names, des, cfg), { type: 'start' }, c);
const G = (s: RoomState) => s.game as DesenhoGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as DesenhoView;
const desenha = (s: RoomState, id: string, c?: Ctx) => R(s, { type: 'desenho', id, partida: G(s).partida }, c);
const vota = (s: RoomState, id: string, chave: string) => R(s, { type: 'votoDesenho', id, partida: G(s).partida, chave });
const fala = (s: RoomState, id: string, texto: string) => R(s, { type: 'chat', id, texto });
/** chave anônima do desenho de `id` */
const chaveDe = (s: RoomState, id: string) => G(s).chaves[id] as string;

/** Todos no ar que desenham (menos o narrador) mandam o desenho. */
function todosDesenham(s: RoomState): RoomState {
  for (const p of s.players) {
    if (p.online && p.id !== G(s).narrador && G(s).passo === 'desenhar') s = desenha(s, p.id);
  }
  return s;
}
/** Leva a partida até o resultado: pula a Memória, todos desenham e o host fecha a votação. */
function completar(s: RoomState): RoomState {
  if (G(s).passo === 'olhar') s = R(s, { type: 'skip' });
  s = todosDesenham(s);
  if (G(s).passo === 'votar') s = R(s, { type: 'close' });
  expect(G(s).passo).toBe('resultado');
  return s;
}
/** A visão de cada jogador passa na validação do protocolo. */
function confere(s: RoomState) {
  for (const p of s.players) {
    expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, now) }), `visão de ${p.id}`).not.toBeNull();
  }
}

beforeEach(() => {
  rand = mulberry32(3);
  now = 50_000;
});

// ---------- testes ----------

describe('configuração', () => {
  it('padrão da sala', () => {
    expect(DEFAULT_CONFIG.desenho).toEqual({ frs: ['pokemon', 'digimon'], tipos: ['tema'], rodadas: 2, tempo: 90, olhar: 5 });
    expect(desSettings(null)).toEqual(DES_PADRAO);
    expect(desSettings(undefined).frs).not.toBe(DES_PADRAO.frs);
  });

  it('tipos na ordem da tela, sem repetir; nenhum válido vira o padrão', () => {
    expect(desSettings({ tipos: ['memoria', 'tema', 'memoria', 'xyz' as never] }).tipos).toEqual(['tema', 'memoria']);
    expect(desSettings({ tipos: ['narracao', 'memoria', 'tema'] }).tipos).toEqual(['tema', 'narracao', 'memoria']);
    expect(desSettings({ tipos: [] }).tipos).toEqual(['tema']);
    expect(desSettings({ tipos: 'tema' as never }).tipos).toEqual(['tema']);
    // Ao vivo, Telefone e Monstro também são tipos do Desenho
    expect(DES_TIPOS.map(t => t.id)).toEqual(['tema', 'narracao', 'memoria', 'aovivo', 'telefone', 'partes']);
    expect(desSettings({ tipos: ['partes', 'tema', 'aovivo'] }).tipos).toEqual(['tema', 'aovivo', 'partes']);
  });

  it('rodadas, tempo e olhar dentro dos limites; franquias sem repetir e só texto', () => {
    expect(desSettings({ rodadas: 99 }).rodadas).toBe(DES_RODADAS.max);
    expect(desSettings({ rodadas: 0 }).rodadas).toBe(DES_RODADAS.min);
    expect(desSettings({ rodadas: 2.6 }).rodadas).toBe(3);
    expect(desSettings({ rodadas: NaN }).rodadas).toBe(DES_RODADAS.def);
    expect(desSettings({ rodadas: Infinity }).rodadas).toBe(DES_RODADAS.def);
    expect(desSettings({ rodadas: '3' as never }).rodadas).toBe(DES_RODADAS.def);
    expect(desSettings({ tempo: 7 }).tempo).toBe(90);
    expect(desSettings({ tempo: 0 }).tempo).toBe(0);
    expect(desSettings({ tempo: 180 }).tempo).toBe(180);
    expect(desSettings({ olhar: 4 }).olhar).toBe(5);
    expect(desSettings({ olhar: 12 }).olhar).toBe(12);
    expect(desSettings({ frs: ['pokemon', 'pokemon', 3 as never, 'smt'] }).frs).toEqual(['pokemon', 'smt']);
    expect(desSettings({ frs: [] }).frs).toEqual([]);
  });

  it('partidas = rodadas x tipos; rótulos dos tipos', () => {
    expect(desPartidas({ rodadas: 3, tipos: ['tema', 'memoria'] })).toBe(6);
    expect(desPartidas({ rodadas: 3, tipos: [] })).toBe(3);
    expect(rotuloTipo('tema')).toBe('Tema');
    expect(rotuloTipo('narracao')).toBe('Narração');
    expect(rotuloTipo('memoria')).toBe('Memória');
  });
});

describe('começo', () => {
  it('sem franquia, lista faltando ou jogador de menos: aviso e continua no lobby', () => {
    const semFr = R(room(['Ana'], { frs: [] }), { type: 'start' });
    expect(semFr).toMatchObject({ phase: 'lobby', game: null, notice: 'Escolha pelo menos uma franquia.' });
    const semLista = R(room(['Ana']), { type: 'start' }, ctx({ lists: { pokemon: LISTS.pokemon ?? null } }));
    expect(semLista).toMatchObject({ phase: 'lobby', game: null, notice: 'Lista de Digimon ainda não carregou.' });
    const sozinho = R(room([]), { type: 'start' });
    expect(sozinho).toMatchObject({ phase: 'lobby', game: null, notice: 'O Desenho precisa de pelo menos 2 jogadores no ar.' });
    confere(sozinho);
  });

  it('abre a partida 1 desenhando, com o tempo configurado e o placar zerado', () => {
    const s = started(['Ana', 'Bia'], { tempo: 60, rodadas: 3, tipos: ['tema', 'memoria'] });
    const g = G(s);
    expect(s.phase).toBe('play');
    expect(s.notice).toBe('');
    expect(g).toMatchObject({
      partida: 1, tipo: 'tema', passo: 'desenhar', rodadas: 3, tempo: 60, prazo: now + 60_000, narrador: null,
      ordem: ['h', 'ana', 'bia'], encerrando: false, enviados: {}, ordemQuadros: [], chat: [],
      placar: { h: 0, ana: 0, bia: 0 }, historico: [],
    });
    expect(['pokemon', 'digimon']).toContain(g.alvo.fr);
    expect(LISTS[g.alvo.fr]?.map(x => x.name)).toContain(g.alvo.name);
    expect(V(s, 'ana')).toMatchObject({ partidas: 6, partida: 1, restante: 60_000, desenhistas: 3, desenho: true, souNarrador: false });
    confere(s);
  });

  it('tipo inválido na configuração vira Tema', () => {
    expect(G(started(['Ana'], { tipos: ['xyz' as never] })).tipo).toBe('tema');
  });
});

describe('Tema', () => {
  it('enquanto desenha, todos veem só o nome e a franquia; a imagem aparece na votação e no resultado', () => {
    let s = started();
    const alvo = G(s).alvo;
    for (const id of ['h', 'ana', 'bia']) {
      const v = V(s, id);
      expect(v.tema).toEqual({ name: alvo.name, fr: alvo.fr });
      expect(v.alvo).toBeNull();
      expect(JSON.stringify(viewFor(s, id, now))).not.toContain(alvo.img);
    }
    s = todosDesenham(s);
    expect(G(s).passo).toBe('votar');
    expect(V(s, 'ana').alvo).toEqual(alvo);
    expect(V(s, 'ana').tema).toEqual({ name: alvo.name, fr: alvo.fr });
    confere(s);
    s = R(s, { type: 'close' });
    expect(V(s, 'bia').alvo).toEqual(alvo);
    expect(V(s, 'bia').tema).toBeNull();
    confere(s);
  });
});

describe('Memória', () => {
  it('a imagem aparece pra todos por `olhar` segundos; o relógio do host passa pro desenho e ela some', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['memoria'], olhar: 8 });
    const g = G(s);
    expect(g).toMatchObject({ tipo: 'memoria', passo: 'olhar', prazo: now + 8000 });
    for (const id of ['h', 'ana', 'bia']) {
      expect(V(s, id)).toMatchObject({ alvo: g.alvo, tema: null, restante: 8000 });
    }
    confere(s);
    // ainda olhando: não dá pra mandar desenho
    expect(desenha(s, 'ana')).toBe(s);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 7999 }))).toBe(s);
    now += 8000;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ passo: 'desenhar', prazo: now + 90_000 });
    for (const id of ['h', 'ana', 'bia']) {
      const v = V(s, id);
      expect(v).toMatchObject({ alvo: null, tema: null, restante: 90_000 });
      expect(JSON.stringify(viewFor(s, id, now))).not.toContain(g.alvo.img);
      expect(JSON.stringify(viewFor(s, id, now))).not.toContain(`"${g.alvo.name}"`);
    }
    confere(s);
  });

  it("o host pula ('skip'): a imagem some na hora; sem limite de tempo, o desenho fica sem relógio", () => {
    let s = started(['Ana'], { tipos: ['memoria'], tempo: 0 });
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'desenhar', prazo: 0, encerrando: false });
    expect(V(s, 'ana')).toMatchObject({ alvo: null, restante: 0 });
    confere(s);
  });
});

describe('Narração', () => {
  it('o narrador vê o personagem e não desenha; os outros não veem nada dele', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'] });
    const g = G(s);
    expect(g).toMatchObject({ tipo: 'narracao', passo: 'desenhar', narrador: 'h' });
    expect(V(s, 'h')).toMatchObject({ souNarrador: true, desenho: false, alvo: g.alvo, tema: null, desenhistas: 2 });
    for (const id of ['ana', 'bia']) {
      expect(V(s, id)).toMatchObject({ souNarrador: false, desenho: true, alvo: null, tema: null, narrador: 'h' });
      const txt = JSON.stringify(viewFor(s, id, now));
      expect(txt).not.toContain(g.alvo.img);
      expect(txt).not.toContain(`"${g.alvo.name}"`);
    }
    confere(s);
    // o desenho do narrador é ignorado; os dois desenhistas fecham a fase
    expect(desenha(s, 'h')).toBe(s);
    s = desenha(s, 'ana');
    expect(G(s).passo).toBe('desenhar');
    s = desenha(s, 'bia');
    expect(G(s).passo).toBe('votar');
    expect(G(s).ordemQuadros).toHaveLength(2);
    // o narrador também vota
    expect(V(s, 'h')).toMatchObject({ possoVotar: true, podem: 3, alvo: g.alvo });
    expect(V(s, 'ana').alvo).toEqual(g.alvo);
    s = vota(s, 'h', chaveDe(s, 'ana'));
    s = vota(s, 'ana', chaveDe(s, 'ana'));
    s = vota(s, 'bia', chaveDe(s, 'bia'));
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: chaveDe(s, 'ana'), como: 'votos', placar: { h: 0, ana: 4, bia: 1 } });
    confere(s);
  });

  it('o narrador muda a cada partida, na ordem da sala', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'], rodadas: 4 });
    const narradores: (string | null)[] = [];
    for (let i = 0; i < 4; i++) {
      narradores.push(G(s).narrador);
      s = R(completar(s), { type: 'next' });
    }
    expect(narradores).toEqual(['h', 'ana', 'bia', 'h']);
    expect(G(s).passo).toBe('fim');
  });

  it('quem está fora do ar é pulado na vez de narrar', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'], rodadas: 3 });
    expect(G(s).narrador).toBe('h');
    s = completar(s);
    s = R(s, { type: 'online', id: 'ana', online: false });
    s = R(s, { type: 'next' });
    expect(G(s).narrador).toBe('bia');
    // sobrou um desenhista no ar: o desenho dele é o único
    s = desenha(s, 'h');
    expect(G(s)).toMatchObject({ passo: 'resultado', como: 'unico' });
    s = R(s, { type: 'next' });
    expect(G(s).narrador).toBe('h');
  });

  it('quem entra no meio vai pro fim da ordem dos narradores, assiste a partida e desenha a partir da próxima', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'] });
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(G(s).ordem).toEqual(['h', 'ana', 'bia', 'caio']);
    expect(G(s).placar.caio).toBe(0);
    // não desenha nem segura a partida: com os dois desenhos, a votação abre
    expect(V(s, 'caio')).toMatchObject({ desenho: false, souNarrador: false, alvo: null, desenhistas: 2 });
    expect(desenha(s, 'caio')).toBe(s);
    s = desenha(desenha(s, 'ana'), 'bia');
    expect(G(s).passo).toBe('votar');
    expect(V(s, 'caio').possoVotar).toBe(false);
  });
});

describe('os desenhos só são contados (as imagens ficam fora do estado)', () => {
  it('conta quem mandou; mandar de novo vale; partida errada ou jogador desconhecido é ignorado', () => {
    let s = started();
    expect(R(s, { type: 'desenho', id: 'ana', partida: 2 })).toBe(s);
    expect(R(s, { type: 'desenho', id: 'ze', partida: 1 })).toBe(s);
    s = desenha(s, 'ana');
    s = desenha(s, 'ana');
    expect(G(s).enviados).toEqual({ ana: 2 });
    expect(G(s).passo).toBe('desenhar');
    expect(V(s, 'h')).toMatchObject({ enviados: ['ana'], enviei: false, desenhistas: 3 });
    expect(V(s, 'ana').enviei).toBe(true);
    confere(s);
  });

  it('a imagem que viesse junto na ação não entra no estado', () => {
    const s = started();
    const data = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
    const t = R(s, { type: 'desenho', id: 'ana', partida: 1, data } as unknown as Action);
    expect(G(t).enviados).toEqual({ ana: 1 });
    expect(JSON.stringify(t)).not.toContain('data:image');
  });

  it('fecha sozinho quando todos que desenham mandaram; desChaves dá autor -> chave', () => {
    let s = started();
    s = desenha(desenha(s, 'h'), 'ana');
    expect(G(s).passo).toBe('desenhar');
    s = desenha(s, 'bia');
    const g = G(s);
    expect(g).toMatchObject({ passo: 'votar', encerrando: false });
    expect(g.ordemQuadros).toEqual(['q1', 'q2', 'q3']);
    expect(Object.keys(g.chaves).sort()).toEqual(['ana', 'bia', 'h']);
    expect(Object.values(g.chaves).sort()).toEqual(['q1', 'q2', 'q3']);
    const ch = desChaves(g);
    expect(ch).toEqual(g.chaves);
    expect(ch).not.toBe(g.chaves);
    // depois de fechar, desenho atrasado é ignorado
    expect(desenha(s, 'ana')).toBe(s);
  });
});

describe('relógio do host', () => {
  it('o tempo de desenhar acaba com uma folga pros atrasados', () => {
    let s = started(['Ana', 'Bia'], { tempo: 45 });
    s = desenha(s, 'h');
    const fim = now + 45_000;
    expect(R(s, { type: 'tempo' }, ctx({ now: fim }))).toBe(s);
    expect(R(s, { type: 'tempo' }, ctx({ now: fim + DES_GRACA_MS - 1 }))).toBe(s);
    // o desenho que chega na folga ainda conta
    s = desenha(s, 'ana', ctx({ now: fim + 1000 }));
    expect(G(s).enviados).toEqual({ h: 1, ana: 1 });
    now = fim + DES_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('votar');
    expect(G(s).ordemQuadros).toHaveLength(2);
    expect(V(s, 'ana').restante).toBe(0);
    confere(s);
  });

  it("sem limite de tempo o relógio não fecha; o 'skip' do host dá DES_ENCERRAR_MS e depois a folga", () => {
    let s = started(['Ana', 'Bia'], { tempo: 0 });
    expect(G(s).prazo).toBe(0);
    expect(V(s, 'ana').restante).toBe(0);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 10_000_000 }))).toBe(s);
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ encerrando: true, prazo: now + DES_ENCERRAR_MS, passo: 'desenhar' });
    expect(V(s, 'bia')).toMatchObject({ encerrando: true, restante: DES_ENCERRAR_MS });
    confere(s);
    expect(R(s, { type: 'skip' })).toBe(s);
    // ainda dá pra mandar
    s = desenha(desenha(s, 'h'), 'ana');
    const limite = now + DES_ENCERRAR_MS + DES_GRACA_MS;
    expect(R(s, { type: 'tempo' }, ctx({ now: limite - 1 }))).toBe(s);
    now = limite;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ passo: 'votar', encerrando: false });
    expect(R(s, { type: 'skip' })).toBe(s);
  });

  it('ninguém desenhou: resultado direto, sem vencedor', () => {
    let s = started(['Ana'], { tempo: 45 });
    now += 45_000 + DES_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: null, como: 'nenhum', giro: null, placar: { h: 0, ana: 0 } });
    expect(G(s).historico).toEqual([{ partida: 1, tipo: 'tema', alvo: G(s).alvo, autor: null, chave: null }]);
    expect(V(s, 'ana')).toMatchObject({ resultado: { vencedor: null, como: 'nenhum', giro: null }, quadros: [] });
    expect(V(s, 'ana').historico[0]?.autor).toBe('');
    confere(s);
  });

  it('um desenho só: ele vence direto (+2)', () => {
    let s = started(['Ana'], { tempo: 45 });
    s = desenha(s, 'ana');
    now += 45_000 + DES_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: 'q1', como: 'unico', placar: { h: 0, ana: 2 } });
    expect(V(s, 'h').quadros).toEqual([{ chave: 'q1', meu: false, autor: 'Ana', votos: 0, quem: [] }]);
    confere(s);
  });
});

describe('votação', () => {
  it('anônima: cada um sabe só qual é o seu; autor, votos e quem votou só no resultado', () => {
    const s = todosDesenham(started());
    for (const id of ['h', 'ana', 'bia']) {
      const v = V(s, id);
      expect(v.quadros.map(q => q.chave)).toEqual(['q1', 'q2', 'q3']);
      expect(v.quadros.filter(q => q.meu).map(q => q.chave)).toEqual([chaveDe(s, id)]);
      expect(v.quadros.every(q => q.autor === null && q.votos === null && q.quem === null)).toBe(true);
      expect(v).toMatchObject({ possoVotar: true, podem: 3, votaram: 0, meuVoto: null, enviados: [], resultado: null, restante: 0 });
    }
    confere(s);
  });

  it('vale votar no próprio e trocar o voto; voto repetido, chave inexistente ou partida errada é ignorado', () => {
    let s = todosDesenham(started());
    const [ka, kb] = [chaveDe(s, 'ana'), chaveDe(s, 'bia')];
    // chave que não existe, partida errada ou quem não está na sala: não vale
    expect(R(s, { type: 'votoDesenho', id: 'h', partida: 1, chave: 'q9' })).toBe(s);
    expect(R(s, { type: 'votoDesenho', id: 'h', partida: 2, chave: ka })).toBe(s);
    expect(R(s, { type: 'votoDesenho', id: 'ze', partida: 1, chave: ka })).toBe(s);
    s = vota(s, 'h', kb);
    s = vota(s, 'h', ka);
    expect(vota(s, 'h', ka)).toBe(s);
    expect(V(s, 'h')).toMatchObject({ meuVoto: ka, votaram: 1 });
    expect(V(s, 'ana').meuVoto).toBeNull();
    s = vota(s, 'ana', ka); // no próprio
    expect(G(s).passo).toBe('votar');
    s = vota(s, 'bia', kb); // no próprio, e fecha
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: ka, como: 'votos', giro: null });
    // 1 ponto por voto e +2 pro vencedor
    expect(G(s).placar).toEqual({ h: 0, ana: 4, bia: 1 });
    expect(G(s).historico).toEqual([{ partida: 1, tipo: 'tema', alvo: G(s).alvo, autor: 'ana', chave: ka }]);
    const v = V(s, 'bia');
    const qa = v.quadros.find(q => q.chave === ka);
    expect(qa).toMatchObject({ autor: 'Ana', votos: 2, meu: false });
    expect([...(qa?.quem ?? [])].sort()).toEqual(['Ana', 'Host']);
    expect(v.quadros.find(q => q.chave === kb)).toMatchObject({ autor: 'Bia', votos: 1, meu: true, quem: ['Bia'] });
    expect(v.resultado).toEqual({ vencedor: ka, como: 'votos', giro: null });
    expect(v.placar.map(p => [p.nome, p.pontos])).toEqual([['Ana', 4], ['Bia', 1], ['Host', 0]]);
    expect(v.historico).toEqual([{ partida: 1, tipo: 'tema', alvo: G(s).alvo, autor: 'Ana', chave: ka }]);
    expect(v).toMatchObject({ possoVotar: false, podem: 0 });
    // depois do resultado, voto não vale
    expect(vota(s, 'h', kb)).toBe(s);
    confere(s);
  });

  it('com voto secreto, o resultado não diz quem votou em quem', () => {
    let s = todosDesenham(started(['Ana', 'Bia'], {}, { secret: true }));
    s = vota(vota(vota(s, 'h', 'q1'), 'ana', 'q1'), 'bia', 'q2');
    expect(G(s).passo).toBe('resultado');
    const v = V(s, 'ana');
    expect(v.quadros.every(q => q.quem === null && q.autor !== null && q.votos !== null)).toBe(true);
    confere(s);
  });

  it('empate vai pra roleta entre os empatados (o mesmo plano pra todos)', () => {
    for (const [r, lado] of [[[0, 0, 0], 0], [[0.5, 0, 0], 1]] as const) {
      let s = todosDesenham(started());
      const [ka, kb] = [chaveDe(s, 'ana'), chaveDe(s, 'bia')];
      s = vota(vota(s, 'h', ka), 'ana', kb);
      s = R(s, { type: 'close' }, ctx({ rand: seqRand([...r]) }));
      const g = G(s);
      const among = [ka, kb].map(k => g.ordemQuadros.indexOf(k)).sort((x, y) => x - y);
      expect(g.como).toBe('empate');
      expect(g.giro).toMatchObject({ among, at: now });
      const giro = g.giro as NonNullable<DesenhoGame['giro']>;
      expect(g.vencedor).toBe(g.ordemQuadros[among[(giro.start + giro.total) % among.length] as number]);
      expect(g.vencedor).toBe(g.ordemQuadros[among[lado] as number]);
      // 1 ponto pra cada voto e +2 pro que a roleta escolheu
      const autor = Object.keys(g.chaves).find(id => g.chaves[id] === g.vencedor) as string;
      expect(g.placar[autor]).toBe(3);
      expect(g.placar.h).toBe(0);
      now += 500;
      expect(V(s, 'bia').resultado?.giro).toMatchObject({ among, age: 500 });
      confere(s);
      now = 50_000;
    }
  });

  it("'close' fecha com os votos que tem; sem nenhum voto, a roleta gira entre todos", () => {
    const desenhando = started();
    expect(R(desenhando, { type: 'close' })).toBe(desenhando); // fora da votação: nada muda
    let s = todosDesenham(desenhando);
    s = R(s, { type: 'close' }, ctx({ rand: seqRand([0, 0, 0]) }));
    expect(G(s)).toMatchObject({ passo: 'resultado', como: 'empate', vencedor: 'q1', giro: { among: [0, 1, 2] } });
    expect(Object.values(G(s).placar).sort()).toEqual([0, 0, 2]);
    expect(R(s, { type: 'close' })).toBe(s);
    confere(s);
  });
});

describe('chat', () => {
  it('limparChat: espaços viram um só, sem controle nem direção de texto, até MAX_CHAT caracteres', () => {
    expect(limparChat('  oi \n\n tudo\tbem  ')).toBe('oi tudo bem');
    expect(limparChat('a\u0000b‮c‏d⁦e')).toBe('abcde');
    expect(MAX_CHAT).toBe(200);
    expect(limparChat('x'.repeat(300))).toHaveLength(MAX_CHAT);
    expect(Array.from(limparChat('😀'.repeat(250)))).toHaveLength(MAX_CHAT);
  });

  it('mensagem só de caracteres invisíveis (largura zero, Braille vazio, preenchimento do hangul) não vai', () => {
    for (const x of ['\u200B', '\u200D', '\u2060', '\uFEFF', '\u2800', '\u3164', '\u115F\u1160', '\uFFA0']) expect(limparChat(` ${x} `)).toBe('');
    expect(limparChat('o\u200Bi\u2800 gente')).toBe('oi gente');
    const s = started();
    expect(fala(s, 'ana', '\u200B\u2800\u3164')).toBe(s);
  });

  it('mensagem de qualquer um em qualquer passo; vazia, de desconhecido ou fora do jogo é ignorada', () => {
    const lobby = room();
    expect(fala(lobby, 'ana', 'oi')).toBe(lobby);
    let s = started();
    expect(fala(s, 'ana', '   ')).toBe(s);
    expect(fala(s, 'ze', 'oi')).toBe(s);
    expect(R(s, { type: 'chat', id: 'ana', texto: 42 as never })).toBe(s);
    s = fala(s, 'ana', '  oi   gente ');
    s = fala(s, 'h', 'olá');
    expect(G(s).chat).toEqual([
      { n: 1, de: 'ana', nome: 'Ana', texto: 'oi gente', narrador: false },
      { n: 2, de: 'h', nome: 'Host', texto: 'olá', narrador: false },
    ]);
    expect(V(s, 'bia').chat).toEqual(G(s).chat);
    s = completar(s);
    s = fala(s, 'bia', 'kkk');
    expect(G(s).chat.at(-1)).toMatchObject({ n: 3, texto: 'kkk' });
    confere(s);
  });

  it('guarda só as últimas 60 mensagens, com a numeração seguindo', () => {
    let s = started();
    for (let i = 1; i <= 65; i++) s = fala(s, 'ana', `m${i}`);
    const chat = G(s).chat;
    expect(chat).toHaveLength(60);
    expect(chat[0]).toMatchObject({ n: 6, texto: 'm6' });
    expect(chat.at(-1)).toMatchObject({ n: 65, texto: 'm65' });
    expect(G(s).nChat).toBe(66);
  });

  it('na Narração, o nome some do que o narrador escreve enquanto os outros desenham (só dele)', () => {
    const lists = { pokemon: [{ name: 'Pikachu (Ash)', img: 'pika.png' }] };
    const c = () => ctx({ lists });
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'], frs: ['pokemon'] }, {}, c());
    expect(G(s)).toMatchObject({ narrador: 'h', alvo: { name: 'Pikachu (Ash)' } });
    s = R(s, { type: 'chat', id: 'h', texto: 'é o PIKACHÚ do Ash!' }, c());
    s = R(s, { type: 'chat', id: 'ana', texto: 'pikachu?' }, c());
    expect(G(s).chat).toEqual([
      { n: 1, de: 'h', nome: 'Host', texto: 'é o ••• do •••', narrador: true },
      { n: 2, de: 'ana', nome: 'Ana', texto: 'pikachu?', narrador: false },
    ]);
    expect(JSON.stringify(viewFor(s, 'bia', now))).not.toMatch(/ash/i);
    confere(s);
    // na votação todos já veem quem era: nada é escondido
    s = R(R(s, { type: 'desenho', id: 'ana', partida: 1 }, c()), { type: 'desenho', id: 'bia', partida: 1 }, c());
    expect(G(s).passo).toBe('votar');
    s = R(s, { type: 'chat', id: 'h', texto: 'era o Pikachu' }, c());
    expect(G(s).chat.at(-1)).toMatchObject({ texto: 'era o Pikachu', narrador: false });
  });

  it('no Tema e na Memória ninguém tem o nome escondido', () => {
    for (const tipo of ['tema', 'memoria'] as const) {
      let s = started(['Ana'], { tipos: [tipo] });
      const nome = G(s).alvo.name;
      s = fala(s, 'h', `desenhem ${nome}`);
      expect(G(s).chat.at(-1)).toMatchObject({ texto: `desenhem ${nome}`, narrador: false });
    }
  });
});

describe('esconderNome', () => {
  it('sem acento nem maiúscula; palavra que contém o nome também some', () => {
    expect(esconderNome('é o PIKACHÚ mesmo', 'Pikachu')).toBe('é o ••• mesmo');
    expect(esconderNome('Pikachuzinho fofo', 'Pikachu')).toBe('••• fofo');
    expect(esconderNome('um rato amarelo', 'Pikachu')).toBe('um rato amarelo');
    expect(esconderNome('é o flabebe', 'Flabébé')).toBe('é o •••');
  });

  it('cada pedaço com 3 letras ou mais; nome curto igual some; palavras vizinhas que juntas são o nome somem', () => {
    expect(esconderNome('Mr. Mime', 'Mr. Mime')).toBe('••• •••');
    expect(esconderNome('é o mrmime', 'Mr. Mime')).toBe('é o •••');
    expect(esconderNome('ho oh', 'Ho-Oh')).toBe('••• •••');
    expect(esconderNome('é o pika chu', 'Pikachu')).toBe('é o ••• •••');
    expect(esconderNome('é a Vi do LoL', 'Vi')).toBe('é a ••• do LoL');
    expect(esconderNome('é a pika', 'Pikachu')).toBe('é a •••');
    expect(esconderNome('HoOh!', 'Ho-Oh')).toBe('•••');
    expect(esconderNome('jangmo-o', 'Jangmo-o')).toBe('•••');
    expect(esconderNome('o Mu chegou', 'Mu')).toBe('o ••• chegou');
    // palavra comum com pedaço curto do nome dentro fica
    expect(esconderNome('cabelo meio azul', 'Mei')).toBe('cabelo meio azul');
    expect(esconderNome('toda semana um abraço', 'Ana')).toBe('toda semana um abraço');
    expect(esconderNome('um abraço', 'Abra')).toBe('um abraço');
    expect(esconderNome('qualquer coisa', '')).toBe('qualquer coisa');
  });

  it('nome com parênteses: cada pedaço vale', () => {
    expect(esconderNome('bomba ff vii', 'Bomb (FF VII)')).toBe('••• ff •••');
  });
});

describe('quem cai ou sai não segura a partida', () => {
  it('desenho: quem caiu sem mandar deixa de ser esperado', () => {
    let s = started();
    s = desenha(desenha(s, 'h'), 'ana');
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s).passo).toBe('votar');
    expect(G(s).ordemQuadros).toHaveLength(2);
    expect(V(s, 'h').podem).toBe(2);
    confere(s);
  });

  it('desenho: quem saiu deixa de ser esperado; os outros ainda precisam mandar', () => {
    let s = started();
    s = desenha(s, 'ana');
    s = R(s, { type: 'leave', id: 'bia' });
    expect(G(s).passo).toBe('desenhar');
    s = desenha(s, 'h');
    expect(G(s).passo).toBe('votar');
  });

  it('votação: quem caiu sem votar não segura; quem saiu com ponto continua no placar', () => {
    let s = todosDesenham(started());
    const kb = chaveDe(s, 'bia');
    s = vota(vota(s, 'h', kb), 'ana', kb);
    expect(G(s).passo).toBe('votar');
    s = R(s, { type: 'leave', id: 'bia' });
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: kb, como: 'votos' });
    expect(G(s).placar.bia).toBe(4);
    const v = V(s, 'ana');
    expect(v.placar[0]).toEqual({ id: 'bia', nome: 'Bia', pontos: 4 });
    expect(v.historico[0]?.autor).toBe('Bia');
    confere(s);
  });

  it('votação: quem cai depois de todos os outros votarem fecha a votação', () => {
    let s = todosDesenham(started());
    s = vota(vota(s, 'h', 'q1'), 'ana', 'q1');
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s)).toMatchObject({ passo: 'resultado', vencedor: 'q1' });
  });
});

describe('partidas e fim', () => {
  it('cada rodada passa por todos os tipos, na ordem da tela, com um personagem diferente por partida', () => {
    let s = started(['Ana'], { tipos: ['memoria', 'tema'], rodadas: 2 });
    expect(G(s).tipos).toEqual(['tema', 'memoria']);
    const vistos: [number, string, string][] = [];
    const nomes: string[] = [];
    for (let i = 0; i < 4; i++) {
      vistos.push([G(s).partida, G(s).tipo, G(s).passo]);
      nomes.push(G(s).alvo.name);
      confere(s);
      s = completar(s);
      confere(s);
      // 'next' só depois do resultado
      if (i < 3) {
        s = R(s, { type: 'next' });
        expect(G(s)).toMatchObject({ enviados: {}, votos: {}, ordemQuadros: [], vencedor: null, como: null, giro: null });
      }
    }
    expect(vistos).toEqual([[1, 'tema', 'desenhar'], [2, 'memoria', 'olhar'], [3, 'tema', 'desenhar'], [4, 'memoria', 'olhar']]);
    expect(new Set(nomes).size).toBe(4);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(R(s, { type: 'next' })).toBe(s);
    const v = V(s, 'ana');
    expect(v.historico.map(h => [h.partida, h.tipo, h.alvo.name])).toEqual(vistos.map(([p, t], i) => [p, t, nomes[i]]));
    expect(v.partidas).toBe(4);
    expect(v.resultado).toBeNull();
    expect(v.quadros).toEqual([]);
    confere(s);
  });

  it("'next' fora do resultado não faz nada", () => {
    const s = started();
    expect(R(s, { type: 'next' })).toBe(s);
    const votando = todosDesenham(s);
    expect(R(votando, { type: 'next' })).toBe(votando);
  });
});

describe('mensagens do jogador (protocolo)', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';

  it("'desenho': só data URL de imagem png, webp ou jpeg, até MAX_DESENHO", () => {
    expect(parseClientMsg({ t: 'desenho', partida: 1, data: PNG, extra: 1 })).toEqual({ t: 'desenho', partida: 1, data: PNG });
    expect(parseClientMsg({ t: 'desenho', partida: 0, data: 'data:image/webp;base64,UklGRg==' })).not.toBeNull();
    expect(parseClientMsg({ t: 'desenho', partida: 0, data: 'data:image/jpeg;base64,/9j/4AAQ' })).not.toBeNull();
    for (const data of [
      'data:image/svg+xml;base64,PHN2Zz4=', 'http://x.test/a.png', 'data:image/gif;base64,R0lGOD==', 'um desenho', '',
      'data:image/png;base64,', 'data:image/png;base64,abc def', `data:image/png;base64,${'A'.repeat(MAX_DESENHO)}`, 3, null,
    ]) {
      expect(parseClientMsg({ t: 'desenho', partida: 1, data }), String(data).slice(0, 40)).toBeNull();
    }
    expect(parseClientMsg({ t: 'desenho', partida: -1, data: PNG })).toBeNull();
    expect(parseClientMsg({ t: 'desenho', partida: '1', data: PNG })).toBeNull();
  });

  it("'votoDesenho': chave curta (até 8) e partida inteira", () => {
    expect(parseClientMsg({ t: 'votoDesenho', partida: 2, chave: 'q1', x: 1 })).toEqual({ t: 'votoDesenho', partida: 2, chave: 'q1' });
    expect(parseClientMsg({ t: 'votoDesenho', partida: 2, chave: 'q1234567' })).not.toBeNull();
    expect(parseClientMsg({ t: 'votoDesenho', partida: 2, chave: 'q12345678' })).toBeNull();
    expect(parseClientMsg({ t: 'votoDesenho', partida: 1.5, chave: 'q1' })).toBeNull();
    expect(parseClientMsg({ t: 'votoDesenho', partida: 1, chave: 1 })).toBeNull();
  });

  it("'chat': texto não vazio, até 600", () => {
    expect(parseClientMsg({ t: 'chat', texto: 'oi', de: 'h' })).toEqual({ t: 'chat', texto: 'oi' });
    expect(parseClientMsg({ t: 'chat', texto: 'x'.repeat(600) })).not.toBeNull();
    expect(parseClientMsg({ t: 'chat', texto: 'x'.repeat(601) })).toBeNull();
    expect(parseClientMsg({ t: 'chat', texto: '   ' })).toBeNull();
    expect(parseClientMsg({ t: 'chat', texto: 5 })).toBeNull();
  });
});

// ---------- Ao vivo, Telefone e Monstro como tipos do Desenho ----------

describe('Ao vivo, Telefone sem fio e Monstro em partes dentro do Desenho', () => {
  /** Avança a partida de dentro até o fim dela com os pulos do host. */
  function ateOFimDaSub(s: RoomState): RoomState {
    for (let i = 0; i < 40 && G(s).sub && G(s).sub!.passo !== 'fim'; i++) s = R(s, { type: 'skip' });
    // o Telefone acaba pela apresentação (o 'next' do host) e o Monstro pelo "terminei" de todos
    for (let i = 0; i < 40 && G(s).sub && G(s).sub!.passo !== 'fim'; i++) s = R(s, { type: 'next' });
    return s;
  }

  it('Desenho sem limite de tempo: o Telefone fica sem limite pra desenhar e pra escrever', () => {
    const s = started(['Ana', 'Bia'], { tipos: ['telefone'], rodadas: 1, tempo: 0 });
    expect(G(s).sub).toMatchObject({ mode: 'telefone', tempoDesenho: 0, tempoTexto: 0 });
    expect(V(s, 'ana').sub).toMatchObject({ restante: 0 });
  });

  it('as rodadas alternam os tipos; cada partida desses corre em `sub`, com canal ou lote da partida', () => {
    expect(DES_RODADAS.max).toBe(99);
    let s = started(['Ana', 'Bia'], { tipos: ['aovivo', 'telefone', 'partes'], rodadas: 1, tempo: 60 });
    expect(G(s)).toMatchObject({ partida: 1, tipo: 'aovivo', passo: 'sub' });
    expect(G(s).sub).toMatchObject({ mode: 'aovivo', base: 'd1-', rodadas: 1, tempo: 60 });
    const v = V(s, 'ana');
    expect(v.sub).toMatchObject({ mode: 'aovivo', canal: 'd1-av:1' });
    expect(parseHostMsg({ t: 'state', view: viewFor(s, 'ana', now) })).not.toBeNull();

    s = ateOFimDaSub(s);
    expect(G(s).sub?.passo).toBe('fim');
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ partida: 2, tipo: 'telefone', passo: 'sub' });
    expect(G(s).sub).toMatchObject({ mode: 'telefone', lote: 2 });
    expect(G(s).sub).toMatchObject({ tempoDesenho: 60, tempoTexto: 30 }); // com tempo, o de escrever é o do Telefone
    expect(V(s, 'bia').sub).toMatchObject({ mode: 'telefone', lote: 2 });

    // o Telefone: cada um manda o texto/desenho da etapa até a apresentação, e o host mostra até o fim
    // 3 jogadores = 3 etapas (desenho, texto, desenho)
    for (let k = 0; k < 3; k++) {
      for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'telefone', id, etapa: k, texto: k % 2 ? 'um bicho' : '', desenho: k % 2 === 0 });
    }
    s = ateOFimDaSub(s);
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ partida: 3, tipo: 'partes', passo: 'sub' });
    expect(G(s).sub).toMatchObject({ mode: 'partes', base: 'd3-' });
    expect(V(s, 'ana').sub).toMatchObject({ mode: 'partes', canal: 'd3-pt:1' });
    for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'pronto', id, rodada: 1, pronto: true });
    s = ateOFimDaSub(s);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).historico.map(h => h.tipo)).toEqual(['aovivo', 'telefone', 'partes']);
    expect(parseHostMsg({ t: 'state', view: viewFor(s, 'bia', now) })).not.toBeNull();
  });

  it('do 2º jogo da sala em diante, o canal dos quadros leva o nº do jogo (quem estava fora no lobby não mistura)', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['aovivo', 'partes'], rodadas: 1 });
    expect(s.jogos).toBe(1);
    expect(V(s, 'ana').sub).toMatchObject({ mode: 'aovivo', canal: 'd1-av:1' });
    s = R(R(s, { type: 'lobby' }), { type: 'start' });
    expect(s.jogos).toBe(2);
    expect(G(s).sub).toMatchObject({ mode: 'aovivo', base: 'j2-d1-' });
    expect(V(s, 'ana').sub).toMatchObject({ mode: 'aovivo', canal: 'j2-d1-av:1' });
    s = ateOFimDaSub(s);
    s = R(s, { type: 'next' });
    expect(V(s, 'ana').sub).toMatchObject({ mode: 'partes', canal: 'j2-d2-pt:1' });
    expect(parseHostMsg({ t: 'state', view: viewFor(s, 'ana', now) })).not.toBeNull();
    // aviso no lobby (não começou) não conta jogo
    const sem = R(R(R(s, { type: 'lobby' }), { type: 'config', patch: { desenho: { ...DES_PADRAO, frs: [] } } }), { type: 'start' });
    expect(sem.game).toBeNull();
    expect(sem.jogos).toBe(2);
  });

  it('Ao vivo de dentro: o chute certo vale pontos no placar do Desenho', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['aovivo'], rodadas: 1 });
    const sub = G(s).sub!;
    if (sub.mode !== 'aovivo') throw new Error('era pra ser Ao vivo');
    const quem = ['h', 'ana', 'bia'].find(id => id !== sub.desenhista) as string;
    s = R(s, { type: 'palpite', id: quem, turno: sub.turno, texto: sub.alvo.name });
    expect(G(s).placar[quem]).toBe(10);
    expect(G(s).placar[sub.desenhista]).toBe(2);
    expect(V(s, quem).placar.find(p => p.id === quem)?.pontos).toBe(10);
  });

  it('partida que não consegue começar (Telefone com um só no ar) passa como "ninguém desenhou"', () => {
    let s = room(['Ana'], { tipos: ['tema', 'telefone'], rodadas: 1 });
    s = R(s, { type: 'start' });
    expect(G(s).tipo).toBe('tema');
    s = R(s, { type: 'online', id: 'ana', online: false });
    s = R(s, { type: 'skip' });
    s = R(s, { type: 'tempo' }, ctx({ now: now + 600_000 }));
    if (G(s).passo === 'votar') s = R(s, { type: 'close' });
    expect(G(s).passo).toBe('resultado');
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ partida: 2, tipo: 'telefone', passo: 'resultado', como: 'nenhum', sub: null });
  });
});

describe('caça de bugs: quem sai, entra, volta e o fim do tempo', () => {
  it('quem foi expulso não concorre: antes da votação o desenho sai; durante, sai o desenho e os votos dele', () => {
    let s = started(['Ana', 'Bia', 'Cris']);
    s = desenha(desenha(s, 'ana'), 'bia');
    s = R(s, { type: 'kick', id: 'bia' });
    s = desenha(desenha(s, 'h'), 'cris');
    expect(G(s).passo).toBe('votar');
    expect(Object.keys(G(s).chaves).sort()).toEqual(['ana', 'cris', 'h']);
    // durante a votação: a Cris vota e é expulsa; o desenho e o voto dela saem
    s = vota(s, 'cris', chaveDe(s, 'ana'));
    s = R(s, { type: 'kick', id: 'cris' });
    expect(G(s).ordemQuadros).not.toContain(chaveDe(s, 'cris'));
    expect(G(s).votos).toEqual({});
    expect(G(s).ordemQuadros).toHaveLength(2);
  });

  it('sobrando um desenho depois de expulsar, o resultado sai direto', () => {
    let s = started(['Ana']);
    s = desenha(desenha(s, 'h'), 'ana');
    expect(G(s).passo).toBe('votar');
    s = R(s, { type: 'kick', id: 'ana' });
    expect(G(s)).toMatchObject({ passo: 'resultado', como: 'unico', vencedor: chaveDe(s, 'h') });
  });

  it('"Sair" no meio do Desenho tira do ar sem tirar da sala: volta com o mesmo lugar e os pontos', () => {
    let s = started(['Ana', 'Bia']);
    s = R(s, { type: 'leave', id: 'bia' });
    expect(s.players.find(p => p.id === 'bia')).toMatchObject({ online: false });
    // ela não segura a partida
    s = desenha(desenha(s, 'h'), 'ana');
    expect(G(s).passo).toBe('votar');
    // volta com o mesmo apelido (outro aparelho): o mesmo id
    s = R(s, { type: 'join', id: 'outro', name: 'Bia' });
    expect(s.players.filter(p => p.name === 'Bia')).toHaveLength(1);
    expect(s.players.find(p => p.id === 'bia')).toMatchObject({ online: true });
    expect(V(s, 'bia').possoVotar).toBe(true);
  });

  it('expulsar continua tirando da sala', () => {
    let s = started(['Ana', 'Bia']);
    s = R(s, { type: 'kick', id: 'bia' });
    expect(s.players.some(p => p.id === 'bia')).toBe(false);
  });

  it('narração: quem entra depois de a ordem dar a volta não faz ninguém narrar duas vezes seguidas', () => {
    let s = started(['Ana'], { tipos: ['narracao'], rodadas: 9 });
    const narradores: string[] = [];
    for (let i = 0; i < 4; i++) {
      narradores.push(G(s).narrador as string);
      s = completar(s);
      s = R(s, { type: 'next' });
    }
    s = R(s, { type: 'join', id: 'bia', name: 'Bia' });
    for (let i = 0; i < 3; i++) {
      narradores.push(G(s).narrador as string);
      s = completar(s);
      s = R(s, { type: 'next' });
    }
    for (let i = 1; i < narradores.length; i++) expect(narradores[i]).not.toBe(narradores[i - 1]);
    expect(narradores).toContain('bia');
  });

  it('"Mandaram X de Y" conta só quem desenha e está no ar', () => {
    let s = started(['Ana', 'Bia']);
    s = desenha(s, 'ana');
    s = R(s, { type: 'online', id: 'ana', online: false });
    s = desenha(s, 'h');
    expect(V(s, 'h')).toMatchObject({ passo: 'desenhar', enviados: ['h'], desenhistas: 2 });
  });

  it('com tempo: "Encerrar" depois do fim do tempo não empurra o prazo; antes, não passa do prazo', () => {
    let s = started(['Ana'], { tempo: 60 });
    const prazo = G(s).prazo;
    expect(R(s, { type: 'skip' }, ctx({ now: prazo }))).toBe(s);
    s = R(s, { type: 'skip' }, ctx({ now: prazo - 1000 }));
    expect(G(s).prazo).toBe(prazo);
    expect(G(s).encerrando).toBe(true);
  });

  it('o narrador que saiu da sala aparece pelo apelido, e a visão diz que ele não está no ar', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'] });
    const narrador = G(s).narrador as string;
    const nome = s.players.find(p => p.id === narrador)!.name;
    const outro = s.players.find(p => p.id !== narrador && !p.host)!.id;
    s = R(s, { type: 'online', id: narrador, online: false });
    expect(V(s, outro)).toMatchObject({ narradorNome: nome, narradorNoAr: false });
  });
});
