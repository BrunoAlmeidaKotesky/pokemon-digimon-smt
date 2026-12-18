import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import {
  CAM_CORES, CAM_DUAS_ATE, CAM_ENCERRAR_MS, CAM_GRACA_MS, CAM_IDEIAS, CAM_MAO, CAM_MAX_DESENHOS, CAM_MAX_FRASES, CAM_PADRAO, CAM_PONTOS,
  CAM_RODADAS, CAM_TROCAS, MAX_FRASE, camDuelo, camImagensPara, camSettings, ehChaveCam, limparFrase,
} from './camiseta';
import { tirarBranco } from '../modes/online/Estampa';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, CamDuelo, CamisetaGame, CamisetaView, Ctx, OnlineConfig, RoomState } from './types';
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

let rand = mulberry32(5);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });

/** reduce com o estado de entrada congelado. */
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(deepFreeze(s), a, c);

const HOST = { id: 'h', name: 'Host' };
/** Sala da Camiseta com o host + estes jogadores (id = nome em minúsculas). */
function room(names: string[] = ['Ana', 'Bia'], cam: Partial<OnlineConfig['camiseta']> = {}, cfg: Partial<OnlineConfig> = {}): RoomState {
  let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, ...cfg, mode: 'camiseta', camiseta: { ...CAM_PADRAO, ...cam } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names?: string[], cam?: Partial<OnlineConfig['camiseta']>, cfg?: Partial<OnlineConfig>) =>
  R(room(names, cam, cfg), { type: 'start' });

const G = (s: RoomState) => s.game as CamisetaGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as CamisetaView;
const D = (s: RoomState) => camDuelo(G(s)) as CamDuelo;
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);

/** Cada um guarda `n` desenhos; com `terminar`, todos dizem que terminaram (a fase fecha). */
function desenhar(s: RoomState, por: Record<string, number>, terminar = true): RoomState {
  for (const [id, n] of Object.entries(por)) for (let i = 0; i < n; i++) s = R(s, { type: 'camDesenho', id, rodada: G(s).rodada });
  if (terminar) for (const id of noAr(s)) if (G(s).passo === 'desenhar') s = R(s, { type: 'camPronto', id, rodada: G(s).rodada, passo: 'desenhar', pronto: true });
  return s;
}
/** Cada um escreve as frases dele; com `terminar`, todos terminam. */
function escrever(s: RoomState, por: Record<string, string[]>, terminar = true): RoomState {
  for (const [id, fs] of Object.entries(por)) for (const texto of fs) s = R(s, { type: 'camFrase', id, rodada: G(s).rodada, texto });
  if (terminar) for (const id of noAr(s)) if (G(s).passo === 'escrever') s = R(s, { type: 'camPronto', id, rodada: G(s).rodada, passo: 'escrever', pronto: true });
  return s;
}
/** Estampa com o primeiro desenho e a primeira frase da mistura de `id`. */
function estampar(s: RoomState, id: string, cor = 'azul', pos: 'cima' | 'baixo' = 'baixo'): RoomState {
  const m = G(s).maos[id]!;
  return R(s, { type: 'camMontar', id, rodada: G(s).rodada, desenho: m.desenhos[0]!, frase: m.frases[0]!, cor, pos });
}
/** Todo mundo no ar monta o que dá, até a montagem fechar. */
function montarTodos(s: RoomState): RoomState {
  for (let guarda = 0; G(s).passo === 'montar' && guarda < 100; guarda++) {
    const id = noAr(s).find(x => { const m = G(s).maos[x]; return !!m && m.desenhos.length > 0 && m.frases.length > 0; });
    if (!id) break;
    s = estampar(s, id);
  }
  return s;
}
/** O desafio da vez inteiro: em cada duelo, todo mundo no ar vota no lado que `escolha` diz; o host segue. */
function desafio(s: RoomState, escolha: (i: number) => 0 | 1 = () => 0): RoomState {
  for (let i = 0; (G(s).passo === 'duelo' || G(s).passo === 'final') && i < 100; i++) {
    const d = D(s);
    if (!d.w) for (const id of noAr(s)) if (!D(s).w) s = R(s, { type: 'vote', id, seq: D(s).seq, idx: escolha(i) });
    s = R(s, { type: 'next' });
  }
  return s;
}
const FRASES = (p: string, n = 2) => Array.from({ length: n }, (_, i) => `${p} frase ${i + 1}`);
/** Uma rodada até a montagem: cada um desenha `nd` e escreve `nf` frases. */
function ateMontar(s: RoomState, nd = 2, nf = 2): RoomState {
  const ids = G(s).participantes.filter(id => noAr(s).includes(id));
  s = desenhar(s, Object.fromEntries(ids.map(id => [id, nd])));
  return escrever(s, Object.fromEntries(ids.map(id => [id, FRASES(id, nf)])));
}

/** A visão de cada jogador passa na validação do protocolo. */
function confereProtocolo(s: RoomState) {
  for (const p of s.players) {
    expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, now) }), `visão de ${p.id} no passo ${G(s).passo}`).not.toBeNull();
  }
}
const autorDesenho = (g: CamisetaGame, id: string) => g.desenhos.find(d => d.id === id)?.autor;
const autorFrase = (g: CamisetaGame, id: string) => g.frases.find(f => f.id === id)?.autor;

