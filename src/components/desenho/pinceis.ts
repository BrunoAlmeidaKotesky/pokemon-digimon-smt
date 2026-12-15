// Pincéis do quadro: como cada tipo de traço vira tinta num canvas 2D, a partir dos pontos (x, y, pressão). Sem Fabric:
// a mesma função desenha a prévia ao vivo, o objeto final (TracoQuadro, em tracos.ts) e as amostras do menu de pincéis.
// O que é aleatório (spray, giz) sai de um gerador com semente, então o traço é igual em todo aparelho.
import { getStroke } from 'perfect-freehand';

export type TipoPincel = 'caneta' | 'lapis' | 'marcador' | 'marcatexto' | 'caligrafia' | 'spray' | 'giz' | 'pontilhado' | 'neon';

export interface InfoPincel {
  id: TipoPincel;
  nome: string;
  dica: string;
}

export const PINCEIS: readonly InfoPincel[] = [
  { id: 'caneta', nome: 'Caneta', dica: 'Afina e engrossa com a velocidade (ou a pressão da caneta)' },
  { id: 'lapis', nome: 'Lápis', dica: 'Traço de espessura constante' },
  { id: 'marcador', nome: 'Marcador', dica: 'Largo e de ponta chata; escurece onde cruza' },
  { id: 'marcatexto', nome: 'Marca-texto', dica: 'Transparente, pra destacar por cima' },
  { id: 'caligrafia', nome: 'Caligrafia', dica: 'Ponta inclinada: a largura muda com a direção' },
  { id: 'spray', nome: 'Spray', dica: 'Borrifa pontinhos; segurar parado carrega mais tinta' },
  { id: 'giz', nome: 'Giz', dica: 'Traço com textura falhada' },
  { id: 'pontilhado', nome: 'Pontilhado', dica: 'Uma bolinha atrás da outra' },
  { id: 'neon', nome: 'Neon', dica: 'Linha clara com brilho colorido em volta' },
];

/** Dados de um traço: pontos em sequência x, y, pressão (0..1), no sistema de coordenadas de quem desenha. */
export interface DadosTraco {
  pincel: TipoPincel;
  cor: string;
  /** espessura escolhida, em unidades da folha */
  tamanho: number;
  semente: number;
  /** pressão de verdade (caneta); sem ela, a caneta simula pela velocidade */
  pressao: boolean;
  pontos: readonly number[];
}

/** Caminhos prontos de um traço (guardados pelo objeto pra não recalcular a cada redesenho). */
export interface Geometria {
  cheio?: Path2D;
  linha?: Path2D;
}

/** Largura que o traço ocupa de fato (pra mira do cursor). */
export function larguraEfetiva(p: TipoPincel, tamanho: number): number {
  switch (p) {
    case 'marcador':
      return tamanho * 1.5;
    case 'marcatexto':
      return tamanho * 2;
    case 'caligrafia':
      return tamanho * 1.4;
    case 'spray':
      return raioSpray(tamanho) * 2;
    default:
      return tamanho;
  }
}

/** Quanto a tinta passa dos pontos, pra caixa do objeto (com uma sobra pro antisserrilhado). */
export function folga(p: TipoPincel, tamanho: number): number {
  switch (p) {
    case 'neon':
      return tamanho / 2 + brilhoNeon(tamanho) * 1.6 + 4;
    case 'spray':
      return raioSpray(tamanho) + pontoSpray(tamanho) + 2;
    case 'marcador':
      // ponta quadrada: o canto vai até meia largura × √2
      return larguraEfetiva(p, tamanho) * 0.72 + 2;
    default:
      return larguraEfetiva(p, tamanho) / 2 + 2;
  }
}

/** Transparência própria do pincel (multiplica a opacidade escolhida). */
export function alfaProprio(p: TipoPincel): number {
  return p === 'marcatexto' ? 0.4 : p === 'marcador' ? 0.88 : 1;
}

/** Mistura com o que está embaixo: marcador e marca-texto multiplicam (escurecem por cima, como tinta de verdade). */
export function misturaDoPincel(p: TipoPincel): GlobalCompositeOperation {
  return p === 'marcador' || p === 'marcatexto' ? 'multiply' : 'source-over';
}

// ---------- utilidades ----------

