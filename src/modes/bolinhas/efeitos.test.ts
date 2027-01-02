import { describe, expect, it } from 'vitest';
import { CEUS } from '../../bolinhas/tipos';
import { lerPanorama, rumoDoSol, SOL_MINIMO, TEMAS } from './ceus';
import { Batidas, Mola, rampa, ruido, Tremor, TREMOR_S } from './efeitos';

describe('efeitos das bolinhas', () => {
  it('rampa e ruído ficam na faixa, e o ruído não dá salto', () => {
    expect([rampa(0, 2, 4), rampa(3, 2, 4), rampa(9, 2, 4)]).toEqual([0, 0.5, 1]);
    for (let t = 0; t < 40; t += 0.05) {
      expect(Math.abs(ruido(t, 1))).toBeLessThanOrEqual(1);
      expect(Math.abs(ruido(t + 0.05, 1) - ruido(t, 1))).toBeLessThan(0.2);
    }
  });
  it('tremor: fraco quase não aparece, acaba no prazo e não passa do máximo', () => {
    const t = new Tremor();
    expect(t.andar(0.016)).toBeNull();
    for (let i = 0; i < 9; i++) t.bater(0.5);
    expect(t.trauma).toBe(1);
    let s = 0;
    for (let d = t.andar(1 / 60); d; d = t.andar(1 / 60)) { s += 1 / 60; expect(Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.gira))).toBeLessThanOrEqual(1); }
    expect(s).toBeLessThanOrEqual(TREMOR_S + 0.04);
    t.bater(0.2);
    expect(Math.abs(t.andar(0.016)!.x)).toBeLessThan(0.05);
  });
  it('mola: amassa, volta esticando e para, com quadro curto ou comprido', () => {
    for (const dt of [1 / 144, 1 / 60, 0.1]) {
      const m = new Mola();
      m.bater(-1);
      let min = 0, max = 0;
      for (let t = 0; t < 1.5; t += dt) { const x = m.andar(dt); min = Math.min(min, x); max = Math.max(max, x); }
      if (dt < 0.05) { expect(min).toBeLessThan(-0.12); expect(max).toBeGreaterThan(0.02); }
      expect(min).toBeGreaterThanOrEqual(-0.34);
      expect(m.x).toBe(0);
    }
  });
  it('batida sai da mudança brusca de velocidade; gravidade, começo e volta pra pista não contam', () => {
    const b = new Batidas(2);
    expect(b.ler(0, 0, 9, 0)).toBe(0);
    expect(b.ler(0, 0.3, 8.6, 0)).toBe(0);
    expect(b.ler(0, 0.3, -2, 0)).toBeGreaterThan(0.5);
    expect(b.ny).toBeCloseTo(-1);
    expect(b.ler(0, 20, 0, 0, true)).toBe(0);
    expect(b.ler(1, 5, 0, 0)).toBe(0);
    expect(b.ler(1, 0, 0, 0)).toBeGreaterThan(0);
  });
});

describe('luz de cada céu', () => {
  it('vem de onde o sol está pintado, e nunca rente ao chão', () => {
    // meio do panorama na altura do horizonte = +x
    const [x, , z] = rumoDoSol(1024, 200);
    expect(x).toBeGreaterThan(0.5);
    expect(z).toBeCloseTo(0);
    for (const c of CEUS) {
      const r = rumoDoSol(...TEMAS[c].solEm);
      expect(Math.hypot(...r), c).toBeCloseTo(1);
      expect(r[1], c).toBeGreaterThanOrEqual(Math.sin(SOL_MINIMO) - 1e-9);
    }
    expect(rumoDoSol(1000, 900)[1]).toBeCloseTo(Math.sin(SOL_MINIMO));
  });
  it('na imagem do usuário, o sol é o ponto mais claro e a neblina é a cor do horizonte', () => {
    const w = 64, h = 32, px = new Uint8ClampedArray(w * h * 4).fill(40);
    for (let x = 0; x < w; x++) for (let y = 15; y < 18; y++) px.set([200, 100, 50, 255], (y * w + x) * 4);
    for (const [x, y] of [[20, 6], [21, 6], [20, 7], [21, 7]] as const) px.set([255, 255, 255, 255], (y * w + x) * 4);
    const r = lerPanorama(px, w, h);
    expect(r.sol[0] / 2048).toBeCloseTo(21 / w, 1);
    expect(r.sol[1] / 1024).toBeCloseTo(7 / h, 1);
    expect(r.neblina).toBe('#c86432');
  });
});
