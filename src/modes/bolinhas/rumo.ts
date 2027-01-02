// Pra onde a câmera do Empurra-empurra olha, e o comando da tela virado pro mundo. Só contas, sem Three.js.
// A câmera vai atrás da bolinha e vira pro lado que a pessoa MANDA ir. A velocidade sozinha não vira nada: um empurrão joga
// a bolinha pra trás ou de lado, e girar por causa dele deixaria a pessoa sem saber pra que lado fica a arena.
import { VEL } from '../../bolinhas/ringue';
import type { Comando } from './controles';

/** a direção da câmera no chão (x e z, tamanho 1) e quanto ela está girando agora (rad/s, positivo pra direita) */
export interface Rumo { x: number; z: number; giro: number }

/** giro (rad/s) de quem manda a bolinha direto pro lado e consegue ir */
export const GIRO = 2.3;
/** parte do giro que vale mesmo sem sair do lugar (encostado em alguém, ou levando um empurrão) */
const PRESO = 0.4;
/** o impulso sem direção apertada sai pra frente: um toque no comando que só aponta (a física ignora menos que 0,2) */
const TOQUE = 0.3;

/** Olhando pra (x, z); sem direção, pra +z. */
export function rumoPara(x: number, z: number): Rumo {
  const q = Math.hypot(x, z);
  return q > 0.01 ? { x: x / q, z: z / q, giro: 0 } : { x: 0, z: 1, giro: 0 };
}

/** O comando da tela (x pra direita, y pra frente) em eixos do mundo. A direita de quem olha pra (x, z) é (-z, x). */
export function noMundo(r: Rumo, c: Comando): { x: number; z: number } {
  return { x: r.x * c.y - r.z * c.x + 0, z: r.z * c.y + r.x * c.x + 0 };
}
/** O que mandar junto do impulso: o comando de agora ou, sem nenhum, pra onde a câmera olha. */
export function mira(r: Rumo, c: Comando): { x: number; z: number } {
  return noMundo(r, Math.hypot(c.x, c.y) > 0.2 ? c : { x: 0, y: TOQUE });
}

/** Quanto o ângulo do comando vira a câmera: nada pra frente, tudo pro lado, nada de ré (senão ela não pararia de rodar). */
function ganho(a: number): number {
  const m = Math.abs(a);
  return m <= Math.PI / 2 ? Math.sin(m) : Math.max(0, 1 - (m - Math.PI / 2) / (Math.PI / 4));
}

/** O rumo depois de `dt` segundos com o comando `c` e a bolinha a (vx, vz). */
export function girar(r: Rumo, c: Comando, vx: number, vz: number, dt: number): Rumo {
  const t = Math.min(1, Math.hypot(c.x, c.y));
  let quer = 0;
  if (t > 0.1) {
    const a = Math.atan2(c.x, c.y), d = noMundo(r, c), q = Math.hypot(d.x, d.z);
    // só conta a velocidade que vai pra onde a pessoa mandou
    const anda = Math.min(1, Math.max(0, (vx * d.x + vz * d.z) / q / (VEL * t)));
    quer = Math.sign(a) * GIRO * t * ganho(a) * (PRESO + (1 - PRESO) * anda);
  }
  const giro = r.giro + (quer - r.giro) * (1 - Math.exp(-dt * (quer ? 8 : 14)));
  const g = giro * dt, s = Math.sin(g), k = Math.cos(g);
  const x = r.x * k - r.z * s, z = r.z * k + r.x * s, q = Math.hypot(x, z) || 1;
  return { x: x / q, z: z / q, giro };
}

/** Onde um ponto do mundo fica pra quem olha pra `r`: quanto pra direita e quanto pra frente. */
export function naVista(r: Rumo, dx: number, dz: number): { lado: number; frente: number } {
  return { lado: dz * r.x - dx * r.z + 0, frente: dx * r.x + dz * r.z + 0 };
}
/** Onde pôr na borda da tela (o retângulo de x0, y0 a x1, y1, saindo de cx, cy) a seta pra quem está fora da vista. */
export function naBorda(lado: number, frente: number, cx: number, cy: number, x0: number, y0: number, x1: number, y1: number): { x: number; y: number } {
  const q = Math.hypot(lado, frente) || 1, dx = lado / q, dy = -frente / q;
  const tx = dx > 1e-6 ? (x1 - cx) / dx : dx < -1e-6 ? (x0 - cx) / dx : Infinity, ty = dy > 1e-6 ? (y1 - cy) / dy : dy < -1e-6 ? (y0 - cy) / dy : Infinity;
  const t = Math.max(0, Math.min(tx, ty));
  return { x: cx + dx * t, y: cy + dy * t };
}