/** Gerador pseudoaleatório pequeno (mulberry32): mesma semente, mesma sequência. */
export function gerador(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function misturarSemente(semente: number, i: number): number {
  return (semente ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
}

/** '#rrggbb' clareado em direção ao branco (0 = igual, 1 = branco). */
export function clarear(cor: string, quanto: number): string {
  const n = parseInt(cor.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * quanto));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

const raioSpray = (tamanho: number) => Math.max(5, tamanho * 1.3);
const pontoSpray = (tamanho: number) => Math.max(1.3, tamanho / 9);
const brilhoNeon = (tamanho: number) => Math.max(4, tamanho * 0.9);

/** Escala atual do contexto (pixels do canvas por unidade do traço), pra sombra ter o mesmo tamanho em qualquer zoom. */
function escalaDo(ctx: CanvasRenderingContext2D): number {
  const m = ctx.getTransform();
  return Math.hypot(m.a, m.b) || 1;
}

/** Caminho suave pelos pontos médios (como o PencilBrush do Fabric); um ponto só vira um pinguinho. */
function caminhoSuave(p: readonly number[]): Path2D {
  const c = new Path2D();
  const n = Math.floor(p.length / 3);
  if (!n) return c;
  c.moveTo(p[0]!, p[1]!);
  if (n === 1) {
    c.lineTo(p[0]! + 0.01, p[1]!);
    return c;
  }
  for (let i = 1; i < n - 1; i++) {
    const x = p[i * 3]!, y = p[i * 3 + 1]!;
    c.quadraticCurveTo(x, y, (x + p[i * 3 + 3]!) / 2, (y + p[i * 3 + 4]!) / 2);
  }
  c.lineTo(p[(n - 1) * 3]!, p[(n - 1) * 3 + 1]!);
  return c;
}

/**
 * Amostra o caminho suave em pedacinhos de no máximo `passo`: devolve x, y, pressão em sequência. Usado pelos pincéis
 * que espalham coisas ao longo do traço (caligrafia, giz, pontilhado).
 */
export function amostrar(p: readonly number[], passo: number): number[] {
  const n = Math.floor(p.length / 3);
  if (n <= 1) return p.slice(0, 3);
  const saida: number[] = [p[0]!, p[1]!, p[2]!];
  const reta = (x0: number, y0: number, p0: number, x1: number, y1: number, p1: number) => {
    const k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / passo));
    for (let j = 1; j <= k; j++) {
      const t = j / k;
      saida.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, p0 + (p1 - p0) * t);
    }
  };
  let ax = p[0]!, ay = p[1]!, ap = p[2]!;
  for (let i = 1; i < n - 1; i++) {
    const cx = p[i * 3]!, cy = p[i * 3 + 1]!, cp = p[i * 3 + 2]!;
    const bx = (cx + p[i * 3 + 3]!) / 2, by = (cy + p[i * 3 + 4]!) / 2, bp = (cp + p[i * 3 + 5]!) / 2;
    // curva quadrática de (ax, ay) a (bx, by) com controle (cx, cy)
    const k = Math.max(1, Math.ceil((Math.hypot(cx - ax, cy - ay) + Math.hypot(bx - cx, by - cy)) / passo));
    for (let j = 1; j <= k; j++) {
      const t = j / k, u = 1 - t;
      saida.push(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, ap + (bp - ap) * t);
    }
    ax = bx;
    ay = by;
    ap = bp;
  }
  reta(ax, ay, ap, p[(n - 1) * 3]!, p[(n - 1) * 3 + 1]!, p[(n - 1) * 3 + 2]!);
  return saida;
}

/** Contorno do perfect-freehand → caminho fechado com curvas pelos pontos médios. */
function contornoParaCaminho(contorno: number[][]): Path2D {
  const c = new Path2D();
  if (contorno.length < 2) return c;
  const [x0, y0] = contorno[0]!;
  c.moveTo(x0!, y0!);
  for (let i = 0; i < contorno.length; i++) {
    const [ax, ay] = contorno[i]!;
    const [bx, by] = contorno[(i + 1) % contorno.length]!;
    c.quadraticCurveTo(ax!, ay!, (ax! + bx!) / 2, (ay! + by!) / 2);
  }
  c.closePath();
  return c;
}

// ---------- geometria de cada pincel ----------

