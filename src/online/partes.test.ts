import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import {
  type Area, baseDoCanal, canalPartes, chaveMontado, dividir, PT_ENCERRAR_MS, PT_GRACA_MS, PT_MAX_AREAS, PT_PADRAO, PT_RODADAS,
  ptFiltrarOps, ptMostraTracos, ptPodeDesenhar, ptSettings,
} from './partes';
import type { OpQuadro } from './ops';
import { LADO } from '../components/desenho/pincel';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, Ctx, OnlineConfig, PartesGame, PartesView, RoomState } from './types';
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

let rand = mulberry32(3);
let now = 50_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
/** reduce com o estado de entrada congelado. */
const R = (s: RoomState, a: Action, c: Ctx = ctx()): RoomState => reduce(deepFreeze(s), a, c);

function room(names: string[] = ['Ana', 'Bia'], pt: Partial<OnlineConfig['partes']> = {}): RoomState {
  let s = createRoom('ABCD', { id: 'h', name: 'Host' }, { ...DEFAULT_CONFIG, mode: 'partes', partes: { ...PT_PADRAO, ...pt } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names?: string[], pt?: Partial<OnlineConfig['partes']>, c?: Ctx) => R(room(names, pt), { type: 'start' }, c);
const G = (s: RoomState) => s.game as PartesGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as PartesView;
const pronto = (s: RoomState, id: string, ok = true) => R(s, { type: 'pronto', id, rodada: G(s).rodada, pronto: ok });
/** Todos os que têm área marcam pronto. */
const todosProntos = (s: RoomState) => Object.keys(G(s).areas).reduce((t, id) => pronto(t, id), s);
const offline = (s: RoomState, id: string) => R(s, { type: 'online', id, online: false });
/** A visão de cada jogador passa na validação do protocolo (o que a tela recebe). */
function protocoloOk(s: RoomState) {
  for (const p of s.players) expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, now) }), `visão de ${p.id}`).not.toBeNull();
}

beforeEach(() => {
  rand = mulberry32(3);
  now = 50_000;
});

// ---------- dividir ----------

const EPS = 1e-9;
const area = (a: Area) => a.w * a.h;
/** Área da interseção de dois retângulos (0 se só encostam). */
function intersecao(a: Area, b: Area): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > EPS && h > EPS ? w * h : 0;
}
const contem = (a: Area, x: number, y: number) => x >= a.x - EPS && x < a.x + a.w - EPS && y >= a.y - EPS && y < a.y + a.h - EPS;

