// Batizado (só online): o host sorteia um bicho das franquias escolhidas e todos veem a mesma imagem, sem o nome de
// verdade. Cada jogador escreve o nome que daria pra ele; quando todos mandam (ou o tempo acaba, ou o host encerra),
// os nomes entram num mata-mata sorteado. Cada duelo é anônimo e votado pela sala; os dois autores do duelo não votam,
// a não ser que não sobre mais ninguém pra votar (com 2 jogadores): aí votam eles. Empate vai pra roleta; com a roleta
// nas rodadas ligada, o host também pode girar em vez de esperar. Cada voto recebido vale 1 ponto; o nome campeão da rodada, mais 2.
// Depois da última rodada, os campeões de cada rodada (bicho + nome) se enfrentam na final dos campeões, no mesmo
// esquema de mata-mata; o campeão dos campeões ganha mais 3.
// Tudo puro, como o resto da sala: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import { planSpin } from '../core/spin';
import type { Entry, FranchiseKey, Item } from '../types';
import type { BatDuelo, BatEtapa, BatizadoGame, BatizadoView, Ctx, OnlineConfig, RoomState } from './types';

/** Segundos pra escrever o nome (0 = sem limite). */
export const BAT_TEMPOS = [30, 45, 60, 90, 120, 0] as const;
export const BAT_RODADAS = { min: 1, max: 10, def: 3 } as const;
/** Com 2, os dois são autores de todo duelo: votam eles mesmos, e empate vai pra roleta. */
export const BAT_MIN_JOGADORES = 2;
/** Tamanho máximo do nome dado ao bicho (em caracteres). */
export const MAX_BATIZADO = 40;
/** Bônus do nome campeão da rodada. */
export const BAT_BONUS = 2;
/** Bônus do campeão dos campeões (final entre os campeões de cada rodada). */
export const BAT_BONUS_FINAL = 3;
export const BAT_PADRAO: OnlineConfig['batizado'] = { frs: ['pokemon', 'digimon'], rodadas: BAT_RODADAS.def, tempo: 60 };

/** O que o Batizado usa da sala (room.ts): o saco de sorteio e os rótulos das franquias. */
export interface BatIO {
  sortear: (s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[]) => Entry;
  label: (k: FranchiseKey) => string;
}

/** Configuração dentro dos limites (o que não servir vira o padrão). */
export function batSettings(c: Partial<OnlineConfig['batizado']> | null | undefined): OnlineConfig['batizado'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...BAT_PADRAO.frs];
  const r = c?.rodadas;
  const tempo = (BAT_TEMPOS as readonly number[]).includes(c?.tempo as number) ? (c?.tempo as number) : BAT_PADRAO.tempo;
  return {
    frs,
    rodadas: typeof r === 'number' && Number.isFinite(r) ? Math.min(BAT_RODADAS.max, Math.max(BAT_RODADAS.min, Math.round(r))) : BAT_RODADAS.def,
    tempo,
  };
}

/** caracteres de controle e de direção de texto (bagunçam a exibição) */
const INVISIVEL = /[\p{Cc}‎‏‪-‮⁦-⁩]/gu;
/** Nome dado ao bicho: espaços viram um só, sem controle, sem sobra nas pontas, até MAX_BATIZADO caracteres. */
export function limparNomeBicho(s: string): string {
  const plano = s.replace(/\s/g, ' ').replace(INVISIVEL, '').replace(/ +/g, ' ').trim();
  return Array.from(plano).slice(0, MAX_BATIZADO).join('').trim();
}

/** "Final", "Semifinal", "Quartas de final"... pelo nº de nomes na fase. */
export function nomeEtapa(n: number): string {
  if (n <= 2) return 'Final';
  if (n <= 4) return 'Semifinal';
  if (n <= 8) return 'Quartas de final';
  if (n <= 16) return 'Oitavas de final';
  return 'Primeira fase';
}

