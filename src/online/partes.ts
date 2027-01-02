// Monstro em partes (só online): o host sorteia um personagem e divide a imagem em tantas áreas quanto jogadores no
// ar, sem sobrar pedaço (2: metades; 3: faixas; 4: 2×2; 5: 2 + 3; 6: 3 + 3...). Cada um vê só o recorte da sua área e
// desenha nela, num quadro compartilhado: os traços vão pelo canal de operações (fora do estado da sala), ao vivo pra
// todos ou, com "ao vivo" desligado, só na revelação. Quando todos marcam "pronto" (ou o tempo acaba), aparece o
// desenho montado ao lado do original. Sem pontos: é pra ver o monstro que saiu.
// Enquanto desenham, cada um com área pode pedir outro personagem (trocas.ts); com mais da metade (dos no ar) pedindo,
// troca: quadro novo (outro canal), áreas repartidas de novo (o recorte de cada um muda) e o tempo do começo.
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import type { Entry, FranchiseKey } from '../types';
import type { Ctx, OnlineConfig, PartesGame, PartesView, RoomState } from './types';
import { contarPedidos, marcarPedido, sortearOutro, TROCAS_MAX, trocaVotacao, type TrocaIO } from './trocas';
import type { OpQuadro } from './ops';
import { LADO } from '../components/desenho/pincel';

export const PT_TEMPOS = [60, 90, 120, 180, 0] as const;
export const PT_RODADAS = { min: 1, max: 10, def: 3 } as const;
export const PT_MIN_JOGADORES = 2;
export const PT_MAX_AREAS = 16;
export const PT_GRACA_MS = 2000;
export const PT_ENCERRAR_MS = 3000;
export const PT_PADRAO: OnlineConfig['partes'] = { frs: ['pokemon', 'digimon'], rodadas: PT_RODADAS.def, tempo: 120, aoVivo: true };

export interface PtIO extends TrocaIO {
  label: (k: FranchiseKey) => string;
}

export function ptSettings(c: Partial<OnlineConfig['partes']> | null | undefined): OnlineConfig['partes'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...PT_PADRAO.frs];
  const r = c?.rodadas;
  return {
    frs,
    rodadas: typeof r === 'number' && Number.isFinite(r) ? Math.min(PT_RODADAS.max, Math.max(PT_RODADAS.min, Math.round(r))) : PT_RODADAS.def,
    // a tela oferece PT_TEMPOS; dentro do Desenho vale o tempo dele (0 = sem limite)
    tempo: c?.tempo === 0 || (typeof c?.tempo === 'number' && Number.isInteger(c.tempo) && c.tempo >= 20 && c.tempo <= 600) ? c.tempo : PT_PADRAO.tempo,
    aoVivo: typeof c?.aoVivo === 'boolean' ? c.aoVivo : PT_PADRAO.aoVivo,
  };
}

export type Area = { x: number; y: number; w: number; h: number };

/**
 * Divide a folha (0..1) em n áreas que cobrem tudo, sem buraco nem sobra: até 3, faixas de cima pra baixo (cabeça,
 * corpo, pernas); acima disso, linhas (≈ raiz de n) com as colunas repartidas, as linhas de cima com menos colunas.
 */
export function dividir(n: number): Area[] {
  const total = Math.max(1, Math.min(PT_MAX_AREAS, Math.floor(n)));
  if (total <= 3) return Array.from({ length: total }, (_, i) => ({ x: 0, y: i / total, w: 1, h: 1 / total }));
  const linhas = Math.round(Math.sqrt(total));
  const base = Math.floor(total / linhas);
  const extra = total % linhas;
  const out: Area[] = [];
  for (let l = 0; l < linhas; l++) {
    // as últimas `extra` linhas ganham uma coluna a mais
    const cols = base + (l >= linhas - extra ? 1 : 0);
    for (let c = 0; c < cols; c++) out.push({ x: c / cols, y: l / linhas, w: 1 / cols, h: 1 / linhas });
  }
  return out;
}

/**
 * O canal do quadro da rodada. `base` separa as partidas do Desenho e `troca` (o personagem trocado) abre um quadro
 * novo na mesma rodada. O canal sempre termina em "pt:<rodada>".
 */
export const canalPartes = (rodada: number, base = '', troca = 0) => `${base}${troca > 0 ? `t${troca}-` : ''}pt:${rodada}`;
/** O `base` de um canal (sem a troca e a rodada): "d2-t1-pt:3" → "d2-". */
export const baseDoCanal = (canal: string) => canal.replace(/(?:t\d+-)?pt:\d+$/, '');
/** A chave do monstro montado de uma rodada (a galeria do fim): a do canal sem a troca, que vale a rodada inteira. */
export const chaveMontado = (rodada: number, base = '') => canalPartes(rodada, base);
const jogo = (s: RoomState): PartesGame | null => (s.game?.mode === 'partes' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);