describe('dividir: a folha inteira, sem sobreposição nem buraco', () => {
  for (let n = 1; n <= PT_MAX_AREAS; n++) {
    it(`${n} área${n > 1 ? 's' : ''}`, () => {
      const as = dividir(n);
      expect(as).toHaveLength(n);
      for (const a of as) {
        expect(a.w).toBeGreaterThan(0);
        expect(a.h).toBeGreaterThan(0);
        expect(a.x).toBeGreaterThanOrEqual(-EPS);
        expect(a.y).toBeGreaterThanOrEqual(-EPS);
        expect(a.x + a.w).toBeLessThanOrEqual(1 + EPS);
        expect(a.y + a.h).toBeLessThanOrEqual(1 + EPS);
      }
      // as áreas somam a folha inteira...
      expect(as.reduce((t, a) => t + area(a), 0)).toBeCloseTo(1, 9);
      // ...e nenhum par se sobrepõe: então não sobra buraco
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) expect(intersecao(as[i] as Area, as[j] as Area), `áreas ${i} e ${j}`).toBe(0);
      }
      // conferência independente: cada ponto de uma grade fina cai em exatamente uma área
      const passos = 61;
      for (let i = 0; i < passos; i++) {
        for (let j = 0; j < passos; j++) {
          const x = (i + 0.5) / passos, y = (j + 0.5) / passos;
          expect(as.filter(a => contem(a, x, y)).length, `ponto ${x.toFixed(3)}, ${y.toFixed(3)}`).toBe(1);
        }
      }
    });
  }

  it('até 3: faixas de cima pra baixo (cabeça, corpo, pernas)', () => {
    expect(dividir(1)).toEqual([{ x: 0, y: 0, w: 1, h: 1 }]);
    expect(dividir(2)).toEqual([{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }]);
    const tres = dividir(3);
    expect(tres.map(a => [a.x, a.w])).toEqual([[0, 1], [0, 1], [0, 1]]);
    expect(tres.map(a => a.y)).toEqual([0, 1 / 3, 2 / 3]);
  });

  it('acima de 3: linhas, com as de cima com menos colunas (4: 2×2; 5: 2 + 3; 6: 3 + 3; 7: 2 + 2 + 3; 16: 4×4)', () => {
    /** colunas de cada linha, de cima pra baixo */
    const linhas = (n: number) => {
      const porY = new Map<number, number>();
      for (const a of dividir(n)) porY.set(a.y, (porY.get(a.y) ?? 0) + 1);
      return [...porY.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c);
    };
    expect(linhas(4)).toEqual([2, 2]);
    expect(linhas(5)).toEqual([2, 3]);
    expect(linhas(6)).toEqual([3, 3]);
    expect(linhas(7)).toEqual([2, 2, 3]);
    expect(linhas(8)).toEqual([2, 3, 3]);
    expect(linhas(10)).toEqual([3, 3, 4]);
    expect(linhas(13)).toEqual([3, 3, 3, 4]);
    expect(linhas(16)).toEqual([4, 4, 4, 4]);
    for (let n = 4; n <= PT_MAX_AREAS; n++) {
      const ls = linhas(n);
      // de cima pra baixo nunca diminui, e a diferença entre linhas é de no máximo uma coluna
      expect([...ls].sort((a, b) => a - b)).toEqual(ls);
      expect((ls[ls.length - 1] as number) - (ls[0] as number)).toBeLessThanOrEqual(1);
    }
  });

  it('fora dos limites: pelo menos 1 área, no máximo 16; número quebrado arredonda pra baixo', () => {
    expect(dividir(0)).toEqual([{ x: 0, y: 0, w: 1, h: 1 }]);
    expect(dividir(-5)).toHaveLength(1);
    expect(dividir(17)).toHaveLength(PT_MAX_AREAS);
    expect(dividir(1000)).toEqual(dividir(16));
    expect(dividir(2.9)).toEqual(dividir(2));
  });
});

// ---------- configuração ----------

describe('configuração', () => {
  it('padrão e limites', () => {
    expect(DEFAULT_CONFIG.partes).toEqual(PT_PADRAO);
    expect(ptSettings(null)).toEqual(PT_PADRAO);
    expect(ptSettings(undefined).frs).not.toBe(PT_PADRAO.frs);
    // tempo: 0 (sem limite) ou de 20 a 600 s, inteiro (dentro do Desenho vale o tempo dele); fora disso, o padrão
    expect(ptSettings({ rodadas: 0, tempo: 61, aoVivo: 'sim' as never })).toMatchObject({ rodadas: PT_RODADAS.min, tempo: 61, aoVivo: true });
    for (const tempo of [7, 601, 45.5, -1]) expect(ptSettings({ tempo }).tempo).toBe(PT_PADRAO.tempo);
    expect(ptSettings({ rodadas: 99, tempo: 0, aoVivo: false })).toMatchObject({ rodadas: PT_RODADAS.max, tempo: 0, aoVivo: false });
    expect(ptSettings({ rodadas: 2.6 }).rodadas).toBe(3);
    expect(ptSettings({ rodadas: NaN }).rodadas).toBe(PT_RODADAS.def);
    expect(ptSettings({ frs: ['jojo', 'jojo', 7 as never, 'smt'] }).frs).toEqual(['jojo', 'smt']);
  });
});

// ---------- começo ----------

