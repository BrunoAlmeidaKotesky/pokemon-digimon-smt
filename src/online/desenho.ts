// Desenho (só online): o host sorteia um personagem das franquias escolhidas e todo mundo desenha. Três tipos:
// - Tema: todos veem só o nome (e a franquia) e desenham de cabeça; a imagem aparece no resultado.
// - Narração: um jogador (o narrador, um por vez) vê o personagem e descreve no chat; os outros desenham. O nome que
//   o narrador digitar é escondido no chat.
// - Memória: a imagem aparece pra todos por uns segundos e some; depois desenham o que lembrarem.
// Depois todos votam no melhor desenho (anônimo; vale votar no próprio). Empate vai pra roleta. Cada voto vale 1
// ponto e o desenho vencedor ganha mais 2. Com vários tipos, cada rodada passa por todos eles, na ordem.
// As imagens dos desenhos não ficam no estado (que vai pra todos a cada ação): o runtime do host guarda à parte e
// manda uma vez só, quando a votação abre. Aqui só se conta quem mandou.
// Tudo puro, como o resto da sala: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import { planSpin } from '../core/spin';
import type { Entry, FranchiseKey, Item } from '../types';
import type { Ctx, DesenhoGame, DesenhoView, OnlineConfig, RoomState, TipoDesenho } from './types';

export const DES_TIPOS: { id: TipoDesenho; rotulo: string; desc: string }[] = [
  { id: 'tema', rotulo: 'Tema', desc: 'o site sorteia um personagem e mostra só o nome; todo mundo desenha de cabeça' },
  { id: 'narracao', rotulo: 'Narração', desc: 'um jogador vê o personagem e descreve no chat; os outros desenham' },
  { id: 'memoria', rotulo: 'Memória', desc: 'a imagem aparece por uns segundos e some; desenhe o que lembrar' },
];
/** Segundos pra desenhar (0 = sem limite). */
export const DES_TEMPOS = [45, 60, 90, 120, 180, 0] as const;
/** Memória: segundos que a imagem fica na tela. */
export const DES_OLHAR = [3, 5, 8, 12] as const;
export const DES_RODADAS = { min: 1, max: 10, def: 2 } as const;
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

/** O que o Desenho usa da sala (room.ts): o saco de sorteio e os rótulos das franquias. */
export interface DesIO {
  sortear: (s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[]) => Entry;
  label: (k: FranchiseKey) => string;
}

/** Configuração dentro dos limites (o que não servir vira o padrão). Tipos na ordem da tela. */
export function desSettings(c: Partial<OnlineConfig['desenho']> | null | undefined): OnlineConfig['desenho'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...DES_PADRAO.frs];
  const pedidos: unknown[] = Array.isArray(c?.tipos) ? c.tipos : [];
  const tipos = DES_TIPOS.map(x => x.id).filter(id => pedidos.includes(id));
  const r = c?.rodadas;
  return {
    frs,
    tipos: tipos.length ? tipos : [...DES_PADRAO.tipos],
    rodadas: typeof r === 'number' && Number.isFinite(r) ? Math.min(DES_RODADAS.max, Math.max(DES_RODADAS.min, Math.round(r))) : DES_RODADAS.def,
    tempo: (DES_TEMPOS as readonly number[]).includes(c?.tempo as number) ? (c?.tempo as number) : DES_PADRAO.tempo,
    olhar: (DES_OLHAR as readonly number[]).includes(c?.olhar as number) ? (c?.olhar as number) : DES_PADRAO.olhar,
  };
}

/** Partidas do jogo: cada rodada passa por todos os tipos. */
export const desPartidas = (g: { rodadas: number; tipos: readonly unknown[] }) => g.rodadas * Math.max(1, g.tipos.length);
export const rotuloTipo = (t: TipoDesenho) => DES_TIPOS.find(x => x.id === t)?.rotulo ?? t;

/** caracteres de controle e de direção de texto (bagunçam a exibição) */
const INVISIVEL = /[\p{Cc}‎‏‪-‮⁦-⁩]/gu;
export function limparChat(s: string): string {
  const plano = s.replace(/\s/g, ' ').replace(INVISIVEL, '').replace(/ +/g, ' ').trim();
  return Array.from(plano).slice(0, MAX_CHAT).join('').trim();
}
/** minúsculas, sem acento e só letras e números (pra comparar palavras) */
const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * Narração: esconde o nome do personagem no que o narrador escreve. Cada palavra que contém um pedaço do nome (com 3
 * letras ou mais, sem acento nem maiúscula) vira "•••"; o nome inteiro colado também.
 */
export function esconderNome(texto: string, nome: string): string {
  const pedacos = nome.split(/[^\p{L}\p{N}]+/u).map(normal).filter(p => p.length >= 3);
  const inteiro = normal(nome);
  if (!pedacos.length && inteiro.length < 3) return texto;
  return texto.split(' ').map(w => {
    const n = normal(w);
    return n && (pedacos.some(p => n.includes(p)) || (inteiro.length >= 3 && n.includes(inteiro))) ? '•••' : w;
  }).join(' ');
}

