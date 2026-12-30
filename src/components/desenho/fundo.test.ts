import { describe, expect, it } from 'vitest';
import { lugarDoFundo } from './fundo';
import { LADO, temPixel } from './pincel';
import { FUNDO_ESCALA } from './tipos';

describe('imagem embaixo do desenho', () => {
  const caixa = LADO * FUNDO_ESCALA, margem = (LADO - caixa) / 2;

  it('fica inteira e centralizada na caixa, sem deformar, também aumentando imagem pequena', () => {
    expect(lugarDoFundo(300, 300)).toEqual({ x: margem, y: margem, w: caixa, h: caixa });
    const larga = lugarDoFundo(400, 200);
    expect(larga.w).toBeCloseTo(caixa);
    expect(larga.h).toBeCloseTo(caixa / 2);
    expect(larga.x).toBeCloseTo(margem);
    expect(larga.y).toBeCloseTo((LADO - caixa / 2) / 2);
    const alta = lugarDoFundo(1000, 4000);
    expect(alta.h).toBeCloseTo(caixa);
    expect(alta.w).toBeCloseTo(caixa / 4);
  });

  it('imagem sem tamanho próprio (svg) ocupa a caixa', () => {
    expect(lugarDoFundo(0, 0)).toEqual({ x: margem, y: margem, w: caixa, h: caixa });
  });
});

describe('temPixel (camada transparente)', () => {
  const img = (alfas: number[]) => ({ data: new Uint8ClampedArray(alfas.flatMap(a => [255, 255, 255, a])), width: alfas.length, height: 1 });

  it('tinta de qualquer cor conta, até branca; transparente e poeira, não', () => {
    expect(temPixel(img([0, 255, 255, 0]))).toBe(true);
    expect(temPixel(img([0, 0, 0, 0]))).toBe(false);
    expect(temPixel(img([5, 5, 255, 0]))).toBe(false);
  });
});
