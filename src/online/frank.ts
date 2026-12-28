// Frankenstein (só online): cada um monta, em segredo, uma criatura tirando cada atributo (força, velocidade, poder,
// sorte, traje, arma; o host muda os atributos no lobby) de um personagem das franquias da sala. Em cada atributo, o
// jogador escolhe entre X opções sorteadas só pra ele (saco próprio, como as ofertas do Draft: passa por todos antes de
// repetir), de qualquer franquia marcada; as ofertas de atributos diferentes nunca têm o mesmo personagem, então a
// criatura não repete ninguém. Cada criatura ganha um nome (o padrão é sorteado e não diz de quem é).
// Fases: montar (fecha quando todos no ar confirmam, o tempo acaba ou o host encerra; atributo sem escolha é completado
// por sorteio entre as ofertas dele, marcado; quem não escolheu nada fica fora da chave), desenhar (cada um desenha a
// própria criatura no quadro; fecha quando todos no ar mandam, o tempo acaba ou o host encerra, com uns segundos de
// folga pros envios) e o mata-mata de chave.ts, anônimo: o dono de cada criatura e os pontos só aparecem no fim.
// As imagens dos desenhos não ficam aqui (o estado vai pra todos a cada ação): o runtime do host guarda à parte, pela
// chave anônima da criatura, e manda a cada um só as que ele precisa ver. Tudo puro: sorteio só com ctx.rand, relógio
// só com ctx.now.
import { shuffle } from '../core/random';
import { limparFiltros } from '../filtros/facetas';
import type { Entry, FranchiseKey, Item } from '../types';
import { abrirChave, chaveConferir, chaveFechar, chaveGirar, chaveMudou, chaveSeguir, chaveVisao, chaveVoto, dueloDaVez, galeriaDaChave, idsDaChave, nomesDasFichas, novaChave, vitoriasDe, type ChaveIO } from './chave';
import { DRAFT_X } from './draft';
import { limparItens, type LimitesItens } from './itens';
import { tirarDoSaco } from './saco';
import { limparLivre } from './texto';
import type { Action, Ctx, FrankGame, FrankView, FrkCriatura, FrkFicha, OnlineConfig, RoomState } from './types';

/** Os atributos da criatura: de 3 a 8, nomes de até 24 letras, sem repetir. */
export const FRK_ATRIBUTOS: LimitesItens = {
  min: 3, max: 8, maxTexto: 24, novo: 'Novo atributo',
  padrao: ['Força', 'Velocidade', 'Poder', 'Sorte', 'Traje', 'Arma'],
};
/** Opções por atributo (os mesmos limites do X do Draft). */
export const FRK_X = DRAFT_X;
/** Segundos pra montar e pra desenhar (0 = sem limite). */
export const FRK_TEMPOS = [60, 120, 180, 300, 0] as const;
export const FRK_TEMPOS_DESENHO = [60, 90, 120, 180, 300, 0] as const;
export const FRK_MIN_JOGADORES = 2;
/** Tamanho máximo do nome da criatura (em caracteres). */
export const MAX_NOME_CRIATURA = 30;
/** Folga depois do prazo do desenho pros envios do último segundo; e o aviso quando o host encerra o desenho. */
export const FRK_GRACA_MS = 3000;
export const FRK_ENCERRAR_MS = 3000;
export const FRK_PADRAO: OnlineConfig['frank'] = {
  frs: ['pokemon', 'digimon', 'jojo'], atributos: [...FRK_ATRIBUTOS.padrao], x: FRK_X.def, tempo: 120, tempoDesenho: 120,
};
/** Nomes padrão (um sorteado pra cada criatura no começo; não dizem de quem é). */
export const FRK_NOMES = [
  'Quimera do Brejo', 'Abominação Fofa', 'Colosso Remendado', 'Fera do Liquidificador', 'Bicho-Papão Turbo',
  'Mutante da Madrugada', 'Aberração Suprema', 'Gororoba Viva', 'Titã de Sucata', 'Besta do Porão',
  'Experimento Proibido', 'Mistureba Mortal', 'Monstrengo Elétrico', 'Horror do Laboratório', 'Lenda Costurada',
  'Pesadelo de Pelúcia', 'Criatura do Raio', 'Zumbi Gourmet', 'Mostrengo Cósmico', 'Coisa Sem Nome',
] as const;

