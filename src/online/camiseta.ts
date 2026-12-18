// Camiseta (só online): a mecânica de um jogo de festa de estampar camisetas, com nome, textos e visual nossos.
// Cada rodada tem cinco fases:
// 1. Desenhar: cada um desenha quantos quiser (até CAM_MAX_DESENHOS) no tempo. O desenho é livre; o site sugere
//    ideias com personagens sorteados das franquias escolhidas ("Pikachu de férias na praia"), e cada desenho guarda o
//    personagem da ideia que estava na tela (o "original", que aparece junto do desenho dali em diante).
// 2. Perguntar: cada um escreve de 1 a CAM_MAX_PERGUNTAS perguntas livres pros outros responderem.
// 3. Responder: cada um recebe até CAM_MAX_RESPOSTAS perguntas sorteadas dos outros (nunca as próprias; toda pergunta
//    com pelo menos uma pessoa quando dá) e responde quantas conseguir. As respostas são as frases das camisetas.
// 4. Montar: cada um recebe uma mistura de CAM_MAO desenhos e CAM_MAO respostas dos outros (os próprios só quando não
//    sobra nada dos outros), pode pedir outra mistura (CAM_TROCAS por camiseta) e estampa: um desenho, uma resposta, a
//    cor e se a frase vai em cima ou embaixo. Com até CAM_DUAS_ATE jogadores, cada um monta 2. Desenho e resposta
//    estampados saem do monte; o que sobrar volta nas misturas da rodada seguinte.
// 5. Desafio: as camisetas da rodada, em ordem sorteada; a primeira defende, a seguinte desafia, todos votam (inclusive
//    em quem montou a sua), e a que vence fica pra enfrentar a próxima. Empate (ou ninguém no ar pra votar) vai pra
//    roleta. Campeãs da rodada: a última de pé e a de mais vitórias seguidas (se for a mesma, uma só).
// Depois da última rodada, as campeãs fazem a final, no mesmo formato; a última de pé é a campeã.
// Pontos (CAM_PONTOS): cada duelo vencido dá pontos a quem montou a camiseta e uma parte a quem desenhou e a quem
// respondeu; campeã da rodada e campeã da final dão mais, e aí quem fez a pergunta também ganha.
// As imagens dos desenhos não ficam aqui (o estado vai pra todos a cada ação): o runtime do host guarda à parte e manda
// a cada um só as que ele precisa ver (a mistura dele, o duelo, a galeria). Tudo puro: sorteio só com ctx.rand,
// relógio só com ctx.now.
import { shuffle } from '../core/random';
import { planSpin } from '../core/spin';
import type { Entry, FranchiseKey, Item } from '../types';
import type { CamDuelo, CamIdeia, Camisa, CamisaView, CamisetaGame, CamisetaView, Ctx, OnlineConfig, RoomState } from './types';
import { limparFiltros } from '../filtros/facetas';
import { limparLivre } from './texto';

export const CAM_RODADAS = { min: 1, max: 3, def: 2 } as const;
/** Segundos de cada fase (0 = sem limite). */
export const CAM_TEMPOS_DESENHO = [60, 90, 120, 180, 0] as const;
export const CAM_TEMPOS_PERGUNTA = [30, 45, 60, 90, 0] as const;
export const CAM_TEMPOS_RESPOSTA = [45, 60, 90, 120, 0] as const;
export const CAM_TEMPOS_MONTAR = [45, 60, 90, 120, 0] as const;
export const CAM_MIN_JOGADORES = 3;
/** Desenhos e perguntas por jogador em cada rodada (pra dizer "terminei" na fase de perguntar, pelo menos 1). */
export const CAM_MAX_DESENHOS = 6;
export const CAM_MAX_PERGUNTAS = 3;
/** Perguntas que cada um recebe pra responder (responde quantas conseguir no tempo). */
export const CAM_MAX_RESPOSTAS = 4;
/** Tamanho máximo de uma pergunta e de uma resposta, a frase da camiseta (caracteres). */
export const MAX_PERGUNTA = 80;
export const MAX_FRASE = 60;
/** Desenhos e respostas de cada mistura. */
export const CAM_MAO = 3;
/** Outras misturas por camiseta. */
export const CAM_TROCAS = 2;
/** Com até tantos jogadores, cada um monta 2 camisetas (senão, 1). */
export const CAM_DUAS_ATE = 4;
/**
 * Ideias por fase: uma pra cada desenho que dá pra guardar, mais umas de reserva pro "Outra ideia". Guardar um desenho
 * passa pra próxima ideia, então cada desenho tem o seu personagem.
 */
export const CAM_IDEIAS = CAM_MAX_DESENHOS + 4;
/** Folga depois do prazo pros envios do último segundo; e o aviso quando o host encerra a fase. */
export const CAM_GRACA_MS = 3000;
export const CAM_ENCERRAR_MS = 3000;
/**
 * Pontos: duelo vencido, campeã da rodada (cada uma) e campeã da final. `frase` vai pra quem respondeu (a resposta é a
 * frase da camiseta); `pergunta`, pra quem fez a pergunta que ela responde: só nas campeãs, porque a graça da
 * camiseta está na resposta, mas uma boa pergunta merece aparecer no placar.
 */
