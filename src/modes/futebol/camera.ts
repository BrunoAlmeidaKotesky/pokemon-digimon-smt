// A câmera do futebol: alta, inclinada e andando só de lado. Por isso tudo o que está à mesma distância (y) tem o mesmo
// tamanho na tela, o que deixa o cenário barato (cenario.ts). Subir ou descer a imagem (dy) é só um deslocamento.
import type { Campo, QuadroFut } from '../../futebol/tipos';

export interface Ponto { x: number; y: number; k: number }
/** quanto chega perto do alvo por segundo, sem depender dos quadros por segundo */
const suave = (dt: number, v: number) => 1 - Math.exp(-dt * v);

export class Camera {
  x = 0; dy = 0; f = 1; W = 1; H = 1;
  private readonly D: number;
  private readonly alto: number;
  private readonly C = Math.cos(0.67);
  private readonly S = Math.sin(0.67);
  private f0 = 1;
  private topo = 0;
  private baixo = 0;
  private zoom = 1;
  private livre = 0;
  private tremor = 0;
  /** posição sem o tranco, e o tranco de uma pancada: passos pro lado e pixels pra baixo */
  private cx = 0;
  private ox = 0;
  private oy = 0;
  private lados = 0;

  constructor(private readonly campo: Campo) {
    this.D = campo.P * 0.4 + 2;
    this.alto = campo.P * 0.6;
    this.x = this.cx = campo.L / 2;
  }
  /** `topo`, `baixo`: faixas da tela (px) que o campo não deve ocupar. `lados`: quanto a câmera passa do fim do campo, pra o
   * gol não ficar embaixo dos botões. */
  medir(W: number, H: number, topo: number, baixo: number, lados: number) {
    this.W = W; this.H = H; this.topo = topo; this.baixo = baixo; this.lados = lados;
    const a = W / H, meio = this.prof(this.campo.P / 2, 0);
    // em pé, mostra menos campo na horizontal, senão os personagens somem
    const vista = this.campo.vista * (a < 1 ? 0.3 + a * 0.52 : Math.min(1.12, 0.62 + a * 0.24));
    this.f = (W * meio) / vista;
    // campo bem mais alto que a tela: afasta até sobrar pouco pra acompanhar na vertical
    const cabe = (H - topo - baixo) * 1.24, mede = this.faixa();
    if (mede > cabe) this.f *= cabe / mede;
    this.f0 = this.f;
    this.zoom = 1;
    this.dy = 0;
  }
  /** altura na tela da lateral de perto até a do fundo */
  private faixa() { const dy = this.dy; this.dy = 0; const a = this.sy(-2.6, 0) - this.sy(this.campo.P, 0); this.dy = dy; return a; }
  prof(y: number, z: number) { return (y + this.D) * this.C + (this.alto - z) * this.S; }
  sy(y: number, z: number) { return this.H / 2 - (this.f * ((y + this.D) * this.S - (this.alto - z) * this.C)) / this.prof(y, z) + this.dy; }
  k(y: number, z = 0) { return this.f / this.prof(y, z); }
  p(x: number, y: number, z = 0): Ponto { const k = this.k(y, z); return { x: this.W / 2 + (x - this.x) * k, y: this.sy(y, z), k }; }
  pol(g: CanvasRenderingContext2D, ps: readonly (readonly [number, number, number])[]) {
    g.beginPath();
    for (const [x, y, z] of ps) { const q = this.p(x, y, z); g.lineTo(q.x, q.y); }
    g.closePath(); g.fill();
  }
  seg(g: CanvasRenderingContext2D, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const a = this.p(x0, y0, z0), b = this.p(x1, y1, z1);
    g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
  }
  tremer(v: number) { this.tremor = Math.max(this.tremor, v); }
  /** A imagem é jogada pro lado de onde a pancada foi e volta. */
  tranco(x: number, y: number) { this.ox = Math.max(-1.2, Math.min(1.2, this.ox + x)); this.oy = Math.max(-0.05, Math.min(0.05, this.oy + y)); }

  seguir(q: QuadroFut, dt: number, primeira: boolean) {
    const { L, P } = this.campo, b = q.bola, perto = q.fase === 'penalti' || q.fase === 'disputa';
    const s = primeira ? 1 : suave(dt, 3.2);
    this.zoom += ((perto ? 1.4 : q.fase === 'gol' ? 1.14 : 1) - this.zoom) * (primeira ? 1 : suave(dt, 2.2));
    this.f = this.f0 * this.zoom;
    const meia = this.W / 2 / this.k(P / 2), alvo = b.x + Math.max(-7, Math.min(7, b.vx * 0.28)) + (perto ? (b.x > L / 2 ? 2.5 : -2.5) : 0);
    const folga = 6 + this.lados / this.k(P / 2), min = meia - folga, max = L - meia + folga;
    // perto da câmera cabe menos campo na tela: no canto de baixo, a bola manda mais que a borda
    const alcance = this.W / 2 / this.k(b.y) - 3 - this.lados / this.k(b.y) * 0.4, x = min > max ? L / 2 : Math.max(min, Math.min(max, alvo));
    this.cx += (Math.max(b.x - alcance, Math.min(b.x + alcance, x)) - this.cx) * s;
    const solta = Math.exp(-dt * 11);
    this.ox *= solta; this.oy *= solta;
    this.x = this.cx + this.ox;
    // vertical: a bola fica no meio da tela, sem passar das placas do fundo nem da lateral de perto
    this.dy = 0;
    const fundo = this.sy(P, 0), lateral = this.sy(-2.6, 0), cabe = this.H - this.topo - this.baixo;
    const noTopo = Math.max(this.topo - fundo, this.topo * 0.62 - this.sy(P + 4.6, 2.5)), noPe = this.H - this.baixo - lateral;
    const meio = this.topo + cabe * 0.46;
    const y = perto ? this.topo + cabe * 0.5 - this.sy(P / 2, 1.5) : noPe >= noTopo ? noPe - (noPe - noTopo) * 0.28 : Math.max(noPe, Math.min(noTopo, meio - this.sy(Math.max(0, Math.min(P, b.y)), 0)));
    this.livre += (y - this.livre) * (primeira ? 1 : suave(dt, 2.6));
    this.tremor *= Math.exp(-dt * 7);
    this.dy = this.livre + this.oy * this.H + (this.tremor > 0.2 ? (Math.random() - 0.5) * this.tremor : 0);
  }
}
