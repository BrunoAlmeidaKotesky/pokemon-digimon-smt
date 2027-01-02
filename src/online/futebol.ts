// Futebol (online): cada um entra num dos dois times e controla um jogador por vez; o computador joga com os outros. Passos:
// - times: cada um escolhe o lado e os personagens da sua cota; o time diz de onde vêm as vagas que sobram (time pronto
//   ou sorteio). Todos prontos: fecha os times.
// - bandeira (se o host deixou ligado): cada time desenha a sua, todos ao mesmo tempo no mesmo quadro. Os traços passam
//   pelo host fora deste estado (runtime.ts), só pra quem é do time; aqui fica quem já terminou.
// - escala: os dois times com os atributos sorteados pra esta partida; o time troca as posições e o host apita.
// - jogar: a partida roda no aparelho do host (futebol-mesa.ts), fora deste estado; aqui só chega o resumo do fim.
// - fim: placar e números; o host volta pros times e dá pra jogar de novo.
// Quem entra no meio assiste e joga a próxima; quem cai da sala é substituído pelo computador até voltar.
// Tudo puro: sorteio só com ctx.rand.
import { limparFiltros, type Filtros } from '../filtros/facetas';
import { listasComFiltro, problemaDoFiltro } from '../filtros/listas';
import { canalBandeira } from '../futebol/bandeira';
import { cotas, montarTimes, SORTEIO, type Base } from '../futebol/elenco';
import { comAtributos, porTimeCom, validarRegras, VERSAO_FUTEBOL, type Elenco, type RegrasFut, type ResumoFut } from '../futebol/jogo';
import { timePronto } from '../futebol/times';
import { POR_TIME, type Time } from '../futebol/tipos';
import type { Entry, FranchiseKey } from '../types';
import type { CorIO } from './corrida';
import type { Ctx, RoomState } from './types';

export type FutebolCfg = RegrasFut & { /** os times desenham a bandeira antes da partida */ bandeira: boolean; frs: FranchiseKey[]; filtros?: Filtros };
export const FUT_PADRAO: FutebolCfg = {
  ...validarRegras(null), bandeira: true, frs: ['pokemon', 'digimon', 'smt', 'persona', 'lol', 'mario', 'dk', 'zelda', 'minecraft', 'megaman', 'overwatch', 'marvel', 'dc'],
};
/** pessoas de um lado: o goleiro é sempre do computador */
export const FUT_LADO_MAX = POR_TIME.max - 1;

export function futSettings(c: Partial<FutebolCfg> | null | undefined): FutebolCfg {
  const filtros = limparFiltros(c?.filtros);
  return {
    ...validarRegras(c), bandeira: c?.bandeira !== false, frs: Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...FUT_PADRAO.frs],
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}

export interface FutebolGame {
  mode: 'futebol';
  jogo: number;
  regras: RegrasFut;
  frs: FranchiseKey[];
  filtros: Filtros;
  bandeira: boolean;
  passo: 'times' | 'bandeira' | 'escala' | 'jogar' | 'fim';
  lados: Record<string, Time>;
  bases: [Base, Base];
  escolhas: Record<string, Entry[]>;
  prontos: string[];
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  /** quantas partidas já foram montadas: cada uma tem um número */
  partida: number;
  elencos: [Elenco[], Elenco[]];
  bola: Entry | null;
  semente: number;
  /** quem controla alguém nesta partida, na ordem dos comandos */
  jogadores: { id: string; time: Time }[];
  resumo: ResumoFut | null;
  /** vitórias de cada um */
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}
export type FutebolAction =
  | { type: 'futLado'; id: string; jogo: number; time: Time }
  | { type: 'futBase'; id: string; jogo: number; time: Time; base: Base }
  | { type: 'futEscolher'; id: string; jogo: number; fr: FranchiseKey; nome: string; on: boolean }
  | { type: 'futPronto'; id: string; jogo: number; pronto: boolean }
  /** terminei a minha parte da bandeira (ou voltei a desenhar) */
  | { type: 'futBandeira'; id: string; jogo: number; partida: number; pronto: boolean }
  /** na escalação: troca dois do meu time de lugar */
  | { type: 'futTrocar'; id: string; jogo: number; time: Time; a: number; b: number }
  /** só do runtime do host, que roda a partida */
  | { type: 'futFim'; jogo: number; partida: number; resumo: ResumoFut };

