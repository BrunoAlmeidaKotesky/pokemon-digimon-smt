import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import {
  CAM_CORES, CAM_DUAS_ATE, CAM_ENCERRAR_MS, CAM_GRACA_MS, CAM_IDEIAS, CAM_MAO, CAM_MAX_DESENHOS, CAM_MAX_PERGUNTAS, CAM_MAX_RESPOSTAS,
  CAM_PADRAO, CAM_PONTOS, CAM_RODADAS, CAM_TROCAS, MAX_FRASE, MAX_PERGUNTA, camDuelo, camImagensPara, camSettings, ehChaveCam,
  limparFrase, limparPergunta, repetida, sortearPerguntas,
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
/** quem joga a rodada e está no ar */
const jogando = (s: RoomState) => G(s).participantes.filter(id => noAr(s).includes(id));

/** O host encerra a fase: o aviso e a folga passam, e o relógio fecha. */
function encerrar(s: RoomState): RoomState {
  s = R(s, { type: 'skip' });
  now += CAM_ENCERRAR_MS + CAM_GRACA_MS;
  return R(s, { type: 'tempo' });
}
/** Cada um guarda `n` desenhos (o k-ésimo com a ideia k na tela); com `terminar`, todos dizem que terminaram. */
function desenhar(s: RoomState, por: Record<string, number>, terminar = true): RoomState {
  for (const [id, n] of Object.entries(por)) for (let i = 0; i < n; i++) s = R(s, { type: 'camDesenho', id, rodada: G(s).rodada, ideia: i });
  if (terminar) for (const id of noAr(s)) if (G(s).passo === 'desenhar') s = R(s, { type: 'camPronto', id, rodada: G(s).rodada, passo: 'desenhar', pronto: true });
  return s;
}
/** Cada um escreve as perguntas dele; com `terminar`, quem perguntou termina e, se faltar alguém sem pergunta, o host encerra. */
function perguntar(s: RoomState, por: Record<string, string[]>, terminar = true): RoomState {
  for (const [id, ps] of Object.entries(por)) for (const texto of ps) s = R(s, { type: 'camPergunta', id, rodada: G(s).rodada, texto });
  if (!terminar) return s;
  for (const id of noAr(s)) if (G(s).passo === 'perguntar') s = R(s, { type: 'camPronto', id, rodada: G(s).rodada, passo: 'perguntar', pronto: true });
  return G(s).passo === 'perguntar' ? encerrar(s) : s;
}
/** Cada um no ar responde até `n` das perguntas que recebeu ("<id> r<k>"); com `terminar`, quem faltar diz que terminou. */
function responder(s: RoomState, n = Infinity, terminar = true): RoomState {
  for (const id of noAr(s)) {
    if (G(s).passo !== 'responder') break;
    for (const [k, p] of (G(s).recebidas[id] ?? []).slice(0, n).entries()) {
      if (G(s).passo === 'responder') s = R(s, { type: 'camResposta', id, rodada: G(s).rodada, pergunta: p, texto: `${id} r${k + 1}` });
    }
  }
  if (terminar) for (const id of noAr(s)) if (G(s).passo === 'responder') s = R(s, { type: 'camPronto', id, rodada: G(s).rodada, passo: 'responder', pronto: true });
  return s;
}
/** Estampa com o primeiro desenho e a primeira resposta da mistura de `id`. */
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
const PERGUNTAS = (p: string, n = 2) => Array.from({ length: n }, (_, i) => `${p} pergunta ${i + 1}?`);
/** Uma rodada até a montagem: cada um desenha `nd`, faz `np` perguntas e responde `nr` das que recebeu. */
function ateMontar(s: RoomState, nd = 2, np = 2, nr = 2): RoomState {
  const ids = jogando(s);
  s = desenhar(s, Object.fromEntries(ids.map(id => [id, nd])));
  s = perguntar(s, Object.fromEntries(ids.map(id => [id, PERGUNTAS(id, np)])));
  return responder(s, nr);
}

/** A visão de cada jogador passa na validação do protocolo. */
function confereProtocolo(s: RoomState) {
  for (const p of s.players) {
    expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, now) }), `visão de ${p.id} no passo ${G(s).passo}`).not.toBeNull();
  }
}
const autorDesenho = (g: CamisetaGame, id: string) => g.desenhos.find(d => d.id === id)?.autor;
const autorFrase = (g: CamisetaGame, id: string) => g.frases.find(f => f.id === id)?.autor;
const autorPergunta = (g: CamisetaGame, frase: string) => g.perguntas.find(p => p.id === g.frases.find(f => f.id === frase)?.pergunta)?.autor;

beforeEach(() => {
  rand = mulberry32(5);
  now = 10_000;
});

// ---------- testes ----------

describe('configuração', () => {
  it('camSettings: padrão, limites, tempos da lista e filtro limpo', () => {
    expect(DEFAULT_CONFIG.camiseta).toEqual(CAM_PADRAO);
    expect(camSettings(null)).toEqual(CAM_PADRAO);
    expect(camSettings({ frs: ['pokemon', 'pokemon', 3 as never, 'smt'], rodadas: 99, tempoDesenho: 7, tempoPergunta: 0, tempoResposta: 120, tempoMontar: 90 })).toEqual({
      frs: ['pokemon', 'smt'], rodadas: CAM_RODADAS.max, tempoDesenho: CAM_PADRAO.tempoDesenho, tempoPergunta: 0, tempoResposta: 120, tempoMontar: 90,
    });
    expect(camSettings({ rodadas: 0 }).rodadas).toBe(CAM_RODADAS.min);
    expect(camSettings({ rodadas: NaN }).rodadas).toBe(CAM_RODADAS.def);
    expect(camSettings({ frs: 'pokemon' as never }).frs).toEqual(CAM_PADRAO.frs);
    expect(camSettings({ filtros: { pokemon: { geracao: ['I'] } } }).filtros).toEqual({ pokemon: { geracao: ['I'] } });
    expect('filtros' in camSettings({ filtros: {} })).toBe(false);
  });

  it('configuração salva antes das perguntas: o tempo de escrever vira o de perguntar, e o de responder é o padrão', () => {
    const antiga = { frs: ['digimon'], rodadas: 3, tempoDesenho: 90, tempoFrase: 45, tempoMontar: 120 } as never;
    expect(camSettings(antiga)).toEqual({ frs: ['digimon'], rodadas: 3, tempoDesenho: 90, tempoPergunta: 45, tempoResposta: CAM_PADRAO.tempoResposta, tempoMontar: 120 });
    expect('tempoFrase' in camSettings(antiga)).toBe(false);
    // a sala com a configuração antiga (como veio salva, sem os campos novos) começa com os tempos novos
    let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, mode: 'camiseta', camiseta: antiga });
    for (const n of ['Ana', 'Bia']) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
    s = R(s, { type: 'start' });
    expect(G(s)).toMatchObject({ tempoPergunta: 45, tempoResposta: CAM_PADRAO.tempoResposta });
    // e a visão com essa configuração passa no protocolo
    confereProtocolo(s);
  });

  it('limparFrase e limparPergunta: como o texto livre dos outros modos, até o máximo; repetida sem diferença de maiúsculas', () => {
    expect(limparFrase('  Eu   amo\tsegunda  ')).toBe('Eu amo segunda');
    expect(limparFrase('a​b⠀')).toBe('ab');
    expect(limparFrase('​ㅤ')).toBe('');
    expect(Array.from(limparFrase('🐉'.repeat(100)))).toHaveLength(MAX_FRASE);
    expect(Array.from(limparPergunta('x'.repeat(200)))).toHaveLength(MAX_PERGUNTA);
    expect(repetida(['Qual é o seu sonho?'], 'qual é o seu SONHO?')).toBe(true);
    expect(repetida(['Qual é o seu sonho?'], 'Qual é o seu pesadelo?')).toBe(false);
    expect(ehChaveCam('d12')).toBe(true);
    expect(ehChaveCam('q1')).toBe(false);
  });
});

