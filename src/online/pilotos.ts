// Pilote a bolinha (só online): cada um corre com um personagem, controlando a própria bolinha. Passos:
// - escolher: um personagem pra cada (podem repetir); quem não escolhe a tempo ganha um sorteado.
// - correr: cada aparelho simula a própria bolinha e manda a posição dela umas 15 vezes por segundo. As posições passam
//   pelo runtime do host (posicoes.ts), fora do estado; aqui só entram as chegadas, medidas no aparelho de cada um.
// - resultado: a classificação e os pontos; dá pra trocar de personagem antes da próxima corrida. Depois, outra ou o fim.
// Corre quem está no ar na largada; quem entra no meio assiste e corre a próxima. Quem cai não segura a corrida.
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now, o progresso de quem não chegou vem em ctx.progressos.
import { medidasDaPista, sortearPista } from '../bolinhas/corrida';
import { CONTAGEM_MS, VERSAO_BOLINHAS } from '../bolinhas/tipos';
import type { Entry, Item } from '../types';
import { baseSettings, COR_PADRAO, placarDaSala, type CorIO } from './corrida';
import type { Action, Ctx, OnlineConfig, PilChegada, PilotosGame, PilotosView, RoomState } from './types';

/** Depois que o primeiro chega, os outros têm este tempo; e a folga do host pra chegada do último segundo. */
export const PIL_FECHAR_MS = 30_000;
export const PIL_GRACA_MS = 1000;
/** A corrida nunca acaba por tempo antes disto, nem de 4 vezes o tempo do piloto automático. */
export const PIL_LIMITE_MS = 90_000;
/** Folga entre o relógio de quem chegou e o do host. */
const FOLGA_MS = 1500;
/** Mais rápido que isto (metros por segundo, na média) ninguém anda: chegada não vale. */
const VEL_MAX = 50;
/** Pontos por lugar; depois do 8º, quem chega ganha 1. Quem não chega, 0. */
export const PIL_PONTOS = [10, 8, 6, 5, 4, 3, 2, 1] as const;
export const pontosDoLugar = (i: number): number => PIL_PONTOS[i] ?? 1;
/** Uma cor por jogador (a sala tem até 16), bem diferentes entre as primeiras. */
export const PIL_CORES = [
  '#ff4d4d', '#2f8bff', '#ffc62b', '#2ecc71', '#b45cff', '#ff8a1f', '#17c9c9', '#ff5fb0',
  '#9acd32', '#7a5cff', '#c98b4a', '#7fd1ff', '#ff9d9d', '#0f9d6b', '#d9d9e3', '#8b1e3f',
] as const;
export const PIL_PADRAO: OnlineConfig['pilotos'] = {
  frs: [...COR_PADRAO.frs], corridas: COR_PADRAO.corridas, tamanho: COR_PADRAO.tamanho, dificuldade: COR_PADRAO.dificuldade, ceu: COR_PADRAO.ceu, batem: true,
};

/** Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai). */
export function pilSettings(c: Partial<OnlineConfig['pilotos']> | null | undefined): OnlineConfig['pilotos'] {
  return { ...baseSettings(c), batem: c?.batem !== false };
}

const jogo = (s: RoomState): PilotosGame | null => (s.phase === 'play' && s.game?.mode === 'pilotos' ? s.game : null);
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
/** Escolhendo: antes da primeira corrida, ou entre uma e outra. */
const escolhendo = (g: PilotosGame) => g.passo === 'escolher' || (g.passo === 'resultado' && g.corrida < g.corridas);