export const CAM_PONTOS = {
  duelo: { montou: 2, desenho: 1, frase: 1, pergunta: 0 },
  rodada: { montou: 2, desenho: 1, frase: 1, pergunta: 1 },
  final: { montou: 4, desenho: 2, frase: 2, pergunta: 1 },
} as const;
type Pontos = (typeof CAM_PONTOS)[keyof typeof CAM_PONTOS];
/** As imagens dos desenhos ficam na loja de imagens de cada aparelho sob esta "partida". */
export const PARTIDA_CAM = 0;
/** Cores da camiseta: `tinta` é a cor da frase em cima dela. */
export const CAM_CORES = [
  { id: 'branca', nome: 'Branca', hex: '#f3f2ee', tinta: '#1d1f24' },
  { id: 'preta', nome: 'Preta', hex: '#24262b', tinta: '#f6f5f0' },
  { id: 'cinza', nome: 'Cinza', hex: '#a3a8b0', tinta: '#15171b' },
  { id: 'vermelha', nome: 'Vermelha', hex: '#cf3a31', tinta: '#ffffff' },
  { id: 'laranja', nome: 'Laranja', hex: '#f08c2e', tinta: '#1d1f24' },
  { id: 'amarela', nome: 'Amarela', hex: '#f5d548', tinta: '#1d1f24' },
  { id: 'verde', nome: 'Verde', hex: '#3d9a5d', tinta: '#ffffff' },
  { id: 'azul', nome: 'Azul', hex: '#2f6cc0', tinta: '#ffffff' },
  { id: 'roxa', nome: 'Roxa', hex: '#7a4ab5', tinta: '#ffffff' },
  { id: 'rosa', nome: 'Rosa', hex: '#f3a0bd', tinta: '#1d1f24' },
] as const;
export const corDa = (id: string) => CAM_CORES.find(c => c.id === id) ?? CAM_CORES[0];
export const CAM_PADRAO: OnlineConfig['camiseta'] = {
  frs: ['pokemon', 'digimon'], rodadas: CAM_RODADAS.def, tempoDesenho: 120, tempoPergunta: 60, tempoResposta: 90, tempoMontar: 60,
};

/** Ideias de desenho: o personagem sorteado + uma situação. */
export const CAM_SITUACOES = [
  'de férias na praia', 'no primeiro dia de trabalho', 'como chef de cozinha', 'na academia', 'num show de rock',
  'de pijama numa segunda-feira', 'de astronauta', 'dirigindo um caminhão', 'num casamento', 'jogando futebol',
  'de detetive', 'virando fantasma', 'como super-herói aposentado', 'num piquenique', 'fugindo da chuva', 'de DJ',
  'de caubói', 'na fila do banco', 'numa aula de dança', 'pescando', 'de bebê', 'tomando sorvete', 'no dentista',
  'acampando', 'de rei de um castelo de areia', 'num dia de neve', 'fazendo mudança', 'tirando selfie',
] as const;

/** O que a Camiseta usa da sala (room.ts): o saco de sorteio e os rótulos das franquias. */
export interface CamIO {
  sortear: (s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[], evitar?: Entry[]) => Entry;
  label: (k: FranchiseKey) => string;
}

/**
 * Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai).
 * Configuração salva antes das perguntas tinha um tempo só pra "escrever" (`tempoFrase`): ele vira o de perguntar.
 */
export function camSettings(c: Partial<OnlineConfig['camiseta']> | null | undefined): OnlineConfig['camiseta'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...CAM_PADRAO.frs];
  const r = c?.rodadas;
  const de = <T extends readonly number[]>(lista: T, x: unknown, padrao: number) => ((lista as readonly number[]).includes(x as number) ? (x as number) : padrao);
  const filtros = limparFiltros(c?.filtros);
  const antigo = (c as { tempoFrase?: unknown } | null | undefined)?.tempoFrase;
  return {
    frs,
    rodadas: typeof r === 'number' && Number.isFinite(r) ? Math.min(CAM_RODADAS.max, Math.max(CAM_RODADAS.min, Math.round(r))) : CAM_RODADAS.def,
    tempoDesenho: de(CAM_TEMPOS_DESENHO, c?.tempoDesenho, CAM_PADRAO.tempoDesenho),
    tempoPergunta: de(CAM_TEMPOS_PERGUNTA, c?.tempoPergunta ?? antigo, CAM_PADRAO.tempoPergunta),
    tempoResposta: de(CAM_TEMPOS_RESPOSTA, c?.tempoResposta, CAM_PADRAO.tempoResposta),
    tempoMontar: de(CAM_TEMPOS_MONTAR, c?.tempoMontar, CAM_PADRAO.tempoMontar),
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}

/** A resposta (a frase da camiseta) e a pergunta como o host guarda: espaços viram um, sem o que não aparece ('' = não vale). */
export const limparFrase = (s: string) => limparLivre(s, MAX_FRASE);
export const limparPergunta = (s: string) => limparLivre(s, MAX_PERGUNTA);
/** A pergunta já está na lista (sem diferença de maiúsculas)? */
export const repetida = (lista: readonly string[], texto: string) => {
  const t = texto.toLocaleLowerCase('pt-BR');
  return lista.some(x => x.toLocaleLowerCase('pt-BR') === t);
};
/** A chave é de um desenho da Camiseta ("d1", "d2"...)? */
export const ehChaveCam = (k: string) => /^d\d+$/.test(k);
/** Fases de criar (com relógio, "Encerrar" do host e "terminei"): o relógio do runtime confere o prazo delas. */
export const camCriando = (p: CamisetaGame['passo']): p is 'desenhar' | 'perguntar' | 'responder' | 'montar' =>
  p === 'desenhar' || p === 'perguntar' || p === 'responder' || p === 'montar';

