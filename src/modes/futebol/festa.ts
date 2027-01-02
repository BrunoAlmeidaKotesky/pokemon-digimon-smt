// A torcida viva: bandeiras tremulando, flashes de câmera nos lances de perigo e fumaça da cor do time no gol. Fica entre
// a arquibancada e as placas do fundo; não sabe de regra, só recebe o pedido.
import { CORES_TIME, type Campo, type Time } from '../../futebol/tipos';
import type { Camera } from './camera';
import { sorteio } from './cenario';
import { tela } from './figuras';
import { macio } from './luz';

interface Bandeira { x: number; y: number; z: number; cor: string; fase: number; tam: number }
interface Flash { x: number; y: number; z: number; t: number; r: number }
interface Fumo { x: number; y: number; z: number; vx: number; vz: number; r: number; t: number; vida: number; time: Time }
/** segundos que um flash dura, e quantos podem estar acesos */
const FLASH = 0.16, MAX_FLASH = 14;
/** "255 68 56" de "#ff4438" */
const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)).join(' ');

/** Altura do pulo da torcida na onda que corre a arquibancada: 0 a 1 em cada ponto. */
export function ola(x: number, t: number, comprimento: number): number {
  const volta = comprimento + 40, d = Math.abs(((((x + 20 - t * 34) % volta) + volta) % volta) - volta / 2);
  return d < 7 ? Math.cos((d / 7) * (Math.PI / 2)) ** 2 : 0;
}

export class Festa {
  private readonly bandeiras: Bandeira[] = [];
  private readonly flashes: Flash[] = [];
  private readonly fumos: Fumo[] = [];
  private readonly brilho = Festa.estrela();
  private readonly fumaca = CORES_TIME.map(c => macio(rgb(c), 96));
  /** flashes que ainda faltam acender, e por quanto tempo */
  private pedidos = 0;
  private espera = 0;

  constructor(private readonly campo: Campo, semente: number) {
    const r = sorteio(semente + 91), { L, P } = campo;
    if (campo.cenario === 'quadra') return;
    for (let x = -6, i = 0; x < L + 8; i++) {
      // metade do campo de cada time
      this.bandeiras.push({ x, y: P + 7.6 + (i % 3) * 1.3, z: 2.2 + (i % 3) * 1.15, cor: CORES_TIME[x < L / 2 ? 0 : 1], fase: r() * 6, tam: 1 + r() * 0.5 });
      x += 5.5 + r() * 9;
    }
  }
  private static estrela() {
    const [c, g] = tela(64, 64);
    g.drawImage(macio('225 238 255', 64), 0, 0);
    g.fillStyle = '#fff'; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, q = i % 2 ? 4 : 31; g.lineTo(32 + Math.cos(a) * q, 32 + Math.sin(a) * q); }
    g.fill();
    return c;
  }
  flash(quantos: number) { this.pedidos = Math.min(40, this.pedidos + quantos); }
  /** Fumaça subindo atrás das placas, do lado do gol. */
  fumar(time: Time, direita: boolean) {
    const { L, P } = this.campo;
    for (let i = 0; i < 26; i++) {
      const x = (direita ? L - 2 : 2) + (Math.random() - 0.5) * 34;
      this.fumos.push({ x, y: P + 5 + Math.random() * 3, z: Math.random(), vx: (Math.random() - 0.5) * 1.4, vz: 1.2 + Math.random() * 1.8, r: 1.6 + Math.random() * 1.8, t: -Math.random() * 0.9, vida: 2.4 + Math.random() * 1.4, time });
    }
  }
  passar(dt: number, cam: Camera) {
    for (let i = this.flashes.length - 1; i >= 0; i--) if ((this.flashes[i]!.t += dt) > FLASH) this.flashes.splice(i, 1);
    this.espera -= dt;
    if (this.pedidos > 0 && this.espera <= 0 && this.flashes.length < MAX_FLASH) {
      const meia = cam.W / 2 / cam.k(this.campo.P + 8, 3), f = Math.floor(Math.random() * 6);
      this.flashes.push({ x: cam.x + (Math.random() - 0.5) * 2 * meia, y: this.campo.P + 7 + f * 1.3, z: 2.9 + f * 1.15, t: 0, r: 1.1 + Math.random() * 0.9 });
      this.pedidos--; this.espera = 0.02 + Math.random() * 0.06;
    }
    for (let i = this.fumos.length - 1; i >= 0; i--) {
      const f = this.fumos[i]!;
      if ((f.t += dt) > f.vida) { this.fumos.splice(i, 1); continue; }
      if (f.t > 0) { f.x += f.vx * dt; f.z += f.vz * dt; f.r += dt * 1.1; }
    }
  }
  desenhar(g: CanvasRenderingContext2D, cam: Camera, t: number, animo: number) {
    for (const b of this.bandeiras) {
      const sobe = animo * 1.3, p = cam.p(b.x + Math.sin(t * (1.6 + animo * 2.4) + b.fase) * (0.35 + animo * 0.9), b.y, b.z + sobe), k = p.k;
      if (p.x < -6 * k || p.x > cam.W + 2 * k || p.y < 0) continue;
      const h = 3 * b.tam * k, w = 2.5 * b.tam * k, a = 1.5 * b.tam * k;
      g.strokeStyle = '#d9dde8'; g.lineWidth = Math.max(1, 0.09 * k);
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - h); g.stroke();
      // o pano ondula mais longe do mastro
      const onda = (u: number) => Math.sin(t * (5 + animo * 5) + b.fase - u * 4.2) * u * 0.28 * a;
      g.fillStyle = b.cor; g.beginPath(); g.moveTo(p.x, p.y - h);
      for (let i = 1; i <= 6; i++) g.lineTo(p.x + (w * i) / 6, p.y - h + onda(i / 6));
      for (let i = 6; i >= 0; i--) g.lineTo(p.x + (w * i) / 6, p.y - h + a + onda(i / 6));
      g.fill();
      g.fillStyle = '#ffffffd0'; g.beginPath(); g.moveTo(p.x, p.y - h + a * 0.38);
      for (let i = 1; i <= 6; i++) g.lineTo(p.x + (w * i) / 6, p.y - h + a * 0.38 + onda(i / 6));
      for (let i = 6; i >= 0; i--) g.lineTo(p.x + (w * i) / 6, p.y - h + a * 0.62 + onda(i / 6));
      g.fill();
    }
    for (const f of this.fumos) {
      if (f.t < 0) continue;
      const p = cam.p(f.x, f.y, f.z), r = f.r * p.k, u = f.t / f.vida;
      g.globalAlpha = 0.5 * Math.min(1, u * 5) * (1 - u);
      g.drawImage(this.fumaca[f.time]!, p.x - r, p.y - r, r * 2, r * 2);
    }
    if (this.flashes.length) {
      g.globalCompositeOperation = 'lighter';
      for (const f of this.flashes) {
        const p = cam.p(f.x, f.y, f.z), r = f.r * p.k * (1 - (f.t / FLASH) * 0.5);
        g.globalAlpha = 1 - f.t / FLASH;
        g.drawImage(this.brilho, p.x - r, p.y - r, r * 2, r * 2);
      }
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
  }
}