const jogo = (s: RoomState): BatizadoGame | null => (s.game?.mode === 'batizado' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const somar = (g: BatizadoGame, id: string, n: number) => { g.placar[id] = (g.placar[id] ?? 0) + n; };

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startBatizado(s: RoomState, ctx: Ctx, io: BatIO): boolean {
  const cfg = batSettings(s.cfg.batizado);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (s.players.length < BAT_MIN_JOGADORES) {
    return aviso(`O Batizado precisa de pelo menos ${BAT_MIN_JOGADORES} jogadores.`);
  }
  const g: BatizadoGame = {
    mode: 'batizado', frs: cfg.frs, rodadas: cfg.rodadas, tempo: cfg.tempo, rodada: 1, passo: 'nomear',
    bicho: null as unknown as Entry, prazo: 0, nomes: {}, etapas: [], atual: 0, campeao: null, grande: false, campeaoFinal: null,
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
    historico: [],
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  abrirRodada(s, g, ctx, io);
  return true;
}

/** Sorteia o bicho (franquia sorteada entre as escolhidas; o saco da sala evita repetir) e abre a fase de escrever. */
function abrirRodada(s: RoomState, g: BatizadoGame, ctx: Ctx, io: BatIO) {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  const k = frs[Math.floor(ctx.rand() * frs.length)] ?? (g.frs[0] as string);
  const list = ctx.lists[k] ?? [];
  g.bicho = list.length ? io.sortear(s, ctx, k, list) : g.bicho;
  g.passo = 'nomear';
  g.prazo = g.tempo > 0 ? ctx.now + g.tempo * 1000 : 0;
  g.nomes = {};
  g.etapas = [];
  g.atual = 0;
  g.campeao = null;
}

/** O nome de um jogador pro bicho da rodada (dá pra trocar até a fase fechar). */
export function batNome(s: RoomState, a: { id: string; rodada: number; nome: string }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'nomear' || a.rodada !== g.rodada) return false;
  const p = s.players.find(x => x.id === a.id);
  const nome = typeof a.nome === 'string' ? limparNomeBicho(a.nome) : '';
  if (!p || !nome || g.nomes[a.id] === nome) return false;
  g.nomes[a.id] = nome;
  g.apelidos[a.id] = p.name;
  conferir(s, g, ctx);
  return true;
}

/** Relógio do host: acabou o tempo de escrever, os duelos começam com os nomes que chegaram. */
export function batTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'nomear' || g.tempo <= 0 || ctx.now < g.prazo) return false;
  fecharNomes(s, g, ctx);
  return true;
}

/** O host encerra a fase de escrever antes de todos mandarem. */
export function batPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'nomear') return false;
  fecharNomes(s, g, ctx);
  return true;
}

/** Monta a chave com os nomes que chegaram. Nenhum: rodada sem campeão; um só: ele é o campeão. */
function fecharNomes(s: RoomState, g: BatizadoGame, ctx: Ctx) {
  const ids = shuffle(Object.keys(g.nomes).filter(id => g.nomes[id]), ctx.rand);
  if (ids.length < 2) {
    coroar(g, ids[0] ?? null);
    return;
  }
  abrirEtapa(s, g, ids, ctx);
}

function abrirEtapa(s: RoomState, g: BatizadoGame, ids: string[], ctx: Ctx) {
  const duelos: BatDuelo[] = [];
  for (let i = 0; i + 1 < ids.length; i += 2) {
    duelos.push({ seq: 0, a: ids[i] as string, b: ids[i + 1] as string, w: null, votos: {}, como: null, giro: null });
  }
  const etapa: BatEtapa = { ids, duelos, folga: ids.length % 2 ? (ids[ids.length - 1] as string) : null };
  g.etapas.push(etapa);
  g.passo = g.grande ? 'final' : 'duelo';
  g.atual = 0;
  abrirDuelo(s, g, ctx);
}

/** Duelo da vez (o último aberto ou o que acabou de decidir, esperando o host seguir). */
export function dueloAtual(g: BatizadoGame): BatDuelo | null {
  if (g.passo !== 'duelo' && g.passo !== 'final') return null;
  return g.etapas[g.etapas.length - 1]?.duelos[g.atual] ?? null;
}

