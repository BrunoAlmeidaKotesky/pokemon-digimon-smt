// Desenho (só online): o host sorteia um personagem das franquias escolhidas e todo mundo desenha. Três tipos:
// - Tema: todos veem só o nome (e a franquia) e desenham de cabeça; a imagem aparece na votação, pra comparar.
// - Narração: um jogador (o narrador, um por vez) vê o personagem e descreve no chat; os outros desenham. O nome que
//   o narrador digitar é escondido no chat.
// - Memória: a imagem aparece pra todos por uns segundos e some; depois desenham o que lembrarem.
// Depois todos votam no melhor desenho (anônimo; vale votar no próprio). Empate vai pra roleta. Cada voto vale 1
// ponto e o desenho vencedor ganha mais 2. Com vários tipos, cada rodada passa por todos eles, na ordem.
// Ao vivo, Telefone sem fio e Monstro em partes também são tipos: a partida deles corre em `sub`, com as regras do
// próprio modo (aovivo.ts, telefone.ts, partes.ts, rodando uma vez), e os pontos do Ao vivo entram no placar do Desenho.
// As imagens dos desenhos não ficam no estado (que vai pra todos a cada ação): o runtime do host guarda à parte e
// manda uma vez só, quando a votação abre. Aqui só se conta quem mandou.
// Troca de personagem (trocas.ts): na Narração, o narrador troca; no Tema e na Memória, a sala vota. Trocou: os
// desenhos mandados não valem mais, o tempo recomeça e a Memória volta a mostrar a imagem (a nova).
// Tudo puro, como o resto da sala: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import { planSpin } from '../core/spin';
import type { Entry, FranchiseKey } from '../types';
import type { Ctx, DesenhoGame, DesenhoView, OnlineConfig, RoomState, TipoDesenho, TrocaView } from './types';
import { avMudou, avPular, avTempo, avTrocar, avView, startAoVivo } from './aovivo';
import { startTelefone, telMudou, telNext, telPular, telTempo, telTrocar, telView } from './telefone';
import { ptMudou, ptNext, ptPular, ptTempo, ptTrocar, ptView, startPartes } from './partes';
import { contarPedidos, marcarPedido, sortearOutro, TROCAS_MAX, trocaSozinho, trocaVotacao, type TrocaIO } from './trocas';
import { limparFiltros } from '../filtros/facetas';
import { limparLivre } from './texto';

export const DES_TIPOS: { id: TipoDesenho; rotulo: string; desc: string }[] = [
  { id: 'tema', rotulo: 'Tema', desc: 'o site sorteia um personagem e mostra só o nome; todo mundo desenha de cabeça' },
  { id: 'narracao', rotulo: 'Narração', desc: 'um jogador vê o personagem e descreve no chat; os outros desenham' },
  { id: 'memoria', rotulo: 'Memória', desc: 'a imagem aparece por uns segundos e some; desenhe o que lembrar' },
  { id: 'aovivo', rotulo: 'Ao vivo', desc: 'na vez de cada um, um desenha e os outros veem os traços chegando e chutam o nome' },
  { id: 'telefone', rotulo: 'Telefone sem fio', desc: 'desenha, o próximo descreve, o outro desenha o texto... e no fim mostra tudo' },
  { id: 'partes', rotulo: 'Monstro em partes', desc: 'a imagem dividida entre todos; cada um desenha o seu pedaço no mesmo quadro' },
];
/** Tipos que correm como uma partida do próprio modo (em `sub`). */
const SUBS: readonly TipoDesenho[] = ['aovivo', 'telefone', 'partes'];
/** Segundos pra desenhar (0 = sem limite). */
export const DES_TEMPOS = [45, 60, 90, 120, 180, 0] as const;
/** Memória: segundos que a imagem fica na tela. */
export const DES_OLHAR = [3, 5, 8, 12] as const;
export const DES_RODADAS = { min: 1, max: 99, def: 2 } as const;
export const DES_MIN_JOGADORES = 2;
/** Bônus do desenho vencedor da partida. */
export const DES_BONUS = 2;
/** Folga depois do prazo pros desenhos mandados no último segundo chegarem. */
export const DES_GRACA_MS = 3000;
/** O host encerrou o desenho: os jogadores têm isto pra mandar o que fizeram. */
export const DES_ENCERRAR_MS = 3000;
/** Tamanho máximo de uma mensagem do chat (caracteres). */
export const MAX_CHAT = 200;
const CHAT_GUARDA = 60;
export const DES_PADRAO: OnlineConfig['desenho'] = { frs: ['pokemon', 'digimon'], tipos: ['tema'], rodadas: DES_RODADAS.def, tempo: 90, olhar: 5 };