describe('começo', () => {
  it('avisos: sem franquia, lista que não carregou, menos de 2 jogadores no ar', () => {
    const semFr = R(room(['Ana'], { frs: [] }), { type: 'start' });
    expect(semFr.phase).toBe('lobby');
    expect(semFr.notice).toBe('Escolha pelo menos uma franquia.');
    expect(R(room(['Ana'], { frs: ['smt'] }), { type: 'start' }).notice).toBe('Lista de SMT ainda não carregou.');
    expect(R(room([]), { type: 'start' }).notice).toBe('O Monstro em partes precisa de pelo menos 2 jogadores no ar.');
    // quem está na sala mas fora do ar não conta
    const s = R(offline(room(['Ana']), 'ana'), { type: 'start' });
    expect(s.phase).toBe('lobby');
    expect(s.notice).toBe('O Monstro em partes precisa de pelo menos 2 jogadores no ar.');
  });

  it('sorteia o personagem e abre a rodada 1, desenhando, com o tempo configurado', () => {
    const s = started(['Ana', 'Bia'], { tempo: 90, rodadas: 2, aoVivo: false });
    const g = G(s);
    expect(s.phase).toBe('play');
    expect(s.notice).toBe('');
    expect(g).toMatchObject({ rodada: 1, rodadas: 2, passo: 'desenhar', tempo: 90, aoVivo: false, prazo: now + 90_000, encerrando: false, prontos: {} });
    expect([...(LISTS.pokemon as Item[]), ...(LISTS.digimon as Item[])].map(x => x.name)).toContain(g.alvo.name);
    expect(['pokemon', 'digimon']).toContain(g.alvo.fr);
    expect(V(s, 'ana').restante).toBe(90_000);
    now += 30_000;
    expect(V(s, 'ana').restante).toBe(60_000);
  });

  it('as áreas são repartidas entre quem está no ar: uma por jogador, cobrindo a folha', () => {
    let s = room(['Ana', 'Bia', 'Caio']);
    s = offline(s, 'bia');
    s = R(s, { type: 'start' });
    const g = G(s);
    expect(Object.keys(g.areas).sort()).toEqual(['ana', 'caio', 'h']);
    expect(g.areas.bia).toBeUndefined();
    const ordenar = (as: Area[]) => [...as].sort((a, b) => a.y - b.y || a.x - b.x);
    expect(ordenar(Object.values(g.areas))).toEqual(ordenar(dividir(3)));
    // cada um vê a própria área; quem está fora do ar não tem
    for (const id of ['h', 'ana', 'caio']) expect(V(s, id).minhaArea).toEqual(g.areas[id]);
    expect(V(s, 'bia').minhaArea).toBeNull();
    expect(V(s, 'bia').areas.map(a => a.nome).sort()).toEqual(['Ana', 'Caio', 'Host']);
  });

  it('a ordem das áreas é sorteada (com sementes diferentes, quem fica com a cabeça muda)', () => {
    const cabecas = new Set<string>();
    for (const semente of [1, 2, 3, 4, 5, 6, 7, 8]) {
      rand = mulberry32(semente);
      const g = G(started(['Ana', 'Bia']));
      cabecas.add(Object.keys(g.areas).find(id => g.areas[id]?.y === 0) as string);
    }
    expect(cabecas.size).toBeGreaterThan(1);
  });
});

// ---------- pronto e revelação ----------

