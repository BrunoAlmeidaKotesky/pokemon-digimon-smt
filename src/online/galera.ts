// Top da galera (só online): em vez de sorteio, cada um escolhe até X personagens de cada franquia (em segredo, numa
// grade com busca e filtros). As escolhas de todos se juntam (repetido entra uma vez só) e viram um ranking às cegas
// por franquia, com a mesma votação da posição do modo Ranking (Vote.pos). No fim, os 3 primeiros de cada franquia
// disputam o ranking final. Lógica pura: o sorteio da ordem usa ctx.rand; a votação é aberta pelo room.ts (GalIO).
import { shuffle } from '../core/random';
import { rankDone, rankPlace, type Rank, type RankTop } from '../core/rank';
import type { Entry, FranchiseKey } from '../types';
import type { Action, Ctx, GaleraGame, GaleraView, OnlineConfig, RoomState } from './types';

/** Quantos personagens cada um escolhe por franquia: mínimo e máximo. */
export const GAL_X = { min: 1, max: 10 } as const;
/** Quantos de cada franquia vão pra final. */
export const GAL_FINALISTAS = 3;
export const GAL_PADRAO: OnlineConfig['galera'] = { frs: ['pokemon', 'digimon'], x: 3 };

export interface GalIO {
  /** abre a votação da posição do personagem da vez (ranking acabado = sem votação) */
  abrir: (s: RoomState, r: Rank) => void;
  label: (k: FranchiseKey) => string;
}

/** X dentro dos limites (o que não for número vira o padrão). */
export function galX(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(GAL_X.max, Math.max(GAL_X.min, Math.round(n))) : GAL_PADRAO.x;
}

const jogo = (s: RoomState): GaleraGame | null => (s.phase === 'play' && s.game?.mode === 'galera' ? s.game : null);
const total = (g: GaleraGame, id: string): number => Object.values(g.escolhas[id] ?? {}).reduce((n, l) => n + l.length, 0);

export function startGalera(s: RoomState, ctx: Ctx, io: GalIO): boolean {
  const avisar = (msg: string) => { s.notice = msg; return true; };
  const cfg = s.cfg.galera;
  const raw: unknown[] = Array.isArray(cfg?.frs) ? cfg.frs : [];
  if (!raw.length) return avisar('Escolha pelo menos uma franquia.');
  if (raw.some(k => typeof k !== 'string')) return avisar('Franquia desconhecida no Top da galera.');
  const frs = [...new Set(raw as FranchiseKey[])];
  const falta = frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return avisar(`Lista de ${io.label(falta)} ainda não carregou.`);
  s.game = {
    mode: 'galera', jogo: s.nextSeq++, frs, x: galX(cfg.x), passo: 'escolher',
    escolhas: {}, prontos: [], recusas: {}, autores: {}, rank: null, final: null,
  };
  s.vote = null;
  s.phase = 'play';
  s.notice = '';
  return true;
}

/** Marca ou desmarca um personagem. Nome que não está na lista do host fica anotado, pra tela de quem escolheu avisar. */
export function galEscolher(s: RoomState, a: Extract<Action, { type: 'galEscolher' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !g.frs.includes(a.fr)) return false;
  if (!s.players.some(p => p.id === a.id) || g.prontos.includes(a.id)) return false;
  const minhas = (g.escolhas[a.id] ??= {});
  const lista = (minhas[a.fr] ??= []);
  const i = lista.findIndex(e => e.name === a.nome);
  if (!a.on) {
    if (i < 0) return false;
    lista.splice(i, 1);
    delete g.recusas[a.id];
    return true;
  }
  if (i >= 0 || lista.length >= g.x) return false;
  const it = ctx.lists[a.fr]?.find(x => x.name === a.nome);
  if (!it) {
    g.recusas[a.id] = { fr: a.fr, nome: a.nome };
    return true;
  }
  lista.push({ ...it, fr: a.fr });
  delete g.recusas[a.id];
  return true;
}

/** Terminei de escolher (precisa de pelo menos um personagem) ou voltei a mexer. Todos prontos: o ranking começa. */
export function galPronto(s: RoomState, a: Extract<Action, { type: 'galPronto' }>, ctx: Ctx, io: GalIO): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !s.players.some(p => p.id === a.id)) return false;
  if (g.prontos.includes(a.id) === a.pronto || (a.pronto && !total(g, a.id))) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(id => id !== a.id);
  s.notice = '';
  seTodosProntos(s, g, ctx, io);
  return true;
}

/** Alguém entrou, voltou, caiu ou saiu: quem saiu leva as escolhas; quem caiu não segura os outros. */
export function galMudou(s: RoomState, ctx: Ctx, io: GalIO): void {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher') return;
  const naSala = new Set(s.players.map(p => p.id));
  g.prontos = g.prontos.filter(id => naSala.has(id));
  for (const id of Object.keys(g.escolhas)) if (!naSala.has(id)) delete g.escolhas[id];
  for (const id of Object.keys(g.recusas)) if (!naSala.has(id)) delete g.recusas[id];
  seTodosProntos(s, g, ctx, io);
}

function seTodosProntos(s: RoomState, g: GaleraGame, ctx: Ctx, io: GalIO): void {
  // alguém precisa ter dito "pronto": a sala inteira cair não começa o ranking sozinha
  if (g.prontos.length && s.players.every(p => !p.online || g.prontos.includes(p.id))) montar(s, g, ctx, io);
}

