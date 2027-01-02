// Contrato do modo online: estado da sala (vive no host), ações, visão de cada jogador, mensagens e transporte.
import type { Cup, Entry, FranchiseKey, Item } from '../types';
import type { Rank, RankTop } from '../core/rank';
import type { CustomFranchise, CustomOp } from '../customs/types';
import type { Catalogo } from '../catalog/model';
import type { Pista } from '../adivinha/comparar';
import type { Submodo } from '../adivinha/grupos';
import type { AdvItem, EmojiMapa } from '../adivinha/pool';
import type { Skin, SkinsMapa } from '../adivinha/skins';
import type { OpQuadro } from './ops';
import type { Filtros } from '../filtros/facetas';
import type { CeuCfg, Dificuldade, EstadoBolinha, PistaCfg, ResultadoCorrida, Tamanho } from '../bolinhas/tipos';
import type { ArenaCfg, RitmoArena, TamanhoArena } from '../bolinhas/arena';
import type { NivelBriga } from '../bolinhas/brigoes';
import type { Foto } from '../bolinhas/rodada';
import type { QuadroRede } from '../futebol/quadro';
import type { Time } from '../futebol/tipos';
import type { FutebolAction, FutebolCfg, FutebolGame, FutebolView } from './futebol';

// ---------- configuração ----------
export type OnlineMode = 'duel' | 'trio' | 'quartet' | 'cup' | 'draft' | 'rank' | 'adivinha' | 'batizado' | 'desenho' | 'aovivo' | 'telefone' | 'partes' | 'camiseta' | 'galera' | 'times' | 'frank' | 'tunado' | 'corrida' | 'pilotos' | 'empurra' | 'futebol';
/**
 * Desenho: tema (o nome do sorteado), narração (um jogador descreve no chat), memória (a imagem some antes de desenhar),
 * e os que rodam como uma partida dentro do Desenho: ao vivo, telefone sem fio e monstro em partes
 */
export type TipoDesenho = 'tema' | 'narracao' | 'memoria' | 'aovivo' | 'telefone' | 'partes';

export interface OnlineConfig {
  mode: OnlineMode;
  /** voto secreto: o resultado mostra só a contagem (padrão: desligado) */
  secret: boolean;
  /** roleta nas rodadas: o host pode girar a roleta em vez de esperar a votação (padrão: desligado) */
  roulette: boolean;
  duel: [FranchiseKey, FranchiseKey];
  trio: [FranchiseKey, FranchiseKey, FranchiseKey];
  quartet: [FranchiseKey, FranchiseKey, FranchiseKey, FranchiseKey];
  /** `filtros` (em Campeonato, Draft, Ranking, Desenho e Top da galera): filtro por franquia (gerações, partes...); sem o campo = sem filtro */
  cup: { size: number; frs: FranchiseKey[]; even: boolean; mix: boolean; filtros?: Filtros };
  /** os jogadores podem adicionar imagens e mudar rótulos das franquias customizadas do host (padrão: desligado) */
  customEdit: boolean;
  /** Draft (etapa 6): franquias na ordem, opções por franquia e nº de rodadas */
  draft: { frs: FranchiseKey[]; x: number; rounds: number; filtros?: Filtros };
  /** Ranking às cegas: tamanho do top, franquias (na ordem dos tops separados) e se mistura tudo num top só */
  rank: { size: number; frs: FranchiseKey[]; mix: boolean; filtros?: Filtros };
  /**
   * Adivinha, vez de cada um: franquias (grupos da aba Adivinha), submodos, nº de rodadas e segundos por vez
   * (0 = sem limite). `grupo`, `submodo` e `recorte` são os primeiros de `grupos`, `submodos` e `recortes`: ficam
   * pra quem está numa versão anterior, que só conhecia um de cada.
   */
  adivinha: {
    grupo: string; submodo: Submodo; rodadas: number; tempo: number;
    /** recorte da franquia (gerações do Pokémon, partes do JoJo): valores ligados; sem o campo = todos */
    recorte?: string[];
    /** franquias que entram (cada rodada sorteia uma); sem o campo = só `grupo` */
    grupos?: string[];
    /** modos que entram (as rodadas alternam entre eles); sem o campo = só `submodo` */
    submodos?: Submodo[];
    /** recorte de cada franquia que tem um (id do grupo -> valores ligados) */
    recortes?: Record<string, string[]>;
  };
  /** Batizado: franquias de onde sai o bicho (misturadas), nº de rodadas e segundos pra escrever o nome (0 = sem limite) */
  batizado: { frs: FranchiseKey[]; rodadas: number; tempo: number };
  /**
   * Desenho: franquias do sorteio, tipos (cada rodada passa por todos, na ordem), rodadas, segundos pra desenhar
   * (0 = sem limite) e segundos que a imagem fica na tela na Memória
   */
  desenho: { frs: FranchiseKey[]; tipos: TipoDesenho[]; rodadas: number; tempo: number; olhar: number; filtros?: Filtros };
  /** Ao vivo: franquias, rodadas (cada um desenha uma vez por rodada), segundos por desenho e dicas (letras aparecem com o tempo) */
  aovivo: { frs: FranchiseKey[]; rodadas: number; tempo: number; dicas: boolean };
  /** Telefone sem fio: franquias e segundos pra desenhar e pra escrever (0 = sem limite) */
  telefone: { frs: FranchiseKey[]; tempoDesenho: number; tempoTexto: number };
  /** Monstro em partes: franquias, rodadas, segundos (0 = sem limite) e se cada um vê os outros desenhando ao vivo */
  partes: { frs: FranchiseKey[]; rodadas: number; tempo: number; aoVivo: boolean };
  /**
   * Camiseta: franquias das ideias (personagens sorteados pra inspirar desenhos e perguntas), rodadas e segundos de
   * cada fase (desenhar, perguntar, responder, montar; 0 = sem limite). Host de versão anterior não manda; o de antes
   * das perguntas manda `tempoFrase` no lugar de `tempoPergunta` e `tempoResposta` (camSettings converte).
   */
  camiseta: { frs: FranchiseKey[]; rodadas: number; tempoDesenho: number; tempoPergunta: number; tempoResposta: number; tempoMontar: number; filtros?: Filtros };
  /** Top da galera: franquias (na ordem das abas e dos rankings) e quantos personagens cada um escolhe por franquia */
  galera: { frs: FranchiseKey[]; x: number; filtros?: Filtros };
  /**
   * Time dos sonhos: franquias de onde dá pra escolher, os papéis do time (de 3 a 8, nomes curtos, sem repetir) e os
   * segundos pra montar (0 = sem limite). Host de versão anterior não manda.
   */
  times: { frs: FranchiseKey[]; papeis: string[]; tempo: number; filtros?: Filtros };
  /**
   * Frankenstein: franquias de onde saem as ofertas, os atributos da criatura (de 3 a 8, nomes curtos, sem repetir),
   * quantas opções cada um vê por atributo e os segundos pra montar e pra desenhar (0 = sem limite). Host de versão
   * anterior não manda.
   */
  frank: { frs: FranchiseKey[]; atributos: string[]; x: number; tempo: number; tempoDesenho: number; filtros?: Filtros };
  /**
   * Tunado: franquias de onde saem os personagens, quantas vezes cada um é o dono do tema e os segundos de cada fase
   * (tema, texto, escolher o personagem, desenhar; 0 = sem limite). Host de versão anterior não manda.
   */
  tunado: { frs: FranchiseKey[]; voltas: number; tempoTema: number; tempoTexto: number; tempoEscolher: number; tempoDesenho: number; filtros?: Filtros };
  /**
   * Corrida de bolinhas: franquias, quantos personagens cada um põe na pista, nº de corridas, a pista, o céu e os segundos
   * pra dar o palpite (0 = sem limite). Host de versão anterior não manda.
   */
  corrida: { frs: FranchiseKey[]; x: number; corridas: number; tamanho: Tamanho; dificuldade: Dificuldade; ceu: CeuCfg; tempoPalpite: number; filtros?: Filtros };
  /**
   * Pilote a bolinha: franquias, nº de corridas, a pista, o céu e se as bolinhas batem umas nas outras. Host de versão anterior
   * não manda.
   */
  pilotos: { frs: FranchiseKey[]; corridas: number; tamanho: Tamanho; dificuldade: Dificuldade; ceu: CeuCfg; batem: boolean; filtros?: Filtros };
  /**
   * Empurra-empurra: franquias, nº de rodadas, o tamanho da arena, a velocidade com que o chão cai, o céu e os adversários
   * do computador (quantos e o nível). Host de versão anterior não manda.
   */
  empurra: { frs: FranchiseKey[]; rodadas: number; tamanho: TamanhoArena; ritmo: RitmoArena; ceu: CeuCfg; cpus: number; nivel: NivelBriga; filtros?: Filtros };
  /** Futebol: as regras da partida e as franquias do sorteio (futebol.ts). Host de versão anterior não manda. */
  futebol: FutebolCfg;
}

// ---------- estado da sala (só no host) ----------
export interface Player {
  id: string;
  name: string;
  host: boolean;
  online: boolean;
}

/** Roleta: gira entre os itens `among` (índices de vote.items), começando em `start`, por `total` passos. */
export interface SpinPlan {
  id: number;
  among: number[];
  start: number;
  total: number;
  /** quando o host decidiu (ms, relógio do host) */
  at: number;
}

export interface VoteResult {
  /** votos por item */
  counts: number[];
  /** ids de quem votou em cada item */
  voters: string[][];
  /** índice (em vote.items) do vencedor */
  win: number;
  /** empatados, quando a votação empatou */
  tie: number[] | null;
  /** 'votos' = mais votado; 'empate' = roleta entre os empatados; 'roleta' = o host girou */
  how: 'votos' | 'empate' | 'roleta';
  spin: SpinPlan | null;
}

export interface Vote {
  seq: number;
  items: Entry[];
  /** texto no topo de cada carta (coroa "♛ 2 vitórias", "de Ana"...), '' se nada */
  extras: string[];
  /** id do jogador -> índice escolhido */
  ballots: Record<string, number>;
  result: VoteResult | null;
  /**
   * Ranking: vota-se a POSIÇÃO (0 = 1º lugar, até n-1) do personagem items[0], só entre as livres (`free`). Com `pos`,
   * os índices dos votos, da contagem (counts tem n posições), do vencedor, do empate e da roleta são posições.
   */
  pos?: { n: number; free: number[] };
}

/** Duelo, Trio e Quarteto online: rei do morro com 2, 3 ou 4 lados. */
export interface KingGame {
  mode: 'duel' | 'trio' | 'quartet';
  frs: FranchiseKey[];
  slots: Entry[];
  streak: number[];
}
export interface CupGame {
  mode: 'cup';
  cup: Cup;
}
/** Escolha secreta de um jogador numa rodada do Draft. */
export interface DraftTeam {
  /** escolha por franquia (índice = posição em frs); null = ainda não escolheu nesta passada */
  picks: (Entry | null)[];
  /** franquias (índices) que ainda faltam escolher nesta passada, na ordem */
  queue: number[];
  /** opções sorteadas pra cada franquia da passada atual */
  opts: Record<number, Entry[]>;
  /** passada (sobe a cada refação), pra ignorar escolha atrasada */
  att: number;
  /** o host seguiu sem este jogador nesta rodada */
  skipped: boolean;
}

/** Personagem classificado no Draft: quem escolheu, em qual rodada e franquia. */
export interface Qualified extends Entry {
  by: string;
  byName: string;
  round: number;
  fi: number;
}

export interface DraftGame {
  mode: 'draft';
  frs: FranchiseKey[];
  x: number;
  rounds: number;
  /** rodada atual (1..rounds) */
  round: number;
  /** pick = escolha secreta; reveal = revelação e votação por franquia; final = mata-mata; end = fim */
  step: 'pick' | 'reveal' | 'final' | 'end';
  /** times desta rodada, por id de jogador (quem entrou no meio da rodada fica sem time até a próxima) */
  teams: Record<string, DraftTeam>;
  /** ordem dos jogadores nesta rodada */
  order: string[];
  /** personagens já escolhidos em rodadas anteriores, por franquia: não aparecem mais */
  used: Record<FranchiseKey, string[]>;
  /** nesta rodada: personagens que repetiram, por índice de franquia (ficam fora das novas opções) */
  banned: Record<number, string[]>;
  /** quantas vezes cada franquia (índice) foi refeita nesta rodada */
  redos: Record<number, number>;
  /** franquias (índices) sendo refeitas agora por causa de repetição, ou null */
  redo: number[] | null;
  /** franquia (índice) em revelação */
  reveal: number;
  qualified: Qualified[];
  /** o que cada jogador escolheu em cada rodada (fica fixo quando a rodada sai da escolha) */
  history: { round: number; teams: { id: string; name: string; picks: Entry[] }[] }[];
  /** saco de sorteio de cada jogador, por franquia (as opções são independentes pra cada um) */
  bags: Record<string, Record<FranchiseKey, string[]>>;
  /** chaveamento da final (com "bye" quando o nº não é potência de 2) */
  final: Cup | null;
  champion: Qualified | null;
}

