import { describe, expect, it } from 'vitest';
import { recortarFundo } from './figuras';

/** imagem opaca: fundo `f` e um retângulo `c` no meio */
function imagem(w: number, h: number, f: [number, number, number], c: [number, number, number], meio: [number, number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = x >= meio[0] && x < meio[2] && y >= meio[1] && y < meio[3] ? c : f;
    d.set([...k, 255], (y * w + x) * 4);
  }
  return d;
}
const alfa = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4 + 3];

describe('recorte do fundo liso', () => {
  it('tira o fundo e deixa o personagem', () => {
    const d = imagem(40, 40, [255, 255, 255], [200, 40, 30], [10, 8, 30, 40]);
    expect(recortarFundo(d, 40, 40)).toBe(true);
    expect(alfa(d, 40, 0, 0)).toBe(0);
    expect(alfa(d, 40, 20, 20)).toBe(255);
  });
  it('branco cercado pelo personagem continua (olho, barriga)', () => {
    const d = imagem(40, 40, [255, 255, 255], [20, 20, 20], [8, 8, 32, 32]);
    d.set([255, 255, 255, 255], (20 * 40 + 20) * 4);
    recortarFundo(d, 40, 40);
    expect(alfa(d, 40, 20, 20)).toBe(255);
  });
  it('não mexe em cenário, em imagem já transparente nem em personagem da cor do fundo', () => {
    const cena = imagem(40, 40, [255, 255, 255], [20, 90, 200], [0, 0, 40, 22]);
    expect(recortarFundo(cena, 40, 40)).toBe(false);
    const vazada = imagem(40, 40, [255, 255, 255], [20, 90, 200], [10, 10, 30, 30]);
    vazada[3] = 0;
    expect(recortarFundo(vazada, 40, 40)).toBe(false);
    const branco = imagem(40, 40, [255, 255, 255], [250, 250, 250], [10, 10, 30, 30]);
    expect(recortarFundo(branco, 40, 40)).toBe(false);
    expect(alfa(branco, 40, 0, 0)).toBe(255);
  });
});
