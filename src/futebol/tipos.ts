// Contrato do futebol: o que entra na partida (times e comandos) e o que sai dela (quadros pra desenhar e mandar pela
// rede). Tudo em src/futebol é puro: sem React, sem tela e sem relógio de parede. Quem simula é um aparelho só (o host,
// ou este, sem sala); os outros desenham os quadros que recebem.
//
// Medidas em "passos": um personagem tem ALTURA passos de altura. x vai de 0 (gol da esquerda) a campo.L (gol da
// direita), y de 0 (lateral perto da câmera) a campo.P (lateral do fundo) e z é a altura do chão.

export type Time = 0 | 1;
export const CORES_TIME = ['#ff4438', '#2f7bff'] as const;
export const NOME_TIME = ['Vermelho', 'Azul'] as const;

/** simulação a passo fixo */
export const PASSOS_S = 60;
export const ALTURA = 3.5;
/** jogadores por time, contando o goleiro */
export const POR_TIME = { min: 2, max: 11, def: 5 } as const;

export const ATRIBUTOS = ['vel', 'chu', 'pas', 'dri', 'def', 'for'] as const;
export type Atributo = (typeof ATRIBUTOS)[number];
export const NOME_ATRIBUTO: Record<Atributo, string> = {
  vel: 'Velocidade', chu: 'Chute', pas: 'Passe', dri: 'Drible', def: 'Defesa', for: 'Força',
};
/** 30 a 99 em cada um */
export type Atributos = Record<Atributo, number>;

/** O campo e o cenário crescem com a quantidade de gente. */
export type Cenario = 'quadra' | 'arena' | 'estadio';
export interface Campo {
  /** comprimento (eixo x) e largura (eixo y) */
  L: number;
  P: number;
  /** boca do gol: largura e altura da trave */
  golL: number;
  golA: number;
  /** grande área: quanto entra no campo e largura total */
  areaX: number;
  areaY: number;
  /** pequena área */
  peqX: number;
  peqY: number;
  /** marca do pênalti, a partir da linha do gol */
  penalti: number;
  /** círculo central, e a distância que o adversário guarda na bola parada */
  raio: number;
  /** passos de campo que a câmera mostra na horizontal, no meio do campo */
  vista: number;
  /** quanto as pernas andam a mais: campo grande pede mais correria, senão ninguém chega */
  ritmo: number;
  cenario: Cenario;
}

// ---------- comandos ----------
/** Botões de quem joga. Com a bola / sem a bola. */
export const BOTOES = {
  /** passe rasteiro (segurar: mais longe) / pressionar quem está com a bola (segurar) */
  passe: 1,
  /** chute (segurar: mais força); bola no alto: cabeceio, voleio ou bicicleta / carrinho */
  chute: 2,
  /** lançamento ou cruzamento pelo alto / bote em pé */
  lancar: 4,
  /** enfiada na frente do companheiro / goleiro sai do gol (segurar) */
  enfiada: 8,
  /** drible: corte pro lado, caneta pra frente, giro pra trás, conforme a direção */
  drible: 16,
  /** chapéu */
  chapeu: 32,
  correr: 64,
  /** troca o jogador controlado */
  trocar: 128,
  /** com chute: colocado, com curva; com passe: tabela (quem passou corre pra receber de volta) */
  efeito: 256,
} as const;
export type Botao = keyof typeof BOTOES;
/**
 * Botões do controle de videogame. São poucos e mudam de sentido: com a bola, sem a bola e junto de outro (pessoas.ts
 * resolve). Correr e trocar são os mesmos de BOTOES.
 */
export const PAD = {
  /** chute (com a postura: colocado, com curva) */
  chutar: 1 << 9,
  /** passe (com `alto`: lançamento; com a postura: tabela; com `adiantar`: toque curto na hora) */
  tocar: 1 << 10,
  /** empurra a bola pra frente (com a postura: drible; com `alto`: chapéu) / bote em pé */
  adiantar: 1 << 11,
  /** segurado, leva o passe e a bola pelo alto / trocar de jogador */
  alto: 1 << 12,
  /** segurado: protege a bola, devagar / cerca quem está com a bola, de frente pra ela */
  postura: 1 << 13,
  /** carrinho */
  roubar: 1 << 14,
  /** enfiada; bola no alto: cabeceio ou voleio / goleiro sai do gol (segurar) */
  mergulhar: 1 << 15,
  /** correr apertado duas vezes: um arranque que gasta fôlego */
  arrancar: 1 << 16,
} as const;
/** todo botão cabe abaixo disto */
export const LIMITE_BOTOES = 1 << 17;
/** O que uma pessoa está apertando agora. x, y: direção no campo, de -1 a 1 (y pra cima = fundo do campo). */
export interface Comando { x: number; y: number; b: number }
export const PARADO: Comando = { x: 0, y: 0, b: 0 };

