// As placas de propaganda em volta do campo: o host (ou quem joga sem sala) escreve as mensagens. Lógica pura.
import { limparItens, type LimitesItens } from '../online/itens';

export const LIMITES_PLACAS: LimitesItens = {
  min: 1, max: 12, maxTexto: 28, novo: 'Sua mensagem aqui',
  padrao: ['JOGO LIMPO', 'VAI, TIME!', 'CRAQUE É CRAQUE', 'OLÊ, OLÊ', 'BOLA NO CHÃO', 'HOJE TEM GOL'],
};
/** O que veio guardado ou da rede, limpo e nos limites; sem nada que preste, as mensagens padrão. */
export const limparPlacas = (x: unknown): string[] => limparItens(x, LIMITES_PLACAS);
export const placasPadrao = (l: readonly string[]) => l.length === LIMITES_PLACAS.padrao.length && l.every((x, i) => x === LIMITES_PLACAS.padrao[i]);