const jogo = (s: RoomState): CamisetaGame | null => (s.game?.mode === 'camiseta' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
const joga = (g: CamisetaGame, id: string) => g.participantes.includes(id);
/** quem joga a rodada e está no ar */
const ativos = (s: RoomState, g: CamisetaGame) => online(s).filter(p => joga(g, p.id)).map(p => p.id);
/** quem vota nos duelos: todo mundo no ar (quem montou também, e quem entrou no meio, como a plateia) */
const eleitores = (s: RoomState) => online(s).map(p => p.id);
const somar = (g: CamisetaGame, id: string, n: number) => { if (n) g.placar[id] = (g.placar[id] ?? 0) + n; };
const naRodada = <T extends { autor: string; rodada: number }>(xs: readonly T[], g: CamisetaGame, id: string) => xs.filter(x => x.autor === id && x.rodada === g.rodada);
const tempoDa = (g: CamisetaGame, passo: CamisetaGame['passo']) =>
  passo === 'desenhar' ? g.tempoDesenho : passo === 'perguntar' ? g.tempoPergunta : passo === 'responder' ? g.tempoResposta : passo === 'montar' ? g.tempoMontar : 0;

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startCamiseta(s: RoomState, ctx: Ctx, io: CamIO): boolean {
  const cfg = camSettings(s.cfg.camiseta);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (online(s).length < CAM_MIN_JOGADORES) return aviso(`A Camiseta precisa de pelo menos ${CAM_MIN_JOGADORES} jogadores no ar.`);
  const g: CamisetaGame = {
    mode: 'camiseta', frs: cfg.frs, rodadas: cfg.rodadas, tempoDesenho: cfg.tempoDesenho, tempoPergunta: cfg.tempoPergunta,
    tempoResposta: cfg.tempoResposta, tempoMontar: cfg.tempoMontar,
    rodada: 1, passo: 'desenhar', prazo: 0, encerrando: false, participantes: [], prontos: [], ideias: {},
    desenhos: [], perguntas: [], recebidas: {}, frases: [], usados: [], nDesenho: 0, nPergunta: 0, nFrase: 0, nCamisa: 0,
    maos: {}, feitas: {}, porJogador: 1, camisas: [],
    final: false, fila: [], proxima: 0, duelos: [], seguidas: {}, recorde: null, campeas: [], campea: null,
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  abrirRodada(s, g, ctx, io);
  return true;
}

/** Rodada nova: quem está na sala joga; cada um ganha as ideias dele; começa desenhando. */
function abrirRodada(s: RoomState, g: CamisetaGame, ctx: Ctx, io: CamIO) {
  g.participantes = s.players.map(p => p.id);
  g.recebidas = {};
  g.maos = {};
  g.feitas = {};
  g.porJogador = 1;
  g.fila = [];
  g.proxima = 0;
  g.duelos = [];
  g.seguidas = {};
  g.recorde = null;
  g.ideias = Object.fromEntries(g.participantes.map(id => [id, sortearIdeias(s, g, ctx, io)]));
  abrirPasso(g, 'desenhar', ctx);
}

function abrirPasso(g: CamisetaGame, passo: CamisetaGame['passo'], ctx: Ctx) {
  g.passo = passo;
  g.prontos = [];
  g.encerrando = false;
  const t = tempoDa(g, passo);
  g.prazo = t > 0 ? ctx.now + t * 1000 : 0;
}

/** Os personagens da franquia que têm imagem (o original precisa dela); se nenhum tem, todos. */
const comImagem = (list: readonly Item[]): Item[] => {
  const com = list.filter(x => x.img);
  return com.length ? com : [...list];
};

/**
 * Ideias de um jogador: CAM_IDEIAS personagens com imagem (saco da sala). Pra desenhar, cada um com uma situação; pra
 * perguntar, só o personagem, de inspiração (na ordem inversa, pra não repetir o da primeira ideia de desenho).
 */
function sortearIdeias(s: RoomState, g: CamisetaGame, ctx: Ctx, io: CamIO): { desenho: CamIdeia[]; pergunta: CamIdeia[] } {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  const alvos: Entry[] = [];
  for (let i = 0; i < CAM_IDEIAS && frs.length; i++) {
    const k = frs[Math.floor(ctx.rand() * frs.length)] as string;
    alvos.push(io.sortear(s, ctx, k, comImagem(ctx.lists[k] as Item[]), alvos));
  }
  const sit = shuffle([...CAM_SITUACOES], ctx.rand);
  return {
    desenho: alvos.map((alvo, i) => ({ alvo: { ...alvo }, texto: `${alvo.name} ${sit[i % sit.length]}` })),
    pergunta: [...alvos].reverse().map(alvo => ({ alvo: { ...alvo }, texto: alvo.name })),
  };
}

// ---------- criar ----------

/**
 * Guardei um desenho (a imagem fica com o runtime do host). Vale durante a fase de desenhar, até o máximo. `ideia` é o
 * índice da ideia que estava na tela: sendo uma ideia minha, o personagem dela fica com o desenho (o original); sem
 * ideia (ou com um índice que não é de ideia minha), o desenho fica sem original.
 */
export function camDesenho(s: RoomState, a: { id: string; rodada: number; ideia?: number | null }): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.rodada !== g.rodada || !joga(g, a.id) || !naSala(s, a.id)) return false;
  if (naRodada(g.desenhos, g, a.id).length >= CAM_MAX_DESENHOS) return false;
  const ideias = g.ideias[a.id]?.desenho ?? [];
  const i = a.ideia;
  const alvo = typeof i === 'number' && Number.isSafeInteger(i) && i >= 0 && i < ideias.length ? (ideias[i]?.alvo ?? null) : null;
  g.desenhos.push({ id: `d${++g.nDesenho}`, autor: a.id, rodada: g.rodada, alvo: alvo ? { ...alvo } : null });
  return true;
}

/** Escrevi uma pergunta (limpa como o chat; repetida não entra). Vale durante a fase de perguntar, até o máximo. */
export function camPergunta(s: RoomState, a: { id: string; rodada: number; texto: string }): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'perguntar' || a.rodada !== g.rodada || !joga(g, a.id) || !naSala(s, a.id)) return false;
  const texto = typeof a.texto === 'string' ? limparPergunta(a.texto) : '';
  const minhas = naRodada(g.perguntas, g, a.id);
  if (!texto || minhas.length >= CAM_MAX_PERGUNTAS || repetida(minhas.map(p => p.texto), texto)) return false;
  g.perguntas.push({ id: `p${++g.nPergunta}`, autor: a.id, texto, rodada: g.rodada });
  return true;
}

/**
 * Respondi uma das perguntas que recebi (uma resposta por pergunta; limpa como o chat). Vale durante a fase de
 * responder; respondidas todas, terminei.
 */
export function camResposta(s: RoomState, a: { id: string; rodada: number; pergunta: string; texto: string }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'responder' || a.rodada !== g.rodada || !joga(g, a.id) || !naSala(s, a.id)) return false;
  const p = g.perguntas.find(x => x.id === a.pergunta);
  if (!p || p.autor === a.id || !(g.recebidas[a.id] ?? []).includes(p.id)) return false;
  if (g.frases.some(f => f.autor === a.id && f.pergunta === p.id)) return false;
  const texto = typeof a.texto === 'string' ? limparFrase(a.texto) : '';
  if (!texto) return false;
  g.frases.push({ id: `f${++g.nFrase}`, autor: a.id, texto, rodada: g.rodada, pergunta: p.id });
  conferir(s, g, ctx);
  return true;
}