const jogo = (s: RoomState): DesenhoGame | null => (s.game?.mode === 'desenho' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const somar = (g: DesenhoGame, id: string, n: number) => { g.placar[id] = (g.placar[id] ?? 0) + n; };
/** autor do desenho de chave `k` */
const autorDa = (g: DesenhoGame, k: string): string | null => Object.keys(g.chaves).find(id => g.chaves[id] === k) ?? null;
/** quem desenha nesta partida: todos no ar, menos o narrador */
const desenhistas = (s: RoomState, g: DesenhoGame) => online(s).filter(p => p.id !== g.narrador);
/** quem vota: todo mundo no ar (inclusive no próprio desenho) */
const eleitores = (s: RoomState, _g: DesenhoGame) => online(s).map(p => p.id);

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startDesenho(s: RoomState, ctx: Ctx, io: DesIO): boolean {
  const cfg = desSettings(s.cfg.desenho);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (s.players.length < DES_MIN_JOGADORES) return aviso(`O Desenho precisa de pelo menos ${DES_MIN_JOGADORES} jogadores.`);
  const g: DesenhoGame = {
    mode: 'desenho', frs: cfg.frs, tipos: cfg.tipos, rodadas: cfg.rodadas, tempo: cfg.tempo, olhar: cfg.olhar,
    partida: 1, tipo: cfg.tipos[0] as TipoDesenho, passo: 'desenhar', alvo: null as unknown as Entry, narrador: null,
    ordem: s.players.map(p => p.id), vez: 0, prazo: 0, encerrando: false, enviados: {}, chaves: {}, ordemQuadros: [],
    votos: {}, vencedor: null, como: null, giro: null,
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
    chat: [], nChat: 1, historico: [],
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
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  const k = frs[Math.floor(ctx.rand() * frs.length)] ?? (g.frs[0] as string);
  const list = ctx.lists[k] ?? [];
  if (list.length) g.alvo = io.sortear(s, ctx, k, list);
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

function comecarDesenho(g: DesenhoGame, ctx: Ctx) {
  g.passo = 'desenhar';
  g.prazo = g.tempo > 0 ? ctx.now + g.tempo * 1000 : 0;
  g.encerrando = false;
}

/** O próximo narrador na ordem da sala, pulando quem está fora do ar. */
function proximoNarrador(s: RoomState, g: DesenhoGame): string | null {
  const on = new Set(online(s).map(p => p.id));
  const n = g.ordem.length;
  for (let k = 0; k < n; k++) {
    const id = g.ordem[(g.vez + k) % n] as string;
    if (on.has(id)) {
      g.vez += k + 1;
      return id;
    }
  }
  return null;
}

/** O jogador mandou (ou mandou de novo) o desenho da partida. A imagem fica com o runtime do host. */
export function desDesenho(s: RoomState, a: { id: string; partida: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.partida !== g.partida || a.id === g.narrador) return false;
  if (!s.players.some(p => p.id === a.id)) return false;
  g.enviados[a.id] = (g.enviados[a.id] ?? 0) + 1;
  conferir(s, g, ctx);
  return true;
}

/** Relógio do host: a imagem da Memória some; o tempo de desenhar acabou (com uma folga pros atrasados). */
export function desTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g) return false;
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
export function desPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'olhar') {
    comecarDesenho(g, ctx);
    return true;
  }
  if (g.passo === 'desenhar' && !g.encerrando) {
    g.encerrando = true;
    g.prazo = ctx.now + DES_ENCERRAR_MS;
    return true;
  }
  return false;
}

/** Abre a votação com os desenhos que chegaram, em ordem sorteada e anônima. Nenhum ou um só: resultado direto. */
function abrirVotacao(s: RoomState, g: DesenhoGame, ctx: Ctx) {
  const autores = shuffle(Object.keys(g.enviados).filter(id => (g.enviados[id] ?? 0) > 0), ctx.rand);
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

/** O host segue: próxima partida ou placar final. */
export function desNext(s: RoomState, ctx: Ctx, io: DesIO): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'resultado') return false;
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
  g.chat.push({ n: g.nChat++, de: a.id, nome: p.name, texto, narrador });
  if (g.chat.length > CHAT_GUARDA) g.chat.splice(0, g.chat.length - CHAT_GUARDA);
  return true;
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

/** Alguém entrou, voltou, caiu ou saiu: entra no placar e na ordem dos narradores, e o passo pode fechar. */
export function desMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    if (!g.ordem.includes(p.id)) g.ordem.push(p.id);
  }
  if (g.passo === 'desenhar' || g.passo === 'votar') conferir(s, g, ctx);
}

/** Pros desenhos: autor -> chave da partida atual (o runtime do host usa pra mandar as imagens). */
export const desChaves = (g: DesenhoGame) => ({ ...g.chaves });

// ---------- visão ----------

export function desView(s: RoomState, g: DesenhoGame, pid: string, now: number): DesenhoView {
  const apelido = (id: string | null) => (id ? (s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?') : '');
  const fim = g.passo === 'resultado' || g.passo === 'fim';
  // quem vê a imagem do personagem: no resultado, todos; na Memória, enquanto olham e pra comparar na votação;
  // na Narração, o narrador sempre e os outros na votação
  const veAlvo = fim ||
    (g.tipo === 'memoria' && (g.passo === 'olhar' || g.passo === 'votar')) ||
    (g.tipo === 'narracao' && (pid === g.narrador || g.passo === 'votar'));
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
    souNarrador: pid === g.narrador,
    desenho: pid !== g.narrador,
    enviados: g.passo === 'desenhar' ? Object.keys(g.enviados) : [],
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
  };
}
