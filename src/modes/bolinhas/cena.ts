// A cena 3D das bolinhas (Three.js, carregado só quando um dos modos abre): a pista, os obstáculos, o céu, as bolinhas
// com o personagem dentro e a câmera. Não sabe das regras: quem usa (motor-tela.ts) põe cada bolinha no lugar e chama
// desenhar() a cada quadro.
// Personagem: vira textura num cartaz que sempre olha pra câmera. Imagem de site que não manda CORS (JoJo, Yu-Gi-Oh!...)
// o WebGL recusa: essa aparece como <img> comum por cima da cena, no lugar certo.
import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CylinderGeometry, DirectionalLight,
  DoubleSide, EquirectangularReflectionMapping, Fog, FrontSide, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, RingGeometry,
  Raycaster, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, Color, type Material, type Texture, type WebGLRenderTarget,
} from 'three';
import { bordas, poseDe, RAIO, type Pose } from '../../bolinhas/fisica';
import { sorteador } from '../../bolinhas/mat';
import type { No, Obstaculo, Pista } from '../../bolinhas/pista';
import type { Arena } from '../../bolinhas/arena';
import type { Ceu, Corredor } from '../../bolinhas/tipos';
import { ChaoArena } from './cena-arena';
import { lerCeuDeImagem, pintarCeu, rumoDoSol, TEMAS, type Tema } from './ceus';
import { Mola, Tremor } from './efeitos';
import { acenderBeirada, Fita, Flutuantes, Particulas, pontoMacio, Riscos } from './efeitos-cena';

const ESP = 0.5;
const CIMA = new Vector3(0, 1, 0);

interface Bola {
  grupo: Group;
  casca: Mesh;
  /** fundo claro, personagem e borda de vidro: sempre virados pra câmera */
  deFrente: Group;
  cartaz: Mesh<PlaneGeometry, MeshBasicMaterial>;
  img: HTMLImageElement | null;
  nome: HTMLElement;
  pos: Vector3;
  antes: Vector3;
  visivel: boolean;
  tapada: boolean;
  cor: string;
  /** o quanto está amassada ou esticada, e em que direção */
  mola: Mola;
  eixo: Vector3;
}

function canvas(l: number, a = l): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = l; c.height = a;
  return [c, c.getContext('2d') as CanvasRenderingContext2D];
}
function textura(c: HTMLCanvasElement, repete = false): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (repete) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
/** Xadrez claro do piso: a cor vem do vértice. */
function xadrez(): CanvasTexture {
  const [c, g] = canvas(256);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#b9bcc8'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
  g.strokeStyle = '#00000016'; g.lineWidth = 4;
  for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128]] as const) g.strokeRect(x + 2, y + 2, 124, 124);
  return textura(c, true);
}
function quadriculado(texto = ''): CanvasTexture {
  const [c, g] = canvas(1024, 128);
  for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#15171c' : '#ffffff'; g.fillRect(x * 32, y * 32, 32, 32); }
  if (texto) {
    g.fillStyle = '#e0243a'; g.fillRect(230, 0, 564, 128);
    g.fillStyle = '#ffffff'; g.font = '700 92px "Chakra Petch", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(texto, 512, 70);
  }
  return textura(c);
}
/** Casca da bolinha: metade de baixo colorida, uma faixa e o resto quase transparente (dá pra ver girar). */
function casca(cor: string): CanvasTexture {
  const [c, g] = canvas(256, 128);
  g.clearRect(0, 0, 256, 128);
  g.fillStyle = cor; g.globalAlpha = 0.3; g.fillRect(0, 0, 256, 128);
  g.globalAlpha = 0.95; g.fillRect(0, 57, 256, 14);
  g.fillStyle = '#ffffff'; g.globalAlpha = 0.95; g.fillRect(0, 54, 256, 3); g.fillRect(0, 71, 256, 3);
  g.fillStyle = cor; g.globalAlpha = 0.55;
  g.fillRect(0, 104, 256, 24); g.fillRect(0, 0, 256, 24);
  return textura(c);
}

/** O vidro visto de frente: atrás do personagem, um fundo claro; na frente dele, só a borda colorida e o reflexo. */
function vidraca(cor: string, frente: boolean): CanvasTexture {
  const [c, g] = canvas(256);
  if (!frente) {
    const d = g.createRadialGradient(128, 118, 20, 128, 128, 124);
    d.addColorStop(0, '#ffffffe6'); d.addColorStop(0.7, '#ffffffb0'); d.addColorStop(1, cor + 'cc');
    g.fillStyle = d; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill();
    return textura(c);
  }
  g.lineWidth = 11; g.strokeStyle = cor; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
  g.lineWidth = 3; g.strokeStyle = '#ffffffcc'; g.beginPath(); g.arc(128, 128, 111, 0, 7); g.stroke();
  g.lineCap = 'round'; g.lineWidth = 9; g.strokeStyle = '#ffffffc0'; g.beginPath(); g.arc(128, 128, 96, 3.6, 4.35); g.stroke();
  return textura(c);
}

/** Curva e ladeira sem triângulo marcado pela luz: no mesmo ponto, as faces quase no mesmo plano dividem a direção. */
function alisar(g: BufferGeometry, p: readonly number[]) {
  const n = g.getAttribute('normal').array as Float32Array, antes = n.slice(), juntos = new Map<string, number[]>();
  for (let i = 0; i < p.length; i += 3) {
    const k = [0, 1, 2].map(a => Math.round((p[i + a] as number) * 100)).join();
    const l = juntos.get(k);
    if (l) l.push(i); else juntos.set(k, [i]);
  }
  const v = (i: number) => antes[i] as number;
  for (const l of juntos.values()) for (const i of l) {
    let x = 0, y = 0, z = 0;
    for (const j of l) if (v(i) * v(j) + v(i + 1) * v(j + 1) + v(i + 2) * v(j + 2) > 0.8) { x += v(j); y += v(j + 1); z += v(j + 2); }
    const q = Math.hypot(x, y, z) || 1;
    n.set([x / q, y / q, z / q], i);
  }
}
/** Junta quadriláteros numa geometria só, com cor por vértice. */
class Construtor {
  private p: number[] = []; private uv: number[] = []; private c: number[] = [];
  quad(v: number[][], cor: Color, uv: number[][] = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(...(v[i] as number[])); this.uv.push(...(uv[i] as number[])); this.c.push(cor.r, cor.g, cor.b);
    }
  }
  geo(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3));
    g.computeVertexNormals();
    alisar(g, this.p);
    return g;
  }
}

