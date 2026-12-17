// Nota do modo Paleta: cada cor da paleta real é pareada com uma das cores montadas (o melhor pareamento, testando
// todas as permutações: são no máximo 5 cores, 120 jeitos) e ganha de 0 a 10 pela distância no OKLab. A nota da
// rodada é a média das cores.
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

/** Uma cor da paleta real e a que ficou pareada com ela. */
export interface Par {
  /** índice na paleta real */
  real: number;
  /** índice nas cores montadas */
  chute: number;
  d: number;
  nota: number;
}

/** Todas as permutações de 0..n-1 (n pequeno). */
function permutacoes(n: number): number[][] {
  if (n <= 0) return [[]];
  const out: number[][] = [];
  for (const p of permutacoes(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

/**
 * O pareamento que dá a maior soma de notas entre a paleta real e as cores montadas (mesmo tamanho). Devolve um par
 * por cor real, na ordem da paleta real. Empate: a primeira permutação achada (resultado fixo pra mesma entrada).
 */
export function parear(real: readonly string[], chute: readonly string[]): Par[] {
  const n = Math.min(real.length, chute.length);
  const lr = real.slice(0, n).map(hexParaLab), lc = chute.slice(0, n).map(hexParaLab);
  const d = lr.map(a => lc.map(b => distancia(a, b)));
  const nt = d.map(l => l.map(notaDaCor));
  let melhor: number[] = [], soma = -1;
  for (const p of permutacoes(n)) {
    let s = 0;
    for (let i = 0; i < n; i++) s += nt[i]![p[i]!]!;
    if (s > soma + 1e-9) { soma = s; melhor = p; }
  }
  return melhor.map((c, i) => ({ real: i, chute: c, d: d[i]![c]!, nota: nt[i]![c]! }));
}

/** Nota da rodada: a média das notas das cores (0 a 10). */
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
