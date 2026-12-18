import { describe, expect, it } from 'vitest';
import { distancia, hexParaLab } from './cor';
import { comparar, dica, fmtNota, notaDaCor, notaDaRodada } from './nota';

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

describe('nota por região (casa i x cor real i)', () => {
  it('cada casa vale contra a cor real da região dela', () => {
    const real = ['#d6302a', '#1f6fd1', '#f5d142', '#1a1a1a'];
    const pares = comparar(real, [...real]);
    expect(pares).toHaveLength(4);
    expect(pares.every(p => p.d < 1e-9 && p.nota === 10)).toBe(true);
    expect(notaDaRodada(pares)).toBe(10);
  });

  it('a cor certa na parte errada não vale: sem pareamento', () => {
    const real = ['#d6302a', '#1f6fd1', '#f5d142', '#1a1a1a'];
    // as mesmas cores, na ordem trocada: a do pareamento daria 10
    const pares = comparar(real, ['#1a1a1a', '#f5d142', '#d6302a', '#1f6fd1']);
    expect(notaDaRodada(pares)).toBeLessThan(2);
    // só a região 0 certa
    const uma = comparar(real, ['#d6302a', '#000000', '#000000', '#ffffff']);
    expect(uma[0]!.nota).toBe(10);
    expect(uma.slice(1).every(p => p.nota < 3)).toBe(true);
  });

  it('a distância e a nota de cada região, na ordem da paleta real; média e casa que falta', () => {
    const real = ['#ffffff', '#000000', '#808080'];
    const chute = ['#fefefe', '#202020', '#8a7a7a'];
    const pares = comparar(real, chute);
    pares.forEach((p, i) => {
      const d = distancia(hexParaLab(real[i]!), hexParaLab(chute[i]!));
      expect(p.d).toBeCloseTo(d, 12);
      expect(p.nota).toBeCloseTo(notaDaCor(d), 12);
    });
    expect(notaDaRodada(pares)).toBeCloseTo(pares.reduce((s, p) => s + p.nota, 0) / 3, 12);
    expect(comparar(real, ['#ffffff'])).toEqual([{ d: 0, nota: 10 }, { d: 1, nota: 0 }, { d: 1, nota: 0 }]);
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