/** Final dos campeões: a rodada `k` (em texto) no histórico. */
const campeaoDa = (g: BatizadoGame, k: string) => g.historico.find(h => String(h.rodada) === k);
/** Autor do lado `k` de um duelo: nas rodadas, o próprio id; na final dos campeões, o autor do nome campeão daquela rodada. */
const autorDe = (g: BatizadoGame, k: string): string | null => (g.grande ? (campeaoDa(g, k)?.autor ?? null) : k);
/** Nome do lado `k`: o que o autor escreveu (rodadas) ou o nome campeão da rodada (final). */
const nomeDe = (g: BatizadoGame, k: string): string => (g.grande ? (campeaoDa(g, k)?.nome ?? '?') : (g.nomes[k] ?? '?'));

/**
 * Quem pode votar no duelo: quem está na sala e no ar, menos os dois autores. Se não sobra ninguém (2 jogadores, ou
 * o resto caiu), votam os autores que estão no ar.
 */
function podemVotar(s: RoomState, g: BatizadoGame, d: BatDuelo): string[] {
  const on = online(s).map(p => p.id);
  const autores = [autorDe(g, d.a), autorDe(g, d.b)];
  const fora = on.filter(id => !autores.includes(id));
  return fora.length ? fora : on;
}

function abrirDuelo(s: RoomState, g: BatizadoGame, ctx: Ctx) {
  const d = dueloAtual(g);
  if (!d) return;
  d.seq = s.nextSeq++;
  // ninguém no ar pra votar: a roleta decide
  if (!podemVotar(s, g, d).length) apurar(s, g, d, ctx);
}