function caneta(d: DadosTraco, fim: boolean): Geometria {
  const pts: number[][] = [];
  for (let i = 0; i + 2 < d.pontos.length; i += 3) pts.push([d.pontos[i]!, d.pontos[i + 1]!, d.pontos[i + 2]!]);
  const contorno = getStroke(pts, {
    size: d.tamanho,
    thinning: d.pressao ? 0.6 : 0.3,
    smoothing: 0.55,
    streamline: 0.4,
    simulatePressure: !d.pressao,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last: fim,
  });
  return { cheio: contornoParaCaminho(contorno) };
}

/** Pena de caligrafia a 45°: cada trecho vira um quadrilátero (sempre no mesmo sentido, pra união "nonzero" não furar). */
function caligrafia(d: DadosTraco): Geometria {
  const a = amostrar(d.pontos, 2);
  const cheio = new Path2D();
  const base = d.tamanho * 0.7;
  const nx = Math.cos(-Math.PI / 4), ny = Math.sin(-Math.PI / 4);
  const meia = (i: number) => base * (d.pressao ? 0.35 + a[i + 2]! * 0.95 : 1);
  for (let i = 0; i + 5 < a.length; i += 3) {
    const x0 = a[i]!, y0 = a[i + 1]!, x1 = a[i + 3]!, y1 = a[i + 4]!;
    const m0 = meia(i), m1 = meia(i + 3);
    const q = [x0 + nx * m0, y0 + ny * m0, x1 + nx * m1, y1 + ny * m1, x1 - nx * m1, y1 - ny * m1, x0 - nx * m0, y0 - ny * m0];
    // área com sinal: se negativa, percorre ao contrário
    let area = 0;
    for (let k = 0; k < 8; k += 2) area += q[k]! * q[(k + 3) % 8]! - q[(k + 2) % 8]! * q[k + 1]!;
    const ordem = area >= 0 ? [0, 2, 4, 6] : [6, 4, 2, 0];
    cheio.moveTo(q[ordem[0]!]!, q[ordem[0]! + 1]!);
    for (const k of ordem.slice(1)) cheio.lineTo(q[k]!, q[k + 1]!);
    cheio.closePath();
  }
  if (a.length <= 3) {
    // um toque só: a marca da pena
    const x = a[0] ?? 0, y = a[1] ?? 0, m = meia(0), e = Math.max(0.8, d.tamanho * 0.08);
    cheio.moveTo(x + nx * m - ny * e, y + ny * m + nx * e);
    cheio.lineTo(x - nx * m - ny * e, y - ny * m + nx * e);
    cheio.lineTo(x - nx * m + ny * e, y - ny * m - nx * e);
    cheio.lineTo(x + nx * m + ny * e, y + ny * m - nx * e);
    cheio.closePath();
  }
  return { cheio, linha: caminhoSuave(d.pontos) };
}

function spray(d: DadosTraco): Geometria {
  const cheio = new Path2D();
  const r = raioSpray(d.tamanho), s = pontoSpray(d.tamanho);
  const qtd = Math.round(Math.min(90, Math.max(14, d.tamanho * 1.8)));
  for (let i = 0; i + 2 < d.pontos.length; i += 3) {
    const rnd = gerador(misturarSemente(d.semente, i / 3));
    const x = d.pontos[i]!, y = d.pontos[i + 1]!;
    for (let k = 0; k < qtd; k++) {
      const ang = rnd() * Math.PI * 2, dist = r * Math.sqrt(rnd());
      const t = s * (0.6 + rnd() * 0.8);
      cheio.rect(x + Math.cos(ang) * dist - t / 2, y + Math.sin(ang) * dist - t / 2, t, t);
    }
  }
  return { cheio };
}

function giz(d: DadosTraco): Geometria {
  const cheio = new Path2D();
  const passo = 1.5;
  const a = amostrar(d.pontos, passo);
  const raio = d.tamanho / 2;
  const s = 1.1 + d.tamanho / 40;
  // cobertura ~0,9 antes das sobreposições: sobra uns 40% de buracos, o que dá a cara de giz
  const qtd = Math.max(2, Math.round((0.9 * d.tamanho * passo) / (s * s)));
  for (let i = 0; i + 2 < a.length; i += 3) {
    const rnd = gerador(misturarSemente(d.semente, i / 3));
    const x = a[i]!, y = a[i + 1]!;
    for (let k = 0; k < qtd; k++) {
      const ang = rnd() * Math.PI * 2, dist = raio * Math.sqrt(rnd());
      const t = s * (0.5 + rnd());
      cheio.rect(x + Math.cos(ang) * dist - t / 2, y + Math.sin(ang) * dist - t / 2, t, t * (0.6 + rnd() * 0.8));
    }
  }
  return { cheio };
}