beforeEach(() => {
  rand = mulberry32(5);
  now = 10_000;
});

// ---------- testes ----------

describe('configuração', () => {
  it('camSettings: padrão, limites, tempos da lista e filtro limpo', () => {
    expect(DEFAULT_CONFIG.camiseta).toEqual(CAM_PADRAO);
    expect(camSettings(null)).toEqual(CAM_PADRAO);
    expect(camSettings({ frs: ['pokemon', 'pokemon', 3 as never, 'smt'], rodadas: 99, tempoDesenho: 7, tempoFrase: 0, tempoMontar: 90 })).toEqual({
      frs: ['pokemon', 'smt'], rodadas: CAM_RODADAS.max, tempoDesenho: CAM_PADRAO.tempoDesenho, tempoFrase: 0, tempoMontar: 90,
    });
    expect(camSettings({ rodadas: 0 }).rodadas).toBe(CAM_RODADAS.min);
    expect(camSettings({ rodadas: NaN }).rodadas).toBe(CAM_RODADAS.def);
    expect(camSettings({ frs: 'pokemon' as never }).frs).toEqual(CAM_PADRAO.frs);
    expect(camSettings({ filtros: { pokemon: { geracao: ['I'] } } }).filtros).toEqual({ pokemon: { geracao: ['I'] } });
    expect('filtros' in camSettings({ filtros: {} })).toBe(false);
  });

  it('limparFrase: como o texto livre dos outros modos, até MAX_FRASE', () => {
    expect(limparFrase('  Eu   amo\tsegunda  ')).toBe('Eu amo segunda');
    expect(limparFrase('a​b⠀')).toBe('ab');
    expect(limparFrase('​ㅤ')).toBe('');
    expect(Array.from(limparFrase('🐉'.repeat(100)))).toHaveLength(MAX_FRASE);
    expect(ehChaveCam('d12')).toBe(true);
    expect(ehChaveCam('q1')).toBe(false);
  });
});