/** O que o Desenho usa da sala (room.ts): o saco de sorteio (que evita os nomes pedidos, na troca) e os rótulos das franquias. */
export interface DesIO extends TrocaIO {
  label: (k: FranchiseKey) => string;
}

/**
 * Configuração dentro dos limites (o que não servir vira o padrão). Tipos na ordem da tela. O filtro por franquia fica
 * (limpo; vazio sai): quem sorteia com ele é a sala (room.ts), em todos os tipos.
 */
export function desSettings(c: Partial<OnlineConfig['desenho']> | null | undefined): OnlineConfig['desenho'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...DES_PADRAO.frs];
  const pedidos: unknown[] = Array.isArray(c?.tipos) ? c.tipos : [];
  const tipos = DES_TIPOS.map(x => x.id).filter(id => pedidos.includes(id));
  const r = c?.rodadas;
  const filtros = limparFiltros(c?.filtros);
  return {
    frs,
    tipos: tipos.length ? tipos : [...DES_PADRAO.tipos],
    rodadas: typeof r === 'number' && Number.isFinite(r) ? Math.min(DES_RODADAS.max, Math.max(DES_RODADAS.min, Math.round(r))) : DES_RODADAS.def,
    tempo: (DES_TEMPOS as readonly number[]).includes(c?.tempo as number) ? (c?.tempo as number) : DES_PADRAO.tempo,
    olhar: (DES_OLHAR as readonly number[]).includes(c?.olhar as number) ? (c?.olhar as number) : DES_PADRAO.olhar,
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}

/** Partidas do jogo: cada rodada passa por todos os tipos. */
export const desPartidas = (g: { rodadas: number; tipos: readonly unknown[] }) => g.rodadas * Math.max(1, g.tipos.length);
export const rotuloTipo = (t: TipoDesenho) => DES_TIPOS.find(x => x.id === t)?.rotulo ?? t;

/** Mensagem do chat: sem controle, direção de texto nem caracteres invisíveis ('' = só tinha isso), até MAX_CHAT. */
export const limparChat = (s: string): string => limparLivre(s, MAX_CHAT);
/** minúsculas, sem acento e só letras e números (pra comparar palavras) */
const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * Narração: esconde o nome do personagem no que o narrador escreve (sem acento nem maiúscula). Some a palavra que:
 * - é o nome (mesmo curto: "Vi") ou um pedaço dele com 3 letras ou mais ("Mime" de "Mr. Mime"), com "s" ou, com 4
 *   letras ou mais, uma letra a mais ("bomba" de Bomb);
 * - contém o nome ou um pedaço com 5 letras ou mais ("Pikachuzinho");
 * - é o começo do nome ou de um pedaço, com 4 letras ou mais ("pika").
 * Palavras vizinhas que juntas são o nome ("pika chu", "ho oh") somem todas. Pedaço curto dentro de palavra comum
 * não conta ("meio" com Mei, "semana" com Ana).
 */
export function esconderNome(texto: string, nome: string): string {
  const inteiro = normal(nome);
  if (!inteiro) return texto;
  const pedacos = [...new Set(nome.split(/[^\p{L}\p{N}]+/u).map(normal).filter(p => p.length >= 3))];
  // igual, ou com uma letra a mais no fim quando tem 4 letras ou mais ("bomba" de Bomb, "mimes"), mas não "abraço" de Abra
  const igual = (n: string, p: string) => n === p || n === p + 's' || (p.length >= 4 && n.length === p.length + 1 && n.startsWith(p));
  const bate = (n: string): boolean => {
    if (!n) return false;
    if (igual(n, inteiro)) return true;
    if (inteiro.length >= 5 && n.includes(inteiro)) return true;
    if (n.length >= 4 && inteiro.startsWith(n)) return true;
    return pedacos.some(p => igual(n, p) || (p.length >= 5 && n.includes(p)) || (n.length >= 4 && p.length >= 4 && p.startsWith(n)));
  };
  const palavras = texto.split(' ');
  const ns = palavras.map(normal);
  const some = ns.map(bate);
  for (let i = 0; i < ns.length; i++) {
    let junto = ns[i] as string;
    for (let j = i + 1; j < ns.length && junto.length < inteiro.length + 6; j++) {
      junto += ns[j];
      if (junto === inteiro || junto === inteiro + 's') {
        for (let k = i; k <= j; k++) some[k] = true;
        break;
      }
    }
  }
  return palavras.map((w, i) => (some[i] ? '•••' : w)).join(' ');
}