/** Terminei (ou voltei a mexer) na fase de desenhar, de perguntar ou de responder: quando todos no ar terminam, a fase fecha. */
export function camPronto(s: RoomState, a: { id: string; rodada: number; passo: string; pronto: boolean }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || a.rodada !== g.rodada || a.passo !== g.passo || !joga(g, a.id)) return false;
  if (g.passo !== 'desenhar' && g.passo !== 'perguntar' && g.passo !== 'responder') return false;
  if (g.prontos.includes(a.id) === !!a.pronto) return false;
  // pra perguntar, pelo menos uma pergunta
  if (a.pronto && g.passo === 'perguntar' && !naRodada(g.perguntas, g, a.id).length) return false;
  g.prontos = a.pronto ? [...g.prontos, a.id] : g.prontos.filter(x => x !== a.id);
  conferir(s, g, ctx);
  return true;
}

/** Relógio do host: acabou o tempo da fase (com folga pros envios do último segundo). */
export function camTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !camCriando(g.passo) || g.prazo <= 0 || ctx.now < g.prazo + CAM_GRACA_MS) return false;
  fecharPasso(s, g, ctx);
  return true;
}

/** O host encerra a fase: todos têm uns segundos pra mandar o que fizeram. */
export function camPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !camCriando(g.passo) || g.encerrando) return false;
  if (g.prazo > 0 && ctx.now >= g.prazo) return false; // o tempo já acabou: a folga já está correndo
  g.encerrando = true;
  g.prazo = g.prazo > 0 ? Math.min(g.prazo, ctx.now + CAM_ENCERRAR_MS) : ctx.now + CAM_ENCERRAR_MS;
  return true;
}

function fecharPasso(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  if (g.passo === 'desenhar') abrirPasso(g, 'perguntar', ctx);
  else if (g.passo === 'perguntar') abrirResponder(s, g, ctx);
  else if (g.passo === 'responder') abrirMontar(s, g, ctx);
  else if (g.passo === 'montar') {
    g.maos = {};
    abrirDesafio(s, g, shuffle(g.camisas.filter(c => c.rodada === g.rodada).map(c => c.id), ctx.rand), ctx);
  }
}

// ---------- responder ----------

/**
 * Sorteio das perguntas pra responder: cada um em `quem` recebe até `max` perguntas, nunca uma dele e nunca a mesma
 * duas vezes. Primeiro cada pergunta ganha uma pessoa (quem tem menos até ali), então toda pergunta tem quem responda
 * quando dá; depois, em voltas, cada um completa com a pergunta que tem menos gente. No fim, a pergunta com mais gente
 * passa pra quem pode ficar com uma das que têm menos, até a diferença ser de no máximo 1 (quando dá). A lista de cada
 * um começa pelas perguntas com menos gente: quem não responder todas, responde primeiro as que só ele tem.
 */
export function sortearPerguntas(
  perguntas: readonly { id: string; autor: string }[], quem: readonly string[], rand: () => number, max = CAM_MAX_RESPOSTAS,
): Record<string, string[]> {
  const out: Record<string, string[]> = Object.fromEntries(quem.map(id => [id, [] as string[]]));
  const carga = new Map(perguntas.map(p => [p.id, 0]));
  const autor = new Map(perguntas.map(p => [p.id, p.autor]));
  const lista = (id: string) => out[id] as string[];
  const pode = (id: string, p: string) => autor.get(p) !== id && !lista(id).includes(p) && lista(id).length < max;
  const dar = (id: string, p: string) => { lista(id).push(p); carga.set(p, (carga.get(p) ?? 0) + 1); };
  /** o menor pela conta, entre os já embaralhados (empate: o primeiro, que é sorteado) */
  const menor = <T,>(xs: readonly T[], conta: (x: T) => number) => xs.reduce((a, b) => (conta(b) < conta(a) ? b : a));
  // 1. cobrir: cada pergunta (primeiro as com menos gente que pode responder) vai pra quem tem menos
  const podem = (p: { id: string }) => quem.filter(id => pode(id, p.id)).length;
  for (const p of shuffle([...perguntas], rand).sort((a, b) => podem(a) - podem(b))) {
    const cands = shuffle(quem.filter(id => pode(id, p.id)), rand);
    if (cands.length) dar(menor(cands, id => lista(id).length), p.id);
  }
  // 2. completar: em voltas (ordem sorteada), cada um pega a pergunta com menos gente que pode responder
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const id of shuffle([...quem], rand)) {
      const cands = shuffle(perguntas.map(p => p.id).filter(p => pode(id, p)), rand);
      if (!cands.length) continue;
      dar(id, menor(cands, p => carga.get(p) ?? 0));
      mudou = true;
    }
  }
  // 3. equilibrar: enquanto uma pergunta tem 2 ou mais pessoas a mais que outra, alguém com a mais cheia (e sem a mais
  // vazia, que não seja dele) troca uma pela outra. Cada troca diminui a soma dos quadrados das cargas: acaba.
  const c = (p: string) => carga.get(p) ?? 0;
  for (let trocou = true, guarda = 0; trocou && guarda < 1000; guarda++) {
    trocou = false;
    const porCarga = perguntas.map(p => p.id).sort((a, b) => c(b) - c(a));
    procura: for (const cheia of porCarga) {
      for (const vazia of [...porCarga].reverse()) {
        if (c(cheia) - c(vazia) <= 1) break;
        const id = quem.find(x => lista(x).includes(cheia) && !lista(x).includes(vazia) && autor.get(vazia) !== x);
        if (!id) continue;
        out[id] = lista(id).map(p => (p === cheia ? vazia : p));
        carga.set(cheia, c(cheia) - 1);
        carga.set(vazia, c(vazia) + 1);
        trocou = true;
        break procura;
      }
    }
  }
  // as com menos gente primeiro (empate: ordem sorteada)
  for (const id of quem) out[id] = shuffle(lista(id), rand).sort((a, b) => (carga.get(a) ?? 0) - (carga.get(b) ?? 0));
  return out;
}