export interface Olhar { pos: Vector3; alvo: Vector3 }

export class Cena {
  /** o cenário: uma pista (corridas) ou a arena do Empurra-empurra */
  private readonly pista: Pista | null;
  private readonly arena: Arena | null;
  /** o chão de ladrilhos, na arena */
  ladrilhos: ChaoArena | null = null;
  readonly camera = new PerspectiveCamera(62, 1, 0.1, 900);
  readonly bolas: Bola[] = [];
  private readonly cena = new Scene();
  private readonly gl: WebGLRenderer;
  private readonly mundo = new Group();
  private readonly sol = new DirectionalLight('#fff', 2);
  private readonly hemi = new HemisphereLight('#fff', '#888', 1);
  private readonly moveis: { o: Obstaculo; m: Group }[] = [];
  private readonly esfera = new SphereGeometry(RAIO, 32, 20);
  private readonly plano = new PlaneGeometry(1.06, 1.06);
  private readonly disco = new PlaneGeometry(RAIO * 2.08, RAIO * 2.08);
  private readonly lixo: { dispose(): void }[] = [this.esfera, this.plano, this.disco];
  private pisoMalha: Mesh | null = null;
  private turbo: Texture | null = null;
  private fundo: { tex: Texture; env: WebGLRenderTarget } | null = null;
  private larg = 1; private alt = 1;
  /** até quanto a bolinha cresce longe da câmera */
  escalaMax = 1.65;
  /** aparelho lento: a cena desce de qualidade sozinha (0 = cheia) */
  private nivel = 0;
  private lentos = 0;
  private readonly raio = new Raycaster();
  private quadros = 0;
  private readonly olho = new ResizeObserver(() => this.medir());
  private readonly guardar = <T extends { dispose(): void }>(x: T): T => { this.lixo.push(x); return x; };
  private readonly pontos = new Particulas(420, this.guardar);
  private readonly fitas = [0, 1, 2, 3].map(() => new Fita(this.guardar));
  private flutuantes: Flutuantes | null = null;
  private readonly riscos: Riscos;
  private readonly neblina = new Fog('#fff', 1, 2);
  private readonly tremor = new Tremor();
  /** quem pediu menos movimento no aparelho fica sem tremor, sem ângulo abrindo e sem riscos */
  private readonly calmo = matchMedia('(prefers-reduced-motion: reduce)');
  private fovBase = 62;
  private impetoQuer = 0; private impeto = 0;
  /** aparelho lento, sem sombra de verdade: uma mancha macia embaixo de cada bolinha */
  private manchas: InstancedMesh | null = null;
  private readonly pose: Pose = { x: 0, y: 0, z: 0, ang: 0 };
  /** direção de onde vem o sol pintado no céu */
  private readonly rumoSol = new Vector3(0, 1, 0);

  constructor(private readonly caixa: HTMLElement, private readonly camada: HTMLElement, chao: Pista | Arena, corredores: readonly Corredor[], ceu: Ceu) {
    this.pista = 'nos' in chao ? chao : null;
    this.arena = 'nos' in chao ? null : chao;
    this.gl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // o neutro mantém a cor pintada; o de cinema escurecia e puxava tudo pro laranja
    this.gl.toneMapping = NeutralToneMapping;
    this.gl.toneMappingExposure = 1.25;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.domElement.className = 'bol-tela';
    caixa.prepend(this.gl.domElement);
    const s = this.sol;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.camera.near = 1; s.shadow.camera.far = 160;
    s.shadow.bias = -0.0012; s.shadow.normalBias = 0.07;
    this.cena.add(this.mundo, s, s.target, this.hemi);
    this.cena.fog = this.neblina;
    this.cena.add(this.pontos.malha, ...this.fitas.map(f => f.malha));
    this.riscos = new Riscos(camada);
    corredores.forEach(k => this.bolas.push(this.criarBola(k)));
    this.trocarCeu(ceu, null);
    this.olho.observe(caixa);
    this.medir();
  }

  // ---------- céu ----------
  /** Troca o céu; `imagem` = panorama do usuário no lugar do pronto (as cores da pista ficam as do tema). */
  trocarCeu(c: Ceu, imagem: HTMLCanvasElement | HTMLImageElement | null) {
    const tema = TEMAS[c];
    const tex = textura((imagem ?? pintarCeu(c)) as HTMLCanvasElement);
    tex.mapping = EquirectangularReflectionMapping;
    tex.minFilter = LinearFilter; tex.generateMipmaps = false;
    const pm = new PMREMGenerator(this.gl);
    const env = pm.fromEquirectangular(tex);
    pm.dispose();
    this.fundo?.tex.dispose(); this.fundo?.env.dispose();
    this.fundo = { tex, env };
    this.cena.background = tex;
    this.cena.environment = env.texture;
    this.cena.environmentIntensity = 0.45;
    this.sol.color.set(tema.sol); this.sol.intensity = tema.solForca;
    this.hemi.color.set(tema.ceuLuz); this.hemi.groundColor.set(tema.chaoLuz); this.hemi.intensity = tema.ambiente;
    // a luz vem de onde o sol está pintado; numa imagem do usuário, do ponto mais claro dela
    const lido = imagem && lerCeuDeImagem(imagem);
    this.rumoSol.set(...rumoDoSol(...(lido ? lido.sol : tema.solEm)));
    this.neblina.color.set(lido ? lido.neblina : tema.neblina);
    this.poeiraCor = [tema.borda];
    this.tema = tema;
    this.montarPista(imagem ? { ...tema, flutua: null } : tema);
    this.deLonge(this.longe);
  }
  private tema: Tema = TEMAS.dia;
  private poeiraCor: string[] = [];
  private longe = false;
  /** Vista da pista inteira: sem neblina nem nuvens, que cobririam o desenho dela. */
  deLonge(sim: boolean) {
    this.longe = sim;
    // afastada em vez de desligada: tirar a neblina da cena refaz todos os materiais
    this.neblina.near = sim ? 1e5 : this.tema.neblinaDe; this.neblina.far = sim ? 2e5 : this.tema.neblinaAte;
    this.flutuantes?.mostrar(!sim && this.nivel < 2);
  }