/** O que o Frankenstein usa da sala (room.ts): os rótulos das franquias. */
export interface FrkIO {
  label: (k: FranchiseKey) => string;
}

/** Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai). */
export function frkSettings(c: Partial<OnlineConfig['frank']> | null | undefined): OnlineConfig['frank'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...FRK_PADRAO.frs];
  const de = (lista: readonly number[], x: unknown, padrao: number) => (lista.includes(x as number) ? (x as number) : padrao);
  const x = typeof c?.x === 'number' && Number.isInteger(c.x) && c.x >= FRK_X.min && c.x <= FRK_X.max ? c.x : FRK_PADRAO.x;
  const filtros = limparFiltros(c?.filtros);
  return {
    frs,
    atributos: limparItens(c?.atributos, FRK_ATRIBUTOS),
    x,
    tempo: de(FRK_TEMPOS, c?.tempo, FRK_PADRAO.tempo),
    tempoDesenho: de(FRK_TEMPOS_DESENHO, c?.tempoDesenho, FRK_PADRAO.tempoDesenho),
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}

/** Nome da criatura como fica guardado: espaços viram um, sem o que não aparece, até MAX_NOME_CRIATURA ('' = o padrão). */
export const limparNomeCriatura = (s: string) => limparLivre(s, MAX_NOME_CRIATURA);

/**
 * Aviso do lobby quando o filtro deixa poucos personagens: cada um precisa de `atributos` × `x` personagens diferentes
 * nas ofertas; com menos, os últimos atributos ficam com menos opções (ou nenhuma).
 */
export function frkAvisoFiltro(atributos: number, x: number, frs: readonly string[], n: Record<string, number>): string {
  const total = frs.reduce((t, k) => t + (n[k] ?? 0), 0);
  const precisa = atributos * x;
  if (total >= precisa) return '';
  return `Com o filtro, só ${total} ${total === 1 ? 'personagem entra' : 'personagens entram'}: cada um precisa de ${precisa} diferentes (${atributos} atributos × ${x} opções), então os últimos atributos ficam com menos opções.`;
}

