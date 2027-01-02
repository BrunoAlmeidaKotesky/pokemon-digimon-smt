// A câmera atrás da bolinha no Empurra-empurra: vira com o comando, não com o empurrão; e o comando da tela vira mundo.
import { describe, expect, it } from 'vitest';
import { VEL } from '../../bolinhas/ringue';
import { GIRO, girar, mira, naBorda, naVista, noMundo, rumoPara, type Rumo } from './rumo';

/** quanto virou (graus, positivo pra direita) de `a` pra `b` */
const virou = (a: Rumo, b: Rumo) => { const v = naVista(a, b.x, b.z); return (Math.atan2(v.lado, v.frente) * 180) / Math.PI; };
/** `s` segundos com o comando; a velocidade é a que o comando causa, ou a de fora */
function andar(r: Rumo, c: { x: number; y: number }, s: number, fora?: { x: number; z: number }, fps = 60): Rumo {
  for (let i = 0; i < Math.round(s * fps); i++) {
    const d = noMundo(r, c), v = fora ?? { x: d.x * VEL, z: d.z * VEL };
    r = girar(r, c, v.x, v.z, 1 / fps);
  }
  return r;
}
const FRENTE = { x: 0, y: 1 }, ESQ = { x: -1, y: 0 }, DIR = { x: 1, y: 0 }, RE = { x: 0, y: -1 }, NADA = { x: 0, y: 0 };

describe('comando relativo à câmera', () => {
  it('cima é pra onde a câmera olha, lados são os lados dela', () => {
    // olhando pra +z, a direita da tela é -x
    expect(noMundo(rumoPara(0, 5), FRENTE)).toEqual({ x: 0, z: 1 });
    expect(noMundo(rumoPara(0, 5), DIR)).toEqual({ x: -1, z: 0 });
    expect(noMundo(rumoPara(3, 0), FRENTE)).toEqual({ x: 1, z: 0 });
    expect(noMundo(rumoPara(3, 0), DIR)).toEqual({ x: 0, z: 1 });
    expect(rumoPara(0, 0)).toMatchObject({ x: 0, z: 1 });
  });
  it('o tamanho do comando não muda em rumo nenhum', () => {
    for (let g = 0; g < 6; g += 0.7) { const m = noMundo(rumoPara(Math.sin(g), Math.cos(g)), { x: 0.3, y: -0.4 }); expect(Math.hypot(m.x, m.z)).toBeCloseTo(0.5); }
  });
  it('impulso sem direção sai pra frente da câmera; com direção, pra ela', () => {
    const r = rumoPara(1, 1), m = mira(r, NADA);
    expect(Math.hypot(m.x, m.z)).toBeGreaterThan(0.25);
    expect(m.x).toBeCloseTo(m.z);
    expect(mira(r, ESQ)).toEqual(noMundo(r, ESQ));
  });
});

describe('giro da câmera', () => {
  const r = rumoPara(0.6, 0.8);
  it('pro lado vira pra esse lado, começando macio; torto pra frente vira pouco', () => {
    expect(virou(r, andar(r, DIR, 1))).toBeGreaterThan(90);
    expect(virou(r, andar(r, DIR, 1))).toBeLessThan((GIRO * 180) / Math.PI);
    expect(virou(r, andar(r, ESQ, 1))).toBeCloseTo(-virou(r, andar(r, DIR, 1)));
    expect(virou(r, andar(r, DIR, 1 / 60))).toBeLessThan(0.5);
    const torto = virou(r, andar(r, { x: 0.3, y: 0.95 }, 0.5));
    expect(torto).toBeGreaterThan(5);
    expect(torto).toBeLessThan(25);
  });
  it('pra frente, parado e de ré não vira', () => {
    for (const c of [FRENTE, NADA, RE, { x: 0.7, y: -0.72 }]) expect(Math.abs(virou(r, andar(r, c, 2)))).toBeLessThan(2);
  });
  it('levar um empurrão não vira a câmera, com ou sem comando', () => {
    for (const fora of [{ x: -9, z: -12 }, { x: 12, z: -9 }, { x: -12, z: 9 }]) {
      expect(virou(r, andar(r, NADA, 1, fora))).toBeCloseTo(0);
      expect(virou(r, andar(r, FRENTE, 1, fora))).toBeCloseTo(0);
      // mandando pro lado, ela obedece a pessoa: nunca vira pro lado do empurrão
      expect(virou(r, andar(r, DIR, 0.5, fora))).toBeGreaterThan(10);
      expect(virou(r, andar(r, DIR, 0.5, fora))).toBeLessThanOrEqual(virou(r, andar(r, DIR, 0.5)) + 0.01);
    }
  });
  it('soltou, para logo', () => {
    const a = andar(r, DIR, 0.6), b = andar(a, NADA, 1);
    expect(Math.abs(virou(a, b))).toBeLessThan(14);
    expect(Math.abs(b.giro)).toBeLessThan(0.01);
  });
  it('dá no mesmo em tela lenta e rápida', () => {
    expect(Math.abs(virou(andar(r, DIR, 1, undefined, 30), andar(r, DIR, 1, undefined, 120)))).toBeLessThan(5);
  });
});

it('seta na borda: atrás vai pra baixo, direita pra direita', () => {
  const b = (l: number, f: number) => naBorda(l, f, 50, 60, 10, 10, 90, 90);
  expect(b(0, -4)).toEqual({ x: 50, y: 90 });
  expect(b(4, 0)).toEqual({ x: 90, y: 60 });
  expect(b(-4, 0)).toEqual({ x: 10, y: 60 });
  const c = b(3, -3);
  expect(c.x).toBeCloseTo(80); expect(c.y).toBeCloseTo(90);
});
