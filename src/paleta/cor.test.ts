import { describe, expect, it } from 'vitest';
import { distancia, hashTexto, hexParaLab, hexParaRgb, labParaHex, lch, nomeDaCor, rgbParaHex, rgbParaLab } from './cor';

describe('cor: conversões', () => {
  it('hex ↔ rgb, com e sem #, maiúscula e forma curta; inválido = null', () => {
    expect(hexParaRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(hexParaRgb('FF8000')).toEqual([255, 128, 0]);
    expect(hexParaRgb('#f80')).toEqual([255, 136, 0]);
    expect(hexParaRgb('#ff80')).toBeNull();
    expect(hexParaRgb('azul')).toBeNull();
    expect(rgbParaHex([255, 128, 0])).toBe('#ff8000');
    expect(rgbParaHex([300, -5, 12.4])).toBe('#ff000c');
  });

  it('OKLab: branco L=1, preto L=0, cinza sem a e b; ida e volta devolve a mesma cor', () => {
    const b = rgbParaLab([255, 255, 255]);
    expect(b[0]).toBeCloseTo(1, 3);
    expect(Math.abs(b[1]) + Math.abs(b[2])).toBeLessThan(1e-3);
    expect(rgbParaLab([0, 0, 0])[0]).toBeCloseTo(0, 6);
    const g = rgbParaLab([128, 128, 128]);
    expect(Math.hypot(g[1], g[2])).toBeLessThan(1e-3);
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#f5d142', '#123456', '#808080', '#7a1fa8']) expect(labParaHex(hexParaLab(hex))).toBe(hex);
  });

  it('vermelho puro no OKLab bate com a referência (L 0,628, a 0,225, b 0,126)', () => {
    const [l, a, b] = rgbParaLab([255, 0, 0]);
    expect(l).toBeCloseTo(0.628, 3);
    expect(a).toBeCloseTo(0.2249, 3);
    expect(b).toBeCloseTo(0.1258, 3);
  });
});

describe('cor: distância e nomes', () => {
  it('ΔE: igual = 0, preto x branco = 1, simétrica, e escala perceptual (o mesmo passo de RGB pesa diferente)', () => {
    expect(distancia(hexParaLab('#3366cc'), hexParaLab('#3366cc'))).toBe(0);
    expect(distancia(hexParaLab('#000000'), hexParaLab('#ffffff'))).toBeCloseTo(1, 3);
    const a = hexParaLab('#f5d142'), b = hexParaLab('#c9a227');
    expect(distancia(a, b)).toBeCloseTo(distancia(b, a), 12);
    // o mesmo passo no RGB (32 em cada canal) pesa bem mais perto do preto do que perto do branco
    expect(distancia(hexParaLab('#000000'), hexParaLab('#202020'))).toBeGreaterThan(2 * distancia(hexParaLab('#dfdfdf'), hexParaLab('#ffffff')));
  });

  it('lch: croma 0 no cinza; matiz entre 0 e 360', () => {
    expect(lch(hexParaLab('#777777')).c).toBeLessThan(1e-3);
    const h = lch(hexParaLab('#0000ff')).h;
    expect(h).toBeGreaterThan(250);
    expect(h).toBeLessThan(270);
  });

  it('nome da família da cor', () => {
    expect(nomeDaCor(hexParaLab('#ffffff'))).toBe('branco');
    expect(nomeDaCor(hexParaLab('#0a0a0a'))).toBe('preto');
    expect(nomeDaCor(hexParaLab('#808080'))).toBe('cinza');
    expect(nomeDaCor(hexParaLab('#e3242b'))).toBe('vermelho');
    expect(nomeDaCor(hexParaLab('#ff8c00'))).toBe('laranja');
    expect(nomeDaCor(hexParaLab('#f5d142'))).toBe('amarelo');
    expect(nomeDaCor(hexParaLab('#2e8b57'))).toBe('verde');
    expect(nomeDaCor(hexParaLab('#1f6fd1'))).toBe('azul');
    expect(nomeDaCor(hexParaLab('#7a1fa8'))).toBe('roxo');
    expect(nomeDaCor(hexParaLab('#7b4a2a'))).toBe('marrom');
  });

  it('hash do endereço: 8 dígitos, fixo e diferente pra endereços diferentes', () => {
    expect(hashTexto('https://a/1.png')).toMatch(/^[0-9a-f]{8}$/);
    expect(hashTexto('https://a/1.png')).toBe(hashTexto('https://a/1.png'));
    expect(hashTexto('https://a/1.png')).not.toBe(hashTexto('https://a/2.png'));
    expect(hashTexto('')).toBe('811c9dc5');
  });
});
