// A bola solta: rola com atrito, quica, faz curva. Os chutes saem de contas fechadas em cima destas constantes.
import { PASSOS_S } from './tipos';

export const H = 1 / PASSOS_S;
export const G = 22;
/** raio da bola, e quanto ela freia rolando (por segundo) */
export const RAIO = 0.62;
export const ATRITO = 6.5;
const QUIQUE = 0.55;

export interface Bola {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** curva: quanto a direção gira por segundo (radianos), enquanto não toca em ninguém */
  giro: number;
}
/** Um passo; devolve se quicou forte (pra tela e pro som). */
export function rolar(b: Bola, h = H): boolean {
  let quicou = false;
  b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
  if (b.giro) {
    const c = Math.cos(b.giro * h), s = Math.sin(b.giro * h), vx = b.vx;
    b.vx = vx * c - b.vy * s; b.vy = vx * s + b.vy * c;
  }
  if (b.z > 0 || b.vz > 0) {
    b.vz -= G * h;
    if (b.z <= 0) {
      b.z = 0;
      quicou = b.vz < -5;
      b.vz = b.vz < -3 ? -b.vz * QUIQUE : 0;
      b.vx *= 0.82; b.vy *= 0.82; b.giro *= 0.4;
    }
  } else {
    b.z = 0;
    const v = Math.hypot(b.vx, b.vy), f = v > 0 ? Math.max(0, v - ATRITO * h) / v : 0;
    b.vx *= f; b.vy *= f;
  }
  return quicou;
}

/** Onde a bola vai estar: amostras de PREVE_DT em PREVE_DT segundos, se ninguém tocar nela. */
export const PREVE_DT = 0.1;
export const PREVE_N = 30;
export interface Ponto { x: number; y: number; z: number }
export function prever(b: Bola, saida: Ponto[]) {
  const c = { ...b };
  for (let i = 0; i < PREVE_N; i++) {
    const p = saida[i]!;
    p.x = c.x; p.y = c.y; p.z = c.z;
    // passo mais largo que o da simulação: é só uma previsão
    for (let k = 0; k < 3; k++) rolar(c, PREVE_DT / 3);
  }
}
/** Velocidade de saída pra um passe rasteiro andar `d` e chegar com `chega`, e o tempo que leva. */
export function rasteiro(d: number, chega: number, max: number): { v: number; t: number } {
  const v = Math.min(max, Math.sqrt(chega * chega + 2 * ATRITO * d));
  const fim = Math.sqrt(Math.max(0, v * v - 2 * ATRITO * d));
  return { v, t: (v - fim) / ATRITO };
}
/** Velocidade pra cima que faz a bola passar na altura z2 depois de t segundos, saindo de z1. */
export const subida = (z1: number, z2: number, t: number) => (z2 - z1) / t + 0.5 * G * t;