describe('começo, desenhar e o original', () => {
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
      expect(ideias.pergunta).toHaveLength(CAM_IDEIAS);
      for (const x of ideias.desenho) expect(x.texto.startsWith(x.alvo!.name + ' ')).toBe(true);
      // na de perguntar, só o personagem (de inspiração), sem mote pronto
      for (const x of ideias.pergunta) expect(x.texto).toBe(x.alvo!.name);
      // um personagem por ideia
      expect(new Set(ideias.desenho.map(x => x.alvo!.name)).size).toBe(CAM_IDEIAS);
    }
    const va = V(s, 'ana');
    expect(va.ideias).toEqual(g.ideias.ana);
    // as ideias dos outros não vão pra mim (as que por acaso são iguais às minhas, sim)
    const txt = JSON.stringify(viewFor(s, 'ana', now));
    for (const x of g.ideias.bia!.desenho) if (!g.ideias.ana!.desenho.some(y => y.texto === x.texto)) expect(txt).not.toContain(x.texto);
    confereProtocolo(s);
  });

  it('as ideias só trazem personagem com imagem (o original precisa dela); franquia sem nenhuma imagem entra assim mesmo', () => {
    const semImagem = (n: string) => ({ name: n, img: '' });
    const lists = { pokemon: [...makeList('P', 4), ...['X1', 'X2', 'X3', 'X4', 'X5', 'X6'].map(semImagem)], digimon: ['Y1', 'Y2'].map(semImagem) };
    let s = room(['Ana', 'Bia'], { frs: ['pokemon'] });
    s = R(s, { type: 'start' }, ctx({ lists }));
    for (const id of G(s).participantes) for (const x of [...G(s).ideias[id]!.desenho, ...G(s).ideias[id]!.pergunta]) expect(x.alvo!.img, x.alvo!.name).not.toBe('');
    // só Digimon, todos sem imagem: as ideias vêm mesmo assim (o desenho fica com o original sem imagem)
    let t = room(['Ana', 'Bia'], { frs: ['digimon'] });
    t = R(t, { type: 'start' }, ctx({ lists }));
    expect(G(t).ideias.ana!.desenho.map(x => x.alvo!.name).every(n => n.startsWith('Y'))).toBe(true);
  });

  it('desenhar: guarda quantos quiser até o máximo; "terminei" de todos fecha a fase', () => {
    let s = started(['Ana', 'Bia']);
    for (let i = 0; i < CAM_MAX_DESENHOS + 2; i++) s = R(s, { type: 'camDesenho', id: 'ana', rodada: 1 });
    expect(G(s).desenhos.filter(d => d.autor === 'ana')).toHaveLength(CAM_MAX_DESENHOS);
    expect(V(s, 'ana').meusDesenhos).toBe(CAM_MAX_DESENHOS);
    expect(G(s).desenhos.map(d => d.id)).toEqual(Array.from({ length: CAM_MAX_DESENHOS }, (_, i) => `d${i + 1}`));
    // rodada errada, pergunta na fase de desenhar, terminei de outra fase: não valem
    expect(R(s, { type: 'camDesenho', id: 'bia', rodada: 2 })).toBe(s);
    expect(R(s, { type: 'camPergunta', id: 'bia', rodada: 1, texto: 'oi?' })).toBe(s);
    expect(R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'perguntar', pronto: true })).toBe(s);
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
    expect(G(s).passo).toBe('perguntar');
    expect(G(s).prontos).toEqual([]);
    expect(G(s).prazo).toBe(now + CAM_PADRAO.tempoPergunta * 1000);
    expect(R(s, { type: 'camDesenho', id: 'ana', rodada: 1 })).toBe(s);
  });

  it('o original: o desenho guarda o personagem da ideia que estava na tela, se for uma ideia de quem desenhou', () => {
    let s = started(['Ana', 'Bia']);
    const ideias = G(s).ideias.ana!.desenho;
    s = R(s, { type: 'camDesenho', id: 'ana', rodada: 1, ideia: 3 });
    expect(G(s).desenhos[0]).toEqual({ id: 'd1', autor: 'ana', rodada: 1, alvo: ideias[3]!.alvo });
    // sem ideia, ou com um índice que não é de ideia dela: o desenho vale, sem original
    for (const ideia of [undefined, null, -1, 1.5, CAM_IDEIAS, 999]) s = R(s, { type: 'camDesenho', id: 'ana', rodada: 1, ideia });
    expect(G(s).desenhos).toHaveLength(CAM_MAX_DESENHOS);
    expect(G(s).desenhos.slice(1).map(d => d.alvo)).toEqual([null, null, null, null, null]);
    // o original é uma cópia: não é o mesmo objeto da ideia
    expect(G(s).desenhos[0]!.alvo).not.toBe(ideias[3]!.alvo);
    // a mesma ideia da Bia é outro personagem (as ideias são de cada um)
    s = R(s, { type: 'camDesenho', id: 'bia', rodada: 1, ideia: 3 });
    expect(G(s).desenhos.at(-1)!.alvo).toEqual(G(s).ideias.bia!.desenho[3]!.alvo);
  });

  it('o original vai junto do desenho na mistura, na camiseta, no duelo e no fim (sem original, null)', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 1 });
    // a Ana desenha com ideia, o host e a Bia sem
    s = desenhar(s, { ana: 2 }, false);
    for (const id of ['h', 'bia']) for (let i = 0; i < 2; i++) s = R(s, { type: 'camDesenho', id, rodada: 1 });
    s = desenhar(s, {});
    s = perguntar(s, { h: PERGUNTAS('h'), ana: PERGUNTAS('ana'), bia: PERGUNTAS('bia') });
    s = responder(s, 2);
    expect(G(s).passo).toBe('montar');
    const original = (k: string) => G(s).desenhos.find(d => d.id === k)!.alvo;
    for (const id of ['h', 'ana', 'bia']) {
      const v = V(s, id);
      for (const x of v.mao!.desenhos) expect(x.original, x.id).toEqual(original(x.id));
    }
    // as da Ana com o personagem dela; as outras sem
    const daAna = G(s).desenhos.filter(d => d.autor === 'ana');
    expect(daAna.map(d => d.alvo!.name)).toEqual(G(s).ideias.ana!.desenho.slice(0, 2).map(x => x.alvo!.name));
    expect(G(s).desenhos.filter(d => d.autor !== 'ana').every(d => d.alvo === null)).toBe(true);
    confereProtocolo(s);
    s = montarTodos(s);
    const comOriginal = (c: { desenho: string; original: unknown }) => expect(c.original).toEqual(original(c.desenho));
    for (const c of V(s, 'ana').duelo!.camisas) comOriginal(c);
    confereProtocolo(s);
    s = desafio(s);
    s = R(s, { type: 'next' });
    for (const c of V(s, 'bia').galeria) comOriginal(c);
    if (V(s, 'bia').campea) comOriginal(V(s, 'bia').campea!);
    confereProtocolo(s);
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
    expect(G(s).passo).toBe('perguntar');
    s = R(s, { type: 'camPergunta', id: 'bia', rodada: 1, texto: 'oi?' });
    // o host encerra as perguntas: 3 s de aviso, depois a folga
    s = R(s, { type: 'skip' });
    expect(G(s).encerrando).toBe(true);
    expect(G(s).prazo).toBe(now + CAM_ENCERRAR_MS);
    expect(V(s, 'ana').relogio).toBe(true);
    expect(R(s, { type: 'skip' })).toBe(s);
    now += CAM_ENCERRAR_MS + CAM_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('responder');
    expect(G(s).prazo).toBe(now + CAM_PADRAO.tempoResposta * 1000);
    // e o tempo de responder também fecha (com uma resposta e o desenho da Ana, tem o que montar)
    s = R(s, { type: 'camResposta', id: 'h', rodada: 1, pergunta: G(s).recebidas.h![0]!, texto: 'sim' });
    now = G(s).prazo + CAM_GRACA_MS;
    expect(G(R(s, { type: 'tempo' })).passo).toBe('montar');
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
    expect(G(R(s, { type: 'tempo' })).passo).toBe('perguntar');
  });
});