/** O host começa sem esperar: vale o que cada um já marcou, pronto ou não. */
export function galPular(s: RoomState, ctx: Ctx, io: GalIO): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher') return false;
  if (!s.players.some(p => total(g, p.id))) {
    s.notice = 'Ninguém escolheu personagem ainda.';
    return true;
  }
  montar(s, g, ctx, io);
  return true;
}

/** Um top com esses personagens em ordem sorteada; com um só, ele já fica no 1º lugar (não tem o que votar). */
function topDe(fr: FranchiseKey | null, pool: Entry[], rand: () => number): RankTop {
  return pool.length === 1 ? { fr, slots: [pool[0] as Entry], queue: [] } : { fr, slots: pool.map(() => null), queue: shuffle([...pool], rand) };
}
/** Pula os tops que não têm votação (um personagem só). */
function pularProntos(r: Rank): void {
  while (r.tops[r.cur] && !r.tops[r.cur]!.queue.length) r.cur++;
}

/** Junta as escolhas de todos: um top por franquia (franquia que ninguém escolheu fica de fora). */
function montar(s: RoomState, g: GaleraGame, ctx: Ctx, io: GalIO): void {
  const tops: RankTop[] = [];
  for (const fr of g.frs) {
    const pool = new Map<string, Entry>();
    const autores: [string, string[]][] = [];
    for (const p of s.players) {
      for (const e of g.escolhas[p.id]?.[fr] ?? []) {
        if (!pool.has(e.name)) {
          pool.set(e.name, e);
          autores.push([e.name, []]);
        }
        autores.find(x => x[0] === e.name)![1].push(p.name);
      }
    }
    if (!pool.size) continue;
    g.autores[fr] = autores;
    tops.push(topDe(fr, [...pool.values()], ctx.rand));
  }
  g.rank = { size: Math.max(...tops.map(t => t.slots.length)), mix: false, tops, cur: 0 };
  g.passo = 'ranking';
  g.recusas = {};
  s.notice = '';
  pularProntos(g.rank);
  seguir(s, g, io);
}

/** Abre a próxima votação ou, com o ranking acabado, passa pra prévia da final ou pro fim. */
function seguir(s: RoomState, g: GaleraGame, io: GalIO): void {
  const r = g.passo === 'final' ? g.final : g.rank;
  if (!r) return;
  if (!rankDone(r)) {
    io.abrir(s, r);
    return;
  }
  s.vote = null;
  // com uma franquia só, o top dela já é o resultado
  g.passo = g.passo === 'ranking' && r.tops.length > 1 ? 'previa' : 'fim';
}

/** Os que passam pra final: os primeiros de cada top, na ordem das franquias. */
export const galFinalistas = (tops: readonly { slots: (Entry | null)[] }[]): Entry[] =>
  tops.flatMap(t => t.slots.slice(0, GAL_FINALISTAS).filter((e): e is Entry => !!e));

/** "Próximo" do host: trava o personagem na posição que venceu; na prévia, começa a final. */
export function galNext(s: RoomState, ctx: Ctx, io: GalIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'previa' && g.rank) {
    const t = topDe(null, galFinalistas(g.rank.tops), ctx.rand);
    g.final = { size: t.slots.length, mix: true, tops: [t], cur: 0 };
    g.passo = 'final';
    s.notice = '';
    seguir(s, g, io);
    return true;
  }
  const r = g.passo === 'final' ? g.final : g.passo === 'ranking' ? g.rank : null;
  if (!r || !s.vote?.result || !rankPlace(r, s.vote.result.win)) return false;
  s.notice = '';
  pularProntos(r);
  seguir(s, g, io);
  return true;
}

const autoresDe = (g: GaleraGame, e: Entry | null | undefined): string[] => (e ? [...(g.autores[e.fr]?.find(x => x[0] === e.name)?.[1] ?? [])] : []);
const topView = (t: RankTop) => ({ fr: t.fr, slots: t.slots.map(e => (e ? { ...e } : null)), left: t.queue.length });

/** Cada um vê só as próprias escolhas (dos outros, quantas); a fila dos rankings não sai do host. */
export function galView(s: RoomState, g: GaleraGame, pid: string): GaleraView {
  const tops = g.rank?.tops ?? [];
  const campeao = g.passo === 'fim' ? (g.final?.tops[0] ?? tops[0])?.slots[0] : null;
  return {
    mode: 'galera',
    jogo: g.jogo,
    frs: [...g.frs],
    x: g.x,
    passo: g.passo,
    prontos: [...g.prontos],
    contagem: s.players.map(p => ({ id: p.id, n: total(g, p.id) })),
    minhas: Object.fromEntries(g.frs.map(fr => [fr, (g.escolhas[pid]?.[fr] ?? []).map(e => e.name)])),
    recusa: g.recusas[pid] ? { ...g.recusas[pid]! } : null,
    tops: tops.map(topView),
    cur: g.rank?.cur ?? 0,
    final: g.final ? topView(g.final.tops[0]!) : null,
    // quem escolheu o personagem da vez só aparece depois da votação dele (e no fim, quem escolheu o campeão)
    autores: autoresDe(g, s.vote ? (s.vote.result ? s.vote.items[0] : null) : campeao),
  };
}