const jogo = (s: RoomState): DesenhoGame | null => (s.game?.mode === 'desenho' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const somar = (g: DesenhoGame, id: string, n: number) => { g.placar[id] = (g.placar[id] ?? 0) + n; };
/** autor do desenho de chave `k` */
const autorDa = (g: DesenhoGame, k: string): string | null => Object.keys(g.chaves).find(id => g.chaves[id] === k) ?? null;
/** joga a partida: estava na sala quando ela começou (quem entra no meio assiste e joga a partir da próxima) */
const joga = (g: DesenhoGame, id: string) => !g.participantes || g.participantes.includes(id);
/** quem desenha nesta partida: quem joga e está no ar, menos o narrador */
const desenhistas = (s: RoomState, g: DesenhoGame) => online(s).filter(p => p.id !== g.narrador && joga(g, p.id));
/** quem vota: quem joga e está no ar (inclusive no próprio desenho) */
const eleitores = (s: RoomState, g: DesenhoGame) => online(s).filter(p => joga(g, p.id)).map(p => p.id);

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startDesenho(s: RoomState, ctx: Ctx, io: DesIO): boolean {
  const cfg = desSettings(s.cfg.desenho);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (online(s).length < DES_MIN_JOGADORES) return aviso(`O Desenho precisa de pelo menos ${DES_MIN_JOGADORES} jogadores no ar.`);
  s.jogos = (s.jogos ?? 0) + 1;
  const g: DesenhoGame = {
    jogo: s.jogos,
    mode: 'desenho', frs: cfg.frs, tipos: cfg.tipos, rodadas: cfg.rodadas, tempo: cfg.tempo, olhar: cfg.olhar,
    partida: 1, tipo: cfg.tipos[0] as TipoDesenho, passo: 'desenhar', alvo: null as unknown as Entry, narrador: null,
    ordem: s.players.map(p => p.id), ultimoNarrador: null, prazo: 0, encerrando: false, enviados: {}, chaves: {}, ordemQuadros: [],
    votos: {}, vencedor: null, como: null, giro: null, sub: null,
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
    chat: [], nChat: 1, historico: [], trocas: 0, pedidos: [],
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  abrirPartida(s, g, ctx, io);
  return true;
}

/** Sorteia o personagem e o narrador (na Narração) e abre a partida: Memória começa olhando; o resto, desenhando. */
function abrirPartida(s: RoomState, g: DesenhoGame, ctx: Ctx, io: DesIO) {
  g.tipo = g.tipos[(g.partida - 1) % g.tipos.length] as TipoDesenho;
  g.participantes = s.players.map(p => p.id);
  g.trocas = 0;
  g.pedidos = [];
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  const k = frs[Math.floor(ctx.rand() * frs.length)] ?? (g.frs[0] as string);
  const list = ctx.lists[k] ?? [];
  if (list.length) g.alvo = io.sortear(s, ctx, k, list);
  if (SUBS.includes(g.tipo)) {
    iniciarSub(s, g, ctx, io);
    return;
  }
  g.narrador = g.tipo === 'narracao' ? proximoNarrador(s, g) : null;
  g.enviados = {};
  g.chaves = {};
  g.ordemQuadros = [];
  g.votos = {};
  g.vencedor = null;
  g.como = null;
  g.giro = null;
  g.encerrando = false;
  if (g.tipo === 'memoria') {
    g.passo = 'olhar';
    g.prazo = ctx.now + g.olhar * 1000;
  } else comecarDesenho(g, ctx);
}

/**
 * Começa a partida de Ao vivo, Telefone ou Monstro: o modo começa com a configuração dele (as opções dele ficam nas
 * regras do Desenho) e as franquias e o tempo do Desenho, rodando uma vez; o jogo dele fica em `sub`. Canais de quadro
 * e imagens ganham o nº da partida, pra não misturar partidas. Se não der pra começar, o aviso fica e a partida passa.
 */
function iniciarSub(s: RoomState, g: DesenhoGame, ctx: Ctx, io: DesIO) {
  g.narrador = null;
  g.enviados = {};
  g.chaves = {};
  g.ordemQuadros = [];
  g.votos = {};
  g.vencedor = null;
  g.como = null;
  g.giro = null;
  g.encerrando = false;
  g.prazo = 0;
  const cfg = s.cfg, fora = s.game;
  s.cfg = {
    ...cfg,
    aovivo: { ...cfg.aovivo, frs: g.frs, rodadas: 1, tempo: g.tempo > 0 ? g.tempo : 80 },
    // Desenho sem limite de tempo: o Telefone também (desenhar e escrever)
    telefone: { ...cfg.telefone, frs: g.frs, tempoDesenho: g.tempo, ...(g.tempo > 0 ? {} : { tempoTexto: 0 }) },
    partes: { ...cfg.partes, frs: g.frs, rodadas: 1, tempo: g.tempo },
  };
  s.notice = '';
  if (g.tipo === 'aovivo') startAoVivo(s, ctx, io);
  else if (g.tipo === 'telefone') startTelefone(s, ctx, io);
  else startPartes(s, ctx, io);
  const sub = s.game;
  s.game = fora;
  s.cfg = cfg;
  if (!sub || sub === fora || (sub.mode !== 'aovivo' && sub.mode !== 'telefone' && sub.mode !== 'partes')) {
    // não começou (o aviso do modo fica na sala): a partida passa sem desenho
    g.sub = null;
    coroar(g, null, 'nenhum');
    return;
  }
  // do 2º jogo da sala em diante, o canal leva também o nº do jogo: quem estava fora quando o host voltou ao lobby não
  // mistura os quadros (nem as imagens dos monstros) do jogo anterior com os deste, que teriam o mesmo canal
  const base = `${(g.jogo ?? 1) > 1 ? `j${g.jogo}-` : ''}d${g.partida}-`;
  if (sub.mode === 'aovivo') {
    sub.base = base;
    sub.placar = { ...g.placar };
  } else if (sub.mode === 'partes') sub.base = base;
  else sub.lote = g.partida;
  g.sub = sub;
  g.passo = 'sub';
}

/**
 * Roda uma regra do modo da partida (Ao vivo, Telefone, Monstro) com o jogo dele no lugar do Desenho, e devolve o que
 * ela devolveu (false se não há partida desses tipos). Os pontos do Ao vivo voltam pro placar do Desenho.
 */
export function desDelegar(s: RoomState, fn: (s: RoomState) => boolean): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'sub' || !g.sub) return false;
  const fora = s.game;
  s.game = g.sub;
  try {
    return fn(s);
  } finally {
    const sub = s.game as DesenhoGame['sub'];
    s.game = fora;
    g.sub = sub;
    if (sub?.mode === 'aovivo') g.placar = { ...sub.placar };
  }
}

