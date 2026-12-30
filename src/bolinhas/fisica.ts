// Física das bolinhas: esferas iguais rolando no piso da pista (triângulos), com muros, obstáculos que se mexem e
// batidas entre elas. Passo fixo (H) e só contas exatas: a mesma entrada dá a mesma corrida em qualquer aparelho.
// Os obstáculos dependem só do tempo da corrida (o nº do passo), então todos os aparelhos os veem no mesmo lugar.
import { cosseno, seno } from './mat';
import type { No, Obstaculo, Pista } from './pista';

/** passos por segundo e a duração de um passo */
export const PASSOS_S = 120;
export const H = 1 / PASSOS_S;
export const RAIO = 0.5;
export const GRAVIDADE = 20;
/** mais rápido que isto a bolinha poderia atravessar o piso num passo */
const V_MAX = 28;
const LADO_CELULA = 3;

/** Um triângulo do piso ou do muro (9 números) na malha. */
export interface Malha {
  tri: Float64Array;
  /** 1 = muro (rebate mais) */
  muro: Uint8Array;
  celulas: Map<number, Int32Array>;
}
const chaveCel = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);

/** Os cantos do piso num nó: esquerda e direita. */
export function bordas(n: No): { ex: number; ey: number; ez: number; dx: number; dy: number; dz: number } {
  return {
    ex: n.x + n.lx * n.meia, ey: n.y + n.inc * n.meia, ez: n.z + n.lz * n.meia,
    dx: n.x - n.lx * n.meia, dy: n.y - n.inc * n.meia, dz: n.z - n.lz * n.meia,
  };
}

export function montarMalha(pista: Pista): Malha {
  const tri: number[] = [], muro: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], m: number) => {
    tri.push(...a, ...b, ...c, ...a, ...c, ...d);
    muro.push(m, m);
  };
  const { nos } = pista;
  /** muro atravessado na pista (atrás da largada e no fim) */
  const parede = (n: No) => {
    const b = bordas(n);
    quad([b.ex, b.ey, b.ez], [b.dx, b.dy, b.dz], [b.dx, b.dy + 2.5, b.dz], [b.ex, b.ey + 2.5, b.ez], 1);
  };
  for (let i = 0; i + 1 < nos.length; i++) {
    const n = nos[i] as No, m = nos[i + 1] as No;
    if (!n.piso) continue;
    const a = bordas(n), b = bordas(m);
    // degrau: o piso vai reto até a beirada e a queda é uma face em pé
    const salto = m.degrau;
    const yb = salto;
    quad([a.ex, a.ey, a.ez], [a.dx, a.dy, a.dz], [b.dx, b.dy + yb, b.dz], [b.ex, b.ey + yb, b.ez], 0);
    if (salto > 0) quad([b.ex, b.ey + yb, b.ez], [b.dx, b.dy + yb, b.dz], [b.dx, b.dy, b.dz], [b.ex, b.ey, b.ez], 0);
    if (n.muroE) quad([a.ex, a.ey - 0.2, a.ez], [b.ex, b.ey + yb - 0.2, b.ez], [b.ex, b.ey + yb + n.muroE, b.ez], [a.ex, a.ey + n.muroE, a.ez], 1);
    if (n.muroD) quad([a.dx, a.dy - 0.2, a.dz], [b.dx, b.dy + yb - 0.2, b.dz], [b.dx, b.dy + yb + n.muroD, b.dz], [a.dx, a.dy + n.muroD, a.dz], 1);
  }
  parede(nos[0] as No);
  parede(nos[nos.length - 1] as No);

  // cada célula do chão guarda os triângulos que uma bolinha dentro dela pode tocar
  const cel = new Map<number, number[]>();
  const f = RAIO + 0.3;
  for (let t = 0; t < muro.length; t++) {
    const k = t * 9;
    const xs = [tri[k], tri[k + 3], tri[k + 6]] as number[], zs = [tri[k + 2], tri[k + 5], tri[k + 8]] as number[];
    const x0 = Math.floor((Math.min(...xs) - f) / LADO_CELULA), x1 = Math.floor((Math.max(...xs) + f) / LADO_CELULA);
    const z0 = Math.floor((Math.min(...zs) - f) / LADO_CELULA), z1 = Math.floor((Math.max(...zs) + f) / LADO_CELULA);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const c = chaveCel(cx, cz);
      const l = cel.get(c);
      if (l) l.push(t); else cel.set(c, [t]);
    }
  }
  return { tri: Float64Array.from(tri), muro: Uint8Array.from(muro), celulas: new Map([...cel].map(([k, l]) => [k, Int32Array.from(l)])) };
}

