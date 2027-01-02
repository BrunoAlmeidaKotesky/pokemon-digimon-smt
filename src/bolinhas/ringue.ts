// A física do Empurra-empurra: bolinhas iguais num chão de ladrilhos que somem, com batidas que valem pros dois lados e um
// impulso com recarga. Quem simula de verdade é um aparelho só (o host, em rodada.ts); os outros repetem daqui pra frente
// a partir da última foto que receberam (previsao.ts), por isso o estado inteiro cabe numa lista curta de números.
import { GRAVIDADE, H, PASSOS_S, RAIO } from './fisica';
import { cosseno, seno } from './mat';
import { APOTEMA, chaveHex, ESPESSURA, hexDe, type Arena } from './arena';

/** velocidade (m/s) que o comando inteiro pede, e quanto acelera e freia no chão */
export const VEL = 6.2;
const ACELERA = 20, FREIA = 15, NO_AR = 5;
/** o impulso: quanto soma à velocidade, quanto dura (passos), e a recarga (passos) */
export const IMPULSO = 5.8;
export const IMPULSO_PASSOS = Math.round(0.34 * PASSOS_S);
export const RECARGA_PASSOS = Math.round(2.4 * PASSOS_S);
/** no impulso a bolinha pesa mais: empurra forte e quase não volta */
const MASSA_IMPULSO = 1.8;
/** empurrão a mais de quem acerta no impulso (m/s) */
const PANCADA = 2;
const V_MAX = 20;
/** abaixo disto caiu: está fora da rodada */
export const Y_FORA = -1.2;
/** um empurrão conta como "derrubou" por este tempo */
const CREDITO = 5 * PASSOS_S;

/** x, y, z, vx, vy, vz (cm), comando x e z (centésimos), passos de impulso, de recarga e de tontura, fora (0 ou 1) */
export const CAMPOS = 12;

