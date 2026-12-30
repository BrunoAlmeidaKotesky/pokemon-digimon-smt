// Corrida de bolinhas (só online): os personagens que cada um escolheu viram bolinhas e correm sozinhas numa pista
// gerada; antes de cada corrida, todos palpitam quem chega em 1º, 2º e 3º. Passos:
// - escolher: cada um escolhe, em segredo, até X personagens no total. Repetido entra uma vez só, com todos os donos.
//   Com menos de MIN_BOLINHAS, o site completa com convidados sorteados.
// - palpite: a pista aparece; cada um monta o seu top 3 (dá pra trocar até todos mandarem).
// - correr: o host corre a corrida inteira de uma vez (correr, em src/bolinhas) e só manda a semente; cada aparelho
//   repete a mesma corrida na tela. O resultado sai do host quando a última chega.
// - resultado: pódio, ordem, palpites e pontos. Depois, outra pista com os mesmos personagens, ou o fim.
// Segredo: a semente da pista sai no palpite; a da corrida, só na largada (com ela dá pra saber quem ganha).
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now.
import { correr, sortearPista } from '../bolinhas/corrida';
import { CEUS, CONTAGEM_MS, MAX_BOLINHAS, VERSAO_BOLINHAS, type CeuCfg, type Dificuldade, type Tamanho } from '../bolinhas/tipos';
import { shuffle } from '../core/random';
import { limparFiltros } from '../filtros/facetas';
import type { Entry, FranchiseKey } from '../types';
import type { Action, CorBolinha, CorPalpite, CorridaGame, CorridaView, Ctx, OnlineConfig, RoomState } from './types';

/** Personagens por pessoa (no total, somando as franquias). */
export const COR_X = { min: 1, max: 5, def: 2 } as const;
/** Corridas por jogo (vale pros dois modos de bolinhas). */
export const BOL_CORRIDAS = { min: 1, max: 5, def: 3 } as const;
export const BOL_TAMANHOS: readonly Tamanho[] = ['curta', 'media', 'longa'];
export const BOL_DIFICULDADES: readonly Dificuldade[] = ['facil', 'media', 'dificil'];
/** O céu: um sorteado por corrida (sai da semente da pista, igual pra todos) ou sempre o mesmo. */
export const BOL_CEUS: readonly CeuCfg[] = ['sorteado', ...CEUS];
/** Segundos pra dar o palpite (0 = sem limite). */
export const COR_TEMPOS = [30, 45, 60, 90, 0] as const;
/** Com menos bolinhas que isso, entram convidados; com menos de 3 não tem pódio. */
export const MIN_BOLINHAS = 6;
/** Depois que a última chega, a tela ainda mostra a chegada por este tempo. */
export const COR_FOLGA_MS = 1500;
/** Pontos: personagem no lugar certo, no pódio mas em outro lugar, e o bônus de acertar os três. */
export const COR_PONTOS = { exato: 3, podio: 1, tres: 3 } as const;
export const COR_PADRAO: OnlineConfig['corrida'] = {
  frs: ['pokemon', 'digimon'], x: COR_X.def, corridas: BOL_CORRIDAS.def, tamanho: 'media', dificuldade: 'media', ceu: 'sorteado', tempoPalpite: 60,
};

export interface CorIO {
  label: (k: FranchiseKey) => string;
}

export const inteiroEntre = (x: unknown, l: { min: number; max: number; def: number }): number =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(l.max, Math.max(l.min, Math.round(x))) : l.def;
/** O que os dois modos de bolinhas têm em comum na configuração (franquias, corridas, pista e céu), dentro dos limites. */
export function baseSettings(c: Partial<OnlineConfig['corrida'] | OnlineConfig['pilotos']> | null | undefined) {
  const filtros = limparFiltros(c?.filtros);
  return {
    frs: Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...COR_PADRAO.frs],
    corridas: inteiroEntre(c?.corridas, BOL_CORRIDAS),
    tamanho: BOL_TAMANHOS.includes(c?.tamanho as Tamanho) ? (c?.tamanho as Tamanho) : COR_PADRAO.tamanho,
    dificuldade: BOL_DIFICULDADES.includes(c?.dificuldade as Dificuldade) ? (c?.dificuldade as Dificuldade) : COR_PADRAO.dificuldade,
    ceu: BOL_CEUS.includes(c?.ceu as CeuCfg) ? (c?.ceu as CeuCfg) : COR_PADRAO.ceu,
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}
/** Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai). */
export function corSettings(c: Partial<OnlineConfig['corrida']> | null | undefined): OnlineConfig['corrida'] {
  return {
    ...baseSettings(c),
    x: inteiroEntre(c?.x, COR_X),
    tempoPalpite: (COR_TEMPOS as readonly unknown[]).includes(c?.tempoPalpite) ? (c?.tempoPalpite as number) : COR_PADRAO.tempoPalpite,
  };
}
/** Quantos personagens cada um põe na pista: o da configuração, ou menos quando a sala é grande (limite de bolinhas). */
export const corX = (x: number, jogadores: number): number => Math.max(1, Math.min(x, Math.floor(MAX_BOLINHAS / Math.max(1, jogadores))));

