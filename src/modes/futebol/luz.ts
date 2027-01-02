// A luz do futebol: de onde ela vem em cada cenário, a sombra que cada figura joga no chão, o escurecido das bordas da
// tela e a grama com textura. Tudo o que é caro é pintado uma vez e só carimbado a cada quadro; aparelho lento perde os
// enfeites sozinho (Folego).
import type { Campo, Cenario } from '../../futebol/tipos';
import type { Camera } from './camera';
import { sorteio } from './cenario';
import { tela } from './figuras';

interface Luz {
  /** cada luz joga uma sombra: pra que lado (passos de chão por passo de altura) e quão escura */
  sombras: readonly (readonly [x: number, y: number, forca: number])[];
  /** escuro das bordas da tela e claridade que entra pelo alto */
  borda: string; brilho: string;
  /** manchas claras dos refletores (força) e sombra de nuvem passando */
  refletor: number; nuvens: number;
}
export const LUZES: Record<Cenario, Luz> = {
  // sol da tarde, baixo e de lado
  quadra: { sombras: [[0.5, -0.72, 0.36]], borda: '60 28 10/.3', brilho: '255 214 130/.24', refletor: 0, nuvens: 0.13 },
  // sol mais alto
  arena: { sombras: [[0.4, -0.6, 0.36]], borda: '8 34 30/.3', brilho: '255 240 190/.16', refletor: 0.05, nuvens: 0.12 },
  // noite: refletores dos dois lados, duas sombras cruzadas
  estadio: { sombras: [[0.5, -0.56, 0.3], [-0.5, -0.56, 0.22]], borda: '2 4 24/.6', brilho: '190 214 255/.12', refletor: 0.2, nuvens: 0 },
};
/**
 * Matriz que deita uma figura em pé no chão: a base fica em (x, y), e cada pixel de altura anda na direção da sombra.
 * Devolve os seis números de `setTransform`.
 */
export function deitar(cam: Camera, x: number, y: number, [sx, sy]: readonly [number, number, number?], altura: number): [number, number, number, number, number, number] {
  const a = cam.p(x, y), b = cam.p(x + sx * altura, y + sy * altura), h = altura * a.k;
  return [1, 0, (a.x - b.x) / h, (a.y - b.y) / h, a.x, a.y];
}

/** Quanto o aparelho aguenta: 2 = tudo, 1 = sem os enfeites que mexem, 0 = só o essencial. Desce sozinho e não volta. */
export class Folego {
  nivel: 0 | 1 | 2 = 2;
  private soma = 0;
  private n = 0;
  /** segundos desde o quadro anterior, sem corte */
  medir(dt: number) {
    // a primeira passada depois de trocar de aba não conta
    if (!(dt > 0) || dt > 0.4) return;
    this.soma += dt;
    if (++this.n < 75) return;
    if (this.soma / this.n > 0.036 && this.nivel) { this.nivel--; }
    this.soma = 0; this.n = 0;
  }
}

/** carimbo redondo e macio, de uma cor só */
export function macio(cor: string, lado = 128): HTMLCanvasElement {
  const [c, g] = tela(lado, lado), r = lado / 2, d = g.createRadialGradient(r, r, 0, r, r, r);
  // cai como um sino, sem borda visível
  for (let i = 0; i <= 8; i++) { const t = i / 8; d.addColorStop(t, `rgb(${cor}/${((Math.cos(t * Math.PI) + 1) / 2).toFixed(3)})`); }
  g.fillStyle = d; g.fillRect(0, 0, lado, lado);
  return c;
}

/** pedaço de chão que se repete, em passos */
const LARGO = 32, FUNDO = 16, TIRAS = 6;
export class Chao {
  private textura: HTMLCanvasElement | null = null;
  private moldura: HTMLCanvasElement | null = null;
  private readonly claro = macio('255 255 236');
  private readonly escuro = macio('6 18 24');
  private readonly terra = macio('128 98 54');
  private readonly luz: Luz;

