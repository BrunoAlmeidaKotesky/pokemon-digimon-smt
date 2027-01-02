// Sala do modo online: o estado vive no navegador do host e só muda por reduce(estado, ação, ctx).
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now, personagens só de ctx.lists (nada de Math.random, Date ou DOM).
// Filtro por franquia (Campeonato, Draft, Ranking, Desenho, Camiseta, Top da galera, Time dos sonhos, Frankenstein, Tunado e os dois de bolinhas): o reduce troca ctx.lists pelas listas filtradas (filtros.ts),
// inclusive na troca de personagem dos modos de desenho (trocas.ts).
// Cada escolha vira uma votação: quando todos da sala votam (ou o host encerra) ela é apurada; empate vira roleta entre os empatados.
// No Ranking a votação é da posição do personagem da vez (Vote.pos), não de uma carta.
import { buildEntrants, cupChoose, cupPair, startCup } from '../core/cup';
import { shuffle } from '../core/random';
import { type Rank, rankDone, rankEntry, rankFree, rankPlace, rankTop, startRank } from '../core/rank';
import { planSpin } from '../core/spin';
import type { Entry, FranchiseKey, Item } from '../types';
import { draftDrop, type DraftIO, draftNext, draftPick, draftSkip, startDraft } from './draft';
import { ADV_PADRAO, advCaiu, advChute, advEntrou, advNext, advRevelar, advTempo, startAdivinha } from './adivinha';
import { AV_PADRAO, avMudou, avPalpite, avPular, avTempo, avTrocar, startAoVivo } from './aovivo';
import { TEL_PADRAO, startTelefone, telEnviar, telMudou, telNext, telPular, telTempo, telTrocar } from './telefone';
import { PT_PADRAO, ptMudou, ptNext, ptPronto, ptPular, ptTempo, ptTrocar, startPartes } from './partes';
import { DES_PADRAO, type DesIO, desChat, desDelegar, desDesenho, desFechar, desMudou, desNext, desPular, desTempo, desTrocar, desVoto, startDesenho } from './desenho';
import { BAT_PADRAO, type BatIO, batFechar, batGirar, batMudou, batNext, batNome, batPular, batTempo, batVoto, startBatizado } from './batizado';
import { CAM_PADRAO, type CamIO, camDesenho, camFechar, camGirar, camMistura, camMontar, camMudou, camNext, camPergunta, camPronto, camPular, camResposta, camTempo, camVoto, startCamiseta } from './camiseta';
import { GAL_PADRAO, type GalIO, galEscolher, galMudou, galNext, galPronto, galPular, startGalera } from './galera';
import { TIM_PADRAO, type TimIO, startTimes, timEscolher, timFechar, timGirar, timMudou, timNext, timNome, timPronto, timPular, timTempo, timVoto } from './times';
import { FRK_PADRAO, type FrkIO, frkDesenho, frkEscolher, frkFechar, frkGirar, frkMudou, frkNext, frkNome, frkPronto, frkPular, frkTempo, frkVoto, startFrank } from './frank';
import { TUN_PADRAO, type TunIO, startTunado, tunDesenho, tunEscolher, tunFechar, tunMudou, tunNext, tunPular, tunTema, tunTempo, tunTexto, tunVoto } from './tunado';
import { COR_PADRAO, type CorIO, corEscolher, corMudou, corNext, corPalpite, corPronto, corPular, corTempo, startCorrida } from './corrida';
import { PIL_PADRAO, pilChegou, pilEscolher, pilMudou, pilNext, pilPronto, pilPular, pilTempo, startPilotos } from './pilotos';
import { EMP_PADRAO, empEscolher, empMudou, empNext, empPronto, empPular, empQuedas, empTempo, startEmpurra } from './empurra';
import { FUT_PADRAO, futAcao, futMudou, futNext, futPular, startFutebol } from './futebol';
import { avisoDoFiltro, ctxComFiltro } from './filtros';
import type { Action, Ctx, JoinCheck, KingGame, OnlineConfig, Player, RankGame, RoomState, SpinPlan, Vote } from './types';

/** Máximo de jogadores na sala (host incluído). */
export const MAX_PLAYERS = 16;
/** Tamanho máximo do apelido (em caracteres). */
export const MAX_NAME = 16;

