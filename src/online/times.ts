// Time dos sonhos (só online): cada um monta, em segredo, um time com um personagem por papel (líder, braço direito,
// faz tudo, suporte, atirador e gostosinha da equipe; o host muda os papéis no lobby), escolhido livremente numa grade
// com busca e filtros das franquias da sala. Dentro de um time o mesmo personagem não ocupa dois papéis; entre times,
// pode repetir. Cada time tem um nome (o padrão é sorteado e não diz de quem é).
// A fase de montar fecha quando todos no ar confirmam, quando o tempo acaba ou quando o host encerra. Time incompleto
// é completado com um sorteio das franquias da sala (com o filtro), e os papéis sorteados aparecem marcados; quem não
// escolheu ninguém fica fora da chave. Depois os times se enfrentam no mata-mata de chave.ts, anônimo: o dono de cada
// time só aparece no fim (com o campeão, a chave e a galeria), e os pontos também (diriam de quem é cada time).
// Tudo puro, como o resto da sala: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import { limparFiltros } from '../filtros/facetas';
import type { Entry, FranchiseKey, Item } from '../types';
import { abrirChave, chaveConferir, chaveFechar, chaveGirar, chaveMudou, chaveSeguir, chaveVisao, chaveVoto, idsDaChave, novaChave, vitoriasDe, type ChaveIO } from './chave';
import { limparItens, type LimitesItens } from './itens';
import { limparLivre } from './texto';
import type { Action, Ctx, FichaVista, OnlineConfig, RoomState, TimesGame, TimesView, TimTime } from './types';

/** Os papéis do time: de 3 a 8, nomes de até 24 letras, sem repetir. */
export const TIM_PAPEIS: LimitesItens = {
  min: 3, max: 8, maxTexto: 24, novo: 'Novo papel',
  padrao: ['Líder', 'Braço direito', 'Faz tudo', 'Suporte', 'Atirador', 'Gostosinha da equipe'],
};
/** Segundos pra montar (0 = sem limite). */
export const TIM_TEMPOS = [120, 180, 300, 600, 0] as const;
export const TIM_MIN_JOGADORES = 2;
/** Tamanho máximo do nome do time (em caracteres). */
export const MAX_NOME_TIME = 30;
export const TIM_PADRAO: OnlineConfig['times'] = { frs: ['pokemon', 'digimon'], papeis: [...TIM_PAPEIS.padrao], tempo: 300 };
/** Nomes padrão (um sorteado pra cada time no começo; não dizem de quem é o time). */
export const TIM_NOMES = [
  'Esquadrão Relâmpago', 'Liga dos Brabos', 'Tropa do Caos', 'Os Imparáveis', 'Gangue do Sofá', 'Clã da Madrugada',
  'Força-Tarefa Pastel', 'Os Lendários', 'Bonde do Trovão', 'Equipe Furacão', 'Os Sem Medo', 'Patrulha Cósmica',
  'Legião do Pão de Queijo', 'Os Invictos', 'Time Turbo', 'Esquadrão Tempestade', 'Confraria do Café', 'Os Fenomenais',
  'Aliança Suprema', 'Turma do Fundão',
] as const;

/** O que o Time dos sonhos usa da sala (room.ts): o saco de sorteio (pra completar time) e os rótulos das franquias. */
export interface TimIO {
  sortear: (s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[], evitar?: Entry[]) => Entry;
  label: (k: FranchiseKey) => string;
}

/** Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai). */
export function timSettings(c: Partial<OnlineConfig['times']> | null | undefined): OnlineConfig['times'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...TIM_PADRAO.frs];
  const tempo = (TIM_TEMPOS as readonly number[]).includes(c?.tempo as number) ? (c?.tempo as number) : TIM_PADRAO.tempo;
  const filtros = limparFiltros(c?.filtros);
  return { frs, papeis: limparItens(c?.papeis, TIM_PAPEIS), tempo, ...(Object.keys(filtros).length ? { filtros } : {}) };
}

/** Nome do time como fica guardado: espaços viram um, sem o que não aparece, até MAX_NOME_TIME ('' = o padrão). */
export const limparNomeTime = (s: string) => limparLivre(s, MAX_NOME_TIME);