describe('começo e fases de criar', () => {
  it('precisa de 3 jogadores no ar, de franquia e das listas', () => {
    expect(started(['Ana']).notice).toBe('A Camiseta precisa de pelo menos 3 jogadores no ar.');
    expect(started(['Ana']).game).toBeNull();
    expect(started(['Ana', 'Bia'], { frs: [] }).notice).toBe('Escolha pelo menos uma franquia.');
    const s = R(room(['Ana', 'Bia'], { frs: ['pokemon', 'smt'] }), { type: 'start' });
    expect(s.notice).toBe('Lista de SMT ainda não carregou.');
  });

  it('começa desenhando, com ideias só de cada um (personagens sorteados das franquias)', () => {
    const s = started(['Ana', 'Bia']);
    const g = G(s);
    expect(g.passo).toBe('desenhar');
    expect(g.participantes).toEqual(['h', 'ana', 'bia']);
    expect(g.prazo).toBe(now + CAM_PADRAO.tempoDesenho * 1000);
    for (const id of g.participantes) {
      const ideias = g.ideias[id]!;
      expect(ideias.desenho).toHaveLength(CAM_IDEIAS);
      expect(ideias.frase).toHaveLength(CAM_IDEIAS);
      for (const x of ideias.desenho) expect(x.texto.startsWith(x.alvo!.name + ' ')).toBe(true);
      for (const x of ideias.frase) if (x.alvo) expect(x.texto).toContain(x.alvo.name);
    }
    const va = V(s, 'ana');
    expect(va.ideias).toEqual(g.ideias.ana);
    // as ideias dos outros não vão pra mim
    const txt = JSON.stringify(viewFor(s, 'ana', now));
    for (const x of g.ideias.bia!.desenho) expect(txt).not.toContain(x.texto);
    confereProtocolo(s);
  });

  it('desenhar: guarda quantos quiser até o máximo; "terminei" de todos fecha a fase', () => {
    let s = started(['Ana', 'Bia']);
    for (let i = 0; i < CAM_MAX_DESENHOS + 2; i++) s = R(s, { type: 'camDesenho', id: 'ana', rodada: 1 });
    expect(G(s).desenhos.filter(d => d.autor === 'ana')).toHaveLength(CAM_MAX_DESENHOS);
    expect(V(s, 'ana').meusDesenhos).toBe(CAM_MAX_DESENHOS);
    expect(G(s).desenhos.map(d => d.id)).toEqual(Array.from({ length: CAM_MAX_DESENHOS }, (_, i) => `d${i + 1}`));
    // rodada errada, frase na fase de desenhar, terminei de outra fase: não valem
    expect(R(s, { type: 'camDesenho', id: 'bia', rodada: 2 })).toBe(s);
    expect(R(s, { type: 'camFrase', id: 'bia', rodada: 1, texto: 'oi' })).toBe(s);
    expect(R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'escrever', pronto: true })).toBe(s);
    s = R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'desenhar', pronto: true });
    expect(R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'desenhar', pronto: true })).toBe(s);
    s = R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'desenhar', pronto: true });
    expect(V(s, 'h').prontos).toEqual(['ana', 'bia']);
    expect(V(s, 'h').feitos).toBe(2);
    // voltar a mexer
    s = R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'desenhar', pronto: false });
    expect(V(s, 'h').prontos).toEqual(['ana']);
    s = R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'desenhar', pronto: true });
    s = R(s, { type: 'camPronto', id: 'h', rodada: 1, passo: 'desenhar', pronto: true });
    expect(G(s).passo).toBe('escrever');
    expect(G(s).prontos).toEqual([]);
    expect(G(s).prazo).toBe(now + CAM_PADRAO.tempoFrase * 1000);
    expect(R(s, { type: 'camDesenho', id: 'ana', rodada: 1 })).toBe(s);
  });

  it('escrever: frase limpa, repetida e vazia não entram, até o máximo', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = R(s, { type: 'camFrase', id: 'ana', rodada: 1, texto: '  Bom   dia ' });
    expect(R(s, { type: 'camFrase', id: 'ana', rodada: 1, texto: 'Bom dia' })).toBe(s);
    expect(R(s, { type: 'camFrase', id: 'ana', rodada: 1, texto: '​ ' })).toBe(s);
    for (let i = 0; i < CAM_MAX_FRASES + 2; i++) s = R(s, { type: 'camFrase', id: 'bia', rodada: 1, texto: `frase ${i}` });
    expect(V(s, 'ana').minhasFrases).toEqual(['Bom dia']);
    expect(V(s, 'bia').minhasFrases).toHaveLength(CAM_MAX_FRASES);
    expect(G(s).frases[0]).toMatchObject({ id: 'f1', autor: 'ana', texto: 'Bom dia', rodada: 1 });
  });

  it('o tempo acaba com folga pros envios do último segundo; o host encerra com aviso', () => {
    let s = started(['Ana', 'Bia']);
    const prazo = G(s).prazo;
    now = prazo + CAM_GRACA_MS - 1;
    expect(R(s, { type: 'tempo' })).toBe(s);
    // na folga ainda vale guardar desenho
    s = R(s, { type: 'camDesenho', id: 'ana', rodada: 1 });
    expect(G(s).desenhos).toHaveLength(1);
    now = prazo + CAM_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('escrever');
    s = R(s, { type: 'camFrase', id: 'bia', rodada: 1, texto: 'oi' });
    // o host encerra a escrita: 3 s de aviso, depois a folga
    s = R(s, { type: 'skip' });
    expect(G(s).encerrando).toBe(true);
    expect(G(s).prazo).toBe(now + CAM_ENCERRAR_MS);
    expect(V(s, 'ana').relogio).toBe(true);
    expect(R(s, { type: 'skip' })).toBe(s);
    now += CAM_ENCERRAR_MS + CAM_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('montar');
  });

  it('sem limite de tempo: o relógio não fecha; só o "terminei" de todos ou o host', () => {
    let s = started(['Ana', 'Bia'], { tempoDesenho: 0 });
    expect(G(s).prazo).toBe(0);
    expect(V(s, 'ana').relogio).toBe(false);
    now += 3_600_000;
    expect(R(s, { type: 'tempo' })).toBe(s);
    s = R(s, { type: 'skip' });
    expect(G(s).prazo).toBe(now + CAM_ENCERRAR_MS);
    now += CAM_ENCERRAR_MS + CAM_GRACA_MS;
    expect(G(R(s, { type: 'tempo' })).passo).toBe('escrever');
  });
});