export const DEFAULT_CONFIG: OnlineConfig = {
  mode: 'duel',
  secret: false,
  roulette: false,
  duel: ['pokemon', 'digimon'],
  trio: ['pokemon', 'digimon', 'smt'],
  quartet: ['pokemon', 'digimon', 'smt', 'jojo'],
  cup: { size: 16, frs: ['pokemon', 'digimon', 'smt', 'persona', 'jojo', 'ygo', 'bakugan', 'lol', 'overwatch', 'deadlock', 'ff', 'zelda', 'brainrot', 'minecraft', 'kamenrider', 'mario', 'dk', 'megaman', 'marvel', 'dc', 'sujimon'], even: true, mix: true },
  customEdit: false,
  draft: { frs: ['jojo', 'pokemon', 'digimon', 'smt'], x: 3, rounds: 1 },
  rank: { size: 10, frs: ['pokemon', 'digimon'], mix: false },
  adivinha: { ...ADV_PADRAO },
  batizado: structuredClone(BAT_PADRAO),
  desenho: structuredClone(DES_PADRAO),
  aovivo: structuredClone(AV_PADRAO),
  telefone: structuredClone(TEL_PADRAO),
  partes: structuredClone(PT_PADRAO),
  camiseta: structuredClone(CAM_PADRAO),
  galera: structuredClone(GAL_PADRAO),
  times: structuredClone(TIM_PADRAO),
  frank: structuredClone(FRK_PADRAO),
  tunado: structuredClone(TUN_PADRAO),
  corrida: structuredClone(COR_PADRAO),
  pilotos: structuredClone(PIL_PADRAO),
  empurra: structuredClone(EMP_PADRAO),
  futebol: structuredClone(FUT_PADRAO),
};

const LABELS: Record<string, string> = {
  pokemon: 'Pokémon',
  digimon: 'Digimon',
  smt: 'SMT',
  persona: 'Persona',
  jojo: 'JoJo',
  ygo: 'Yu-Gi-Oh!',
  bakugan: 'Bakugan',
  lol: 'LoL',
  overwatch: 'Overwatch',
  deadlock: 'Deadlock',
  ff: 'Final Fantasy',
  zelda: 'Zelda',
  brainrot: 'Brainrot',
  minecraft: 'Minecraft',
  kamenrider: 'Kamen Rider',
  mario: 'Super Mario',
  dk: 'Donkey Kong',
  megaman: 'Mega Man',
  marvel: 'Marvel',
  dc: 'DC',
  sujimon: 'Sujimon',
};

/** Rótulo da franquia nos avisos (franquia desconhecida: a própria chave). */
/** rótulos das franquias customizadas da ação em andamento (vêm do ctx) */
let extraLabels: Record<string, string> = {};
export function frLabel(k: FranchiseKey): string {
  return LABELS[k] ?? extraLabels[k] ?? k;
}

/** Texto da coroa sobre a carta de quem vem ganhando seguido ('' se ainda não ganhou). */
export function crown(streak: number): string {
  if (streak <= 0) return '';
  return streak === 1 ? '♛ 1 vitória' : `♛ ${streak} vitórias`;
}

const missing = (k: FranchiseKey) => `Lista de ${frLabel(k)} ainda não carregou.`;

/** O que o Draft (draft.ts) usa daqui: a mesma votação e os mesmos rótulos. */
const DRAFT_IO: DraftIO = { openVote: (s, items, extras) => openVote(s, items, extras), label: frLabel };
/** O que o Batizado (batizado.ts) usa daqui: o saco de sorteio da sala e os rótulos. */
const BAT_IO: BatIO = { sortear: (s, ctx, k, list) => pick(s, ctx, k, list, []), label: frLabel };
/** O mesmo pro Desenho (desenho.ts) e os tipos dele; na troca de personagem, o sorteio evita os nomes pedidos. */
const DES_IO: DesIO = { sortear: (s, ctx, k, list, evitar = []) => pick(s, ctx, k, list, evitar), label: frLabel };
/** O mesmo pra Camiseta (camiseta.ts): as ideias de cada um evitam repetir personagem. */
const CAM_IO: CamIO = DES_IO;
/** O que o Top da galera (galera.ts) usa daqui: a votação da posição do Ranking e os rótulos. */
const GAL_IO: GalIO = { abrir: (s, r) => openRankVote(s, r), label: frLabel };
/** O mesmo pro Time dos sonhos (times.ts): o saco da sala completa o time de quem não terminou. */
const TIM_IO: TimIO = DES_IO;
/** O que o Frankenstein (frank.ts) usa daqui: os rótulos (as ofertas saem do saco de cada jogador, lá dentro). */
const FRK_IO: FrkIO = { label: frLabel };
/** O que o Tunado (tunado.ts) usa daqui: os rótulos. */
const TUN_IO: TunIO = { label: frLabel };
/** O mesmo pros modos de bolinhas (corrida.ts, pilotos.ts e empurra.ts). */
const COR_IO: CorIO = { label: frLabel };

export function createRoom(code: string, host: { id: string; name: string }, cfg: OnlineConfig = DEFAULT_CONFIG): RoomState {
  return {
    code,
    hostId: host.id,
    players: [{ id: host.id, name: host.name.trim(), host: true, online: true }],
    cfg: structuredClone(cfg),
    phase: 'lobby',
    game: null,
    vote: null,
    bags: {},
    nextSeq: 1,
    notice: '',
  };
}