/** Onde está cada obstáculo que se mexe, num instante. */
export interface Pose { x: number; y: number; z: number; ang: number }
export function poseDe(o: Obstaculo, t: number, p: Pose): Pose {
  p.x = o.x; p.y = o.y; p.z = o.z; p.ang = 0;
  if (o.t === 'barra') p.ang = o.fase + o.vel * t;
  else if (o.t === 'pendulo') {
    p.ang = o.amp * seno(o.vel * t + o.fase);
    const s = seno(p.ang), c = cosseno(p.ang);
    p.x = o.x + o.lx * o.comp * s;
    p.y = o.y - o.comp * c;
    p.z = o.z + o.lz * o.comp * s;
  } else if (o.t === 'plataforma') {
    const d = o.curso * seno(o.vel * t + o.fase);
    p.x = o.x + o.lx * d;
    p.z = o.z + o.lz * d;
  }
  return p;
}

export class Mundo {
  readonly px: Float64Array; readonly py: Float64Array; readonly pz: Float64Array;
  readonly vx: Float64Array; readonly vy: Float64Array; readonly vz: Float64Array;
  /** bolinha fora da física (esperando voltar pra pista) */
  readonly parada: Uint8Array;
  /** apoiada em alguma coisa no último passo */
  readonly chao: Uint8Array;
  /** força da última batida de cada uma (a cena usa nas faíscas) */
  readonly batida: Float64Array;
  /** passos desde a largada */
  k = 0;
  private readonly antes: Pose[];
  private readonly agora: Pose[];
  private readonly c: [number, number, number] = [0, 0, 0];

  constructor(readonly pista: Pista, readonly n: number, readonly malha: Malha = montarMalha(pista)) {
    const v = () => new Float64Array(n);
    this.px = v(); this.py = v(); this.pz = v(); this.vx = v(); this.vy = v(); this.vz = v(); this.batida = v();
    this.parada = new Uint8Array(n);
    this.chao = new Uint8Array(n);
    this.antes = pista.obstaculos.map(() => ({ x: 0, y: 0, z: 0, ang: 0 }));
    this.agora = pista.obstaculos.map(o => poseDe(o, 0, { x: 0, y: 0, z: 0, ang: 0 }));
  }
  get t(): number { return this.k * H; }

