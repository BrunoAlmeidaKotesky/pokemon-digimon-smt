// Empurra-empurra: cada um é uma bolinha com um personagem dentro, numa arena que cai aos pedaços. Passos:
// - escolher: um personagem pra cada (podem repetir); quem não escolhe a tempo ganha um sorteado.
// - jogar: o aparelho do host roda a física de todos (empurra-mesa.ts) e avisa aqui quem caiu. Sobrou um, acabou.
// - resultado: a classificação e os pontos; dá pra trocar de personagem antes da próxima rodada. Depois, outra ou o fim.
// Os do computador entram junto com as pessoas e pontuam como elas. Joga quem está no ar na largada; quem entra no meio
// assiste e joga a próxima; quem cai da sala continua na rodada pelo computador, até voltar.
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now.
import { RITMOS, TAMANHOS_ARENA, VERSAO_EMPURRA, type RitmoArena, type TamanhoArena } from '../bolinhas/arena';
import { NIVEIS_BRIGA, type NivelBriga } from '../bolinhas/brigoes';
import { CONTAGEM_MS, type CeuCfg } from '../bolinhas/tipos';
import { shuffle } from '../core/random';
import { limparFiltros } from '../filtros/facetas';
import type { Entry } from '../types';
import { BOL_CEUS, COR_PADRAO, inteiroEntre, type CorIO } from './corrida';
import { PIL_CORES } from './pilotos';
import type { Action, Ctx, EmpLugar, EmpurraGame, EmpurraView, OnlineConfig, RoomState } from './types';

export const EMP_RODADAS = { min: 1, max: 9, def: 5 } as const;
/** adversários do computador */
export const EMP_CPUS = { min: 0, max: 9, def: 3 } as const;
/** bolinhas na arena, somando pessoas e computador */
export const EMP_MAX = 16;
/** Depois que sobra um, a tela ainda mostra a arena por este tempo. */
export const EMP_FESTA_MS = 2600;
/** Quem cai com menos disto de diferença caiu junto: divide o lugar. */
export const EMP_JUNTO_MS = 100;
/** Pontos a mais de quem vence a rodada; além deles, 1 por bolinha que caiu antes. */
export const EMP_VITORIA = 2;
export const EMP_PADRAO: OnlineConfig['empurra'] = {
  frs: [...COR_PADRAO.frs], rodadas: EMP_RODADAS.def, tamanho: 'media', ritmo: 'normal', ceu: 'sorteado', cpus: EMP_CPUS.def, nivel: 'normal',
};

const um = <T extends string>(l: readonly T[], x: unknown, d: T): T => (l.includes(x as T) ? (x as T) : d);
/** Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai). */
export function empSettings(c: Partial<OnlineConfig['empurra']> | null | undefined): OnlineConfig['empurra'] {
  const filtros = limparFiltros(c?.filtros);
  return {
    frs: Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...EMP_PADRAO.frs],
    rodadas: inteiroEntre(c?.rodadas, EMP_RODADAS),
    tamanho: um<TamanhoArena>(TAMANHOS_ARENA, c?.tamanho, EMP_PADRAO.tamanho),
    ritmo: um<RitmoArena>(RITMOS, c?.ritmo, EMP_PADRAO.ritmo),
    ceu: um<CeuCfg>(BOL_CEUS, c?.ceu, EMP_PADRAO.ceu),
    cpus: inteiroEntre(c?.cpus, EMP_CPUS),
    nivel: um<NivelBriga>(NIVEIS_BRIGA, c?.nivel, EMP_PADRAO.nivel),
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}