const jogo = (s: RoomState): CorridaGame | null => (s.phase === 'play' && s.game?.mode === 'corrida' ? s.game : null);
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
const igual = (a: Entry, b: Entry) => a.fr === b.fr && a.name === b.name;

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startCorrida(s: RoomState, ctx: Ctx, io: CorIO): boolean {
  const cfg = corSettings(s.cfg.corrida);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (cfg.frs.reduce((n, k) => n + (ctx.lists[k]?.length ?? 0), 0) < 3) return aviso('Poucos personagens pra uma corrida: precisa de pelo menos 3.');
  s.game = {
    mode: 'corrida', jogo: s.nextSeq++, frs: cfg.frs, x: corX(cfg.x, s.players.length), xCfg: cfg.x, corridas: cfg.corridas,
    tamanho: cfg.tamanho, dificuldade: cfg.dificuldade, tempoPalpite: cfg.tempoPalpite,
    passo: 'escolher', escolhas: {}, prontos: [], recusas: {}, bolinhas: [], corrida: 0, pista: null, prazo: 0,
    palpites: {}, semente: 0, inicio: 0, resultado: null, ganhos: {}, historico: [],
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  return true;
}

// ---------- escolher ----------

/** Marca ou desmarca um personagem. Nome que não está na lista do host fica anotado, pra tela de quem escolheu avisar. */
export function corEscolher(s: RoomState, a: Extract<Action, { type: 'corEscolher' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !g.frs.includes(a.fr)) return false;
  if (!naSala(s, a.id) || g.prontos.includes(a.id)) return false;
  const lista = (g.escolhas[a.id] ??= []);
  const i = lista.findIndex(e => e.fr === a.fr && e.name === a.nome);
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

/** Terminei de escolher (precisa de pelo menos um) ou voltei a mexer. Todos no ar prontos: monta as bolinhas. */
export function corPronto(s: RoomState, a: Extract<Action, { type: 'corPronto' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  if (g.prontos.includes(a.id) === a.pronto || (a.pronto && !g.escolhas[a.id]?.length)) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(id => id !== a.id);
  s.notice = '';
  conferir(s, g, ctx);
  return true;
}

/** Fecha as escolhas: junta os repetidos (com todos os donos), completa com convidados e abre a primeira corrida. */
function montar(s: RoomState, g: CorridaGame, ctx: Ctx) {
  const b: CorBolinha[] = [];
  // a primeira escolha de cada um, depois a segunda...: se passar do limite, sobra a última escolha, não uma pessoa
  for (let v = 0; v < COR_X.max; v++) {
    for (const p of s.players) {
      const e = g.escolhas[p.id]?.[v];
      if (!e) continue;
      const ja = b.find(x => igual(x.e, e));
      if (ja) ja.donos.push(p.id);
      else if (b.length < MAX_BOLINHAS) b.push({ e, donos: [p.id] });
    }
  }
  // uma franquia de cada vez, em ordem sorteada: lista grande não toma todas as vagas
  const filas = shuffle([...g.frs], ctx.rand).map(fr => shuffle([...(ctx.lists[fr] ?? [])], ctx.rand).map((it): Entry => ({ ...it, fr })));
  while (b.length < MIN_BOLINHAS && filas.some(f => f.length)) {
    for (const f of filas) {
      const e = f.pop();
      if (e && b.length < MIN_BOLINHAS && !b.some(x => igual(x.e, e))) b.push({ e, donos: [] });
    }
  }
  g.bolinhas = b;
  g.recusas = {};
  abrirPalpite(g, ctx);
}

// ---------- palpite ----------

function abrirPalpite(g: CorridaGame, ctx: Ctx) {
  g.corrida++;
  g.passo = 'palpite';
  // embaralha a cada corrida: o lugar na largada não é sempre o mesmo
  g.bolinhas = shuffle([...g.bolinhas], ctx.rand);
  g.pista = sortearPista(ctx.rand, g.tamanho, g.dificuldade);
  g.palpites = {};
  g.ganhos = {};
  g.resultado = null;
  g.semente = 0;
  g.inicio = 0;
  g.prazo = g.tempoPalpite > 0 ? ctx.now + g.tempoPalpite * 1000 : 0;
}

/** O meu top 3 (três bolinhas diferentes); dá pra trocar enquanto a fase está aberta. */
export function corPalpite(s: RoomState, a: Extract<Action, { type: 'corPalpite' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'palpite' || a.jogo !== g.jogo || a.corrida !== g.corrida || !naSala(s, a.id)) return false;
  const p = a.palpite;
  if (!Array.isArray(p) || p.length !== 3 || new Set(p).size !== 3) return false;
  if (!p.every(i => Number.isInteger(i) && i >= 0 && i < g.bolinhas.length)) return false;
  if (g.palpites[a.id]?.every((x, i) => x === p[i])) return false;
  g.palpites[a.id] = [p[0] as number, p[1] as number, p[2] as number];
  conferir(s, g, ctx);
  return true;
}

// ---------- corrida ----------

function largar(g: CorridaGame, ctx: Ctx) {
  g.passo = 'correr';
  g.prazo = 0;
  g.semente = Math.floor(ctx.rand() * 2 ** 31);
  g.resultado = correr(g.pista as NonNullable<CorridaGame['pista']>, g.semente, g.bolinhas.length);
  g.inicio = ctx.now + CONTAGEM_MS;
}

/** Pontos de um palpite com esta ordem de chegada. */
export function pontosDoPalpite(p: CorPalpite, ordem: readonly number[]): number {
  const podio = ordem.slice(0, 3);
  const exatos = p.filter((b, i) => podio[i] === b).length;
  const fora = p.filter((b, i) => podio[i] !== b && podio.includes(b)).length;
  return exatos * COR_PONTOS.exato + fora * COR_PONTOS.podio + (exatos === 3 ? COR_PONTOS.tres : 0);
}

function abrirResultado(g: CorridaGame) {
  const ordem = g.resultado?.ordem ?? [];
  g.passo = 'resultado';
  g.ganhos = Object.fromEntries(Object.entries(g.palpites).map(([id, p]) => [id, pontosDoPalpite(p, ordem)]));
  for (const [id, n] of Object.entries(g.ganhos)) g.placar[id] = (g.placar[id] ?? 0) + n;
  g.historico.push({ corrida: g.corrida, podio: ordem.slice(0, 3).map(i => ({ ...(g.bolinhas[i] as CorBolinha).e })) });
}

/** O host segue: outra corrida com os mesmos personagens, ou o fim. */
export function corNext(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'resultado') return false;
  s.notice = '';
  if (g.corrida >= g.corridas) g.passo = 'fim';
  else abrirPalpite(g, ctx);
  return true;
}

// ---------- fechar as fases ----------

function fecharFase(s: RoomState, g: CorridaGame, ctx: Ctx): boolean {
  if (g.passo === 'escolher') montar(s, g, ctx);
  else if (g.passo === 'palpite') largar(g, ctx);
  else if (g.passo === 'correr') abrirResultado(g);
  else return false;
  s.notice = '';
  return true;
}
/** O host segue sem esperar: com o que já foi escolhido, com os palpites que chegaram, ou direto pro resultado. */
export function corPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  return !!g && fecharFase(s, g, ctx);
}
/** O relógio do host: acabou o tempo do palpite, ou a corrida acabou na tela de todos. */
export const corVenceu = (g: CorridaGame, now: number): boolean =>
  g.passo === 'palpite' ? g.prazo > 0 && now >= g.prazo : g.passo === 'correr' && now >= g.inicio + (g.resultado?.duracao ?? 0) + COR_FOLGA_MS;
export function corTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  return !!g && corVenceu(g, ctx.now) && fecharFase(s, g, ctx);
}

