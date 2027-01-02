// Os personagens do futebol: cada imagem vira uma figura em pé com contorno branco. Fundo transparente fica como está,
// fundo liso é recortado, e imagem com cenário (ou de site que não deixa ler os pixels: JoJo, Yu-Gi-Oh!...) vira figurinha.

export interface Figura {
  /** a mesma figura em tamanhos cada vez menores: reduzir muito de uma vez só serrilha e custa caro a cada quadro */
  niveis: HTMLCanvasElement[];
  /** silhueta preta e macia, em pé: a cena deita ela no chão (luz.ts) */
  sombra: HTMLCanvasElement;
  /** figurinha em pé (retângulo), e não recorte */
  placa: boolean;
  largura: number;
  altura: number;
}
const LADO = 400;
export function tela(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}
function comNiveis(c: HTMLCanvasElement, placa: boolean): Figura {
  const niveis = [c];
  for (let a = c; a.height > 60;) {
    const [b, g] = tela(a.width / 2, a.height / 2);
    g.imageSmoothingQuality = 'high';
    g.drawImage(a, 0, 0, b.width, b.height);
    niveis.push(b);
    a = b;
  }
  return { niveis, sombra: silhueta(c), placa, largura: c.width, altura: c.height };
}
/** A forma da figura em preto, com a borda borrada e mais fraca na cabeça (longe do chão, a sombra se desfaz). */
function silhueta(c: HTMLCanvasElement): HTMLCanvasElement {
  const h = 110, w = Math.max(8, (c.width / c.height) * h), [a, ga] = tela(w, h);
  ga.imageSmoothingQuality = 'high';
  ga.drawImage(c, 0, 0, a.width, a.height);
  ga.globalCompositeOperation = 'source-in';
  ga.fillStyle = '#000'; ga.fillRect(0, 0, a.width, a.height);
  const [b, gb] = tela(a.width, a.height);
  gb.globalAlpha = 0.17;
  for (let i = 0; i < 12; i++) { const r = i % 2 ? 1.2 : 2.8; gb.drawImage(a, r * Math.cos(i * 0.524), r * Math.sin(i * 0.524)); }
  gb.globalAlpha = 1;
  gb.globalCompositeOperation = 'destination-in';
  const d = gb.createLinearGradient(0, 0, 0, b.height);
  d.addColorStop(0, '#0000008c'); d.addColorStop(0.7, '#000000f0'); d.addColorStop(1, '#000');
  gb.fillStyle = d; gb.fillRect(0, 0, b.width, b.height);
  return b;
}
/** A menor versão que ainda cobre `alt` pixels de altura. */
export function nivelPara(f: Figura, alt: number): HTMLCanvasElement {
  let n = f.niveis[0]!;
  for (const c of f.niveis) if (c.height >= alt * 0.9) n = c;
  return n;
}

/**
 * Tira o fundo liso, a partir das bordas. Só age quando a moldura da imagem é quase toda da mesma cor; devolve se tirou.
 * Se comeria o personagem quase inteiro (branco no branco), deixa como estava.
 */
export function recortarFundo(d: Uint8ClampedArray, w: number, h: number): boolean {
  const borda: number[] = [];
  for (let x = 0; x < w; x++) borda.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) borda.push(y * w, y * w + w - 1);
  const longe = (i: number) => Math.abs(d[i * 4]! - r) + Math.abs(d[i * 4 + 1]! - g) + Math.abs(d[i * 4 + 2]! - b);
  const [r, g, b] = [d[0]!, d[1]!, d[2]!];
  if (borda.some(i => d[i * 4 + 3]! < 240)) return false;
  if (borda.filter(i => longe(i) < 24).length < borda.length * 0.86) return false;
  const visto = new Uint8Array(w * h), fora: number[] = [], fila = borda;
  while (fila.length) {
    const i = fila.pop()!;
    if (visto[i]) continue;
    visto[i] = 1;
    if (longe(i) > 48) continue;
    fora.push(i);
    const x = i % w;
    if (x) fila.push(i - 1);
    if (x < w - 1) fila.push(i + 1);
    if (i >= w) fila.push(i - w);
    if (i < w * (h - 1)) fila.push(i + w);
  }
  if (fora.length < w * h * 0.06 || fora.length > w * h * 0.93) return false;
  for (const i of fora) d[i * 4 + 3] = 0;
  return true;
}

