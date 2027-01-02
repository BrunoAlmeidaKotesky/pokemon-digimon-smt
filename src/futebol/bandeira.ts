// A bandeira que cada time desenha antes da partida: o pedaço da folha que vale e o nome do quadro na rede. Lógica pura.
import type { Time } from './tipos';

/** A folha do quadro é quadrada; a bandeira é a faixa do meio, três por dois. */
export const AREA_BANDEIRA = { x: 0, y: 1 / 6, w: 1, h: 2 / 3 } as const;
/** O quadro (canal dos traços) e a imagem da bandeira de um time, neste jogo da sala. */
export const canalBandeira = (jogo: number, time: Time) => `bd:${jogo}:${time}`;
/** O que a bandeira de cada time mostra (data URL); '' = não desenharam, vale a listrada na cor do time. */
export type Bandeiras = readonly [string, string];
export const SEM_BANDEIRA: Bandeiras = ['', ''];