/** Ranking às cegas online: a fila inteira fica só no host; cada personagem vira uma votação da posição. */
export interface RankGame {
  mode: 'rank';
  rank: Rank;
}

/**
 * Top da galera: cada um escolhe até `x` personagens por franquia (em segredo); as escolhas de todos, sem repetir,
 * viram um ranking às cegas por franquia e os 3 primeiros de cada uma vão pro ranking final.
 */
export interface GaleraGame {
  mode: 'galera';
  /** nº deste jogo na sala: escolha atrasada de um jogo anterior não vale */
  jogo: number;
  frs: FranchiseKey[];
  x: number;
  /** escolher = montando as listas; ranking = um top por franquia; previa = os tops prontos, antes da final; fim = tudo pronto */
  passo: 'escolher' | 'ranking' | 'previa' | 'final' | 'fim';
  /** id do jogador -> franquia -> escolhidos, na ordem */
  escolhas: Record<string, Record<FranchiseKey, Entry[]>>;
  /** quem já terminou de escolher */
  prontos: string[];
  /** última escolha de cada um que não valeu porque o personagem não está na lista do host */
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  /** franquia -> [personagem, apelidos de quem escolheu] */
  autores: Record<FranchiseKey, [string, string[]][]>;
  /** um top por franquia (a partir de 'ranking') */
  rank: Rank | null;
  /** o top final (com uma franquia só, não tem) */
  final: Rank | null;
}

/** Um chute do Adivinha online, já com as pistas (Clássico). */
export interface AdivinhaChute {
  /** id de quem chutou */
  por: string;
  /** apelido de quem chutou (fica mesmo se a pessoa sair) */
  porNome: string;
  /** personagem chutado; null = o tempo acabou e a vez passou */
  alvo: Entry | null;
  /** pistas do Clássico (null nos outros submodos e no tempo esgotado) */
  pistas: Pista[] | null;
  certo: boolean;
}

/** Rodada já decidida: quem era, quem acertou (null = ninguém, o host revelou) e quantos chutes teve. */
export interface AdivinhaFeita {
  rodada: number;
  secreto: Entry;
  vencedor: string | null;
  chutes: number;
}

/**
 * Adivinha online, vez de cada um: o host sorteia o secreto (que nunca sai do host até a rodada acabar); os jogadores
 * chutam em ordem, um por vez, com tempo; quem acerta ganha a rodada.
 */
export interface AdivinhaGame {
  mode: 'adivinha';
  /** franquia e modo DA RODADA (com várias franquias ou modos na sala, mudam a cada rodada) */
  grupo: string;
  submodo: Submodo;
  /** tudo o que a sala escolheu */
  grupos: string[];
  submodos: Submodo[];
  recortes: Record<string, string[]>;
  rodadas: number;
  /** segundos por vez (0 = sem limite) */
  tempo: number;
  /** rodada atual (1..rodadas) */
  rodada: number;
  /** chute = rodada aberta; resultado = alguém acertou (ou o host revelou); fim = placar final */
  passo: 'chute' | 'resultado' | 'fim';
  /** ordem dos jogadores (quem entra no meio vai pro fim) */
  ordem: string[];
  /** id de quem chuta agora (null fora do passo 'chute') */
  vez: string | null;
  /** quando a vez acaba (ms, relógio do host) */
  prazo: number;
  secreto: AdvItem;
  /** Imagem: a skin sorteada do secreto, nas franquias que têm (null = arte padrão) */
  skin: Skin | null;
  /** de 0 a 1: ponto do zoom da Imagem (o mesmo pra todos) */
  foco: number;
  /** recorte da franquia da rodada (valores ligados; null = todos): vale pro sorteio, pro chute e pro autocompletar */
  recorte: string[] | null;
  chutes: AdivinhaChute[];
  /** secretos já sorteados (não repetem até acabar a lista) */
  usados: string[];
  /** pontos por id de jogador */
  placar: Record<string, number>;
  /** apelido de cada id (pro placar de quem saiu) */
  nomes: Record<string, string>;
  vencedor: string | null;
  historico: AdivinhaFeita[];
}

/** Um duelo do Batizado: dois nomes (pelos ids dos autores) e os votos de todos (inclusive dos autores). */
export interface BatDuelo {
  /** id da votação (pra ignorar voto atrasado) */
  seq: number;
  /** ids dos autores dos dois nomes */
  a: string;
  b: string;
  /** id do autor vencedor (null = votação aberta) */
  w: string | null;
  /** id de quem votou -> 0 (nome de a) ou 1 (nome de b) */
  votos: Record<string, 0 | 1>;
  /** como decidiu: mais votado; roleta no empate; roleta porque ninguém podia votar; roleta girada pelo host */
  como: 'votos' | 'empate' | 'sorteio' | 'roleta' | null;
  /** a roleta entre os dois nomes (0 = a, 1 = b), quando foi ela que decidiu */
  giro: SpinPlan | null;
}
/** Uma fase do mata-mata dos nomes. */
export interface BatEtapa {
  /** autores que entraram nesta fase, na ordem da chave */
  ids: string[];
  duelos: BatDuelo[];
  /** com número ímpar, o último passa direto pra próxima fase */
  folga: string | null;
}
/**
 * Batizado (só online): o host sorteia um bicho e todos veem a mesma imagem, sem o nome de verdade; cada um escreve o
 * nome que daria; os nomes se enfrentam num mata-mata anônimo, votado por todos (inclusive no próprio nome).
 */
export interface BatizadoGame {
  mode: 'batizado';
  frs: FranchiseKey[];
  rodadas: number;
  /** segundos pra escrever (0 = sem limite) */
  tempo: number;
  rodada: number;
  /** nomear = escrevendo; duelo = mata-mata; resultado = campeão da rodada; final = os campeões se enfrentam; fim = placar final */
  passo: 'nomear' | 'duelo' | 'resultado' | 'final' | 'fim';
  /**
   * Final dos campeões (depois da última rodada): os lados dos duelos (`etapas`) passam a ser rodadas (o nº, em texto),
   * cada uma com o bicho e o nome campeão dela, e não mais ids de autores.
   */
  grande: boolean;
  /** rodada (em texto) do campeão dos campeões; null = ainda não decidiu ou não teve final */
  campeaoFinal: string | null;
  bicho: Entry;
  /** quando acaba o tempo de escrever (ms, relógio do host; 0 = sem limite) */
  prazo: number;
  /** nome que cada jogador deu (id -> nome) */
  nomes: Record<string, string>;
  etapas: BatEtapa[];
  /** índice do duelo da vez na última etapa */
  atual: number;
  /** autor do nome campeão da rodada (null = ninguém deu nome) */
  campeao: string | null;
  /** pontos por id de jogador */
  placar: Record<string, number>;
  /** apelido de cada id (pro placar de quem saiu) */
  apelidos: Record<string, string>;
  /** campeão de cada rodada já terminada (nome '' = ninguém deu nome) */
  historico: { rodada: number; bicho: Entry; nome: string; autor: string | null }[];
}

/** Mensagem do chat do Desenho. */
export interface DesenhoMsg {
  n: number;
  de: string;
  nome: string;
  texto: string;
  /** do narrador da partida (na Narração) */
  narrador: boolean;
}
/**
 * Desenho (só online): todos desenham o personagem sorteado (pelo nome, pela narração de um jogador ou de memória) e
 * votam no melhor. Os desenhos em si (imagens) não ficam aqui: o runtime do host guarda à parte e manda uma vez só.
 */
export interface DesenhoGame {
  mode: 'desenho';
  /** nº do jogo na sala (o 1º, 2º... Desenho começado): entra no canal dos quadros a partir do 2º */
  jogo?: number;
  frs: FranchiseKey[];
  tipos: TipoDesenho[];
  rodadas: number;
  /** segundos pra desenhar (0 = sem limite) */
  tempo: number;
  /** Memória: segundos que a imagem fica na tela */
  olhar: number;
  /** partida atual (1..rodadas x tipos) */
  partida: number;
  tipo: TipoDesenho;
  /** sub = a partida é de Ao vivo, Telefone ou Monstro e corre em `sub` */
  passo: 'olhar' | 'desenhar' | 'votar' | 'resultado' | 'sub' | 'fim';
  /** a partida de Ao vivo, Telefone ou Monstro em andamento (as regras são as do modo; o placar é o do Desenho) */
  sub: AoVivoGame | TelefoneGame | PartesGame | null;
  alvo: Entry;
  /** Narração: quem descreve (não desenha) */
  narrador: string | null;
  /** ordem dos narradores (quem entra no meio vai pro fim) */
  ordem: string[];
  /** quem narrou por último (a próxima narração é do seguinte na ordem, pulando quem está fora do ar) */
  ultimoNarrador: string | null;
  /** quem joga a partida atual: a sala quando ela abriu (quem entra no meio assiste e joga a partir da próxima) */
  participantes?: string[];
  /** quando acaba o passo (ms, relógio do host; 0 = sem limite) */
  prazo: number;
  /** o host encerrou o desenho: os jogadores têm uns segundos pra mandar o que fizeram */
  encerrando: boolean;
  /** quantas vezes cada um mandou o desenho nesta partida (a imagem fica no runtime do host) */
  enviados: Record<string, number>;
  /** chave anônima de cada desenho (autor -> "q1", "q2"...), sorteada quando a votação abre; na ordem da tela */
  chaves: Record<string, string>;
  ordemQuadros: string[];
  /** eleitor -> chave votada */
  votos: Record<string, string>;
  /** chave vencedora (null = ninguém desenhou) e como decidiu */
  vencedor: string | null;
  como: 'votos' | 'empate' | 'unico' | 'nenhum' | null;
  /** roleta no empate (índices em ordemQuadros) */
  giro: SpinPlan | null;
  placar: Record<string, number>;
  apelidos: Record<string, string>;
  chat: DesenhoMsg[];
  /** próximo número de mensagem */
  nChat: number;
  historico: { partida: number; tipo: TipoDesenho; alvo: Entry; autor: string | null; chave: string | null }[];
  /** Tema, Narração e Memória: personagens trocados nesta partida (até TROCAS_MAX) */
  trocas: number;
  /** Tema e Memória: quem pediu outro personagem (troca quando mais da metade dos no ar pede) */
  pedidos: string[];
}