const jogo = (s: RoomState, n?: number): FutebolGame | null => (s.phase === 'play' && s.game?.mode === 'futebol' && (n === undefined || s.game.jogo === n) ? s.game : null);
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);
const doLado = (s: RoomState, g: FutebolGame, t: Time) => s.players.filter(p => g.lados[p.id] === t).map(p => p.id);
/** Jogadores por time com a gente de agora. */
export const futN = (s: RoomState, g: FutebolGame) => porTimeCom(g.regras.n, noAr(s).map(id => g.lados[id] ?? 0));
/** Quantos personagens cada um escolhe: o time dividido por quem está nele. */
export function futCota(s: RoomState, g: FutebolGame, id: string): number {
  // quem caiu não guarda vaga (volta a contar quando voltar)
  const l = s.players.filter(p => g.lados[p.id] === (g.lados[id] ?? 0) && (p.online || p.id === id)).map(p => p.id), i = l.indexOf(id);
  return i < 0 ? 0 : cotas(futN(s, g), l.length)[i]!;
}

export function startFutebol(s: RoomState, ctx: Ctx, io: CorIO): boolean {
  const cfg = futSettings(s.cfg.futebol);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia pro sorteio.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  const filtro = problemaDoFiltro(cfg.frs, ctx.lists, cfg.filtros, ctx.catalogos ?? {}, io.label);
  if (filtro) return aviso(filtro);
  const { frs, filtros = {}, bandeira, ...regras } = cfg;
  const g: FutebolGame = {
    mode: 'futebol', jogo: s.nextSeq++, regras, frs, filtros, bandeira, passo: 'times', lados: {}, bases: [SORTEIO, SORTEIO], escolhas: {}, prontos: [], recusas: {},
    partida: 0, elencos: [[], []], bola: null, semente: 0, jogadores: [], resumo: null, placar: {}, apelidos: {},
  };
  s.game = g;
  s.phase = 'play'; s.vote = null; s.notice = '';
  acolher(s, g);
  return true;
}
/** Todo mundo num time: quem chega vai pro que tem menos gente. */
function acolher(s: RoomState, g: FutebolGame) {
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    g.lados[p.id] ??= doLado(s, g, 0).length > doLado(s, g, 1).length ? 1 : 0;
  }
}
/** Mudou a divisão: ninguém fica com mais do que a cota. */
function aparar(s: RoomState, g: FutebolGame) {
  for (const id of Object.keys(g.escolhas)) { const l = g.escolhas[id]!, c = futCota(s, g, id); if (l.length > c) g.escolhas[id] = l.slice(0, c); }
}

