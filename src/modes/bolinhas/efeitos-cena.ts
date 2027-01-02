// As peças dos efeitos na cena: faíscas e poeira, a fita de luz atrás da bolinha, as nuvens em volta, os riscos de
// velocidade e o brilho na beirada do vidro. Cada uma é criada uma vez e só se mexe; nada é baixado.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Points, PointsMaterial, Sprite, SpriteMaterial,
  SRGBColorSpace, Vector3, type Group, type MeshStandardMaterial,
} from 'three';
import { RAIO } from '../../bolinhas/fisica';
import { carimbo, type Tema } from './ceus';

type Fica = <T extends { dispose(): void }>(x: T) => T;
function tela(l: number, a = l): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = l; c.height = a;
  return [c, c.getContext('2d') as CanvasRenderingContext2D];
}
/** Bolinha macia: cheia no meio, sumindo na beirada. */
export function pontoMacio(cheio = 0.35, cor = '#ffffff'): CanvasTexture {
  const [c, g] = tela(64), d = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  d.addColorStop(0, cor); d.addColorStop(cheio, cor + 'e0'); d.addColorStop(1, cor + '00');
  g.fillStyle = d; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Faíscas, confete e poeira: um punhado de pontos reaproveitados, que somem aos poucos. */
export class Particulas {
  readonly malha: Points<BufferGeometry, PointsMaterial>;
  private readonly p; private readonly c; private readonly tam;
  private readonly v; private readonly vida; private readonly dura; private readonly base;
  /** quanto cada uma cai e quanto cresce: poeira sobe e abre, faísca cai e encolhe */
  private readonly peso;
  private i = 0;
  private vivas = 0;
  constructor(private readonly n: number, fica: Fica) {
    const f = (k: number) => new Float32Array(n * k);
    this.p = f(3).fill(-9999); this.c = f(4); this.tam = f(1); this.v = f(3); this.vida = f(1); this.dura = f(1); this.base = f(1); this.peso = f(1);
    const g = fica(new BufferGeometry());
    for (const [nome, l, k] of [['position', this.p, 3], ['color', this.c, 4], ['tam', this.tam, 1]] as const) g.setAttribute(nome, new BufferAttribute(l, k).setUsage(DynamicDrawUsage));
    const m = fica(new PointsMaterial({ size: 1, vertexColors: true, map: fica(pontoMacio()), transparent: true, depthWrite: false, toneMapped: false }));
    // o material do Three.js tem um tamanho só pra todos os pontos
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('uniform float size;', 'uniform float size;\nattribute float tam;').replace('gl_PointSize = size;', 'gl_PointSize = size * tam;'); };
    this.malha = new Points(g, m);
    this.malha.frustumCulled = false; this.malha.renderOrder = 6; this.malha.visible = false;
  }
  soltar(x: number, y: number, z: number, n: number, cores: readonly string[], forca: number, poeira = false) {
    const c = new Color();
    for (let k = 0; k < n; k++) {
      const i = (this.i = (this.i + 1) % this.n), a = Math.random() * 6.283, q = forca * (0.4 + Math.random() * 0.6);
      this.p.set([x, y, z], i * 3);
      // a poeira abre rente ao chão; a faísca espirra pra cima
      this.v.set(poeira ? [Math.cos(a) * q, 0.3 + Math.random() * 0.5, Math.sin(a) * q] : [(Math.random() - 0.5) * forca * 2, Math.random() * forca * 1.5, (Math.random() - 0.5) * forca * 2], i * 3);
      c.set(cores[k % cores.length] as string);
      this.c.set([c.r, c.g, c.b, 0], i * 4);
      this.dura[i] = this.vida[i] = poeira ? 0.35 + Math.random() * 0.3 : 0.5 + Math.random() * 0.9;
      this.base[i] = poeira ? 0.34 + Math.random() * 0.26 : 0.16 + Math.random() * 0.14;
      this.peso[i] = poeira ? 0 : 1;
    }
    this.vivas = 1;
  }
  andar(dt: number) {
    if (!this.vivas) return;
    this.vivas = 0;
    for (let i = 0; i < this.n; i++) {
      const v = (this.vida[i] as number) - dt;
      if ((this.vida[i] as number) <= 0) continue;
      this.vida[i] = v;
      const k = i * 3;
      if (v <= 0) { this.p[k + 1] = -9999; this.c[i * 4 + 3] = 0; continue; }
      this.vivas++;
      const f = v / (this.dura[i] as number), peso = this.peso[i] as number;
      if (peso) this.v[k + 1] = (this.v[k + 1] as number) - 12 * dt;
      else for (const a of [0, 2]) this.v[k + a] = (this.v[k + a] as number) * Math.exp(-dt * 5);
      for (let a = 0; a < 3; a++) this.p[k + a] = (this.p[k + a] as number) + (this.v[k + a] as number) * dt;
      this.c[i * 4 + 3] = peso ? Math.min(1, f * 2.2) : f * 0.5;
      this.tam[i] = (this.base[i] as number) * (peso ? 0.45 + 0.55 * f : 2.1 - 1.1 * f);
    }
    this.malha.visible = this.vivas > 0;
    for (const a of ['position', 'color', 'tam']) (this.malha.geometry.getAttribute(a) as BufferAttribute).needsUpdate = true;
  }
}