describe('pronto e revelação', () => {
  it('"terminei" e "voltei a mexer"; quando todos com área marcam pronto, revela', () => {
    let s = started(['Ana', 'Bia']);
    s = pronto(s, 'ana');
    expect(G(s).prontos).toEqual({ ana: true });
    expect(V(s, 'h').areas.find(a => a.id === 'ana')?.pronto).toBe(true);
    // marcar de novo o mesmo estado não muda nada
    expect(pronto(s, 'ana')).toBe(s);
    s = pronto(s, 'ana', false);
    expect(G(s).prontos).toEqual({});
    expect(pronto(s, 'ana', false)).toBe(s);
    s = pronto(pronto(s, 'ana'), 'bia');
    expect(G(s).passo).toBe('desenhar');
    s = pronto(s, 'h');
    expect(G(s)).toMatchObject({ passo: 'revelar', prazo: 0, encerrando: false });
    expect(G(s).historico).toEqual([{ rodada: 1, alvo: G(s).alvo }]);
    expect(V(s, 'ana').restante).toBe(0);
    // depois da revelação, "pronto" não vale mais
    expect(pronto(s, 'ana', false)).toBe(s);
  });

  it('pronto ignorado: rodada errada, quem não tem área, jogador desconhecido', () => {
    let s = room(['Ana', 'Bia']);
    s = R(offline(s, 'bia'), { type: 'start' });
    expect(R(s, { type: 'pronto', id: 'ana', rodada: 2, pronto: true })).toBe(s);
    expect(R(s, { type: 'pronto', id: 'ana', rodada: 0, pronto: true })).toBe(s);
    expect(pronto(s, 'bia')).toBe(s);
    expect(pronto(s, 'zeca')).toBe(s);
    // e fora do jogo
    const lobby = room();
    expect(R(lobby, { type: 'pronto', id: 'ana', rodada: 1, pronto: true })).toBe(lobby);
  });

  it('quem caiu ou saiu não segura a revelação; quem entrou no meio (sem área) também não', () => {
    let s = started(['Ana', 'Bia']);
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(G(s).areas.caio).toBeUndefined();
    s = pronto(pronto(s, 'h'), 'ana');
    expect(G(s).passo).toBe('desenhar');
    // só faltava a Bia: ela cai e a rodada revela
    s = offline(s, 'bia');
    expect(G(s).passo).toBe('revelar');

    let t = started(['Ana', 'Bia']);
    t = pronto(pronto(t, 'h'), 'bia');
    t = R(t, { type: 'leave', id: 'ana' });
    expect(G(t).passo).toBe('revelar');
    // a área de quem saiu continua na visão, com o apelido guardado
    expect(V(t, 'h').areas.find(a => a.id === 'ana')?.nome).toBe('Ana');
    protocoloOk(t);
  });

  it('se todos com área caem, nada revela sozinho (fica pro host)', () => {
    let s = started(['Ana']);
    s = offline(offline(s, 'ana'), 'h');
    expect(G(s).passo).toBe('desenhar');
    expect(G(R(s, { type: 'skip' }))).toMatchObject({ passo: 'desenhar', encerrando: true });
  });

  it('o tempo acaba (com a folga pros traços do último segundo) e revela', () => {
    const s = started(['Ana'], { tempo: 60 });
    const fim = G(s).prazo + PT_GRACA_MS;
    expect(R(s, { type: 'tempo' }, ctx({ now: G(s).prazo }))).toBe(s);
    expect(R(s, { type: 'tempo' }, ctx({ now: fim - 1 }))).toBe(s);
    expect(G(R(s, { type: 'tempo' }, ctx({ now: fim }))).passo).toBe('revelar');
  });

  it('sem limite de tempo: o relógio nunca revela; só o host encerra', () => {
    let s = started(['Ana'], { tempo: 0 });
    expect(G(s).prazo).toBe(0);
    expect(V(s, 'ana').restante).toBe(0);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 10 * 3600_000 }))).toBe(s);
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ encerrando: true, prazo: now + PT_ENCERRAR_MS });
    expect(V(s, 'ana')).toMatchObject({ encerrando: true, restante: PT_ENCERRAR_MS });
    expect(G(R(s, { type: 'tempo' }, ctx({ now: now + PT_ENCERRAR_MS + PT_GRACA_MS }))).passo).toBe('revelar');
  });

  it('o host encerra: uns segundos pra terminar o traço; encerrar de novo não muda nada', () => {
    let s = started(['Ana'], { tempo: 120 });
    now += 10_000;
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ passo: 'desenhar', encerrando: true, prazo: now + PT_ENCERRAR_MS });
    expect(R(s, { type: 'skip' })).toBe(s);
    // ainda dá pra desenhar e marcar pronto enquanto encerra
    expect(ptPodeDesenhar(s, 'ana', canalPartes(1))).toBe(true);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + PT_ENCERRAR_MS + PT_GRACA_MS - 1 }))).toBe(s);
    s = R(s, { type: 'tempo' }, ctx({ now: now + PT_ENCERRAR_MS + PT_GRACA_MS }));
    expect(G(s)).toMatchObject({ passo: 'revelar', encerrando: false });
  });

  it("skip do host só vale enquanto desenham: na revelação é ignorado (quem segue é o 'next')", () => {
    const s = todosProntos(started(['Ana'], { rodadas: 3 }));
    expect(G(s).passo).toBe('revelar');
    expect(R(s, { type: 'skip' })).toBe(s);
    expect(G(R(s, { type: 'next' }))).toMatchObject({ rodada: 2, passo: 'desenhar' });
  });
});