/** Abre a fase de responder: as perguntas da rodada vão pra quem joga e está no ar. Sem pergunta, vai direto pra montagem. */
function abrirResponder(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  abrirPasso(g, 'responder', ctx);
  const doRodada = g.perguntas.filter(p => p.rodada === g.rodada);
  g.recebidas = doRodada.length ? sortearPerguntas(doRodada, ativos(s, g), ctx.rand) : {};
  if (!doRodada.length) abrirMontar(s, g, ctx);
  else conferir(s, g, ctx);
}

/**
 * Quem joga, está no ar e não recebeu perguntas (estava fora quando a fase abriu e voltou) recebe agora: as que têm
 * menos respostas e menos gente, sem as dele.
 */
function distribuirPerguntas(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  const doRodada = g.perguntas.filter(p => p.rodada === g.rodada);
  for (const id of ativos(s, g).filter(x => !g.recebidas[x])) {
    const gente = (p: string) => Object.values(g.recebidas).filter(l => l.includes(p)).length;
    const respostas = (p: string) => g.frases.filter(f => f.pergunta === p).length;
    g.recebidas[id] = shuffle(doRodada.filter(p => p.autor !== id).map(p => p.id), ctx.rand)
      .sort((a, b) => respostas(a) - respostas(b) || gente(a) - gente(b))
      .slice(0, CAM_MAX_RESPOSTAS);
  }
}

/** as perguntas que recebi e ainda não respondi */
const semResposta = (g: CamisetaGame, id: string) =>
  (g.recebidas[id] ?? []).filter(p => !g.frases.some(f => f.autor === id && f.pergunta === p));
/** na fase de responder: disse "terminei", ou já respondeu tudo o que recebeu (ou não recebeu nada) */
const respondeu = (g: CamisetaGame, id: string) => g.prontos.includes(id) || (!!g.recebidas[id] && !semResposta(g, id).length);

// ---------- montar ----------

/** a mistura tem pelo menos um desenho e uma resposta */
const temMao = (g: CamisetaGame, id: string) => { const m = g.maos[id]; return !!m && m.desenhos.length > 0 && m.frases.length > 0; };
/** já montou o que tinha que montar, ou não sobrou o que montar */
const terminou = (g: CamisetaGame, id: string) => (g.feitas[id] ?? 0) >= g.porJogador || (!!g.maos[id] && !temMao(g, id));

function abrirMontar(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  abrirPasso(g, 'montar', ctx);
  g.porJogador = ativos(s, g).length <= CAM_DUAS_ATE ? 2 : 1;
  g.maos = {};
  g.feitas = {};
  conferir(s, g, ctx);
}

/** Quem joga, está no ar e ainda não tem mistura (acabou de abrir, ou voltou) ganha uma, em ordem sorteada. */
function distribuir(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  const faltam = ativos(s, g).filter(id => !g.maos[id] && (g.feitas[id] ?? 0) < g.porJogador);
  for (const id of shuffle(faltam, ctx.rand)) {
    g.maos[id] = { desenhos: [], frases: [], trocas: 0 };
    encher(g, id, ctx, new Set());
  }
}

/**
 * Completa a mistura até CAM_MAO desenhos e CAM_MAO respostas, entre os que ainda não foram estampados, nesta
 * preferência: dos outros e fora das misturas dos outros; dos outros; dos outros, mesmo os de `evitar` (a mistura de
 * antes); os próprios. Sorteado dentro de cada preferência.
 */
function encher(g: CamisetaGame, pid: string, ctx: Ctx, evitar: ReadonlySet<string>) {
  const m = g.maos[pid];
  if (!m) return;
  const usados = new Set(g.usados);
  const deOutros = new Set(Object.entries(g.maos).filter(([id]) => id !== pid).flatMap(([, x]) => [...x.desenhos, ...x.frases]));
  const escolher = (pool: readonly { id: string; autor: string }[], atual: readonly string[]) => {
    const fora = (x: { id: string }) => !evitar.has(x.id);
    const prefs: ((x: { id: string; autor: string }) => boolean)[] = [
      x => x.autor !== pid && !deOutros.has(x.id) && fora(x),
      x => x.autor !== pid && fora(x),
      x => x.autor !== pid,
      fora,
      () => true,
    ];
    const out = [...atual];
    const ja = new Set(atual);
    const livres = pool.filter(x => !usados.has(x.id));
    for (const ok of prefs) {
      if (out.length >= CAM_MAO) break;
      for (const x of shuffle(livres.filter(y => !ja.has(y.id) && ok(y)), ctx.rand)) {
        if (out.length >= CAM_MAO) break;
        out.push(x.id);
        ja.add(x.id);
      }
    }
    return out;
  };
  m.desenhos = escolher(g.desenhos, m.desenhos);
  m.frases = escolher(g.frases, m.frases);
}

/** Tem algum desenho ou resposta fora da mistura atual pra dar numa outra mistura? */
function haOutra(g: CamisetaGame, pid: string): boolean {
  const m = g.maos[pid];
  if (!m) return false;
  const usados = new Set(g.usados), ja = new Set([...m.desenhos, ...m.frases]);
  return [...g.desenhos, ...g.frases].some(x => !usados.has(x.id) && !ja.has(x.id));
}

/** Outra mistura (até CAM_TROCAS por camiseta): o sorteio evita o que estava na mistura de antes, quando dá. */
export function camMistura(s: RoomState, a: { id: string; rodada: number; troca: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'montar' || a.rodada !== g.rodada || !joga(g, a.id)) return false;
  const m = g.maos[a.id];
  if (!m || terminou(g, a.id) || a.troca !== m.trocas || m.trocas >= CAM_TROCAS || !haOutra(g, a.id)) return false;
  const evitar = new Set([...m.desenhos, ...m.frases]);
  m.desenhos = [];
  m.frases = [];
  encher(g, a.id, ctx, evitar);
  m.trocas++;
  return true;
}

/**
 * Estampei uma camiseta com um desenho e uma resposta da minha mistura. Os dois saem do monte (e das misturas dos
 * outros, que são completadas); se ainda falta camiseta pra montar, ganho outra mistura.
 */
