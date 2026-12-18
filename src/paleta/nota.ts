// Nota do modo Paleta: cada casa é uma região da figura (uma cor real), e a cor montada nela ganha de 0 a 10 pela
// distância até a cor real da região, no OKLab. A nota da rodada é a média das regiões.
import { distancia, hexParaLab, lch, nomeDaCor, type Lab } from './cor.ts';

/** Nota 10 a uma distância 0; a curva cai devagar no começo e rápido depois (ver notaDaCor). */
export const ESCALA = 0.16;
export const CURVA = 1.6;

/**
 * Nota de uma cor (0 a 10) pela distância ΔE no OKLab: 10·e^-(d/0,16)^1,6. Na prática: 0,02 (quase igual) ≈ 9,6;
 * 0,04 ≈ 9,0; 0,08 (mesma cor, tom um pouco diferente) ≈ 7,2; 0,15 ≈ 4,1; 0,25 (outra cor) ≈ 1,3; 0,35 ≈ 0,3.
 */
export function notaDaCor(d: number): number {
  return 10 * Math.exp(-((Math.max(0, d) / ESCALA) ** CURVA));
}

/** Uma região: a distância entre a cor real dela e a que a pessoa pôs na casa dela, e a nota (0 a 10). */
export interface Par {
  d: number;
  nota: number;
}

/**
 * Compara casa com região: a casa `i` é a região `i` da figura, então a cor montada `i` vale contra a cor real `i`
 * (sem pareamento: pôr a cor certa na parte errada não vale). Casa que faltar ganha 0.
 */
export function comparar(real: readonly string[], chute: readonly string[]): Par[] {
  return real.map((r, i) => {
    const c = chute[i];
    if (c === undefined) return { d: 1, nota: 0 };
    const d = distancia(hexParaLab(r), hexParaLab(c));
    return { d, nota: notaDaCor(d) };
  });
}

/** Nota da rodada: a média das notas das regiões (0 a 10). */
export const notaDaRodada = (pares: readonly Par[]): number => (pares.length ? pares.reduce((s, p) => s + p.nota, 0) / pares.length : 0);

/** Nota pra mostrar: uma casa decimal, com vírgula ("7,4"). */
export const fmtNota = (n: number): string => (Math.round(n * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * O que mais separa a cor montada da real, em palavras: claridade, croma (viva x apagada) e matiz (com a família da cor
 * real). Até duas diferenças, a maior primeiro; quase igual = "quase igual".
 */
export function dica(real: string, chute: string): string {
  const r: Lab = hexParaLab(real), c: Lab = hexParaLab(chute);
  if (distancia(r, c) < 0.03) return 'quase igual';
  const a = lch(r), b = lch(c);
  const dh = ((b.h - a.h + 540) % 360) - 180;
  // diferença de matiz em unidades de distância (o ΔH do CIELAB): conta pouco em cor quase sem croma
  const dH = 2 * Math.sqrt(a.c * b.c) * Math.sin(((dh / 2) * Math.PI) / 180);
  const partes = [
    { v: Math.abs(b.l - a.l), t: b.l > a.l ? 'mais clara' : 'mais escura' },
    { v: Math.abs(b.c - a.c), t: b.c > a.c ? 'mais viva' : 'mais apagada' },
    { v: Math.abs(dH), t: `outro tom (a real puxa pro ${nomeDaCor(r)})` },
  ].filter(p => p.v >= 0.025).sort((x, y) => y.v - x.v).slice(0, 2);
  return partes.length ? partes.map(p => p.t).join(' e ') : 'quase igual';
}