const jogo = (s: RoomState): FrankGame | null => (s.phase === 'play' && s.game?.mode === 'frank' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
const somar = (g: FrankGame, id: string, n: number) => { g.placar[id] = (g.placar[id] ?? 0) + n; };
const mesmo = (a: Entry, b: Entry) => a.fr === b.fr && a.name === b.name;
/** atributos já escolhidos */
export const escolhidos = (c: FrkCriatura | undefined) => (c ? c.escolhas.filter(e => e !== null).length : 0);
/** todo atributo que tem oferta está escolhido (atributo sem oferta nenhuma, de filtro apertado, não segura) */
export const completa = (c: FrkCriatura) => c.escolhas.every((e, i) => e !== null || !c.ofertas[i]?.length);
/** o personagem de cada atributo (null = não escolhido) */
export const itensDa = (c: FrkCriatura): (Entry | null)[] => c.escolhas.map((e, i) => (e === null ? null : (c.ofertas[i]?.[e] ?? null)));
/** quem desenha: quem monta e tem criatura na chave (quem não escolheu nada fica de fora) */
const desenha = (s: RoomState, g: FrankGame, id: string) => g.participantes.includes(id) && !!g.criaturas[id] && !g.semCriatura.includes(id) && naSala(s, id);
const desenhistas = (s: RoomState, g: FrankGame) => g.participantes.filter(id => desenha(s, g, id));
/** quem vota nos duelos: todo mundo no ar (os donos também, e quem entrou no meio, como plateia) */
const eleitores = (s: RoomState) => online(s).map(p => p.id);
const chaveIO = (s: RoomState, g: FrankGame): ChaveIO => ({
  naSala: id => naSala(s, id),
  eleitores: () => eleitores(s),
  somar: (id, n) => somar(g, id, n),
});

/**
 * As ofertas de um jogador: X por atributo, cada uma de uma franquia tirada do saco de franquias dele (espalha as
 * franquias) e um personagem tirado do saco dele daquela franquia (passa por todos antes de repetir). Ninguém aparece
 * em dois atributos: com poucos personagens (filtro apertado), os últimos atributos ficam com menos opções.
 */
function ofertar(g: FrankGame, ctx: Ctx): Entry[][] {
  const listas = new Map<FranchiseKey, Map<string, Item>>();
  for (const k of g.frs) {
    const l = ctx.lists[k];
    if (l?.length) listas.set(k, new Map(l.map(x => [x.name, x] as const)));
  }
  const usados = new Map<FranchiseKey, Set<string>>([...listas.keys()].map(k => [k, new Set<string>()]));
  const sobra = (k: string) => (listas.get(k)?.size ?? 0) - (usados.get(k)?.size ?? 0);
  // o saco de cada franquia e o das franquias ('' não é chave de franquia)
  const sacos: Record<string, string[]> = {};
  return g.atributos.map(() => {
    const out: Entry[] = [];
    for (let j = 0; j < g.x; j++) {
      const f = tirarDoSaco(sacos[''] ?? [], [...listas.keys()], 1, k => sobra(k) > 0, ctx.rand);
      sacos[''] = f.saco;
      const k = f.tirados[0];
      if (k === undefined) break;
      const nomes = listas.get(k) as Map<string, Item>;
      const usado = usados.get(k) as Set<string>;
      const p = tirarDoSaco(sacos[k] ?? [], [...nomes.keys()], 1, n => !usado.has(n), ctx.rand);
      sacos[k] = p.saco;
      const n = p.tirados[0];
      if (n === undefined) break;
      usado.add(n);
      out.push({ ...(nomes.get(n) as Item), fr: k });
    }
    return out;
  });
}

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startFrank(s: RoomState, ctx: Ctx, io: FrkIO): boolean {
  const cfg = frkSettings(s.cfg.frank);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (s.players.length < FRK_MIN_JOGADORES) return aviso(`O Frankenstein precisa de pelo menos ${FRK_MIN_JOGADORES} jogadores.`);
  const nomes = shuffle([...FRK_NOMES], ctx.rand);
  const participantes = s.players.map(p => p.id);
  // chave anônima do desenho de cada criatura, em ordem sorteada (c1 não é o host)
  const chaves = shuffle(participantes.map((_, i) => `c${i + 1}`), ctx.rand);
  const g: FrankGame = {
    mode: 'frank', jogo: s.nextSeq++, frs: cfg.frs, atributos: cfg.atributos, x: cfg.x, tempo: cfg.tempo,
    tempoDesenho: cfg.tempoDesenho, passo: 'montar', prazo: cfg.tempo > 0 ? ctx.now + cfg.tempo * 1000 : 0, encerrando: false,
    participantes, criaturas: {}, prontos: [], semCriatura: [], chave: novaChave(),
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  participantes.forEach((id, i) => {
    g.criaturas[id] = {
      ofertas: ofertar(g, ctx), escolhas: cfg.atributos.map(() => null), nome: '', sorteados: [], desenhos: 0,
      padrao: `${nomes[i % nomes.length]}${i >= nomes.length ? ` ${Math.floor(i / nomes.length) + 1}` : ''}`,
      chave: chaves[i] as string,
    };
  });
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  return true;
}

/** A criatura de quem ainda pode mexer nela (na fase de montar, sem ter confirmado). */
function minha(s: RoomState, a: { id: string; jogo: number }): [FrankGame, FrkCriatura] | null {
  const g = jogo(s);
  const c = g?.criaturas[a.id];
  if (!g || !c || g.passo !== 'montar' || a.jogo !== g.jogo || g.prontos.includes(a.id) || !naSala(s, a.id)) return null;
  return [g, c];
}

/**
 * Escolhe uma das ofertas do atributo (troca a escolha de antes). O mesmo personagem não fica em dois atributos: as
 * ofertas não se repetem, mas a escolha confere de novo.
 */
export function frkEscolher(s: RoomState, a: Extract<Action, { type: 'frkEscolher' }>): boolean {
  const x = minha(s, a);
  if (!x || !Number.isInteger(a.atributo) || a.atributo < 0 || a.atributo >= x[0].atributos.length) return false;
  const c = x[1];
  const e = Number.isInteger(a.opcao) && a.opcao >= 0 ? c.ofertas[a.atributo]?.[a.opcao] : undefined;
  if (!e || c.escolhas[a.atributo] === a.opcao) return false;
  if (itensDa(c).some((y, i) => i !== a.atributo && !!y && mesmo(y, e))) return false;
  c.escolhas[a.atributo] = a.opcao;
  return true;
}

/** O nome da criatura ('' = volta pro padrão). */
export function frkNome(s: RoomState, a: Extract<Action, { type: 'frkNome' }>): boolean {
  const x = minha(s, a);
  const nome = typeof a.nome === 'string' ? limparNomeCriatura(a.nome) : '';
  if (!x || x[1].nome === nome) return false;
  x[1].nome = nome;
  return true;
}

/** Confirmei a criatura (só com todos os atributos escolhidos) ou voltei a mexer. Todos no ar confirmaram: desenhar. */
export function frkPronto(s: RoomState, a: Extract<Action, { type: 'frkPronto' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  const c = g?.criaturas[a.id];
  if (!g || !c || g.passo !== 'montar' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  if (g.prontos.includes(a.id) === a.pronto || (a.pronto && !completa(c))) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(id => id !== a.id);
  conferir(s, g, ctx);
  return true;
}

/** Mandei (de novo) o desenho da minha criatura: a sala só conta (a imagem fica com o runtime do host). */
export function frkDesenho(s: RoomState, a: Extract<Action, { type: 'frkDesenho' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.jogo !== g.jogo || !desenha(s, g, a.id)) return false;
  (g.criaturas[a.id] as FrkCriatura).desenhos++;
  conferir(s, g, ctx);
  return true;
}

/** Relógio do host: acabou o tempo de montar; acabou o de desenhar (com a folga pros envios do último segundo). */
export function frkTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.prazo <= 0) return false;
  if (g.passo === 'montar' && ctx.now >= g.prazo) {
    fecharMontar(s, g, ctx);
    return true;
  }
  if (g.passo === 'desenhar' && ctx.now >= g.prazo + FRK_GRACA_MS) {
    abrirDuelos(s, g, ctx);
    return true;
  }
  return false;
}

/** O host encerra: montando, fecha na hora; desenhando, todo mundo tem uns segundos pra mandar o que fez. */
export function frkPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'montar') {
    fecharMontar(s, g, ctx);
    return true;
  }
  if (g.passo !== 'desenhar' || g.encerrando) return false;
  if (g.prazo > 0 && ctx.now >= g.prazo) return false; // o tempo já acabou: a folga já está correndo
  g.encerrando = true;
  g.prazo = g.prazo > 0 ? Math.min(g.prazo, ctx.now + FRK_ENCERRAR_MS) : ctx.now + FRK_ENCERRAR_MS;
  return true;
}

