// Pilote a bolinha: onde está cada bolinha dos outros na corrida da vez, fora da visão da sala (chega umas 15 vezes por
// segundo). A cena lê a cada quadro, então aqui não tem aviso de mudança: só o último estado de cada um e quando chegou.
import type { EstadoBolinha } from '../bolinhas/tipos';
import type { PosicaoRede } from './types';

const mapa = new Map<string, { e: EstadoBolinha; em: number }>();
let deQual = '';

/** Guarda as posições da corrida `chave` (outra corrida: as de antes saem). A de `eu` fica de fora: já está na tela. */
export function receberPosicoes(chave: string, lista: readonly PosicaoRede[], eu: string, em = Date.now()): void {
  if (chave !== deQual) {
    mapa.clear();
    deQual = chave;
  }
  for (const [id, ...e] of lista) if (id !== eu) mapa.set(id, { e, em });
}
export const lerPosicoes = (): ReadonlyMap<string, { e: EstadoBolinha; em: number }> => mapa;
export function limparPosicoes(): void {
  mapa.clear();
  deQual = '';
}
export const chaveCorrida = (jogo: number, corrida: number): string => `${jogo}:${corrida}`;
/** Arredonda pra mandar (centímetros bastam, e a mensagem fica pequena). */
export const arredondar = (e: EstadoBolinha): EstadoBolinha => e.map(n => Math.round(n * 100) / 100) as unknown as EstadoBolinha;