/**
 * Quem pode entrar e com qual id: o mesmo id volta pro lugar; apelido de alguém que caiu (sem diferenciar maiúsculas)
 * recupera o lugar dele (outro aparelho); apelido de quem está online é recusado; sala cheia recusa quem é novo.
 */
export function canJoin(s: RoomState, id: string, name: string): JoinCheck {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n || [...n].length > MAX_NAME) return { ok: false, reason: 'Escolha um apelido.' };
  if (s.players.some(p => p.id === id)) return { ok: true, id };
  const low = n.toLowerCase();
  const twin = s.players.find(p => p.name.toLowerCase() === low);
  if (twin) return twin.online ? { ok: false, reason: 'Já tem alguém com esse apelido na sala.' } : { ok: true, id: twin.id };
  if (s.players.length >= MAX_PLAYERS) return { ok: false, reason: 'A sala está cheia (16 jogadores).' };
  return { ok: true, id };
}

/** Aplica a ação. Não muda `s`: devolve um estado novo, ou o próprio `s` se a ação não vale agora. */
export function reduce(s: RoomState, a: Action, ctx: Ctx): RoomState {
  const t = structuredClone(s);
  extraLabels = ctx.labels ?? {};
  try {
    // os sorteios do modo já saem das listas com o filtro por franquia; `ctx` (sem filtro) vai junto pra conferir o filtro
    return apply(t, a, ctxComFiltro(ctx, s.cfg), ctx) ? t : s;
  } finally {
    extraLabels = {};
  }
}