export function futAcao(s: RoomState, a: FutebolAction, ctx: Ctx): boolean {
  const g = jogo(s, a.jogo);
  if (!g) return false;
  if (a.type === 'futFim') {
    if (g.passo !== 'jogar' || a.partida !== g.partida) return false;
    g.passo = 'fim'; g.resumo = a.resumo;
    for (const p of g.jogadores) if (p.time === a.resumo.vence) g.placar[p.id] = (g.placar[p.id] ?? 0) + 1;
    return true;
  }
  const eu = s.players.find(p => p.id === a.id);
  if (!eu) return false;
  const manda = (t: Time) => futManda(s, g, a.id, t);
  if (a.type === 'futTrocar') {
    const l = g.elencos[a.time];
    if (g.passo !== 'escala' || !manda(a.time) || a.a === a.b || !l[a.a] || !l[a.b]) return false;
    [l[a.a], l[a.b]] = [l[a.b]!, l[a.a]!];
    return true;
  }
  if (a.type === 'futBandeira') {
    if (g.passo !== 'bandeira' || a.partida !== g.partida || g.prontos.includes(a.id) === a.pronto) return false;
    marcar(g, a.id, a.pronto);
    conferir(s, g, ctx);
    return true;
  }
  if (g.passo !== 'times') return false;
  switch (a.type) {
    case 'futLado':
      if (g.lados[a.id] === a.time || g.prontos.includes(a.id) || doLado(s, g, a.time).length >= FUT_LADO_MAX) return false;
      g.lados[a.id] = a.time;
      aparar(s, g);
      return true;
    case 'futBase':
      if (!manda(a.time) || g.bases[a.time] === a.base || (a.base !== SORTEIO && !timePronto(a.base))) return false;
      g.bases[a.time] = a.base;
      return true;
    case 'futEscolher': {
      if (g.prontos.includes(a.id)) return false;
      const minhas = g.escolhas[a.id] ?? [], tem = minhas.some(e => e.fr === a.fr && e.name === a.nome);
      if (!a.on) { if (!tem) return false; g.escolhas[a.id] = minhas.filter(e => e.fr !== a.fr || e.name !== a.nome); return true; }
      if (tem || minhas.length >= futCota(s, g, a.id)) return false;
      const it = ctx.lists[a.fr]?.find(x => x.name === a.nome);
      const pego = Object.values(g.escolhas).some(l => l.some(e => e.fr === a.fr && e.name === a.nome));
      if (!it || pego) { g.recusas[a.id] = { fr: a.fr, nome: a.nome }; return true; }
      g.escolhas[a.id] = [...minhas, { ...it, fr: a.fr }];
      delete g.recusas[a.id];
      return true;
    }
    case 'futPronto':
      if (g.prontos.includes(a.id) === a.pronto) return false;
      marcar(g, a.id, a.pronto);
      s.notice = '';
      conferir(s, g, ctx);
      return true;
  }
}
const marcar = (g: FutebolGame, id: string, pronto: boolean) => { g.prontos = pronto ? [...g.prontos, id] : g.prontos.filter(x => x !== id); };
function conferir(s: RoomState, g: FutebolGame, ctx: Ctx) {
  if (!g.prontos.length || !noAr(s).every(id => g.prontos.includes(id))) return;
  if (g.passo === 'times') escalar(s, g, ctx);
  else if (g.passo === 'bandeira') g.passo = 'escala';
}
/** Quem decide pelo time: quem é dele e, no time em que não há ninguém, o host. */
const futManda = (s: RoomState, g: FutebolGame, id: string, t: Time) => g.lados[id] === t || (!!s.players.find(p => p.id === id)?.host && !doLado(s, g, t).length);
/** Pro runtime: os quadros de bandeira abertos pra esta pessoa agora. */
export const futCanais = (s: RoomState, g: FutebolGame, id: string): string[] =>
  (g.passo === 'bandeira' ? ([0, 1] as const).filter(t => futManda(s, g, id, t)).map(t => canalBandeira(g.jogo, t)) : []);
/** Pro runtime: pode mandar traços pra este quadro agora? `atrasado`: o desenho acabou de fechar e o último traço ainda chega. */
export function futPodeDesenhar(s: RoomState, id: string, canal: string, atrasado = false): boolean {
  const g = jogo(s);
  return !!g && (g.passo === 'bandeira' || (atrasado && g.passo === 'escala')) && ([0, 1] as const).some(t => canal === canalBandeira(g.jogo, t) && futManda(s, g, id, t));
}
/** Fecha os times e sorteia os atributos. */
function escalar(s: RoomState, g: FutebolGame, ctx: Ctx): void {
  const n = futN(s, g), listas = listasComFiltro(ctx.lists, g.filtros, ctx.catalogos ?? {});
  const sorteio = Object.fromEntries(g.frs.map(fr => [fr, (listas[fr] ?? []).map((it): Entry => ({ ...it, fr }))]));
  const acha = (fr: string, nome: string): Entry | undefined => { const it = ctx.lists[fr]?.find(x => x.name === nome); return it && { ...it, fr }; };
  // um de cada pessoa por vez, pra ninguém ficar com todas as vagas da frente
  const pedido = (t: Time) => {
    const ls = doLado(s, g, t).map(id => g.escolhas[id] ?? []), escolhidos: Entry[] = [];
    for (let i = 0; i < POR_TIME.max; i++) for (const l of ls) if (l[i]) escolhidos.push(l[i]!);
    return { base: g.bases[t], escolhidos };
  };
  const ts = montarTimes(n, [pedido(0), pedido(1)], sorteio, acha, ctx.rand);
  if (ts[0].length < n || ts[1].length < n) { g.prontos = []; s.notice = 'Faltam personagens pra completar os times. O host precisa marcar mais franquias.'; return; }
  const usados = new Set(ts.flat().map(e => e.fr + e.name)), bolas = (ctx.lists.bakugan ?? []).filter(b => !usados.has('bakugan' + b.name));
  const livre = Object.values(sorteio).flat();
  const b = bolas.length ? { ...bolas[Math.floor(ctx.rand() * bolas.length)]!, fr: 'bakugan' } : livre[Math.floor(ctx.rand() * livre.length)];
  g.elencos = [comAtributos(ts[0], ctx.rand), comAtributos(ts[1], ctx.rand)];
  g.bola = b ?? null;
  g.semente = Math.floor(ctx.rand() * 2 ** 31);
  g.partida++;
  g.passo = g.bandeira ? 'bandeira' : 'escala'; g.prontos = []; g.resumo = null; g.recusas = {};
  s.notice = '';
}
/** O host segue: da escalação pro jogo, do fim pros times de novo. */
export function futNext(s: RoomState): boolean {
  const g = jogo(s);
  if (g?.passo === 'escala') {
    // cada lado comporta a gente que cabe na linha; quem entrou depois da escalação pode sobrar pra próxima
    const vaga = [g.elencos[0].length - 1, g.elencos[1].length - 1];
    g.jogadores = s.players.filter(p => p.online).map(p => ({ id: p.id, time: g.lados[p.id] ?? 0 })).filter(p => vaga[p.time]!-- > 0);
    g.passo = 'jogar';
  } else if (g?.passo === 'fim') { g.passo = 'times'; g.prontos = []; } else return false;
  return true;
}
/** O host segue sem esperar quem falta, ou refaz os times na escalação. */
export function futPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (g?.passo === 'times') escalar(s, g, ctx);
  else if (g?.passo === 'bandeira') g.passo = 'escala';
  else if (g?.passo === 'escala') { g.passo = 'times'; g.prontos = []; } else return false;
  return true;
}
/** Alguém entrou, voltou, caiu ou saiu. */
export function futMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  const aqui = (id: string) => s.players.some(p => p.id === id);
  for (const id of Object.keys(g.lados)) if (!aqui(id)) { delete g.lados[id]; delete g.escolhas[id]; delete g.recusas[id]; }
  acolher(s, g);
  g.prontos = g.prontos.filter(aqui);
  if (g.passo === 'times') aparar(s, g);
  conferir(s, g, ctx);
}