/** Mensagem do Ao vivo: chute errado, acerto, "quase" (só pra quem chutou) ou conversa de quem já sabe. */
export interface AoVivoMsg {
  n: number;
  de: string;
  nome: string;
  texto: string;
  tipo: 'chute' | 'acerto' | 'quase' | 'sabe' | 'chat';
}
/** Ao vivo: um desenha o personagem sorteado (os traços chegam ao vivo pra todos) e os outros chutam o nome. */
export interface AoVivoGame {
  mode: 'aovivo';
  frs: FranchiseKey[];
  rodadas: number;
  tempo: number;
  dicas: boolean;
  /** volta atual (1..rodadas): em cada uma, cada jogador desenha uma vez */
  rodada: number;
  /** turno (conta de 1 em diante): nomeia o quadro ao vivo */
  turno: number;
  /** prefixo dos canais dos quadros ('' sozinho; "d3-" dentro da partida 3 do Desenho, pra não misturar quadros) */
  base: string;
  ordem: string[];
  /** posição do desenhista da vez em `ordem` */
  vez: number;
  /** quem joga a vez: a sala quando ela começou (quem entra no meio assiste e chuta a partir da próxima) */
  participantes?: string[];
  desenhista: string;
  alvo: Entry;
  /** desenhar = valendo; revelar = mostra quem era (alguns segundos); fim = placar */
  passo: 'desenhar' | 'revelar' | 'fim';
  inicio: number;
  prazo: number;
  /** ordem das letras que a dica vai revelando (índices no nome) */
  letras: number[];
  acertos: { id: string; pontos: number }[];
  msgs: AoVivoMsg[];
  nMsg: number;
  placar: Record<string, number>;
  apelidos: Record<string, string>;
  historico: { turno: number; desenhista: string; alvo: Entry; acertos: number }[];
  /** personagens trocados pelo desenhista nesta vez (até TROCAS_MAX); entra no canal do quadro */
  trocas: number;
}
/** Um passo de uma corrente do Telefone sem fio: um desenho (a imagem fica no runtime do host) ou um texto. */
export interface TelItem {
  autor: string;
  tipo: 'desenho' | 'texto';
  texto: string;
  enviado: boolean;
}
/** Telefone sem fio: cada corrente começa num personagem; desenha, descreve, desenha, descreve... e no fim mostra tudo. */
export interface TelefoneGame {
  mode: 'telefone';
  frs: FranchiseKey[];
  tempoDesenho: number;
  tempoTexto: number;
  /** quem joga (fixo desde o começo); a corrente c, na etapa k, é de jogadores[(c + k) % n] */
  jogadores: string[];
  passo: 'jogando' | 'mostrar' | 'fim';
  etapa: number;
  prazo: number;
  encerrando: boolean;
  /** `trocas`: personagens trocados pelo dono da corrente na etapa 0 (até TROCAS_MAX) */
  cadeias: { alvo: Entry; itens: TelItem[]; trocas: number }[];
  /** na apresentação: corrente e passo já mostrados */
  mostra: { cadeia: number; item: number };
  apelidos: Record<string, string>;
  /** "partida" das imagens na loja de cada aparelho (0 sozinho; o nº da partida dentro do Desenho) */
  lote: number;
}
/** Monstro em partes: a imagem dividida em áreas, uma por jogador, num quadro compartilhado. */
export interface PartesGame {
  mode: 'partes';
  frs: FranchiseKey[];
  rodadas: number;
  tempo: number;
  aoVivo: boolean;
  rodada: number;
  passo: 'desenhar' | 'revelar' | 'fim';
  alvo: Entry;
  /** área (frações da folha) de cada jogador desta rodada */
  areas: Record<string, { x: number; y: number; w: number; h: number }>;
  prazo: number;
  encerrando: boolean;
  prontos: Record<string, boolean>;
  apelidos: Record<string, string>;
  historico: { rodada: number; alvo: Entry }[];
  /** prefixo dos canais dos quadros ('' sozinho; "d3-" dentro do Desenho) */
  base: string;
  /** personagens trocados nesta rodada (até TROCAS_MAX); entra no canal do quadro */
  trocas: number;
  /** quem pediu outro personagem (troca quando mais da metade dos que desenham, no ar, pede) */
  pedidos: string[];
}

/** Camiseta: um desenho guardado (a imagem fica no runtime do host, pela chave `id`). */
export interface CamDesenho {
  /** "d1", "d2"... (também a chave da imagem) */
  id: string;
  autor: string;
  rodada: number;
  /** o original: o personagem da ideia que estava na tela quando foi guardado (null = sem ideia) */
  alvo: Entry | null;
}
/** Camiseta: uma pergunta pros outros responderem. */
export interface CamPergunta {
  /** "p1", "p2"... */
  id: string;
  autor: string;
  texto: string;
  rodada: number;
}
/** Camiseta: uma resposta, a frase pra estampar. */
export interface CamFrase {
  /** "f1", "f2"... */
  id: string;
  /** quem respondeu */
  autor: string;
  texto: string;
  rodada: number;
  /** a pergunta que ela responde (id) */
  pergunta: string;
}
/** Uma camiseta montada: um desenho e uma resposta (de outros, quando deu), a cor e onde vai a frase. */
export interface Camisa {
  /** "c1", "c2"... */
  id: string;
  rodada: number;
  montou: string;
  desenho: string;
  frase: string;
  cor: string;
  pos: 'cima' | 'baixo';
}
/** A mistura que um jogador recebeu pra montar a camiseta da vez (ids de desenhos e respostas) e quantas vezes pediu outra. */
export interface CamMao {
  desenhos: string[];
  frases: string[];
  trocas: number;
}
/** Uma ideia pra inspirar (o desenho e a pergunta são livres): o personagem sorteado, quando tem, e o texto. */
export interface CamIdeia {
  alvo: Entry | null;
  texto: string;
}
/** Um duelo de camisetas: `a` defende (venceu o anterior), `b` desafia. Votos: 0 = a, 1 = b. */
export interface CamDuelo {
  seq: number;
  a: string;
  b: string;
  w: string | null;
  votos: Record<string, 0 | 1>;
  como: 'votos' | 'empate' | 'sorteio' | 'roleta' | null;
  giro: SpinPlan | null;
}
/**
 * Camiseta (só online): cada rodada tem desenhar (quantos quiser), perguntar (de 1 a 3 perguntas), responder (as
 * perguntas sorteadas dos outros; as respostas são as frases), montar (cada um recebe uma mistura dos desenhos e
 * respostas dos outros e estampa camisetas) e o desafio: a camiseta que vence fica e enfrenta a próxima. Campeãs da
 * rodada: a última de pé e a de mais vitórias seguidas. Depois da última rodada, as campeãs fazem a final, no mesmo
 * formato. As imagens dos desenhos não ficam aqui (o runtime do host guarda à parte).
 */