// ---------- o que aparece ----------
export const ACOES = [
  'livre', 'chute', 'passe', 'cabeca', 'voleio', 'bicicleta', 'carrinho', 'bote', 'caido', 'corte', 'caneta', 'giro', 'chapeu',
  /** driblado: parado, tonto */
  'tonto',
  /** goleiro: pulo pro lado (ver `lado`), bola na mão, soco */
  'salto', 'segura', 'soco',
  'lateral', 'comemora', 'lamenta',
] as const;
export type Acao = (typeof ACOES)[number];

export interface JogadorQ {
  x: number; y: number;
  /** altura do pulo */
  z: number;
  vx: number; vy: number;
  /** pra onde olha, em radianos (0 = direita, cresce pro fundo do campo) */
  ang: number;
  acao: Acao;
  /** 0 a 1: quanto da ação já passou */
  p: number;
  /** -1 ou 1: lado do pulo do goleiro no eixo y; 0 = tanto faz */
  lado: number;
  /** 0 a 1 */
  folego: number;
  amarelo: boolean;
  /** saiu de campo: não desenhar */
  expulso: boolean;
}
export const FASES = [
  'saida', 'jogo', 'lateral', 'escanteio', 'meta', 'falta', 'penalti', 'gol', 'intervalo', 'disputa', 'fim',
] as const;
/** 'disputa' = decisão por pênaltis; 'falta' = tiro livre (também o de impedimento) */
export type Fase = (typeof FASES)[number];

export type TipoLance =
  | 'gol' | 'golcontra' | 'falta' | 'amarelo' | 'vermelho' | 'impedimento' | 'penalti' | 'escanteio' | 'lateral' | 'meta'
  | 'trave' | 'defesa' | 'chapeu' | 'caneta' | 'corte' | 'giro' | 'bicicleta' | 'voleio' | 'cabeca' | 'desarme' | 'vantagem'
  | 'inicio' | 'intervalo' | 'fim' | 'chute' | 'passe' | 'quique' | 'perdeu';
/** Algo que aconteceu: a tela escreve, toca som ou treme. */
export interface Lance {
  /** número crescente: cada lance é mostrado uma vez só */
  n: number;
  tipo: TipoLance;
  /** jogador do lance (índice) ou -1 */
  j: number;
  time: Time;
  /** quem sofreu (falta, drible) ou deu o passe (gol); -1 = ninguém */
  outro: number;
  x: number;
  y: number;
}

/** Um instante da partida: basta pra desenhar tudo. */
export interface QuadroFut {
  /** passo da simulação */
  k: number;
  fase: Fase;
  /** segundos nesta fase */
  tf: number;
  /** minuto de jogo mostrado no placar, 0 a 90+ (com fração), e o de acréscimo (0 = ainda no tempo normal) */
  minuto: number;
  acrescimo: number;
  tempo: 1 | 2;
  placar: [number, number];
  /** decisão por pênaltis: cobranças de cada time (true = fez); null = não houve */
  disputa: [boolean[], boolean[]] | null;
  /** pra onde cada time ataca: 1 = direita (+x), -1 = esquerda */
  ataque: [1 | -1, 1 | -1];
  bola: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  /** quem está com a bola; -1 = solta */
  dono: number;
  j: JogadorQ[];
  /** de quem é a bola parada (jogador que cobra) ou -1 */
  cobrador: number;
  /** de cada pessoa, na ordem de Partida.pessoas: quem controla (-1 = ninguém) e a força do chute sendo segurada (0 a 1) */
  sel: number[];
  carga: number[];
  /** últimos lances (os novos no fim) */
  lances: Lance[];
}

/** Um personagem escalado. */
export interface Escalado {
  nome: string;
  fr: string;
  /** endereço da imagem já resolvido; '' = sem imagem (aparece a inicial) */
  img: string;
  at: Atributos;
}
