// Empurra-empurra no aparelho de quem não é o host: a última foto que chegou já é passado. Daqui, a mesma física anda da
// foto até o instante em que um comando dado agora chegaria no host (ida e volta da rede), repetindo os comandos que ele
// ainda não viu. Assim a minha bolinha responde na hora, e as outras aparecem onde vão estar na batida. Quando a foto
// seguinte discorda, a diferença some aos poucos na tela em vez de dar um pulo.
import { PASSOS_S } from './fisica';
import type { Arena } from './arena';
import type { Foto } from './rodada';
import { CAMPOS, Ringue } from './ringue';

const PASSO_MS = 1000 / PASSOS_S;
/** sem foto nova por este tempo, para de adivinhar */
const CEGO_MS = 450;
/** sem foto por este tempo, a tela avisa */
export const ATRASO_MS = 1500;
/** ida e volta maior que isto não se compensa inteira (adivinhar tão longe erra muito) */
const IDA_VOLTA_MAX = 350;
/** de quanto em quanto tempo o comando vai pro host, mudando ou não */
export const ENVIO_MS = 50;

export interface Envio { n: number; x: number; z: number; impulso: boolean }

export class Previsao {
  readonly m: Ringue;
  readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array;
  /** o relógio do que está na tela, em passos */
  k: number;
  /** ida e volta medida (ms); -1 = ainda não sei */
  idaVolta = -1;
  /** o tamanho da última correção da minha bolinha (m), pra medir */
  correcao = 0;
  private readonly ax: Float64Array; private readonly ay: Float64Array; private readonly az: Float64Array;
  private readonly ox: Float64Array; private readonly oy: Float64Array; private readonly oz: Float64Array;
  private foto: Foto | null = null;
  private fotoEm = 0;
  private alvo = 0;
  private fila: (Envio & { em: number })[] = [];
  private n = 0;
  private mandei = -1e9;
  private agora = 0;

  /** `eu`: índice da minha bolinha (-1 = só assisto) */
  constructor(arena: Arena, n: number, private readonly eu: number, k: number) {
    this.m = new Ringue(arena, n);
    this.m.k = this.k = Math.floor(k);
    const v = () => new Float64Array(n);
    this.x = Float64Array.from(this.m.px); this.y = Float64Array.from(this.m.py); this.z = Float64Array.from(this.m.pz);
    this.ax = Float64Array.from(this.m.px); this.ay = Float64Array.from(this.m.py); this.az = Float64Array.from(this.m.pz);
    this.ox = v(); this.oy = v(); this.oz = v();
  }

  receber(f: Foto, agora: number) {
    if (f.b.length !== this.m.n || f.b.some(b => b.length !== CAMPOS + 2) || (this.foto && f.k < this.foto.k)) return;
    const { m, eu } = this;
    const primeira = !this.foto;
    // onde a tela estaria agora: a correção é só a diferença de verdade
    if (!primeira) this.quadro(agora);
    this.foto = f; this.fotoEm = agora;
    const meu = eu >= 0 ? (f.b[eu] as number[]) : null, visto = meu ? (meu[CAMPOS] as number) : 0;
    // recarreguei a página: continua a conta de onde o host parou
    if (visto > this.n) this.n = visto;
    const ida = this.fila.find(c => c.n === visto);
    if (ida && meu) {
      const v = Math.max(0, agora - ida.em - (meu[CAMPOS + 1] as number) * PASSO_MS);
      if (v < 3000) this.idaVolta = this.idaVolta < 0 ? v : this.idaVolta + (v - this.idaVolta) * 0.12;
    }
    this.fila = this.fila.filter(c => c.n > visto);
    for (let i = 0; i < m.n; i++) m.carregar(i, f.b[i] as number[]);
    m.k = f.k; m.fim = f.fim;
    this.guardar();
    // refaz o caminho até agora, com os comandos que o host ainda não viu entrando na hora certa
    const volta = this.volta, ate = f.k + Math.round(volta / PASSO_MS), ini = agora - volta;
    for (const c of this.fila) {
      const k = Math.min(ate, f.k + Math.max(0, Math.floor((c.em - ini) / PASSO_MS)));
      while (m.k < k) this.passo();
      this.aplicar(c);
    }
    while (m.k < ate) this.passo();
    this.alvo = ate;
    if (primeira) { this.k = ate; this.ox.fill(0); this.oy.fill(0); this.oz.fill(0); return; }
    for (let i = 0; i < m.n; i++) {
      const dx = (this.x[i] as number) - (m.px[i] as number), dy = (this.y[i] as number) - (m.py[i] as number), dz = (this.z[i] as number) - (m.pz[i] as number);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (i === eu) this.correcao = d;
      const g = d > 3 ? 0 : 1;
      this.ox[i] = dx * g; this.oy[i] = dy * g; this.oz[i] = dz * g;
    }
  }
  private get volta(): number { return Math.min(IDA_VOLTA_MAX, Math.max(0, this.idaVolta)); }
  private guardar() { this.ax.set(this.m.px); this.ay.set(this.m.py); this.az.set(this.m.pz); }
  private passo() {
    const { m } = this, antes = Uint8Array.from(m.fora);
    this.guardar();
    m.passo();
    // quem decide que alguém caiu é o host: aqui a bolinha só despenca
    for (let i = 0; i < m.n; i++) if (m.fora[i] && !antes[i]) m.fora[i] = (m.py[i] as number) < -6 ? 1 : 0;
  }
  private aplicar(c: Envio) {
    if (this.eu < 0) return;
    this.m.comandar(this.eu, c.x, c.z);
    if (c.impulso) this.m.impulsar(this.eu);
  }