describe('mistura e montagem', () => {
  it('cada um recebe uma mistura dos outros (sem os próprios quando dá); com até 4 jogadores, monta 2', () => {
    const s = ateMontar(started(['Ana', 'Bia', 'Caio']));
    const g = G(s);
    expect(g.passo).toBe('montar');
    expect(g.porJogador).toBe(2);
    for (const id of ['h', 'ana', 'bia', 'caio']) {
      const m = g.maos[id]!;
      expect(m.desenhos).toHaveLength(CAM_MAO);
      expect(m.frases).toHaveLength(CAM_MAO);
      for (const k of m.desenhos) expect(autorDesenho(g, k)).not.toBe(id);
      for (const k of m.frases) expect(autorFrase(g, k)).not.toBe(id);
      // a visão traz a mistura (as frases com o texto), sem dizer de quem é
      const v = V(s, id);
      expect(v.mao!.desenhos).toEqual(m.desenhos);
      expect(v.mao!.frases.map(f => f.id)).toEqual(m.frases);
      expect(JSON.stringify(v.mao)).not.toMatch(/"autor"/);
    }
    confereProtocolo(s);
  });

  it('com material sobrando, as misturas não repetem entre os jogadores', () => {
    const s = ateMontar(started(['Ana', 'Bia', 'Caio', 'Duda']), 4, 4);
    const g = G(s);
    expect(g.porJogador).toBe(1);
    const todos = Object.values(g.maos).flatMap(m => [...m.desenhos, ...m.frases]);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('sem nada dos outros, entra o próprio', () => {
    // só a Ana desenhou: a mistura dela tem o desenho dela; a dos outros também
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = escrever(s, { h: FRASES('h'), ana: FRASES('ana'), bia: FRASES('bia') });
    const g = G(s);
    for (const id of ['h', 'ana', 'bia']) expect(g.maos[id]!.desenhos).toEqual(['d1']);
    expect(g.maos.ana!.frases.every(k => autorFrase(g, k) !== 'ana')).toBe(true);
  });

  it('outra mistura: evita a de antes quando dá, até CAM_TROCAS, e clique repetido não troca duas vezes', () => {
    let s = ateMontar(started(['Ana', 'Bia', 'Caio']), 3, 3);
    const antes = G(s).maos.ana!;
    s = R(s, { type: 'camMistura', id: 'ana', rodada: 1, troca: 0 });
    const depois = G(s).maos.ana!;
    expect(depois.trocas).toBe(1);
    expect(depois.desenhos.some(k => !antes.desenhos.includes(k))).toBe(true);
    expect(depois.desenhos.filter(k => antes.desenhos.includes(k)).length).toBeLessThan(CAM_MAO);
    for (const k of depois.desenhos) expect(autorDesenho(G(s), k)).not.toBe('ana');
    // o mesmo clique de novo (troca 0) não vale
    expect(R(s, { type: 'camMistura', id: 'ana', rodada: 1, troca: 0 })).toBe(s);
    for (let i = 1; i < CAM_TROCAS; i++) s = R(s, { type: 'camMistura', id: 'ana', rodada: 1, troca: i });
    expect(G(s).maos.ana!.trocas).toBe(CAM_TROCAS);
    expect(R(s, { type: 'camMistura', id: 'ana', rodada: 1, troca: CAM_TROCAS })).toBe(s);
    expect(V(s, 'ana').mao!.trocas).toBe(CAM_TROCAS);
  });

  it('outra mistura não vale quando não tem nada fora da atual', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = escrever(s, { ana: ['só uma'] });
    expect(V(s, 'bia').mao!.outra).toBe(false);
    expect(R(s, { type: 'camMistura', id: 'bia', rodada: 1, troca: 0 })).toBe(s);
  });

  it('estampar: só o que está na mistura, com cor e posição válidas; o usado sai das misturas dos outros', () => {
    let s = ateMontar(started(['Ana', 'Bia', 'Caio']));
    const m = G(s).maos.ana!;
    const outro = G(s).desenhos.find(d => !m.desenhos.includes(d.id))!.id;
    const base = { type: 'camMontar', id: 'ana', rodada: 1, desenho: m.desenhos[0]!, frase: m.frases[0]!, cor: 'azul', pos: 'baixo' } as const;
    expect(R(s, { ...base, desenho: outro })).toBe(s);
    expect(R(s, { ...base, cor: 'dourada' })).toBe(s);
    expect(R(s, { ...base, pos: 'meio' as never })).toBe(s);
    expect(R(s, { ...base, rodada: 2 })).toBe(s);
    s = R(s, { ...base, pos: 'cima' });
    const g = G(s);
    expect(g.camisas).toEqual([{ id: 'c1', rodada: 1, montou: 'ana', desenho: base.desenho, frase: base.frase, cor: 'azul', pos: 'cima' }]);
    expect(g.usados).toEqual([base.desenho, base.frase]);
    for (const [id, x] of Object.entries(g.maos)) {
      expect(x.desenhos, id).not.toContain(base.desenho);
      expect(x.frases, id).not.toContain(base.frase);
      // quem perdeu um item ganhou outro (sobra material)
      expect(x.desenhos).toHaveLength(CAM_MAO);
    }
    // a Ana ganhou outra mistura pra 2ª camiseta
    expect(g.feitas.ana).toBe(1);
    expect(V(s, 'ana').minhas).toHaveLength(1);
    expect(V(s, 'ana').minhas[0]).toMatchObject({ id: 'c1', minha: true, creditos: null });
    s = estampar(s, 'ana');
    expect(V(s, 'ana').mao).toBeNull();
    expect(V(s, 'ana').prontos).toContain('ana');
    expect(R(s, { ...base, desenho: G(s).maos.bia!.desenhos[0]!, frase: G(s).maos.bia!.frases[0]! })).toBe(s);
    s = montarTodos(s);
    expect(G(s).passo).toBe('duelo');
    expect(G(s).camisas).toHaveLength(8);
    expect(new Set(G(s).usados).size).toBe(16);
  });

  it('com 5 ou mais, cada um monta 1; acabando o material, quem ficou sem termina', () => {
    let s = ateMontar(started(['Ana', 'Bia', 'Caio', 'Duda']), 1, 1);
    expect(5).toBeGreaterThan(CAM_DUAS_ATE);
    expect(G(s).porJogador).toBe(1);
    s = montarTodos(s);
    expect(G(s).camisas).toHaveLength(5);
    // 3 jogadores, 1 desenho só: uma camiseta e os outros sem material
    s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = escrever(s, { h: FRASES('h'), ana: FRASES('ana'), bia: FRASES('bia') });
    s = estampar(s, 'bia');
    expect(G(s).camisas).toHaveLength(1);
    // ninguém mais tem desenho: a montagem fecha sozinha; com 1 camiseta só, ela já é a campeã da rodada
    expect(G(s).passo).toBe('resultado');
    expect(G(s).campeas).toEqual([{ rodada: 1, desafio: 'c1', sequencia: null, seguidas: 0 }]);
  });

  it('o que não foi estampado volta nas misturas da rodada seguinte', () => {
    let s = ateMontar(started(['Ana', 'Bia'], { rodadas: 2 }), 4, 4);
    s = montarTodos(s);
    const sobra = G(s).desenhos.filter(d => !G(s).usados.includes(d.id)).map(d => d.id);
    expect(sobra.length).toBeGreaterThan(0);
    s = desafio(s);
    s = R(s, { type: 'next' });
    expect(G(s).rodada).toBe(2);
    // rodada 2: ninguém desenha nada novo; as misturas saem da sobra da 1ª
    s = desenhar(s, {});
    s = escrever(s, {});
    const nasMaos = Object.values(G(s).maos).flatMap(m => m.desenhos);
    expect(nasMaos.length).toBeGreaterThan(0);
    for (const k of nasMaos) expect(sobra).toContain(k);
  });
});

describe('desafio, final e pontos', () => {
  /** Sala com 3 jogadores na montagem pronta pro desafio (6 camisetas). */
  function prontoPraDesafio(cam: Partial<OnlineConfig['camiseta']> = { rodadas: 1 }, cfg: Partial<OnlineConfig> = {}) {
    return montarTodos(ateMontar(started(['Ana', 'Bia'], cam, cfg)));
  }

  it('quem vence fica e enfrenta a próxima; todo mundo vota, inclusive quem montou; anônimo na rodada', () => {
    let s = prontoPraDesafio();
    const fila = G(s).fila;
    expect(fila).toHaveLength(6);
    expect(new Set(fila)).toEqual(new Set(G(s).camisas.map(c => c.id)));
    expect(D(s)).toMatchObject({ a: fila[0], b: fila[1], w: null });
    const v = V(s, 'ana').duelo!;
    expect(v.titulo).toBe('Duelo 1 de 5');
    expect(v.camisas.map(c => c.creditos)).toEqual([null, null]);
    expect(v.faltam).toBe(4);
    expect(v.podem).toBe(3);
    confereProtocolo(s);
    // a desafiante vence o 1º, a que defende vence os outros
    const lados = [1, 0, 0, 1, 0] as const;
    const vencedoras: string[] = [];
    for (let i = 0; i < 5; i++) {
      const d = D(s);
      if (i > 0) {
        expect(d.a).toBe(vencedoras[i - 1]);
        expect(d.b).toBe(fila[i + 1]);
      }
      for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'vote', id, seq: D(s).seq, idx: lados[i]! });
      expect(D(s).como).toBe('votos');
      vencedoras.push(D(s).w!);
      if (i === 0) expect(V(s, 'bia').duelo!.resultado).toMatchObject({ w: 1, votos: [0, 3], quem: [[], ['Host', 'Ana', 'Bia']] });
      confereProtocolo(s);
      s = R(s, { type: 'next' });
    }
    // seguidas: a desafiante do 1º venceu 3 (1º, 2º e 3º duelos); a do 4º venceu o 4º e o 5º e é a última de pé
    expect(G(s).passo).toBe('resultado');
    expect(G(s).campeas).toEqual([{ rodada: 1, desafio: vencedoras[4], sequencia: vencedoras[0], seguidas: 3 }]);
    const vr = V(s, 'ana');
    expect(vr.campeas[0]!.desafio!.creditos).not.toBeNull();
    expect(vr.galeria).toHaveLength(6);
    expect(vr.galeria.find(c => c.id === vencedoras[0])!.vitorias).toBe(3);
    confereProtocolo(s);
  });

  it('empate vai pra roleta; o host fecha com os votos que tem; só gira a roleta com ela ligada', () => {
    let s = prontoPraDesafio();
    s = R(s, { type: 'vote', id: 'ana', seq: D(s).seq, idx: 0 });
    s = R(s, { type: 'vote', id: 'bia', seq: D(s).seq, idx: 1 });
    // voto atrasado (seq errado) e lado inválido não valem
    expect(R(s, { type: 'vote', id: 'h', seq: D(s).seq + 99, idx: 0 })).toBe(s);
    expect(R(s, { type: 'vote', id: 'h', seq: D(s).seq, idx: 2 })).toBe(s);
    expect(R(s, { type: 'spin' })).toBe(s);
    s = R(s, { type: 'close' });
    const d = D(s);
    expect(d.como).toBe('empate');
    expect(d.giro!.among).toEqual([0, 1]);
    expect(d.w).toBe((d.giro!.start + d.giro!.total) % 2 === 0 ? d.a : d.b);
    expect(V(s, 'h').duelo!.resultado!.giro).not.toBeNull();
    // com a roleta ligada, o host gira
    let t = prontoPraDesafio({ rodadas: 1 }, { roulette: true });
    t = R(t, { type: 'spin' });
    expect(D(t).como).toBe('roleta');
    expect(D(t).w).not.toBeNull();
  });

  it('final das campeãs: créditos à mostra, campeã e pontos de cada parte', () => {
    let s = prontoPraDesafio();
    s = desafio(s, i => (i === 0 ? 1 : i === 4 ? 1 : 0));
    const [c] = G(s).campeas;
    expect(c!.sequencia).not.toBeNull();
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('final');
    expect(G(s).fila).toHaveLength(2);
    const v = V(s, 'bia').duelo!;
    expect(v.titulo).toBe('Final · duelo 1 de 1');
    expect(v.camisas.every(x => x.creditos !== null)).toBe(true);
    s = desafio(s, () => 1);
    expect(G(s).passo).toBe('fim');
    const campea = G(s).campea!;
    expect(campea).toBe(G(s).fila[1]);
    const vf = V(s, 'ana');
    expect(vf.campea!.id).toBe(campea);
    const cam = G(s).camisas.find(x => x.id === campea)!;
    const nome = (id: string) => s.players.find(p => p.id === id)!.name;
    expect(vf.campea!.creditos).toEqual({
      desenho: nome(autorDesenho(G(s), cam.desenho)!), frase: nome(autorFrase(G(s), cam.frase)!), montou: nome(cam.montou),
    });
    expect(vf.galeria).toHaveLength(6);
    confereProtocolo(s);
  });

  it('pontos: duelo vencido, campeãs da rodada e campeã da final, pra quem montou, desenhou e escreveu', () => {
    let s = prontoPraDesafio({ rodadas: 2 });
    s = desafio(s, i => (i % 2 ? 0 : 1));
    s = R(s, { type: 'next' });
    s = montarTodos(ateMontar(s));
    s = desafio(s, i => (i === 2 ? 1 : 0));
    s = R(s, { type: 'next' });
    s = desafio(s, i => (i % 2 ? 1 : 0));
    const g = G(s);
    expect(g.passo).toBe('fim');
    // a conta refeita a partir do que aconteceu
    const esperado: Record<string, number> = { h: 0, ana: 0, bia: 0 };
    const dar = (camisa: string, p: { montou: number; desenho: number; frase: number }) => {
      const c = g.camisas.find(x => x.id === camisa)!;
      esperado[c.montou]! += p.montou;
      esperado[autorDesenho(g, c.desenho)!]! += p.desenho;
      esperado[autorFrase(g, c.frase)!]! += p.frase;
    };
    // os duelos das rodadas já saíram do estado: refaz pelos placares parciais (duelos da final estão aqui)
    for (const d of g.duelos) dar(d.w!, CAM_PONTOS.duelo);
    for (const c of g.campeas) {
      if (c.desafio) dar(c.desafio, CAM_PONTOS.rodada);
      if (c.sequencia) dar(c.sequencia, CAM_PONTOS.rodada);
    }
    dar(g.campea!, CAM_PONTOS.final);
    // 2 rodadas de 6 camisetas = 10 duelos de rodada, cada um com 4 pontos
    const duelosRodada = 10 * (CAM_PONTOS.duelo.montou + CAM_PONTOS.duelo.desenho + CAM_PONTOS.duelo.frase);
    const total = Object.values(g.placar).reduce((a, b) => a + b, 0);
    const conta = Object.values(esperado).reduce((a, b) => a + b, 0);
    expect(total).toBe(conta + duelosRodada);
    // e a visão traz o placar em ordem
    const placar = V(s, 'h').placar;
    expect(placar.map(p => p.pontos)).toEqual([...placar.map(p => p.pontos)].sort((a, b) => b - a));
    expect(placar.reduce((a, p) => a + p.pontos, 0)).toBe(total);
  });

  it('pontos de um duelo: +2 quem montou, +1 quem desenhou, +1 quem escreveu', () => {
    let s = prontoPraDesafio();
    const antes = { ...G(s).placar };
    s = R(s, { type: 'vote', id: 'h', seq: D(s).seq, idx: 0 });
    s = R(s, { type: 'vote', id: 'ana', seq: D(s).seq, idx: 0 });
    s = R(s, { type: 'vote', id: 'bia', seq: D(s).seq, idx: 1 });
    const c = G(s).camisas.find(x => x.id === D(s).w)!;
    const ganho = (id: string) => (G(s).placar[id] ?? 0) - (antes[id] ?? 0);
    const esperado: Record<string, number> = { h: 0, ana: 0, bia: 0 };
    esperado[c.montou]! += 2;
    esperado[autorDesenho(G(s), c.desenho)!]! += 1;
    esperado[autorFrase(G(s), c.frase)!]! += 1;
    for (const id of ['h', 'ana', 'bia']) expect(ganho(id), id).toBe(esperado[id]);
  });

  it('uma campeã só (a última de pé é a de mais vitórias): sem final e sem o bônus da final', () => {
    let s = prontoPraDesafio();
    s = desafio(s, () => 0);
    expect(G(s).campeas[0]).toMatchObject({ sequencia: null, seguidas: 5 });
    const antes = { ...G(s).placar };
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(G(s).campea).toBe(G(s).campeas[0]!.desafio);
    expect(G(s).placar).toEqual(antes);
  });

  it('ninguém montou: rodada sem campeã e jogo sem campeã', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 1 });
    s = desenhar(s, {});
    s = escrever(s, {});
    expect(G(s).passo).toBe('resultado');
    expect(V(s, 'ana').campeas).toEqual([{ rodada: 1, desafio: null, sequencia: null, seguidas: 0 }]);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(V(s, 'ana').campea).toBeNull();
    confereProtocolo(s);
  });
});