export interface CamisetaGame {
  mode: 'camiseta';
  frs: FranchiseKey[];
  rodadas: number;
  tempoDesenho: number;
  tempoPergunta: number;
  tempoResposta: number;
  tempoMontar: number;
  rodada: number;
  passo: 'desenhar' | 'perguntar' | 'responder' | 'montar' | 'duelo' | 'resultado' | 'final' | 'fim';
  /** quando acaba a fase (ms, relógio do host; 0 = sem limite) */
  prazo: number;
  encerrando: boolean;
  /** quem joga a rodada: a sala quando ela abriu (quem entra no meio assiste e joga a partir da próxima rodada) */
  participantes: string[];
  /** quem disse "terminei" na fase de desenhar, de perguntar ou de responder */
  prontos: string[];
  /** ideias de cada participante nesta rodada (só ele vê as dele) */
  ideias: Record<string, { desenho: CamIdeia[]; pergunta: CamIdeia[] }>;
  /** tudo o que já foi desenhado, perguntado e respondido no jogo (o que não foi estampado volta na rodada seguinte) */
  desenhos: CamDesenho[];
  perguntas: CamPergunta[];
  /** na fase de responder: as perguntas (ids) que cada um recebeu, na ordem da tela (sem a chave = ainda não recebeu) */
  recebidas: Record<string, string[]>;
  /** as respostas: as frases das camisetas */
  frases: CamFrase[];
  /** ids de desenhos e respostas já estampados (não voltam) */
  usados: string[];
  nDesenho: number;
  nPergunta: number;
  nFrase: number;
  nCamisa: number;
  /** a mistura de cada um na montagem (vazia = terminou ou acabou o que montar) */
  maos: Record<string, CamMao>;
  /** camisetas montadas por cada um nesta rodada */
  feitas: Record<string, number>;
  /** quantas camisetas cada um monta nesta rodada (2 com pouca gente) */
  porJogador: number;
  camisas: Camisa[];
  /** final: o desafio é entre as campeãs das rodadas */
  final: boolean;
  /** ordem do desafio (ids das camisetas) e a posição do próximo desafiante */
  fila: string[];
  proxima: number;
  duelos: CamDuelo[];
  /** vitórias seguidas de cada camiseta no desafio da vez */
  seguidas: Record<string, number>;
  /** a maior sequência do desafio (a primeira a chegar nela fica) */
  recorde: { id: string; n: number } | null;
  /** campeãs de cada rodada: a última de pé e a de mais vitórias seguidas (null quando é a mesma) */
  campeas: { rodada: number; desafio: string | null; sequencia: string | null; seguidas: number }[];
  /** a campeã da final (null = ainda não ou nenhuma) */
  campea: string | null;
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

/**
 * Mata-mata de fichas (os times do Time dos sonhos; serve pra qualquer modo em que cada um monta uma ficha), regras em
 * chave.ts: um duelo entre duas fichas (pelos ids dos donos) e os votos de todos no ar (inclusive dos donos).
 */
export interface ChaveDuelo {
  /** id da votação (pra ignorar voto atrasado) */
  seq: number;
  a: string;
  b: string;
  /** dono da ficha vencedora (null = votação aberta) */
  w: string | null;
  /** id de quem votou -> 0 (ficha de a) ou 1 (ficha de b) */
  votos: Record<string, 0 | 1>;
  /** mais votada; roleta no empate; roleta porque ninguém podia votar; roleta do host; W.O. (o dono da outra saiu da sala) */
  como: 'votos' | 'empate' | 'sorteio' | 'roleta' | 'wo' | null;
  giro: SpinPlan | null;
}
/** Uma fase do mata-mata. */
export interface ChaveEtapa {
  /** donos das fichas desta fase, na ordem da chave */
  ids: string[];
  duelos: ChaveDuelo[];
  /** com número ímpar, uma passa direto pra próxima fase (nunca a mesma duas vezes seguidas) */
  folga: string | null;
}
/** O mata-mata inteiro (chave.ts). */
export interface MataMata {
  etapas: ChaveEtapa[];
  /** índice do duelo da vez na última etapa */
  atual: number;
  /** dono da ficha campeã (null = ainda não decidiu, ou ninguém) */
  campeao: string | null;
  /** acabou (com ou sem campeão) */
  fim: boolean;
}

/** Time dos sonhos: o time de um jogador. */
export interface TimTime {
  /** personagem de cada papel (índice = papel); null = vazio */
  slots: (Entry | null)[];
  /** nome que o dono deu ('' = o padrão) */
  nome: string;
  /** nome padrão, sorteado no começo (não diz de quem é o time) */
  padrao: string;
  /** papéis que o site completou com um sorteio quando a fase de montar fechou */
  sorteados: number[];
}
/**
 * Time dos sonhos (só online): cada um monta, em segredo, um time com um personagem por papel (líder, braço direito...),
 * escolhido livremente nas franquias da sala; depois os times se enfrentam num mata-mata anônimo, votado por todos.
 */
export interface TimesGame {
  mode: 'times';
  /** nº deste jogo na sala: escolha atrasada de um jogo anterior não vale */
  jogo: number;
  frs: FranchiseKey[];
  papeis: string[];
  /** segundos pra montar (0 = sem limite) */
  tempo: number;
  /** montar = cada um monta o seu; duelo = mata-mata; fim = campeão, chave e galeria */
  passo: 'montar' | 'duelo' | 'fim';
  /** quando acaba o tempo de montar (ms, relógio do host; 0 = sem limite) */
  prazo: number;
  /** quem monta time nesta partida: a sala quando ela começou (quem entra depois assiste e vota) */
  participantes: string[];
  /** id do dono -> time */
  times: Record<string, TimTime>;
  /** quem já confirmou o time */
  prontos: string[];
  /** última escolha de cada um que não valeu porque o personagem não está na lista do host */
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  /** quem ficou de fora da chave por não escolher nenhum personagem (ids) */
  semTime: string[];
  /** o mata-mata dos times (a partir do 'duelo') */
  chave: MataMata;
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

/** Frankenstein: a criatura de um jogador. */
export interface FrkCriatura {
  /** as opções de cada atributo (índice = atributo), sorteadas só pra este jogador; um personagem não aparece em dois */
  ofertas: Entry[][];
  /** a opção escolhida em cada atributo (índice dentro das ofertas dele); null = ainda não escolheu */
  escolhas: (number | null)[];
  /** nome que o dono deu ('' = o padrão) */
  nome: string;
  /** nome padrão, sorteado no começo (não diz de quem é a criatura) */
  padrao: string;
  /** atributos que o site completou com um sorteio entre as ofertas quando a fase de montar fechou */
  sorteados: number[];
  /** chave anônima do desenho ("c1", "c2"... em ordem sorteada: não diz de quem é) */
  chave: string;
  /** quantas versões do desenho o dono mandou (0 = nenhuma; a imagem fica com o runtime do host) */
  desenhos: number;
}
/**
 * Frankenstein (só online): cada um monta, em segredo, uma criatura com um personagem por atributo (força, velocidade,
 * poder...), escolhido entre opções sorteadas só pra ele; dá um nome, desenha a criatura e as criaturas se enfrentam
 * num mata-mata anônimo (chave.ts), votado por todos.
 */
export interface FrankGame {
  mode: 'frank';
  /** nº deste jogo na sala: ação atrasada de um jogo anterior não vale */
  jogo: number;
  frs: FranchiseKey[];
  atributos: string[];
  /** opções por atributo */
  x: number;
  /** segundos pra montar e pra desenhar (0 = sem limite) */
  tempo: number;
  tempoDesenho: number;
  /** montar = cada um escolhe e dá nome; desenhar = cada um desenha a sua; duelo = mata-mata; fim = campeã e galeria */
  passo: 'montar' | 'desenhar' | 'duelo' | 'fim';
  /** quando acaba o tempo da fase (ms, relógio do host; 0 = sem limite). Desenhando, tem uma folga depois. */
  prazo: number;
  /** o host encerrou o desenho: todo mundo tem uns segundos pra mandar o que fez */
  encerrando: boolean;
  /** quem monta criatura nesta partida: a sala quando ela começou (quem entra depois assiste e vota) */
  participantes: string[];
  /** id do dono -> criatura */
  criaturas: Record<string, FrkCriatura>;
  /** quem já confirmou a criatura (na fase de montar) */
  prontos: string[];
  /** quem ficou de fora da chave por não escolher nenhum atributo (ids) */
  semCriatura: string[];
  /** o mata-mata das criaturas (a partir do 'duelo') */
  chave: MataMata;
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

/** Tunado: um trabalho da rodada (um texto, o personagem que combina com ele e o desenho por cima). */
export interface TunPeca {
  /** chave anônima ("r1p3": rodada e posição sorteada; não diz de quem é) */
  chave: string;
  texto: string;
  /** quem escreveu o texto (id) */
  autorTexto: string;
  personagem: Entry | null;
  /** quem escolhe (ou escolheu) o personagem; null antes de distribuir */
  escolheu: string | null;
  /** o site sorteou o personagem (quem escolhia não escolheu a tempo) */
  sorteado: boolean;
  /** quem desenha (id); null antes de distribuir, ou se ele foi removido da sala */
  desenhista: string | null;
  /** quantas versões do desenho ele mandou (0 = nenhuma; a imagem fica com o runtime do host) */
  desenhos: number;
}
/** O tema de uma rodada do Tunado. */
export interface TunTema {
  titulo: string;
  /** o que o dono pediu pra escreverem ('' = nada em especial) */
  pedido: string;
  /** franquia dos personagens da rodada; null = qualquer uma das marcadas */
  fr: FranchiseKey | null;
  /** o site sorteou o tema (o dono não escreveu a tempo) */
  sorteado: boolean;
}
export interface TunRodada {
  /** dono do tema (id) */
  dono: string;
  tema: TunTema | null;
  pecas: TunPeca[];
  /** chave do trabalho vencedor */
  vencedor: string | null;
}
/**
 * Tunado (só online): o dono da vez dá o tema; todos escrevem um texto; cada um escolhe um personagem pro texto de
 * outro; cada um desenha por cima do personagem com o texto de outros; todos votam. As regras ficam em tunado.ts.
 */
export interface TunadoGame {
  mode: 'tunado';
  /** nº deste jogo na sala: ação atrasada de um jogo anterior não vale */
  jogo: number;
  frs: FranchiseKey[];
  /** quantas vezes cada um é o dono do tema */
  voltas: number;
  /** segundos de cada fase (0 = sem limite) */
  tempos: { tema: number; texto: number; escolher: number; desenhar: number };
  passo: 'tema' | 'texto' | 'escolher' | 'desenhar' | 'votar' | 'resultado' | 'fim';
  /** quando acaba o tempo da fase (ms, relógio do host; 0 = sem limite). Desenhando, tem uma folga depois. */
  prazo: number;
  /** o host encerrou o desenho: todo mundo tem uns segundos pra mandar o que fez */
  encerrando: boolean;
  /** ordem sorteada dos donos (quem entra no meio vai pro fim) e quantas vezes cada um já foi */
  ordem: string[];
  vezes: Record<string, number>;
  /** a rodada da vez é a última */
  rodadas: TunRodada[];
  /** id -> o texto da rodada (na fase de texto) */
  textos: Record<string, string>;
  /** id -> escolha que não valeu (o personagem não está na lista do host) */
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  /** a votação (e o resultado) de agora é a final, entre os vencedores das rodadas */
  final: boolean;
  /** nº da votação, os trabalhos que concorrem (chaves, na ordem da tela) e id -> chave votada */
  seq: number;
  urna: string[];
  votos: Record<string, string>;
  vencedor: string | null;
  /** votos = mais votado; empate = roleta; unico = só tinha um; nenhum = ninguém escreveu nada */
  como: 'votos' | 'empate' | 'unico' | 'nenhum' | null;
  giro: SpinPlan | null;
  /** o trabalho campeão do jogo (na final, ou o da única rodada com vencedor) */
  campea: string | null;
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

/** Os três palpites (1º, 2º e 3º), pelo índice da bolinha na corrida. */
export type CorPalpite = [number, number, number];
/** Uma bolinha da corrida automática: o personagem e quem escolheu (ids; vazio = convidado, sorteado pelo site). */
export interface CorBolinha {
  e: Entry;
  donos: string[];
}
/**
 * Corrida de bolinhas (só online): cada um escolhe personagens, que viram bolinhas e correm sozinhas numa pista gerada;
 * antes de cada corrida, todos palpitam quem chega em 1º, 2º e 3º. As regras ficam em corrida.ts.
 */
export interface CorridaGame {
  mode: 'corrida';
  /** nº deste jogo na sala: ação atrasada de um jogo anterior não vale */
  jogo: number;
  frs: FranchiseKey[];
  /** quantos cada um pode escolher agora (cai quando a sala é grande demais pro limite de bolinhas) e o da configuração */
  x: number;
  xCfg: number;
  corridas: number;
  tamanho: Tamanho;
  dificuldade: Dificuldade;
  tempoPalpite: number;
  passo: 'escolher' | 'palpite' | 'correr' | 'resultado' | 'fim';
  /** id -> escolhidos, na ordem */
  escolhas: Record<string, Entry[]>;
  prontos: string[];
  /** id -> escolha que não valeu (o personagem não está na lista do host) */
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  /** na ordem dos índices da corrida da vez (embaralhada a cada corrida); vazio até a fase de escolher fechar */
  bolinhas: CorBolinha[];
  /** corrida da vez (1 a corridas) */
  corrida: number;
  pista: PistaCfg | null;
  /** quando acaba o tempo do palpite (ms, relógio do host; 0 = sem limite) */
  prazo: number;
  palpites: Record<string, CorPalpite>;
  /** a semente da corrida e o resultado só existem depois da largada, e o resultado só sai do host quando ela acaba */
  semente: number;
  /** a largada (ms, relógio do host; no futuro durante a contagem) */
  inicio: number;
  resultado: ResultadoCorrida | null;
  /** pontos de cada palpite da corrida da vez */
  ganhos: Record<string, number>;
  historico: { corrida: number; podio: Entry[] }[];
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

/** Uma linha da classificação da corrida pilotada; `ms` null = não chegou. */
export interface PilChegada {
  id: string;
  ms: number | null;
  /** metros andados, de quem não chegou */
  progresso: number;
  pontos: number;
}
/**
 * Pilote a bolinha (só online): cada um corre com um personagem, controlando a própria bolinha no próprio aparelho. As
 * posições passam pelo runtime do host, fora deste estado; aqui ficam as chegadas. As regras ficam em pilotos.ts.
 */
export interface PilotosGame {
  mode: 'pilotos';
  jogo: number;
  frs: FranchiseKey[];
  corridas: number;
  tamanho: Tamanho;
  dificuldade: Dificuldade;
  batem: boolean;
  passo: 'escolher' | 'correr' | 'resultado' | 'fim';
  escolhas: Record<string, Entry>;
  /** quem ficou com um personagem sorteado (não escolheu a tempo) */
  sorteados: string[];
  prontos: string[];
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  /** nº da cor de cada um (não muda durante o jogo) */
  cores: Record<string, number>;
  corrida: number;
  pista: PistaCfg | null;
  comprimento: number;
  /** quem corre esta corrida: quem estava no ar na largada; e com quem (trocar depois só vale na próxima) */
  pilotos: string[];
  corredores: Record<string, Entry>;
  /** a largada (ms, relógio do host; no futuro durante a contagem) */
  inicio: number;
  /** o menor tempo que dá pra acreditar (ms) */
  minimo: number;
  /** quando a corrida acaba de qualquer jeito, e quando ela fecha porque alguém já chegou (0 = ninguém chegou) */
  limite: number;
  prazo: number;
  /** id -> ms desde a largada */
  chegadas: Record<string, number>;
  /** a classificação (no resultado) */
  classificacao: PilChegada[];
  historico: { corrida: number; podio: { nome: string; e: Entry; ms: number }[] }[];
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

/** Uma linha da classificação de uma rodada do Empurra-empurra; `ms` null = ficou de pé. */
export interface EmpLugar {
  id: string;
  /** 1 = venceu; quem cai junto divide o lugar */
  lugar: number;
  ms: number | null;
  pontos: number;
  /** quantos caíram por causa de um empurrão dele */
  derrubou: number;
}
/**
 * Empurra-empurra: cada um é uma bolinha numa arena que cai aos pedaços, e o último de pé vence a rodada. A física roda no
 * aparelho do host, fora deste estado (empurra-mesa.ts); aqui ficam só as quedas. As regras ficam em empurra.ts.
 */
export interface EmpurraGame {
  mode: 'empurra';
  jogo: number;
  frs: FranchiseKey[];
  rodadas: number;
  tamanho: TamanhoArena;
  ritmo: RitmoArena;
  cpus: number;
  nivel: NivelBriga;
  passo: 'escolher' | 'jogar' | 'resultado' | 'fim';
  escolhas: Record<string, Entry>;
  sorteados: string[];
  prontos: string[];
  recusas: Record<string, { fr: FranchiseKey; nome: string }>;
  cores: Record<string, number>;
  /** os do computador que já entraram ("cpu1"...), com o personagem de cada um */
  bots: { id: string; e: Entry }[];
  rodada: number;
  arena: ArenaCfg | null;
  /** quem joga esta rodada, na ordem das bolinhas (embaralhada a cada uma), e com quem */
  participantes: string[];
  corredores: Record<string, Entry>;
  /** a largada (ms, relógio do host; no futuro durante a contagem) */
  inicio: number;
  /** id -> quando caiu (ms desde a largada) e quem empurrou */
  quedas: Record<string, { ms: number; por: string | null }>;
  /** sobrou um (ou nenhum): quando o resultado abre (0 = ainda não) */
  prazo: number;
  classificacao: EmpLugar[];
  historico: { rodada: number; vencedores: { nome: string; e: Entry }[] }[];
  placar: Record<string, number>;
  apelidos: Record<string, string>;
}

export type Game = KingGame | CupGame | DraftGame | RankGame | AdivinhaGame | BatizadoGame | DesenhoGame | AoVivoGame | TelefoneGame | PartesGame | CamisetaGame | GaleraGame | TimesGame | FrankGame | TunadoGame | CorridaGame | PilotosGame | EmpurraGame | FutebolGame;

export interface RoomState {
  code: string;
  hostId: string;
  players: Player[];
  cfg: OnlineConfig;
  phase: 'lobby' | 'play';
  game: Game | null;
  vote: Vote | null;
  /** saco de sorteio da sala (memória do host; não mexe no pdx-bags) */
  bags: Record<string, string[]>;
  /** contador de votações e roletas */
  nextSeq: number;
  /** aviso pra todos (ex.: "Lista de JoJo ainda não carregou") */
  notice: string;
  /** jogos de Desenho já começados nesta sala (o nº do jogo vai no canal dos quadros) */
  jogos?: number;
}

export type Action =
  /** entrou ou voltou (o id já vem resolvido por canJoin) */
  | { type: 'join'; id: string; name: string }
  /** conexão abriu ou caiu */
  | { type: 'online'; id: string; online: boolean }
  /** saiu por conta própria */
  | { type: 'leave'; id: string }
  /** o host removeu */
  | { type: 'kick'; id: string }
  /** o host mudou a configuração (só no lobby) */
  | { type: 'config'; patch: Partial<OnlineConfig> }
  | { type: 'start' }
  /** encerra a partida e volta ao lobby */
  | { type: 'lobby' }
  | { type: 'vote'; id: string; seq: number; idx: number }
  /** o host encerra a votação com os votos que já tem */
  | { type: 'close' }
  /** o host gira a roleta (só com cfg.roulette) */
  | { type: 'spin' }
  /** o host avança depois do resultado */
  | { type: 'next' }
  /** Draft: escolha secreta (idx nas opções da franquia da vez) */
  | { type: 'pick'; id: string; round: number; att: number; idx: number }
  /** Draft: o host segue sem quem ainda não terminou de escolher; Adivinha: o host revela o secreto e fecha a rodada */
  | { type: 'skip' }
  /** Adivinha: chute de quem está na vez (nome exato do personagem) */
  | { type: 'chute'; id: string; rodada: number; nome: string }
  /** Adivinha: o relógio do host avisa que o tempo da vez pode ter acabado; Batizado: que o tempo de escrever acabou */
  | { type: 'tempo' }
  /** Batizado: o nome que o jogador deu pro bicho da rodada */
  | { type: 'nome'; id: string; rodada: number; nome: string }
  /**
   * Desenho: o jogador mandou o desenho da partida (a imagem fica com o runtime do host). `troca`: quantas trocas de
   * personagem a tela dele tinha visto (desenho de antes da troca não vale; sem o campo, vale)
   */
  | { type: 'desenho'; id: string; partida: number; troca?: number }
  /** Desenho: voto num desenho (pela chave anônima) */
  | { type: 'votoDesenho'; id: string; partida: number; chave: string }
  /** Desenho: mensagem no chat */
  | { type: 'chat'; id: string; texto: string }
  /** Ao vivo: chute (ou conversa) */
  | { type: 'palpite'; id: string; turno: number; texto: string }
  /** Telefone: o texto do passo (ou "mandei o desenho", com texto ''); `troca` como no 'desenho' (só na etapa 0) */
  | { type: 'telefone'; id: string; etapa: number; texto: string; desenho: boolean; troca?: number }
  /** Monstro em partes: terminei a minha parte (ou voltei a mexer) */
  | { type: 'pronto'; id: string; rodada: number; pronto: boolean }
  /**
   * Desenho e os tipos dele: trocar o personagem (Narração, Ao vivo, Telefone: quem pode troca na hora) ou pedir outro
   * (`pedir`; false desiste do pedido) na votação (Tema, Memória, Monstro). `vez` = nº da partida (Tema, Narração,
   * Memória), do turno (Ao vivo), da etapa (Telefone) ou da rodada (Monstro); `troca` = quantas trocas a tela viu.
   */
  | { type: 'trocar'; id: string; vez: number; troca: number; pedir: boolean }
  /**
   * Camiseta: guardei um desenho (a imagem fica com o runtime do host); `ideia` = índice da ideia que estava na tela
   * (o personagem dela fica com o desenho; sem o campo, o desenho fica sem original)
   */
  | { type: 'camDesenho'; id: string; rodada: number; ideia?: number | null }
  /** Camiseta: escrevi uma pergunta pros outros responderem */
  | { type: 'camPergunta'; id: string; rodada: number; texto: string }
  /** Camiseta: respondi uma das perguntas que recebi (a resposta é a frase da camiseta) */
  | { type: 'camResposta'; id: string; rodada: number; pergunta: string; texto: string }
  /** Camiseta: terminei (ou voltei a mexer) na fase de desenhar, de perguntar ou de responder */
  | { type: 'camPronto'; id: string; rodada: number; passo: 'desenhar' | 'perguntar' | 'responder'; pronto: boolean }
  /** Camiseta: outra mistura; `troca` = quantas eu já tinha pedido (clique repetido não troca duas vezes) */
  | { type: 'camMistura'; id: string; rodada: number; troca: number }
  /** Camiseta: estampei uma camiseta com um desenho e uma frase da minha mistura */
  | { type: 'camMontar'; id: string; rodada: number; desenho: string; frase: string; cor: string; pos: 'cima' | 'baixo' }
  /** Top da galera: marquei (ou desmarquei) um personagem */
  | { type: 'galEscolher'; id: string; jogo: number; fr: FranchiseKey; nome: string; on: boolean }
  /** Top da galera: terminei de escolher (ou voltei a mexer) */
  | { type: 'galPronto'; id: string; jogo: number; pronto: boolean }
  /** Time dos sonhos: pus um personagem num papel do meu time (`nome` '' = esvaziar o papel) */
  | { type: 'timEscolher'; id: string; jogo: number; papel: number; fr: FranchiseKey; nome: string }
  /** Time dos sonhos: o nome do meu time ('' = o padrão) */
  | { type: 'timNome'; id: string; jogo: number; nome: string }
  /** Time dos sonhos: confirmei o time (ou voltei a mexer) */
  | { type: 'timPronto'; id: string; jogo: number; pronto: boolean }
  /** Frankenstein: escolhi uma das minhas opções de um atributo */
  | { type: 'frkEscolher'; id: string; jogo: number; atributo: number; opcao: number }
  /** Frankenstein: o nome da minha criatura ('' = o padrão) */
  | { type: 'frkNome'; id: string; jogo: number; nome: string }
  /** Frankenstein: confirmei a criatura (ou voltei a mexer) */
  | { type: 'frkPronto'; id: string; jogo: number; pronto: boolean }
  /** Frankenstein: mandei (de novo) o desenho da minha criatura (a imagem fica com o runtime do host) */
  | { type: 'frkDesenho'; id: string; jogo: number }
  /** Tunado: sou o dono da vez e defini o tema (`fr` null = qualquer franquia marcada) */
  | { type: 'tunTema'; id: string; jogo: number; titulo: string; pedido: string; fr: FranchiseKey | null }
  /** Tunado: o meu texto pro tema da rodada */
  | { type: 'tunTexto'; id: string; jogo: number; rodada: number; texto: string }
  /** Tunado: o personagem que combina com o texto do trabalho `chave` */
  | { type: 'tunEscolher'; id: string; jogo: number; chave: string; fr: FranchiseKey; nome: string }
  /** Tunado: mandei (de novo) o desenho do trabalho `chave` (a imagem fica com o runtime do host) */
  | { type: 'tunDesenho'; id: string; jogo: number; chave: string }
  /** Corrida de bolinhas: marquei (ou desmarquei) um personagem */
  | { type: 'corEscolher'; id: string; jogo: number; fr: FranchiseKey; nome: string; on: boolean }
  /** Corrida de bolinhas: terminei de escolher (ou voltei a mexer) */
  | { type: 'corPronto'; id: string; jogo: number; pronto: boolean }
  /** Corrida de bolinhas: o meu palpite (1º, 2º e 3º, índices das bolinhas) */
  | { type: 'corPalpite'; id: string; jogo: number; corrida: number; palpite: number[] }
  /** Pilote a bolinha: o meu personagem (`nome` '' = nenhum) */
  | { type: 'pilEscolher'; id: string; jogo: number; fr: FranchiseKey; nome: string }
  /** Pilote a bolinha: terminei de escolher (ou voltei a mexer) */
  | { type: 'pilPronto'; id: string; jogo: number; pronto: boolean }
  /** Pilote a bolinha: cheguei (ms desde a largada, medidos no meu aparelho) */
  | { type: 'pilChegou'; id: string; jogo: number; corrida: number; ms: number }
  /** Empurra-empurra: o meu personagem (`nome` '' = nenhum) */
  | { type: 'empEscolher'; id: string; jogo: number; fr: FranchiseKey; nome: string }
  /** Empurra-empurra: terminei de escolher (ou voltei a mexer) */
  | { type: 'empPronto'; id: string; jogo: number; pronto: boolean }
  /** Empurra-empurra: quem caiu, na ordem (só do runtime do host, que roda a física) */
  | { type: 'empQuedas'; jogo: number; rodada: number; quedas: { id: string; ms: number; por: string | null }[] }
  | FutebolAction;

/** O que o redutor precisa de fora: gerador aleatório, relógio e as listas de personagens do host. */
export interface Ctx {
  rand: () => number;
  now: number;
  lists: Record<string, Item[] | null>;
  /** rótulos das franquias customizadas do host (pros avisos) */
  labels?: Record<string, string>;
  /** catálogos que o host já carregou, por franquia (filtro por franquia); sem a franquia = ainda não carregou */
  catalogos?: Record<string, Catalogo | null | undefined>;
  /** Pilote a bolinha: até onde cada um andou na corrida da vez (metros), das posições que passaram pelo host */
  progressos?: Record<string, number>;
  /** Adivinha: catálogos e emojis que o host já carregou, por franquia */
  adivinha?: {
    catalogos: Record<string, Catalogo | null | undefined>;
    emojis: Record<string, EmojiMapa | null | undefined>;
    /** skins do modo Imagem, nas franquias que têm */
    skins?: Record<string, SkinsMapa | null | undefined>;
  };
}

export type JoinCheck = { ok: true; id: string } | { ok: false; reason: string };

// ---------- visão de cada jogador (o que vai pela rede) ----------
export interface PlayerView {
  id: string;
  name: string;
  host: boolean;
  online: boolean;
  /** já votou na votação aberta */
  voted: boolean;
}

export interface VoteView {
  seq: number;
  items: Entry[];
  extras: string[];
  /** o meu voto (índice) ou null */
  mine: number | null;
  /** Ranking: votação da posição (ver Vote.pos) */
  pos?: { n: number; free: number[] };
  result: {
    counts: number[];
    /** nomes de quem votou em cada item; null com voto secreto */
    voters: string[][] | null;
    win: number;
    tie: number[] | null;
    how: VoteResult['how'];
    /** `age` = quantos ms se passaram desde a decisão, no relógio do host */
    spin: (SpinPlan & { age: number }) | null;
  } | null;
}

/** O Draft visto por um jogador: as próprias opções e escolhas, nunca as dos outros (até a revelação). */
export interface DraftView {
  mode: 'draft';
  frs: FranchiseKey[];
  x: number;
  rounds: number;
  round: number;
  step: DraftGame['step'];
  /** o meu time nesta rodada (null = sem time: entrou no meio da rodada) */
  me: {
    /** franquia (índice) da vez, ou null se terminei */
    fi: number | null;
    opts: Entry[];
    picks: (Entry | null)[];
    att: number;
    skipped: boolean;
  } | null;
  /** quem já terminou de escolher (só isso aparece dos outros) */
  progress: { id: string; name: string; state: 'escolhendo' | 'pronto' | 'pulado' }[];
  /** franquias sendo refeitas por repetição (sem dizer qual personagem nem quem) */
  redo: FranchiseKey[] | null;
  reveal: number;
  qualified: Qualified[];
  final: Cup | null;
  /** título da rodada da final ('Semifinal', 'Final'...) e "confronto X de Y" */
  title: string;
  count: string;
  champion: Qualified | null;
  /** só no fim: o que cada jogador escolheu em cada rodada */
  history: DraftGame['history'] | null;
}

/** O ranking visto por um jogador: os tops sem a fila (às cegas), só quantos ainda faltam em cada um. */
export interface RankView {
  mode: 'rank';
  size: number;
  mix: boolean;
  tops: (Omit<RankTop, 'queue'> & { left: number })[];
  /** top da vez; igual a tops.length quando acabou */
  cur: number;
}

/** O Adivinha visto por um jogador: as pistas, nunca o secreto (até a rodada acabar). */
export interface AdivinhaView {
  mode: 'adivinha';
  /** franquia e modo da rodada */
  grupo: string;
  submodo: Submodo;
  /** tudo o que a sala escolheu (host antigo não manda: só `grupo` e `submodo`) */
  grupos?: string[];
  submodos?: Submodo[];
  /** rodadas da sala: cada uma passa por todos os modos (`rodada` conta as partidas, de 1 a `partidas`) */
  rodadas: number;
  /** total de partidas = rodadas x modos (host antigo não manda: igual a `rodadas`) */
  partidas?: number;
  /** segundos por vez (0 = sem limite) */
  tempo: number;
  rodada: number;
  passo: AdivinhaGame['passo'];
  ordem: string[];
  vez: string | null;
  /** ms que faltavam pra vez acabar quando o host mandou esta visão */
  restante: number;
  chutes: AdivinhaChute[];
  /** chutes errados da rodada (o tempo esgotado não conta) */
  erros: number;
  /** Emoji: só os já revelados */
  emoji: string[];
  /** Emoji: quantos o secreto tem */
  totalEmoji: number;
  /** Imagem e Blur: a imagem do secreto, ou da skin sorteada ('' nos outros submodos) */
  imagem: string;
  /** Imagem: nome da skin, só depois que a rodada acaba (host antigo não manda) */
  skin?: string;
  foco: number;
  /** recorte da franquia (null = todos; host antigo não manda): o autocompletar de todos usa */
  recorte?: string[] | null;
  /** quem era: só depois que a rodada acaba */
  secreto: Entry | null;
  vencedor: string | null;
  placar: { id: string; nome: string; pontos: number }[];
  historico: (AdivinhaFeita & { vencedorNome: string })[];
}

/** O Batizado visto por um jogador: os nomes dos outros só nos duelos, anônimos; autores e o bicho de verdade, depois. */
export interface BatizadoView {
  mode: 'batizado';
  frs: FranchiseKey[];
  rodadas: number;
  tempo: number;
  rodada: number;
  passo: BatizadoGame['passo'];
  /** imagem e franquia do bicho (o nome de verdade só em `real`, no resultado) */
  img: string;
  fr: FranchiseKey;
  /** ms que faltavam pra acabar o tempo de escrever, quando o host mandou esta visão */
  restante: number;
  /** quantos já mandaram nome e quantos estão na sala (na fase de escrever) */
  prontos: number;
  total: number;
  /** ids de quem já mandou nome (só na fase de escrever: não diz qual nome) */
  quemMandou: string[];
  /** o nome que eu mandei nesta rodada */
  meu: string | null;
  /** duelo da vez (null fora do mata-mata) */
  duelo: {
    seq: number;
    /** "Semifinal · duelo 1 de 2" */
    titulo: string;
    nomes: [string, string];
    /** apelidos dos autores: só depois que o duelo decide */
    autores: [string, string] | null;
    /** um dos nomes é meu */
    souAutor: boolean;
    /** final dos campeões: o bicho de cada lado (nas rodadas, todos veem o mesmo bicho e o campo não vem) */
    bichos?: [Entry, Entry];
    /** posso votar neste duelo (todos no ar podem; host antigo não manda: !souAutor) */
    possoVotar?: boolean;
    mine: 0 | 1 | null;
    /** quantos podem votar e quantos já votaram (sem nomes: diria quem são os autores) */
    podem: number;
    votaram: number;
    resultado: {
      w: 0 | 1;
      votos: [number, number];
      como: 'votos' | 'empate' | 'sorteio' | 'roleta';
      /** a roleta (índices 0 e 1), com `age` = ms desde a decisão no relógio do host */
      giro: (SpinPlan & { age: number }) | null;
      /** quem votou em cada nome (null com voto secreto) */
      quem: [string[], string[]] | null;
    } | null;
  } | null;
  /** índice do duelo da vez na última fase da chave (host de antes da roleta não manda) */
  atual?: number;
  /** a chave da rodada (só os nomes; autores no resultado) */
  chave: { titulo: string; duelos: { a: string; b: string; w: 0 | 1 | null }[]; folga: string | null }[];
  /** quem era o bicho: só no resultado e no fim */
  real: Entry | null;
  /** nome campeão da rodada e todos os nomes com os autores: só no resultado */
  campeao: { nome: string; autor: string } | null;
  todos: { nome: string; autor: string }[] | null;
  /** o campeão dos campeões (só no fim, quando teve final) */
  campeaoFinal?: { rodada: number; bicho: Entry; nome: string; autor: string } | null;
  placar: { id: string; nome: string; pontos: number }[];
  historico: { rodada: number; bicho: Entry; nome: string; autor: string }[];
}

/**
 * A troca de personagem ("reciclar" a imagem que parece impossível de desenhar) vista por um jogador que pode trocar
 * ou pedir agora. Não diz qual é o personagem.
 */
export interface TrocaView {
  /** 'sozinho': este jogador troca na hora; 'votacao': cada um pede, e troca quando mais da metade dos no ar pede */
  como: 'sozinho' | 'votacao';
  /** trocas já feitas (na partida, vez, corrente ou rodada) e o máximo: chegou nele, o botão fica desabilitado */
  feitas: number;
  max: number;
  /** votação: quantos pediram (só quem está no ar), quantos podem pedir e se eu pedi */
  pedidos: number;
  podem: number;
  pedi: boolean;
  /** o que a ação 'trocar' leva de volta como `vez` (o `troca` é `feitas`) */
  vez: number;
}

/** O Desenho visto por um jogador: o alvo só quando pode (tema: o nome; narrador e Memória: a imagem; resultado: tudo). */
export interface DesenhoView {
  mode: 'desenho';
  tipos: TipoDesenho[];
  rodadas: number;
  partidas: number;
  partida: number;
  tipo: TipoDesenho;
  passo: DesenhoGame['passo'];
  tempo: number;
  olhar: number;
  /** ms que faltavam pro fim do passo quando o host mandou (0 = sem limite) */
  restante: number;
  encerrando: boolean;
  /** o personagem, quando este jogador pode ver (imagem incluída) */
  alvo: Entry | null;
  /** Tema: o nome e a franquia (sem a imagem) */
  tema: { name: string; fr: FranchiseKey } | null;
  narrador: string | null;
  /** apelido do narrador (mesmo se ele saiu da sala) */
  narradorNome: string;
  /** o narrador está no ar (fora do ar, ninguém descreve: o host pode encerrar) */
  narradorNoAr: boolean;
  souNarrador: boolean;
  /** eu desenho nesta partida (o narrador não) */
  desenho: boolean;
  /** quem já mandou desenho e quantos desenham */
  enviados: string[];
  desenhistas: number;
  enviei: boolean;
  /** os desenhos (as imagens chegam à parte, pela chave): anônimos na votação, com autor e votos no resultado */
  quadros: { chave: string; meu: boolean; autor: string | null; votos: number | null; quem: string[] | null }[];
  meuVoto: string | null;
  possoVotar: boolean;
  podem: number;
  votaram: number;
  resultado: {
    vencedor: string | null;
    como: 'votos' | 'empate' | 'unico' | 'nenhum';
    giro: (SpinPlan & { age: number }) | null;
  } | null;
  chat: DesenhoMsg[];
  placar: { id: string; nome: string; pontos: number }[];
  historico: { partida: number; tipo: TipoDesenho; alvo: Entry; autor: string; chave: string | null }[];
  /** a partida de Ao vivo, Telefone ou Monstro em andamento (host antigo não manda) */
  sub?: AoVivoView | TelefoneView | PartesView | null;
  /** Tema, Narração e Memória: trocas de personagem feitas nesta partida (host antigo não manda: 0) */
  trocas?: number;
  /** a minha troca (ou o meu pedido de troca) agora; null = não posso agora (host antigo não manda) */
  troca?: TrocaView | null;
}

export interface AoVivoView {
  mode: 'aovivo';
  /** canal do quadro da vez (host antigo não manda: "av:" + turno) */
  canal?: string;
  rodadas: number;
  rodada: number;
  turno: number;
  tempo: number;
  passo: AoVivoGame['passo'];
  restante: number;
  desenhista: string;
  souDesenhista: boolean;
  /** quem era: pro desenhista, e pra todos na revelação */
  alvo: Entry | null;
  /** dica pra quem chuta: "_ _ _ a _" (letras aparecem com o tempo), e a franquia */
  dica: string;
  franquia: FranchiseKey;
  acertei: boolean;
  /** entrei no meio da vez: assisto e chuto a partir da próxima */
  assisto: boolean;
  acertos: { id: string; nome: string; pontos: number }[];
  /** quantos chutam (todos no ar menos o desenhista) */
  chutadores: number;
  msgs: AoVivoMsg[];
  placar: { id: string; nome: string; pontos: number }[];
  historico: { turno: number; desenhista: string; alvo: Entry; acertos: number }[];
  /** a troca de quem desenha (na vez dele, enquanto ninguém acertou); null pros outros (host antigo não manda) */
  troca?: TrocaView | null;
}
export interface TelefoneView {
  mode: 'telefone';
  /** "partida" das imagens na loja (host antigo não manda: 0) */
  lote?: number;
  passo: TelefoneGame['passo'];
  etapa: number;
  etapas: number;
  /** ms que faltavam pro prazo da etapa quando o host mandou (0 também na folga depois do prazo) */
  restante: number;
  /**
   * a etapa tem prazo (o tempo dela ou o "Encerrar etapa" do host): com `restante` 0, o relógio fica em 0 s e o quadro
   * trava, em vez de virar "sem limite" (host antigo não manda: sem limite é `restante` 0 sem `encerrando`)
   */
  relogio?: boolean;
  encerrando: boolean;
  /** a minha tarefa nesta etapa (null = não jogo: entrei depois) */
  tarefa: {
    cadeia: number;
    tipo: 'desenho' | 'texto';
    /** o que eu recebi: o personagem (etapa 0), o texto de alguém, ou o desenho de alguém (a imagem chega à parte) */
    base: { de: 'alvo'; alvo: Entry } | { de: 'texto'; texto: string } | { de: 'desenho'; chave: string };
    enviado: boolean;
    /** etapa de texto: o que eu mandei e está valendo (a tela mostra, pra ficar claro que a troca chegou) */
    texto?: string;
    /** etapa 0: quantas vezes troquei o personagem da minha corrente (sem o campo: nenhuma) */
    trocas?: number;
  } | null;
  /** dos que fazem esta etapa e estão no ar, quantos já mandaram */
  enviados: number;
  /** quantos fazem esta etapa e estão no ar (host antigo não manda: use `jogadores`) */
  autores?: number;
  /** quantos começaram (uma corrente pra cada) */
  jogadores: number;
  /** na apresentação: as correntes até onde já foram mostradas */
  cadeias: { dono: string; alvo: Entry; itens: { autor: string; tipo: 'desenho' | 'texto'; texto: string; chave: string }[] }[];
  mostra: { cadeia: number; item: number };
  /** etapa 0, antes de mandar o desenho: trocar o personagem da minha corrente (host antigo não manda) */
  troca?: TrocaView | null;
}
export interface PartesView {
  mode: 'partes';
  /** canal do quadro da rodada (host antigo não manda: "pt:" + rodada) */
  canal?: string;
  rodadas: number;
  rodada: number;
  passo: PartesGame['passo'];
  tempo: number;
  restante: number;
  /**
   * o desenho desta rodada tem relógio (tempo, ou o host encerrando): com `restante` 0, o tempo acabou (a folga de
   * envio está correndo), não é "sem limite" (host antigo não manda)
   */
  relogio?: boolean;
  encerrando: boolean;
  aoVivo: boolean;
  /** o personagem (cada um mostra só o recorte da sua área enquanto desenha) */
  alvo: Entry;
  minhaArea: { x: number; y: number; w: number; h: number } | null;
  areas: { id: string; nome: string; x: number; y: number; w: number; h: number; pronto: boolean }[];
  historico: { rodada: number; alvo: Entry }[];
  /** o meu pedido de outro personagem (quem tem área, enquanto desenham); null = não posso (host antigo não manda) */
  troca?: TrocaView | null;
}

/** Uma camiseta como aparece na tela: a imagem do desenho chega à parte (pela chave `desenho`). */
export interface CamisaView {
  id: string;
  /** chave da imagem do desenho (loja de imagens, partida PARTIDA_CAM) */
  desenho: string;
  /** a resposta estampada */
  frase: string;
  /** a pergunta que ela responde ('' = sem pergunta) */
  pergunta: string;
  /** o personagem que inspirou o desenho (null = desenho sem ideia) */
  original: Entry | null;
  cor: string;
  pos: 'cima' | 'baixo';
  /** fui eu que montei */
  minha: boolean;
  /**
   * quem desenhou, quem respondeu (`frase`), quem fez a pergunta e quem montou: só depois que a rodada acaba (null nos
   * duelos da rodada)
   */
  creditos: { desenho: string; frase: string; pergunta: string; montou: string } | null;
  /** vitórias no desafio da rodada (só na galeria do resultado) */
  vitorias?: number;
}
/** A Camiseta vista por um jogador: as ideias e a mistura são só dele; as camisetas são anônimas até a rodada acabar. */
export interface CamisetaView {
  mode: 'camiseta';
  rodadas: number;
  rodada: number;
  passo: CamisetaGame['passo'];
  /** segundos da fase (0 = sem limite) */
  tempo: number;
  /** ms que faltavam pro prazo quando o host mandou (0 também na folga depois do prazo) */
  restante: number;
  /** a fase tem prazo (o tempo dela ou o "Encerrar" do host): com `restante` 0, o relógio fica em 0 s */
  relogio: boolean;
  encerrando: boolean;
  /** jogo esta rodada (quem entrou no meio assiste até a próxima) */
  participo: boolean;
  /** quem joga a rodada e, das fases de criar (desenhar, perguntar, responder, montar), quem já terminou (ids) */
  jogam: string[];
  prontos: string[];
  /** quantos jogam e estão no ar, e desses quantos terminaram a fase */
  total: number;
  feitos: number;
  /** as minhas ideias da rodada (só na fase de desenhar e de perguntar) */
  ideias: { desenho: CamIdeia[]; pergunta: CamIdeia[] } | null;
  /** quantos desenhos eu guardei nesta rodada e o máximo */
  meusDesenhos: number;
  maxDesenhos: number;
  /** as perguntas que eu fiz nesta rodada (só na fase de perguntar) e o máximo */
  minhasPerguntas: string[];
  maxPerguntas: number;
  /** na fase de responder: as perguntas que eu recebi, com a minha resposta (null = ainda não respondi); senão, null */
  responder: { id: string; texto: string; resposta: string | null }[] | null;
  /** montagem: a minha mistura (null = não monto agora); cada desenho com o original, cada resposta com a pergunta */
  mao: {
    desenhos: { id: string; original: Entry | null }[];
    frases: { id: string; texto: string; pergunta: string }[];
    trocas: number;
    maxTrocas: number;
    /** tem outra mistura pra dar (algo fora da atual) */
    outra: boolean;
  } | null;
  porJogador: number;
  /** as camisetas que eu montei nesta rodada */
  minhas: CamisaView[];
  /** duelo da vez (null fora do desafio) */
  duelo: {
    seq: number;
    /** "Duelo 2 de 5", "Final · duelo 1 de 3" */
    titulo: string;
    camisas: [CamisaView, CamisaView];
    /** vitórias seguidas da camiseta que defende (a da esquerda) */
    seguidas: number;
    /** desafiantes que ainda faltam depois deste duelo */
    faltam: number;
    possoVotar: boolean;
    mine: 0 | 1 | null;
    podem: number;
    votaram: number;
    resultado: {
      w: 0 | 1;
      votos: [number, number];
      como: 'votos' | 'empate' | 'sorteio' | 'roleta';
      giro: (SpinPlan & { age: number }) | null;
      quem: [string[], string[]] | null;
    } | null;
  } | null;
  /** campeãs de cada rodada já decidida (com os créditos) */
  campeas: { rodada: number; desafio: CamisaView | null; sequencia: CamisaView | null; seguidas: number }[];
  /** no resultado, as camisetas da rodada; no fim, todas (com os créditos) */
  galeria: CamisaView[];
  /** a campeã da final (só no fim) */
  campea: CamisaView | null;
  placar: { id: string; nome: string; pontos: number }[];
}

/** O Top da galera visto por um jogador: as próprias escolhas (dos outros, só quantas) e os tops sem a fila. */
export interface GaleraView {
  mode: 'galera';
  jogo: number;
  frs: FranchiseKey[];
  x: number;
  passo: GaleraGame['passo'];
  /** ids de quem já terminou de escolher */
  prontos: string[];
  /** quantos personagens cada um já marcou, somando as franquias */
  contagem: { id: string; n: number }[];
  /** franquia -> nomes que eu marquei */
  minhas: Record<FranchiseKey, string[]>;
  /** a minha última escolha não valeu: o personagem não está na lista do host */
  recusa: { fr: FranchiseKey; nome: string } | null;
  /** os tops das franquias; o da vez é o `cur` */
  tops: (Omit<RankTop, 'queue'> & { left: number })[];
  cur: number;
  final: (Omit<RankTop, 'queue'> & { left: number }) | null;
  /** quem escolheu o personagem da vez (só depois da votação dele) ou, no fim, o campeão */
  autores: string[];
}

/**
 * Uma ficha do mata-mata na tela (um time, ou o que outro modo montar): o nome e um personagem por item (papel,
 * atributo). O dono só aparece no fim.
 */
export interface FichaVista {
  /** o nome que o dono deu, ou o padrão sorteado (nenhum dos dois diz de quem é) */
  nome: string;
  /** personagem de cada item (papel, atributo), na ordem dos rótulos; null = vazio */
  itens: (Entry | null)[];
  /** itens que o site completou com um sorteio */
  sorteados: number[];
  /** a ficha é minha */
  meu: boolean;
  /** apelido do dono: só no fim */
  dono: string | null;
  /** duelos vencidos (só no fim) */
  vitorias: number;
}
/** O duelo da vez do mata-mata visto por um jogador (chave.ts). */
export interface DueloVisto<F extends FichaVista = FichaVista> {
  seq: number;
  /** "Semifinal · duelo 1 de 2" */
  titulo: string;
  fichas: [F, F];
  possoVotar: boolean;
  mine: 0 | 1 | null;
  /** quantos podem votar e quantos já votaram */
  podem: number;
  votaram: number;
  resultado: {
    w: 0 | 1;
    votos: [number, number];
    como: NonNullable<ChaveDuelo['como']>;
    /** a roleta (índices 0 e 1), com `age` = ms desde a decisão no relógio do host */
    giro: (SpinPlan & { age: number }) | null;
    /** quem votou em cada ficha (null com voto secreto) */
    quem: [string[], string[]] | null;
  } | null;
}
/** Uma fase da chave na tela: só os nomes das fichas (`wo` = a outra saiu da sala). */
export interface ChaveVista {
  titulo: string;
  duelos: { a: string; b: string; w: 0 | 1 | null; wo: boolean }[];
  folga: string | null;
}

/** O Time dos sonhos visto por um jogador: o próprio time; dos outros, só o progresso, até os duelos. */
export interface TimesView {
  mode: 'times';
  jogo: number;
  frs: FranchiseKey[];
  papeis: string[];
  tempo: number;
  passo: TimesGame['passo'];
  /** ms que faltavam pra acabar o tempo de montar quando o host mandou esta visão */
  restante: number;
  /** ids de quem monta time nesta partida */
  jogam: string[];
  /** ids de quem já confirmou o time (só na fase de montar) */
  prontos: string[];
  /** quantos papéis cada um que monta já preencheu, sem dizer quem (só na fase de montar) */
  contagem: { id: string; n: number }[];
  /** o meu time (null = não monto nesta partida: entrei no meio) */
  meu: { slots: (Entry | null)[]; nome: string; padrao: string } | null;
  /** a minha última escolha não valeu: o personagem não está na lista do host */
  recusa: { fr: FranchiseKey; nome: string } | null;
  /** duelo da vez (null fora do mata-mata) */
  duelo: DueloVisto | null;
  /** índice do duelo da vez na última fase da chave */
  atual: number;
  chave: ChaveVista[];
  /** quem ficou fora da chave por não escolher ninguém (apelidos; depois que a fase de montar fecha) */
  semTime: string[];
  /** o campeão, com o dono (só no fim) */
  campeao: FichaVista | null;
  /** todos os times da chave, com os donos (só no fim) */
  galeria: FichaVista[] | null;
  /** só no fim: os pontos durante os duelos diriam de quem é cada time */
  placar: { id: string; nome: string; pontos: number }[];
}

/** Uma criatura do Frankenstein na tela: a ficha (um personagem por atributo) e a chave do desenho (null = sem desenho). */
export interface FrkFicha extends FichaVista {
  desenho: string | null;
}
/** O Frankenstein visto por um jogador: a própria criatura; das outras, só o progresso, até os duelos. */
export interface FrankView {
  mode: 'frank';
  jogo: number;
  frs: FranchiseKey[];
  atributos: string[];
  x: number;
  passo: FrankGame['passo'];
  /** ms que faltavam no relógio da fase quando o host mandou esta visão */
  restante: number;
  /** a fase tem relógio (tempo, ou o host encerrando o desenho) */
  relogio: boolean;
  encerrando: boolean;
  /** ids de quem monta (montar) ou desenha (desenhar) nesta fase */
  jogam: string[];
  /** ids de quem já confirmou (montar) ou já mandou o desenho (desenhar) */
  prontos: string[];
  /** quantos atributos cada um que monta já escolheu, sem dizer quais (só na fase de montar) */
  contagem: { id: string; n: number }[];
  /**
   * a minha criatura (null = não monto nesta partida: entrei no meio): as minhas ofertas e escolhas, o nome, os
   * sorteados e a chave do desenho que vale (null = ainda não mandei)
   */
  meu: { ofertas: Entry[][]; escolhas: (number | null)[]; nome: string; padrao: string; sorteados: number[]; desenho: string | null; desenha: boolean } | null;
  /** duelo da vez (null fora do mata-mata) */
  duelo: DueloVisto<FrkFicha> | null;
  /** índice do duelo da vez na última fase da chave */
  atual: number;
  chave: ChaveVista[];
  /** quem ficou fora da chave por não escolher nada (apelidos; depois que a fase de montar fecha) */
  semCriatura: string[];
  /** a campeã, com o dono (só no fim) */
  campeao: FrkFicha | null;
  /** todas as criaturas da chave, com os donos (só no fim) */
  galeria: FrkFicha[] | null;
  /** só no fim: os pontos durante os duelos diriam de quem é cada criatura */
  placar: { id: string; nome: string; pontos: number }[];
}

/** Um trabalho do Tunado na votação e nas galerias: os créditos só vêm depois da votação. */
export interface TunFicha {
  chave: string;
  texto: string;
  personagem: Entry;
  /** chave da imagem dos traços (null = ficou sem desenho) */
  desenho: string | null;
  /** fui eu que desenhei */
  meu: boolean;
  /** apelidos; personagem null = sorteado pelo site; desenho null = sem desenho */
  creditos: { texto: string; personagem: string | null; desenho: string | null } | null;
}
/** O Tunado visto por um jogador: o tema, os trabalhos dele na fase e o progresso dos outros. */
export interface TunadoView {
  mode: 'tunado';
  jogo: number;
  frs: FranchiseKey[];
  passo: TunadoGame['passo'];
  final: boolean;
  rodada: number;
  /** quantas rodadas o jogo deve ter, contando quem está no ar agora */
  total: number;
  /** ms que faltavam no relógio da fase quando o host mandou esta visão */
  restante: number;
  relogio: boolean;
  encerrando: boolean;
  dono: { id: string; nome: string };
  tema: TunTema | null;
  /** ids de quem tem o que fazer nesta fase, e de quem já fez */
  jogam: string[];
  prontos: string[];
  /** o texto que mandei (na fase de texto) */
  meuTexto: string | null;
  /** os meus trabalhos na fase (escolher ou desenhar): quase sempre um; ninguém diz de quem é o texto */
  minhas: { chave: string; texto: string; personagem: Entry | null; desenho: string | null }[];
  recusa: { fr: FranchiseKey; nome: string } | null;
  votacao: {
    seq: number;
    itens: TunFicha[];
    /** índice em que votei */
    mine: number | null;
    podem: number;
    votaram: number;
    resultado: {
      w: number | null;
      como: NonNullable<TunadoGame['como']>;
      votos: number[];
      /** quem votou em cada um (null com voto secreto) */
      quem: string[][] | null;
      giro: (SpinPlan & { age: number }) | null;
    } | null;
  } | null;
  /** só no fim */
  campea: TunFicha | null;
  galeria: { dono: string; tema: TunTema | null; vencedor: string | null; pecas: TunFicha[] }[] | null;
  placar: { id: string; nome: string; pontos: number }[];
}

/** A Corrida de bolinhas vista por um jogador: a semente da corrida só depois da largada; o resultado, só no fim dela. */
export interface CorridaView {
  mode: 'corrida';
  /** VERSAO_BOLINHAS do host: aparelho com outra veria outra corrida */
  versao: number;
  jogo: number;
  frs: FranchiseKey[];
  x: number;
  /** o x da configuração era maior, mas não cabe com essa quantidade de gente */
  reduzido: boolean;
  corridas: number;
  corrida: number;
  passo: CorridaGame['passo'];
  /** escolhendo: quem terminou e quantos cada um marcou; os meus, com a escolha que não valeu */
  prontos: string[];
  contagem: { id: string; n: number }[];
  minhas: { fr: FranchiseKey; nome: string }[];
  recusa: { fr: FranchiseKey; nome: string } | null;
  /** `donos`: apelidos de quem escolheu (vazio = convidado) */
  bolinhas: { e: Entry; donos: string[]; minha: boolean }[];
  pista: PistaCfg | null;
  semente: number | null;
  /** ms desde a largada quando o host mandou esta visão (negativo = na contagem) */
  decorrido: number;
  /** ms que faltavam no relógio do palpite */
  restante: number;
  relogio: boolean;
  /** ids de quem já deu o palpite */
  palpitaram: string[];
  meuPalpite: CorPalpite | null;
  resultado: ResultadoCorrida | null;
  /** os palpites de todos, com os pontos (só com o resultado) */
  palpites: { id: string; nome: string; palpite: CorPalpite; pontos: number }[] | null;
  historico: CorridaGame['historico'];
  placar: { id: string; nome: string; pontos: number }[];
}

/** O Pilote a bolinha visto por um jogador (as posições chegam à parte, em 'pilPosicoes'). */
export interface PilotosView {
  mode: 'pilotos';
  versao: number;
  jogo: number;
  frs: FranchiseKey[];
  corridas: number;
  corrida: number;
  passo: PilotosGame['passo'];
  batem: boolean;
  prontos: string[];
  /** o meu personagem (null = ainda não escolhi), e se foi sorteado */
  meu: Entry | null;
  sorteado: boolean;
  recusa: { fr: FranchiseKey; nome: string } | null;
  /** quem corre a corrida da vez; `ms` de quem já chegou */
  pilotos: { id: string; nome: string; e: Entry; cor: string; ms: number | null }[];
  pista: PistaCfg | null;
  comprimento: number;
  decorrido: number;
  /** ms que faltavam pra corrida fechar; `fechando`: alguém já chegou e o relógio está correndo */
  restante: number;
  fechando: boolean;
  /** só no resultado e no fim, na ordem de chegada */
  resultado: (PilChegada & { nome: string; e: Entry; cor: string })[] | null;
  historico: PilotosGame['historico'];
  placar: { id: string; nome: string; pontos: number }[];
}

/** O Empurra-empurra visto por um jogador (as posições chegam à parte, em 'empFoto'). */
export interface EmpurraView {
  mode: 'empurra';
  /** VERSAO_EMPURRA do host: aparelho com outra veria outra arena */
  versao: number;
  jogo: number;
  frs: FranchiseKey[];
  rodadas: number;
  rodada: number;
  passo: EmpurraGame['passo'];
  prontos: string[];
  meu: Entry | null;
  sorteado: boolean;
  recusa: { fr: FranchiseKey; nome: string } | null;
  /** na ordem das bolinhas; `ms`: quando caiu (null = de pé) e `por`: quem empurrou (id) */
  participantes: { id: string; nome: string; e: Entry; cor: string; cpu: boolean; ms: number | null; por: string | null }[];
  arena: ArenaCfg | null;
  decorrido: number;
  /** só no resultado e no fim, do primeiro pro último */
  resultado: (EmpLugar & { nome: string; e: Entry; cor: string; cpu: boolean })[] | null;
  historico: EmpurraGame['historico'];
  placar: { id: string; nome: string; pontos: number }[];
}

export type GameView =
  | { mode: KingGame['mode']; frs: FranchiseKey[]; streak: number[] }
  | { mode: 'cup'; cup: Cup; title: string; count: string }
  | DraftView
  | RankView
  | AdivinhaView
  | BatizadoView
  | DesenhoView
  | AoVivoView
  | TelefoneView
  | PartesView
  | CamisetaView
  | GaleraView
  | TimesView
  | FrankView
  | TunadoView
  | CorridaView
  | PilotosView
  | EmpurraView
  | FutebolView;

export interface RoomView {
  code: string;
  /** id deste jogador */
  me: string;
  hostId: string;
  phase: RoomState['phase'];
  cfg: OnlineConfig;
  notice: string;
  players: PlayerView[];
  game: GameView | null;
  vote: VoteView | null;
}

// ---------- mensagens ----------
export type ClientMsg =
  /** `id` = senha do aparelho (fica só no localStorage dele; o id público do jogador é outro) */
  | { t: 'hello'; id: string; name: string }
  | { t: 'vote'; seq: number; idx: number }
  | { t: 'pick'; round: number; att: number; idx: number }
  /** Adivinha: chute na minha vez */
  | { t: 'chute'; rodada: number; nome: string }
  /** Batizado: o nome que dei pro bicho */
  | { t: 'nome'; rodada: number; nome: string }
  /** Desenho: o meu desenho da partida (data URL de imagem); `troca`: quantas trocas de personagem eu tinha visto */
  | { t: 'desenho'; partida: number; data: string; troca?: number }
  | { t: 'votoDesenho'; partida: number; chave: string }
  | { t: 'chat'; texto: string }
  /**
   * Ao vivo e Monstro em partes: traços do meu quadro (o host repassa). `tudo` = os meus objetos inteiros (voltei
   * depois de cair; os seguintes juntam): o host troca os meus objetos por estes.
   */
  | { t: 'ops'; canal: string; ops: OpQuadro[]; tudo?: boolean }
  | { t: 'palpite'; turno: number; texto: string }
  /** Telefone: o meu passo (o texto, ou o desenho em data URL, com as trocas que eu tinha visto) */
  | { t: 'telefone'; etapa: number; texto?: string; data?: string; troca?: number }
  | { t: 'pronto'; rodada: number; pronto: boolean }
  /** Desenho e os tipos dele: trocar o personagem, ou pedir outro (ver a ação 'trocar') */
  | { t: 'trocar'; vez: number; troca: number; pedir: boolean }
  /** Camiseta: um desenho guardado (data URL de imagem) e o índice da ideia que estava na tela (sem ideia: sem o campo) */
  | { t: 'camDesenho'; rodada: number; data: string; ideia?: number }
  | { t: 'camPergunta'; rodada: number; texto: string }
  /** Camiseta: a resposta a uma das perguntas que recebi (`pergunta` = id) */
  | { t: 'camResposta'; rodada: number; pergunta: string; texto: string }
  | { t: 'camPronto'; rodada: number; passo: 'desenhar' | 'perguntar' | 'responder'; pronto: boolean }
  | { t: 'camMistura'; rodada: number; troca: number }
  | { t: 'camMontar'; rodada: number; desenho: string; frase: string; cor: string; pos: 'cima' | 'baixo' }
  /** pedido de mudança nas franquias customizadas do host (só vale com cfg.customEdit) */
  | { t: 'custom'; op: CustomOp }
  /** Top da galera */
  | { t: 'galEscolher'; jogo: number; fr: FranchiseKey; nome: string; on: boolean }
  | { t: 'galPronto'; jogo: number; pronto: boolean }
  /** Time dos sonhos */
  | { t: 'timEscolher'; jogo: number; papel: number; fr: FranchiseKey; nome: string }
  | { t: 'timNome'; jogo: number; nome: string }
  | { t: 'timPronto'; jogo: number; pronto: boolean }
  /** Frankenstein (o desenho: data URL de imagem) */
  | { t: 'frkEscolher'; jogo: number; atributo: number; opcao: number }
  | { t: 'frkNome'; jogo: number; nome: string }
  | { t: 'frkPronto'; jogo: number; pronto: boolean }
  | { t: 'frkDesenho'; jogo: number; data: string }
  /** Tunado (o desenho: data URL de imagem, só os traços) */
  | { t: 'tunTema'; jogo: number; titulo: string; pedido: string; fr: FranchiseKey | null }
  | { t: 'tunTexto'; jogo: number; rodada: number; texto: string }
  | { t: 'tunEscolher'; jogo: number; chave: string; fr: FranchiseKey; nome: string }
  | { t: 'tunDesenho'; jogo: number; chave: string; data: string }
  /** Corrida de bolinhas */
  | { t: 'corEscolher'; jogo: number; fr: FranchiseKey; nome: string; on: boolean }
  | { t: 'corPronto'; jogo: number; pronto: boolean }
  | { t: 'corPalpite'; jogo: number; corrida: number; palpite: number[] }
  /** Pilote a bolinha (`pilPos`: onde a minha bolinha está, umas 15 vezes por segundo; não passa pelo estado da sala) */
  | { t: 'pilEscolher'; jogo: number; fr: FranchiseKey; nome: string }
  | { t: 'pilPronto'; jogo: number; pronto: boolean }
  | { t: 'pilPos'; jogo: number; corrida: number; e: EstadoBolinha }
  | { t: 'pilChegou'; jogo: number; corrida: number; ms: number }
  /** Empurra-empurra (`empCmd`: o meu comando, umas 20 vezes por segundo; `n` cresce a cada um; não passa pelo estado) */
  | { t: 'empEscolher'; jogo: number; fr: FranchiseKey; nome: string }
  | { t: 'empPronto'; jogo: number; pronto: boolean }
  | { t: 'empCmd'; jogo: number; rodada: number; n: number; x: number; z: number; impulso: boolean }
  /** Futebol (`futCmd`: direção e botões, só quando mudam; não passa pelo estado da sala) */
  | { t: 'futLado'; jogo: number; time: Time }
  | { t: 'futBase'; jogo: number; time: Time; base: string }
  | { t: 'futEscolher'; jogo: number; fr: FranchiseKey; nome: string; on: boolean }
  | { t: 'futPronto'; jogo: number; pronto: boolean }
  | { t: 'futBandeira'; jogo: number; partida: number; pronto: boolean }
  | { t: 'futTrocar'; jogo: number; time: Time; a: number; b: number }
  | { t: 'futCmd'; jogo: number; partida: number; x: number; y: number; b: number }
  | { t: 'leave' }
  | { t: 'ping' };

export type HostMsg =
  /** id definitivo deste jogador na sala */
  | { t: 'welcome'; id: string }
  | { t: 'state'; view: RoomView }
  | { t: 'reject'; reason: string }
  | { t: 'kicked' }
  /** o host encerrou a sala */
  | { t: 'closed' }
  /** este jogador entrou de novo por outra aba ou aparelho: esta conexão sai e não tenta voltar */
  | { t: 'replaced' }
  /** as franquias customizadas do host (imagens incluídas), mandadas ao entrar e a cada mudança */
  | { t: 'customs'; list: CustomFranchise[] }
  /** Desenho: as imagens dos desenhos da partida (pela chave anônima), mandadas uma vez quando a votação abre */
  | { t: 'desenhos'; partida: number; lista: { chave: string; data: string }[] }
  /**
   * Ao vivo e Monstro em partes: traços de um quadro compartilhado. `tudo` = começa a lista inteira (pra quem entrou ou
   * voltou), que substitui a que o aparelho tinha; as mensagens seguintes sem `tudo` juntam (a lista vai em lotes).
   */
  | { t: 'ops'; canal: string; ops: OpQuadro[]; tudo?: boolean }
  /** Monstro em partes: a imagem do monstro montado de uma rodada (exportada pelo host), pela chave da rodada */
  | { t: 'montado'; chave: string; data: string }
  /** Pilote a bolinha: onde está cada bolinha da corrida (id e o estado), repassado umas 15 vezes por segundo */
  | { t: 'pilPosicoes'; jogo: number; corrida: number; lista: PosicaoRede[] }
  /** Empurra-empurra: o relógio da rodada e o estado de cada bolinha no host, umas 15 vezes por segundo */
  | ({ t: 'empFoto'; jogo: number; rodada: number } & Foto)
  /** Futebol: um quadro da partida que roda no host, de 20 a 30 vezes por segundo */
  | { t: 'futQuadro'; jogo: number; partida: number; q: QuadroRede }
  /** Futebol: a bandeira que um time desenhou ('' = nenhuma) */
  | { t: 'futPano'; jogo: number; time: Time; img: string }
  | { t: 'ping' };
export type PosicaoRede = [string, ...EstadoBolinha];

// ---------- transporte ----------
/** Uma conexão entre o host e um jogador. */
export interface Link {
  send(msg: unknown): void;
  close(): void;
  onMessage(cb: (msg: unknown) => void): void;
  onClose(cb: () => void): void;
}

export type TransportErrorKind =
  /** já existe uma sala com esse código */
  | 'codigo-em-uso'
  /** não existe sala com esse código (ou o host saiu) */
  | 'sala-nao-existe'
  /** achou a sala mas a conexão direta não abriu (rede bloqueando P2P) */
  | 'p2p-bloqueado'
  /** sem acesso ao servidor de convites */
  | 'rede'
  /** navegador sem WebRTC */
  | 'navegador';

export class TransportError extends Error {
  readonly kind: TransportErrorKind;
  constructor(kind: TransportErrorKind, message?: string) {
    super(message ?? kind);
    this.kind = kind;
    this.name = 'TransportError';
  }
}

export interface HostEndpoint {
  code: string;
  onLink(cb: (link: Link) => void): void;
  /** o host perdeu o servidor de convites (quem já está continua; ninguém novo entra) */
  onTrouble(cb: (ok: boolean) => void): void;
  close(): void;
}

export interface Transport {
  name: 'peerjs' | 'local';
  host(code: string): Promise<HostEndpoint>;
  join(code: string): Promise<Link>;
}