/** Completa os atributos sem escolha com um sorteio entre as ofertas de cada um (marcados). */
function completar(c: FrkCriatura, ctx: Ctx) {
  c.escolhas.forEach((e, i) => {
    const n = c.ofertas[i]?.length ?? 0;
    if (e !== null || !n) return;
    c.escolhas[i] = Math.floor(ctx.rand() * n);
    c.sorteados.push(i);
  });
}

/** Fecha a fase de montar: completa as criaturas incompletas e vai pro desenho (quem não escolheu nada fica de fora). */
function fecharMontar(s: RoomState, g: FrankGame, ctx: Ctx) {
  g.semCriatura = [];
  for (const id of g.participantes) {
    const c = g.criaturas[id];
    if (!c || !naSala(s, id)) continue;
    if (!escolhidos(c)) g.semCriatura.push(id);
    else completar(c, ctx);
  }
  g.prontos = [];
  if (!desenhistas(s, g).length) {
    abrirDuelos(s, g, ctx);
    return;
  }
  g.passo = 'desenhar';
  g.encerrando = false;
  g.prazo = g.tempoDesenho > 0 ? ctx.now + g.tempoDesenho * 1000 : 0;
}

/** Fecha o desenho: as criaturas (com ou sem desenho) entram no mata-mata. */
function abrirDuelos(s: RoomState, g: FrankGame, ctx: Ctx) {
  g.prontos = [];
  g.prazo = 0;
  g.encerrando = false;
  g.passo = 'duelo';
  abrirChave(s, g.chave, desenhistas(s, g), ctx, chaveIO(s, g));
  if (g.chave.fim) g.passo = 'fim';
}