// ---------- rodadas ----------

describe('rodadas', () => {
  it("'next' só na revelação: nova rodada com outro personagem e áreas repartidas de novo entre quem está no ar", () => {
    let s = started(['Ana', 'Bia'], { rodadas: 3, tempo: 60 });
    expect(R(s, { type: 'next' })).toBe(s);
    const primeiro = G(s).alvo;
    s = todosProntos(s);
    // a Bia cai e o Caio entra antes da próxima rodada
    s = offline(s, 'bia');
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    now += 5000;
    s = R(s, { type: 'next' });
    const g = G(s);
    expect(g).toMatchObject({ rodada: 2, passo: 'desenhar', prontos: {}, encerrando: false, prazo: now + 60_000 });
    expect(g.alvo.name).not.toBe(primeiro.name);
    expect(Object.keys(g.areas).sort()).toEqual(['ana', 'caio', 'h']);
    expect(V(s, 'bia').minhaArea).toBeNull();
    expect(V(s, 'caio').minhaArea).not.toBeNull();
    expect(V(s, 'caio').rodada).toBe(2);
  });

  it('depois da última rodada vem o fim; no fim nada mais anda', () => {
    let s = started(['Ana'], { rodadas: 2 });
    const alvos: string[] = [];
    for (let r = 1; r <= 2; r++) {
      expect(G(s).rodada).toBe(r);
      alvos.push(G(s).alvo.name);
      s = R(todosProntos(s), { type: 'next' });
    }
    expect(G(s).passo).toBe('fim');
    expect(G(s).historico.map(h => [h.rodada, h.alvo.name])).toEqual([[1, alvos[0]], [2, alvos[1]]]);
    expect(V(s, 'ana').historico).toEqual(G(s).historico);
    expect(new Set(alvos).size).toBe(2);
    for (const a of [{ type: 'next' }, { type: 'skip' }, { type: 'tempo' }] as Action[]) expect(R(s, a, ctx({ now: now + 1e9 }))).toBe(s);
    expect(pronto(s, 'ana')).toBe(s);
  });
});

// ---------- traços (o runtime pergunta) ----------

describe('quem desenha e quem vê os traços', () => {
  it('ptPodeDesenhar: só quem tem área, no canal da rodada, enquanto desenha', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 2 });
    s = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    const canal = canalPartes(1);
    expect(canal).toBe('pt:1');
    expect(ptPodeDesenhar(s, 'ana', canal)).toBe(true);
    expect(ptPodeDesenhar(s, 'h', canal)).toBe(true);
    // quem entrou no meio não tem área nesta rodada
    expect(ptPodeDesenhar(s, 'caio', canal)).toBe(false);
    expect(ptPodeDesenhar(s, 'zeca', canal)).toBe(false);
    // canal de outra rodada ou de outro modo
    expect(ptPodeDesenhar(s, 'ana', canalPartes(2))).toBe(false);
    expect(ptPodeDesenhar(s, 'ana', 'av:1')).toBe(false);
    // revelado: ninguém mais desenha (logo depois, o traço que estava no meio ainda vale: `atrasado`)
    s = todosProntos(s);
    expect(ptPodeDesenhar(s, 'ana', canal)).toBe(false);
    expect(ptPodeDesenhar(s, 'ana', canal, true)).toBe(true);
    expect(ptPodeDesenhar(s, 'caio', canal, true)).toBe(false);
    s = R(s, { type: 'next' });
    expect(ptPodeDesenhar(s, 'ana', canal, true)).toBe(false);
    expect(ptPodeDesenhar(s, 'caio', canalPartes(2))).toBe(true);
    expect(ptPodeDesenhar(s, 'caio', canal)).toBe(false);
    // fora do jogo
    expect(ptPodeDesenhar(room(), 'ana', canal)).toBe(false);
  });

  it('ptMostraTracos: ao vivo, sempre; com ao vivo desligado, só depois da revelação', () => {
    const vivo = started(['Ana'], { aoVivo: true });
    expect(ptMostraTracos(G(vivo))).toBe(true);
    expect(ptMostraTracos(G(todosProntos(vivo)))).toBe(true);
    const cego = started(['Ana'], { aoVivo: false, rodadas: 1 });
    expect(ptMostraTracos(G(cego))).toBe(false);
    expect(ptMostraTracos(G(R(cego, { type: 'skip' })))).toBe(false);
    const revelado = todosProntos(cego);
    expect(ptMostraTracos(G(revelado))).toBe(true);
    expect(ptMostraTracos(G(R(revelado, { type: 'next' })))).toBe(true);
    expect(V(cego, 'ana').aoVivo).toBe(false);
  });
});