const jogo = (s: RoomState): EmpurraGame | null => (s.phase === 'play' && s.game?.mode === 'empurra' ? s.game : null);
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
const ehBot = (g: EmpurraGame, id: string) => g.bots.some(b => b.id === id);
/** Escolhendo: antes da primeira rodada, ou entre uma e outra. */
const escolhendo = (g: EmpurraGame) => g.passo === 'escolher' || (g.passo === 'resultado' && g.rodada < g.rodadas);
/** Quem ainda está de pé na rodada da vez. */
export const empDePe = (g: EmpurraGame): string[] => g.participantes.filter(id => !g.quedas[id]);

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startEmpurra(s: RoomState, ctx: Ctx, io: CorIO): boolean {
  const cfg = empSettings(s.cfg.empurra);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (noAr(s).length + cfg.cpus < 2) return aviso('Precisa de pelo menos 2 bolinhas: chame alguém ou ponha um adversário do computador.');
  s.game = {
    mode: 'empurra', jogo: s.nextSeq++, frs: cfg.frs, rodadas: cfg.rodadas, tamanho: cfg.tamanho, ritmo: cfg.ritmo, cpus: cfg.cpus, nivel: cfg.nivel,
    passo: 'escolher', escolhas: {}, sorteados: [], prontos: [], recusas: {},
    cores: Object.fromEntries(s.players.map((p, i) => [p.id, i])), bots: [],
    rodada: 0, arena: null, participantes: [], corredores: {}, inicio: 0, quedas: {}, prazo: 0, classificacao: [], historico: [],
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  return true;
}

/** O meu personagem ('' = nenhum). Nome que não está na lista do host fica anotado, pra tela avisar. */
export function empEscolher(s: RoomState, a: Extract<Action, { type: 'empEscolher' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !escolhendo(g) || a.jogo !== g.jogo || !naSala(s, a.id) || g.prontos.includes(a.id)) return false;
  if (!a.nome) {
    // entre as rodadas o personagem só troca: sem nenhum, a próxima sortearia outro
    if (g.passo !== 'escolher' || !g.escolhas[a.id]) return false;
    delete g.escolhas[a.id];
    return true;
  }
  if (!g.frs.includes(a.fr)) return false;
  const atual = g.escolhas[a.id];
  if (atual?.fr === a.fr && atual.name === a.nome) return false;
  const it = ctx.lists[a.fr]?.find(x => x.name === a.nome);
  if (!it) {
    g.recusas[a.id] = { fr: a.fr, nome: a.nome };
    return true;
  }
  g.escolhas[a.id] = { ...it, fr: a.fr };
  g.sorteados = g.sorteados.filter(id => id !== a.id);
  delete g.recusas[a.id];
  return true;
}

/** Terminei de escolher (ou voltei a mexer). Todos no ar prontos: larga. */
export function empPronto(s: RoomState, a: Extract<Action, { type: 'empPronto' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  if (g.prontos.includes(a.id) === a.pronto || (a.pronto && !g.escolhas[a.id])) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(id => id !== a.id);
  s.notice = '';
  conferir(s, g, ctx);
  return true;
}

/** Um personagem de uma franquia marcada, de preferência um que ninguém está usando. */
function sortear(g: EmpurraGame, ctx: Ctx): Entry | null {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  if (!frs.length) return null;
  const usados = new Set([...Object.values(g.escolhas), ...g.bots.map(b => b.e)].map(e => e.name));
  let e: Entry | null = null;
  for (let t = 0; t < 20 && (!e || usados.has(e.name)); t++) {
    const fr = frs[Math.floor(ctx.rand() * frs.length)] as string, l = ctx.lists[fr] as NonNullable<Ctx['lists'][string]>;
    e = { ...(l[Math.floor(ctx.rand() * l.length)] as (typeof l)[number]), fr };
  }
  return e;
}
/** Uma cor que ninguém na sala (nem do computador) está usando. */
function colorir(s: RoomState, g: EmpurraGame, id: string) {
  if (g.cores[id] !== undefined) return;
  const usadas = new Set([...s.players.map(p => p.id), ...g.bots.map(b => b.id)].map(x => g.cores[x]));
  let i = 0;
  while (usadas.has(i)) i++;
  g.cores[id] = i;
}

/** Abre a próxima rodada com quem está no ar e os do computador. */
function largar(s: RoomState, g: EmpurraGame, ctx: Ctx) {
  const gente = noAr(s).slice(0, EMP_MAX);
  for (const id of gente) {
    const e = g.escolhas[id] ? null : sortear(g, ctx);
    if (!e) continue;
    g.escolhas[id] = e;
    g.sorteados.push(id);
  }
  // sozinho (os outros caíram da sala), entra pelo menos um do computador
  const quantos = Math.min(EMP_MAX - gente.length, Math.max(g.cpus, 2 - gente.length));
  while (g.bots.length < quantos) {
    const e = sortear(g, ctx);
    if (!e) break;
    const id = `cpu${g.bots.length + 1}`;
    g.bots.push({ id, e });
    g.apelidos[id] = e.name;
    g.placar[id] = 0;
    colorir(s, g, id);
  }
  g.rodada++;
  g.passo = 'jogar';
  const bots = g.bots.slice(0, quantos);
  g.participantes = shuffle([...gente.filter(id => g.escolhas[id]), ...bots.map(b => b.id)], ctx.rand);
  g.corredores = Object.fromEntries(g.participantes.map(id => [id, { ...((g.escolhas[id] ?? bots.find(b => b.id === id)?.e) as Entry) }]));
  g.prontos = [];
  g.recusas = {};
  g.quedas = {};
  g.classificacao = [];
  g.prazo = 0;
  g.arena = { semente: Math.floor(ctx.rand() * 2 ** 31), tamanho: g.tamanho, ritmo: g.ritmo, n: g.participantes.length };
  g.inicio = ctx.now + CONTAGEM_MS;
  s.notice = '';
}

/** Quem caiu, contado pela física do host. */
export function empQuedas(s: RoomState, a: Extract<Action, { type: 'empQuedas' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'jogar' || a.jogo !== g.jogo || a.rodada !== g.rodada || g.prazo) return false;
  let mudou = false;
  for (const q of a.quedas) {
    if (!g.participantes.includes(q.id) || g.quedas[q.id] || !Number.isFinite(q.ms)) continue;
    g.quedas[q.id] = { ms: Math.max(0, Math.round(q.ms)), por: q.por !== null && q.por !== q.id && g.participantes.includes(q.por) ? q.por : null };
    mudou = true;
  }
  if (mudou) conferir(s, g, ctx);
  return mudou;
}

/** A classificação: quem caiu por último fica na frente; quem caiu junto divide o lugar e os pontos dele. */
function classificar(g: EmpurraGame): EmpLugar[] {
  const ms = (id: string) => g.quedas[id]?.ms ?? Infinity;
  const ordem = [...g.participantes].sort((a, b) => (ms(a) === ms(b) ? 0 : ms(b) - ms(a)));
  const out: EmpLugar[] = [];
  let lugar = 1, primeiro = Infinity;
  ordem.forEach((id, i) => {
    const t = ms(id);
    if (i === 0 || !(primeiro === t || primeiro - t < EMP_JUNTO_MS)) { lugar = i + 1; primeiro = t; }
    out.push({ id, lugar, ms: t === Infinity ? null : t, pontos: 0, derrubou: g.participantes.filter(x => g.quedas[x]?.por === id).length });
  });
  for (const c of out) c.pontos = out.filter(o => o.lugar > c.lugar).length + (c.lugar === 1 ? EMP_VITORIA : 0);
  return out;
}

function abrirResultado(g: EmpurraGame) {
  g.classificacao = classificar(g);
  for (const c of g.classificacao) g.placar[c.id] = (g.placar[c.id] ?? 0) + c.pontos;
  g.historico.push({ rodada: g.rodada, vencedores: g.classificacao.filter(c => c.lugar === 1).map(c => ({ nome: g.apelidos[c.id] ?? '?', e: { ...(g.corredores[c.id] as Entry) } })) });
  g.passo = 'resultado';
  g.prazo = 0;
}

/** O host segue: a próxima rodada ou o fim. */
export function empNext(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'resultado') return false;
  if (g.rodada >= g.rodadas) g.passo = 'fim';
  else largar(s, g, ctx);
  return true;
}
/** O host segue sem esperar: larga com quem já escolheu, ou fecha a rodada como está (quem está de pé divide a vitória). */
export function empPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (g?.passo === 'escolher') largar(s, g, ctx);
  else if (g?.passo === 'jogar') abrirResultado(g);
  else return false;
  return true;
}
/** O relógio do host: a comemoração acabou. */
export const empVenceu = (g: EmpurraGame, now: number): boolean => g.passo === 'jogar' && g.prazo > 0 && now >= g.prazo;
export function empTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !empVenceu(g, ctx.now)) return false;
  abrirResultado(g);
  return true;
}

