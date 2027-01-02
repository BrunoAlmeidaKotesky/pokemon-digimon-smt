// Com a câmera atrás da bolinha não dá pra ver quem vem por trás: setas na borda da tela, na cor de cada adversário perto e
// fora da vista, e um mapinha redondo da arena, virado pra onde a câmera olha.
import { Vector3, type PerspectiveCamera } from 'three';
import { CANTO, type Arena } from '../../bolinhas/arena';
import { PASSOS_S } from '../../bolinhas/fisica';
import { naBorda, naVista, type Rumo } from './rumo';

/** a partir desta distância (m) a seta aparece */
const PERTO = 8.5;

export class Setas {
  private readonly itens: HTMLElement[];
  private readonly v = new Vector3();
  constructor(private readonly camada: HTMLElement, cores: readonly string[]) {
    this.itens = cores.map(cor => {
      const e = document.createElement('i');
      e.className = 'emp-seta'; e.hidden = true;
      e.style.setProperty('--c', cor);
      e.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2l9 18-9-5-9 5z"/></svg>';
      camada.append(e);
      return e;
    });
  }
  /** `bolas`: onde está cada uma; `vale`: se aquela conta (de pé e não é a minha) */
  mostrar(cam: PerspectiveCamera, r: Rumo, eu: Vector3, bolas: readonly { pos: Vector3 }[], vale: (i: number) => boolean) {
    const L = this.camada.clientWidth, A = this.camada.clientHeight, v = this.v;
    cam.updateMatrixWorld();
    v.copy(eu).project(cam);
    const cx = Math.min(L - 60, Math.max(60, (v.x * 0.5 + 0.5) * L)), cy = Math.min(A - 60, Math.max(60, (-v.y * 0.5 + 0.5) * A));
    this.itens.forEach((e, i) => {
      const p = bolas[i]!.pos, d = p.distanceTo(eu);
      let some = !vale(i) || d > PERTO;
      if (!some) { v.copy(p).project(cam); some = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; }
      e.hidden = some;
      if (some) return;
      const { lado, frente } = naVista(r, p.x - eu.x, p.z - eu.z), b = naBorda(lado, frente, cx, cy, 26, 70, L - 26, A - 26), forca = 1 - d / PERTO;
      e.style.opacity = (0.35 + 0.65 * Math.min(1, forca * 1.6)).toFixed(2);
      e.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px) rotate(${Math.atan2(lado, frente).toFixed(3)}rad) scale(${(0.75 + forca * 0.85).toFixed(2)})`;
    });
  }
  esconder() { for (const e of this.itens) e.hidden = true; }
  encerrar() { for (const e of this.itens) e.remove(); }
}

const LADO = 240;
export class Mapinha {
  private readonly g: CanvasRenderingContext2D;
  private readonly hex: Path2D[];
  private readonly k: number;
  private em = 0;
  constructor(c: HTMLCanvasElement, private readonly arena: Arena, private readonly cores: readonly string[]) {
    c.width = c.height = LADO;
    this.g = c.getContext('2d') as CanvasRenderingContext2D;
    this.k = (LADO / 2 - 10) / (arena.raio + CANTO);
    this.hex = arena.ladrilhos.map(l => {
      const p = new Path2D(), r = CANTO * 0.95;
      for (let i = 0; i < 6; i++) { const a = ((i + 0.5) * Math.PI) / 3; p.lineTo(l.x + r * Math.cos(a), l.z + r * Math.sin(a)); }
      p.closePath();
      return p;
    });
  }
  /** `k`: o passo do chão; `eu`: índice da minha (-1 = só assisto) */
  desenhar(agora: number, r: Rumo, k: number, bolas: readonly { pos: Vector3 }[], vale: (i: number) => boolean, eu: number) {
    if (agora - this.em < 45) return;
    this.em = agora;
    const { g } = this, e = this.k, M = LADO / 2, pisca = Math.floor((k / PASSOS_S) * 5) % 2 === 0;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, LADO, LADO);
    g.setTransform(-r.z * e, -r.x * e, r.x * e, -r.z * e, M, M);
    this.arena.ladrilhos.forEach((l, i) => {
      if (k >= l.cai) return;
      g.fillStyle = k < l.avisa ? '#e8ecf7' : pisca ? '#ff3043' : '#ffb3ba';
      g.fill(this.hex[i] as Path2D);
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < bolas.length; i++) if (i !== eu && vale(i)) this.ponto(r, bolas[i]!.pos, this.cores[i] as string, 9);
    if (eu < 0) return;
    // a minha é uma seta pra cima: o mapa está sempre virado pra onde a câmera olha
    const { lado, frente } = naVista(r, bolas[eu]!.pos.x, bolas[eu]!.pos.z), x = M + lado * e, y = M - frente * e;
    g.beginPath(); g.moveTo(x, y - 17); g.lineTo(x + 12, y + 11); g.lineTo(x, y + 5); g.lineTo(x - 12, y + 11); g.closePath();
    g.lineWidth = 5; g.strokeStyle = '#15171c'; g.stroke(); g.fillStyle = '#ffd34d'; g.fill();
  }
  private ponto(r: Rumo, p: Vector3, cor: string, raio: number) {
    const { lado, frente } = naVista(r, p.x, p.z), { g } = this;
    g.beginPath(); g.arc(LADO / 2 + lado * this.k, LADO / 2 - frente * this.k, raio, 0, 7);
    g.fillStyle = cor; g.fill(); g.lineWidth = 3; g.strokeStyle = '#15171c'; g.stroke();
  }
}