describe('ptFiltrarOps: no Monstro, cada um só mexe no que é dele, na área dele', () => {
  /** um objeto como o quadro com área manda: recorte = a área em unidades da folha */
  const obj = (a: Area, extra: Record<string, unknown> = {}) =>
    ({ type: 'TracoQuadro', left: 10, top: 10, recorte: { x: a.x * LADO, y: a.y * LADO, w: a.w * LADO, h: a.h * LADO }, ...extra });

  it('aceita add, mod e del dos próprios objetos dentro da própria área', () => {
    const s = started(['Ana', 'Bia']);
    const a = G(s).areas.ana!;
    const ops: OpQuadro[] = [
      { t: 'add', id: 'ana:x1:1', obj: obj(a) },
      { t: 'mod', id: 'ana:x1:1', obj: obj(a, { left: 30 }) },
      { t: 'del', ids: ['ana:x1:1'] },
    ];
    expect(ptFiltrarOps(G(s), 'ana', ops)).toEqual(ops);
  });

  it('recusa limpar, objetos e ids de outro jogador e recorte diferente da área (ou sem recorte)', () => {
    const s = started(['Ana', 'Bia']);
    const a = G(s).areas.ana!, b = G(s).areas.bia!;
    const ops: OpQuadro[] = [
      { t: 'limpar' },
      { t: 'add', id: 'bia:y1:1', obj: obj(a) },
      { t: 'mod', id: 'bia:y1:1', obj: obj(b) },
      { t: 'add', id: 'ana:x1:2', obj: obj(b) },
      { t: 'add', id: 'ana:x1:3', obj: { type: 'TracoQuadro' } },
      { t: 'add', id: 'ana:x1:4', obj: obj({ x: 0, y: 0, w: 1, h: 1 }) },
      { t: 'add', id: 'ana:x1:5', obj: { ...obj(a), recorte: { ...obj(a).recorte, w: '384' } } },
      { t: 'add', id: 'anabela:1', obj: obj(a) },
      { t: 'del', ids: ['bia:y1:1', 'ana:x1:1', 'h:z:1'] },
      { t: 'del', ids: ['bia:y1:2'] },
    ];
    expect(ptFiltrarOps(G(s), 'ana', ops)).toEqual([{ t: 'del', ids: ['ana:x1:1'] }]);
    // quem não tem área (entrou no meio) não mexe em nada
    const comCaio = R(s, { type: 'join', id: 'caio', name: 'Caio' });
    expect(ptFiltrarOps(G(comCaio), 'caio', [{ t: 'add', id: 'caio:c:1', obj: obj(a) }])).toEqual([]);
  });

  it('o recorte que o quadro põe confere com a área de qualquer divisão (frações como 1/3)', () => {
    const s = started(['Ana', 'Bia', 'Cris', 'Duda', 'Eva']);
    expect(Object.keys(G(s).areas)).toHaveLength(6);
    for (const [id, a] of Object.entries(G(s).areas)) {
      // como o motor do quadro faz: limita a 0..1 e multiplica pelo lado da folha
      const r = { x: Math.min(1, Math.max(0, a.x)) * LADO, y: Math.min(1, Math.max(0, a.y)) * LADO, w: Math.min(1, a.w) * LADO, h: Math.min(1, a.h) * LADO };
      const op: OpQuadro = { t: 'add', id: `${id}:s:1`, obj: { type: 'path', recorte: JSON.parse(JSON.stringify(r)) } };
      expect(ptFiltrarOps(G(s), id, [op]), id).toEqual([op]);
    }
  });
});

