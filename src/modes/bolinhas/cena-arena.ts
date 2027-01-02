// O chão do Empurra-empurra na cena: ladrilhos de seis lados que tremem e piscam antes de cair, os pinos e a barra que
// gira. Só desenha: a hora de cada queda vem da arena (src/bolinhas/arena.ts) e o instante, de quem chama mover().
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three';
import { CANTO, ESPESSURA, type Arena, type Ladrilho } from '../../bolinhas/arena';
import { H, PASSOS_S } from '../../bolinhas/fisica';
import { sorteador } from '../../bolinhas/mat';
import type { Tema } from './ceus';

type Fica = <T extends { dispose(): void }>(x: T) => T;
const ALERTA = new Color('#ff1f2d'), CLARO = new Color('#fff3c4');

/** O tampo: claro, com a borda marcada, pra dar pra contar os ladrilhos de longe. */
function tampo(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const hex = (r: number) => { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(64 + r * Math.cos((i * Math.PI) / 3), 64 + r * Math.sin((i * Math.PI) / 3)); g.closePath(); };
  g.fillStyle = '#8d909c'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffffff'; hex(57); g.fill();
  g.fillStyle = '#e9ebf2'; hex(47); g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** O ladrilho de seis lados com a quina de cima chanfrada: ela pega a luz e separa um do outro. Grupos: lado, tampo. */
function ladrilho(): BufferGeometry {
  const p: number[] = [], uv: number[] = [], g = new BufferGeometry(), C = 0.085, t = ESPESSURA / 2;
  // de baixo pra cima: raio, altura e o raio no desenho do tampo
  const aneis = [[CANTO * 0.9, -t, 0.5], [CANTO * 0.985, t - C, 0.45], [CANTO * 0.985 - C, t, 0.43], [0, t, 0]] as const;
  for (const [de, ate] of [[0, 1], [1, 3]] as const) {
    const ini = p.length / 3;
    for (let a = de; a < ate; a++) for (let i = 0; i < 6; i++) {
      const v = (k: number, j: number) => { const [r, y, u] = aneis[k]!, s = Math.sin((j * Math.PI) / 3), c = Math.cos((j * Math.PI) / 3); p.push(r * s, y, r * c); uv.push(0.5 + c * u, 0.5 + s * u); };
      v(a, i); v(a, i + 1); v(a + 1, i + 1);
      if (a < 2) { v(a, i); v(a + 1, i + 1); v(a + 1, i); }
    }
    g.addGroup(ini, p.length / 3 - ini, de ? 1 : 0);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  return g;
}

export class ChaoArena {
  private readonly pisos: InstancedMesh;
  private readonly pedras: InstancedMesh;
  private readonly cores: Color[];
  private readonly giros: Vector3[];
  private readonly soltos: { m: Group; l: number; x: number; z: number }[] = [];
  private barra: Group | null = null;
  /** em que pé cada ladrilho foi desenhado: 0 = parado, 1 = avisando, 2 = caindo, 3 = sumiu */
  private readonly feito: Uint8Array;
  private readonly m4 = new Matrix4(); private readonly q = new Quaternion(); private readonly v = new Vector3(); private readonly e = new Vector3(1, 1, 1);
  private readonly cor = new Color();

  constructor(private readonly a: Arena, tema: Tema, mundo: Group, fica: Fica) {
    const n = a.ladrilhos.length, r = sorteador(a.cfg.semente ^ 0x77aa);
    const lado = fica(new MeshStandardMaterial({ color: '#9a9aa6', roughness: 0.7 })), cima = fica(new MeshStandardMaterial({ map: fica(tampo()), roughness: 0.45, metalness: 0.03 }));
    this.pisos = new InstancedMesh(fica(ladrilho()), [lado, cima], n);
    this.pedras = new InstancedMesh(fica(new ConeGeometry(CANTO * 0.88, 1, 6)), fica(new MeshStandardMaterial({ color: tema.saia, roughness: 0.85, flatShading: true })), n);
    // um ladrilho não faz sombra no outro: no vão entre eles ela saía riscada
    this.pisos.receiveShadow = true;
    this.pisos.frustumCulled = this.pedras.frustumCulled = false;
    const tons = tema.piso.slice(0, 3).map(c => new Color(c));
    // três tons que nunca encostam em outro igual
    this.cores = a.ladrilhos.map(l => tons[(((l.q - l.r) % 3) + 3) % 3] as Color);
    this.giros = a.ladrilhos.map(() => new Vector3(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5).multiplyScalar(4));
    this.fundos = a.ladrilhos.map(l => Math.max(0.5, (1 - Math.hypot(l.x, l.z) / a.raio) * 5 + r() * 1.3));
    this.feito = new Uint8Array(n).fill(9);
    mundo.add(this.pisos, this.pedras);
    this.enfeitar(mundo, tema, fica);
    this.mover(-1);
  }
  private readonly fundos: number[];

  private enfeitar(mundo: Group, tema: Tema, fica: Fica) {
    const vermelho = fica(new MeshStandardMaterial({ color: '#ff3b4e', roughness: 0.3 })), branco = fica(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }));
    const metal = fica(new MeshStandardMaterial({ color: '#b9c0cc', roughness: 0.25, metalness: 0.85 })), topo = fica(new MeshStandardMaterial({ color: tema.topo, roughness: 0.4 }));
    const peca = (g: Group, m: Mesh, y: number) => { m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    for (const p of this.a.pinos) {
      const g = new Group();
      peca(g, new Mesh(fica(new CapsuleGeometry(p.r, 0.7, 6, 18)), vermelho), 0.55);
      peca(g, new Mesh(fica(new CylinderGeometry(p.r + 0.05, p.r + 0.05, 0.2, 20)), branco), 0.62);
      peca(g, new Mesh(fica(new CylinderGeometry(p.r + 0.12, p.r + 0.2, 0.14, 20)), topo), 0.07);
      mundo.add(g);
      this.soltos.push({ m: g, l: p.ladrilho, x: p.x, z: p.z });
    }
    const b = this.a.barra;
    if (b) {
      const g = new Group(), gira = new Group(), N = 7, t = (b.meia * 2) / N;
      for (let i = 0; i < N; i++) { const s = peca(gira, new Mesh(fica(new CylinderGeometry(b.r, b.r, t, 18)), i % 2 ? branco : vermelho), b.y); s.rotation.x = Math.PI / 2; s.position.z = -b.meia + t * (i + 0.5); }
      for (const z of [-b.meia, b.meia]) peca(gira, new Mesh(fica(new SphereGeometry(b.r, 18, 12)), vermelho), b.y).position.z = z;
      peca(g, new Mesh(fica(new CylinderGeometry(0.42, 0.52, 1, 24)), metal), 0.45);
      peca(gira, new Mesh(fica(new BoxGeometry(0.5, 0.16, 0.5)), topo), b.y + 0.5);
      g.add(gira);
      mundo.add(g);
      this.barra = gira;
      this.soltos.push({ m: g, l: b.ladrilho, x: b.x, z: b.z });
    }
  }

  /** Desenha o chão no passo `k` (com fração); `kGiro`: o passo da barra, que não para com a rodada. */
  mover(k: number, kGiro = k) {
    const { ladrilhos, barra } = this.a;
    let mexeu = false, pintou = false;
    for (let i = 0; i < ladrilhos.length; i++) {
      const l = ladrilhos[i] as Ladrilho, pe = k < l.avisa ? 0 : k < l.cai ? 1 : k < l.cai + 2.6 * PASSOS_S ? 2 : 3;
      if (pe === this.feito[i] && (pe === 0 || pe === 3)) continue;
      const mudou = pe !== this.feito[i];
      this.feito[i] = pe;
      mexeu = true;
      const y = this.altura(l, k), t = (k - l.cai) * H;
      this.v.set(l.x, y - ESPESSURA / 2, l.z);
      this.q.identity();
      if (pe === 1) {
        const f = (k - l.avisa) / (l.cai - l.avisa);
        this.v.x += Math.sin(k * 0.9 + i) * 0.035 * (0.4 + f); this.v.z += Math.cos(k * 1.1 + i * 2) * 0.035 * (0.4 + f);
        // pisca cada vez mais rápido, entre o vermelho e um quase branco
        const fase = 3 * f + 5 * f * f, liga = fase - Math.floor(fase) < 0.5;
        this.cor.copy(this.cores[i] as Color).lerp(liga ? ALERTA : CLARO, liga ? 0.92 : 0.35 + 0.5 * f);
        this.pisos.setColorAt(i, this.cor);
        pintou = true;
      } else if (mudou) {
        this.pisos.setColorAt(i, pe === 2 ? ALERTA : (this.cores[i] as Color));
        pintou = true;
      }
      if (pe === 2) { const g = this.giros[i] as Vector3, a = g.length() * t; this.q.setFromAxisAngle(this.w.copy(g).normalize(), a); }
      this.e.setScalar(pe === 3 ? 0.0001 : 1);
      this.pisos.setMatrixAt(i, this.m4.compose(this.v, this.q, this.e));
      // a pedra fica pendurada embaixo, de ponta pra baixo
      const h = this.fundos[i] as number;
      this.w.set(0, -ESPESSURA / 2 - h / 2, 0).applyQuaternion(this.q).add(this.v);
      this.q.multiply(VIRA);
      if (pe !== 3) this.e.set(1, h, 1);
      this.pedras.setMatrixAt(i, this.m4.compose(this.w, this.q, this.e));
    }
    if (mexeu) this.pisos.instanceMatrix.needsUpdate = this.pedras.instanceMatrix.needsUpdate = true;
    if (pintou && this.pisos.instanceColor) this.pisos.instanceColor.needsUpdate = true;
    for (const s of this.soltos) {
      const l = ladrilhos[s.l] as Ladrilho;
      s.m.visible = k < l.cai + 2.6 * PASSOS_S;
      s.m.position.set(s.x, this.altura(l, k), s.z);
    }
    if (this.barra && barra) this.barra.rotation.y = barra.fase + barra.vel * Math.max(0, kGiro) * H;
  }
  private readonly w = new Vector3();
  private altura(l: Ladrilho, k: number): number {
    if (k < l.avisa) return 0;
    if (k < l.cai) return (-0.1 * (k - l.avisa)) / (l.cai - l.avisa);
    const t = (k - l.cai) * H;
    return -0.1 - 9 * t * t - t;
  }
  encerrar() { this.pisos.dispose(); this.pedras.dispose(); }
}
const VIRA = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