/** A fita de luz no rastro de uma bolinha, deitada rente ao chão. */
export class Fita {
  readonly malha: Mesh<BufferGeometry, MeshBasicMaterial>;
  /** índice da bolinha; -1 = de ninguém */
  de = -1;
  /** largada, só termina de sumir e fica livre pra outra bolinha */
  ativa = false;
  private static readonly N = 30;
  private static readonly VIDA = 0.5;
  private readonly p = new Float32Array(Fita.N * 6);
  private readonly c = new Float32Array(Fita.N * 8);
  /** x, y, z e idade de cada ponto, o mais novo primeiro */
  private readonly rastro: [number, number, number, number][] = [];
  private readonly cor = new Color();
  constructor(fica: Fica) {
    const g = fica(new BufferGeometry()), idx: number[] = [];
    for (let i = 0; i + 1 < Fita.N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setAttribute('position', new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(this.c, 4).setUsage(DynamicDrawUsage));
    this.malha = new Mesh(g, fica(new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    this.malha.frustumCulled = false; this.malha.visible = false;
  }
  get livre() { return !this.ativa && !this.rastro.length; }
  seguir(i: number, cor: string) {
    this.de = i; this.ativa = true; this.rastro.length = 0;
    // clareada: da cor do piso, ela sumiria
    this.cor.set(cor).lerp(new Color('#ffffff'), 0.45);
  }
  /** `pos`: onde a bolinha está; `t`: quanto ela aparece aumentada. */
  andar(dt: number, pos: Vector3, t: number, visivel: boolean) {
    const r = this.rastro, cor = this.cor, u = r[0];
    for (const q of r) q[3] += dt;
    while (r.length && (r.at(-1) as [number, number, number, number])[3] > Fita.VIDA) r.pop();
    if (this.ativa && visivel) {
      const d = u ? Math.hypot(pos.x - u[0], pos.y - u[1], pos.z - u[2]) : 1;
      // mudou de lugar de uma vez (caiu e voltou): a fita não atravessa a pista
      if (d > 4) r.length = 0;
      // um ponto novo a cada 16 ms, no máximo: em tela de 240 Hz a fita não encurta
      if (!r.length || (d > 0.12 && (u as [number, number, number, number])[3] > 0.0155)) r.unshift([pos.x, pos.y, pos.z, 0]);
      if (r.length > Fita.N - 1) r.length = Fita.N - 1;
    }
    this.malha.visible = r.length > 1;
    if (!this.malha.visible) return;
    const cabeca: [number, number, number, number] = this.ativa && visivel ? [pos.x, pos.y, pos.z, 0] : (r[0] as [number, number, number, number]);
    const em = (i: number) => (i <= 0 ? cabeca : (r[Math.min(i, r.length) - 1] as [number, number, number, number]));
    for (let i = 0; i < Fita.N; i++) {
      const q = em(i), a = em(i + 1), b = em(i - 1), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
      const f = i <= r.length ? Math.max(0, 1 - q[3] / Fita.VIDA) : 0, w = RAIO * 0.62 * t * (0.25 + 0.75 * f), y = q[1] - RAIO + 0.06;
      this.p.set([q[0] - (dz / l) * w, y, q[2] + (dx / l) * w, q[0] + (dz / l) * w, y, q[2] - (dx / l) * w], i * 6);
      this.c.set([cor.r, cor.g, cor.b, f * 0.5, cor.r, cor.g, cor.b, f * 0.5], i * 8);
    }
    for (const a of ['position', 'color']) (this.malha.geometry.getAttribute(a) as BufferAttribute).needsUpdate = true;
  }
}

/** Nuvens (ou bolhas) passando devagar em volta da pista. */
export class Flutuantes {
  private readonly lista: { s: Sprite; x: number; y: number; z: number; fase: number }[] = [];
  private t = 0;
  constructor(private readonly f: NonNullable<Tema['flutua']>, lugares: readonly { x: number; y: number; z: number; t: number }[], mundo: Group, fica: Fica) {
    const mats = [1, 2, 3].map(i => {
      const t = fica(new CanvasTexture(carimbo(f, i * 91)));
      t.colorSpace = SRGBColorSpace;
      return fica(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: f.t === 'bolha' ? 0.75 : 0.9 }));
    });
    lugares.forEach((l, i) => {
      const s = new Sprite(mats[i % 3]);
      s.scale.set(l.t, f.t === 'bolha' ? l.t : l.t * 0.625, 1);
      mundo.add(s);
      this.lista.push({ s, x: l.x, y: l.y, z: l.z, fase: i * 1.7 });
    });
    this.andar(0);
  }
  mostrar(sim: boolean) { for (const l of this.lista) l.s.visible = sim; }
  andar(dt: number) {
    this.t += dt;
    for (const { s, x, y, z, fase } of this.lista) {
      if (this.f.t === 'bolha') s.position.set(x + Math.sin(this.t * 0.9 + fase) * 0.6, y + ((this.t * 1.1 + fase * 9) % 34) - 17, z + Math.cos(this.t * 0.7 + fase) * 0.6);
      else s.position.set(x + Math.sin(this.t * 0.05 + fase) * 7, y + Math.sin(this.t * 0.11 + fase) * 0.8, z + Math.cos(this.t * 0.04 + fase) * 7);
    }
  }
}

/** Riscos de velocidade nas beiradas da tela: um desenho só, que vira e troca de lado várias vezes por segundo. */
export class Riscos {
  private readonly c: HTMLCanvasElement;
  private em = 0;
  private forca = 0;
  constructor(camada: HTMLElement) {
    const [c, g] = tela(640, 400);
    this.c = c;
    c.className = 'bol-riscos';
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * 6.283, r0 = 0.62 + Math.random() * 0.34, w = 0.004 + Math.random() * 0.011, r1 = 1.5, e = (r: number, d: number) => [320 + Math.cos(a + d) * r * 320, 200 + Math.sin(a + d) * r * 200] as const;
      const [x0, y0] = e(r0, 0), [x1, y1] = e(r1, w), [x2, y2] = e(r1, -w), d = g.createLinearGradient(x0, y0, x1, y1);
      d.addColorStop(0, '#ffffff00'); d.addColorStop(0.45, `rgb(255 255 255/${0.35 + Math.random() * 0.4})`);
      g.fillStyle = d; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.fill();
    }
    camada.prepend(c);
  }
  andar(dt: number, forca: number) {
    if (!forca && !this.forca) return;
    this.forca = forca;
    this.c.style.opacity = forca.toFixed(2);
    this.em -= dt;
    if (this.em > 0) return;
    this.em = 0.06;
    const s = () => (Math.random() < 0.5 ? -1 : 1) * (1.05 + Math.random() * 0.2);
    this.c.style.transform = `scale(${s().toFixed(2)},${s().toFixed(2)})`;
  }
}

/** Vidro com a beirada acesa na cor da bolinha: quanto mais de lado a superfície, mais ela brilha. */
export function acenderBeirada(m: MeshStandardMaterial, cor: string) {
  const c = { value: new Color(cor).lerp(new Color('#ffffff'), 0.55) };
  m.onBeforeCompile = s => {
    s.uniforms.beirada = c;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 beirada;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  float quina = pow( 1.0 - clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 ), 2.6 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, beirada, clamp( quina * 1.1, 0.0, 1.0 ) );
  gl_FragColor.a = max( gl_FragColor.a, quina * 0.8 );`);
  };
}