export function startPartes(s: RoomState, ctx: Ctx, io: PtIO): boolean {
  const cfg = ptSettings(s.cfg.partes);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (online(s).length < PT_MIN_JOGADORES) return aviso(`O Monstro em partes precisa de pelo menos ${PT_MIN_JOGADORES} jogadores no ar.`);
  const g: PartesGame = {
    mode: 'partes', frs: cfg.frs, rodadas: cfg.rodadas, tempo: cfg.tempo, aoVivo: cfg.aoVivo,
    rodada: 0, passo: 'desenhar', alvo: null as unknown as Entry, areas: {}, prazo: 0, encerrando: false, prontos: {},
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])), historico: [], base: '', trocas: 0, pedidos: [],
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  abrirRodada(s, g, ctx, io);
  return true;
}

/** Sorteia o personagem e reparte as áreas (em ordem sorteada) entre quem está no ar. */
function abrirRodada(s: RoomState, g: PartesGame, ctx: Ctx, io: PtIO) {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  const k = frs[Math.floor(ctx.rand() * frs.length)] ?? (g.frs[0] as string);
  const list = ctx.lists[k] ?? [];
  if (list.length) g.alvo = io.sortear(s, ctx, k, list);
  g.rodada++;
  g.trocas = 0;
  comecarDesenho(s, g, ctx);
}

/** Reparte as áreas (em ordem sorteada) entre quem está no ar e começa o desenho: ninguém pronto, tempo do começo. */
function comecarDesenho(s: RoomState, g: PartesGame, ctx: Ctx) {
  const ids = shuffle(online(s).map(p => p.id), ctx.rand).slice(0, PT_MAX_AREAS);
  const areas = dividir(ids.length);
  g.areas = Object.fromEntries(ids.map((id, i) => [id, areas[i] as Area]));
  g.prontos = {};
  g.pedidos = [];
  g.passo = 'desenhar';
  g.prazo = g.tempo > 0 ? ctx.now + g.tempo * 1000 : 0;
  g.encerrando = false;
}

/** quem pode pedir outro personagem: quem tem área e está no ar */
const pedintes = (s: RoomState, g: PartesGame) => online(s).filter(p => g.areas[p.id]).map(p => p.id);
const votaTroca = (g: PartesGame) => g.passo === 'desenhar' && !g.encerrando && g.trocas < TROCAS_MAX;

/**
 * Pedir outro personagem (ou desistir, com `pedir` false), enquanto desenham; até TROCAS_MAX por rodada. Mais da metade
 * de quem desenha (no ar) pediu: troca. O novo evita os das outras rodadas e `usados` (das partidas do Desenho).
 */
export function ptTrocar(s: RoomState, a: { id: string; vez: number; troca: number; pedir: boolean }, ctx: Ctx, io: PtIO, usados: readonly Entry[] = []): boolean {
  const g = jogo(s);
  if (!g || !votaTroca(g) || a.vez !== g.rodada || a.troca !== g.trocas) return false;
  if (!pedintes(s, g).includes(a.id) || !marcarPedido(g.pedidos, a.id, a.pedir)) return false;
  conferirTroca(s, g, ctx, io, usados);
  return true;
}

function conferirTroca(s: RoomState, g: PartesGame, ctx: Ctx, io: PtIO, usados: readonly Entry[]) {
  if (!votaTroca(g) || !contarPedidos(g.pedidos, pedintes(s, g)).troca) return;
  const novo = sortearOutro(s, ctx, io, g.frs, g.alvo, [...g.historico.map(h => h.alvo), ...usados]);
  if (!novo) return;
  g.alvo = novo;
  g.trocas++;
  // quadro novo (o canal muda) e áreas de novo, entre quem está no ar agora
  comecarDesenho(s, g, ctx);
}

function revelar(g: PartesGame) {
  g.passo = 'revelar';
  g.prazo = 0;
  g.encerrando = false;
  g.historico.push({ rodada: g.rodada, alvo: { ...g.alvo } });
}

/** "Terminei a minha parte" (ou "voltei a mexer"). Todos prontos: revela. */
export function ptPronto(s: RoomState, a: { id: string; rodada: number; pronto: boolean }): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.rodada !== g.rodada || !g.areas[a.id] || !!g.prontos[a.id] === !!a.pronto) return false;
  if (a.pronto) g.prontos[a.id] = true;
  else delete g.prontos[a.id];
  conferir(s, g);
  return true;
}

function conferir(s: RoomState, g: PartesGame) {
  if (g.passo !== 'desenhar') return;
  const comArea = online(s).filter(p => g.areas[p.id]);
  if (comArea.length && comArea.every(p => g.prontos[p.id])) revelar(g);
}

