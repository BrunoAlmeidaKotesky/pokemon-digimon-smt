import { describe, expect, it } from 'vitest';
import { campoPara } from '../../futebol/campo';
import type { QuadroFut } from '../../futebol/tipos';
import { Camera } from './camera';
import { medida, reservas } from './hud';

const TELAS = [['computador', 1280, 790, false], ['notebook', 1366, 640, false], ['celular em pé', 390, 844, true], ['celular deitado', 844, 390, true]] as const;
const quadro = (x: number, y: number, fase = 'jogo') => ({ fase, bola: { x, y, z: 0.5, vx: 0, vy: 0, vz: 0 } }) as unknown as QuadroFut;

describe.each(TELAS)('câmera no %s', (_, W, H, toque) => {
  const r = reservas(medida(W, H, 1, toque));
  const mirar = (n: number, fx: number, fy: number) => {
    const c = campoPara(n), cam = new Camera(c);
    cam.medir(W, H, r.topo, r.baixo, r.lados);
    cam.seguir(quadro(c.L * fx, c.P * fy), 0.016, true);
    return { c, cam };
  };
  it('a bola fica sempre na tela, fora da faixa dos botões, em qualquer canto do campo', () => {
    for (let n = 2; n <= 11; n++) for (const fx of [0, 0.3, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
      const { c, cam } = mirar(n, fx, fy), p = cam.p(c.L * fx, c.P * fy, 0.5);
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(W);
      expect(p.y).toBeGreaterThan(r.topo * 0.6); expect(p.y).toBeLessThan(H - r.baixo);
    }
  });
  it('com a bola do meio pra lá, as placas do fundo aparecem inteiras', () => {
    for (let n = 2; n <= 11; n++) for (const fy of [0.6, 1]) {
      const { c, cam } = mirar(n, 0.5, fy);
      expect(cam.sy(c.P + 4.6, 2.5), `${n} por time, bola em ${fy}`).toBeGreaterThan(0);
    }
  });
});