/** Muda `s` (já clonado); false = ação ignorada. `ctx`: listas com o filtro do modo; `cru`: sem o filtro. */
function apply(s: RoomState, a: Action, ctx: Ctx, cru: Ctx): boolean {
  switch (a.type) {
    case 'join': {
      const id = join(s, a.id, a.name);
      if (id !== null) {
        advEntrou(s, id, ctx);
        batMudou(s, ctx);
        desMudou(s, ctx, DES_IO);
        mudouDesenhos(s, ctx);
        camMudou(s, ctx);
        galMudou(s, ctx, GAL_IO);
        timMudou(s, ctx, TIM_IO);
        frkMudou(s, ctx);
        tunMudou(s, ctx);
        corMudou(s, ctx);
        pilMudou(s, ctx);
        empMudou(s, ctx);
        futMudou(s, ctx);
      }
      return id !== null;
    }
    case 'online': {
      const p = s.players.find(x => x.id === a.id);
      if (!p || p.online === !!a.online) return false;
      p.online = !!a.online;
      // Adivinha: quem caiu na própria vez é pulado; quem volta pode assumir a vez se ninguém estava nela
      if (p.online) advEntrou(s, p.id, ctx);
      else advCaiu(s, p.id, ctx, false);
      // Batizado e Desenho: quem caiu não segura mais a fase de escrever (desenhar) nem a votação (nem a da troca)
      batMudou(s, ctx);
      desMudou(s, ctx, DES_IO);
      mudouDesenhos(s, ctx);
      camMudou(s, ctx);
      galMudou(s, ctx, GAL_IO);
      timMudou(s, ctx, TIM_IO);
      frkMudou(s, ctx);
      tunMudou(s, ctx);
      corMudou(s, ctx);
      pilMudou(s, ctx);
      empMudou(s, ctx);
      futMudou(s, ctx);
      return true;
    }
    case 'leave': {
      // no meio de um Desenho, de uma Camiseta, de um Time dos sonhos, de um Frankenstein, de um Tunado ou das bolinhas, sair conta como cair: o
      // lugar, os pontos, a vez, os desenhos, as frases, o time e a criatura ficam, e a pessoa volta pelo apelido
      const p = s.players.find(x => x.id === a.id);
      if (s.phase === 'play' && (s.game?.mode === 'desenho' || s.game?.mode === 'camiseta' || s.game?.mode === 'times' || s.game?.mode === 'frank' || s.game?.mode === 'tunado' || s.game?.mode === 'corrida' || s.game?.mode === 'pilotos' || s.game?.mode === 'empurra' || s.game?.mode === 'futebol') && p && !p.host) {
        return p.online ? apply(s, { type: 'online', id: a.id, online: false }, ctx, cru) : false;
      }
      return remove(s, a.id, ctx);
    }
    case 'kick':
      return remove(s, a.id, ctx);
    case 'config':
      return config(s, a.patch);
    case 'start': {
      // filtro por franquia sem catálogo, ou que não deixou ninguém: nem começa
      const aviso = s.phase === 'lobby' ? avisoDoFiltro(s.cfg, cru, frLabel) : '';
      return aviso ? notice(s, aviso) : start(s, ctx);
    }
    case 'lobby':
      if (s.phase === 'lobby' && !s.game && !s.vote && !s.notice) return false;
      s.phase = 'lobby';
      s.game = null;
      s.vote = null;
      s.notice = '';
      return true;
    case 'vote':
      if (s.game?.mode === 'batizado') return batVoto(s, a, ctx);
      if (s.game?.mode === 'camiseta') return camVoto(s, a, ctx);
      if (s.game?.mode === 'times') return timVoto(s, a, ctx);
      if (s.game?.mode === 'frank') return frkVoto(s, a, ctx);
      if (s.game?.mode === 'tunado') return tunVoto(s, a, ctx);
      return vote(s, a.id, a.seq, a.idx, ctx);
    case 'close':
      if (s.game?.mode === 'batizado') return batFechar(s, ctx);
      if (s.game?.mode === 'desenho') return desFechar(s, ctx);
      if (s.game?.mode === 'camiseta') return camFechar(s, ctx);
      if (s.game?.mode === 'times') return timFechar(s, ctx);
      if (s.game?.mode === 'frank') return frkFechar(s, ctx);
      if (s.game?.mode === 'tunado') return tunFechar(s, ctx);
      if (!isOpen(s)) return false;
      tally(s, ctx);
      return true;
    case 'spin':
      if (s.game?.mode === 'camiseta') return camGirar(s, ctx);
      if (s.game?.mode === 'times') return timGirar(s, ctx);
      if (s.game?.mode === 'frank') return frkGirar(s, ctx);
      return s.game?.mode === 'batizado' ? batGirar(s, ctx) : hostSpin(s, ctx);
    case 'next':
      return next(s, ctx);
    case 'pick':
      return draftPick(s, a, ctx, DRAFT_IO);
    case 'skip':
      if (s.game?.mode === 'batizado') return batPular(s, ctx);
      if (s.game?.mode === 'desenho') return desPular(s, ctx, DES_IO);
      if (s.game?.mode === 'aovivo') return avPular(s, ctx, DES_IO);
      if (s.game?.mode === 'telefone') return telPular(s, ctx);
      if (s.game?.mode === 'partes') return ptPular(s, ctx);
      if (s.game?.mode === 'camiseta') return camPular(s, ctx);
      if (s.game?.mode === 'galera') return galPular(s, ctx, GAL_IO);
      if (s.game?.mode === 'times') return timPular(s, ctx, TIM_IO);
      if (s.game?.mode === 'frank') return frkPular(s, ctx);
      if (s.game?.mode === 'tunado') return tunPular(s, ctx);
      if (s.game?.mode === 'corrida') return corPular(s, ctx);
      if (s.game?.mode === 'pilotos') return pilPular(s, ctx);
      if (s.game?.mode === 'empurra') return empPular(s, ctx);
      if (s.game?.mode === 'futebol') return futPular(s, ctx);
      return s.game?.mode === 'adivinha' ? advRevelar(s) : draftSkip(s, ctx, DRAFT_IO);
    case 'chute':
      return advChute(s, a, ctx);
    case 'tempo':
      if (s.game?.mode === 'desenho') return desTempo(s, ctx, DES_IO);
      if (s.game?.mode === 'aovivo') return avTempo(s, ctx, DES_IO);
      if (s.game?.mode === 'telefone') return telTempo(s, ctx);
      if (s.game?.mode === 'partes') return ptTempo(s, ctx);
      if (s.game?.mode === 'camiseta') return camTempo(s, ctx);
      if (s.game?.mode === 'times') return timTempo(s, ctx, TIM_IO);
      if (s.game?.mode === 'frank') return frkTempo(s, ctx);
      if (s.game?.mode === 'tunado') return tunTempo(s, ctx);
      if (s.game?.mode === 'corrida') return corTempo(s, ctx);
      if (s.game?.mode === 'pilotos') return pilTempo(s, ctx);
      if (s.game?.mode === 'empurra') return empTempo(s, ctx);
      return s.game?.mode === 'batizado' ? batTempo(s, ctx) : advTempo(s, ctx);
    case 'nome':
      return batNome(s, a, ctx);
    case 'desenho':
      return desDesenho(s, a, ctx);
    case 'votoDesenho':
      return desVoto(s, a, ctx);
    case 'chat':
      return desChat(s, a);
    // Ao vivo, Telefone e Monstro: sozinhos ou como a partida da vez do Desenho
    // o chute confere com a franquia inteira (sem o filtro): outro personagem dela não conta como acerto
    case 'palpite':
      return s.game?.mode === 'desenho' ? desDelegar(s, x => avPalpite(x, a, ctx, cru.lists)) : avPalpite(s, a, ctx, cru.lists);
    case 'telefone':
      return s.game?.mode === 'desenho' ? desDelegar(s, x => telEnviar(x, a, ctx)) : telEnviar(s, a, ctx);
    case 'pronto':
      return s.game?.mode === 'desenho' ? desDelegar(s, x => ptPronto(x, a)) : ptPronto(s, a);
    // troca de personagem: no Desenho (Tema, Narração, Memória e as partidas de dentro) ou nos modos sozinhos
    case 'trocar':
      if (s.game?.mode === 'desenho') return desTrocar(s, a, ctx, DES_IO);
      if (s.game?.mode === 'aovivo') return avTrocar(s, a, ctx, DES_IO);
      if (s.game?.mode === 'telefone') return telTrocar(s, a, ctx, DES_IO);
      return s.game?.mode === 'partes' ? ptTrocar(s, a, ctx, DES_IO) : false;
    // Camiseta
    case 'camDesenho':
      return camDesenho(s, a);
    case 'camPergunta':
      return camPergunta(s, a);
    case 'camResposta':
      return camResposta(s, a, ctx);
    case 'camPronto':
      return camPronto(s, a, ctx);
    case 'camMistura':
      return camMistura(s, a, ctx);
    case 'camMontar':
      return camMontar(s, a, ctx);
    // Top da galera
    case 'galEscolher':
      return galEscolher(s, a, ctx);
    case 'galPronto':
      return galPronto(s, a, ctx, GAL_IO);
    // Time dos sonhos
    case 'timEscolher':
      return timEscolher(s, a, ctx);
    case 'timNome':
      return timNome(s, a);
    case 'timPronto':
      return timPronto(s, a, ctx, TIM_IO);
    // Frankenstein
    case 'frkEscolher':
      return frkEscolher(s, a);
    case 'frkNome':
      return frkNome(s, a);
    case 'frkPronto':
      return frkPronto(s, a, ctx);
    case 'frkDesenho':
      return frkDesenho(s, a, ctx);
    // Tunado
    case 'tunTema':
      return tunTema(s, a, ctx);
    case 'tunTexto':
      return tunTexto(s, a, ctx);
    case 'tunEscolher':
      return tunEscolher(s, a, ctx);
    case 'tunDesenho':
      return tunDesenho(s, a, ctx);
    // Corrida de bolinhas
    case 'corEscolher':
      return corEscolher(s, a, ctx);
    case 'corPronto':
      return corPronto(s, a, ctx);
    case 'corPalpite':
      return corPalpite(s, a, ctx);
    // Pilote a bolinha
    case 'pilEscolher':
      return pilEscolher(s, a, ctx);
    case 'pilPronto':
      return pilPronto(s, a, ctx);
    case 'pilChegou':
      return pilChegou(s, a, ctx);
    // Empurra-empurra
    case 'empEscolher':
      return empEscolher(s, a, ctx);
    case 'empPronto':
      return empPronto(s, a, ctx);
    case 'empQuedas':
      return empQuedas(s, a, ctx);
    // Futebol
    case 'futLado': case 'futBase': case 'futEscolher': case 'futPronto': case 'futBandeira': case 'futTrocar': case 'futFim':
      return futAcao(s, a, ctx);
    default:
      return false;
  }
}