  // ---------- pista ----------
  private montarPista(tema: Tema) {
    for (const x of this.lixoPista.splice(0)) x.dispose();
    this.mundo.clear();
    this.moveis.length = 0;
    const fica = <T extends { dispose(): void }>(x: T): T => { this.lixoPista.push(x); return x; };
    if (this.arena) {
      this.ladrilhos?.encerrar();
      this.ladrilhos = new ChaoArena(this.arena, tema, this.mundo, fica);
      this.enfeites(tema, fica);
      return;
    }
    const pista = this.pista as Pista, { nos, obstaculos } = pista;
    const piso = new Construtor(), resto = new Construtor(), muros = new Construtor();
    const cores = tema.piso.map(c => new Color(c)), saia = new Color(tema.saia), borda = new Color(tema.borda), muro = new Color(tema.muro), topo = new Color(tema.topo);
    for (let i = 0; i + 1 < nos.length; i++) {
      const n = nos[i] as No, m = nos[i + 1] as No;
      if (!n.piso) continue;
      const a = bordas(n), b = bordas(m), g = m.degrau;
      const E0 = [a.ex, a.ey, a.ez], D0 = [a.dx, a.dy, a.dz], E1 = [b.ex, b.ey + g, b.ez], D1 = [b.dx, b.dy + g, b.dz];
      const cor = cores[n.peca % cores.length] as Color;
      piso.quad([E0, E1, D1, D0].reverse(), cor, [[-n.meia, n.s], [-m.meia, m.s], [m.meia, m.s], [n.meia, n.s]].map(([u, v]) => [(u as number) / 3, (v as number) / 3]));
      const desce = (v: number[], h: number) => [v[0] as number, (v[1] as number) - h, v[2] as number];
      resto.quad([E0, desce(E0, ESP), desce(E1, ESP), E1], saia);
      resto.quad([D1, desce(D1, ESP), desce(D0, ESP), D0], saia);
      resto.quad([desce(E0, ESP), desce(D0, ESP), desce(D1, ESP), desce(E1, ESP)], saia);
      // frente: na beira de um vão ou de um degrau; costas: depois de um vão
      if (!m.piso || g > 0) resto.quad([E1, desce(E1, ESP + g), desce(D1, ESP + g), D1], saia);
      if (i === 0 || !(nos[i - 1] as No).piso) resto.quad([D0, desce(D0, ESP), desce(E0, ESP), E0], saia);
      const v = nos[i - 1];
      for (const [q0, q1, h, sx, lado] of [[E0, E1, n.muroE, 1, 'muroE'], [D0, D1, n.muroD, -1, 'muroD']] as const) {
        const sobe = (v: readonly number[], y: number, fora: number, no: No) => [(v[0] as number) + no.lx * fora * sx, (v[1] as number) + y, (v[2] as number) + no.lz * fora * sx];
        if (h) {
          const T = 0.2;
          const lados = [[sobe(q0, 0, 0, n), sobe(q0, h, 0, n), sobe(q1, h, 0, m), sobe(q1, 0, 0, m)], [sobe(q1, -ESP, T, m), sobe(q1, h, T, m), sobe(q0, h, T, n), sobe(q0, -ESP, T, n)]];
          for (const l of lados) muros.quad(sx > 0 ? l : l.reverse(), muro);
          const tampa = [sobe(q0, h, 0, n), sobe(q0, h, T, n), sobe(q1, h, T, m), sobe(q1, h, 0, m)];
          muros.quad(sx > 0 ? tampa : tampa.reverse(), topo);
          // as pontas do muro, só onde ele começa ou acaba
          const p0 = [sobe(q0, 0, 0, n), sobe(q0, 0, T, n), sobe(q0, h, T, n), sobe(q0, h, 0, n)], p1 = [sobe(q1, 0, 0, m), sobe(q1, h, 0, m), sobe(q1, h, T, m), sobe(q1, 0, T, m)];
          if (!v?.piso || !v[lado] || n.degrau > 0) muros.quad(sx > 0 ? p0 : p0.reverse(), topo);
          if (!m.piso || !m[lado] || g > 0) muros.quad(sx > 0 ? p1 : p1.reverse(), topo);
        } else {
          // sem muro: uma faixa clara avisa a beirada
          const f = [sobe(q0, 0.012, 0, n), sobe(q1, 0.012, 0, m), sobe(q1, 0.012, -0.16, m), sobe(q0, 0.012, -0.16, n)];
          resto.quad(sx > 0 ? f : f.reverse(), borda);
        }
      }
    }
    const mapa = fica(xadrez());
    const por = (g: BufferGeometry, mat: MeshStandardMaterial, sombra = true) => {
      const x = new Mesh(fica(g), fica(mat));
      x.receiveShadow = true; x.castShadow = sombra;
      this.mundo.add(x);
      return x;
    };
    this.pisoMalha = por(piso.geo(), new MeshStandardMaterial({ map: mapa, vertexColors: true, roughness: 0.42, metalness: 0.05, side: DoubleSide }));
    por(resto.geo(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide }));
    // muro não recebe sombra: com a luz quase de lado, ela saía riscada
    por(muros.geo(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: DoubleSide })).receiveShadow = false;

    // largada e chegada
    const faixa = (s: number, larg: number, comp: number, tex: Texture) => {
      const n = nos[this.noEm(s)] as No;
      const f = new Mesh(fica(new PlaneGeometry(larg, comp)), fica(new MeshStandardMaterial({ map: tex, roughness: 0.5 })));
      f.receiveShadow = true;
      this.deitar(f, n, 0.02);
      this.mundo.add(f);
    };
    faixa(pista.largada, 9.6, 1, fica(quadriculado()));
    const nc = nos[this.noEm(pista.chegada)] as No;
    faixa(pista.chegada, nc.meia * 2 - 0.1, 1.4, fica(quadriculado()));
    this.arco(nc, fica(quadriculado('CHEGADA')), topo, fica);

    // obstáculos
    const vermelho = fica(new MeshStandardMaterial({ color: '#ff3b4e', roughness: 0.3 })), branco = fica(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }));
    const metal = fica(new MeshStandardMaterial({ color: '#b9c0cc', roughness: 0.25, metalness: 0.85 })), amarelo = fica(new MeshStandardMaterial({ color: '#ffc928', roughness: 0.35 }));
    const pinos = obstaculos.filter(o => o.t === 'pino');
    if (pinos.length) {
      const r = pinos[0]!.r, h = pinos[0]!.h;
      const corpo = new InstancedMesh(fica(new CapsuleGeometry(r, h - r, 6, 16)), vermelho, pinos.length), anel = new InstancedMesh(fica(new CylinderGeometry(r + 0.05, r + 0.05, 0.22, 18)), branco, pinos.length);
      const m = new Matrix4();
      pinos.forEach((o, i) => {
        corpo.setMatrixAt(i, m.makeTranslation(o.x, o.y + (h - r) / 2, o.z));
        anel.setMatrixAt(i, m.makeTranslation(o.x, o.y + 0.75, o.z));
      });
      corpo.castShadow = corpo.receiveShadow = anel.castShadow = true;
      this.mundo.add(corpo, anel);
    }
    const chevron = this.setas();
    fica(chevron);
    this.turbo = chevron;
    for (const o of obstaculos) {
      if (o.t === 'pino') continue;
      const m = new Group();
      const add = (g: BufferGeometry, mat: Material, x = 0, y = 0, z = 0) => { const k = new Mesh(fica(g), mat); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; m.add(k); return k; };
      if (o.t === 'barra') {
        const n = 7, t = (o.meia * 2) / n;
        for (let i = 0; i < n; i++) add(new CylinderGeometry(o.r, o.r, t, 18), i % 2 ? branco : vermelho, 0, 0, -o.meia + t * (i + 0.5)).rotation.x = Math.PI / 2;
        for (const z of [-o.meia, o.meia]) add(new SphereGeometry(o.r, 18, 12), vermelho, 0, 0, z);
        add(new CylinderGeometry(0.5, 0.62, 1.1, 24), metal, 0, 0.05, 0);
      } else if (o.t === 'pendulo') {
        add(new SphereGeometry(o.r, 28, 20), metal);
        add(new CylinderGeometry(0.07, 0.07, o.comp, 8), branco, 0, o.comp / 2, 0);
        // a trave em que ele pendura
        const n = this.noPerto(o.x, o.z), larg = n.meia + 0.6;
        const trave = new Mesh(fica(new BoxGeometry(0.3, 0.3, larg * 2)), amarelo);
        trave.position.set(o.x, o.y, o.z); trave.rotation.y = Math.atan2(o.lx, o.lz); trave.castShadow = true;
        this.mundo.add(trave);
        for (const k of [-1, 1]) {
          const poste = new Mesh(fica(new CylinderGeometry(0.16, 0.16, 7.6, 12)), amarelo);
          poste.position.set(o.x + o.lx * larg * k, o.y - 3.65, o.z + o.lz * larg * k); poste.castShadow = true;
          this.mundo.add(poste);
        }
      } else if (o.t === 'plataforma') {
        const caixa = add(new BoxGeometry(o.meiaL * 2, 0.5, o.meiaC * 2), fica(new MeshStandardMaterial({ map: mapa, color: '#ffc928', roughness: 0.4 })), 0, -0.25, 0);
        caixa.rotation.y = Math.atan2(o.fx, o.fz);
      } else {
        const p = new Mesh(fica(new PlaneGeometry(o.meiaL * 2, o.meiaC * 2)), fica(new MeshBasicMaterial({ map: chevron, transparent: true })));
        this.deitar(p, this.noPerto(o.x, o.z), 0.03);
        this.mundo.add(p);
        continue;
      }
      this.mundo.add(m);
      this.moveis.push({ o, m });
    }
    this.enfeites(tema, fica);
    this.moverObstaculos(0);
  }
  private readonly lixoPista: { dispose(): void }[] = [];

  /** Um plano (virado pra +z) deitado no piso do nó, com o alto pra frente. */
  private deitar(m: Mesh, n: No, y: number) {
    const { nos } = this.pista as Pista, i = nos.indexOf(n), q = (nos[i + 1] ?? n) as No;
    const f = new Vector3(q.x - n.x, q.y + q.degrau - n.y, q.z - n.z).normalize(), l = new Vector3(n.lx, n.inc, n.lz).normalize();
    const c = new Vector3().crossVectors(f, l).normalize();
    m.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(f, c).normalize(), f, c));
    m.position.set(n.x, n.y, n.z).addScaledVector(c, y);
  }
  private noEm(s: number): number {
    const { nos } = this.pista as Pista;
    let k = 0;
    while (k + 1 < nos.length && (nos[k + 1] as No).s <= s) k++;
    return k;
  }
  private noPerto(x: number, z: number): No {
    return (this.pista as Pista).nos.reduce((a, b) => ((b.x - x) ** 2 + (b.z - z) ** 2 < (a.x - x) ** 2 + (a.z - z) ** 2 ? b : a));
  }
  private arco(n: No, tex: Texture, cor: Color, fica: <T extends { dispose(): void }>(x: T) => T) {
    const g = new Group(), L = n.meia + 0.3, H = 5;
    const mat = fica(new MeshStandardMaterial({ color: cor, roughness: 0.35 })), pano = fica(new MeshStandardMaterial({ map: tex, roughness: 0.6, side: DoubleSide }));
    for (const k of [-1, 1]) { const p = new Mesh(fica(new CylinderGeometry(0.3, 0.36, H + 1.4, 20)), mat); p.position.set(L * k, (H + 0.6) / 2, 0); p.castShadow = true; g.add(p); }
    // a faixa é lida por quem chega: duas faces, cada uma com o texto no sentido certo
    for (const r of [0, Math.PI]) { const f = new Mesh(fica(new PlaneGeometry(L * 2, 1.7)), pano); f.position.set(0, H, r ? -0.06 : 0.06); f.rotation.y = r; f.castShadow = true; g.add(f); }
    g.position.set(n.x, n.y, n.z);
    g.rotation.y = Math.atan2(n.fx, n.fz);
    this.mundo.add(g);
  }
  private setas(): CanvasTexture {
    const [c, g] = canvas(128);
    g.fillStyle = '#12c8ff'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#ffffff'; g.lineWidth = 16; g.lineJoin = 'round';
    for (const y of [20, 84]) { g.beginPath(); g.moveTo(18, y + 34); g.lineTo(64, y); g.lineTo(110, y + 34); g.stroke(); }
    return textura(c, true);
  }
  /** Coisas flutuando longe da pista, pra dar noção de distância e velocidade. */
  private enfeites(tema: Tema, fica: <T extends { dispose(): void }>(x: T) => T) {
    const nos = this.pista?.nos ?? (this.arena as Arena).ladrilhos.map(l => ({ x: l.x, y: 0, z: l.z }));
    const r = sorteador((this.pista ?? (this.arena as Arena)).cfg.semente ^ 0x51ed);
    const xs = nos.map(n => n.x), ys = nos.map(n => n.y), zs = nos.map(n => n.z);
    const faixa = (l: number[], f: number) => { const a = Math.min(...l) - f, b = Math.max(...l) + f; return a + (b - a) * r(); };
    const lugares: Vector3[] = [];
    for (let i = 0; i < 700 && lugares.length < 130; i++) {
      const p = new Vector3(faixa(xs, 60), faixa(ys, 22), faixa(zs, 60));
      if (nos.every(n => (n.x - p.x) ** 2 + (n.z - p.z) ** 2 > 260 || n.y - p.y > 22)) lugares.push(p);
    }
    const g = fica(new IcosahedronGeometry(1, 0)), q = new Quaternion(), t = new Vector3();
    tema.enfeite.forEach((c, k) => {
      const meus = lugares.filter((_, i) => i % tema.enfeite.length === k);
      const m = new InstancedMesh(g, fica(new MeshStandardMaterial({ color: c, roughness: 0.6, flatShading: true })), meus.length);
      meus.forEach((p, i) => { const e = 0.6 + r() * 2.4; m.setMatrixAt(i, new Matrix4().compose(p, q.setFromAxisAngle(t.set(r(), r(), r()).normalize(), r() * 6), new Vector3(e, e * (0.6 + r() * 0.9), e))); });
      this.mundo.add(m);
    });
    this.flutuantes = null;
    if (!tema.flutua) return;
    const bolha = tema.flutua.t === 'bolha', nuvens: { x: number; y: number; z: number; t: number }[] = [];
    for (let i = 0; i < 600 && nuvens.length < (bolha ? 34 : 24); i++) {
      const p = { x: faixa(xs, 80), y: faixa(ys, 26), z: faixa(zs, 80), t: bolha ? 0.5 + r() * 1.8 : 15 + r() * 20 };
      // longe dos lados ou bem embaixo: nunca entre a câmera e a pista
      if (nos.every(n => { const d = Math.hypot(n.x - p.x, n.z - p.z); return bolha ? d > 9 : n.y - p.y > 9 + p.t * 0.3 || d > 55 + p.t; })) nuvens.push(p);
    }
    this.flutuantes = new Flutuantes(tema.flutua, nuvens, this.mundo, fica);
  }

  moverObstaculos(t: number) {
    for (const { o, m } of this.moveis) {
      const p = poseDe(o, t, this.pose);
      m.position.set(p.x, p.y, p.z);
      if (o.t === 'barra') m.rotation.y = p.ang;
      else if (o.t === 'pendulo') m.quaternion.setFromUnitVectors(CIMA, new Vector3(o.x - p.x, o.y - p.y, o.z - p.z).normalize());
    }
    if (this.turbo) this.turbo.offset.y = -((t * 1.6) % 1);
  }

  // ---------- bolinhas ----------
  /** A cor em #rrggbb: o canvas não entende var(--franquia). */
  hex(cor: string): string {
    const v = /^var\((--[\w-]+)\)$/.exec(cor);
    const lida = v ? getComputedStyle(this.caixa).getPropertyValue(v[1] as string).trim() : cor;
    return '#' + new Color(lida || '#888888').getHexString();
  }
  private criarBola(k: Corredor): Bola {
    const c = { ...k, cor: this.hex(k.cor) };
    const grupo = new Group();
    // quem importa é o personagem: a casca que gira fica atrás dele, e na frente só a borda de vidro, sempre de frente
    const vidro = new Mesh(this.esfera, this.guardar(new MeshStandardMaterial({ map: this.guardar(casca(c.cor)), transparent: true, depthWrite: false, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.3, side: BackSide })));
    vidro.castShadow = true; vidro.renderOrder = 1;
    // na frente, a mesma faixa bem fraca: dá pra ver a bolinha rolar sem tapar o rosto
    const brilho = new Mesh(this.esfera, this.guardar(new MeshStandardMaterial({ map: (vidro.material as MeshStandardMaterial).map, transparent: true, depthWrite: false, opacity: 0.24, roughness: 0.05, side: FrontSide })));
    acenderBeirada(brilho.material, c.cor);
    brilho.renderOrder = 4;
    vidro.add(brilho);
    const aro = (frente: boolean, ordem: number) => {
      const m = new Mesh(this.disco, this.guardar(new MeshBasicMaterial({ map: this.guardar(vidraca(c.cor, frente)), transparent: true, depthWrite: false, toneMapped: false })));
      m.renderOrder = ordem;
      return m;
    };
    const fundo = aro(false, 2), frente = aro(true, 5);
    const cm = this.guardar(new MeshBasicMaterial({ transparent: true, alphaTest: 0.06, toneMapped: false, side: DoubleSide }));
    const cartaz = new Mesh(this.plano, cm);
    cartaz.renderOrder = 3;
    cartaz.visible = false;
    const deFrente = new Group();
    deFrente.add(fundo, cartaz, frente);
    grupo.add(vidro, deFrente);
    this.cena.add(grupo);
    const nome = document.createElement('span');
    nome.className = 'bol-nome';
    nome.textContent = c.nome;
    nome.style.setProperty('--c', c.cor);
    nome.hidden = true;
    this.camada.append(nome);
    const b: Bola = { grupo, casca: vidro, deFrente, cartaz, img: null, nome, pos: new Vector3(), antes: new Vector3(NaN), visivel: true, tapada: false, cor: c.cor, mola: new Mola(), eixo: new Vector3(0, 1, 0) };
    grupo.matrixAutoUpdate = false;
    this.vestir(b, c);
    return b;
  }
  /** Põe a imagem do personagem na bolinha (ou a inicial, se não tiver). */
  private vestir(b: Bola, c: Corredor) {
    const usar = (cv: HTMLCanvasElement) => {
      const t = this.guardar(textura(cv));
      t.minFilter = LinearMipmapLinearFilter;
      b.cartaz.material.map = t; b.cartaz.material.needsUpdate = true;
      b.cartaz.visible = true;
    };
    const inicial = () => {
      const [cv, g] = canvas(256);
      g.fillStyle = c.cor; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = '700 140px "Chakra Petch", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText([...c.nome][0] ?? '?', 128, 138);
      usar(cv);
    };
    if (!c.img) { inicial(); return; }
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => { if (!this.acabou) usar(this.recortar(im)); };
    im.onerror = () => {
      // o servidor não deixa o WebGL usar: a imagem vai por cima da cena
      if (this.acabou) return;
      const d = document.createElement('img');
      d.className = 'bol-img'; d.alt = ''; d.decoding = 'async';
      d.onload = () => { if (!this.acabou) { this.camada.prepend(d); b.img = d; } };
      d.onerror = () => { if (!this.acabou) inicial(); };
      d.src = c.img;
    };
    im.src = c.img;
  }
  /** Imagem num quadrado: a de fundo opaco (foto, splash) vira um círculo cheio; a transparente cabe inteira. */
  private recortar(im: HTMLImageElement): HTMLCanvasElement {
    const [cv, g] = canvas(256);
    const w = im.naturalWidth || 1, h = im.naturalHeight || 1;
    const k = 236 / Math.max(w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 128 - (w * k) / 2, 128 - (h * k) / 2, w * k, h * k);
    const x0 = Math.round(128 - (w * k) / 2) + 3, y0 = Math.round(128 - (h * k) / 2) + 3, x1 = 255 - x0, y1 = 255 - y0;
    const opaco = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].every(([x, y]) => (g.getImageData(x as number, y as number, 1, 1).data[3] ?? 0) > 240);
    if (!opaco) {
      // figura recortada: contorno branco, como um adesivo, pra destacar em qualquer céu
      const [so, h2] = canvas(256);
      h2.drawImage(cv, 0, 0);
      h2.globalCompositeOperation = 'source-in'; h2.fillStyle = '#ffffff'; h2.fillRect(0, 0, 256, 256);
      const [fim, h3] = canvas(256);
      for (let i = 0; i < 16; i++) h3.drawImage(so, 5 * Math.cos(i * Math.PI / 8), 5 * Math.sin(i * Math.PI / 8));
      h3.drawImage(cv, 0, 0);
      return fim;
    }
    const q = 224 / Math.min(w, h);
    g.clearRect(0, 0, 256, 256);
    g.save(); g.beginPath(); g.arc(128, 128, 108, 0, 7); g.clip();
    g.drawImage(im, 128 - (w * q) / 2, 128 - (h * q) / 2, w * q, h * q);
    g.restore();
    return cv;
  }

  /** Põe a bolinha no lugar; ela gira conforme anda. */
  por(i: number, x: number, y: number, z: number, visivel = true) {
    const b = this.bolas[i];
    if (!b) return;
    b.visivel = visivel;
    b.grupo.visible = visivel;
    b.pos.set(x, y, z);
    b.grupo.position.set(x, y, z);
    const dx = x - b.antes.x, dz = z - b.antes.z, d = Math.hypot(dx, dz);
    if (d > 1e-5 && d < 2) b.casca.quaternion.premultiply(this.q.setFromAxisAngle(this.v.set(dz / d, 0, -dx / d), d / RAIO));
    b.antes.set(x, y, z);
  }
  private readonly q = new Quaternion();
  private readonly v = new Vector3();

  /** Quais nomes aparecem em cima das bolinhas (índice e texto). */
  nomear(mapa: ReadonlyMap<number, string>) {
    this.bolas.forEach((b, i) => {
      const t = mapa.get(i);
      b.nome.dataset.on = t === undefined ? '' : '1';
      if (t !== undefined && b.nome.textContent !== t) b.nome.textContent = t;
    });
  }

  /** Um aro no chão embaixo da bolinha `i`, pra ela não se perder no meio das outras; some fora do chão. */
  marcar(i: number, forca: number) {
    if (!this.aro) {
      const m = new MeshBasicMaterial({ color: '#fff36b', transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
      this.aro = new Mesh(new RingGeometry(RAIO * 1.35, RAIO * 1.75, 40), m);
      this.aro.rotation.x = -Math.PI / 2; this.aro.renderOrder = 1;
      this.lixo.push(this.aro.geometry, m);
      this.cena.add(this.aro);
    }
    const b = this.bolas[i];
    this.aro.visible = !!b && b.visivel && b.pos.y > RAIO - 0.2;
    if (!b) return;
    this.aro.position.set(b.pos.x, 0.03, b.pos.z);
    (this.aro.material as MeshBasicMaterial).opacity = forca;
  }
  private aro: Mesh | null = null;

  // ---------- efeitos ----------
  soltar(x: number, y: number, z: number, n: number, cores: readonly string[], forca = 5) { this.pontos.soltar(x, y, z, n, cores, forca); }
  /**
   * A bolinha `i` bateu (ou caiu) com `forca` de 0 a 1, na direção (x, y, z): amassa nessa direção e volta. Queda levanta
   * poeira. Força negativa estica em vez de amassar.
   */
  amassar(i: number, forca: number, x: number, y: number, z: number) {
    const b = this.bolas[i];
    if (!b || !forca) return;
    b.eixo.set(x, y, z).normalize();
    b.mola.bater(-forca);
    if (forca > 0.12 && b.eixo.y > 0.75) this.pontos.soltar(b.pos.x, b.pos.y - RAIO + 0.1, b.pos.z, Math.round(4 + forca * 8), this.poeiraCor, 2 + forca * 4, true);
  }
  /** Balança a câmera por um instante (0 a 1). */
  tremer(forca: number) { if (!this.calmo.matches) this.tremor.bater(forca); }
  /** O quanto a velocidade puxa a vista, de 0 a 1: abre o ângulo da câmera e acende os riscos nas beiradas. */
  puxar(quanto: number) { this.impetoQuer = this.calmo.matches ? 0 : quanto; }
  /** As bolinhas que deixam uma fita de luz no chão. */
  rastrear(quais: readonly number[]) {
    for (const f of this.fitas) f.ativa = quais.includes(f.de);
    for (const i of quais) {
      const b = this.bolas[i];
      if (!b || this.fitas.some(f => f.ativa && f.de === i)) continue;
      const f = this.fitas.find(x => x.livre) ?? this.fitas.find(x => !x.ativa);
      f?.seguir(i, b.cor);
    }
  }
  private manchar() {
    if (!this.manchas) {
      const m = this.guardar(new MeshBasicMaterial({ map: this.guardar(pontoMacio(0.3, '#10131c')), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      this.manchas = this.guardar(new InstancedMesh(this.guardar(new PlaneGeometry(RAIO * 2.9, RAIO * 2.9).rotateX(-Math.PI / 2)), m, this.bolas.length));
      this.manchas.frustumCulled = false;
      this.cena.add(this.manchas);
    }
    this.bolas.forEach((b, i) => {
      const e = b.visivel && (this.pista || b.pos.y > RAIO - 0.2) ? this.escala(b) : 0;
      this.manchas!.setMatrixAt(i, this.m4.makeScale(e, e, e).setPosition(b.pos.x, this.pista ? b.pos.y - RAIO + 0.05 : 0.04, b.pos.z));
    });
    this.manchas.instanceMatrix.needsUpdate = true;
  }
  private readonly m4 = new Matrix4();

  /** Traz a câmera (`ate`) pra mais perto de `de` se um trecho da pista passar no meio. */
  livrar(de: Vector3, ate: Vector3) {
    if (!this.pisoMalha) return;
    const d = this.v.copy(ate).sub(de), dist = d.length();
    this.raio.set(this.w.copy(de).addScaledVector(d.normalize(), 1), d);
    this.raio.far = dist;
    const bate = this.raio.intersectObject(this.pisoMalha, false)[0];
    if (bate) ate.copy(de).addScaledVector(d, Math.max(3, bate.distance - 0.6));
  }
  private readonly w = new Vector3();

  // ---------- quadro ----------
  /** `foco`: onde a sombra precisa estar; `raio`: metros em volta dele. */
  desenhar(dt: number, foco: Vector3, raio: number) {
    this.quadros++;
    // mais de 26 ms por quadro quase sempre: menos pontos na tela, sem nuvens e, por fim, sem sombra
    if (this.quadros > 40 && this.nivel < 3) {
      this.lentos = Math.max(0, this.lentos + (dt > 0.026 ? 1 : -1.5));
      if (this.lentos > 45) { this.nivel++; this.lentos = 0; if (this.nivel === 3) this.sol.castShadow = false; this.deLonge(this.longe); this.medir(); }
    }
    this.pontos.andar(dt);
    this.flutuantes?.andar(dt);
    this.olhar(dt);
    const s = this.sol, c = s.shadow.camera, r = Math.min(70, Math.max(14, raio));
    if (Math.abs(c.right - r) > r * 0.15) { c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.updateProjectionMatrix(); }
    // anda aos saltos do tamanho de um ponto da sombra, senão a borda treme
    const g = (2 * c.right) / 2048 * 4;
    s.target.position.set(Math.round(foco.x / g) * g, Math.round(foco.y / g) * g, Math.round(foco.z / g) * g);
    s.position.copy(s.target.position).addScaledVector(this.rumoSol, 80);
    for (const b of this.bolas) {
      b.deFrente.quaternion.copy(this.camera.quaternion);
      // longe da câmera, a bolinha aparece maior que na física (e mais alta, pra não entrar no piso)
      this.moldar(b, this.escala(b), b.mola.andar(dt));
    }
    for (const f of this.fitas) { const b = this.bolas[f.de]; if (b) f.andar(dt, b.pos, this.escala(b), b.visivel); }
    if (this.nivel === 3) this.manchar();
    this.gl.render(this.cena, this.camera);
    this.etiquetas();
  }
  /** Tamanho `e` e, na direção do eixo, `x` a mais (ou a menos); o que tira de um lado sobra nos outros, e ela não sai do chão. */
  private moldar(b: Bola, e: number, x: number) {
    const s = e * (1 + x), p = e / Math.sqrt(1 + x), k = s - p, { x: nx, y: ny, z: nz } = b.eixo;
    const alto = x ? Math.hypot(s * ny, p * Math.sqrt(Math.max(0, 1 - ny * ny))) : e;
    b.grupo.matrix.set(
      p + k * nx * nx, k * nx * ny, k * nx * nz, b.pos.x,
      k * nx * ny, p + k * ny * ny, k * ny * nz, b.pos.y + (alto - 1) * RAIO,
      k * nx * nz, k * ny * nz, p + k * nz * nz, b.pos.z,
      0, 0, 0, 1);
    b.grupo.matrixWorldNeedsUpdate = true;
  }
  /** O ângulo que abre com a velocidade e o tremor das batidas, por cima da câmera que o motor já pôs no lugar. */
  private olhar(dt: number) {
    const cam = this.camera, quer = this.impetoQuer;
    this.impeto += (quer - this.impeto) * (1 - Math.exp(-dt * (quer > this.impeto ? 9 : 4)));
    if (!quer && this.impeto < 0.004) this.impeto = 0;
    const fov = this.fovBase + 10 * this.impeto;
    if (Math.abs(fov - cam.fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.riscos.andar(dt, this.impeto);
    const t = this.tremor.andar(dt);
    if (t) { cam.translateX(t.x * 0.13); cam.translateY(t.y * 0.13); cam.rotateZ(t.gira * 0.03); }
    cam.updateMatrixWorld();
  }
  private escala(b: Bola): number { return Math.min(this.escalaMax, Math.max(1, b.pos.distanceTo(this.camera.position) / 10)); }
  private etiquetas() {
    const v = this.v, cam = this.camera, k = this.alt / (2 * Math.tan((cam.fov * Math.PI) / 360));
    this.bolas.forEach((b, i) => {
      const quer = b.visivel && (b.img || b.nome.dataset.on);
      if (!quer) { b.nome.hidden = true; if (b.img) b.img.hidden = true; return; }
      const dist = v.copy(b.pos).sub(cam.position).length();
      v.copy(b.pos).project(cam);
      const some = v.z > 1 || Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.15;
      const x = (v.x * 0.5 + 0.5) * this.larg, y = (-v.y * 0.5 + 0.5) * this.alt, px = (k / dist) * RAIO * this.escala(b), topo = y - px - 4 - (px - px / this.escala(b));
      if (b.img && !some && this.pisoMalha && (this.quadros + i) % 12 === 0) {
        // atrás de um trecho da pista: a imagem some, como a bolinha
        this.raio.set(cam.position, v.copy(b.pos).sub(cam.position).normalize());
        this.raio.far = dist - 0.7;
        b.tapada = this.raio.intersectObject(this.pisoMalha, false).length > 0;
      }
      if (b.img) {
        b.img.hidden = some || b.tapada;
        const t = px * 1.8;
        b.img.style.width = b.img.style.height = `${t.toFixed(1)}px`;
        b.img.style.transform = `translate(${(x - t / 2).toFixed(1)}px,${(y - t / 2 - (px - px / this.escala(b))).toFixed(1)}px)`;
        const a = b.mola.x;
        if (a && Math.abs(b.eixo.y) > 0.7) b.img.style.transform += ` scale(${(1 / Math.sqrt(1 + a)).toFixed(3)},${(1 + a).toFixed(3)})`;
      }
      b.nome.hidden = some || !b.nome.dataset.on;
      if (!b.nome.hidden) b.nome.style.transform = `translate(${x.toFixed(1)}px,${topo.toFixed(1)}px) translate(-50%,-100%)`;
    });
  }

  private medir() {
    const l = this.caixa.clientWidth || 1, a = this.caixa.clientHeight || 1;
    this.larg = l; this.alt = a;
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * ([1, 0.75, 0.6, 0.5][this.nivel] as number));
    this.gl.setSize(l, a, false);
    this.camera.aspect = l / a;
    // em pé (celular), abre mais o ângulo pra caber a pista de lado
    this.fovBase = l < a ? 74 : 62;
    this.camera.fov = this.fovBase + 10 * this.impeto;
    this.camera.updateProjectionMatrix();
  }

  private acabou = false;
  encerrar() {
    this.acabou = true;
    this.olho.disconnect();
    for (const x of [...this.lixo, ...this.lixoPista]) x.dispose();
    this.ladrilhos?.encerrar();
    this.fundo?.tex.dispose(); this.fundo?.env.dispose();
    this.gl.dispose();
    // devolve o contexto na hora: o navegador só deixa uns 16 abertos
    this.gl.forceContextLoss();
    this.gl.domElement.remove();
    this.camada.replaceChildren();
  }
}
