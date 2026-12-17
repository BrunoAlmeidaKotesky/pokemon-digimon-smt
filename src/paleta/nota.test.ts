import { describe, expect, it } from 'vitest';
import { distancia, hexParaLab } from './cor';
import { dica, fmtNota, notaDaCor, notaDaRodada, parear } from './nota';

describe('nota de uma cor', () => {
  it('10 na cor exata, cai com a distância e nunca passa de 10 nem fica negativa', () => {
    expect(notaDaCor(0)).toBe(10);
    expect(notaDaCor(-1)).toBe(10);
    let antes = 10;
    for (let d = 0.01; d < 1; d += 0.01) {
      const n = notaDaCor(d);
      expect(n).toBeLessThan(antes);
      expect(n).toBeGreaterThanOrEqual(0);
      antes = n;
    }
  });

  it('pontos de referência da curva (os mesmos do comentário)', () => {
    expect(notaDaCor(0.02)).toBeCloseTo(9.65, 1);
    expect(notaDaCor(0.04)).toBeCloseTo(8.97, 1);
    expect(notaDaCor(0.08)).toBeCloseTo(7.2, 1);
    expect(notaDaCor(0.15)).toBeCloseTo(4.06, 1);
    expect(notaDaCor(0.25)).toBeCloseTo(1.3, 1);
    expect(notaDaCor(0.35)).toBeLessThan(0.4);
  });
});

describe('pareamento', () => {
  it('ordem trocada não perde ponto: acha a permutação certa', () => {
    const real = ['#d6302a', '#1f6fd1', '#f5d142', '#1a1a1a'];
    const pares = parear(real, ['#1a1a1a', '#f5d142', '#d6302a', '#1f6fd1']);
    expect(pares.map(p => p.chute)).toEqual([2, 3, 1, 0]);
    expect(pares.every(p => p.nota === 10)).toBe(true);
    expect(notaDaRodada(pares)).toBe(10);
  });

  it('maximiza a soma, não a cor mais perto de cada uma (guloso erraria aqui)', () => {
    // cinzas: reais com L 0,5 e 0,7; a pessoa pôs L 0,58 e 0,38. O guloso daria o 0,58 pro primeiro (mais perto) e
    // deixaria o 0,38 pro segundo, longe demais; o melhor é cruzar
    const real = ['#636363', '#9e9e9e'], chute = ['#7b7b7b', '#424242'];
    const pares = parear(real, chute);
    expect(pares.map(p => p.chute)).toEqual([1, 0]);
    const nota = (r: string, c: string) => notaDaCor(distancia(hexParaLab(r), hexParaLab(c)));
    const guloso = nota(real[0]!, chute[0]!) + nota(real[1]!, chute[1]!);
    expect(pares.reduce((s, p) => s + p.nota, 0)).toBeGreaterThan(guloso + 1);
  });

  it('um par por cor real, na ordem da paleta real, com a distância', () => {
    const pares = parear(['#ffffff', '#000000', '#808080'], ['#7f7f7f', '#fefefe', '#000000']);
    expect(pares.map(p => p.real)).toEqual([0, 1, 2]);
    expect(pares.map(p => p.chute)).toEqual([1, 2, 0]);
    expect(pares.every(p => p.d < 0.01 && p.nota > 9.5)).toBe(true);
  });

  it('5 cores (120 permutações) e nota da rodada = média', () => {
    const real = ['#d6302a', '#1f6fd1', '#f5d142', '#1a1a1a', '#ffffff'];
    const pares = parear(real, ['#ffffff', '#000000', '#f0d040', '#2070d0', '#d03030']);
    expect(pares).toHaveLength(5);
    expect(new Set(pares.map(p => p.chute)).size).toBe(5);
    expect(notaDaRodada(pares)).toBeCloseTo(pares.reduce((s, p) => s + p.nota, 0) / 5, 12);
    expect(notaDaRodada([])).toBe(0);
  });
});

describe('dica e formato', () => {
  it('diz o que mais separa a cor montada da real', () => {
    expect(dica('#336699', '#336699')).toBe('quase igual');
    expect(dica('#336699', '#1a3350')).toMatch(/^mais escura/);
    expect(dica('#336699', '#6699cc')).toMatch(/^mais clara/);
    expect(dica('#e3242b', '#a07070')).toMatch(/mais apagada/);
    expect(dica('#1f6fd1', '#1fd16f')).toMatch(/outro tom \(a real puxa pro azul\)/);
  });

  it('nota com uma casa e vírgula', () => {
    expect(fmtNota(7.44)).toBe('7,4');
    expect(fmtNota(10)).toBe('10,0');
    expect(fmtNota(0)).toBe('0,0');
  });
});