describe('perguntar', () => {
  it('pergunta limpa, repetida e vazia não entram, até o máximo; "terminei" só com pelo menos uma', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    expect(G(s).passo).toBe('perguntar');
    // sem pergunta, não dá pra terminar
    expect(R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'perguntar', pronto: true })).toBe(s);
    s = R(s, { type: 'camPergunta', id: 'ana', rodada: 1, texto: '  Qual   é o seu sonho? ' });
    expect(R(s, { type: 'camPergunta', id: 'ana', rodada: 1, texto: 'QUAL é o seu sonho?' })).toBe(s);
    expect(R(s, { type: 'camPergunta', id: 'ana', rodada: 1, texto: '​ ' })).toBe(s);
    for (let i = 0; i < CAM_MAX_PERGUNTAS + 2; i++) s = R(s, { type: 'camPergunta', id: 'bia', rodada: 1, texto: `pergunta ${i}?` });
    expect(V(s, 'ana').minhasPerguntas).toEqual(['Qual é o seu sonho?']);
    expect(V(s, 'bia').minhasPerguntas).toHaveLength(CAM_MAX_PERGUNTAS);
    expect(V(s, 'ana').maxPerguntas).toBe(CAM_MAX_PERGUNTAS);
    // as perguntas dos outros não vão pra mim
    expect(JSON.stringify(viewFor(s, 'ana', now))).not.toContain('pergunta 0?');
    expect(G(s).perguntas[0]).toEqual({ id: 'p1', autor: 'ana', texto: 'Qual é o seu sonho?', rodada: 1 });
    s = R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'perguntar', pronto: true });
    expect(V(s, 'h').prontos).toEqual(['ana']);
    // resposta na fase de perguntar não vale
    expect(R(s, { type: 'camResposta', id: 'bia', rodada: 1, pergunta: 'p1', texto: 'voar' })).toBe(s);
    confereProtocolo(s);
  });

  it('ninguém perguntou: o host encerra e a rodada pula a fase de responder (sem resposta, nada pra estampar)', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1, bia: 1 });
    s = encerrar(s);
    expect(G(s).recebidas).toEqual({});
    expect(G(s).frases).toEqual([]);
    expect(G(s).passo).toBe('resultado');
    // com respostas sobrando de antes, a rodada sem perguntas monta com elas: "o que não foi estampado volta", abaixo
  });
});