export function ptTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || g.prazo <= 0 || ctx.now < g.prazo + PT_GRACA_MS) return false;
  revelar(g);
  return true;
}

/** O host encerra o desenho: todos têm uns segundos pra terminar o traço (na revelação, quem segue é o next). */
export function ptPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || g.encerrando) return false;
  g.encerrando = true;
  g.prazo = ctx.now + PT_ENCERRAR_MS;
  return true;
}

export function ptNext(s: RoomState, ctx: Ctx, io: PtIO): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'revelar') return false;
  if (g.rodada >= g.rodadas) {
    g.passo = 'fim';
    return true;
  }
  abrirRodada(s, g, ctx, io);
  return true;
}

/** Alguém entrou, voltou, caiu ou saiu. Com o sorteio (`io`), a votação da troca confere de novo (quem caiu não conta). */
export function ptMudou(s: RoomState, ctx?: Ctx, io?: PtIO): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) g.apelidos[p.id] = p.name;
  conferir(s, g);
  if (ctx && io) conferirTroca(s, g, ctx, io, []);
}

/**
 * Pro runtime: pode mandar traços pra este canal agora (tem área nesta rodada e ainda está desenhando)? `atrasado`: a
 * rodada acabou de ser revelada e o traço que estava no meio ainda chega (o runtime decide a margem de tempo).
 */
export function ptPodeDesenhar(s: RoomState, pid: string, canal: string, atrasado = false): boolean {
  const g = jogo(s);
  return !!g && (g.passo === 'desenhar' || (atrasado && g.passo === 'revelar')) && !!g.areas[pid] &&
    canal === canalPartes(g.rodada, g.base, g.trocas);
}

const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** Pro runtime: das operações de um jogador no Monstro, as que valem (`soMinhasOps`). */
export function ptFiltrarOps(g: PartesGame, pid: string, ops: readonly OpQuadro[]): OpQuadro[] {
  const a = g.areas[pid];
  return a ? soMinhasOps(a, pid, ops) : [];
}
/**
 * Num quadro em que várias pessoas desenham: só as operações que mexem nos objetos de quem mandou (id "pid:...") e dentro
 * da área dele (o `recorte` do objeto, que o quadro põe em tudo que o jogador cria, é a área em unidades da folha).
 * 'limpar' não vale: apagaria o que é dos outros (o quadro com área manda 'del' dos próprios).
 */
export function soMinhasOps(a: { x: number; y: number; w: number; h: number }, pid: string, ops: readonly OpQuadro[]): OpQuadro[] {
  const meu = (id: string) => id.startsWith(`${pid}:`);
  const esperado = { x: a.x * LADO, y: a.y * LADO, w: a.w * LADO, h: a.h * LADO };
  const naArea = (obj: unknown) => {
    const r = isRec(obj) ? obj.recorte : null;
    return isRec(r) && (['x', 'y', 'w', 'h'] as const).every(k => typeof r[k] === 'number' && Math.abs(r[k] - esperado[k]) < 0.5);
  };
  return ops.flatMap((op): OpQuadro[] => {
    if (op.t === 'limpar') return [];
    if (op.t === 'del') {
      const ids = op.ids.filter(meu);
      return ids.length ? [{ t: 'del', ids }] : [];
    }
    return meu(op.id) && naArea(op.obj) ? [op] : [];
  });
}
/** Pro runtime: os traços dos outros vão pra todos agora (ao vivo, ou depois da revelação)? */
export const ptMostraTracos = (g: PartesGame) => g.aoVivo || g.passo !== 'desenhar';

export function ptView(s: RoomState, g: PartesGame, pid: string, now: number): PartesView {
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  return {
    mode: 'partes',
    canal: canalPartes(g.rodada, g.base, g.trocas),
    rodadas: g.rodadas,
    rodada: g.rodada,
    passo: g.passo,
    tempo: g.tempo,
    restante: g.passo === 'desenhar' && g.prazo > 0 ? Math.max(0, g.prazo - now) : 0,
    relogio: g.passo === 'desenhar' && g.prazo > 0,
    encerrando: g.encerrando,
    aoVivo: g.aoVivo,
    alvo: { ...g.alvo },
    minhaArea: g.areas[pid] ? { ...g.areas[pid] } : null,
    areas: Object.entries(g.areas).map(([id, a]) => ({ id, nome: apelido(id), ...a, pronto: !!g.prontos[id] })),
    historico: g.historico.map(h => ({ rodada: h.rodada, alvo: { ...h.alvo } })),
    troca: g.passo === 'desenhar' && !g.encerrando && pedintes(s, g).includes(pid)
      ? trocaVotacao(g.trocas, g.rodada, g.pedidos, pedintes(s, g), pid) : null,
  };
}