const LADOS = [[1, 0], [0.5, 0.8660254037844386], [-0.5, 0.8660254037844386], [-1, 0], [-0.5, -0.8660254037844386], [0.5, -0.8660254037844386]] as const;
const VIZ7 = [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const;

export class Ringue {
  readonly px: Float64Array; readonly py: Float64Array; readonly pz: Float64Array;
  readonly vx: Float64Array; readonly vy: Float64Array; readonly vz: Float64Array;
  /** o comando de cada um: pra onde quer ir, com tamanho até 1 */
  readonly cx: Float64Array; readonly cz: Float64Array;
  /** passos que faltam: do impulso, da recarga, da tontura de uma pancada */
  readonly imp: Float64Array; readonly rec: Float64Array; readonly ton: Float64Array;
  /** caiu: fora da rodada (continua despencando, sem tocar em ninguém) */
  readonly fora: Uint8Array;
  readonly chao: Uint8Array;
  /** força da última batida (a cena usa nas faíscas) */
  readonly batida: Float64Array;
  /** quem encostou por último, e quando */
  readonly toque: Int32Array; readonly toqueEm: Float64Array;
  private readonly pede: Uint8Array;
  /** última direção pedida: o impulso parado sai pra lá */
  private readonly dx: Float64Array; private readonly dz: Float64Array;
  /** passos desde a largada (negativo na contagem: nada se mexe) */
  k = 0;
  /** passo em que a rodada acabou: o chão para de cair (-1 = ainda não) */
  fim = -1;

  constructor(readonly arena: Arena, readonly n: number) {
    const v = () => new Float64Array(n);
    this.px = v(); this.py = v(); this.pz = v(); this.vx = v(); this.vy = v(); this.vz = v(); this.cx = v(); this.cz = v();
    this.imp = v(); this.rec = v(); this.ton = v(); this.batida = v(); this.toqueEm = v(); this.dx = v(); this.dz = v();
    this.fora = new Uint8Array(n); this.chao = new Uint8Array(n); this.pede = new Uint8Array(n);
    this.toque = new Int32Array(n).fill(-1);
    // ninguém larga já com o impulso pronto
    this.rec.fill(RECARGA_PASSOS);
    for (let i = 0; i < n; i++) {
      const p = arena.vagas[i % arena.vagas.length] as { x: number; z: number };
      this.px[i] = p.x; this.py[i] = RAIO; this.pz[i] = p.z;
      const d = Math.sqrt(p.x * p.x + p.z * p.z);
      this.dx[i] = d > 0.1 ? -p.x / d : 0; this.dz[i] = d > 0.1 ? -p.z / d : 1;
    }
  }

  /** o relógio do chão: para quando a rodada acaba */
  get kChao(): number { return this.fim >= 0 && this.k > this.fim ? this.fim : this.k; }
  solido(l: number, k = this.kChao): boolean { return l >= 0 && k < (this.arena.ladrilhos[l] as { cai: number }).cai; }

  comandar(i: number, x: number, z: number) {
    const q = Math.sqrt(x * x + z * z), f = q > 1 ? 1 / q : 1;
    this.cx[i] = x * f; this.cz[i] = z * f;
    if (q > 0.2) { this.dx[i] = x / q; this.dz[i] = z / q; }
  }
  /** Pede o impulso (sai no próximo passo, se estiver carregado). */
  impulsar(i: number) { this.pede[i] = 1; }

  passo() {
    this.k++;
    if (this.k <= 0) { this.pede.fill(0); return; }
    for (let i = 0; i < this.n; i++) {
      this.batida[i] = (this.batida[i] as number) * 0.9;
      if (this.fora[i]) this.despencar(i); else this.mover(i);
    }
    this.entreElas();
    for (let i = 0; i < this.n; i++) if (!this.fora[i] && (this.py[i] as number) < Y_FORA) this.fora[i] = 1;
  }

  private despencar(i: number) {
    if ((this.py[i] as number) < -60) return;
    this.vy[i] = (this.vy[i] as number) - GRAVIDADE * H;
    this.px[i] = (this.px[i] as number) + (this.vx[i] as number) * H;
    this.py[i] = (this.py[i] as number) + (this.vy[i] as number) * H;
    this.pz[i] = (this.pz[i] as number) + (this.vz[i] as number) * H;
  }

  private mover(i: number) {
    const rec = this.rec[i] as number, imp = this.imp[i] as number, ton = this.ton[i] as number;
    if (rec > 0) this.rec[i] = rec - 1;
    if (ton > 0) this.ton[i] = ton - 1;
    if (imp > 0) this.imp[i] = imp - 1;
    if (this.pede[i]) {
      this.pede[i] = 0;
      if (rec <= 0 && (this.py[i] as number) > -0.2) {
        const x = this.dx[i] as number, z = this.dz[i] as number;
        // sai sempre com a mesma força: o que vinha de lado some, o que já ia pra lá soma
        const v = Math.max(0, (this.vx[i] as number) * x + (this.vz[i] as number) * z);
        this.vx[i] = x * (v * 0.6 + IMPULSO); this.vz[i] = z * (v * 0.6 + IMPULSO);
        this.imp[i] = IMPULSO_PASSOS; this.rec[i] = RECARGA_PASSOS;
      }
    }
    const x = this.cx[i] as number, z = this.cz[i] as number;
    let ax = x * VEL - (this.vx[i] as number), az = z * VEL - (this.vz[i] as number);
    const q = Math.sqrt(ax * ax + az * az);
    if (q > 1e-6) {
      const parado = x * x + z * z < 0.01;
      let max = !this.chao[i] ? NO_AR : parado ? FREIA : ACELERA;
      // no impulso e logo depois de uma pancada, o comando quase não segura
      if ((this.imp[i] as number) > 0) max *= 0.25; else if ((this.ton[i] as number) > 0) max *= 0.55;
      const a = Math.min(max, q * 9) / q;
      ax *= a; az *= a;
      this.vx[i] = (this.vx[i] as number) + ax * H;
      this.vz[i] = (this.vz[i] as number) + az * H;
    }
    this.vy[i] = (this.vy[i] as number) - GRAVIDADE * H;
    const gx = this.vx[i] as number, gy = this.vy[i] as number, gz = this.vz[i] as number, v2 = gx * gx + gy * gy + gz * gz;
    if (v2 > V_MAX * V_MAX) {
      const f = V_MAX / Math.sqrt(v2);
      this.vx[i] = (this.vx[i] as number) * f; this.vy[i] = (this.vy[i] as number) * f; this.vz[i] = (this.vz[i] as number) * f;
    }
    this.px[i] = (this.px[i] as number) + (this.vx[i] as number) * H;
    this.py[i] = (this.py[i] as number) + (this.vy[i] as number) * H;
    this.pz[i] = (this.pz[i] as number) + (this.vz[i] as number) * H;
    this.chao[i] = 0;
    this.piso(i);
    this.obstaculos(i);
  }

  private contato(i: number, nx: number, ny: number, nz: number, fundo: number, rebate: number, sx = 0, sz = 0) {
    this.px[i] = (this.px[i] as number) + nx * fundo;
    this.py[i] = (this.py[i] as number) + ny * fundo;
    this.pz[i] = (this.pz[i] as number) + nz * fundo;
    const vn = ((this.vx[i] as number) - sx) * nx + (this.vy[i] as number) * ny + ((this.vz[i] as number) - sz) * nz;
    if (vn < 0) {
      const j = -(1 + (vn < -1.5 ? rebate : 0)) * vn;
      this.vx[i] = (this.vx[i] as number) + nx * j; this.vy[i] = (this.vy[i] as number) + ny * j; this.vz[i] = (this.vz[i] as number) + nz * j;
      if (ny < 0.5 && -vn > (this.batida[i] as number)) this.batida[i] = -vn;
    }
    if (ny > 0.5) this.chao[i] = 1;
  }

  /** O chão: em cima de um ladrilho é plano; na beirada (ou num buraco), o ponto mais perto dos ladrilhos em volta. */
  private piso(i: number) {
    const x = this.px[i] as number, y = this.py[i] as number, z = this.pz[i] as number;
    if (y > RAIO + 0.001 || y < -ESPESSURA - RAIO) return;
    const { mapa, ladrilhos } = this.arena, [q, r] = hexDe(x, z), k = this.kChao;
    if (q < -60 || q > 60 || r < -60 || r > 60) return;
    let melhor = RAIO * RAIO, bx = 0, by = 0, bz = 0, achou = false;
    for (let v = 0; v < 7; v++) {
      const d = VIZ7[v] as readonly [number, number], id = mapa.get(chaveHex(q + d[0], r + d[1]));
      if (id === undefined) continue;
      const l = ladrilhos[id] as { x: number; z: number; cai: number };
      if (k >= l.cai) continue;
      // o ponto do hexágono mais perto: recua o que passar de cada lado (duas voltas acertam os cantos)
      let hx = x - l.x, hz = z - l.z, dentro = true;
      for (let t = 0; t < 2; t++) for (let s = 0; s < 6; s++) {
        const n = LADOS[s] as readonly [number, number], p = hx * n[0] + hz * n[1] - APOTEMA;
        if (p > 1e-9) { hx -= n[0] * p; hz -= n[1] * p; dentro = false; }
      }
      if (dentro && y > -0.25) { this.contato(i, 0, 1, 0, RAIO - y, 0.15); return; }
      const ex = x - l.x - hx, ez = z - l.z - hz, ey = y > 0 ? y : y < -ESPESSURA ? y + ESPESSURA : 0;
      const w = ex * ex + ey * ey + ez * ez;
      if (w < melhor && w > 1e-12) { melhor = w; bx = ex; by = ey; bz = ez; achou = true; }
    }
    if (!achou) return;
    const d = Math.sqrt(melhor);
    this.contato(i, bx / d, by / d, bz / d, RAIO - d, 0.1);
  }

  /** ângulo da barra que gira, no passo `k` */
  anguloBarra(k: number): number { const b = this.arena.barra; return b ? b.fase + b.vel * Math.max(0, k) * H : 0; }

  private obstaculos(i: number) {
    const { pinos, barra } = this.arena;
    for (let p = 0; p < pinos.length; p++) {
      const o = pinos[p] as { x: number; z: number; r: number; ladrilho: number };
      const dx = (this.px[i] as number) - o.x, dz = (this.pz[i] as number) - o.z, m = o.r + RAIO, q = dx * dx + dz * dz;
      if (q >= m * m || q < 1e-9 || (this.py[i] as number) < -0.3 || !this.solido(o.ladrilho)) continue;
      const d = Math.sqrt(q);
      this.contato(i, dx / d, 0, dz / d, m - d, 1.05);
    }
    if (barra && this.solido(barra.ladrilho) && (this.py[i] as number) > -0.3) {
      const ang = this.anguloBarra(this.k), ux = seno(ang), uz = cosseno(ang);
      const ox = (this.px[i] as number) - barra.x, oz = (this.pz[i] as number) - barra.z;
      let c = ox * ux + oz * uz;
      c = c < -barra.meia ? -barra.meia : c > barra.meia ? barra.meia : c;
      const dx = ox - ux * c, dz = oz - uz * c, m = barra.r + RAIO, q = dx * dx + dz * dz;
      if (q < m * m && q > 1e-9) {
        const d = Math.sqrt(q);
        this.contato(i, dx / d, 0, dz / d, m - d, 0.5, uz * c * barra.vel, -ux * c * barra.vel);
      }
    }
  }

  private entreElas() {
    const D = 2 * RAIO;
    for (let i = 0; i < this.n; i++) {
      if (this.fora[i]) continue;
      for (let j = i + 1; j < this.n; j++) {
        if (this.fora[j]) continue;
        const dx = (this.px[j] as number) - (this.px[i] as number), dy = (this.py[j] as number) - (this.py[i] as number), dz = (this.pz[j] as number) - (this.pz[i] as number);
        const q = dx * dx + dy * dy + dz * dz;
        if (q >= D * D || q < 1e-9) continue;
        const d = Math.sqrt(q), nx = dx / d, ny = dy / d, nz = dz / d;
        const fi = (this.imp[i] as number) > 0, fj = (this.imp[j] as number) > 0;
        // pi: a parte do empurrão que fica com i (o mais leve sai mais do lugar)
        const mi = fi ? MASSA_IMPULSO : 1, mj = fj ? MASSA_IMPULSO : 1, pi = mj / (mi + mj), pj = 1 - pi, m = D - d;
        this.px[i] = (this.px[i] as number) - nx * m * pi; this.py[i] = (this.py[i] as number) - ny * m * pi; this.pz[i] = (this.pz[i] as number) - nz * m * pi;
        this.px[j] = (this.px[j] as number) + nx * m * pj; this.py[j] = (this.py[j] as number) + ny * m * pj; this.pz[j] = (this.pz[j] as number) + nz * m * pj;
        this.toque[i] = j; this.toque[j] = i; this.toqueEm[i] = this.toqueEm[j] = this.k;
        const vn = ((this.vx[j] as number) - (this.vx[i] as number)) * nx + ((this.vy[j] as number) - (this.vy[i] as number)) * ny + ((this.vz[j] as number) - (this.vz[i] as number)) * nz;
        if (vn >= 0) continue;
        // só um no impulso: a pancada soma um empurrão fixo pro outro; os dois: cada um leva metade
        const g = -(1 + (vn < -1 ? 0.55 : 0)) * vn, forte = vn < -2.5;
        const gi = g * pi + (fj && forte ? (fi ? PANCADA / 2 : PANCADA) : 0), gj = g * pj + (fi && forte ? (fj ? PANCADA / 2 : PANCADA) : 0);
        this.vx[i] = (this.vx[i] as number) - nx * gi; this.vy[i] = (this.vy[i] as number) - ny * gi; this.vz[i] = (this.vz[i] as number) - nz * gi;
        this.vx[j] = (this.vx[j] as number) + nx * gj; this.vy[j] = (this.vy[j] as number) + ny * gj; this.vz[j] = (this.vz[j] as number) + nz * gj;
        if (gi > 4) this.ton[i] = Math.max(this.ton[i] as number, Math.round(Math.min(36, gi * 4)));
        if (gj > 4) this.ton[j] = Math.max(this.ton[j] as number, Math.round(Math.min(36, gj * 4)));
        // quem acertou no impulso perde o resto dele
        if (fi && forte) this.imp[i] = Math.min(this.imp[i] as number, 4);
        if (fj && forte) this.imp[j] = Math.min(this.imp[j] as number, 4);
        if (-vn > (this.batida[i] as number)) this.batida[i] = -vn;
        if (-vn > (this.batida[j] as number)) this.batida[j] = -vn;
      }
    }
  }

  /** quem derrubou `i` (o último que encostou há pouco), ou -1 */
  culpado(i: number): number { return (this.toque[i] as number) >= 0 && this.k - (this.toqueEm[i] as number) < CREDITO ? (this.toque[i] as number) : -1; }

  // ---------- a foto que viaja ----------
  estado(i: number): number[] {
    const c = (x: number | undefined) => Math.round((x as number) * 100) + 0;
    return [c(this.px[i]), c(this.py[i]), c(this.pz[i]), c(this.vx[i]), c(this.vy[i]), c(this.vz[i]), c(this.cx[i]), c(this.cz[i]), this.imp[i] as number, this.rec[i] as number, this.ton[i] as number, this.fora[i] as number];
  }
  carregar(i: number, e: readonly number[]) {
    const c = (j: number) => (e[j] as number) / 100;
    this.px[i] = c(0); this.py[i] = c(1); this.pz[i] = c(2); this.vx[i] = c(3); this.vy[i] = c(4); this.vz[i] = c(5);
    this.comandar(i, c(6), c(7));
    this.imp[i] = e[8] as number; this.rec[i] = e[9] as number; this.ton[i] = e[10] as number; this.fora[i] = e[11] ? 1 : 0;
    this.chao[i] = (this.py[i] as number) < RAIO + 0.03 && (this.py[i] as number) > 0 ? 1 : 0;
    this.pede[i] = 0;
  }
}