  /** Um passo, com a aceleração que cada bolinha pede (piloto automático ou jogador). */
  passo(ax: Float64Array, az: Float64Array) {
    this.k++;
    const obs = this.pista.obstaculos, t = this.k * H;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i] as Obstaculo;
      if (o.t === 'pino' || o.t === 'turbo') continue;
      const a = this.antes[i] as Pose, b = this.agora[i] as Pose;
      poseDe(o, t - H, a);
      poseDe(o, t, b);
    }
    for (let i = 0; i < this.n; i++) {
      this.chao[i] = 0;
      this.batida[i] = (this.batida[i] as number) * 0.9;
      if (this.parada[i]) continue;
      this.vx[i] = (this.vx[i] as number) + (ax[i] as number) * H;
      this.vy[i] = (this.vy[i] as number) - GRAVIDADE * H;
      this.vz[i] = (this.vz[i] as number) + (az[i] as number) * H;
      const x = this.vx[i] as number, y = this.vy[i] as number, z = this.vz[i] as number;
      const q = x * x + y * y + z * z;
      if (q > V_MAX * V_MAX) {
        const f = V_MAX / Math.sqrt(q);
        this.vx[i] = x * f; this.vy[i] = y * f; this.vz[i] = z * f;
      }
      this.px[i] = (this.px[i] as number) + (this.vx[i] as number) * H;
      this.py[i] = (this.py[i] as number) + (this.vy[i] as number) * H;
      this.pz[i] = (this.pz[i] as number) + (this.vz[i] as number) * H;
      this.piso(i);
      this.obstaculos(i);
      // rolar freia um pouco; no ar, quase nada
      const r = 1 - (this.chao[i] ? 0.28 : 0.05) * H;
      this.vx[i] = (this.vx[i] as number) * r;
      this.vz[i] = (this.vz[i] as number) * r;
    }
    this.entreElas();
  }

  /** Empurra pra fora de uma superfície: normal (nx, ny, nz), fundo da invasão e velocidade da superfície. */
  private contato(i: number, nx: number, ny: number, nz: number, fundo: number, rebate: number, sx = 0, sy = 0, sz = 0) {
    this.px[i] = (this.px[i] as number) + nx * fundo;
    this.py[i] = (this.py[i] as number) + ny * fundo;
    this.pz[i] = (this.pz[i] as number) + nz * fundo;
    const vn = ((this.vx[i] as number) - sx) * nx + ((this.vy[i] as number) - sy) * ny + ((this.vz[i] as number) - sz) * nz;
    if (vn < 0) {
      // batida fraca não rebate: a bolinha rola em vez de quicar
      const e = vn < -1.5 ? rebate : 0;
      const j = -(1 + e) * vn;
      this.vx[i] = (this.vx[i] as number) + nx * j;
      this.vy[i] = (this.vy[i] as number) + ny * j;
      this.vz[i] = (this.vz[i] as number) + nz * j;
      if (-vn > (this.batida[i] as number)) this.batida[i] = -vn;
    }
    if (ny > 0.5) this.chao[i] = 1;
  }

  private piso(i: number) {
    const { tri, muro, celulas } = this.malha;
    const lista = celulas.get(chaveCel(Math.floor((this.px[i] as number) / LADO_CELULA), Math.floor((this.pz[i] as number) / LADO_CELULA)));
    if (!lista) return;
    // o contato mais fundo primeiro, até três vezes (piso + muro + canto)
    for (let v = 0; v < 3; v++) {
      let melhor = RAIO * RAIO, t = -1, bx = 0, by = 0, bz = 0;
      const x = this.px[i] as number, y = this.py[i] as number, z = this.pz[i] as number;
      for (let k = 0; k < lista.length; k++) {
        const id = lista[k] as number, o = id * 9;
        const y0 = tri[o + 1] as number, y1 = tri[o + 4] as number, y2 = tri[o + 7] as number;
        if ((y0 > y + RAIO && y1 > y + RAIO && y2 > y + RAIO) || (y0 < y - RAIO && y1 < y - RAIO && y2 < y - RAIO)) continue;
        pontoNoTriangulo(tri, o, x, y, z, this.c);
        const dx = x - this.c[0], dy = y - this.c[1], dz = z - this.c[2];
        const q = dx * dx + dy * dy + dz * dz;
        if (q < melhor && q > 1e-12) { melhor = q; t = id; bx = dx; by = dy; bz = dz; }
      }
      if (t < 0) return;
      const d = Math.sqrt(melhor);
      if (RAIO - d < 1e-7) return;
      this.contato(i, bx / d, by / d, bz / d, RAIO - d, muro[t] ? 0.45 : 0.25);
    }
  }

  private obstaculos(i: number) {
    const obs = this.pista.obstaculos;
    const x = this.px[i] as number, y = this.py[i] as number, z = this.pz[i] as number;
    for (let k = 0; k < obs.length; k++) {
      const o = obs[k] as Obstaculo;
      const ox = x - o.x, oz = z - o.z;
      if (ox * ox + oz * oz > 90 || y > o.y + 12 || y < o.y - 12) continue;
      if (o.t === 'pino') {
        if (y > o.y + o.h + RAIO || y < o.y - RAIO) continue;
        const q = ox * ox + oz * oz, m = o.r + RAIO;
        if (q >= m * m || q < 1e-9) continue;
        const d = Math.sqrt(q);
        this.contato(i, ox / d, 0, oz / d, m - d, 0.75);
      } else if (o.t === 'barra') {
        const b = this.agora[k] as Pose;
        const ux = seno(b.ang), uz = cosseno(b.ang);
        let c = ox * ux + oz * uz;
        c = c < -o.meia ? -o.meia : c > o.meia ? o.meia : c;
        const dx = ox - ux * c, dy = y - o.y, dz = oz - uz * c, m = o.r + RAIO;
        const q = dx * dx + dy * dy + dz * dz;
        if (q >= m * m || q < 1e-9) continue;
        const d = Math.sqrt(q);
        // velocidade do ponto da barra: gira em volta do meio
        this.contato(i, dx / d, 0, dz / d, m - d, 0.35, uz * c * o.vel, 0, -ux * c * o.vel);
      } else if (o.t === 'pendulo') {
        const b = this.agora[k] as Pose, a = this.antes[k] as Pose;
        const dx = x - b.x, dy = y - b.y, dz = z - b.z, m = o.r + RAIO;
        const q = dx * dx + dy * dy + dz * dz;
        if (q >= m * m || q < 1e-9) continue;
        const d = Math.sqrt(q);
        this.contato(i, dx / d, dy / d, dz / d, m - d, 0.35, (b.x - a.x) / H, (b.y - a.y) / H, (b.z - a.z) / H);
      } else if (o.t === 'plataforma') {
        this.plataforma(i, o, this.agora[k] as Pose, this.antes[k] as Pose);
      } else {
        const f = ox * o.fx + oz * o.fz, l = ox * o.lx + oz * o.lz, alto = y - o.y - o.sobe * f;
        if (f > -o.meiaC && f < o.meiaC && l > -o.meiaL && l < o.meiaL && alto > 0 && alto < 1) {
          const v = (this.vx[i] as number) * o.fx + (this.vz[i] as number) * o.fz;
          if (v < 17) {
            this.vx[i] = (this.vx[i] as number) + o.fx * 26 * H;
            this.vz[i] = (this.vz[i] as number) + o.fz * 26 * H;
          }
        }
      }
    }
  }

  /** Piso que se mexe: uma caixa baixa; quem está em cima vai junto. */
  private plataforma(i: number, o: Extract<Obstaculo, { t: 'plataforma' }>, b: Pose, a: Pose) {
    const x = (this.px[i] as number) - b.x, y = (this.py[i] as number) - b.y, z = (this.pz[i] as number) - b.z;
    const f = x * o.fx + z * o.fz, l = x * o.lx + z * o.lz;
    const cf = f < -o.meiaC ? -o.meiaC : f > o.meiaC ? o.meiaC : f, cl = l < -o.meiaL ? -o.meiaL : l > o.meiaL ? o.meiaL : l;
    const cy = y > 0 ? 0 : y < -0.5 ? -0.5 : y;
    const df = f - cf, dl = l - cl, dy = y - cy;
    const q = df * df + dl * dl + dy * dy;
    const sx = (b.x - a.x) / H, sz = (b.z - a.z) / H;
    if (q < 1e-12) { if (y > -0.5) this.contato(i, 0, 1, 0, RAIO - y, 0, sx, 0, sz); return; }
    if (q >= RAIO * RAIO) return;
    const d = Math.sqrt(q);
    this.contato(i, (df * o.fx + dl * o.lx) / d, dy / d, (df * o.fz + dl * o.lz) / d, RAIO - d, 0.1, sx, 0, sz);
    if (dy > 0) {
      // carrega só no sentido em que ela anda (de lado), sem frear quem atravessa
      const falta = (sx - (this.vx[i] as number)) * o.lx + (sz - (this.vz[i] as number)) * o.lz;
      const g = falta * 2.2 * H;
      this.vx[i] = (this.vx[i] as number) + o.lx * g;
      this.vz[i] = (this.vz[i] as number) + o.lz * g;
    }
  }

  private entreElas() {
    const D = 2 * RAIO;
    for (let i = 0; i < this.n; i++) {
      if (this.parada[i]) continue;
      for (let j = i + 1; j < this.n; j++) {
        if (this.parada[j]) continue;
        const dx = (this.px[j] as number) - (this.px[i] as number);
        if (dx >= D || dx <= -D) continue;
        const dz = (this.pz[j] as number) - (this.pz[i] as number);
        if (dz >= D || dz <= -D) continue;
        const dy = (this.py[j] as number) - (this.py[i] as number);
        const q = dx * dx + dy * dy + dz * dz;
        if (q >= D * D || q < 1e-9) continue;
        const d = Math.sqrt(q), nx = dx / d, ny = dy / d, nz = dz / d, m = (D - d) / 2;
        this.px[i] = (this.px[i] as number) - nx * m; this.py[i] = (this.py[i] as number) - ny * m; this.pz[i] = (this.pz[i] as number) - nz * m;
        this.px[j] = (this.px[j] as number) + nx * m; this.py[j] = (this.py[j] as number) + ny * m; this.pz[j] = (this.pz[j] as number) + nz * m;
        const vn = ((this.vx[j] as number) - (this.vx[i] as number)) * nx + ((this.vy[j] as number) - (this.vy[i] as number)) * ny + ((this.vz[j] as number) - (this.vz[i] as number)) * nz;
        if (vn >= 0) continue;
        const g = -0.5 * (1 + (vn < -1 ? 0.6 : 0)) * vn;
        this.vx[i] = (this.vx[i] as number) - nx * g; this.vy[i] = (this.vy[i] as number) - ny * g; this.vz[i] = (this.vz[i] as number) - nz * g;
        this.vx[j] = (this.vx[j] as number) + nx * g; this.vy[j] = (this.vy[j] as number) + ny * g; this.vz[j] = (this.vz[j] as number) + nz * g;
        if (-vn > (this.batida[i] as number)) this.batida[i] = -vn;
        if (-vn > (this.batida[j] as number)) this.batida[j] = -vn;
      }
    }
  }

  /** Batida com a bolinha de outro aparelho (corrida pilotada): só a minha sai do lugar. */
  baterEm(i: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const dx = (this.px[i] as number) - x, dy = (this.py[i] as number) - y, dz = (this.pz[i] as number) - z;
    const D = 2 * RAIO, q = dx * dx + dy * dy + dz * dz;
    if (this.parada[i] || q >= D * D || q < 1e-9) return;
    const d = Math.sqrt(q), nx = dx / d, ny = dy / d, nz = dz / d;
    this.px[i] = (this.px[i] as number) + nx * (D - d) * 0.5;
    this.py[i] = (this.py[i] as number) + ny * (D - d) * 0.5;
    this.pz[i] = (this.pz[i] as number) + nz * (D - d) * 0.5;
    const vn = ((this.vx[i] as number) - vx) * nx + ((this.vy[i] as number) - vy) * ny + ((this.vz[i] as number) - vz) * nz;
    if (vn >= 0) return;
    const g = -0.8 * vn;
    this.vx[i] = (this.vx[i] as number) + nx * g; this.vy[i] = (this.vy[i] as number) + ny * g; this.vz[i] = (this.vz[i] as number) + nz * g;
    if (-vn > (this.batida[i] as number)) this.batida[i] = -vn;
  }
}

/** O ponto do triângulo mais perto de (px, py, pz) (Ericson, Real-Time Collision Detection, 5.1.5). */
function pontoNoTriangulo(t: Float64Array, o: number, px: number, py: number, pz: number, r: [number, number, number]) {
  const ax = t[o] as number, ay = t[o + 1] as number, az = t[o + 2] as number;
  const abx = (t[o + 3] as number) - ax, aby = (t[o + 4] as number) - ay, abz = (t[o + 5] as number) - az;
  const acx = (t[o + 6] as number) - ax, acy = (t[o + 7] as number) - ay, acz = (t[o + 8] as number) - az;
  const sai = (v: number, w: number) => { r[0] = ax + abx * v + acx * w; r[1] = ay + aby * v + acy * w; r[2] = az + abz * v + acz * w; };
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return sai(0, 0);
  const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return sai(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return sai(d1 / (d1 - d3), 0);
  const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return sai(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return sai(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return sai(1 - w, w);
  }
  const s = 1 / (va + vb + vc);
  sai(vb * s, vc * s);
}