// ---------- jogadores ----------

/** Põe o jogador na sala (ou de volta nela); devolve o id dele, ou null se não entrou. */
function join(s: RoomState, id: string, name: string): string | null {
  const chk = canJoin(s, id, name);
  if (!chk.ok) return null;
  const p = s.players.find(x => x.id === chk.id);
  if (p) {
    if (p.online) return null;
    p.online = true;
    return p.id;
  }
  s.players.push({ id: chk.id, name: name.trim(), host: false, online: true });
  return chk.id;
}

function remove(s: RoomState, id: string, ctx: Ctx): boolean {
  const i = s.players.findIndex(p => p.id === id);
  if (i < 0 || id === s.hostId || (s.players[i] as Player).host) return false;
  s.players.splice(i, 1);
  if (isOpen(s)) {
    delete s.vote.ballots[id];
    if (allVoted(s, s.vote)) tally(s, ctx);
  }
  // Draft: o time dele some e, se só faltava ele escolher, a rodada anda
  draftDrop(s, id, ctx, DRAFT_IO);
  // Adivinha: sai da ordem (se era a vez dele, passa pro próximo)
  advCaiu(s, id, ctx, true);
  // Batizado e Desenho: se só faltava ele mandar o nome (o desenho) ou votar, a fase fecha
  batMudou(s, ctx);
  desMudou(s, ctx, DES_IO);
  mudouDesenhos(s, ctx);
  camMudou(s, ctx);
  galMudou(s, ctx, GAL_IO);
  timMudou(s, ctx, TIM_IO);
  frkMudou(s, ctx);
  tunMudou(s, ctx);
  corMudou(s, ctx);
  pilMudou(s, ctx);
  empMudou(s, ctx);
  futMudou(s, ctx);
  return true;
}