/** A partida de Ao vivo, Telefone ou Monstro acabou: entra no histórico (com um dos personagens) e sai de cena. */
function fecharSub(g: DesenhoGame) {
  const sub = g.sub;
  if (!sub) return;
  const alvo = sub.mode === 'aovivo' ? (sub.historico[sub.historico.length - 1]?.alvo ?? sub.alvo)
    : sub.mode === 'telefone' ? sub.cadeias[0]?.alvo : sub.alvo;
  g.historico.push({ partida: g.partida, tipo: g.tipo, alvo: { ...(alvo ?? g.alvo) }, autor: null, chave: null });
  g.sub = null;
}

function comecarDesenho(g: DesenhoGame, ctx: Ctx) {
  g.passo = 'desenhar';
  g.prazo = g.tempo > 0 ? ctx.now + g.tempo * 1000 : 0;
  g.encerrando = false;
}

/** O próximo narrador: o seguinte na ordem da sala depois de quem narrou por último, pulando quem está fora do ar. */
function proximoNarrador(s: RoomState, g: DesenhoGame): string | null {
  const on = new Set(online(s).map(p => p.id));
  const n = g.ordem.length;
  const ini = g.ultimoNarrador ? g.ordem.indexOf(g.ultimoNarrador) + 1 : 0;
  for (let k = 0; k < n; k++) {
    const id = g.ordem[(ini + k) % n] as string;
    if (on.has(id)) {
      g.ultimoNarrador = id;
      return id;
    }
  }
  return null;
}

/**
 * O jogador mandou (ou mandou de novo) o desenho da partida. A imagem fica com o runtime do host. Desenho feito antes
 * de uma troca de personagem (`troca` diferente da conta da partida) não vale.
 */
export function desDesenho(s: RoomState, a: { id: string; partida: number; troca?: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.partida !== g.partida || a.id === g.narrador) return false;
  if (a.troca !== undefined && a.troca !== g.trocas) return false;
  if (!s.players.some(p => p.id === a.id) || !joga(g, a.id)) return false;
  g.enviados[a.id] = (g.enviados[a.id] ?? 0) + 1;
  conferir(s, g, ctx);
  return true;
}