const jogo = (s: RoomState): TimesGame | null => (s.phase === 'play' && s.game?.mode === 'times' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
const somar = (g: TimesGame, id: string, n: number) => { g.placar[id] = (g.placar[id] ?? 0) + n; };
const mesmo = (a: Entry, b: Entry) => a.fr === b.fr && a.name === b.name;
/** papéis preenchidos */
export const preenchidos = (t: TimTime | undefined) => (t ? t.slots.filter(Boolean).length : 0);
/** quem vota nos duelos: todo mundo no ar (os donos também, e quem entrou no meio, como plateia) */
const eleitores = (s: RoomState) => online(s).map(p => p.id);
const chaveIO = (s: RoomState, g: TimesGame): ChaveIO => ({
  naSala: id => naSala(s, id),
  eleitores: () => eleitores(s),
  somar: (id, n) => somar(g, id, n),
});

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startTimes(s: RoomState, ctx: Ctx, io: TimIO): boolean {
  const cfg = timSettings(s.cfg.times);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (s.players.length < TIM_MIN_JOGADORES) return aviso(`O Time dos sonhos precisa de pelo menos ${TIM_MIN_JOGADORES} jogadores.`);
  const nomes = shuffle([...TIM_NOMES], ctx.rand);
  const participantes = s.players.map(p => p.id);
  const g: TimesGame = {
    mode: 'times', jogo: s.nextSeq++, frs: cfg.frs, papeis: cfg.papeis, tempo: cfg.tempo, passo: 'montar',
    prazo: cfg.tempo > 0 ? ctx.now + cfg.tempo * 1000 : 0,
    participantes,
    times: Object.fromEntries(participantes.map((id, i) => [id, {
      slots: cfg.papeis.map(() => null), nome: '', sorteados: [],
      padrao: `${nomes[i % nomes.length]}${i >= nomes.length ? ` ${Math.floor(i / nomes.length) + 1}` : ''}`,
    }])),
    prontos: [], recusas: {}, semTime: [], chave: novaChave(),
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  return true;
}

/** O time de quem ainda pode mexer nele (na fase de montar, sem ter confirmado). */
function meuTime(s: RoomState, a: { id: string; jogo: number }): [TimesGame, TimTime] | null {
  const g = jogo(s);
  const t = g?.times[a.id];
  if (!g || !t || g.passo !== 'montar' || a.jogo !== g.jogo || g.prontos.includes(a.id) || !naSala(s, a.id)) return null;
  return [g, t];
}

/**
 * Põe um personagem num papel (nome '' esvazia o papel). Personagem que já está em outro papel do time troca de lugar
 * com o deste (o outro papel fica com o que estava aqui, ou vazio). Nome que não está na lista do host fica anotado,
 * pra tela de quem escolheu avisar.
 */
export function timEscolher(s: RoomState, a: Extract<Action, { type: 'timEscolher' }>, ctx: Ctx): boolean {
  const x = meuTime(s, a);
  if (!x || !Number.isInteger(a.papel) || a.papel < 0 || a.papel >= x[0].papeis.length) return false;
  const [g, t] = x;
  const atual = t.slots[a.papel] ?? null;
  if (!a.nome) {
    if (!atual) return false;
    t.slots[a.papel] = null;
    delete g.recusas[a.id];
    return true;
  }
  if (!g.frs.includes(a.fr)) return false;
  const it = ctx.lists[a.fr]?.find(i => i.name === a.nome);
  if (!it) {
    g.recusas[a.id] = { fr: a.fr, nome: a.nome };
    return true;
  }
  const e: Entry = { ...it, fr: a.fr };
  if (atual && mesmo(atual, e)) return false;
  const j = t.slots.findIndex(y => !!y && mesmo(y, e));
  if (j >= 0) t.slots[j] = atual;
  t.slots[a.papel] = e;
  delete g.recusas[a.id];
  return true;
}

/** O nome do time ('' = volta pro padrão). */
export function timNome(s: RoomState, a: Extract<Action, { type: 'timNome' }>): boolean {
  const x = meuTime(s, a);
  const nome = typeof a.nome === 'string' ? limparNomeTime(a.nome) : '';
  if (!x || x[1].nome === nome) return false;
  x[1].nome = nome;
  return true;
}

/** Confirmei o time (só com todos os papéis preenchidos) ou voltei a mexer. Todos no ar confirmaram: os duelos começam. */
export function timPronto(s: RoomState, a: Extract<Action, { type: 'timPronto' }>, ctx: Ctx, io: TimIO): boolean {
  const g = jogo(s);
  const t = g?.times[a.id];
  if (!g || !t || g.passo !== 'montar' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  if (g.prontos.includes(a.id) === a.pronto || (a.pronto && preenchidos(t) < g.papeis.length)) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(id => id !== a.id);
  conferir(s, g, ctx, io);
  return true;
}

/** Relógio do host: acabou o tempo de montar. */
export function timTempo(s: RoomState, ctx: Ctx, io: TimIO): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'montar' || g.prazo <= 0 || ctx.now < g.prazo) return false;
  fechar(s, g, ctx, io);
  return true;
}

/** O host encerra a fase de montar sem esperar. */
export function timPular(s: RoomState, ctx: Ctx, io: TimIO): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'montar') return false;
  fechar(s, g, ctx, io);
  return true;
}

