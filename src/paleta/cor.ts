// Contas de cor do modo Paleta, sem React nem navegador (o paleta.mjs usa as mesmas no Node).
// A distância é medida no OKLab (Björn Ottosson, 2020; o mesmo do CSS Color 4): uma escala perceptual, em que a mesma
// distância parece a mesma diferença em qualquer cor, ao contrário do RGB puro. ΔE de 0,02 já é perceptível lado a lado.
// Os imports levam ".ts" pra este arquivo e os vizinhos rodarem direto no Node (paleta.mjs), sem o Vite.

export type Rgb = readonly [r: number, g: number, b: number];
/** OKLab: L (0 = preto, 1 = branco), a (verde → vermelho), b (azul → amarelo). */
export type Lab = readonly [l: number, a: number, b: number];

/** sRGB de 0 a 255 → linear de 0 a 1 (tabela pronta: a extração converte milhares de pixels). */
const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const gama = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const byte = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255);

/** '#rrggbb' ou 'rrggbb' (maiúscula ou minúscula; '#rgb' também) → [r, g, b]; texto inválido = null. */
export function hexParaRgb(hex: string): Rgb | null {
  let h = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, c => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbParaHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map(x => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');
}

export function rgbParaLab([r, g, b]: Rgb): Lab {
  const lr = LINEAR[r & 255]!, lg = LINEAR[g & 255]!, lb = LINEAR[b & 255]!;
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab → sRGB (o que cair fora do sRGB é cortado no limite). */
export function labParaRgb([L, A, B]: Lab): Rgb {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    byte(gama(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    byte(gama(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    byte(gama(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
  ];
}

/** Hex → OKLab; hex inválido vira preto. */
export const hexParaLab = (hex: string): Lab => rgbParaLab(hexParaRgb(hex) ?? [0, 0, 0]);
export const labParaHex = (lab: Lab): string => rgbParaHex(labParaRgb(lab));

/** ΔE no OKLab (distância euclidiana). 0 = igual; preto x branco = 1. */
export function distancia(a: Lab, b: Lab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** OKLCh: claridade, croma (quão viva) e matiz em graus (0 a 360). */
export function lch([l, a, b]: Lab): { l: number; c: number; h: number } {
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return { l, c: Math.hypot(a, b), h: h < 0 ? h + 360 : h };
}

/** Nome da família da cor pelo matiz do OKLCh (cor quase sem croma é cinza, branco ou preto). */
export function nomeDaCor(lab: Lab): string {
  const { l, c, h } = lch(lab);
  if (c < 0.03) return l > 0.9 ? 'branco' : l < 0.25 ? 'preto' : 'cinza';
  if (h < 15 || h >= 345) return 'rosa';
  if (h < 45) return l < 0.5 ? 'vinho' : 'vermelho';
  if (h < 75) return l < 0.6 ? 'marrom' : 'laranja';
  if (h < 120) return l < 0.6 ? 'oliva' : 'amarelo';
  if (h < 170) return 'verde';
  if (h < 225) return 'ciano';
  if (h < 285) return 'azul';
  return 'roxo';
}

/** FNV-1a de 32 bits em 8 dígitos hexadecimais: marca de qual imagem saiu uma paleta pré-calculada. */
export function hashTexto(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