/** Fecha sozinho quando dá: todos no ar confirmaram (montar) ou mandaram o desenho; todos no ar votaram no duelo. */
function conferir(s: RoomState, g: FrankGame, ctx: Ctx) {
  const noAr = new Set(online(s).map(p => p.id));
  if (g.passo === 'montar') {
    const ativos = g.participantes.filter(id => noAr.has(id) && g.criaturas[id]);
    if (ativos.length && ativos.every(id => g.prontos.includes(id))) fecharMontar(s, g, ctx);
    return;
  }
  if (g.passo === 'desenhar') {
    const ativos = desenhistas(s, g).filter(id => noAr.has(id));
    if (ativos.length && ativos.every(id => (g.criaturas[id]?.desenhos ?? 0) > 0)) abrirDuelos(s, g, ctx);
    return;
  }
  if (g.passo === 'duelo') chaveConferir(s, g.chave, ctx, chaveIO(s, g));
}

/** Voto numa das duas criaturas do duelo da vez. */
export const frkVoto = (s: RoomState, a: { id: string; seq: number; idx: number }, ctx: Ctx): boolean => {
  const g = jogo(s);
  return !!g && g.passo === 'duelo' && chaveVoto(s, g.chave, a, ctx, chaveIO(s, g));
};
/** O host fecha a votação do duelo com os votos que já tem. */
export const frkFechar = (s: RoomState, ctx: Ctx): boolean => {
  const g = jogo(s);
  return !!g && g.passo === 'duelo' && chaveFechar(s, g.chave, ctx, chaveIO(s, g));
};
/** O host gira a roleta no duelo (só com a roleta nas rodadas ligada). */
export const frkGirar = (s: RoomState, ctx: Ctx): boolean => {
  const g = jogo(s);
  return !!g && g.passo === 'duelo' && chaveGirar(s, g.chave, ctx, chaveIO(s, g));
};

/** O host segue: próximo duelo, próxima fase ou a campeã. */
export function frkNext(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'duelo' || !chaveSeguir(s, g.chave, ctx, chaveIO(s, g))) return false;
  if (g.chave.fim) g.passo = 'fim';
  return true;
}

/**
 * Alguém entrou, voltou, caiu ou saiu. Quem cai não segura a fase (a criatura fica, e ele volta pra ela); quem o host
 * remove leva a criatura (montando ou desenhando) ou perde por W.O. (na chave); a fase ou a votação pode fechar.
 */
export function frkMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
  }
  if (g.passo === 'montar' || g.passo === 'desenhar') {
    for (const id of Object.keys(g.criaturas)) if (!naSala(s, id)) delete g.criaturas[id];
    g.participantes = g.participantes.filter(id => naSala(s, id));
    g.prontos = g.prontos.filter(id => naSala(s, id));
    g.semCriatura = g.semCriatura.filter(id => naSala(s, id));
    conferir(s, g, ctx);
  } else if (g.passo === 'duelo') {
    chaveMudou(s, g.chave, ctx, chaveIO(s, g));
  }
}

// ---------- imagens (o runtime do host manda) ----------

/** A chave do desenho da criatura deste jogador (null = não tem criatura). */
export function frkChaveDe(s: RoomState, pid: string): string | null {
  const g = s.game?.mode === 'frank' ? s.game : null;
  return g?.criaturas[pid]?.chave ?? null;
}