describe('sorteio das perguntas', () => {
  /** Confere as regras do sorteio: nunca a própria, sem repetir, cheio até o máximo, toda pergunta com alguém, equilibrado. */
  function confere(perguntas: { id: string; autor: string }[], quem: string[], out: Record<string, string[]>) {
    const autor = new Map(perguntas.map(p => [p.id, p.autor]));
    const carga = new Map(perguntas.map(p => [p.id, 0]));
    expect(Object.keys(out).sort()).toEqual([...quem].sort());
    for (const id of quem) {
      const l = out[id]!;
      expect(new Set(l).size, `${id} recebeu a mesma pergunta duas vezes`).toBe(l.length);
      for (const p of l) {
        expect(autor.get(p), `${id} recebeu a própria pergunta`).not.toBe(id);
        carga.set(p, carga.get(p)! + 1);
      }
      // cada um recebe o máximo que dá (o limite ou todas as que não são dele)
      const podia = perguntas.filter(p => p.autor !== id).length;
      expect(l.length, id).toBe(Math.min(CAM_MAX_RESPOSTAS, podia));
    }
    // toda pergunta tem alguém, quando alguém pode responder
    for (const p of perguntas) if (quem.some(id => id !== p.autor)) expect(carga.get(p.id), `${p.id} ficou sem ninguém`).toBeGreaterThan(0);
    const cs = [...carga.values()];
    return Math.max(...cs) - Math.min(...cs);
  }

  it('de 3 a 8 jogadores, com 1 a 3 perguntas cada: nunca a própria, sem repetir, todas com alguém, equilibrado', () => {
    let maiorDiferenca = 0;
    for (let n = 3; n <= 8; n++) {
      for (let seed = 1; seed <= 60; seed++) {
        const r = mulberry32(seed * 31 + n);
        const quem = Array.from({ length: n }, (_, i) => `j${i}`);
        const perguntas = quem.flatMap(id => Array.from({ length: 1 + Math.floor(r() * CAM_MAX_PERGUNTAS) }, (_, k) => ({ id: `${id}-p${k}`, autor: id })));
        const out = sortearPerguntas(perguntas, quem, r);
        maiorDiferenca = Math.max(maiorDiferenca, confere(perguntas, quem, out));
        // a lista de cada um começa pelas perguntas com menos gente
        const carga = (p: string) => quem.filter(id => out[id]!.includes(p)).length;
        for (const id of quem) {
          const cs = out[id]!.map(carga);
          expect(cs, id).toEqual([...cs].sort((a, b) => a - b));
        }
      }
    }
    // uma pergunta nunca tem 2 pessoas a mais que outra
    expect(maiorDiferenca).toBeLessThanOrEqual(1);
  });

  it('com o mesmo número de perguntas cada, a carga é a mesma (ou difere em 1) e todo mundo recebe o máximo', () => {
    for (let n = 3; n <= 8; n++) {
      for (let k = 1; k <= CAM_MAX_PERGUNTAS; k++) {
        const quem = Array.from({ length: n }, (_, i) => `j${i}`);
        const perguntas = quem.flatMap(id => Array.from({ length: k }, (_, i) => ({ id: `${id}-${i}`, autor: id })));
        expect(confere(perguntas, quem, sortearPerguntas(perguntas, quem, mulberry32(n * 10 + k)))).toBeLessThanOrEqual(1);
      }
    }
  });

  it('casos de canto: um só fez pergunta; quem perguntou está fora; ninguém pode responder', () => {
    // só o j0 perguntou: os outros recebem as dele, o j0 nada
    const ps = [{ id: 'a', autor: 'j0' }, { id: 'b', autor: 'j0' }];
    const out = sortearPerguntas(ps, ['j0', 'j1', 'j2'], mulberry32(1));
    expect(out.j0).toEqual([]);
    expect(out.j1!.sort()).toEqual(['a', 'b']);
    expect(out.j2!.sort()).toEqual(['a', 'b']);
    // quem fez as perguntas não está entre quem responde (caiu): todo mundo pode responder todas
    const fora = sortearPerguntas([{ id: 'x', autor: 'zz' }], ['j0', 'j1', 'j2'], mulberry32(2));
    expect(Object.values(fora)).toEqual([['x'], ['x'], ['x']]);
    // só o autor responde: ninguém recebe
    expect(sortearPerguntas([{ id: 'x', autor: 'j0' }], ['j0'], mulberry32(3))).toEqual({ j0: [] });
    expect(sortearPerguntas([], ['j0', 'j1'], mulberry32(4))).toEqual({ j0: [], j1: [] });
  });

  it('na sala: cada um recebe as perguntas dos outros, e a visão só traz as que ele recebeu', () => {
    let s = desenhar(started(['Ana', 'Bia', 'Caio']), { h: 1, ana: 1, bia: 1, caio: 1 });
    s = perguntar(s, { h: PERGUNTAS('h', 1), ana: PERGUNTAS('ana', 3), bia: PERGUNTAS('bia', 2), caio: PERGUNTAS('caio', 1) });
    const g = G(s);
    expect(g.passo).toBe('responder');
    confere(g.perguntas, ['h', 'ana', 'bia', 'caio'], g.recebidas);
    for (const id of ['h', 'ana', 'bia', 'caio']) {
      const v = V(s, id);
      expect(v.responder!.map(x => x.id)).toEqual(g.recebidas[id]);
      expect(v.responder!.every(x => x.resposta === null)).toBe(true);
      expect(v.minhasPerguntas).toEqual([]);
      // só as perguntas que recebi: nem as minhas, nem as que foram só pros outros
      const txt = JSON.stringify(viewFor(s, id, now));
      for (const p of g.perguntas) {
        if (g.recebidas[id]!.includes(p.id)) expect(txt).toContain(p.texto);
        else expect(txt, `${id} vê "${p.texto}"`).not.toContain(p.texto);
      }
    }
    confereProtocolo(s);
  });
});

