// Uma rodada do Empurra-empurra no aparelho que manda nela (o host da sala, ou este, sem sala): anda no relógio de verdade,
// move os do computador, aceita os comandos dos jogadores e diz quem caiu, quando e por causa de quem.
import { CONTAGEM_MS } from './tipos';
import { PASSOS_S } from './fisica';
import { gerarArena, type ArenaCfg } from './arena';
import { Brigoes, type NivelBriga } from './brigoes';
import { Ringue, Y_FORA } from './ringue';

export interface Queda { i: number; /** ms desde a largada */ ms: number; /** índice de quem empurrou, ou -1 */ por: number }
/** O que viaja pra cada aparelho: o passo, o passo em que a rodada acabou (-1 = não acabou) e as bolinhas. */
export interface Foto {
  k: number; fim: number;
  /** por bolinha: Ringue.estado + o nº do último comando que valeu e há quantos passos ele chegou */
  b: number[][];
}
/** parado mais do que isto (o aparelho dormiu): a rodada espera em vez de pular */
const SALTO_MS = 1300;
/** sem notícia de um jogador por este tempo, a bolinha dele solta o comando */
const MUDO_MS = 700;

export class Rodada {
  readonly m: Ringue;
  readonly quedas: Queda[] = [];
  private readonly cerebro: Brigoes;
  private readonly cmd: { n: number; k: number; em: number }[];
  private resto = 0;
  /** de onde estava no passo anterior, pra desenhar entre um e outro */
  readonly ax: Float64Array; readonly ay: Float64Array; readonly az: Float64Array;

  /** `pc`: quem o computador controla (dá pra mudar no meio: quem cai da sala vira do computador até voltar) */
  constructor(cfg: ArenaCfg, readonly pc: boolean[], nivel: NivelBriga, semente: number, private ultimo: number) {
    this.m = new Ringue(gerarArena(cfg), pc.length);
    this.m.k = -Math.round((CONTAGEM_MS / 1000) * PASSOS_S);
    this.cerebro = new Brigoes(this.m, semente, nivel);
    this.cmd = pc.map(() => ({ n: 0, k: 0, em: 0 }));
    this.ax = Float64Array.from(this.m.px); this.ay = Float64Array.from(this.m.py); this.az = Float64Array.from(this.m.pz);
  }
  get dePe(): number { let n = 0; for (const f of this.m.fora) if (!f) n++; return n; }
  /** quanto do próximo passo já passou (0 a 1) */
  get fracao(): number { return this.resto; }

  /** O comando de um jogador; `n` cresce a cada um (fora de ordem ou repetido não vale). */
  comandar(i: number, n: number, x: number, z: number, impulso: boolean, agora: number) {
    const c = this.cmd[i];
    if (!c || this.pc[i] || n <= c.n) return;
    c.n = n; c.k = this.m.k; c.em = agora;
    this.m.comandar(i, x, z);
    if (impulso) this.m.impulsar(i);
  }

  avancar(agora: number) {
    let ms = agora - this.ultimo;
    this.ultimo = agora;
    if (!(ms > 0)) return;
    if (ms > SALTO_MS) ms = 50;
    const p = this.resto + (ms / 1000) * PASSOS_S, n = Math.floor(p);
    this.resto = p - n;
    for (let i = 0; i < this.pc.length; i++) if (!this.pc[i] && agora - (this.cmd[i] as { em: number }).em > MUDO_MS) this.m.comandar(i, 0, 0);
    for (let k = 0; k < n; k++) this.passo();
  }
  private passo() {
    const { m } = this;
    this.ax.set(m.px); this.ay.set(m.py); this.az.set(m.pz);
    if (m.k >= 0) for (let i = 0; i < m.n; i++) if (this.pc[i] && !m.fora[i]) this.cerebro.comandar(i);
    const antes = Uint8Array.from(m.fora);
    m.passo();
    for (let i = 0; i < m.n; i++) if (m.fora[i] && !antes[i]) this.anotar(i, m.culpado(i));
  }
  private anotar(i: number, por: number) {
    // depois que só sobrou um, a rodada já foi decidida
    if (this.m.fim >= 0) return;
    this.quedas.push({ i, ms: Math.max(0, Math.round((this.m.k / PASSOS_S) * 1000)), por });
    if (this.dePe <= 1) this.m.fim = Math.max(0, this.m.k);
  }
  /** Tira alguém da rodada na hora (saiu da sala, desistiu). */
  tirar(i: number) {
    const { m } = this;
    if (m.fora[i]) return;
    m.fora[i] = 1; m.py[i] = Math.min(m.py[i] as number, Y_FORA);
    this.anotar(i, -1);
  }
  /** Corre até sobrar um (ninguém mais do lado de cá está jogando). */
  terminar() { for (let t = 0; this.m.fim < 0 && t < 300 * PASSOS_S; t++) this.passo(); }

  foto(): Foto {
    const { m } = this;
    return { k: m.k, fim: m.fim, b: Array.from({ length: m.n }, (_, i) => [...m.estado(i), (this.cmd[i] as { n: number }).n, Math.max(0, Math.min(9999, m.k - (this.cmd[i] as { k: number }).k))]) };
  }
}