/** Ao vivo, Telefone e Monstro em partes: alguém entrou, voltou, caiu ou saiu. */
function mudouDesenhos(s: RoomState, ctx: Ctx) {
  avMudou(s, ctx);
  telMudou(s, ctx);
  ptMudou(s, ctx, DES_IO);
}

function config(s: RoomState, patch: Partial<OnlineConfig> | null | undefined): boolean {
  if (s.phase !== 'lobby' || !patch || typeof patch !== 'object') return false;
  const cfg = s.cfg as unknown as Record<string, unknown>;
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || !(k in cfg)) continue;
    cfg[k] = structuredClone(v);
    changed = true;
  }
  return changed;
}

// ---------- sorteio (saco de bolinhas da sala) ----------

function listOf(ctx: Ctx, k: FranchiseKey): Item[] | null {
  const l = ctx.lists[k];
  return l && l.length ? l : null;
}

/** Próximo nome do saco da franquia (refaz embaralhado quando esvazia; nomes que não estão na lista são ignorados). */
function draw(s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[]): Item {
  const byName = new Map(list.map(x => [x.name, x] as const));
  let bag = (s.bags[k] ?? []).filter(n => byName.has(n));
  if (!bag.length) bag = shuffle(list.map(x => x.name), ctx.rand);
  const name = bag.pop() as string;
  s.bags[k] = bag;
  return byName.get(name) as Item;
}

/** Sorteia evitando os nomes de `avoid` (quem está na tela), até 20 tentativas; depois aceita o que vier. */
function pick(s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[], avoid: Entry[]): Entry {
  const names = new Set(avoid.map(e => e.name));
  let it: Entry;
  let tries = 0;
  do {
    it = { ...draw(s, ctx, k, list), fr: k };
  } while (names.has(it.name) && ++tries < 20);
  return it;
}

// ---------- partida ----------

function notice(s: RoomState, msg: string): boolean {
  s.notice = msg;
  return true;
}

function start(s: RoomState, ctx: Ctx): boolean {
  if (s.phase !== 'lobby') return false;
  const cfg = s.cfg;
  if (cfg.mode === 'adivinha') return startAdivinha(s, ctx, frLabel);
  if (cfg.mode === 'batizado') return startBatizado(s, ctx, BAT_IO);
  if (cfg.mode === 'desenho') return startDesenho(s, ctx, DES_IO);
  if (cfg.mode === 'aovivo') return startAoVivo(s, ctx, DES_IO);
  if (cfg.mode === 'telefone') return startTelefone(s, ctx, DES_IO);
  if (cfg.mode === 'partes') return startPartes(s, ctx, DES_IO);
  if (cfg.mode === 'camiseta') return startCamiseta(s, ctx, CAM_IO);
  if (cfg.mode === 'galera') return startGalera(s, ctx, GAL_IO);
  if (cfg.mode === 'times') return startTimes(s, ctx, TIM_IO);
  if (cfg.mode === 'frank') return startFrank(s, ctx, FRK_IO);
  if (cfg.mode === 'tunado') return startTunado(s, ctx, TUN_IO);
  if (cfg.mode === 'corrida') return startCorrida(s, ctx, COR_IO);
  if (cfg.mode === 'pilotos') return startPilotos(s, ctx, COR_IO);
  if (cfg.mode === 'empurra') return startEmpurra(s, ctx, COR_IO);
  if (cfg.mode === 'futebol') return startFutebol(s, ctx, COR_IO);
  if (cfg.mode === 'draft') {
    const frs: unknown[] = Array.isArray(cfg.draft?.frs) ? cfg.draft.frs : [];
    if (!frs.length) return notice(s, 'Escolha pelo menos uma franquia.');
    if (frs.some(k => typeof k !== 'string')) return notice(s, 'Franquia desconhecida no Draft.');
    if (new Set(frs).size !== frs.length) return notice(s, 'Cada franquia só pode aparecer uma vez no Draft.');
    const miss = (frs as FranchiseKey[]).find(k => !listOf(ctx, k));
    if (miss !== undefined) return notice(s, missing(miss));
    startDraft(s, ctx, DRAFT_IO);
    return true;
  }
  if (cfg.mode === 'rank') {
    const raw: unknown[] = Array.isArray(cfg.rank?.frs) ? cfg.rank.frs : [];
    if (!raw.length) return notice(s, 'Escolha pelo menos uma franquia.');
    if (raw.some(k => typeof k !== 'string')) return notice(s, 'Franquia desconhecida no Ranking.');
    const frs = [...new Set(raw as FranchiseKey[])];
    const miss = frs.find(k => !listOf(ctx, k));
    if (miss !== undefined) return notice(s, missing(miss));
    const lists: Record<FranchiseKey, Item[]> = Object.fromEntries(frs.map(k => [k, listOf(ctx, k) as Item[]]));
    // a fila inteira é sorteada agora (saco da sala) e fica só no host: os jogadores veem um personagem por vez
    const rank = startRank({
      frs, size: cfg.rank.size, mix: cfg.rank.mix === true, lists, rand: ctx.rand,
      draw: (k, avoid) => pick(s, ctx, k, lists[k] as Item[], avoid),
    });
    if (rankDone(rank)) return notice(s, 'Poucos personagens para o ranking.');
    const g: RankGame = { mode: 'rank', rank };
    s.game = g;
    s.phase = 'play';
    s.notice = '';
    openRankVote(s, g.rank);
    return true;
  }
  if (cfg.mode === 'cup') {
    const frs = cfg.cup.frs.filter(k => listOf(ctx, k));
    if (!frs.length) return notice(s, cfg.cup.frs.length ? missing(cfg.cup.frs[0] as string) : 'Escolha pelo menos uma franquia.');
    const lists: Record<string, Item[]> = {};
    frs.forEach(k => (lists[k] = listOf(ctx, k) as Item[]));
    const { size, even, mix } = cfg.cup;
    // `k` estável: a chave chega pela rede e `same()` ainda reconhece o mesmo personagem
    const entrants = buildEntrants({ frs, size, even, mix, lists, rand: ctx.rand }).map((e, i): Entry => ({ ...e, k: `c${i}` }));
    if (entrants.length < 2) return notice(s, 'Poucos personagens para o campeonato.');
    const cup = startCup(entrants, mix);
    s.game = { mode: 'cup', cup };
    s.phase = 'play';
    s.notice = '';
    openVote(s, [...(cupPair(cup) as [Entry, Entry])], ['', '']);
    return true;
  }
  // Duelo, Trio e Quarteto: o mesmo rei do morro, com um lado por franquia configurada
  if (cfg.mode !== 'duel' && cfg.mode !== 'trio' && cfg.mode !== 'quartet') return false;
  const frs: FranchiseKey[] = [...cfg[cfg.mode]];
  const miss = frs.find(k => !listOf(ctx, k));
  if (miss !== undefined) return notice(s, missing(miss));
  const slots: Entry[] = [];
  for (const k of frs) slots.push(pick(s, ctx, k, listOf(ctx, k) as Item[], slots));
  const g: KingGame = { mode: cfg.mode, frs, slots, streak: frs.map(() => 0) };
  s.game = g;
  s.phase = 'play';
  s.notice = '';
  openKingVote(s, g);
  return true;
}