/** Relógio do host: a imagem da Memória some; o tempo de desenhar acabou (com uma folga pros atrasados). */
export function desTempo(s: RoomState, ctx: Ctx, io: DesIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'sub' && g.sub) {
    const modo = g.sub.mode;
    return desDelegar(s, x => (modo === 'aovivo' ? avTempo(x, ctx, io) : modo === 'telefone' ? telTempo(x, ctx) : ptTempo(x, ctx)));
  }
  if (g.passo === 'olhar' && ctx.now >= g.prazo) {
    comecarDesenho(g, ctx);
    return true;
  }
  if (g.passo === 'desenhar' && (g.tempo > 0 || g.encerrando) && ctx.now >= g.prazo + DES_GRACA_MS) {
    abrirVotacao(s, g, ctx);
    return true;
  }
  return false;
}

/** O host pula: a imagem da Memória some na hora; no desenho, todos têm uns segundos pra mandar o que fizeram. */
export function desPular(s: RoomState, ctx: Ctx, io: DesIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'sub' && g.sub) {
    const modo = g.sub.mode;
    return desDelegar(s, x => (modo === 'aovivo' ? avPular(x, ctx, io) : modo === 'telefone' ? telPular(x, ctx) : ptPular(x, ctx)));
  }
  if (g.passo === 'olhar') {
    comecarDesenho(g, ctx);
    return true;
  }
  if (g.passo === 'desenhar' && !g.encerrando) {
    if (g.tempo > 0 && ctx.now >= g.prazo) return false; // o tempo já acabou: a folga de envio já está correndo
    g.encerrando = true;
    g.prazo = g.tempo > 0 ? Math.min(g.prazo, ctx.now + DES_ENCERRAR_MS) : ctx.now + DES_ENCERRAR_MS;
    return true;
  }
  return false;
}

/** Abre a votação com os desenhos que chegaram, em ordem sorteada e anônima. Nenhum ou um só: resultado direto. */
function abrirVotacao(s: RoomState, g: DesenhoGame, ctx: Ctx) {
  const naSala = new Set(s.players.map(p => p.id));
  const autores = shuffle(Object.keys(g.enviados).filter(id => (g.enviados[id] ?? 0) > 0 && naSala.has(id)), ctx.rand);
  g.chaves = Object.fromEntries(autores.map((id, i) => [id, `q${i + 1}`]));
  g.ordemQuadros = autores.map((_, i) => `q${i + 1}`);
  g.votos = {};
  g.encerrando = false;
  if (autores.length < 2) {
    coroar(g, g.ordemQuadros[0] ?? null, autores.length ? 'unico' : 'nenhum');
    return;
  }
  g.passo = 'votar';
  if (!eleitores(s, g).length) apurar(s, g, ctx);
}

/** Voto num desenho (dá pra trocar até a votação fechar). Vale votar no próprio. */
export function desVoto(s: RoomState, a: { id: string; partida: number; chave: string }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'votar' || a.partida !== g.partida || !g.ordemQuadros.includes(a.chave)) return false;
  if (!eleitores(s, g).includes(a.id) || g.votos[a.id] === a.chave) return false;
  g.votos[a.id] = a.chave;
  conferir(s, g, ctx);
  return true;
}

/** O host fecha a votação com os votos que já tem. */
export function desFechar(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'votar') return false;
  apurar(s, g, ctx);
  return true;
}

/** Conta os votos (1 ponto cada pro autor); o mais votado vence; empate (ou ninguém votou) vai pra roleta. */
function apurar(s: RoomState, g: DesenhoGame, ctx: Ctx) {
  const conta = (k: string) => Object.values(g.votos).filter(v => v === k).length;
  for (const k of g.ordemQuadros) {
    const autor = autorDa(g, k);
    if (autor) somar(g, autor, conta(k));
  }
  const max = Math.max(...g.ordemQuadros.map(conta));
  const top = g.ordemQuadros.filter(k => conta(k) === max);
  if (top.length === 1) {
    coroar(g, top[0] as string, 'votos');
    return;
  }
  const among = top.map(k => g.ordemQuadros.indexOf(k));
  const { start, total } = planSpin(among.length, ctx.rand);
  g.giro = { id: s.nextSeq++, among, start, total, at: ctx.now };
  coroar(g, g.ordemQuadros[among[(start + total) % among.length] as number] as string, 'empate');
}

