import { describe, expect, it } from 'vitest';
import { campoPara } from '../../futebol/campo';
import type { QuadroFut } from '../../futebol/tipos';
import { Camera } from './camera';
import { presenca } from './destaque';
import { ola } from './festa';
import { validarBandeiras } from './local';
import { deitar, Folego, LUZES } from './luz';
import { onda } from './pano';

const quadro = (x: number, y: number) => ({ fase: 'jogo', bola: { x, y, z: 0, vx: 0, vy: 0, vz: 0 } }) as unknown as QuadroFut;
function camera(n = 5) {
  const c = campoPara(n), cam = new Camera(c), q = quadro(c.L / 2, c.P / 2);
  cam.medir(1280, 720, 40, 20, 0);
  cam.seguir(q, 0.016, true);
  return { c, cam, q };
}

describe('enfeites do futebol', () => {
  it('sombra: começa no pé da figura e cai pro lado da luz, com tamanho que dá pra ver', () => {
    const { c, cam } = camera();
    for (const luz of Object.values(LUZES)) for (const s of luz.sombras) {
      const x = c.L / 2, y = c.P / 2, m = deitar(cam, x, y, s, 3), pe = cam.p(x, y), h = 3 * pe.k;
      expect([m[4], m[5]]).toEqual([pe.x, pe.y]);
      // a cabeça (altura toda pra cima na figura) vai parar no chão, no ponto da sombra
      const ponta = cam.p(x + s[0] * 3, y + s[1] * 3);
      expect(m[4] - h * m[2]).toBeCloseTo(ponta.x);
      expect(m[5] - h * m[3]).toBeCloseTo(ponta.y);
      expect(Math.sign(ponta.x - pe.x)).toBe(Math.sign(s[0]));
      expect(Math.abs(ponta.y - pe.y)).toBeGreaterThan(h * 0.15);
    }
  });
  it('aparelho lento perde os enfeites aos poucos; engasgo solto e troca de aba não contam', () => {
    const rapido = new Folego(), lento = new Folego();
    for (let i = 0; i < 600; i++) { rapido.medir(i % 50 ? 0.016 : 0.3); lento.medir(0.05); }
    expect(rapido.nivel).toBe(2);
    expect(lento.nivel).toBe(0);
    const voltou = new Folego();
    for (let i = 0; i < 200; i++) voltou.medir(1.5);
    expect(voltou.nivel).toBe(2);
  });
  it('ola: uma onda só, que anda e fica entre 0 e 1', () => {
    const pico = (t: number) => { let m = 0, onde = 0; for (let x = 0; x <= 100; x += 0.5) { const v = ola(x, t, 100); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); if (v > m) { m = v; onde = x; } } return { m, onde }; };
    const a = pico(3), b = pico(3.5);
    expect(a.m).toBeGreaterThan(0.9);
    expect(b.onde - a.onde).toBeCloseTo(17, 0);
  });
  it('quadro do gol: espera a bola entrar, aparece inteiro e sai antes da saída de bola', () => {
    expect([presenca(0), presenca(0.5), presenca(1.6), presenca(2.8), presenca(9)]).toEqual([0, 0, 1, 0, 0]);
  });
  it('pano: preso no mastro, solto na ponta', () => {
    for (let t = 0; t < 7; t += 0.1) expect(Math.abs(onda(0, t))).toBe(0);
    expect(Math.max(...Array.from({ length: 70 }, (_, i) => Math.abs(onda(1, i / 10))))).toBeGreaterThan(0.95);
  });
  it('bandeira guardada no aparelho: o que não presta vira a lisa', () => {
    const img = 'data:image/webp;base64,AAAA', lisa = { img: '', ops: [] }, traco = { t: 'add', id: 'eu:1', obj: { type: 'TracoQuadro' } };
    for (const x of [null, 3, {}, [{ img: 'https://x/y.png', ops: [traco] }]]) expect(validarBandeiras(x)).toEqual([lisa, lisa]);
    expect(validarBandeiras([null, { img, ops: [traco, { t: 'add', id: 'eu:2', obj: { type: 'image', src: 'https://x/y.png' } }, 7] }])).toEqual([lisa, { img, ops: [traco] }]);
  });
  it('tranco: a câmera é jogada pro lado e volta sozinha, sem passar do limite', () => {
    const { c, cam, q } = camera(), x = cam.x;
    for (let i = 0; i < 20; i++) cam.tranco(1, 0.02);
    cam.seguir(q, 0.001, false);
    expect(cam.x - x).toBeGreaterThan(0.5);
    expect(cam.x - x).toBeLessThanOrEqual(1.2);
    for (let i = 0; i < 90; i++) cam.seguir(q, 0.016, false);
    expect(cam.x).toBeCloseTo(c.L / 2, 2);
  });
});
