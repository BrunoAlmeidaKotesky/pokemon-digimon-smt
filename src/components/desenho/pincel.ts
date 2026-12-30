// Utilidades raster do quadro, sem Fabric: cores, o balde de tinta (preenchimento por linhas com borda suavizada),
// "tem tinta?" e a exportação da imagem.

/** Lado da folha em unidades internas (os objetos do Fabric vivem nesse sistema). */
export const LADO = 768;
/** Cor do papel (independente do tema). */
export const PAPEL = '#ffffff';
/** Lado da imagem exportada. */
export const LADO_EXPORTADO = 512;
/** Tamanho máximo da data URL exportada, em caracteres (~300 KB). */
export const LIMITE_EXPORTADO = 300_000;
/**
 * Quanto um canal pode diferir da cor clicada pro balde ainda considerar "a mesma região". Pequena: as bordas
 * suavizadas dos traços ficam de fora e são misturadas depois (ver {@link encher}).
 */
export const TOLERANCIA = 40;

export type Rgb = [r: number, g: number, b: number];

/** Pixels crus (um ImageData serve). */
export interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}
export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------- cores ----------

/** '#abc', 'abc', '#AABBCC' → '#aabbcc'; null se não for hex de 3 ou 6 dígitos. */
export function normalizarCor(cor: string): string | null {
  const s = cor.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return '#' + s;
  if (/^[0-9a-f]{3}$/.test(s)) return '#' + [...s].map(c => c + c).join('');
  return null;
}