/** Figurinha: moldura branca com a imagem preenchendo, puxada pro alto (o rosto costuma estar lá). */
function figurinha(im: CanvasImageSource, w: number, h: number): Figura {
  const [c, g] = tela(300, 380);
  g.beginPath(); g.roundRect(4, 4, 292, 372, 26); g.fillStyle = '#fff'; g.fill();
  g.beginPath(); g.roundRect(17, 17, 266, 346, 16); g.clip();
  const e = Math.max(266 / w, 346 / h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 150 - (w * e) / 2, 17 - (h * e - 346) * 0.25, w * e, h * e);
  return comNiveis(c, true);
}
/** Sem imagem: figurinha com a inicial. */
export function inicial(nome: string, cor: string): Figura {
  const [c, g] = tela(300, 380);
  g.beginPath(); g.roundRect(4, 4, 292, 372, 26); g.fillStyle = '#fff'; g.fill();
  g.beginPath(); g.roundRect(17, 17, 266, 346, 16); g.fillStyle = cor; g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 190px "Chakra Petch","Segoe UI",sans-serif';
  g.fillText([...nome.trim()][0]?.toUpperCase() ?? '?', 150, 200);
  return comNiveis(c, true);
}
/** Luz pintada na figura: contorno claro do lado de onde a luz vem e pés mais escuros. Só por cima dela, não do branco. */
function relevo(g: CanvasRenderingContext2D, c: HTMLCanvasElement, x: number, y: number) {
  const [r, gr] = tela(c.width, c.height), t = Math.max(3, c.height * 0.016);
  gr.drawImage(c, 0, 0);
  gr.globalCompositeOperation = 'source-in'; gr.fillStyle = '#fff'; gr.fillRect(0, 0, r.width, r.height);
  gr.globalCompositeOperation = 'destination-out'; gr.drawImage(c, t, t * 1.1); gr.drawImage(c, t * 0.6, t * 0.5);
  const [s, gs] = tela(c.width, c.height), d = gs.createLinearGradient(0, c.height * 0.45, 0, c.height);
  gs.drawImage(c, 0, 0);
  gs.globalCompositeOperation = 'source-in';
  d.addColorStop(0, '#0a143000'); d.addColorStop(1, '#0a143066');
  gs.fillStyle = d; gs.fillRect(0, 0, s.width, s.height);
  g.drawImage(s, x, y);
  g.globalAlpha = 0.5; g.drawImage(r, x, y); g.globalAlpha = 1;
}
function recorte(c: HTMLCanvasElement, d: Uint8ClampedArray): Figura | null {
  const w = c.width, h = c.height;
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3]! > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  const m = 8, [s, gs] = tela(x1 - x0 + 1 + m * 2, y1 - y0 + 1 + m * 2);
  gs.drawImage(c, m - x0, m - y0);
  gs.globalCompositeOperation = 'source-in';
  gs.fillStyle = '#fff'; gs.fillRect(0, 0, s.width, s.height);
  const [f, g] = tela(s.width, s.height);
  for (let i = 0; i < 20; i++) g.drawImage(s, 5.5 * Math.cos((i * Math.PI) / 10), 5.5 * Math.sin((i * Math.PI) / 10));
  g.drawImage(c, m - x0, m - y0);
  relevo(g, c, m - x0, m - y0);
  return comNiveis(f, false);
}

const carregar = (url: string, cors: boolean) => new Promise<HTMLImageElement | null>(ok => {
  const im = new Image();
  if (cors) im.crossOrigin = 'anonymous';
  im.onload = () => ok(im.naturalWidth ? im : null);
  im.onerror = () => ok(null);
  im.src = url;
});
/** Busca a imagem e prepara a figura; null = não carregou (fica a inicial). */
export async function prepararFigura(url: string): Promise<Figura | null> {
  if (!url) return null;
  const im = await carregar(url, true);
  if (!im) {
    // o site não manda CORS: dá pra desenhar, não dá pra ler
    const cego = await carregar(url, false);
    return cego && figurinha(cego, cego.naturalWidth, cego.naturalHeight);
  }
  const e = Math.min(1, LADO / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(im.naturalWidth * e)); c.height = Math.max(1, Math.round(im.naturalHeight * e));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, c.width, c.height);
  let px: ImageData;
  try { px = g.getImageData(0, 0, c.width, c.height); } catch { return figurinha(im, im.naturalWidth, im.naturalHeight); }
  const d = px.data, w = c.width, h = c.height;
  if (recortarFundo(d, w, h)) g.putImageData(px, 0, 0);
  else {
    const op = (x: number, y: number) => d[(y * w + x) * 4 + 3]! > 240;
    if ([op(2, 2), op(w - 3, 2), op(2, h - 3), op(w - 3, h - 3)].filter(Boolean).length >= 3) return figurinha(im, im.naturalWidth, im.naturalHeight);
  }
  return recorte(c, d);
}
/** O miolo da bola: o recorte inteiro cabendo no círculo, ou a figurinha cortada em círculo. */
export function miolo(f: Figura): HTMLCanvasElement {
  const [c, g] = tela(160, 160), o = f.niveis[0]!;
  g.imageSmoothingQuality = 'high';
  if (f.placa) {
    g.beginPath(); g.arc(80, 80, 72, 0, 7); g.clip();
    g.drawImage(o, 17, 17, 266, 266, 4, 4, 152, 152);
  } else {
    const e = 148 / Math.hypot(f.largura, f.altura);
    g.drawImage(o, 80 - (f.largura * e) / 2, 80 - (f.altura * e) / 2, f.largura * e, f.altura * e);
  }
  return c;
}