function coroar(g: DesenhoGame, chave: string | null, como: NonNullable<DesenhoGame['como']>) {
  g.vencedor = chave;
  g.como = como;
  const autor = chave ? autorDa(g, chave) : null;
  if (autor) somar(g, autor, DES_BONUS);
  g.passo = 'resultado';
  g.historico.push({ partida: g.partida, tipo: g.tipo, alvo: { ...g.alvo }, autor, chave });
}

/** O host segue: próxima partida ou placar final (numa partida de Ao vivo, Telefone ou Monstro, o "seguir" dela). */
export function desNext(s: RoomState, ctx: Ctx, io: DesIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'sub' && g.sub) {
    const modo = g.sub.mode;
    if (g.sub.passo !== 'fim') return desDelegar(s, x => (modo === 'aovivo' ? avPular(x, ctx, io) : modo === 'telefone' ? telNext(x) : ptNext(x, ctx, io)));
    fecharSub(g);
  } else if (g.passo !== 'resultado') return false;
  if (g.partida >= desPartidas(g)) {
    g.passo = 'fim';
    return true;
  }
  g.partida++;
  abrirPartida(s, g, ctx, io);
  return true;
}

/** Mensagem no chat (qualquer passo). Na Narração, o nome do personagem some do que o narrador escreve. */
export function desChat(s: RoomState, a: { id: string; texto: string }): boolean {
  const g = jogo(s);
  const p = s.players.find(x => x.id === a.id);
  let texto = typeof a.texto === 'string' ? limparChat(a.texto) : '';
  if (!g || !p || !texto) return false;
  const narrador = g.tipo === 'narracao' && a.id === g.narrador && (g.passo === 'desenhar' || g.passo === 'olhar');
  // quem já viu o personagem não entrega o nome enquanto os outros desenham
  if (narrador) texto = esconderNome(texto, g.alvo.name);
  falar(g, { de: a.id, nome: p.name, texto, narrador });
  return true;
}

/** Põe a mensagem no chat (de '' = aviso da sala), guardando só as últimas. */
function falar(g: DesenhoGame, m: Omit<DesenhoGame['chat'][number], 'n'>) {
  g.chat.push({ n: g.nChat++, ...m });
  if (g.chat.length > CHAT_GUARDA) g.chat.splice(0, g.chat.length - CHAT_GUARDA);
}

// ---------- troca de personagem ----------

/** Tema e Memória: dá pra pedir outro personagem agora (Tema desenhando; Memória olhando ou desenhando)? */
const votaTroca = (g: DesenhoGame) => !g.encerrando && g.trocas < TROCAS_MAX &&
  ((g.tipo === 'tema' && g.passo === 'desenhar') || (g.tipo === 'memoria' && (g.passo === 'olhar' || g.passo === 'desenhar')));
/** quem pode pedir a troca: todos no ar (todos desenham) */
const pedintes = (s: RoomState, g: DesenhoGame) => online(s).filter(p => joga(g, p.id)).map(p => p.id);

/**
 * Trocar o personagem (ver trocas.ts). Narração: o narrador troca na hora, enquanto os outros desenham. Tema e Memória:
 * cada um no ar pede (ou desiste, com `pedir` false) e troca quando mais da metade pede. Ao vivo, Telefone e Monstro:
 * as regras de cada modo, na partida de dentro (evitando os personagens das partidas anteriores do Desenho).
 */
export function desTrocar(s: RoomState, a: { id: string; vez: number; troca: number; pedir: boolean }, ctx: Ctx, io: DesIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'sub' && g.sub) {
    const modo = g.sub.mode;
    const usados = g.historico.map(h => h.alvo);
    return desDelegar(s, x => (modo === 'aovivo' ? avTrocar(x, a, ctx, io, usados) : modo === 'telefone' ? telTrocar(x, a, ctx, io, usados) : ptTrocar(x, a, ctx, io, usados)));
  }
  if (a.vez !== g.partida || a.troca !== g.trocas || g.trocas >= TROCAS_MAX || g.encerrando) return false;
  if (!online(s).some(p => p.id === a.id)) return false;
  if (g.tipo === 'narracao') {
    if (g.passo !== 'desenhar' || a.id !== g.narrador) return false;
    return trocarAlvo(s, g, ctx, io, 'O narrador trocou o personagem');
  }
  if (!votaTroca(g) || !marcarPedido(g.pedidos, a.id, a.pedir)) return false;
  conferirTroca(s, g, ctx, io);
  return true;
}