export function paraRgb(cor: string): Rgb {
  const n = parseInt((normalizarCor(cor) ?? PAPEL).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function paraHex(r: number, g: number, b: number): string {
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

/** Cor quase branca (some no papel). */
export function quaseBranca(cor: string): boolean {
  const c = normalizarCor(cor);
  if (!c) return false;
  const [r, g, b] = paraRgb(c);
  return r > 240 && g > 240 && b > 240;
}

// ---------- balde de tinta ----------

/**
 * Preenche a região de `(x, y)`: os pixels ligados (vizinhos de 4 lados) com cor a até `tolerancia` por canal da cor
 * clicada. Usa varredura por linhas (cada trecho horizontal entra uma vez na pilha), rápido mesmo em 1536×1536.
 *
 * Bordas suavizadas: os pixels da borda da região e o anel logo fora dela são uma mistura da cor clicada com a do
 * traço vizinho. Pra não sobrar um halo claro, cada um vira a mesma mistura com a cor nova: estima quanto do pixel
 * é "cor clicada" (projeção entre a cor clicada e a cor mais diferente da vizinhança 5×5) e troca essa parte.
 *
 * Mexe em `img.data` e devolve o retângulo alterado, ou null se nada mudou (fora da folha ou já é dessa cor).
 */
export function encher(img: Raster, x: number, y: number, cor: Rgb, tolerancia = TOLERANCIA): Retangulo | null {
  const { data, width: w, height: h } = img;
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  const k0 = (y * w + x) * 4;
  const sr = data[k0]!, sg = data[k0 + 1]!, sb = data[k0 + 2]!;
  const [fr, fg, fb] = cor;
  if (Math.abs(sr - fr) <= 2 && Math.abs(sg - fg) <= 2 && Math.abs(sb - fb) <= 2) return null;

  const px = new Uint32Array(data.buffer, data.byteOffset, w * h);
  const semente = px[y * w + x]!;
  const marca = new Uint8Array(w * h);
  const parecido = (p: number): boolean => {
    if (px[p] === semente) return true;
    const k = p * 4;
    return Math.abs(data[k]! - sr) <= tolerancia && Math.abs(data[k + 1]! - sg) <= tolerancia && Math.abs(data[k + 2]! - sb) <= tolerancia;
  };
  const livre = (p: number): boolean => marca[p] === 0 && parecido(p);

  let minX = x, maxX = x, minY = y, maxY = y;
  const pilha: number[] = [x, y];
  // procura, na linha ny entre l e r, o começo de cada trecho ainda não marcado e põe na pilha
  const semear = (ny: number, l: number, r: number): void => {
    if (ny < 0 || ny >= h) return;
    const base = ny * w;
    let dentro = false;
    for (let k = l; k <= r; k++) {
      if (livre(base + k)) {
        if (!dentro) pilha.push(k, ny);
        dentro = true;
      } else dentro = false;
    }
  };
  while (pilha.length) {
    const py = pilha.pop()!;
    const qx = pilha.pop()!;
    const base = py * w;
    if (!livre(base + qx)) continue;
    let l = qx, r = qx;
    while (l > 0 && livre(base + l - 1)) l--;
    while (r < w - 1 && livre(base + r + 1)) r++;
    marca.fill(1, base + l, base + r + 1);
    if (l < minX) minX = l;
    if (r > maxX) maxX = r;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    semear(py - 1, l, r);
    semear(py + 1, l, r);
  }

  // abaixo disso a cor vizinha é parecida demais com a clicada pra estimar a mistura: a região só pinta, o anel fica
  const contraste = 3 * tolerancia * tolerancia;
  // mistura de um pixel com a cor nova (ver a explicação acima); devolve false se não deu pra estimar
  const misturar = (p: number, alvo: Uint8ClampedArray | number[], ka: number, minimo: number): boolean => {
    const k = p * 4;
    const cr = data[k]!, cg = data[k + 1]!, cb = data[k + 2]!;
    const px0 = p % w, py0 = (p - px0) / w;
    let lr = 0, lg = 0, lb = 0, maior = -1;
    for (let dy = -2; dy <= 2; dy++) {
      const ny = py0 + dy;
      if (ny < 0 || ny >= h) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = px0 + dx;
        if (nx < 0 || nx >= w) continue;
        const q = ny * w + nx;
        if (marca[q]) continue;
        const kq = q * 4;
        const qr = data[kq]!, qg = data[kq + 1]!, qb = data[kq + 2]!;
        const d = (qr - sr) ** 2 + (qg - sg) ** 2 + (qb - sb) ** 2;
        if (d > maior) {
          maior = d;
          lr = qr;
          lg = qg;
          lb = qb;
        }
      }
    }
    if (maior < contraste) return false;
    const er = sr - lr, eg = sg - lg, eb = sb - lb;
    let a = ((cr - lr) * er + (cg - lg) * eg + (cb - lb) * eb) / maior;
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    if (a < minimo) return true;
    alvo[ka] = lr + a * (fr - lr);
    alvo[ka + 1] = lg + a * (fg - lg);
    alvo[ka + 2] = lb + a * (fb - lb);
    alvo[ka + 3] = 255;
    return true;
  };

  // 1) o anel de fora: calcula com os pixels ainda originais e guarda pra escrever no fim
  const x0 = Math.max(0, minX - 1), x1 = Math.min(w - 1, maxX + 1);
  const y0 = Math.max(0, minY - 1), y1 = Math.min(h - 1, maxY + 1);
  const anel: number[] = [];
  const cores: number[] = [];
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const p = yy * w + xx;
      if (marca[p]) continue;
      let vizinho = false;
      for (let dy = -1; dy <= 1 && !vizinho; dy++) {
        const ny = yy + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = xx + dx;
          if (nx >= 0 && nx < w && marca[ny * w + nx]) {
            vizinho = true;
            break;
          }
        }
      }
      if (!vizinho) continue;
      const ka = cores.length;
      cores.push(0, 0, 0, 0);
      if (misturar(p, cores, ka, 0.03) && cores[ka + 3] === 255) anel.push(p, ka);
      else cores.length = ka;
    }
  }
  // 2) a região: a cor nova; nos pixels que não eram exatamente a cor clicada (borda suavizada), a mistura
  for (let yy = minY; yy <= maxY; yy++) {
    for (let xx = minX; xx <= maxX; xx++) {
      const p = yy * w + xx;
      if (!marca[p]) continue;
      const k = p * 4;
      if (px[p] === semente || !misturar(p, data, k, 0)) {
        data[k] = fr;
        data[k + 1] = fg;
        data[k + 2] = fb;
        data[k + 3] = 255;
      }
    }
  }
  // 3) escreve o anel
  for (let i = 0; i < anel.length; i += 2) {
    const k = anel[i]! * 4, ka = anel[i + 1]!;
    data[k] = cores[ka]!;
    data[k + 1] = cores[ka + 1]!;
    data[k + 2] = cores[ka + 2]!;
    data[k + 3] = 255;
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Pixels que o balde pintou, recortados num retângulo (o resto transparente). */
export interface Camada {
  x: number;
  y: number;
  w: number;
  h: number;
  /** RGBA w×h */
  data: Uint8ClampedArray<ArrayBuffer>;
}

/**
 * Balde sobre a folha renderizada: preenche a partir de `(x, y)` e devolve só os pixels que mudaram, opacos, num
 * retângulo justo. Com `limite` (a área do jogador), o que está fora vira parede e nada é pintado lá.
 */
export function camadaDoBalde(img: Raster, x: number, y: number, cor: Rgb, limite?: Retangulo | null): Camada | null {
  const { width: w, height: h } = img;
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  const lx0 = limite ? Math.max(0, Math.floor(limite.x)) : 0;
  const ly0 = limite ? Math.max(0, Math.floor(limite.y)) : 0;
  const lx1 = limite ? Math.min(w, Math.ceil(limite.x + limite.w)) : w;
  const ly1 = limite ? Math.min(h, Math.ceil(limite.y + limite.h)) : h;
  if (x < lx0 || y < ly0 || x >= lx1 || y >= ly1) return null;
  const original = new Uint32Array(new Uint8ClampedArray(img.data).buffer);
  if (limite) {
    // parede: fora da área, uma cor bem diferente da clicada
    const k0 = (y * w + x) * 4;
    const pr = (img.data[k0]! + 128) & 255, pg = (img.data[k0 + 1]! + 128) & 255, pb = (img.data[k0 + 2]! + 128) & 255;
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        if (xx >= lx0 && xx < lx1 && yy >= ly0 && yy < ly1) continue;
        const k = (yy * w + xx) * 4;
        img.data[k] = pr;
        img.data[k + 1] = pg;
        img.data[k + 2] = pb;
        img.data[k + 3] = 255;
      }
    }
  }
  const r = encher(img, x, y, cor);
  if (!r) return null;
  const x0 = Math.max(r.x, lx0), y0 = Math.max(r.y, ly0);
  const x1 = Math.min(r.x + r.w, lx1), y1 = Math.min(r.y + r.h, ly1);
  if (x1 <= x0 || y1 <= y0) return null;
  const cw = x1 - x0, ch = y1 - y0;
  const data = new Uint8ClampedArray(cw * ch * 4);
  const agora = new Uint32Array(img.data.buffer, img.data.byteOffset, w * h);
  let algum = false;
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const p = yy * w + xx;
      if (agora[p] === original[p]) continue;
      const k = p * 4, ko = ((yy - y0) * cw + (xx - x0)) * 4;
      data[ko] = img.data[k]!;
      data[ko + 1] = img.data[k + 1]!;
      data[ko + 2] = img.data[k + 2]!;
      data[ko + 3] = 255;
      algum = true;
    }
  }
  return algum ? { x: x0, y: y0, w: cw, h: ch, data } : null;
}

