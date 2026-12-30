// Tipos do quadro de desenho que o resto do site usa (o contrato) e os internos da interface. Sem Fabric aqui: este
// arquivo entra no pacote principal; o motor (motor.ts) e o Fabric chegam depois, por import() dinâmico.

/**
 * Desenho por cima de uma imagem (a prop `fundo` do Quadro): ela fica inteira e centralizada numa caixa com este tanto
 * do lado da folha, sobrando papel em volta. Quem mostra o desenho depois põe a imagem no mesmo lugar (em CSS, 10% de
 * margem de cada lado e object-fit: contain) e o exportado, transparente, por cima dela.
 */
export const FUNDO_ESCALA = 0.8;

/** Operação no quadro, pra transmitir ao vivo (pela rede, em JSON). `id` é estável e único (prefixo do autor + contador). */
export type OpQuadro =
  /** objeto novo (JSON do Fabric, com o id dentro) */
  | { t: 'add'; id: string; obj: unknown }
  /** objeto mudou (moveu, girou, foi apagado em parte pela borracha...) */
  | { t: 'mod'; id: string; obj: unknown }
  | { t: 'del'; ids: string[] }
  /** limpa tudo (quando há `area`, o quadro manda 'del' com os próprios objetos em vez disto) */
  | { t: 'limpar' };

export interface QuadroHandle {
  /** imagem do desenho: data URL image/webp 512×512 com fundo branco, no máximo ~300 KB (baixa a qualidade até caber; sem webp, png/jpeg). Sem a vista de zoom.
   * Com `fundo`, só os traços, em fundo transparente (webp, ou png menor onde não há webp; nunca jpeg). */
  exportar(): string;
  /** true se nada foi desenhado (ou foi tudo apagado/desfeito); a imagem do `fundo` não conta */
  vazio(): boolean;
  /** apaga tudo e zera o histórico (nova rodada) */
  limpar(): void;
  /** aplica operações que vieram de outro jogador, sem chamar onOperacao de volta (e sem entrar no desfazer local) */
  aplicar(ops: OpQuadro[]): void;
  /** o desenho inteiro como operações 'add' (pra quem entra no meio) */
  serializar(): OpQuadro[];
}

/** Retângulo em frações 0..1 da folha. */
export interface AreaQuadro {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DivisaoQuadro extends AreaQuadro {
  rotulo?: string;
}

export type Ferramenta = 'selecao' | 'pincel' | 'borracha' | 'balde' | 'contagotas' | 'texto' | 'forma' | 'mao';
export type TipoForma = 'linha' | 'seta' | 'retangulo' | 'elipse' | 'triangulo';
/** contorno na cor 1; cheia na cor 1; ambas = contorno na cor 1 e miolo na cor 2 */
export type Preenchimento = 'contorno' | 'cheia' | 'ambas';

/** O que a interface precisa saber do motor pra habilitar botões. */
export interface EstadoMotor {
  desfazer: boolean;
  refazer: boolean;
  /** tem o que o "Limpar" apagar */
  temAlgo: boolean;
  /** quantos objetos (do próprio jogador) estão selecionados */
  selecao: number;
  /** tem algo copiado na área de transferência do quadro */
  copia: boolean;
  /** zoom em relação à folha inteira caber na tela (1 = 100%) */
  zoom: number;
  editandoTexto: boolean;
}

export const ESTADO_INICIAL: EstadoMotor = {
  desfazer: false,
  refazer: false,
  temAlgo: false,
  selecao: 0,
  copia: false,
  zoom: 1,
  editandoTexto: false,
};