/** Completa os papéis vazios com um sorteio (franquia sorteada entre as da sala, sem repetir personagem no time). */
function completar(s: RoomState, g: TimesGame, t: TimTime, ctx: Ctx, io: TimIO) {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  t.slots.forEach((e, i) => {
    if (e || !frs.length) return;
    const k = frs[Math.floor(ctx.rand() * frs.length)] as string;
    const novo = io.sortear(s, ctx, k, ctx.lists[k] as Item[], t.slots.filter((y): y is Entry => !!y));
    // lista pequena demais pra não repetir: o papel fica vazio
    if (t.slots.some(y => !!y && mesmo(y, novo))) return;
    t.slots[i] = novo;
    t.sorteados.push(i);
  });
}

/** Fecha a fase de montar: completa os times incompletos e começa o mata-mata (quem não escolheu ninguém fica de fora). */
function fechar(s: RoomState, g: TimesGame, ctx: Ctx, io: TimIO) {
  const ids: string[] = [];
  g.semTime = [];
  for (const id of g.participantes) {
    const t = g.times[id];
    if (!t || !naSala(s, id)) continue;
    if (!preenchidos(t)) {
      g.semTime.push(id);
      continue;
    }
    completar(s, g, t, ctx, io);
    ids.push(id);
  }
  g.prontos = [];
  g.recusas = {};
  g.prazo = 0;
  g.passo = 'duelo';
  abrirChave(s, g.chave, ids, ctx, chaveIO(s, g));
  if (g.chave.fim) g.passo = 'fim';
}

/** Fecha sozinho quando dá: todos no ar que montam confirmaram; todos no ar votaram no duelo. */
function conferir(s: RoomState, g: TimesGame, ctx: Ctx, io: TimIO) {
  if (g.passo === 'montar') {
    const ativos = online(s).filter(p => g.participantes.includes(p.id));
    if (ativos.length && ativos.every(p => g.prontos.includes(p.id))) fechar(s, g, ctx, io);
    return;
  }
  if (g.passo === 'duelo') chaveConferir(s, g.chave, ctx, chaveIO(s, g));
}

/** Voto num dos dois times do duelo da vez. */
export const timVoto = (s: RoomState, a: { id: string; seq: number; idx: number }, ctx: Ctx): boolean => {
  const g = jogo(s);
  return !!g && g.passo === 'duelo' && chaveVoto(s, g.chave, a, ctx, chaveIO(s, g));
};
/** O host fecha a votação do duelo com os votos que já tem. */
export const timFechar = (s: RoomState, ctx: Ctx): boolean => {
  const g = jogo(s);
  return !!g && g.passo === 'duelo' && chaveFechar(s, g.chave, ctx, chaveIO(s, g));
};
/** O host gira a roleta no duelo (só com a roleta nas rodadas ligada). */
export const timGirar = (s: RoomState, ctx: Ctx): boolean => {
  const g = jogo(s);
  return !!g && g.passo === 'duelo' && chaveGirar(s, g.chave, ctx, chaveIO(s, g));
};

/** O host segue: próximo duelo, próxima fase ou o campeão. */
export function timNext(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'duelo' || !chaveSeguir(s, g.chave, ctx, chaveIO(s, g))) return false;
  if (g.chave.fim) g.passo = 'fim';
  return true;
}