/** true se tem tinta: pelo menos alguns pixels visivelmente diferentes do papel (ignora poeira). */
export function temTinta(img: Raster, minimo = 6): boolean {
  const { data } = img;
  const px = new Uint32Array(data.buffer, data.byteOffset, img.width * img.height);
  let n = 0;
  for (let i = 0; i < px.length; i++) {
    if (px[i] === 0xffffffff) continue;
    const k = i * 4;
    if (data[k]! < 240 || data[k + 1]! < 240 || data[k + 2]! < 240) {
      if (++n >= minimo) return true;
    }
  }
  return false;
}

/** true se sobrou algum traço numa camada transparente (qualquer cor, até branco). */
export function temPixel(img: Raster, minimo = 2): boolean {
  const { data } = img;
  let n = 0;
  for (let k = 3; k < data.length; k += 4) if (data[k]! > 8 && ++n >= minimo) return true;
  return false;
}

// ---------- exportação ----------

/**
 * Imagem do desenho em LADO_EXPORTADO×LADO_EXPORTADO com fundo branco, como data URL: webp, baixando a qualidade até
 * caber em LIMITE_EXPORTADO; se o navegador não gera webp, png e, se não couber, jpeg. Sem `origem`, a folha em branco.
 * `transparente` (desenho por cima de uma imagem): sem o papel; no lugar do jpeg, png com o lado menor.
 */
export function exportarImagem(origem: HTMLCanvasElement | null, transparente = false, lado = LADO_EXPORTADO, limite = LIMITE_EXPORTADO): string {
  const tela = document.createElement('canvas');
  tela.width = lado;
  tela.height = lado;
  const ctx = tela.getContext('2d');
  if (!ctx) return '';
  if (!transparente) {
    ctx.fillStyle = PAPEL;
    ctx.fillRect(0, 0, lado, lado);
  }
  if (origem) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(origem, 0, 0, lado, lado);
  }
  const qualidades = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25];
  // a primeira tentativa diz se o navegador gera webp (o Safari devolve png quando não sabe)
  let url = tela.toDataURL('image/webp', qualidades[0]);
  const webp = url.startsWith('data:image/webp');
  if (webp && url.length <= limite) return url;
  if (!webp) {
    url = tela.toDataURL('image/png');
    if (url.length <= limite) return url;
    if (transparente) return lado > 128 ? exportarImagem(origem, true, Math.round(lado * 0.8), limite) : url;
  }
  const tipo = webp ? 'image/webp' : 'image/jpeg';
  for (const q of webp ? qualidades.slice(1) : qualidades) {
    url = tela.toDataURL(tipo, q);
    if (url.length <= limite) return url;
  }
  return url;
}
