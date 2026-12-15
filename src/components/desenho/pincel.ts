// Lógica do quadro de desenho, sem React: as operações (traço, balde, limpar), o histórico com desfazer/refazer
// (refaz o raster a partir de marcos guardados), o balde de tinta (preenchimento por linhas) e a exportação.
import { getStroke, type StrokeOptions, type Vec2 } from 'perfect-freehand';

/** Lado da folha em pixels internos; o canvas é escalado por CSS pra caber na tela. */
export const LADO = 768;
/** Cor do papel (independente do tema): a borracha pinta com ela. */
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

/** x e y em pixels internos; pressão de 0 a 1 (só vale com caneta). */
export type Ponto = [x: number, y: number, pressao: number];

export interface Traco {
  tipo: 'traco';
  cor: string;
  /** diâmetro em pixels internos */
  tamanho: number;
  /** borracha: espessura constante, pinta com a cor do papel */
  borracha: boolean;
  /** pressão de verdade (caneta); sem ela a pressão é simulada pela velocidade */
  pressao: boolean;
  pontos: Ponto[];
}
export interface Balde {
  tipo: 'balde';
  cor: string;
  x: number;
  y: number;
}
export interface Limpeza {
  tipo: 'limpar';
}
export type Operacao = Traco | Balde | Limpeza;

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

// ---------- traço ----------

/** Opções do perfect-freehand: o pincel afina com a pressão (ou a velocidade); a borracha é constante. */
export function opcoesDoTraco(t: Traco, fim: boolean): StrokeOptions {
  if (t.borracha) {
    return { size: t.tamanho, thinning: 0, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last: fim };
  }
  return {
    size: t.tamanho,
    thinning: t.pressao ? 0.6 : 0.3,
    smoothing: 0.55,
    streamline: 0.4,
    simulatePressure: !t.pressao,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last: fim,
  };
}

/** Contorno do perfect-freehand → caminho fechado com curvas pelos pontos médios. */
function caminho(contorno: Vec2[]): Path2D {
  const p = new Path2D();
  const [x0, y0] = contorno[0]!;
  p.moveTo(x0, y0);
  for (let i = 0; i < contorno.length; i++) {
    const [ax, ay] = contorno[i]!;
    const [bx, by] = contorno[(i + 1) % contorno.length]!;
    p.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
  }
  p.closePath();
  return p;
}

/** Desenha o traço; `fim` = traço terminado (o perfect-freehand fecha a ponta final). */
export function desenharTraco(ctx: CanvasRenderingContext2D, t: Traco, fim: boolean): void {
  if (!t.pontos.length) return;
  const contorno = getStroke(t.pontos, opcoesDoTraco(t, fim));
  if (contorno.length < 2) return;
  ctx.fillStyle = t.cor;
  ctx.fill(caminho(contorno));
}