  /** O comando de agora. Devolve o que mandar pro host, ou null (mandei há pouco e nada mudou). */
  comandar(x: number, z: number, impulso: boolean, agora: number): Envio | null {
    if (this.eu < 0) return null;
    const c = (v: number) => Math.round(v * 100) / 100 + 0, u = this.fila[this.fila.length - 1];
    x = c(x); z = c(z);
    const mudou = !u || Math.abs(u.x - x) + Math.abs(u.z - z) > 0.12 || (!x && !z && (u.x || u.z));
    const passou = agora - this.mandei;
    if (!impulso && passou < (mudou ? 25 : ENVIO_MS)) return null;
    this.mandei = agora;
    const e: Envio = { n: ++this.n, x, z, impulso };
    this.fila.push({ ...e, em: agora });
    if (this.fila.length > 80) this.fila.shift();
    this.aplicar(e);
    return e;
  }

  /** Anda até agora e deixa em x, y, z onde desenhar cada uma. */
  quadro(agora: number): void {
    const { m } = this, dt = Math.min(0.2, Math.max(0, (agora - this.agora) / 1000));
    this.agora = agora;
    let f = 1;
    if (this.foto) {
      const passou = Math.min(CEGO_MS, agora - this.fotoEm), ate = this.foto.k + (this.volta + passou) / PASSO_MS;
      while (m.k < Math.floor(ate)) this.passo();
      f = Math.min(1, Math.max(0, ate - m.k));
      this.alvo = Math.max(this.alvo, ate);
      // o relógio do chão anda liso: a foto adianta ou atrasa aos poucos
      this.k += dt * PASSOS_S;
      const falta = this.alvo - this.k;
      this.k += Math.abs(falta) > 60 ? falta : falta * Math.min(1, dt * 5);
    }
    const some = Math.exp(-dt * 11);
    for (let i = 0; i < m.n; i++) {
      this.ox[i] = (this.ox[i] as number) * some; this.oy[i] = (this.oy[i] as number) * some; this.oz[i] = (this.oz[i] as number) * some;
      const ponto = (a: Float64Array, p: Float64Array) => (a[i] as number) + ((p[i] as number) - (a[i] as number)) * f;
      this.x[i] = ponto(this.ax, m.px) + (this.ox[i] as number);
      this.y[i] = ponto(this.ay, m.py) + (this.oy[i] as number);
      this.z[i] = ponto(this.az, m.pz) + (this.oz[i] as number);
    }
  }
  /** há quanto tempo não chega foto (ms); 0 = nenhuma ainda */
  silencio(agora: number): number { return this.foto ? agora - this.fotoEm : 0; }
}