/** Fecha sozinho quando todos no ar terminaram (alguém precisa ter feito: a sala inteira cair não anda sozinha). */
function conferir(s: RoomState, g: CorridaGame, ctx: Ctx) {
  const ar = noAr(s);
  const feito = g.passo === 'escolher' ? g.prontos : g.passo === 'palpite' ? Object.keys(g.palpites) : [];
  if (feito.length && ar.every(id => feito.includes(id))) fecharFase(s, g, ctx);
}

/**
 * Alguém entrou, voltou, caiu ou saiu. Quem cai não segura a fase; quem entra no meio já palpita. Quem o host removeu
 * leva as escolhas (antes de a corrida ser montada) e o palpite; as bolinhas dele continuam na pista.
 */
export function corMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
  }
  for (const m of [g.recusas, g.palpites]) for (const id of Object.keys(m)) if (!naSala(s, id)) delete m[id];
  if (g.passo === 'escolher') {
    for (const id of Object.keys(g.escolhas)) if (!naSala(s, id)) delete g.escolhas[id];
    g.prontos = g.prontos.filter(id => naSala(s, id));
    const x = corX(g.xCfg, s.players.length);
    if (x < g.x) s.notice = `Com ${s.players.length} jogadores, ${x === 1 ? 'cabe 1 personagem' : `cabem ${x} personagens`} por pessoa na pista.`;
    g.x = x;
    for (const l of Object.values(g.escolhas)) l.splice(x);
  }
  conferir(s, g, ctx);
}