export function camMontar(s: RoomState, a: { id: string; rodada: number; desenho: string; frase: string; cor: string; pos: string }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'montar' || a.rodada !== g.rodada || !joga(g, a.id) || !naSala(s, a.id)) return false;
  const m = g.maos[a.id];
  if (!m || terminou(g, a.id) || !m.desenhos.includes(a.desenho) || !m.frases.includes(a.frase)) return false;
  if (g.usados.includes(a.desenho) || g.usados.includes(a.frase)) return false;
  if (!CAM_CORES.some(c => c.id === a.cor) || (a.pos !== 'cima' && a.pos !== 'baixo')) return false;
  g.camisas.push({ id: `c${++g.nCamisa}`, rodada: g.rodada, montou: a.id, desenho: a.desenho, frase: a.frase, cor: a.cor, pos: a.pos });
  g.usados.push(a.desenho, a.frase);
  g.feitas[a.id] = (g.feitas[a.id] ?? 0) + 1;
  for (const [id, x] of Object.entries(g.maos)) {
    if (id === a.id) continue;
    const antes = x.desenhos.length + x.frases.length;
    x.desenhos = x.desenhos.filter(k => k !== a.desenho);
    x.frases = x.frases.filter(k => k !== a.frase);
    if (x.desenhos.length + x.frases.length < antes) encher(g, id, ctx, new Set());
  }
  g.maos[a.id] = { desenhos: [], frases: [], trocas: 0 };
  if ((g.feitas[a.id] ?? 0) < g.porJogador) encher(g, a.id, ctx, new Set());
  conferir(s, g, ctx);
  return true;
}

// ---------- desafio ----------

/** Duelo da vez (o aberto ou o que acabou de decidir, esperando o host seguir). */
export function camDuelo(g: CamisetaGame): CamDuelo | null {
  if (g.passo !== 'duelo' && g.passo !== 'final') return null;
  return g.duelos[g.duelos.length - 1] ?? null;
}

/** Abre o desafio com as camisetas em `ids` (já na ordem): a primeira defende, a segunda desafia. */
function abrirDesafio(s: RoomState, g: CamisetaGame, ids: string[], ctx: Ctx) {
  g.fila = ids;
  g.duelos = [];
  g.seguidas = {};
  g.recorde = null;
  g.prazo = 0;
  g.encerrando = false;
  g.prontos = [];
  if (ids.length < 2) {
    terminarDesafio(g, ids[0] ?? null);
    return;
  }
  g.passo = g.final ? 'final' : 'duelo';
  g.proxima = 2;
  novoDuelo(s, g, ids[0] as string, ids[1] as string, ctx);
}

function novoDuelo(s: RoomState, g: CamisetaGame, a: string, b: string, ctx: Ctx) {
  const d: CamDuelo = { seq: s.nextSeq++, a, b, w: null, votos: {}, como: null, giro: null };
  g.duelos.push(d);
  // ninguém no ar pra votar: a roleta decide
  if (!eleitores(s).length) apurar(s, g, d, ctx);
}

/** Voto numa das duas camisetas (dá pra trocar até a votação fechar). Vale votar na que eu montei. */
export function camVoto(s: RoomState, a: { id: string; seq: number; idx: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  const d = g && camDuelo(g);
  if (!g || !d || d.w || a.seq !== d.seq || (a.idx !== 0 && a.idx !== 1)) return false;
  if (!eleitores(s).includes(a.id) || d.votos[a.id] === a.idx) return false;
  d.votos[a.id] = a.idx;
  conferir(s, g, ctx);
  return true;
}

/** O host fecha a votação do duelo com os votos que já tem. */
export function camFechar(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  const d = g && camDuelo(g);
  if (!g || !d || d.w) return false;
  apurar(s, g, d, ctx);
  return true;
}

/** O host gira a roleta no duelo (só com a roleta nos duelos ligada). */
export function camGirar(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  const d = g && camDuelo(g);
  if (!s.cfg.roulette || !g || !d || d.w) return false;
  girar(s, d, ctx);
  d.como = 'roleta';
  venceu(g, d);
  return true;
}

function girar(s: RoomState, d: CamDuelo, ctx: Ctx) {
  const { start, total } = planSpin(2, ctx.rand);
  d.giro = { id: s.nextSeq++, among: [0, 1], start, total, at: ctx.now };
  d.w = (start + total) % 2 === 0 ? d.a : d.b;
}

/** Decide o duelo: mais votada; empate (ou ninguém votou) vai pra roleta. */
function apurar(s: RoomState, g: CamisetaGame, d: CamDuelo, ctx: Ctx) {
  const votos = Object.values(d.votos);
  const va = votos.filter(v => v === 0).length, vb = votos.length - va;
  if (va !== vb) {
    d.w = va > vb ? d.a : d.b;
    d.como = 'votos';
  } else {
    girar(s, d, ctx);
    d.como = va + vb ? 'empate' : 'sorteio';
  }
  venceu(g, d);
}

/** A vencedora ganha os pontos do duelo e soma uma vitória seguida (a desafiante que vence começa do 1). */
function venceu(g: CamisetaGame, d: CamDuelo) {
  const w = d.w as string;
  pontuar(g, w, CAM_PONTOS.duelo);
  const n = (w === d.a ? (g.seguidas[d.a] ?? 0) : 0) + 1;
  g.seguidas[w] = n;
  if (!g.recorde || n > g.recorde.n) g.recorde = { id: w, n };
}

/** Pontos pra quem montou a camiseta, quem desenhou, quem respondeu e quem fez a pergunta. */
function pontuar(g: CamisetaGame, id: string, p: Pontos) {
  const c = g.camisas.find(x => x.id === id);
  if (!c) return;
  somar(g, c.montou, p.montou);
  const d = g.desenhos.find(x => x.id === c.desenho);
  if (d) somar(g, d.autor, p.desenho);
  const f = g.frases.find(x => x.id === c.frase);
  if (f) somar(g, f.autor, p.frase);
  const q = f && g.perguntas.find(x => x.id === f.pergunta);
  if (q) somar(g, q.autor, p.pergunta);
}

/** Acabou o desafio: campeãs da rodada (a última de pé e a de mais vitórias seguidas) ou a campeã da final. */
function terminarDesafio(g: CamisetaGame, w: string | null) {
  if (g.final) {
    g.campea = w;
    if (w) pontuar(g, w, CAM_PONTOS.final);
    g.passo = 'fim';
    return;
  }
  const sequencia = g.recorde && g.recorde.id !== w ? g.recorde.id : null;
  if (w) pontuar(g, w, CAM_PONTOS.rodada);
  if (sequencia) pontuar(g, sequencia, CAM_PONTOS.rodada);
  g.campeas.push({ rodada: g.rodada, desafio: w, sequencia, seguidas: g.recorde?.n ?? 0 });
  g.passo = 'resultado';
}

/**
 * Depois da última rodada: as campeãs de todas as rodadas fazem a final. Com menos de 2 não tem final: a única (se
 * houver) já é a campeã, sem o bônus da final.
 */
function abrirFinal(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  const ids = [...new Set(g.campeas.flatMap(c => [c.desafio, c.sequencia]).filter((x): x is string => !!x))];
  g.final = true;
  if (ids.length < 2) {
    g.fila = [];
    g.duelos = [];
    g.campea = ids[0] ?? null;
    g.passo = 'fim';
    return;
  }
  abrirDesafio(s, g, shuffle(ids, ctx.rand), ctx);
}

/** O host segue: próximo duelo, campeãs da rodada, próxima rodada, final ou fim. */
export function camNext(s: RoomState, ctx: Ctx, io: CamIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'duelo' || g.passo === 'final') {
    const d = camDuelo(g);
    if (!d || !d.w) return false;
    if (g.proxima < g.fila.length) novoDuelo(s, g, d.w, g.fila[g.proxima++] as string, ctx);
    else terminarDesafio(g, d.w);
    return true;
  }
  if (g.passo === 'resultado') {
    if (g.rodada >= g.rodadas) abrirFinal(s, g, ctx);
    else {
      g.rodada++;
      abrirRodada(s, g, ctx, io);
    }
    return true;
  }
  return false;
}