export function pintarPapel(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

// ---------- balde de tinta ----------

/**
 * Preenche a região de `(x, y)`: os pixels ligados (vizinhos de 4 lados) com cor a até `tolerancia` por canal da cor
 * clicada. Usa varredura por linhas (cada trecho horizontal entra uma vez na pilha), rápido em 768×768.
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
  const misturar =(p: number, alvo: Uint8ClampedArray | number[], ka: number, minimo: number): boolean => {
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

/** Balde no canvas: lê os pixels, preenche e devolve true se mudou algo. */
export function encherNoCanvas(ctx: CanvasRenderingContext2D, b: Balde): boolean {
  const { width, height } = ctx.canvas;
  const img = ctx.getImageData(0, 0, width, height);
  const r = encher(img, b.x, b.y, paraRgb(b.cor));
  if (!r) return false;
  ctx.putImageData(img, 0, 0, r.x, r.y, r.w, r.h);
  return true;
}

/** true se tem tinta na folha: pelo menos alguns pixels visivelmente diferentes do papel (ignora poeira). */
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

// ---------- histórico ----------

/** Aplica uma operação no raster; false se não mudou nada (balde na mesma cor). */
export function aplicar(ctx: CanvasRenderingContext2D, op: Operacao): boolean {
  switch (op.tipo) {
    case 'traco':
      desenharTraco(ctx, op, true);
      return true;
    case 'balde':
      return encherNoCanvas(ctx, op);
    case 'limpar':
      pintarPapel(ctx);
      return true;
  }
}

/** A cada quantas operações guarda uma cópia do raster (pra desfazer sem refazer tudo desde o começo). */
const INTERVALO_MARCO = 12;
/** Quantas cópias guarda no máximo (cada uma tem ~2,4 MB em 768×768). */
const MAX_MARCOS = 6;

/**
 * O desenho: as operações feitas (e as desfeitas, pro refazer) e o canvas onde elas estão pintadas. Desfazer refaz o
 * raster a partir do último "limpar" ou da cópia guardada mais recente, o que estiver mais perto.
 */
export class Pintura {
  private readonly ctx: CanvasRenderingContext2D;
  private feitas: Operacao[] = [];
  private desfeitas: Operacao[] = [];
  /** cópia do raster depois de N operações */
  private marcos = new Map<number, ImageData>();
  private versao = 0;
  private cacheVazio = { versao: -1, vazio: true };

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
    pintarPapel(ctx);
  }

  get podeDesfazer(): boolean {
    return this.feitas.length > 0;
  }
  get podeRefazer(): boolean {
    return this.desfeitas.length > 0;
  }
  /** tem alguma operação depois do último "limpar" (pro botão Limpar fazer sentido) */
  get temAlgo(): boolean {
    const ultima = this.feitas[this.feitas.length - 1];
    return ultima !== undefined && ultima.tipo !== 'limpar';
  }

  /** Faz uma operação nova (e esquece as desfeitas). false se ela não mudaria nada e por isso nem entrou. */
  executar(op: Operacao): boolean {
    if (op.tipo === 'limpar' && !this.temAlgo) return false;
    if (!aplicar(this.ctx, op)) return false;
    const n = this.feitas.length;
    for (const k of [...this.marcos.keys()]) if (k > n) this.marcos.delete(k);
    this.feitas.push(op);
    this.desfeitas = [];
    this.depoisDeMudar();
    return true;
  }

  desfazer(): boolean {
    const op = this.feitas.pop();
    if (!op) return false;
    this.desfeitas.push(op);
    this.reconstruir();
    this.versao++;
    return true;
  }

  refazer(): boolean {
    const op = this.desfeitas.pop();
    if (!op) return false;
    aplicar(this.ctx, op);
    this.feitas.push(op);
    this.depoisDeMudar();
    return true;
  }

  /** Apaga tudo e esquece o histórico. */
  zerar(): void {
    this.feitas = [];
    this.desfeitas = [];
    this.marcos.clear();
    pintarPapel(this.ctx);
    this.versao++;
  }

  /** true se não tem tinta na folha (nada desenhado, tudo apagado ou desfeito). */
  vazio(): boolean {
    if (this.cacheVazio.versao !== this.versao) {
      const vazio = !this.temAlgo || !temTinta(this.ctx.getImageData(0, 0, this.ctx.canvas.width, this.ctx.canvas.height));
      this.cacheVazio = { versao: this.versao, vazio };
    }
    return this.cacheVazio.vazio;
  }

  /** Cor do pixel (pro conta-gotas). */
  corEm(x: number, y: number): string | null {
    const { width, height } = this.ctx.canvas;
    const px = Math.floor(x), py = Math.floor(y);
    if (px < 0 || py < 0 || px >= width || py >= height) return null;
    const d = this.ctx.getImageData(px, py, 1, 1).data;
    return paraHex(d[0]!, d[1]!, d[2]!);
  }

  private depoisDeMudar(): void {
    this.versao++;
    const n = this.feitas.length;
    if (n % INTERVALO_MARCO !== 0 || this.marcos.has(n)) return;
    this.marcos.set(n, this.ctx.getImageData(0, 0, this.ctx.canvas.width, this.ctx.canvas.height));
    while (this.marcos.size > MAX_MARCOS) this.marcos.delete(Math.min(...this.marcos.keys()));
  }

  private reconstruir(): void {
    const n = this.feitas.length;
    let inicio = 0;
    for (let i = n - 1; i >= 0; i--) {
      if (this.feitas[i]!.tipo === 'limpar') {
        inicio = i + 1;
        break;
      }
    }
    let marco = -1;
    for (const k of this.marcos.keys()) if (k <= n && k > marco) marco = k;
    const copia = marco > 0 && marco >= inicio ? this.marcos.get(marco) : undefined;
    if (copia) {
      this.ctx.putImageData(copia, 0, 0);
      inicio = marco;
    } else pintarPapel(this.ctx);
    for (let i = inicio; i < n; i++) aplicar(this.ctx, this.feitas[i]!);
  }
}

// ---------- exportação ----------

/**
 * Imagem do desenho em LADO_EXPORTADO×LADO_EXPORTADO com fundo branco, como data URL: webp, baixando a qualidade até
 * caber em LIMITE_EXPORTADO; se o navegador não gera webp, png e, se não couber, jpeg.
 */
export function exportarImagem(origem: HTMLCanvasElement | null, lado = LADO_EXPORTADO, limite = LIMITE_EXPORTADO): string {
  const tela = document.createElement('canvas');
  tela.width = lado;
  tela.height = lado;
  const ctx = tela.getContext('2d');
  if (!ctx) return '';
  pintarPapel(ctx);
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
  }
  const tipo = webp ? 'image/webp' : 'image/jpeg';
  for (const q of webp ? qualidades.slice(1) : qualidades) {
    url = tela.toDataURL(tipo, q);
    if (url.length <= limite) return url;
  }
  return url;
}