/** Começa o jogo (ou deixa um aviso e continua no lobby). Dá pra jogar sozinho. */
export function startPilotos(s: RoomState, ctx: Ctx, io: CorIO): boolean {
  const cfg = pilSettings(s.cfg.pilotos);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  s.game = {
    mode: 'pilotos', jogo: s.nextSeq++, frs: cfg.frs, corridas: cfg.corridas, tamanho: cfg.tamanho, dificuldade: cfg.dificuldade, batem: cfg.batem,
    passo: 'escolher', escolhas: {}, sorteados: [], prontos: [], recusas: {},
    cores: Object.fromEntries(s.players.map((p, i) => [p.id, i])),
    corrida: 0, pista: null, comprimento: 0, pilotos: [], corredores: {}, inicio: 0, minimo: 0, limite: 0, prazo: 0, chegadas: {}, classificacao: [], historico: [],
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  return true;
}

/** O meu personagem ('' = nenhum). Nome que não está na lista do host fica anotado, pra tela avisar. */
export function pilEscolher(s: RoomState, a: Extract<Action, { type: 'pilEscolher' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !escolhendo(g) || a.jogo !== g.jogo || !naSala(s, a.id) || g.prontos.includes(a.id)) return false;
  if (!a.nome) {
    // entre as corridas o personagem só troca: sem nenhum, a próxima sortearia outro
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
export function pilPronto(s: RoomState, a: Extract<Action, { type: 'pilPronto' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  if (g.prontos.includes(a.id) === a.pronto || (a.pronto && !g.escolhas[a.id])) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(id => id !== a.id);
  s.notice = '';
  conferir(s, g, ctx);
  return true;
}

/** Abre a próxima corrida com quem está no ar; quem não tem personagem ganha um sorteado. */
function largar(s: RoomState, g: PilotosGame, ctx: Ctx) {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  for (const id of noAr(s)) {
    if (g.escolhas[id]) continue;
    const fr = frs[Math.floor(ctx.rand() * frs.length)];
    const lista = (fr !== undefined ? ctx.lists[fr] : null) as Item[] | null;
    if (fr === undefined || !lista?.length) continue;
    g.escolhas[id] = { ...(lista[Math.floor(ctx.rand() * lista.length)] as Item), fr };
    g.sorteados.push(id);
  }
  g.corrida++;
  g.passo = 'correr';
  g.pilotos = noAr(s).filter(id => g.escolhas[id]);
  g.corredores = Object.fromEntries(g.pilotos.map(id => [id, { ...(g.escolhas[id] as Entry) }]));
  g.prontos = [];
  g.recusas = {};
  g.chegadas = {};
  g.classificacao = [];
  g.pista = sortearPista(ctx.rand, g.tamanho, g.dificuldade);
  const m = medidasDaPista(g.pista);
  g.comprimento = m.comprimento;
  g.minimo = Math.round((m.comprimento / VEL_MAX) * 1000);
  g.inicio = ctx.now + CONTAGEM_MS;
  g.limite = g.inicio + Math.max(PIL_LIMITE_MS, Math.round(4 * m.tempoPiloto));
  g.prazo = 0;
  s.notice = '';
}

/** Cheguei: vale o tempo medido no aparelho de quem correu, se der pra acreditar nele. */
export function pilChegou(s: RoomState, a: Extract<Action, { type: 'pilChegou' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'correr' || a.jogo !== g.jogo || a.corrida !== g.corrida) return false;
  if (!g.pilotos.includes(a.id) || !naSala(s, a.id) || g.chegadas[a.id] !== undefined) return false;
  if (!Number.isFinite(a.ms) || a.ms < g.minimo || a.ms > ctx.now - g.inicio + FOLGA_MS) return false;
  if (!Object.keys(g.chegadas).length) g.prazo = Math.min(g.limite, ctx.now + PIL_FECHAR_MS);
  g.chegadas[a.id] = Math.round(a.ms);
  conferir(s, g, ctx);
  return true;
}

/** Fecha a corrida: por tempo quem chegou; depois, quem foi mais longe. */
function abrirResultado(g: PilotosGame, ctx: Ctx) {
  const progresso = (id: string) => {
    const p = ctx.progressos?.[id];
    return typeof p === 'number' && Number.isFinite(p) ? Math.min(g.comprimento, Math.max(0, p)) : 0;
  };
  g.classificacao = g.pilotos
    .map((id): PilChegada => ({ id, ms: g.chegadas[id] ?? null, progresso: g.chegadas[id] === undefined ? progresso(id) : g.comprimento, pontos: 0 }))
    .sort((a, b) => (a.ms ?? Infinity) === (b.ms ?? Infinity) ? b.progresso - a.progresso : (a.ms ?? Infinity) - (b.ms ?? Infinity));
  g.classificacao.forEach((c, i) => {
    if (c.ms === null) return;
    c.pontos = pontosDoLugar(i);
    g.placar[c.id] = (g.placar[c.id] ?? 0) + c.pontos;
  });
  g.historico.push({
    corrida: g.corrida,
    podio: g.classificacao.filter(c => c.ms !== null).slice(0, 3).map(c => ({ nome: g.apelidos[c.id] ?? '?', e: { ...(g.corredores[c.id] as Entry) }, ms: c.ms as number })),
  });
  g.passo = 'resultado';
  g.prazo = 0;
}

/** O host segue: a próxima corrida ou o fim. */
export function pilNext(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'resultado') return false;
  if (g.corrida >= g.corridas) g.passo = 'fim';
  else largar(s, g, ctx);
  return true;
}

/** O host segue sem esperar: larga com quem já escolheu (e sorteia o resto), ou fecha a corrida como está. */
export function pilPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (g?.passo === 'escolher') largar(s, g, ctx);
  else if (g?.passo === 'correr') abrirResultado(g, ctx);
  else return false;
  return true;
}
/** O relógio do host: acabou o tempo de quem falta, ou a corrida passou do limite. */
export const pilVenceu = (g: PilotosGame, now: number): boolean => g.passo === 'correr' && now >= (g.prazo || g.limite) + PIL_GRACA_MS;
export function pilTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !pilVenceu(g, ctx.now)) return false;
  abrirResultado(g, ctx);
  return true;
}