/** Fecha sozinho quando dá: todos no ar terminaram a fase; todos no ar votaram no duelo. */
function conferir(s: RoomState, g: CamisetaGame, ctx: Ctx) {
  if (g.passo === 'desenhar' || g.passo === 'perguntar') {
    const at = ativos(s, g);
    if (at.length && at.every(id => g.prontos.includes(id))) fecharPasso(s, g, ctx);
    return;
  }
  if (g.passo === 'responder') {
    distribuirPerguntas(s, g, ctx);
    const at = ativos(s, g);
    if (at.length && at.every(id => respondeu(g, id))) fecharPasso(s, g, ctx);
    return;
  }
  if (g.passo === 'montar') {
    distribuir(s, g, ctx);
    const at = ativos(s, g);
    if (at.length && at.every(id => terminou(g, id))) fecharPasso(s, g, ctx);
    return;
  }
  const d = camDuelo(g);
  if (d && !d.w && eleitores(s).every(id => Object.hasOwn(d.votos, id))) apurar(s, g, d, ctx);
}

/**
 * Alguém entrou, voltou, caiu ou saiu: entra no placar; quem voltou pra responder sem ter recebido perguntas recebe,
 * quem voltou na montagem ganha a mistura dele; as perguntas e a mistura de quem saiu da sala somem (as perguntas que
 * ele fez continuam valendo); e a fase pode fechar (quem faltava caiu).
 */
export function camMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  const sala = new Set(s.players.map(p => p.id));
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
  }
  for (const id of Object.keys(g.maos)) if (!sala.has(id)) delete g.maos[id];
  for (const id of Object.keys(g.recebidas)) if (!sala.has(id)) delete g.recebidas[id];
  if (g.passo !== 'resultado' && g.passo !== 'fim') conferir(s, g, ctx);
}

// ---------- imagens (runtime do host) ----------

/** Pro runtime: o desenho que o jogador acabou de guardar (o último dele), pra guardar a imagem com a chave certa. */
export function camUltimoDesenho(s: RoomState, pid: string): string | null {
  const g = jogo(s);
  const d = g?.desenhos[g.desenhos.length - 1];
  return d && d.autor === pid ? d.id : null;
}

/**
 * Pro runtime: as imagens que o jogador precisa agora. Montando: as da mistura dele e as das camisetas que ele já
 * montou. No duelo: as duas camisetas e a próxima desafiante. No resultado: as camisetas da rodada. No fim: todas.
 */
export function camImagensPara(s: RoomState, pid: string): string[] {
  const g = jogo(s);
  if (!g) return [];
  const desenho = (id: string | undefined) => g.camisas.find(c => c.id === id)?.desenho;
  const da = (cs: readonly Camisa[]) => cs.map(c => c.desenho);
  let ks: (string | undefined)[] = [];
  if (g.passo === 'montar') ks = [...(g.maos[pid]?.desenhos ?? []), ...da(g.camisas.filter(c => c.rodada === g.rodada && c.montou === pid))];
  else if (g.passo === 'duelo' || g.passo === 'final') {
    const d = camDuelo(g);
    if (d) ks = [desenho(d.a), desenho(d.b), desenho(g.fila[g.proxima])];
  } else if (g.passo === 'resultado') ks = da(g.camisas.filter(c => c.rodada === g.rodada));
  else if (g.passo === 'fim') ks = da(g.camisas);
  return [...new Set(ks.filter((k): k is string => !!k))];
}

// ---------- visão ----------

