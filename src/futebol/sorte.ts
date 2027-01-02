// Sorteio com semente: a mesma partida de teste sai sempre igual.
export type Sorte = () => number;

export function sorteDe(semente: number): Sorte {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Sino em volta de 0, entre -1 e 1 (soma de três sorteios). */
export const sino = (r: Sorte) => ((r() + r() + r()) / 3 - 0.5) * 2;
export const limitar = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
