// As contas dos efeitos das bolinhas, sem cena nem tela: o tremor da câmera, a mola que amassa e estica a bolinha, a
// leitura das batidas e o quanto a velocidade abre a câmera. Nada daqui volta pra física: é só o que se vê.

const limitar = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** 0 em `de`, 1 em `ate`, sem quina nas pontas */
export function rampa(x: number, de: number, ate: number): number {
  const t = limitar((x - de) / (ate - de), 0, 1);
  return t * t * (3 - 2 * t);
}
/** Ruído contínuo de -1 a 1: a câmera balança em vez de pular de um ponto pro outro. */
export function ruido(t: number, semente: number): number {
  const i = Math.floor(t), f = t - i, h = (n: number) => { const s = Math.sin(n * 127.1 + semente * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  return h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f);
}

/** segundos que o tremor mais forte leva pra acabar */
export const TREMOR_S = 0.3;
/** Tremor por "trauma": as batidas somam, e o balanço é o quadrado disso (fraca quase não treme, forte treme bem). */
export class Tremor {
  trauma = 0;
  private t = 0;
  bater(forca: number) { this.trauma = Math.min(1, this.trauma + Math.max(0, forca)); }
  /** O desvio de agora, de -1 a 1 em cada eixo; null = parado. */
  andar(dt: number): { x: number; y: number; gira: number } | null {
    if (this.trauma <= 0) return null;
    const f = this.trauma * this.trauma;
    this.trauma = Math.max(0, this.trauma - dt / TREMOR_S);
    this.t += dt * 24;
    return { x: f * ruido(this.t, 1), y: f * ruido(this.t, 2), gira: f * ruido(this.t, 3) };
  }
}

/** Mola amortecida: negativo = amassada no eixo da batida, positivo = esticada. */
export class Mola {
  x = 0;
  private v = 0;
  bater(forca: number) { this.v = limitar(this.v + forca * 9, -7, 7); }
  andar(dt: number): number {
    if (!this.x && !this.v) return 0;
    // passos curtos: com quadro comprido a mola explodiria
    for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; n > 0; n--) { this.v += (-420 * this.x - 15 * this.v) * h; this.x = limitar(this.x + this.v * h, -0.34, 0.34); }
    if (Math.abs(this.x) < 0.002 && Math.abs(this.v) < 0.05) this.x = this.v = 0;
    return this.x;
  }
}

/** Descobre batida e queda pela mudança da velocidade da física entre um quadro e o outro. */
export class Batidas {
  private readonly v: Float64Array;
  /** direção da última batida */
  nx = 0; ny = 1; nz = 0;
  constructor(n: number) { this.v = new Float64Array(n * 3).fill(NaN); }
  /** Força de 0 a 1 (0 = nada). `salto`: a bolinha mudou de lugar de uma vez (voltou pra pista). */
  ler(i: number, vx: number, vy: number, vz: number, salto = false): number {
    const k = i * 3, v = this.v, dx = vx - (v[k] as number), dy = vy - (v[k + 1] as number), dz = vz - (v[k + 2] as number);
    v[k] = vx; v[k + 1] = vy; v[k + 2] = vz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // abaixo disto é gravidade, comando e ladeira
    if (!(d > 2.2) || salto) return 0;
    this.nx = dx / d; this.ny = dy / d; this.nz = dz / d;
    return rampa(d, 1.5, 14);
  }
}