  constructor(private readonly campo: Campo, private readonly semente: number) { this.luz = LUZES[campo.cenario]; }

  /** O tamanho da tela mudou: refaz o que depende dele. */
  medir(cam: Camera) {
    this.textura = this.campo.cenario === 'quadra' ? this.cimento(cam) : this.grama(cam);
    // um oitavo do tamanho: é só degradê, e esticado fica ainda mais liso
    const [c, g] = tela(cam.W / 8, cam.H / 8), { width: w, height: h } = c;
    const sol = g.createRadialGradient(w * 0.12, -h * 0.25, 0, w * 0.12, -h * 0.25, w * 0.85);
    sol.addColorStop(0, `rgb(${this.luz.brilho})`); sol.addColorStop(1, `rgb(${this.luz.brilho.split('/')[0]}/0)`);
    g.fillStyle = sol; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h * 0.48); g.scale(w * 0.72, h * 0.74);
    const b = g.createRadialGradient(0, 0, 0.5, 0, 0, 1);
    b.addColorStop(0, `rgb(${this.luz.borda.split('/')[0]}/0)`); b.addColorStop(1, `rgb(${this.luz.borda})`);
    g.fillStyle = b; g.fillRect(-1, -1, 2, 2); g.restore();
    this.moldura = c;
  }
  private base(cam: Camera) {
    const k = cam.k(this.campo.P / 2), res = Math.max(10, Math.min(40, k)), [c, g] = tela(LARGO * res, FUNDO * res);
    g.scale(c.width / LARGO, c.height / FUNDO);
    return { c, g, r: sorteio(this.semente + 31) };
  }
  /** pinta também as cópias das bordas: assim o pedaço encaixa nele mesmo */
  private emVolta(x: number, y: number, r: number, f: (x: number, y: number) => void) {
    for (const dx of [-LARGO, 0, LARGO]) for (const dy of [-FUNDO, 0, FUNDO]) if (x + dx > -r && x + dx < LARGO + r && y + dy > -r && y + dy < FUNDO + r) f(x + dx, y + dy);
  }
  private grama(cam: Camera) {
    const { c, g, r } = this.base(cam), cl = macio('196 236 120', 64), es = macio('4 48 24', 64);
    for (let i = 0; i < 104; i++) {
      const t = 1.2 + r() * 2.6;
      g.globalAlpha = 0.04 + r() * 0.07;
      this.emVolta(r() * LARGO, r() * FUNDO, t, (x, y) => g.drawImage(i % 2 ? cl : es, x - t, y - t * 0.6, t * 2, t * 1.2));
    }
    g.globalAlpha = 1; g.lineCap = 'round';
    // folhas: claras e escuras, todas pra cima
    for (const [cor, n] of [['#06381d3c', 4200], ['#d6f5983a', 4200], ['#ffffff2e', 840]] as const) {
      g.strokeStyle = cor; g.lineWidth = 0.055; g.beginPath();
      for (let i = 0; i < n; i++) { const t = 0.14 + r() * 0.24, d = (r() - 0.5) * 0.2; this.emVolta(r() * LARGO, r() * FUNDO, 0.5, (x, y) => { g.moveTo(x, y); g.lineTo(x + d, y - t); }); }
      g.stroke();
    }
    return c;
  }
  private cimento(cam: Camera) {
    const { c, g, r } = this.base(cam), cl = macio('255 255 255', 64), es = macio('10 40 40', 64);
    for (let i = 0; i < 76; i++) {
      const t = 1 + r() * 2.8;
      g.globalAlpha = 0.03 + r() * 0.05;
      this.emVolta(r() * LARGO, r() * FUNDO, t, (x, y) => g.drawImage(i % 2 ? cl : es, x - t, y - t * 0.6, t * 2, t * 1.2));
    }
    g.globalAlpha = 1;
    for (const cor of ['#ffffff24', '#0a303026']) {
      g.fillStyle = cor;
      for (let i = 0; i < 3000; i++) { const t = 0.02 + r() * 0.045; this.emVolta(r() * LARGO, r() * FUNDO, 0.2, (x, y) => g.fillRect(x, y, t * 1.5, t)); }
    }
    // riscos de tênis
    g.strokeStyle = '#08242a26'; g.lineWidth = 0.07; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i < 50; i++) { const a = r() * 6.3, t = 0.4 + r() * 1.1; this.emVolta(r() * LARGO, r() * FUNDO, 2, (x, y) => { g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * t * 0.6, y + Math.sin(a) * t * 0.2, x + Math.cos(a + 0.5) * t, y + Math.sin(a + 0.5) * t * 0.5); }); }
    g.stroke();
    return c;
  }

  private mancha(g: CanvasRenderingContext2D, cam: Camera, c: HTMLCanvasElement, x: number, y: number, rx: number, ry: number, forca: number) {
    const a = cam.p(x, y), w = rx * a.k, topo = cam.sy(y + ry, 0), pe = cam.sy(y - ry, 0);
    if (a.x + w < 0 || a.x - w > cam.W || pe < 0 || topo > cam.H) return;
    g.globalAlpha = forca;
    g.drawImage(c, a.x - w, topo, w * 2, pe - topo);
  }
  /** Por cima da cor lisa do chão e por baixo das linhas: textura, gasto na frente dos gols, refletores e nuvens. */
  pintar(g: CanvasRenderingContext2D, cam: Camera, t: number, nivel: number) {
    const { L, P, cenario } = this.campo, im = this.textura;
    if (nivel > 0 && im) {
      // em tiras: dentro de cada uma o tamanho é o mesmo, e a câmera só anda de lado
      const d = FUNDO / TIRAS, eh = im.height / TIRAS, w1 = cam.W / 2;
      for (let i = 0, y = -5; y < P + 5; i++, y += d) {
        const pe = cam.sy(y, 0), topo = cam.sy(y + d, 0);
        if (topo > cam.H || pe < 0) continue;
        const w = LARGO * cam.k(y + d / 2), x0 = w1 - cam.x * (w / LARGO), py = Math.floor(topo), ph = Math.ceil(pe) - py;
        for (let x = x0 - Math.ceil(x0 / w) * w; x < cam.W; x += w) g.drawImage(im, 0, (TIRAS - 1 - (i % TIRAS)) * eh, im.width, eh, x, py, w, ph);
      }
    }
    if (cenario !== 'quadra') for (const x of [2.6, L - 2.6]) { this.mancha(g, cam, this.terra, x, P / 2, 3.4, 4.6, 0.34); this.mancha(g, cam, this.terra, x < L / 2 ? this.campo.penalti : L - this.campo.penalti, P / 2, 1.3, 1, 0.3); }
    if (this.luz.refletor) for (const fx of [0.14, 0.38, 0.62, 0.86]) for (const fy of [0.3, 0.78]) this.mancha(g, cam, this.claro, L * fx, P * fy, L * 0.19, P * 0.42, this.luz.refletor);
    if (this.luz.nuvens && nivel > 1) {
      const volta = L + 90;
      for (const [x, y, rx, ry, v] of [[0, 0.7, 26, 11, 1.5], [44, 0.25, 32, 12, 1.5], [88, 0.55, 20, 9, 1.5]] as const) this.mancha(g, cam, this.escuro, ((x + t * v) % volta) - 45, P * y, rx, ry, this.luz.nuvens);
    }
    g.globalAlpha = 1;
  }
  /** Por cima de tudo, menos do placar: claridade do alto e bordas escuras. */
  fechar(g: CanvasRenderingContext2D, cam: Camera, nivel: number) {
    if (!this.moldura || !nivel) return;
    g.imageSmoothingQuality = 'low';
    g.drawImage(this.moldura, 0, 0, cam.W, cam.H);
  }
}