describe('relógio na visão', () => {
  it('com tempo, o relógio vale até a revelação, inclusive na folga depois do prazo (restante 0 não é "sem limite")', () => {
    let s = started(['Ana'], { tempo: 60 });
    expect(V(s, 'ana')).toMatchObject({ relogio: true, restante: 60_000 });
    // o prazo passou e a folga pros últimos traços está correndo: a rodada ainda não revelou
    now += 60_000 + PT_GRACA_MS - 1;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('desenhar');
    expect(V(s, 'ana')).toMatchObject({ relogio: true, restante: 0 });
    protocoloOk(s);
    now += 1;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('revelar');
    expect(V(s, 'ana')).toMatchObject({ relogio: false, restante: 0 });
  });

  it('sem limite de tempo, sem relógio, até o host encerrar (aí tem: os segundos pra terminar o traço)', () => {
    const s = started(['Ana'], { tempo: 0 });
    expect(V(s, 'ana')).toMatchObject({ relogio: false, restante: 0 });
    const enc = R(s, { type: 'skip' });
    expect(V(enc, 'ana')).toMatchObject({ relogio: true, encerrando: true, restante: PT_ENCERRAR_MS });
    protocoloOk(enc);
  });

  it('protocolo: `relogio` só booleano; host antigo (sem ele) continua valendo', () => {
    const v = viewFor(started(['Ana'], { tempo: 60 }), 'ana', now);
    const com = (relogio: unknown) => parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, relogio } } });
    expect(com(true)).not.toBeNull();
    expect(com(undefined)).not.toBeNull();
    for (const x of ['sim', 1, null]) expect(com(x)).toBeNull();
  });
});

describe('a chave do monstro montado (galeria do fim)', () => {
  it('é o canal sem a troca de personagem: vale a rodada inteira; baseDoCanal tira a troca e a rodada', () => {
    expect(chaveMontado(2, 'd3-')).toBe('d3-pt:2');
    expect(chaveMontado(1)).toBe('pt:1');
    for (const [canal, base] of [['d3-pt:2', 'd3-'], ['d3-t1-pt:2', 'd3-'], ['j2-d1-t2-pt:10', 'j2-d1-'], ['pt:1', ''], ['t1-pt:1', '']]) {
      expect(baseDoCanal(canal as string), canal).toBe(base);
    }
    expect(chaveMontado(2, baseDoCanal(canalPartes(2, 'd3-', 1)))).toBe(chaveMontado(2, baseDoCanal(canalPartes(2, 'd3-'))));
  });
});

// ---------- protocolo ----------

describe('protocolo', () => {
  it('a visão de cada jogador passa na validação em todos os passos', () => {
    let s = room(['Ana', 'Bia', 'Caio'], { rodadas: 1, aoVivo: false });
    protocoloOk(s);
    s = R(offline(s, 'caio'), { type: 'start' });
    protocoloOk(s);
    s = R(s, { type: 'skip' });
    protocoloOk(s);
    s = pronto(s, 'ana');
    protocoloOk(s);
    s = todosProntos(s);
    expect(G(s).passo).toBe('revelar');
    protocoloOk(s);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    protocoloOk(s);
  });

  it("mensagem 'pronto' do jogador: rodada inteira >= 0 e pronto booleano; só os campos conhecidos", () => {
    expect(parseClientMsg({ t: 'pronto', rodada: 1, pronto: true })).toEqual({ t: 'pronto', rodada: 1, pronto: true });
    expect(parseClientMsg({ t: 'pronto', rodada: 0, pronto: false, id: 'outro', extra: 1 })).toEqual({ t: 'pronto', rodada: 0, pronto: false });
    for (const rodada of [-1, 1.5, NaN, Infinity, '1', null, undefined]) {
      expect(parseClientMsg({ t: 'pronto', rodada, pronto: true })).toBeNull();
    }
    for (const p of ['sim', 1, 0, null, undefined]) expect(parseClientMsg({ t: 'pronto', rodada: 1, pronto: p })).toBeNull();
  });
});