describe('responder', () => {
  it('só as perguntas que recebi, uma resposta por pergunta; respondi todas, terminei', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = perguntar(s, { h: PERGUNTAS('h', 2), ana: PERGUNTAS('ana', 2), bia: PERGUNTAS('bia', 2) });
    const g = G(s);
    const minhas = g.recebidas.ana!;
    expect(minhas).toHaveLength(CAM_MAX_RESPOSTAS);
    const daAna = g.perguntas.filter(p => p.autor === 'ana').map(p => p.id);
    const base = { type: 'camResposta', id: 'ana', rodada: 1, pergunta: minhas[0]!, texto: '  Voar   alto ' } as const;
    // a própria, uma que não existe, rodada errada, vazia: não valem
    expect(R(s, { ...base, pergunta: daAna[0]! })).toBe(s);
    expect(R(s, { ...base, pergunta: 'p99' })).toBe(s);
    expect(R(s, { ...base, rodada: 2 })).toBe(s);
    expect(R(s, { ...base, texto: '​ ' })).toBe(s);
    s = R(s, base);
    expect(G(s).frases).toEqual([{ id: 'f1', autor: 'ana', texto: 'Voar alto', rodada: 1, pergunta: minhas[0] }]);
    // a mesma pergunta de novo não vale
    expect(R(s, { ...base, texto: 'outra' })).toBe(s);
    expect(V(s, 'ana').responder![0]).toMatchObject({ id: minhas[0], resposta: 'Voar alto' });
    expect(V(s, 'h').prontos).not.toContain('ana');
    for (const p of minhas.slice(1)) s = R(s, { ...base, pergunta: p, texto: `sobre ${p}` });
    // respondeu todas: terminou sozinha
    expect(V(s, 'h').prontos).toContain('ana');
    expect(V(s, 'h').feitos).toBe(1);
    // os outros dizem "terminei" sem responder tudo: a fase fecha
    s = R(s, { type: 'camPronto', id: 'h', rodada: 1, passo: 'responder', pronto: true });
    expect(G(s).passo).toBe('responder');
    s = R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'responder', pronto: true });
    expect(G(s).passo).toBe('montar');
    expect(R(s, { ...base, pergunta: g.recebidas.bia![0]!, id: 'bia' })).toBe(s);
  });

  it('as respostas viram as frases: na mistura, cada uma com a pergunta que responde', () => {
    const s = ateMontar(started(['Ana', 'Bia', 'Caio']));
    const g = G(s);
    expect(g.frases).toHaveLength(8);
    for (const f of g.frases) expect(autorPergunta(g, f.id), `${f.autor} respondeu a própria pergunta`).not.toBe(f.autor);
    for (const id of ['h', 'ana', 'bia', 'caio']) {
      for (const x of V(s, id).mao!.frases) {
        const f = g.frases.find(y => y.id === x.id)!;
        expect(x).toEqual({ id: f.id, texto: f.texto, pergunta: g.perguntas.find(p => p.id === f.pergunta)!.texto });
      }
    }
    confereProtocolo(s);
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
      // a visão traz a mistura (as respostas com o texto e a pergunta), sem dizer de quem é
      const v = V(s, id);
      expect(v.mao!.desenhos.map(x => x.id)).toEqual(m.desenhos);
      expect(v.mao!.frases.map(f => f.id)).toEqual(m.frases);
      expect(JSON.stringify(v.mao)).not.toMatch(/"autor"/);
    }
    confereProtocolo(s);
  });

  it('com material sobrando, as misturas não repetem entre os jogadores', () => {
    const s = ateMontar(started(['Ana', 'Bia', 'Caio', 'Duda']), 4, 3, 4);
    const g = G(s);
    expect(g.porJogador).toBe(1);
    expect(g.frases).toHaveLength(5 * CAM_MAX_RESPOSTAS);
    const todos = Object.values(g.maos).flatMap(m => [...m.desenhos, ...m.frases]);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('sem nada dos outros, entra o próprio', () => {
    // só a Ana desenhou: a mistura dela tem o desenho dela; a dos outros também
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = perguntar(s, { h: PERGUNTAS('h'), ana: PERGUNTAS('ana'), bia: PERGUNTAS('bia') });
    s = responder(s);
    const g = G(s);
    for (const id of ['h', 'ana', 'bia']) expect(g.maos[id]!.desenhos).toEqual(['d1']);
    expect(g.maos.ana!.frases.every(k => autorFrase(g, k) !== 'ana')).toBe(true);
  });

  it('outra mistura: evita a de antes quando dá, até CAM_TROCAS, e clique repetido não troca duas vezes', () => {
    let s = ateMontar(started(['Ana', 'Bia', 'Caio']), 3, 3, 3);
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
    // 1 desenho e 1 resposta no jogo todo
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = perguntar(s, { h: ['Só uma?'] });
    s = R(s, { type: 'camResposta', id: 'ana', rodada: 1, pergunta: G(s).recebidas.ana![0]!, texto: 'só uma' });
    s = responder(s, 0);
    expect(G(s).passo).toBe('montar');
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
    // a Ana ganhou outra mistura pra 2ª camiseta; a camiseta dela traz a pergunta e o original
    expect(g.feitas.ana).toBe(1);
    const minha = V(s, 'ana').minhas;
    expect(minha).toHaveLength(1);
    expect(minha[0]).toMatchObject({ id: 'c1', minha: true, creditos: null });
    const f = g.frases.find(x => x.id === base.frase)!;
    expect(minha[0]!.frase).toBe(f.texto);
    expect(minha[0]!.pergunta).toBe(g.perguntas.find(p => p.id === f.pergunta)!.texto);
    expect(minha[0]!.original).toEqual(g.desenhos.find(d => d.id === base.desenho)!.alvo);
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
    let s = ateMontar(started(['Ana', 'Bia', 'Caio', 'Duda']), 1, 1, 1);
    expect(5).toBeGreaterThan(CAM_DUAS_ATE);
    expect(G(s).porJogador).toBe(1);
    s = montarTodos(s);
    expect(G(s).camisas).toHaveLength(5);
    // 3 jogadores, 1 desenho só: uma camiseta e os outros sem material
    s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = perguntar(s, { h: PERGUNTAS('h'), ana: PERGUNTAS('ana'), bia: PERGUNTAS('bia') });
    s = responder(s);
    s = estampar(s, 'bia');
    expect(G(s).camisas).toHaveLength(1);
    // ninguém mais tem desenho: a montagem fecha sozinha; com 1 camiseta só, ela já é a campeã da rodada
    expect(G(s).passo).toBe('resultado');
    expect(G(s).campeas).toEqual([{ rodada: 1, desafio: 'c1', sequencia: null, seguidas: 0 }]);
  });

  it('o que não foi estampado volta nas misturas da rodada seguinte', () => {
    let s = ateMontar(started(['Ana', 'Bia'], { rodadas: 2 }), 4, 3, 4);
    s = montarTodos(s);
    const sobra = G(s).desenhos.filter(d => !G(s).usados.includes(d.id)).map(d => d.id);
    const sobraFrases = G(s).frases.filter(f => !G(s).usados.includes(f.id)).map(f => f.id);
    expect(sobra.length).toBeGreaterThan(0);
    s = desafio(s);
    s = R(s, { type: 'next' });
    expect(G(s).rodada).toBe(2);
    // rodada 2: ninguém desenha nem pergunta nada novo; as misturas saem da sobra da 1ª (respostas com a pergunta delas)
    s = desenhar(s, {});
    s = perguntar(s, {});
    expect(G(s).passo).toBe('montar');
    const nasMaos = Object.values(G(s).maos).flatMap(m => m.desenhos);
    expect(nasMaos.length).toBeGreaterThan(0);
    for (const k of nasMaos) expect(sobra).toContain(k);
    for (const x of V(s, 'ana').mao!.frases) {
      expect(sobraFrases).toContain(x.id);
      expect(x.pergunta).not.toBe('');
    }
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
    // a pergunta e o original vão com a camiseta, mesmo anônima
    for (const c of v.camisas) {
      expect(c.pergunta).not.toBe('');
      expect(c.original).not.toBeNull();
    }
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

  it('final das campeãs: créditos à mostra (desenho, resposta, pergunta e montagem), campeã e pontos de cada parte', () => {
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
      desenho: nome(autorDesenho(G(s), cam.desenho)!), frase: nome(autorFrase(G(s), cam.frase)!),
      pergunta: nome(autorPergunta(G(s), cam.frase)!), montou: nome(cam.montou),
    });
    // ninguém responde a própria pergunta
    expect(vf.campea!.creditos!.frase).not.toBe(vf.campea!.creditos!.pergunta);
    expect(vf.galeria).toHaveLength(6);
    confereProtocolo(s);
  });

  it('pontos: duelo, campeãs da rodada e campeã da final, pra quem montou, desenhou, respondeu e perguntou', () => {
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
    const dar = (camisa: string, p: { montou: number; desenho: number; frase: number; pergunta: number }) => {
      const c = g.camisas.find(x => x.id === camisa)!;
      esperado[c.montou]! += p.montou;
      esperado[autorDesenho(g, c.desenho)!]! += p.desenho;
      esperado[autorFrase(g, c.frase)!]! += p.frase;
      esperado[autorPergunta(g, c.frase)!]! += p.pergunta;
    };
    // os duelos das rodadas já saíram do estado: refaz pelos placares parciais (duelos da final estão aqui)
    for (const d of g.duelos) dar(d.w!, CAM_PONTOS.duelo);
    for (const c of g.campeas) {
      if (c.desafio) dar(c.desafio, CAM_PONTOS.rodada);
      if (c.sequencia) dar(c.sequencia, CAM_PONTOS.rodada);
    }
    dar(g.campea!, CAM_PONTOS.final);
    // 2 rodadas de 6 camisetas = 10 duelos de rodada, cada um com 4 pontos (pergunta não ganha no duelo)
    const p = CAM_PONTOS.duelo;
    const duelosRodada = 10 * (p.montou + p.desenho + p.frase + p.pergunta);
    const total = Object.values(g.placar).reduce((a, b) => a + b, 0);
    const conta = Object.values(esperado).reduce((a, b) => a + b, 0);
    expect(total).toBe(conta + duelosRodada);
    // e a visão traz o placar em ordem
    const placar = V(s, 'h').placar;
    expect(placar.map(x => x.pontos)).toEqual([...placar.map(x => x.pontos)].sort((a, b) => b - a));
    expect(placar.reduce((a, x) => a + x.pontos, 0)).toBe(total);
  });

  it('pontos de um duelo: +2 quem montou, +1 quem desenhou, +1 quem respondeu (quem perguntou, nada)', () => {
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

  it('campeã da rodada: +1 pra quem fez a pergunta que ela responde', () => {
    let s = prontoPraDesafio();
    // todos os duelos pra quem defende: a primeira camiseta é a última de pé e a de mais vitórias (uma campeã só)
    for (let i = 0; i < 5; i++) {
      for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'vote', id, seq: D(s).seq, idx: 0 });
      if (i < 4) s = R(s, { type: 'next' });
    }
    const antes = { ...G(s).placar };
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('resultado');
    const c = G(s).camisas.find(x => x.id === G(s).campeas[0]!.desafio)!;
    const esperado: Record<string, number> = { h: 0, ana: 0, bia: 0 };
    esperado[c.montou]! += CAM_PONTOS.rodada.montou;
    esperado[autorDesenho(G(s), c.desenho)!]! += CAM_PONTOS.rodada.desenho;
    esperado[autorFrase(G(s), c.frase)!]! += CAM_PONTOS.rodada.frase;
    esperado[autorPergunta(G(s), c.frase)!]! += CAM_PONTOS.rodada.pergunta;
    expect(CAM_PONTOS.rodada.pergunta).toBe(1);
    for (const id of ['h', 'ana', 'bia']) expect((G(s).placar[id] ?? 0) - (antes[id] ?? 0), id).toBe(esperado[id]);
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
    s = perguntar(s, {});
    expect(G(s).passo).toBe('resultado');
    expect(V(s, 'ana').campeas).toEqual([{ rodada: 1, desafio: null, sequencia: null, seguidas: 0 }]);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(V(s, 'ana').campea).toBeNull();
    confereProtocolo(s);
  });
});