/** Voto num dos dois nomes (dá pra trocar até a votação fechar). Autor do duelo só vota se não sobrar mais ninguém. */
export function batVoto(s: RoomState, a: { id: string; seq: number; idx: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  const d = g && dueloAtual(g);
  if (!g || !d || d.w || a.seq !== d.seq || (a.idx !== 0 && a.idx !== 1)) return false;
  if (!podemVotar(s, g, d).includes(a.id) || d.votos[a.id] === a.idx) return false;
  d.votos[a.id] = a.idx;
  conferir(s, g, ctx);
  return true;
}

/** O host fecha a votação do duelo com os votos que já tem. */
export function batFechar(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  const d = g && dueloAtual(g);
  if (!g || !d || d.w) return false;
  apurar(s, g, d, ctx);
  return true;
}

/** O host gira a roleta no duelo (só com a roleta nas rodadas ligada); os votos já dados contam ponto. */
export function batGirar(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  const d = g && dueloAtual(g);
  if (!s.cfg.roulette || !g || !d || d.w) return false;
  pontuar(g, d);
  girar(s, d, ctx);
  d.como = 'roleta';
  return true;
}

/** Cada voto vale 1 ponto pro autor do nome. */
function pontuar(g: BatizadoGame, d: BatDuelo): [number, number] {
  const votos = Object.values(d.votos);
  const va = votos.filter(v => v === 0).length, vb = votos.length - va;
  const aa = autorDe(g, d.a), ab = autorDe(g, d.b);
  if (aa) somar(g, aa, va);
  if (ab) somar(g, ab, vb);
  return [va, vb];
}

/** Roleta entre os dois nomes: o mesmo plano pra todos (a animação é igual em todos os aparelhos). */
function girar(s: RoomState, d: BatDuelo, ctx: Ctx) {
  const { start, total } = planSpin(2, ctx.rand);
  d.giro = { id: s.nextSeq++, among: [0, 1], start, total, at: ctx.now };
  d.w = (start + total) % 2 === 0 ? d.a : d.b;
}

/** Decide o duelo: mais votado; empate (ou ninguém votou) vai pra roleta. Cada voto vale 1 ponto pro autor. */
function apurar(s: RoomState, g: BatizadoGame, d: BatDuelo, ctx: Ctx) {
  const [va, vb] = pontuar(g, d);
  if (va !== vb) {
    d.w = va > vb ? d.a : d.b;
    d.como = 'votos';
    return;
  }
  girar(s, d, ctx);
  d.como = va + vb ? 'empate' : 'sorteio';
}

/** Coroa o campeão da rodada (+2) e guarda no histórico. */
function coroar(g: BatizadoGame, id: string | null) {
  g.campeao = id;
  if (id) somar(g, id, BAT_BONUS);
  g.passo = 'resultado';
  g.historico.push({ rodada: g.rodada, bicho: { ...g.bicho }, nome: id ? (g.nomes[id] ?? '') : '', autor: id });
}

/**
 * Depois da última rodada: os campeões de cada rodada vão pra final dos campeões. Com menos de 2 campeões não tem
 * final: o único (se houver) já é o campeão dos campeões, sem bônus.
 */
function abrirFinal(s: RoomState, g: BatizadoGame, ctx: Ctx) {
  const ks = g.historico.filter(h => h.autor && h.nome).map(h => String(h.rodada));
  g.grande = true;
  g.etapas = [];
  g.atual = 0;
  if (ks.length < 2) {
    g.campeaoFinal = ks[0] ?? null;
    g.passo = 'fim';
    return;
  }
  abrirEtapa(s, g, shuffle(ks, ctx.rand), ctx);
}

/** O host segue: próximo duelo, próxima fase, campeão, próxima rodada, final dos campeões ou placar final. */
export function batNext(s: RoomState, ctx: Ctx, io: BatIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'duelo' || g.passo === 'final') {
    const d = dueloAtual(g);
    if (!d || !d.w) return false;
    const etapa = g.etapas[g.etapas.length - 1] as BatEtapa;
    if (g.atual + 1 < etapa.duelos.length) {
      g.atual++;
      abrirDuelo(s, g, ctx);
      return true;
    }
    const vivos = [...etapa.duelos.map(x => x.w as string), ...(etapa.folga ? [etapa.folga] : [])];
    if (vivos.length > 1) abrirEtapa(s, g, vivos, ctx);
    else if (!g.grande) coroar(g, vivos[0] as string);
    else {
      // campeão dos campeões
      const k = vivos[0] as string;
      g.campeaoFinal = k;
      const autor = autorDe(g, k);
      if (autor) somar(g, autor, BAT_BONUS_FINAL);
      g.passo = 'fim';
    }
    return true;
  }
  if (g.passo === 'resultado') {
    if (g.rodada >= g.rodadas) {
      abrirFinal(s, g, ctx);
      return true;
    }
    g.rodada++;
    abrirRodada(s, g, ctx, io);
    return true;
  }
  return false;
}

/** Fecha sozinho quando dá: todos no ar mandaram nome; todos que podem votar votaram (ou ninguém pode). */
function conferir(s: RoomState, g: BatizadoGame, ctx: Ctx) {
  if (g.passo === 'nomear') {
    const on = online(s);
    if (on.length && on.every(p => g.nomes[p.id])) fecharNomes(s, g, ctx);
    return;
  }
  const d = dueloAtual(g);
  if (d && !d.w && podemVotar(s, g, d).every(id => Object.hasOwn(d.votos, id))) apurar(s, g, d, ctx);
}

/** Alguém entrou, voltou, caiu ou saiu: entra no placar e a fase pode fechar (quem faltava saiu ou caiu). */
export function batMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
  }
  if (g.passo === 'nomear' || g.passo === 'duelo' || g.passo === 'final') conferir(s, g, ctx);
}

// ---------- visão ----------