function next(s: RoomState, ctx: Ctx): boolean {
  const g = s.game;
  if (g?.mode === 'adivinha') return advNext(s, ctx);
  if (g?.mode === 'batizado') return batNext(s, ctx, BAT_IO);
  if (g?.mode === 'desenho') return desNext(s, ctx, DES_IO);
  if (g?.mode === 'aovivo') return avPular(s, ctx, DES_IO);
  if (g?.mode === 'telefone') return telNext(s);
  if (g?.mode === 'partes') return ptNext(s, ctx, DES_IO);
  if (g?.mode === 'camiseta') return camNext(s, ctx, CAM_IO);
  if (g?.mode === 'galera') return galNext(s, ctx, GAL_IO);
  if (g?.mode === 'times') return timNext(s, ctx);
  if (g?.mode === 'frank') return frkNext(s, ctx);
  if (g?.mode === 'tunado') return tunNext(s, ctx);
  if (g?.mode === 'corrida') return corNext(s, ctx);
  if (g?.mode === 'pilotos') return pilNext(s, ctx);
  if (g?.mode === 'empurra') return empNext(s, ctx);
  if (g?.mode === 'futebol') return futNext(s);
  const v = s.vote;
  if (s.phase !== 'play' || !g || !v || !v.result) return false;
  if (g.mode === 'draft') return draftNext(s, ctx, DRAFT_IO);
  const win = v.result.win;
  if (g.mode === 'rank') {
    if (!rankPlace(g.rank, win)) return false;
    s.notice = '';
    openRankVote(s, g.rank);
    return true;
  }
  if (g.mode === 'cup') {
    const pair = cupPair(g.cup);
    if (!pair) return false;
    cupChoose(g.cup, pair[win === 1 ? 1 : 0], ctx.rand);
    s.notice = '';
    const nx = cupPair(g.cup);
    if (nx) openVote(s, [...nx], ['', '']);
    else s.vote = null;
    return true;
  }
  const lists = g.frs.map(k => listOf(ctx, k));
  const miss = g.frs.findIndex((_, i) => i !== win && !lists[i]);
  if (miss >= 0) return notice(s, missing(g.frs[miss] as string));
  g.streak[win] = (g.streak[win] ?? 0) + 1;
  const old = [...g.slots];
  const fresh: Entry[] = [];
  g.frs.forEach((k, i) => {
    if (i === win) return;
    const list = lists[i] as Item[];
    // evita quem está na tela (inclusive quem acabou de perder); se a lista for pequena demais pra isso,
    // evita só quem vai ficar na tela (o vencedor e os desafiantes já sorteados)
    const seen = [...old, ...fresh];
    const names = new Set(seen.map(e => e.name));
    const avoid = list.some(x => !names.has(x.name)) ? seen : [old[win] as Entry, ...fresh];
    const it = pick(s, ctx, k, list, avoid);
    fresh.push(it);
    g.slots[i] = it;
    g.streak[i] = 0;
  });
  s.notice = '';
  openKingVote(s, g);
  return true;
}