function pontilhado(d: DadosTraco): Geometria {
  const cheio = new Path2D();
  const espaco = Math.max(4, d.tamanho * 1.6);
  const a = amostrar(d.pontos, 1);
  const r = d.tamanho / 2;
  let falta = 0;
  for (let i = 0; i + 2 < a.length; i += 3) {
    if (i > 0) falta -= Math.hypot(a[i]! - a[i - 3]!, a[i + 1]! - a[i - 2]!);
    if (falta > 0) continue;
    cheio.moveTo(a[i]! + r, a[i + 1]!);
    cheio.arc(a[i]!, a[i + 1]!, r, 0, Math.PI * 2);
    falta = espaco;
  }
  return { cheio };
}

/** Caminhos do traço. `fim` = traço terminado (a caneta fecha a ponta final). */
export function geometria(d: DadosTraco, fim = true): Geometria {
  switch (d.pincel) {
    case 'caneta':
      return caneta(d, fim);
    case 'caligrafia':
      return caligrafia(d);
    case 'spray':
      return spray(d);
    case 'giz':
      return giz(d);
    case 'pontilhado':
      return pontilhado(d);
    default:
      return { linha: caminhoSuave(d.pontos) };
  }
}

/**
 * Pinta o traço com tinta opaca (a transparência própria do pincel e a mistura ficam por conta de quem chama, pra valer
 * por igual no traço inteiro).
 */
export function pintar(ctx: CanvasRenderingContext2D, d: DadosTraco, g: Geometria): void {
  ctx.save();
  ctx.fillStyle = d.cor;
  ctx.strokeStyle = d.cor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (d.pincel) {
    case 'lapis':
      ctx.lineWidth = d.tamanho;
      if (g.linha) ctx.stroke(g.linha);
      break;
    case 'marcador':
      ctx.lineWidth = larguraEfetiva('marcador', d.tamanho);
      ctx.lineCap = 'square';
      ctx.lineJoin = 'bevel';
      if (g.linha) ctx.stroke(g.linha);
      break;
    case 'marcatexto':
      ctx.lineWidth = larguraEfetiva('marcatexto', d.tamanho);
      ctx.lineCap = 'butt';
      if (g.linha) ctx.stroke(g.linha);
      break;
    case 'neon': {
      if (!g.linha) break;
      const e = escalaDo(ctx);
      ctx.shadowColor = d.cor;
      ctx.shadowBlur = brilhoNeon(d.tamanho) * e;
      ctx.lineWidth = d.tamanho;
      ctx.globalAlpha *= 0.85;
      ctx.stroke(g.linha);
      ctx.stroke(g.linha);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = clarear(d.cor, 0.72);
      ctx.lineWidth = Math.max(1, d.tamanho * 0.42);
      ctx.stroke(g.linha);
      break;
    }
    case 'caligrafia':
      if (g.cheio) ctx.fill(g.cheio);
      if (g.linha) {
        ctx.lineWidth = Math.max(0.8, d.tamanho * 0.1);
        ctx.stroke(g.linha);
      }
      break;
    default:
      if (g.cheio) ctx.fill(g.cheio);
  }
  ctx.restore();
}

/** Desenha um traço completo com a transparência própria do pincel (prévias do menu e da tela). */
export function desenharTraco(ctx: CanvasRenderingContext2D, d: DadosTraco, fim = true): void {
  ctx.save();
  ctx.globalAlpha *= alfaProprio(d.pincel);
  ctx.globalCompositeOperation = misturaDoPincel(d.pincel);
  pintar(ctx, d, geometria(d, fim));
  ctx.restore();
}

/** Uma onda de amostra (pra prévia dos pincéis), com pressão variando. */
export function pontosDeAmostra(largura: number, altura: number): number[] {
  const p: number[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.push(largura * (0.1 + 0.8 * t), altura * (0.5 - 0.28 * Math.sin(t * Math.PI * 2)), 0.25 + 0.7 * Math.sin(t * Math.PI));
  }
  return p;
}