/**
 * Alguém entrou, voltou, caiu ou saiu. Quem cai não segura a fase (o time fica, e ele volta pra ele); quem o host
 * remove leva o time (montando) ou perde por W.O. (na chave); a fase ou a votação pode fechar.
 */
export function timMudou(s: RoomState, ctx: Ctx, io: TimIO): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
  }
  if (g.passo === 'montar') {
    for (const id of Object.keys(g.times)) if (!naSala(s, id)) delete g.times[id];
    for (const id of Object.keys(g.recusas)) if (!naSala(s, id)) delete g.recusas[id];
    g.participantes = g.participantes.filter(id => naSala(s, id));
    g.prontos = g.prontos.filter(id => naSala(s, id));
    conferir(s, g, ctx, io);
  } else if (g.passo === 'duelo') {
    chaveMudou(s, g.chave, ctx, chaveIO(s, g));
  }
}

// ---------- visão ----------

/** O nome de cada time como aparece (o dado ou o padrão); nome repetido ganha " (2)", " (3)"... */
function nomesDosTimes(g: TimesGame): Map<string, string> {
  const out = new Map<string, string>();
  const vistos: string[] = [];
  for (const [id, t] of Object.entries(g.times)) {
    const base = t.nome || t.padrao;
    let nome = base;
    for (let n = 2; vistos.includes(nome.toLocaleLowerCase('pt-BR')); n++) nome = `${base} (${n})`;
    vistos.push(nome.toLocaleLowerCase('pt-BR'));
    out.set(id, nome);
  }
  return out;
}

/** O que cada jogador vê: o próprio time; dos outros, quantos papéis já preencheram; os donos e os pontos, só no fim. */
export function timView(s: RoomState, g: TimesGame, pid: string, now: number): TimesView {
  const fim = g.passo === 'fim';
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const nomes = nomesDosTimes(g);
  const nome = (id: string) => nomes.get(id) ?? '?';
  const ficha = (id: string): FichaVista => {
    const t = g.times[id];
    return {
      nome: nome(id),
      itens: t ? t.slots.map(e => (e ? { ...e } : null)) : g.papeis.map(() => null),
      sorteados: [...(t?.sorteados ?? [])],
      meu: id === pid,
      dono: fim ? apelido(id) : null,
      vitorias: fim ? vitoriasDe(g.chave, id) : 0,
    };
  };
  const meu = g.times[pid];
  const montando = g.passo === 'montar';
  const naSalaIds = new Set(s.players.map(p => p.id));
  const campeao = g.chave.campeao;
  const galeria = idsDaChave(g.chave).map(ficha)
    .map((f, i) => ({ f, i, campeao: idsDaChave(g.chave)[i] === campeao }))
    .sort((x, y) => Number(y.campeao) - Number(x.campeao) || y.f.vitorias - x.f.vitorias || x.i - y.i)
    .map(x => x.f);
  return {
    mode: 'times',
    jogo: g.jogo,
    frs: [...g.frs],
    papeis: [...g.papeis],
    tempo: g.tempo,
    passo: g.passo,
    restante: montando && g.prazo > 0 ? Math.max(0, g.prazo - now) : 0,
    jogam: [...g.participantes],
    prontos: montando ? [...g.prontos] : [],
    contagem: montando ? g.participantes.map(id => ({ id, n: preenchidos(g.times[id]) })) : [],
    meu: meu ? { slots: meu.slots.map(e => (e ? { ...e } : null)), nome: meu.nome, padrao: meu.padrao } : null,
    recusa: g.recusas[pid] ? { ...g.recusas[pid]! } : null,
    ...chaveVisao(s, g.chave, pid, now, { eleitores: g.passo === 'duelo' ? eleitores(s) : [], ficha, nome }),
    semTime: montando ? [] : g.semTime.map(apelido),
    campeao: fim && campeao ? ficha(campeao) : null,
    galeria: fim ? galeria : null,
    // quem está na sala, mais quem saiu com ponto; mais pontos primeiro (empate: ordem da sala)
    placar: fim
      ? Object.keys(g.placar)
          .filter(id => naSalaIds.has(id) || (g.placar[id] ?? 0) > 0)
          .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
          .sort((x, y) => y.pontos - x.pontos)
      : [],
  };
}
