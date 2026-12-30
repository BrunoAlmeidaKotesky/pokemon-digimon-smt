import { expect, it } from 'vitest';
import { sortearPista } from './corrida';
import { sorteador } from './mat';
import { Rivais } from './rivais';

const pista = sortearPista(sorteador(3), 'curta', 'facil');

it('largam parados ao lado da primeira vaga, correm e chegam todos', () => {
  const r = new Rivais(pista, 9, 4, 'normal');
  const largada = [0, 1, 2, 3].map(i => r.estado(i));
  r.avancar(-3000);
  expect([0, 1, 2, 3].map(i => r.estado(i))).toEqual(largada);
  // ninguém nasce em cima de ninguém
  expect(new Set(largada.map(e => `${e[0].toFixed(2)},${e[2].toFixed(2)}`)).size).toBe(4);
  r.avancar(3000);
  for (let i = 0; i < 4; i++) {
    expect(r.estado(i).every(Number.isFinite)).toBe(true);
    expect(r.estado(i)[6]).toBeGreaterThan(largada[i]![6]);
    expect(r.chegou(i)).toBeNull();
  }
  r.terminar();
  for (let i = 0; i < 4; i++) expect(r.chegou(i)).toBeGreaterThan(5000);
});

it('avançar aos poucos ou de uma vez dá a mesma corrida; o nível muda o tempo', () => {
  const tempos = (nivel: 'calmo' | 'normal' | 'veloz', passo: number) => {
    const r = new Rivais(pista, 9, 3, nivel);
    for (let t = 0; t < 90_000; t += passo) r.avancar(t);
    r.terminar();
    return [0, 1, 2].map(i => r.chegou(i)!);
  };
  const normal = tempos('normal', 17);
  expect(tempos('normal', 30_000)).toEqual(normal);
  const melhor = (l: number[]) => Math.min(...l);
  expect(melhor(tempos('calmo', 1000))).toBeGreaterThan(melhor(normal));
  expect(melhor(tempos('veloz', 1000))).toBeLessThan(melhor(normal));
});

it('a bolinha de quem joga empurra as do computador', () => {
  const livre = new Rivais(pista, 9, 1, 'normal'), batido = new Rivais(pista, 9, 1, 'normal');
  const e = livre.estado(0);
  livre.avancar(500);
  batido.avancar(500, [e[0] - 0.4, e[1], e[2], 6, 0, 0, 0]);
  expect(batido.estado(0)[0]).toBeGreaterThan(livre.estado(0)[0]);
});