function conferir(s: RoomState, g: EmpurraGame, ctx: Ctx) {
  if (g.passo === 'escolher') {
    if (g.prontos.length && noAr(s).every(id => g.prontos.includes(id))) largar(s, g, ctx);
  } else if (g.passo === 'jogar') {
    if (!g.prazo && empDePe(g).length <= 1) g.prazo = ctx.now + EMP_FESTA_MS;
  }
}

/** Alguém entrou, voltou, caiu ou saiu: quem cai não segura; a bolinha de quem o host removeu sai da arena na hora. */
export function empMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    colorir(s, g, p.id);
  }
  g.prontos = g.prontos.filter(id => naSala(s, id));
  for (const id of Object.keys(g.recusas)) if (!naSala(s, id)) delete g.recusas[id];
  if (g.passo === 'jogar' && !g.prazo) {
    for (const id of g.participantes) if (!g.quedas[id] && !ehBot(g, id) && !naSala(s, id)) g.quedas[id] = { ms: Math.max(0, ctx.now - g.inicio), por: null };
  }
  conferir(s, g, ctx);
}

// ---------- visão ----------

export function empView(s: RoomState, g: EmpurraGame, pid: string, now: number): EmpurraView {
  const nome = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const de = (id: string) => ({ nome: nome(id), e: { ...(g.corredores[id] as Entry) }, cor: PIL_CORES[(g.cores[id] ?? 0) % PIL_CORES.length] as string, cpu: ehBot(g, id) });
  const jogando = g.passo === 'jogar', meu = g.escolhas[pid];
  return {
    mode: 'empurra',
    versao: VERSAO_EMPURRA,
    jogo: g.jogo,
    frs: [...g.frs],
    rodadas: g.rodadas,
    rodada: g.rodada,
    passo: g.passo,
    prontos: [...g.prontos],
    meu: meu ? { ...meu } : null,
    sorteado: g.sorteados.includes(pid),
    recusa: g.recusas[pid] ? { ...g.recusas[pid] } : null,
    participantes: jogando ? g.participantes.map(id => ({ id, ...de(id), ms: g.quedas[id]?.ms ?? null, por: g.quedas[id]?.por ?? null })) : [],
    arena: g.arena ? { ...g.arena } : null,
    decorrido: jogando ? now - g.inicio : 0,
    resultado: g.passo === 'resultado' || g.passo === 'fim' ? g.classificacao.map(c => ({ ...c, ...de(c.id) })) : null,
    historico: structuredClone(g.historico),
    placar: Object.keys(g.placar).filter(id => naSala(s, id) || ehBot(g, id) || (g.placar[id] ?? 0) > 0)
      .map(id => ({ id, nome: nome(id), pontos: g.placar[id] ?? 0 })).sort((a, b) => b.pontos - a.pontos),
  };
}
