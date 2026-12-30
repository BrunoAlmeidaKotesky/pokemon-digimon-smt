// Contrato dos modos de bolinhas (corrida automática e pilotada): a pista, a corrida e o que cada aparelho manda.
// Tudo em src/bolinhas é puro e determinístico: a mesma semente dá a mesma pista e a mesma corrida em qualquer
// navegador (só + - * / e Math.sqrt, que o padrão IEEE fixa bit a bit; seno e cosseno vêm de mat.ts).

export type Tamanho = 'curta' | 'media' | 'longa';
export type Dificuldade = 'facil' | 'media' | 'dificil';

/** O que define uma pista inteira: viaja pela rede no lugar da geometria. */
export interface PistaCfg {
  semente: number;
  tamanho: Tamanho;
  dificuldade: Dificuldade;
}

/** Resultado da corrida automática, pelo índice da bolinha (0 a n-1). */
export interface ResultadoCorrida {
  /** índices na ordem de chegada (todas chegam) */
  ordem: number[];
  /** tempo de cada bolinha em ms, pelo índice */
  tempos: number[];
  /** ms da largada até a última chegar */
  duracao: number;
}

/**
 * O estado de uma bolinha pilotada na rede: x, y, z, vx, vy, vz e o progresso na pista (metros desde a largada).
 * Sempre 7 números finitos.
 */
export type EstadoBolinha = readonly [number, number, number, number, number, number, number];

/** Quem está dentro de cada bolinha, pra cena. */
export interface Corredor {
  id: string;
  nome: string;
  /** endereço da imagem já resolvido ('' = sem imagem: aparece a inicial) */
  img: string;
  /** cor da bolinha (CSS) */
  cor: string;
}

/** Versão da física e do gerador: aparelho com outra versão veria outra corrida (a tela avisa). Mudou algo aqui, some 1. */
export const VERSAO_BOLINHAS = 1;
/** Contagem regressiva antes da largada. */
export const CONTAGEM_MS = 4000;
/** Máximo de bolinhas numa corrida automática. */
export const MAX_BOLINHAS = 40;

/** Céus prontos (desenhados pela própria cena, sem baixar nada). */
export const CEUS = ['dia', 'entardecer', 'noite', 'espaco', 'doce', 'vulcao', 'fundodomar'] as const;
export type Ceu = (typeof CEUS)[number];
export const NOME_CEU: Record<Ceu, string> = {
  dia: 'Dia claro', entardecer: 'Pôr do sol', noite: 'Noite estrelada', espaco: 'Espaço', doce: 'Algodão-doce',
  vulcao: 'Vulcão', fundodomar: 'Fundo do mar',
};
/** O que o host configura: um céu pronto ou um sorteado por corrida. */
export type CeuCfg = Ceu | 'sorteado';
/** O céu de uma corrida: o configurado ou, no sorteado, um que sai da semente da pista (igual pra todos). */
export const ceuDa = (c: CeuCfg, semente: number): Ceu => (c === 'sorteado' ? (CEUS[semente % CEUS.length] as Ceu) : c);