/** Fecha sozinho: todos no ar prontos, ou todos os que correm e estão no ar chegaram. */
function conferir(s: RoomState, g: PilotosGame, ctx: Ctx) {
  const ar = noAr(s);
  if (g.passo === 'escolher') {
    if (g.prontos.length && ar.every(id => g.prontos.includes(id))) largar(s, g, ctx);
  } else if (g.passo === 'correr') {
    if (g.pilotos.every(id => g.chegadas[id] !== undefined || !ar.includes(id))) abrirResultado(g, ctx);
  }
}

/** Alguém entrou, voltou, caiu ou saiu: quem cai não segura; quem o host removeu sai da corrida (quem já chegou fica). */
export function pilMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    if (g.cores[p.id] !== undefined) continue;
    const usadas = new Set(s.players.map(x => g.cores[x.id]));
    let i = 0;
    while (usadas.has(i)) i++;
    g.cores[p.id] = i;
  }
  g.prontos = g.prontos.filter(id => naSala(s, id));
  for (const id of Object.keys(g.recusas)) if (!naSala(s, id)) delete g.recusas[id];
  if (g.passo === 'correr') g.pilotos = g.pilotos.filter(id => naSala(s, id) || g.chegadas[id] !== undefined);
  conferir(s, g, ctx);
}

// ---------- visão ----------

export function pilView(s: RoomState, g: PilotosGame, pid: string, now: number): PilotosView {
  const nome = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const cor = (id: string) => PIL_CORES[(g.cores[id] ?? 0) % PIL_CORES.length] as string;
  const de = (id: string) => ({ nome: nome(id), e: { ...(g.corredores[id] as Entry) }, cor: cor(id) });
  const correndo = g.passo === 'correr';
  const saiu = g.passo === 'resultado' || g.passo === 'fim';
  const meu = g.escolhas[pid];
  return {
    mode: 'pilotos',
    versao: VERSAO_BOLINHAS,
    jogo: g.jogo,
    frs: [...g.frs],
    corridas: g.corridas,
    corrida: g.corrida,
    passo: g.passo,
    batem: g.batem,
    prontos: [...g.prontos],
    meu: meu ? { ...meu } : null,
    sorteado: g.sorteados.includes(pid),
    recusa: g.recusas[pid] ? { ...g.recusas[pid] } : null,
    pilotos: correndo ? g.pilotos.map(id => ({ id, ...de(id), ms: g.chegadas[id] ?? null })) : [],
    pista: g.pista ? { ...g.pista } : null,
    comprimento: g.comprimento,
    decorrido: correndo ? now - g.inicio : 0,
    restante: correndo ? Math.max(0, (g.prazo || g.limite) - now) : 0,
    fechando: correndo && g.prazo > 0,
    resultado: saiu ? g.classificacao.map(c => ({ ...c, ...de(c.id) })) : null,
    historico: structuredClone(g.historico),
    placar: placarDaSala(s, g),
  };
}