/** Tema e Memória: mais da metade dos no ar pediu outro (pedido de quem caiu não conta)? Troca. */
function conferirTroca(s: RoomState, g: DesenhoGame, ctx: Ctx, io: DesIO) {
  if (!votaTroca(g)) return;
  const podem = pedintes(s, g);
  const { n, troca } = contarPedidos(g.pedidos, podem);
  if (troca) trocarAlvo(s, g, ctx, io, `${n} de ${podem.length} pediram outro: personagem trocado`);
}

/**
 * Sorteia o novo personagem: os desenhos mandados não valem mais, os pedidos zeram e o tempo recomeça. `aviso` vai pro
 * chat, com a conta das trocas.
 */
function trocarAlvo(s: RoomState, g: DesenhoGame, ctx: Ctx, io: DesIO, aviso: string): boolean {
  const novo = sortearOutro(s, ctx, io, g.frs, g.alvo, g.historico.map(h => h.alvo));
  if (!novo) return false;
  g.alvo = novo;
  g.trocas++;
  g.pedidos = [];
  g.enviados = {};
  falar(g, { de: '', nome: '', texto: `${aviso} (${g.trocas} de ${TROCAS_MAX}).`, narrador: false });
  if (g.tipo === 'memoria') {
    // a Memória volta a mostrar a imagem (a nova)
    g.passo = 'olhar';
    g.prazo = ctx.now + g.olhar * 1000;
    g.encerrando = false;
  } else comecarDesenho(g, ctx);
  return true;
}

/** A minha troca agora: o narrador troca sozinho; no Tema e na Memória, todos no ar pedem. */
function minhaTroca(s: RoomState, g: DesenhoGame, pid: string): TrocaView | null {
  if (g.encerrando) return null;
  if (g.tipo === 'narracao') return g.passo === 'desenhar' && pid === g.narrador ? trocaSozinho(g.trocas, g.partida) : null;
  const fase = (g.tipo === 'tema' && g.passo === 'desenhar') || (g.tipo === 'memoria' && (g.passo === 'olhar' || g.passo === 'desenhar'));
  const podem = pedintes(s, g);
  return fase && podem.includes(pid) ? trocaVotacao(g.trocas, g.partida, g.pedidos, podem, pid) : null;
}

/** Fecha sozinho quando dá: todos que desenham mandaram; todos que votam votaram. */
function conferir(s: RoomState, g: DesenhoGame, ctx: Ctx) {
  if (g.passo === 'desenhar') {
    const ds = desenhistas(s, g);
    if (ds.length && ds.every(p => (g.enviados[p.id] ?? 0) > 0)) abrirVotacao(s, g, ctx);
    return;
  }
  if (g.passo === 'votar' && eleitores(s, g).every(id => Object.hasOwn(g.votos, id))) apurar(s, g, ctx);
}

/**
 * Alguém entrou, voltou, caiu ou saiu: entra no placar e na ordem dos narradores, e o passo pode fechar. Com o `io`
 * (o sorteio), a votação da troca também confere de novo: quem caiu não conta, e a maioria pode ter mudado.
 */
export function desMudou(s: RoomState, ctx: Ctx, io?: DesIO): void {
  const g = jogo(s);
  if (!g) return;
  const naSala = new Set(s.players.map(p => p.id));
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    if (!g.ordem.includes(p.id)) g.ordem.push(p.id);
  }
  tirarQuemSaiu(g, naSala);
  if (g.passo === 'desenhar' || g.passo === 'votar') conferir(s, g, ctx);
  if (io) conferirTroca(s, g, ctx, io);
  if (g.passo === 'sub' && g.sub) {
    const modo = g.sub.mode;
    desDelegar(s, x => {
      if (modo === 'aovivo') avMudou(x, ctx);
      else if (modo === 'telefone') telMudou(x, ctx);
      else ptMudou(x, ctx, io);
      return true;
    });
  }
}

/**
 * Quem saiu da sala (expulso ou "Sair") não concorre nem vota na partida: o desenho dele sai (antes ou durante a
 * votação) e os votos dele e no desenho dele também. Sobrando um desenho ou nenhum, o resultado sai direto.
 */