// ---------- visão ----------

/** Quem está na sala, mais quem saiu com ponto; mais pontos primeiro (empate: a ordem da sala). */
export function placarDaSala(s: RoomState, g: { placar: Record<string, number>; apelidos: Record<string, string> }) {
  return Object.keys(g.placar)
    .filter(id => naSala(s, id) || (g.placar[id] ?? 0) > 0)
    .map(id => ({ id, nome: s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?', pontos: g.placar[id] ?? 0 }))
    .sort((a, b) => b.pontos - a.pontos);
}

export function corView(s: RoomState, g: CorridaGame, pid: string, now: number): CorridaView {
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const saiu = g.passo === 'resultado' || g.passo === 'fim';
  const largou = g.passo === 'correr' || saiu;
  const meu = g.palpites[pid];
  return {
    mode: 'corrida',
    versao: VERSAO_BOLINHAS,
    jogo: g.jogo,
    frs: [...g.frs],
    x: g.x,
    reduzido: g.x < g.xCfg,
    corridas: g.corridas,
    corrida: g.corrida,
    passo: g.passo,
    prontos: [...g.prontos],
    contagem: s.players.map(p => ({ id: p.id, n: g.escolhas[p.id]?.length ?? 0 })),
    minhas: (g.escolhas[pid] ?? []).map(e => ({ fr: e.fr, nome: e.name })),
    recusa: g.recusas[pid] ? { ...g.recusas[pid] } : null,
    bolinhas: g.bolinhas.map(b => ({ e: { ...b.e }, donos: b.donos.map(apelido), minha: b.donos.includes(pid) })),
    pista: g.pista ? { ...g.pista } : null,
    semente: largou ? g.semente : null,
    decorrido: largou ? now - g.inicio : 0,
    restante: g.prazo > 0 ? Math.max(0, g.prazo - now) : 0,
    relogio: g.prazo > 0,
    palpitaram: g.passo === 'palpite' ? Object.keys(g.palpites) : [],
    meuPalpite: meu ? [...meu] : null,
    resultado: saiu && g.resultado ? structuredClone(g.resultado) : null,
    palpites: saiu
      ? Object.entries(g.palpites)
        .map(([id, p]) => ({ id, nome: apelido(id), palpite: [...p] as CorPalpite, pontos: g.ganhos[id] ?? 0 }))
        .sort((a, b) => b.pontos - a.pontos)
      : null,
    historico: structuredClone(g.historico),
    placar: placarDaSala(s, g),
  };
}