describe('quem cai, entra ou volta', () => {
  it('quem entra no meio assiste a rodada, vota nos duelos e joga a partir da próxima', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 2 });
    s = R(s, { type: 'join', id: 'zeca', name: 'Zeca' });
    expect(V(s, 'zeca').participo).toBe(false);
    expect(V(s, 'zeca').ideias).toBeNull();
    expect(R(s, { type: 'camDesenho', id: 'zeca', rodada: 1 })).toBe(s);
    // ele não segura a fase
    s = ateMontar(s);
    expect(G(s).passo).toBe('montar');
    expect(G(s).maos.zeca).toBeUndefined();
    expect(V(s, 'zeca').mao).toBeNull();
    s = montarTodos(s);
    expect(G(s).passo).toBe('duelo');
    // vota no duelo (como a plateia) e o duelo espera o voto dele
    expect(V(s, 'zeca').duelo!.possoVotar).toBe(true);
    for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'vote', id, seq: D(s).seq, idx: 0 });
    expect(D(s).w).toBeNull();
    s = R(s, { type: 'vote', id: 'zeca', seq: D(s).seq, idx: 1 });
    expect(D(s).w).not.toBeNull();
    s = desafio(s);
    s = R(s, { type: 'next' });
    expect(G(s).rodada).toBe(2);
    expect(V(s, 'zeca').participo).toBe(true);
    expect(V(s, 'zeca').ideias!.desenho).toHaveLength(CAM_IDEIAS);
    expect(G(R(s, { type: 'camDesenho', id: 'zeca', rodada: 2 })).desenhos.at(-1)!.autor).toBe('zeca');
  });

  it('quem cai não segura a fase; quem volta na montagem ganha a mistura e retoma', () => {
    let s = started(['Ana', 'Bia']);
    s = desenhar(s, { h: 2, ana: 2, bia: 2 }, false);
    s = R(s, { type: 'online', id: 'bia', online: false });
    s = R(s, { type: 'camPronto', id: 'h', rodada: 1, passo: 'desenhar', pronto: true });
    s = R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'desenhar', pronto: true });
    expect(G(s).passo).toBe('escrever');
    expect(V(s, 'h').total).toBe(2);
    s = escrever(s, { h: FRASES('h'), ana: FRASES('ana') });
    expect(G(s).passo).toBe('montar');
    // a Bia caiu: sem mistura por enquanto, mas os desenhos dela entram nas misturas dos outros
    expect(G(s).maos.bia).toBeUndefined();
    s = R(s, { type: 'join', id: 'bia', name: 'Bia' });
    const m = G(s).maos.bia!;
    expect(m.desenhos).toHaveLength(CAM_MAO);
    for (const k of m.desenhos) expect(autorDesenho(G(s), k)).not.toBe('bia');
    expect(V(s, 'bia').mao).not.toBeNull();
    // sair no meio conta como cair: o lugar e o que fez ficam
    s = R(s, { type: 'leave', id: 'ana' });
    expect(s.players.find(p => p.id === 'ana')!.online).toBe(false);
    expect(G(s).desenhos.filter(d => d.autor === 'ana')).toHaveLength(2);
    s = montarTodos(s);
    expect(G(s).passo).toBe('duelo');
    // quem caiu não vota: o duelo fecha com os dois no ar
    s = R(s, { type: 'vote', id: 'h', seq: D(s).seq, idx: 0 });
    s = R(s, { type: 'vote', id: 'bia', seq: D(s).seq, idx: 0 });
    expect(D(s).w).not.toBeNull();
  });

  it('removido pelo host: a mistura some e a montagem pode fechar', () => {
    let s = ateMontar(started(['Ana', 'Bia']));
    s = estampar(estampar(s, 'h'), 'h');
    s = estampar(estampar(s, 'ana'), 'ana');
    expect(G(s).passo).toBe('montar');
    s = R(s, { type: 'kick', id: 'bia' });
    expect(G(s).maos.bia).toBeUndefined();
    expect(G(s).passo).toBe('duelo');
    // o que ela fez continua (os desenhos dela podem estar nas camisetas)
    expect(G(s).desenhos.some(d => d.autor === 'bia')).toBe(true);
  });
});