describe('quem cai, entra ou volta', () => {
  it('quem entra no meio assiste a rodada (sem perguntar nem responder), vota nos duelos e joga a partir da próxima', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 2 });
    s = R(s, { type: 'join', id: 'zeca', name: 'Zeca' });
    expect(V(s, 'zeca').participo).toBe(false);
    expect(V(s, 'zeca').ideias).toBeNull();
    expect(R(s, { type: 'camDesenho', id: 'zeca', rodada: 1 })).toBe(s);
    s = desenhar(s, { h: 2, ana: 2, bia: 2 });
    expect(R(s, { type: 'camPergunta', id: 'zeca', rodada: 1, texto: 'posso?' })).toBe(s);
    s = perguntar(s, { h: PERGUNTAS('h'), ana: PERGUNTAS('ana'), bia: PERGUNTAS('bia') });
    // ele não recebe perguntas e não segura a fase
    expect(G(s).recebidas.zeca).toBeUndefined();
    expect(V(s, 'zeca').responder).toBeNull();
    expect(R(s, { type: 'camResposta', id: 'zeca', rodada: 1, pergunta: G(s).perguntas[0]!.id, texto: 'oi' })).toBe(s);
    s = responder(s);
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
    // e na rodada 2 ele pergunta e recebe perguntas
    s = desenhar(s, { zeca: 1 });
    s = perguntar(s, { h: PERGUNTAS('h', 1), zeca: PERGUNTAS('zeca', 1) });
    expect(G(s).recebidas.zeca).toEqual([G(s).perguntas.find(p => p.autor === 'h' && p.rodada === 2)!.id]);
  });

  it('quem cai perguntando: as perguntas dele continuam valendo, e ele não segura a fase', () => {
    let s = desenhar(started(['Ana', 'Bia', 'Caio']), { ana: 1 });
    s = R(s, { type: 'camPergunta', id: 'caio', rodada: 1, texto: 'Pergunta do Caio?' });
    s = R(s, { type: 'online', id: 'caio', online: false });
    s = perguntar(s, { h: PERGUNTAS('h', 1), ana: PERGUNTAS('ana', 1), bia: PERGUNTAS('bia', 1) });
    expect(G(s).passo).toBe('responder');
    const doCaio = G(s).perguntas.find(p => p.autor === 'caio')!.id;
    // a do Caio foi pra alguém; ele (fora do ar) não recebeu nada ainda
    expect(Object.values(G(s).recebidas).some(l => l.includes(doCaio))).toBe(true);
    expect(G(s).recebidas.caio).toBeUndefined();
    expect(V(s, 'h').total).toBe(3);
  });

  it('quem estava fora quando as perguntas foram sorteadas recebe ao voltar (as com menos respostas) e segura a fase', () => {
    let s = desenhar(started(['Ana', 'Bia', 'Caio']), { ana: 1 });
    s = R(s, { type: 'online', id: 'caio', online: false });
    s = perguntar(s, { h: PERGUNTAS('h', 2), ana: PERGUNTAS('ana', 2), bia: PERGUNTAS('bia', 2) });
    expect(G(s).recebidas.caio).toBeUndefined();
    // a Ana responde tudo; o host responde uma
    for (const p of G(s).recebidas.ana!) s = R(s, { type: 'camResposta', id: 'ana', rodada: 1, pergunta: p, texto: `ana sobre ${p}` });
    s = R(s, { type: 'camResposta', id: 'h', rodada: 1, pergunta: G(s).recebidas.h![0]!, texto: 'do host' });
    const respostas = (p: string) => G(s).frases.filter(f => f.pergunta === p).length;
    const semResposta = G(s).perguntas.filter(p => respostas(p.id) === 0).map(p => p.id);
    // o Caio volta: recebe até o máximo, nenhuma dele (ele não perguntou), primeiro as sem resposta
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    const doCaio = G(s).recebidas.caio!;
    expect(doCaio).toHaveLength(CAM_MAX_RESPOSTAS);
    expect(doCaio.slice(0, Math.min(semResposta.length, CAM_MAX_RESPOSTAS)).every(p => semResposta.includes(p))).toBe(true);
    expect(V(s, 'caio').responder!.map(x => x.id)).toEqual(doCaio);
    // o host e a Bia terminam: a fase espera o Caio
    s = R(s, { type: 'camPronto', id: 'h', rodada: 1, passo: 'responder', pronto: true });
    s = R(s, { type: 'camPronto', id: 'bia', rodada: 1, passo: 'responder', pronto: true });
    expect(G(s).passo).toBe('responder');
    expect(V(s, 'h').total).toBe(4);
    for (const p of doCaio) s = R(s, { type: 'camResposta', id: 'caio', rodada: 1, pergunta: p, texto: `caio sobre ${p}` });
    expect(G(s).passo).toBe('montar');
    confereProtocolo(s);
  });

  it('quem cai respondendo não segura a fase; quem volta retoma as mesmas perguntas e as respostas que deu', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = perguntar(s, { h: PERGUNTAS('h', 2), ana: PERGUNTAS('ana', 2), bia: PERGUNTAS('bia', 2) });
    const daBia = G(s).recebidas.bia!;
    s = R(s, { type: 'camResposta', id: 'bia', rodada: 1, pergunta: daBia[0]!, texto: 'antes de cair' });
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(V(s, 'h').total).toBe(2);
    s = R(s, { type: 'join', id: 'bia', name: 'Bia' });
    expect(G(s).recebidas.bia).toEqual(daBia);
    expect(V(s, 'bia').responder!.map(x => x.resposta)).toEqual(['antes de cair', null, null, null]);
    s = R(s, { type: 'online', id: 'bia', online: false });
    // os dois no ar terminam: a fase fecha sem a Bia
    s = R(s, { type: 'camPronto', id: 'h', rodada: 1, passo: 'responder', pronto: true });
    s = R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'responder', pronto: true });
    expect(G(s).passo).toBe('montar');
    // a resposta dela vale na montagem
    expect(G(s).frases.some(f => f.autor === 'bia' && f.texto === 'antes de cair')).toBe(true);
  });

  it('quem cai não segura a fase; quem volta na montagem ganha a mistura e retoma', () => {
    let s = started(['Ana', 'Bia']);
    s = desenhar(s, { h: 2, ana: 2, bia: 2 }, false);
    s = R(s, { type: 'online', id: 'bia', online: false });
    s = R(s, { type: 'camPronto', id: 'h', rodada: 1, passo: 'desenhar', pronto: true });
    s = R(s, { type: 'camPronto', id: 'ana', rodada: 1, passo: 'desenhar', pronto: true });
    expect(G(s).passo).toBe('perguntar');
    expect(V(s, 'h').total).toBe(2);
    s = perguntar(s, { h: PERGUNTAS('h'), ana: PERGUNTAS('ana') });
    s = responder(s);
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

  it('removido pelo host: as perguntas que ele recebeu e a mistura somem, e a fase pode fechar', () => {
    // respondendo: o host e a Ana responderam tudo, a Bia nada
    let t = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    t = perguntar(t, { h: PERGUNTAS('h', 1), ana: PERGUNTAS('ana', 1), bia: PERGUNTAS('bia', 1) });
    for (const id of ['h', 'ana']) for (const p of G(t).recebidas[id]!) t = R(t, { type: 'camResposta', id, rodada: 1, pergunta: p, texto: `${id} ${p}` });
    expect(G(t).passo).toBe('responder');
    t = R(t, { type: 'kick', id: 'bia' });
    expect(G(t).recebidas.bia).toBeUndefined();
    expect(G(t).passo).toBe('montar');
    // a pergunta dela continua valendo (respondida pelos outros)
    expect(G(t).frases.some(f => autorPergunta(G(t), f.id) === 'bia')).toBe(true);
    // na montagem: a mistura some e a montagem pode fechar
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

  it('nada de imagem dentro da visão: o original vai como o personagem (nome, endereço da imagem, franquia)', () => {
    const s = montarTodos(ateMontar(started(['Ana', 'Bia'])));
    for (const id of ['h', 'ana', 'bia']) expect(JSON.stringify(viewFor(s, id, now))).not.toContain('data:image');
  });

  it('mensagens dos jogadores: só no formato certo', () => {
    const img = 'data:image/webp;base64,AAAA';
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: img, x: 1 })).toEqual({ t: 'camDesenho', rodada: 1, data: img });
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: img, ideia: 3 })).toEqual({ t: 'camDesenho', rodada: 1, data: img, ideia: 3 });
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: img, ideia: -1 })).toBeNull();
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: img, ideia: '2' })).toBeNull();
    expect(parseClientMsg({ t: 'camDesenho', rodada: 1, data: 'data:image/svg+xml;base64,AAAA' })).toBeNull();
    expect(parseClientMsg({ t: 'camDesenho', rodada: -1, data: img })).toBeNull();
    expect(parseClientMsg({ t: 'camPergunta', rodada: 2, texto: 'oi?', y: 1 })).toEqual({ t: 'camPergunta', rodada: 2, texto: 'oi?' });
    expect(parseClientMsg({ t: 'camPergunta', rodada: 2, texto: '   ' })).toBeNull();
    expect(parseClientMsg({ t: 'camPergunta', rodada: 2, texto: 'x'.repeat(401) })).toBeNull();
    const resp = { t: 'camResposta', rodada: 1, pergunta: 'p3', texto: 'voar' };
    expect(parseClientMsg({ ...resp, z: 1 })).toEqual(resp);
    expect(parseClientMsg({ ...resp, pergunta: 3 })).toBeNull();
    expect(parseClientMsg({ ...resp, pergunta: 'p'.repeat(13) })).toBeNull();
    expect(parseClientMsg({ ...resp, texto: ' ' })).toBeNull();
    expect(parseClientMsg({ ...resp, texto: 'x'.repeat(401) })).toBeNull();
    expect(parseClientMsg({ t: 'camFrase', rodada: 2, texto: 'oi' })).toBeNull();
    for (const passo of ['desenhar', 'perguntar', 'responder'] as const) {
      expect(parseClientMsg({ t: 'camPronto', rodada: 1, passo, pronto: false })).toEqual({ t: 'camPronto', rodada: 1, passo, pronto: false });
    }
    expect(parseClientMsg({ t: 'camPronto', rodada: 1, passo: 'escrever', pronto: true })).toBeNull();
    expect(parseClientMsg({ t: 'camPronto', rodada: 1, passo: 'montar', pronto: true })).toBeNull();
    expect(parseClientMsg({ t: 'camMistura', rodada: 1, troca: 0 })).toEqual({ t: 'camMistura', rodada: 1, troca: 0 });
    expect(parseClientMsg({ t: 'camMistura', rodada: 1, troca: 0.5 })).toBeNull();
    const montar = { t: 'camMontar', rodada: 1, desenho: 'd3', frase: 'f9', cor: 'azul', pos: 'cima' };
    expect(parseClientMsg(montar)).toEqual(montar);
    expect(parseClientMsg({ ...montar, pos: 'lado' })).toBeNull();
    expect(parseClientMsg({ ...montar, desenho: 'd'.repeat(13) })).toBeNull();
    expect(parseClientMsg({ ...montar, cor: 7 })).toBeNull();
  });

  it('visão torta é recusada; configuração de host antigo (sem a Camiseta, ou de antes das perguntas) passa', () => {
    const s = montarTodos(ateMontar(started(['Ana', 'Bia'])));
    const v = viewFor(s, 'ana', now);
    expect(parseHostMsg({ t: 'state', view: v })).not.toBeNull();
    const torta = (f: (g: Record<string, unknown>) => void) => {
      const x = structuredClone(v) as unknown as { game: Record<string, unknown> };
      f(x.game);
      return parseHostMsg({ t: 'state', view: x });
    };
    type Camisas = { camisas: Record<string, unknown>[] };
    expect(torta(g => { g.passo = 'escrever'; })).toBeNull();
    expect(torta(g => { (g.duelo as Camisas).camisas.pop(); })).toBeNull();
    expect(torta(g => { (g.duelo as Camisas).camisas[0]!.pos = 'lado'; })).toBeNull();
    expect(torta(g => { (g.duelo as Camisas).camisas[0]!.pergunta = 3; })).toBeNull();
    expect(torta(g => { (g.duelo as Camisas).camisas[0]!.original = { name: 'x' }; })).toBeNull();
    expect(torta(g => { delete (g.duelo as Camisas).camisas[0]!.original; })).toBeNull();
    expect(torta(g => { g.placar = [{ id: 'h', nome: 'Host', pontos: -1 }]; })).toBeNull();
    expect(torta(g => { g.responder = [{ id: 'p1', texto: 'oi?' }]; })).toBeNull();
    expect(torta(g => { g.responder = [{ id: 'p1', texto: 'oi?', resposta: null }]; })).not.toBeNull();
    expect(torta(g => { g.minhasPerguntas = 'oi'; })).toBeNull();
    const antiga = structuredClone(v) as unknown as { cfg: Record<string, unknown> };
    delete antiga.cfg.camiseta;
    expect(parseHostMsg({ t: 'state', view: antiga })).not.toBeNull();
    // configuração de antes das perguntas (tempoFrase no lugar de tempoPergunta e tempoResposta)
    const deAntes = structuredClone(v) as unknown as { cfg: { camiseta: Record<string, unknown> } };
    deAntes.cfg.camiseta = { frs: ['pokemon'], rodadas: 2, tempoDesenho: 120, tempoFrase: 60, tempoMontar: 60 };
    expect(parseHostMsg({ t: 'state', view: deAntes })).not.toBeNull();
    const cfgTorta = structuredClone(v) as unknown as { cfg: { camiseta: Record<string, unknown> } };
    cfgTorta.cfg.camiseta.rodadas = 'duas';
    expect(parseHostMsg({ t: 'state', view: cfgTorta })).toBeNull();
    cfgTorta.cfg.camiseta.rodadas = 2;
    cfgTorta.cfg.camiseta.tempoResposta = -5;
    expect(parseHostMsg({ t: 'state', view: cfgTorta })).toBeNull();
  });

  it('as visões das fases novas passam no protocolo (perguntar e responder, de quem joga e de quem assiste)', () => {
    let s = desenhar(started(['Ana', 'Bia']), { ana: 1 });
    s = R(s, { type: 'join', id: 'zeca', name: 'Zeca' });
    s = R(s, { type: 'camPergunta', id: 'ana', rodada: 1, texto: 'Qual é?' });
    confereProtocolo(s);
    expect(V(s, 'zeca').ideias).toBeNull();
    s = perguntar(s, { h: PERGUNTAS('h', 1), bia: PERGUNTAS('bia', 1) });
    expect(G(s).passo).toBe('responder');
    confereProtocolo(s);
    s = R(s, { type: 'camResposta', id: 'ana', rodada: 1, pergunta: G(s).recebidas.ana![0]!, texto: 'Isso!' });
    confereProtocolo(s);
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
