// Matemática determinística dos modos de bolinhas. O padrão do JavaScript deixa Math.sin, Math.pow, Math.hypot e outras
// variarem de um navegador pro outro; a corrida precisa sair igual em todos os aparelhos. Aqui só entram + - * /,
// Math.sqrt, Math.floor, Math.abs e Math.imul, que são exatas. determinismo.test.ts confere que ninguém usa as outras.

export const PI = 3.141592653589793;
const VOLTA = 2 * PI;

/** Seno por série de Taylor, com o ângulo reduzido a [-π/2, π/2] (erro menor que 1e-9). */
export function seno(x: number): number {
  let a = x - VOLTA * Math.floor(x / VOLTA + 0.5);
  if (a > PI / 2) a = PI - a;
  else if (a < -PI / 2) a = -PI - a;
  const q = a * a;
  return a * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - (q / 156) * (1 - q / 210)))))));
}
export const cosseno = (x: number): number => seno(x + PI / 2);

/** Sorteio com semente (mulberry32): só contas inteiras de 32 bits. */
export function sorteador(semente: number): () => number {
  let a = semente | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const limitar = (x: number, min: number, max: number): number => (x < min ? min : x > max ? max : x);