/** O que cada jogador vê: os nomes dos outros só nos duelos, sem autor; o bicho de verdade só no resultado. */
export function batView(s: RoomState, g: BatizadoGame, pid: string, now: number): BatizadoView {
  const apelido = (id: string | null) => (id ? (s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?') : '');
  const nome = (k: string) => nomeDe(g, k);
  const autor = (k: string) => apelido(autorDe(g, k));
  const bicho = (k: string): Entry => ({ ...(campeaoDa(g, k)?.bicho ?? g.bicho) });
  const on = online(s);
  const naSala = new Set(s.players.map(p => p.id));
  const d = dueloAtual(g);
  const etapa = g.etapas[g.etapas.length - 1];
  const fim = g.passo === 'resultado' || g.passo === 'fim';
  const lado = (k: string | null): 0 | 1 | null => (k === null || !d ? null : k === d.a ? 0 : k === d.b ? 1 : null);
  const podem = d ? podemVotar(s, g, d) : [];
  const votos = d ? Object.values(d.votos) : [];
  const quem = (i: 0 | 1) => (d ? Object.keys(d.votos).filter(id => d.votos[id] === i).map(apelido) : []);
  return {
    mode: 'batizado',
    frs: [...g.frs],
    rodadas: g.rodadas,
    tempo: g.tempo,
    rodada: g.rodada,
    passo: g.passo,
    img: g.bicho.img,
    fr: g.bicho.fr,
    restante: g.passo === 'nomear' && g.tempo > 0 ? Math.max(0, g.prazo - now) : 0,
    prontos: g.passo === 'nomear' ? on.filter(p => g.nomes[p.id]).length : 0,
    total: on.length,
    quemMandou: g.passo === 'nomear' ? Object.keys(g.nomes) : [],
    meu: g.nomes[pid] ?? null,
    duelo: d && etapa
      ? {
          seq: d.seq,
          titulo: `${nomeEtapa(etapa.ids.length)}${etapa.duelos.length > 1 ? ` · duelo ${g.atual + 1} de ${etapa.duelos.length}` : ''}`,
          nomes: [nome(d.a), nome(d.b)],
          // na final dos campeões os autores já são conhecidos (apareceram no fim de cada rodada)
          autores: d.w || g.grande ? [autor(d.a), autor(d.b)] : null,
          souAutor: pid === autorDe(g, d.a) || pid === autorDe(g, d.b),
          possoVotar: podem.includes(pid),
          ...(g.grande ? { bichos: [bicho(d.a), bicho(d.b)] as [Entry, Entry] } : {}),
          mine: Object.hasOwn(d.votos, pid) ? (d.votos[pid] as 0 | 1) : null,
          podem: podem.length,
          votaram: podem.filter(id => Object.hasOwn(d.votos, id)).length,
          resultado: d.w && d.como
            ? {
                w: lado(d.w) as 0 | 1,
                votos: [votos.filter(v => v === 0).length, votos.filter(v => v === 1).length],
                como: d.como,
                giro: d.giro ? { ...d.giro, among: [...d.giro.among], age: now - d.giro.at } : null,
                quem: s.cfg.secret ? null : [quem(0), quem(1)],
              }
            : null,
        }
      : null,
    atual: g.atual,
    chave: g.etapas.map(e => ({
      titulo: nomeEtapa(e.ids.length),
      duelos: e.duelos.map(x => ({ a: nome(x.a), b: nome(x.b), w: x.w === null ? null : x.w === x.a ? 0 : 1 })),
      folga: e.folga ? nome(e.folga) : null,
    })),
    real: fim ? { ...g.bicho } : null,
    campeao: g.passo === 'resultado' && g.campeao ? { nome: g.nomes[g.campeao] ?? '?', autor: apelido(g.campeao) } : null,
    todos: g.passo === 'resultado' ? Object.keys(g.nomes).map(id => ({ nome: g.nomes[id] ?? '?', autor: apelido(id) })) : null,
    campeaoFinal: g.passo === 'fim' && g.campeaoFinal
      ? { rodada: Number(g.campeaoFinal), bicho: bicho(g.campeaoFinal), nome: nome(g.campeaoFinal), autor: autor(g.campeaoFinal) }
      : null,
    // quem está na sala, mais quem saiu com ponto; mais pontos primeiro (empate: ordem da sala)
    placar: Object.keys(g.placar)
      .filter(id => naSala.has(id) || (g.placar[id] ?? 0) > 0)
      .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
      .sort((x, y) => y.pontos - x.pontos),
    historico: g.historico.map(h => ({ rodada: h.rodada, bicho: { ...h.bicho }, nome: h.nome, autor: apelido(h.autor) })),
  };
}