// ---------- votação ----------

function openVote(s: RoomState, items: Entry[], extras: string[]): void {
  s.vote = { seq: s.nextSeq++, items, extras, ballots: {}, result: null };
}

function openKingVote(s: RoomState, g: KingGame): void {
  openVote(s, [...g.slots], g.streak.map(crown));
}

/** Ranking: votação da posição do personagem da vez entre as livres do top da vez; acabou = sem votação. */
function openRankVote(s: RoomState, r: Rank): void {
  const t = rankTop(r);
  const e = rankEntry(r);
  if (!t || !e) {
    s.vote = null;
    return;
  }
  openVote(s, [e], ['']);
  (s.vote as Vote).pos = { n: t.slots.length, free: rankFree(t) };
}

/** Opções da votação: as posições livres (Ranking) ou os índices das cartas. */
const options = (v: Vote): number[] => (v.pos ? [...v.pos.free] : v.items.map((_, i) => i));

function isOpen(s: RoomState): s is RoomState & { vote: Vote } {
  return s.phase === 'play' && !!s.vote && !s.vote.result;
}

function allVoted(s: RoomState, v: Vote): boolean {
  return s.players.every(p => Object.hasOwn(v.ballots, p.id));
}

function vote(s: RoomState, id: string, seq: number, idx: number, ctx: Ctx): boolean {
  if (!isOpen(s)) return false;
  const v = s.vote;
  if (seq !== v.seq || !Number.isInteger(idx) || !options(v).includes(idx)) return false;
  if (!s.players.some(p => p.id === id)) return false;
  if (v.ballots[id] === idx) return false;
  v.ballots[id] = idx;
  if (allVoted(s, v)) tally(s, ctx);
  return true;
}

/** Votos por item (ou por posição, no Ranking) e quem votou (na ordem dos jogadores). */
function count(s: RoomState, v: Vote): { counts: number[]; voters: string[][] } {
  const n = v.pos ? v.pos.n : v.items.length;
  const counts: number[] = Array.from({ length: n }, () => 0);
  const voters: string[][] = Array.from({ length: n }, () => []);
  for (const p of s.players) {
    if (!Object.hasOwn(v.ballots, p.id)) continue;
    const i = v.ballots[p.id] as number;
    counts[i] = (counts[i] as number) + 1;
    (voters[i] as string[]).push(p.id);
  }
  return { counts, voters };
}

/** Roleta entre `among` (índices de vote.items): para em among[(start + total) % m]. */
function roulette(s: RoomState, ctx: Ctx, among: number[]): { win: number; spin: SpinPlan } {
  const m = among.length;
  const { start, total } = planSpin(m, ctx.rand);
  return { win: among[(start + total) % m] as number, spin: { id: s.nextSeq++, among, start, total, at: ctx.now } };
}

/**
 * Apura com os votos atuais: um mais votado ganha; empate (inclusive sem votos) vai pra roleta entre os empatados.
 * No Ranking só contam as posições livres (sem votos, a roleta gira entre todas elas).
 */
function tally(s: RoomState, ctx: Ctx): void {
  const v = s.vote as Vote;
  const { counts, voters } = count(s, v);
  const opts = options(v);
  const max = Math.max(...opts.map(i => counts[i] as number));
  const top = opts.filter(i => counts[i] === max);
  if (top.length === 1) {
    v.result = { counts, voters, win: top[0] as number, tie: null, how: 'votos', spin: null };
    return;
  }
  const r = roulette(s, ctx, [...top]);
  v.result = { counts, voters, win: r.win, tie: top, how: 'empate', spin: r.spin };
}

/** O host gira a roleta entre todos os itens, ou posições livres (só com cfg.roulette); os votos já dados continuam na contagem. */
function hostSpin(s: RoomState, ctx: Ctx): boolean {
  if (!s.cfg.roulette || !isOpen(s)) return false;
  const v = s.vote;
  const { counts, voters } = count(s, v);
  const r = roulette(s, ctx, options(v));
  v.result = { counts, voters, win: r.win, tie: null, how: 'roleta', spin: r.spin };
  return true;
}