describe('imagens e protocolo', () => {
  it('cada um recebe só as imagens que precisa ver', () => {
    let s = ateMontar(started(['Ana', 'Bia']));
    expect(camImagensPara(s, 'ana')).toEqual(G(s).maos.ana!.desenhos);
    s = estampar(s, 'ana');
    const c1 = G(s).camisas[0]!;
    expect(camImagensPara(s, 'ana')).toEqual([...G(s).maos.ana!.desenhos, c1.desenho].filter((k, i, a) => a.indexOf(k) === i));
    s = montarTodos(s);
    const d = D(s);
    const desenho = (id: string) => G(s).camisas.find(c => c.id === id)!.desenho;
    expect(camImagensPara(s, 'bia')).toEqual([desenho(d.a), desenho(d.b), desenho(G(s).fila[2]!)]);
    s = desafio(s);
    expect(camImagensPara(s, 'bia').sort()).toEqual(G(s).camisas.map(c => c.desenho).sort());
    expect(camImagensPara(s, 'bia').every(ehChaveCam)).toBe(true);
  });

  it('mensagens dos jogadores: só no formato certo', () => {
    const img = 'data:image/webp;base64,AAAA';
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: img, x: 1 })).toEqual({ t: 'camDesenho', rodada: 1, data: img });
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: 'data:image/svg+xml;base64,AAAA' })).toBeNull();
    expect(parseClientMsg({ t: 'camDesenho', rodada: -1, data: img })).toBeNull();
    expect(parseClientMsg({ t: 'camFrase', rodada: 2, texto: 'oi' })).toEqual({ t: 'camFrase', rodada: 2, texto: 'oi' });
    expect(parseClientMsg({ t: 'camFrase', rodada: 2, texto: '   ' })).toBeNull();
    expect(parseClientMsg({ t: 'camFrase', rodada: 2, texto: 'x'.repeat(401) })).toBeNull();
    expect(parseClientMsg({ t: 'camPronto', rodada: 1, passo: 'escrever', pronto: false })).toEqual({ t: 'camPronto', rodada: 1, passo: 'escrever', pronto: false });
    expect(parseClientMsg({ t: 'camPronto', rodada: 1, passo: 'montar', pronto: true })).toBeNull();
    expect(parseClientMsg({ t: 'camMistura', rodada: 1, troca: 0 })).toEqual({ t: 'camMistura', rodada: 1, troca: 0 });
    expect(parseClientMsg({ t: 'camMistura', rodada: 1, troca: 0.5 })).toBeNull();
    const montar = { t: 'camMontar', rodada: 1, desenho: 'd3', frase: 'f9', cor: 'azul', pos: 'cima' };
    expect(parseClientMsg(montar)).toEqual(montar);
    expect(parseClientMsg({ ...montar, pos: 'lado' })).toBeNull();
    expect(parseClientMsg({ ...montar, desenho: 'd'.repeat(13) })).toBeNull();
    expect(parseClientMsg({ ...montar, cor: 7 })).toBeNull();
  });

  it('visão torta é recusada; configuração de host antigo (sem a Camiseta) passa', () => {
    const s = montarTodos(ateMontar(started(['Ana', 'Bia'])));
    const v = viewFor(s, 'ana', now);
    expect(parseHostMsg({ t: 'state', view: v })).not.toBeNull();
    const torta = (f: (g: Record<string, unknown>) => void) => {
      const x = structuredClone(v) as unknown as { game: Record<string, unknown> };
      f(x.game);
      return parseHostMsg({ t: 'state', view: x });
    };
    expect(torta(g => { g.passo = 'dancar'; })).toBeNull();
    expect(torta(g => { (g.duelo as { camisas: unknown[] }).camisas.pop(); })).toBeNull();
    expect(torta(g => { (g.duelo as { camisas: { pos: string }[] }).camisas[0]!.pos = 'lado'; })).toBeNull();
    expect(torta(g => { g.placar = [{ id: 'h', nome: 'Host', pontos: -1 }]; })).toBeNull();
    const antiga = structuredClone(v) as unknown as { cfg: Record<string, unknown> };
    delete antiga.cfg.camiseta;
    expect(parseHostMsg({ t: 'state', view: antiga })).not.toBeNull();
    const cfgTorta = structuredClone(v) as unknown as { cfg: { camiseta: Record<string, unknown> } };
    cfgTorta.cfg.camiseta.rodadas = 'duas';
    expect(parseHostMsg({ t: 'state', view: cfgTorta })).toBeNull();
  });

  it('as cores da camiseta: ids únicos e tinta legível', () => {
    expect(new Set(CAM_CORES.map(c => c.id)).size).toBe(CAM_CORES.length);
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const c of CAM_CORES) {
      const [a, b] = [lum(c.hex), lum(c.tinta)].sort((x, y) => y - x);
      expect((a! + 0.05) / (b! + 0.05), c.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('tirarBranco: o papel branco some, o traço e as cores claras ficam', () => {
    const px = new Uint8ClampedArray([
      255, 255, 255, 255, // branco
      0, 0, 0, 255, // preto
      240, 240, 240, 255, // quase branco
      255, 230, 60, 255, // amarelo
      255, 217, 179, 255, // tom de pele
    ]);
    tirarBranco(px);
    expect(px[3]).toBe(0);
    expect(px[7]).toBe(255);
    expect(px[11]).toBeGreaterThan(0);
    expect(px[11]).toBeLessThan(255);
    expect(px[15]).toBe(255);
    expect(px[19]).toBe(255);
  });
});