function tirarQuemSaiu(g: DesenhoGame, naSala: ReadonlySet<string>) {
  for (const id of Object.keys(g.enviados)) if (!naSala.has(id)) delete g.enviados[id];
  if (g.passo !== 'votar') return;
  const fora = g.ordemQuadros.filter(k => { const a = autorDa(g, k); return !a || !naSala.has(a); });
  for (const id of Object.keys(g.votos)) if (!naSala.has(id) || fora.includes(g.votos[id] as string)) delete g.votos[id];
  if (!fora.length) return;
  g.ordemQuadros = g.ordemQuadros.filter(k => !fora.includes(k));
  if (g.ordemQuadros.length < 2) coroar(g, g.ordemQuadros[0] ?? null, g.ordemQuadros.length ? 'unico' : 'nenhum');
}

/** Pros desenhos: autor -> chave da partida atual (o runtime do host usa pra mandar as imagens). */
export const desChaves = (g: DesenhoGame) => ({ ...g.chaves });

// ---------- visão ----------

export function desView(s: RoomState, g: DesenhoGame, pid: string, now: number): DesenhoView {
  const apelido = (id: string | null) => (id ? (s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?') : '');
  const fim = g.passo === 'resultado' || g.passo === 'fim';
  // quem vê a imagem do personagem: na votação e no resultado, todos (pra comparar); na Memória, enquanto olham;
  // na Narração, o narrador desde o começo
  const veAlvo = fim || g.passo === 'votar' ||
    (g.tipo === 'memoria' && g.passo === 'olhar') ||
    (g.tipo === 'narracao' && pid === g.narrador);
  const conta = (k: string) => Object.values(g.votos).filter(v => v === k).length;
  const quem = (k: string) => Object.keys(g.votos).filter(id => g.votos[id] === k).map(apelido);
  const el = g.passo === 'votar' ? eleitores(s, g) : [];
  const ds = desenhistas(s, g);
  const naSala = new Set(s.players.map(p => p.id));
  const temRelogio = g.passo === 'olhar' || (g.passo === 'desenhar' && (g.tempo > 0 || g.encerrando));
  return {
    mode: 'desenho',
    tipos: [...g.tipos],
    rodadas: g.rodadas,
    partidas: desPartidas(g),
    partida: g.partida,
    tipo: g.tipo,
    passo: g.passo,
    tempo: g.tempo,
    olhar: g.olhar,
    restante: temRelogio ? Math.max(0, g.prazo - now) : 0,
    encerrando: g.encerrando,
    alvo: veAlvo ? { ...g.alvo } : null,
    tema: g.tipo === 'tema' && (g.passo === 'desenhar' || g.passo === 'votar') ? { name: g.alvo.name, fr: g.alvo.fr } : null,
    narrador: g.narrador,
    narradorNome: apelido(g.narrador),
    narradorNoAr: !!g.narrador && online(s).some(p => p.id === g.narrador),
    souNarrador: pid === g.narrador,
    desenho: pid !== g.narrador && joga(g, pid),
    enviados: g.passo === 'desenhar' ? ds.filter(p => (g.enviados[p.id] ?? 0) > 0).map(p => p.id) : [],
    desenhistas: ds.length,
    enviei: (g.enviados[pid] ?? 0) > 0,
    quadros: g.passo === 'votar' || g.passo === 'resultado'
      ? g.ordemQuadros.map(k => ({
          chave: k,
          meu: autorDa(g, k) === pid,
          autor: g.passo === 'resultado' ? apelido(autorDa(g, k)) : null,
          votos: g.passo === 'resultado' ? conta(k) : null,
          quem: g.passo === 'resultado' && !s.cfg.secret ? quem(k) : null,
        }))
      : [],
    meuVoto: g.votos[pid] ?? null,
    possoVotar: el.includes(pid),
    podem: el.length,
    votaram: el.filter(id => Object.hasOwn(g.votos, id)).length,
    resultado: g.passo === 'resultado' && g.como
      ? { vencedor: g.vencedor, como: g.como, giro: g.giro ? { ...g.giro, among: [...g.giro.among], age: now - g.giro.at } : null }
      : null,
    chat: g.chat.map(m => ({ ...m })),
    placar: Object.keys(g.placar)
      .filter(id => naSala.has(id) || (g.placar[id] ?? 0) > 0)
      .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
      .sort((x, y) => y.pontos - x.pontos),
    historico: g.historico.map(h => ({ partida: h.partida, tipo: h.tipo, alvo: { ...h.alvo }, autor: apelido(h.autor), chave: h.chave })),
    sub: !g.sub ? null
      : g.sub.mode === 'aovivo' ? avView(s, g.sub, pid, now)
      : g.sub.mode === 'telefone' ? telView(s, g.sub, pid, now)
      : ptView(s, g.sub, pid, now),
    trocas: g.trocas,
    troca: minhaTroca(s, g, pid),
  };
}