/**
 * Os desenhos (chaves) que este jogador precisa ver agora: desenhando, o próprio (quem volta recupera); nos duelos e
 * no fim, todas as criaturas da chave, as do duelo da vez primeiro.
 */
export function frkImagensPara(s: RoomState, pid: string): string[] {
  const g = s.game?.mode === 'frank' ? s.game : null;
  if (!g) return [];
  const com = (id: string) => { const c = g.criaturas[id]; return c && c.desenhos > 0 ? [c.chave] : []; };
  if (g.passo === 'montar') return [];
  if (g.passo === 'desenhar') return com(pid);
  const d = dueloDaVez(g.chave);
  const ordem = [...(d ? [d.a, d.b] : []), ...idsDaChave(g.chave)];
  return [...new Set(ordem.flatMap(com))];
}

// ---------- visão ----------

/** O que cada jogador vê: a própria criatura; das outras, quantos atributos escolheram; os donos e os pontos, só no fim. */
export function frkView(s: RoomState, g: FrankGame, pid: string, now: number): FrankView {
  const fim = g.passo === 'fim';
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const nomes = nomesDasFichas(Object.entries(g.criaturas).map(([id, c]) => [id, c.nome || c.padrao] as const));
  const nome = (id: string) => nomes.get(id) ?? '?';
  const ficha = (id: string): FrkFicha => {
    const c = g.criaturas[id];
    return {
      nome: nome(id),
      itens: c ? itensDa(c).map(e => (e ? { ...e } : null)) : g.atributos.map(() => null),
      sorteados: [...(c?.sorteados ?? [])],
      meu: id === pid,
      dono: fim ? apelido(id) : null,
      vitorias: fim ? vitoriasDe(g.chave, id) : 0,
      desenho: c && c.desenhos > 0 ? c.chave : null,
    };
  };
  const meu = g.criaturas[pid];
  const montando = g.passo === 'montar';
  const desenhando = g.passo === 'desenhar';
  const relogio = (montando || desenhando) && g.prazo > 0;
  const naSalaIds = new Set(s.players.map(p => p.id));
  const ds = desenhando ? desenhistas(s, g) : [];
  const campeao = g.chave.campeao;
  return {
    mode: 'frank',
    jogo: g.jogo,
    frs: [...g.frs],
    atributos: [...g.atributos],
    x: g.x,
    passo: g.passo,
    restante: relogio ? Math.max(0, g.prazo - now) : 0,
    relogio,
    encerrando: g.encerrando,
    jogam: montando ? g.participantes.filter(id => g.criaturas[id]) : ds,
    prontos: montando ? [...g.prontos] : ds.filter(id => (g.criaturas[id]?.desenhos ?? 0) > 0),
    contagem: montando ? g.participantes.filter(id => g.criaturas[id]).map(id => ({ id, n: escolhidos(g.criaturas[id]) })) : [],
    meu: meu
      ? {
          ofertas: meu.ofertas.map(o => o.map(e => ({ ...e }))), escolhas: [...meu.escolhas], nome: meu.nome, padrao: meu.padrao,
          sorteados: [...meu.sorteados], desenho: meu.desenhos > 0 ? meu.chave : null, desenha: desenhando && desenha(s, g, pid),
        }
      : null,
    ...chaveVisao(s, g.chave, pid, now, { eleitores: g.passo === 'duelo' ? eleitores(s) : [], ficha, nome }),
    semCriatura: montando ? [] : g.semCriatura.map(apelido),
    campeao: fim && campeao ? ficha(campeao) : null,
    galeria: fim ? galeriaDaChave(g.chave, ficha) : null,
    // quem está na sala, mais quem saiu com ponto; mais pontos primeiro (empate: ordem da sala)
    placar: fim
      ? Object.keys(g.placar)
          .filter(id => naSalaIds.has(id) || (g.placar[id] ?? 0) > 0)
          .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
          .sort((x, y) => y.pontos - x.pontos)
      : [],
  };
}