// ---------- visão ----------
export interface FutebolView {
  mode: 'futebol';
  versao: number;
  jogo: number;
  regras: RegrasFut;
  passo: FutebolGame['passo'];
  /** jogadores por time */
  n: number;
  lados: Record<string, Time>;
  bases: [Base, Base];
  /** quantos eu escolho, os meus e os que o meu time já tem */
  cota: number;
  minhas: { fr: FranchiseKey; nome: string }[];
  doTime: { id: string; nomes: string[] }[];
  /** quantos o outro time já escolheu */
  outros: number;
  recusa: { fr: FranchiseKey; nome: string } | null;
  prontos: string[];
  partida: number;
  elencos: [Elenco[], Elenco[]];
  bola: Entry | null;
  semente: number;
  jogadores: { id: string; nome: string; time: Time }[];
  resumo: ResumoFut | null;
  placar: { id: string; nome: string; pontos: number }[];
}
export function futView(s: RoomState, g: FutebolGame, pid: string): FutebolView {
  const nome = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?', meu = g.lados[pid] ?? 0, montado = g.passo !== 'times';
  return {
    mode: 'futebol', versao: VERSAO_FUTEBOL, jogo: g.jogo, regras: { ...g.regras }, passo: g.passo, n: montado ? g.elencos[0].length : futN(s, g), lados: { ...g.lados }, bases: [...g.bases],
    cota: futCota(s, g, pid), minhas: (g.escolhas[pid] ?? []).map(e => ({ fr: e.fr, nome: e.name })),
    doTime: doLado(s, g, meu).map(id => ({ id, nomes: (g.escolhas[id] ?? []).map(e => e.name) })),
    outros: doLado(s, g, meu ? 0 : 1).reduce((a, id) => a + (g.escolhas[id]?.length ?? 0), 0),
    recusa: g.recusas[pid] ? { ...g.recusas[pid] } : null, prontos: [...g.prontos], partida: g.partida,
    elencos: montado ? structuredClone(g.elencos) : [[], []], bola: montado && g.bola ? { ...g.bola } : null, semente: g.semente,
    jogadores: montado ? g.jogadores.map(p => ({ ...p, nome: nome(p.id) })) : [],
    resumo: g.passo === 'fim' ? structuredClone(g.resumo) : null,
    placar: Object.keys(g.placar).filter(id => s.players.some(p => p.id === id)).map(id => ({ id, nome: nome(id), pontos: g.placar[id] ?? 0 })).sort((a, b) => b.pontos - a.pontos),
  };
}