export function camView(s: RoomState, g: CamisetaGame, pid: string, now: number): CamisetaView {
  const apelido = (id: string | null | undefined) => (id ? (s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?') : '');
  const desenhoDe = (id: string) => g.desenhos.find(x => x.id === id);
  const fraseDe = (id: string) => g.frases.find(x => x.id === id);
  const perguntaDe = (id: string | undefined) => (id ? g.perguntas.find(x => x.id === id) : undefined);
  const original = (id: string) => { const a = desenhoDe(id)?.alvo; return a ? { ...a } : null; };
  const camisa = (id: string, creditos: boolean, extra: Partial<CamisaView> = {}): CamisaView | null => {
    const c = g.camisas.find(x => x.id === id);
    if (!c) return null;
    const f = fraseDe(c.frase);
    const q = perguntaDe(f?.pergunta);
    return {
      id: c.id, desenho: c.desenho, frase: f?.texto ?? '', pergunta: q?.texto ?? '', original: original(c.desenho),
      cor: c.cor, pos: c.pos, minha: c.montou === pid,
      creditos: creditos
        ? { desenho: apelido(desenhoDe(c.desenho)?.autor), frase: apelido(f?.autor), pergunta: apelido(q?.autor), montou: apelido(c.montou) }
        : null,
      ...extra,
    };
  };
  const at = ativos(s, g);
  const criar = camCriando(g.passo);
  const terminaram = g.passo === 'montar' ? g.participantes.filter(id => terminou(g, id))
    : g.passo === 'responder' ? g.participantes.filter(id => respondeu(g, id))
      : criar ? [...g.prontos] : [];
  const relogio = criar && g.prazo > 0;
  const d = camDuelo(g);
  const el = d ? eleitores(s) : [];
  const votos = d ? Object.values(d.votos) : [];
  const quem = (i: 0 | 1) => (d ? Object.keys(d.votos).filter(id => d.votos[id] === i).map(apelido) : []);
  const m = g.passo === 'montar' && joga(g, pid) ? g.maos[pid] : undefined;
  const vitorias = (id: string) => g.duelos.filter(x => x.w === id).length;
  const sala = new Set(s.players.map(p => p.id));
  const ideias = (g.passo === 'desenhar' || g.passo === 'perguntar') && joga(g, pid) ? g.ideias[pid] : undefined;
  const copia = (xs: readonly CamIdeia[]) => xs.map(x => ({ ...x, alvo: x.alvo ? { ...x.alvo } : null }));
  return {
    mode: 'camiseta',
    rodadas: g.rodadas,
    rodada: g.rodada,
    passo: g.passo,
    tempo: tempoDa(g, g.passo),
    restante: relogio ? Math.max(0, g.prazo - now) : 0,
    relogio,
    encerrando: g.encerrando,
    participo: joga(g, pid),
    jogam: [...g.participantes],
    prontos: terminaram,
    total: at.length,
    feitos: at.filter(id => terminaram.includes(id)).length,
    ideias: ideias ? { desenho: copia(ideias.desenho), pergunta: copia(ideias.pergunta) } : null,
    meusDesenhos: naRodada(g.desenhos, g, pid).length,
    maxDesenhos: CAM_MAX_DESENHOS,
    // as minhas perguntas só enquanto pergunto; depois, cada um vê só as que recebeu pra responder
    minhasPerguntas: g.passo === 'perguntar' ? naRodada(g.perguntas, g, pid).map(p => p.texto) : [],
    maxPerguntas: CAM_MAX_PERGUNTAS,
    responder: g.passo === 'responder' && joga(g, pid)
      ? (g.recebidas[pid] ?? []).map(id => ({
          id,
          texto: perguntaDe(id)?.texto ?? '',
          resposta: g.frases.find(f => f.autor === pid && f.pergunta === id)?.texto ?? null,
        }))
      : null,
    mao: m && !terminou(g, pid)
      ? {
          desenhos: m.desenhos.map(id => ({ id, original: original(id) })),
          frases: m.frases.map(id => {
            const f = fraseDe(id);
            return { id, texto: f?.texto ?? '', pergunta: perguntaDe(f?.pergunta)?.texto ?? '' };
          }),
          trocas: m.trocas,
          maxTrocas: CAM_TROCAS,
          outra: haOutra(g, pid),
        }
      : null,
    porJogador: g.porJogador,
    minhas: g.camisas.filter(c => c.rodada === g.rodada && c.montou === pid).flatMap(c => camisa(c.id, false) ?? []),
    duelo: d
      ? {
          seq: d.seq,
          titulo: `${g.final ? 'Final · duelo' : 'Duelo'} ${g.duelos.length} de ${Math.max(1, g.fila.length - 1)}`,
          // na final os créditos já são conhecidos (apareceram no fim de cada rodada)
          camisas: [camisa(d.a, g.final) as CamisaView, camisa(d.b, g.final) as CamisaView],
          seguidas: g.seguidas[d.a] ?? 0,
          faltam: Math.max(0, g.fila.length - g.proxima),
          possoVotar: el.includes(pid),
          mine: Object.hasOwn(d.votos, pid) ? (d.votos[pid] as 0 | 1) : null,
          podem: el.length,
          votaram: el.filter(id => Object.hasOwn(d.votos, id)).length,
          resultado: d.w && d.como
            ? {
                w: d.w === d.a ? 0 : 1,
                votos: [votos.filter(v => v === 0).length, votos.filter(v => v === 1).length],
                como: d.como,
                giro: d.giro ? { ...d.giro, among: [...d.giro.among], age: now - d.giro.at } : null,
                quem: s.cfg.secret ? null : [quem(0), quem(1)],
              }
            : null,
        }
      : null,
    campeas: g.campeas.map(c => ({
      rodada: c.rodada,
      desafio: c.desafio ? camisa(c.desafio, true) : null,
      sequencia: c.sequencia ? camisa(c.sequencia, true) : null,
      seguidas: c.seguidas,
    })),
    galeria: g.passo === 'resultado'
      ? g.camisas.filter(c => c.rodada === g.rodada).flatMap(c => camisa(c.id, true, { vitorias: vitorias(c.id) }) ?? [])
      : g.passo === 'fim' ? g.camisas.flatMap(c => camisa(c.id, true) ?? []) : [],
    campea: g.passo === 'fim' && g.campea ? camisa(g.campea, true) : null,
    // quem está na sala, mais quem saiu com ponto; mais pontos primeiro (empate: ordem da sala)
    placar: Object.keys(g.placar)
      .filter(id => sala.has(id) || (g.placar[id] ?? 0) > 0)
      .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
      .sort((x, y) => y.pontos - x.pontos),
  };
}
