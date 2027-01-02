// O desenho da partida: canvas 2D com câmera alta e inclinada, personagens em pé sobre uma base da cor do time. Não sabe
// regra nenhuma: recebe um QuadroFut pronto e desenha. Medidas em passos (src/futebol/tipos.ts).
import { ALTURA, CORES_TIME, type Campo, type Escalado, type JogadorQ, type Lance, type QuadroFut, type TipoLance } from '../../futebol/tipos';
import { Camera } from './camera';
import { Cenario, TORCEDORES } from './cenario';
import { Destaque } from './destaque';
import { Festa } from './festa';
import { espectador, inicial, miolo, nivelPara, prepararFigura, tela, type Figura, type Niveis } from './figuras';
import { corPessoa, FONTE, Hud, medida, noLance, reservas, type Medida } from './hud';
import { Chao, deitar, Folego, LUZES } from './luz';
import { carregarPano } from './pano';
import type { Bandeiras } from '../../futebol/bandeira';

export interface ConfigCena {
  campo: Campo;
  /** na ordem dos índices; o 0 de cada time é o goleiro */
  times: readonly [readonly Escalado[], readonly Escalado[]];
  /** o personagem dentro da bola */
  bola: { nome: string; img: string };
  semente: number;
  /** mensagens das placas do fundo */
  placas: readonly string[];
}
export interface OpcoesQuadro {
  /** índices (em QuadroFut.sel) das pessoas deste aparelho */
  meu: readonly number[];
  /** nome de cada pessoa da partida */
  nomes: readonly string[];
  /** segundos desde o quadro anterior */
  dt: number;
  /** botões na tela: deixa o canto deles livre */
  toque: boolean;
}
const RAIO_BOLA = 0.68;
const TAU = Math.PI * 2;
/** pixels desenhados no máximo: acima disso o celular esquenta e ninguém vê diferença */
const MAX_PX = 2.2e6;
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** sobe e desce uma vez */
const arco = (p: number) => Math.sin(Math.PI * lim(p, 0, 1));
/**
 * Segundos que a imagem congela na pancada (a partida não para: só o desenho). É o que dá peso ao chute, como nos jogos de
 * luta.
 */
const CONGELA: Partial<Record<TipoLance, number>> = { gol: 0.09, golcontra: 0.09, trave: 0.07, bicicleta: 0.07, voleio: 0.05, defesa: 0.045, falta: 0.05 };
const solta = (p: number) => 1 - (1 - lim(p, 0, 1)) ** 3;

interface Grao { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; vida: number; r: number; cor: string; cai: number }
/** anel que abre no chão onde a bola apanhou */
interface Anel { x: number; y: number; z: number; t: number; r: number }
interface Fala { x: number; y: number; c: HTMLCanvasElement; t: number }
/** pose da figura em pé: giro no meio do corpo, deslocamento em passos e esticada */
interface Pose { rot: number; dx: number; z: number; sx: number; sy: number; fantasma: number }
interface Corpo { fig: Figura; w: number; h: number; passo: number; antes: string }

export class CenaFutebol {
  private readonly g: CanvasRenderingContext2D;
  private readonly cam: Camera;
  private readonly hud: Hud;
  private cenario: Cenario | null = null;
  private m: Medida = medida(1, 1, 1, false);
  private readonly corpos: Corpo[];
  private readonly n0: number;
  private bolha: HTMLCanvasElement | null = null;
  private recheio: HTMLCanvasElement | null = null;
  private giroBola = 0;
  private readonly rastro: { x: number; y: number; z: number }[] = [];
  private readonly graos: Grao[] = [];
  private readonly falas: Fala[] = [];
  private readonly aneis: Anel[] = [];
  private readonly plateia: Niveis[] = [];
  /** as figuras de quem joga já chegaram */
  private readonly prontos: Promise<unknown>;
  private readonly gramado: Chao;
  private readonly festa: Festa;
  private readonly destaque = new Destaque();
  private readonly folego = new Folego();
  /** segundos de imagem parada que faltam */
  private gelo = 0;
  private readonly etiquetas = new Map<string, HTMLCanvasElement>();
  private ultimoLance = -1;
  private t = 0;
  private animo = 0;
  /** rede balançando: qual gol, onde bateu e quanto ainda balança */
  private rede = { lado: 0, y: 0, z: 0, v: 0 };
  private primeira = true;
  private vivo = true;
  private tam = '';
  private readonly calmo = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly c: ConfigCena) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.cam = new Camera(c.campo);
    this.hud = new Hud(c.campo, c.times);
    this.gramado = new Chao(c.campo, c.semente);
    this.festa = new Festa(c.campo, c.semente);
    this.n0 = c.times[0].length;
    const chegando: Promise<unknown>[] = [];
    this.corpos = c.times.flatMap((t, k) => t.map((e, i) => {
      const corpo: Corpo = { ...this.medidas(inicial(e.nome, k ? '#2b5fb8' : '#b8392f')), passo: i * 1.7 + k, antes: 'livre' };
      chegando.push(prepararFigura(e.img, CORES_TIME[k]!).then(f => { if (f && this.vivo) Object.assign(corpo, this.medidas(f)); }).catch(() => undefined));
      return corpo;
    }));
    this.prontos = Promise.all(chegando);
    void prepararFigura(c.bola.img, '#fff').then(f => { if (this.vivo) this.recheio = miolo(f ?? inicial(c.bola.nome, '#c2571a')); }).catch(() => undefined);
    this.redimensionar();
  }
  private medidas(fig: Figura) {
    // a sobra do contorno não conta como altura do personagem
    let h = ALTURA * 1.12, w = (h * fig.largura) / fig.altura;
    const max = fig.placa ? 2.8 : 4.3;
    if (w > max) { h *= max / w; w = max; }
    return { fig, w, h };
  }

  /** Personagens pra arquibancada, poucos por vez e depois de quem joga: a partida não espera por eles. */
  async torcida(urls: readonly string[]) {
    await this.prontos;
    const fila = [...urls], chegou: Niveis[] = [];
    const buscar = async () => {
      for (let u = fila.shift(); u && this.vivo && chegou.length < TORCEDORES; u = fila.shift()) {
        const c = await espectador(u).catch(() => null);
        if (c) chegou.push(c);
      }
    };
    await Promise.all([buscar(), buscar(), buscar(), buscar()]);
    if (!this.vivo) return;
    // entram todos de uma vez: trocar a arquibancada aos poucos ficaria piscando
    this.plateia.push(...chegou.slice(0, TORCEDORES));
    this.cenario?.vestir(this.cam);
  }
  /** As bandeiras que os times desenharam; podem chegar (ou mudar) com a partida andando. */
  bandeiras(urls: Bandeiras) {
    for (const t of [0, 1] as const) void carregarPano(urls[t], 384).then(async p => {
      // na torcida ela aparece pequena: reduzida antes, não serrilha
      const longe = p && await carregarPano(urls[t], 96);
      if (this.vivo) { this.destaque.panos[t] = p; this.festa.panos[t] = longe; }
    });
  }

  /** Acerta a resolução ao tamanho do elemento na página. */
  redimensionar() { this.tam = ''; this.ajustar(this.m.toque); }
  private ajustar(toque: boolean) {
    const w = Math.max(2, this.canvas.clientWidth || this.canvas.width), h = Math.max(2, this.canvas.clientHeight || this.canvas.height);
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1, Math.sqrt(MAX_PX / (w * h)));
    const tam = `${w}x${h}@${dpr}${toque}`;
    if (tam === this.tam) return;
    this.tam = tam;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.m = medida(w, h, dpr, toque);
    const r = reservas(this.m);
    this.cam.medir(this.canvas.width, this.canvas.height, r.topo * dpr, r.baixo * dpr, r.lados * dpr);
    this.cenario = new Cenario(this.c.campo, this.cam, dpr, this.c.semente, this.c.placas, this.plateia);
    this.gramado.medir(this.cam);
    this.etiquetas.clear();
    this.bolha = this.pintarBolha();
    this.primeira = true;
  }
  encerrar() { this.vivo = false; this.cenario = null; this.etiquetas.clear(); this.graos.length = 0; this.falas.length = 0; }

  desenhar(q: QuadroFut, op: OpcoesQuadro) {
    if (!this.vivo) return;
    this.folego.medir(op.dt);
    if (this.gelo > 0) { this.gelo -= op.dt; return; }
    this.ajustar(op.toque);
    const { g, cam } = this, dt = lim(op.dt, 0, 0.1), nivel = this.folego.nivel;
    this.t += dt;
    this.lances(q);
    this.animo += ((q.fase === 'gol' ? 1 : 0) - this.animo) * (1 - Math.exp(-dt * 3));
    const animo = this.calmo ? 0 : this.animo;
    cam.seguir(q, dt, this.primeira);
    this.primeira = false;
    g.globalAlpha = 1;
    // o piso vem antes do fundo: na quadra tem gente em pé nele
    this.piso();
    if (!this.calmo) this.festa.passar(dt, cam);
    this.cenario!.fundo(g, cam, this.t, animo, this.festa, nivel > 1);
    this.chao();
    this.cenario!.lados(g, cam, this.t, animo);
    this.gol(0, false); this.gol(1, false);
    this.mover(q, dt);

    // primeiro tudo o que fica no chão (bases, setas e nomes), depois os corpos: nome nenhum tapa ninguém
    const donos = new Map<number, number[]>();
    q.sel.forEach((j, p) => { if (j >= 0) donos.set(j, [...(donos.get(j) ?? []), p]); });
    this.sombras(q, nivel);
    this.sombraBola(q);
    this.desenharAneis(dt);
    q.j.forEach((j, i) => { if (!j.expulso) this.base(q, j, i, donos.get(i)); });
    donos.forEach((ps, i) => { const j = q.j[i]; if (j && !j.expulso) this.etiqueta(q, j, i, ps, op); });
    const ordem: [number, () => void][] = [];
    q.j.forEach((j, i) => { if (!j.expulso) ordem.push([j.y, () => this.corpo(j, i, donos.get(i), op)]); });
    const naMao = q.dono >= 0 && q.j[q.dono]?.acao === 'lateral' ? q.j[q.dono]! : null;
    ordem.push([(naMao ?? q.bola).y - 0.02, () => this.bola(q, naMao, dt)]);
    const perto = this.c.campo.P / 2 - this.c.campo.golL / 2;
    ordem.push([perto, () => { this.gol(0, true); this.gol(1, true); }]);
    ordem.sort((a, b) => b[0] - a[0]);
    for (const [, f] of ordem) f();
    this.desenharGraos();
    this.gramado.fechar(g, cam, nivel);
    this.desenharFalas(dt);
    this.destaque.desenhar(g, this.m, dt, this.calmo);
    this.hud.desenhar(g, q, this.m, this.t, dt, op.meu, op.nomes, (x, y) => cam.p(x, y));
  }

  // ---------- campo ----------
  private linha(ps: readonly (readonly [number, number])[], fecha = false) {
    ps.forEach(([x, y], i) => { const q = this.cam.p(x, y); if (i) this.g.lineTo(q.x, q.y); else this.g.moveTo(q.x, q.y); });
    if (fecha) this.g.closePath();
  }
  private arcoChao(cx: number, cy: number, r: number, a: number, b: number) {
    const n = Math.max(6, Math.ceil(Math.abs(b - a) * 6));
    this.linha(Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as const; }));
  }
  private piso() { const { g, cam } = this, y = this.cenario!.horizonte(cam); g.fillStyle = this.cenario!.cores.fora; g.fillRect(0, y, cam.W, cam.H - y); }
  private chao() {
    const { g, cam } = this, { L, P, areaX, areaY, peqX, peqY, penalti, raio, cenario } = this.c.campo, c = this.cenario!.cores;
    const yPe = cam.sy(-5, 0), yArea = cam.sy(-3.2, 0);
    if (cenario === 'quadra') { g.fillStyle = c.a; cam.pol(g, [[-2, -2, 0], [L + 2, -2, 0], [L + 2, P + 2, 0], [-2, P + 2, 0]]); }
    else {
      // faixas do corte da grama, retas de lateral a lateral
      const n = Math.max(10, Math.round(L / 5 / 2) * 2), l = L / n;
      for (let i = -3; i < n + 3; i++) { g.fillStyle = i & 1 ? c.b : c.a; cam.pol(g, [[i * l, -3.2, 0], [(i + 1) * l + 0.05, -3.2, 0], [(i + 1) * l + 0.05, P + 4, 0], [i * l, P + 4, 0]]); }
    }
    this.gramado.pintar(g, cam, this.calmo ? 0 : this.t, this.folego.nivel);
    if (yArea < cam.H) { g.fillStyle = c.perto; g.fillRect(0, yArea, cam.W, cam.H - yArea); g.fillStyle = '#ffffff30'; g.fillRect(0, yArea, cam.W, Math.max(1, (yPe - yArea) * 0.08)); }
    g.strokeStyle = '#ffffffe0'; g.lineWidth = Math.max(1.2, 0.14 * cam.k(P / 2)); g.lineJoin = 'round';
    g.beginPath();
    this.linha([[0, 0], [L, 0], [L, P], [0, P]], true);
    this.linha([[L / 2, 0], [L / 2, P]]);
    this.arcoChao(L / 2, P / 2, raio, 0, TAU);
    for (const s of [0, 1]) {
      const X = (v: number) => (s ? L - v : v), lado = s ? Math.PI : 0;
      this.linha([[X(0), P / 2 - areaY / 2], [X(areaX), P / 2 - areaY / 2], [X(areaX), P / 2 + areaY / 2], [X(0), P / 2 + areaY / 2]]);
      this.linha([[X(0), P / 2 - peqY / 2], [X(peqX), P / 2 - peqY / 2], [X(peqX), P / 2 + peqY / 2], [X(0), P / 2 + peqY / 2]]);
      const cos = (areaX - penalti) / raio;
      if (cos < 1) { const a = Math.acos(Math.max(-1, cos)); this.arcoChao(X(penalti), P / 2, raio, lado - a, lado + a); }
      for (const [y, a] of [[0, s ? Math.PI / 2 : 0], [P, s ? Math.PI : -Math.PI / 2]] as const) this.arcoChao(X(0), y, 1, a, a + Math.PI / 2);
    }
    g.stroke();
    g.fillStyle = '#fff';
    for (const x of [L / 2, penalti, L - penalti]) { const q = cam.p(x, P / 2); g.beginPath(); g.ellipse(q.x, q.y, 0.26 * q.k, 0.16 * q.k, 0, 0, TAU); g.fill(); }
    // bandeirinhas de escanteio
    for (const x of [0, L]) for (const y of [P, 0]) {
      const a = cam.p(x, y), b = cam.p(x, y, 2);
      if (a.x < -30 || a.x > cam.W + 30) continue;
      g.strokeStyle = '#f2f4f8'; g.lineWidth = Math.max(1, 0.09 * a.k);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      const o = Math.sin(this.t * 3 + x + y) * 0.12 * a.k;
      g.fillStyle = '#ffc93d'; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x + 0.85 * a.k, b.y + 0.3 * a.k + o); g.lineTo(b.x, b.y + 0.6 * a.k); g.fill();
    }
  }
  /** O gol em duas partes: fundo, teto e trave do fundo vão atrás dos jogadores; a lateral de perto, na frente. */
  private gol(s: 0 | 1, frente: boolean) {
    const { g, cam } = this, { L, P, golL, golA } = this.c.campo, X = s ? L : 0, d = s ? 2.7 : -2.7, a = P / 2 - golL / 2, b = P / 2 + golL / 2, h = golA;
    const q = cam.p(X, P / 2);
    if (q.x < -12 * q.k || q.x > cam.W + 12 * q.k) return;
    const r = this.rede.lado === s ? this.rede : null, bal = r ? r.v * Math.cos(this.t * 22) * 0.55 + r.v * 0.75 : 0, sinal = s ? 1 : -1;
    // ponto da rede do fundo, empurrado pra fora perto de onde a bola bateu
    const fundo = (y: number, z: number) => { const e = bal && r ? bal * Math.exp(-((y - r.y) ** 2 + (z - r.z) ** 2) / 5) : 0; return cam.p(X + d * (1 - 0.18 * (z / h)) + sinal * e, y, z * 0.94); };
    g.strokeStyle = '#ffffff9c'; g.lineWidth = Math.max(0.7, 0.035 * q.k);
    g.beginPath();
    const n = Math.round(golL / 0.62);
    if (!frente) {
      for (let i = 0; i <= n; i++) {
        const y = a + (golL * i) / n, c = cam.p(X, y, h);
        g.moveTo(c.x, c.y);
        for (let j = 5; j >= 0; j--) { const v = fundo(y, (h * j) / 5); g.lineTo(v.x, v.y); }
      }
      for (let j = 0; j <= 5; j++) for (let i = 0; i <= n; i++) { const v = fundo(a + (golL * i) / n, (h * j) / 5); if (i) g.lineTo(v.x, v.y); else g.moveTo(v.x, v.y); }
      for (const f of [0.33, 0.66]) cam.seg(g, X + d * 0.82 * f, a, h * (1 - 0.06 * f), X + d * 0.82 * f, b, h * (1 - 0.06 * f));
    }
    const y = frente ? a : b;
    for (let j = 1; j <= 5; j++) cam.seg(g, X, y, (h * j) / 5, X + d * (1 - 0.036 * j), y, ((h * j) / 5) * 0.94);
    for (const f of [0.33, 0.66, 1]) cam.seg(g, X + d * f, y, 0, X + d * f * 0.82, y, h * (1 - 0.06 * f));
    g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 0.27 * q.k; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    if (frente) cam.seg(g, X, a, 0, X, a, h);
    else { const p0 = cam.p(X, b, 0), p1 = cam.p(X, b, h), p2 = cam.p(X, a, h); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); }
    g.stroke();
    g.lineCap = 'butt';
  }

  // ---------- jogadores ----------
  private base(q: QuadroFut, j: JogadorQ, i: number, pessoas: number[] | undefined) {
    const { g, cam } = this, p = cam.p(j.x, j.y), k = p.k;
    if (p.x < -3 * k || p.x > cam.W + 3 * k) return;
    // contato com o chão; a sombra do corpo é outra (sombras)
    g.fillStyle = '#00000038';
    g.beginPath(); g.ellipse(p.x + 0.12 * k, p.y + 0.12 * k, 1.16 * k, 0.72 * k, 0, 0, TAU); g.fill();
    const meu = pessoas ? corPessoa(pessoas[0]!) : '';
    g.fillStyle = CORES_TIME[i < this.n0 ? 0 : 1]; g.strokeStyle = meu || '#fff'; g.lineWidth = (meu ? 0.22 : 0.12) * k;
    g.beginPath(); g.ellipse(p.x, p.y, 1.05 * k, 0.62 * k, 0, 0, TAU); g.fill(); g.stroke();
    if (meu) { const o = 1.35 + 0.1 * Math.sin(this.t * 5); g.globalAlpha = 0.55; g.lineWidth = 0.08 * k; g.beginPath(); g.ellipse(p.x, p.y, o * 1.05 * k, o * 0.62 * k, 0, 0, TAU); g.stroke(); g.globalAlpha = 1; }
    // seta: pra onde olha, deitada no chão; maior em quem importa (com a bola ou controlado)
    const e = meu || q.dono === i ? 1.25 : 0.85, c = Math.cos(j.ang), n = Math.sin(j.ang), P = (f: number, l: number) => cam.p(j.x + c * f - n * l, j.y + n * f + c * l);
    const a = P(1.35 + 1.15 * e, 0), b = P(1.35, 0.62 * e), m = P(1.35 + 0.3 * e, 0), d = P(1.35, -0.62 * e);
    g.fillStyle = meu || '#fff'; g.strokeStyle = '#0f142090'; g.lineWidth = Math.max(0.8, 0.06 * k);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(m.x, m.y); g.lineTo(d.x, d.y); g.closePath(); g.fill(); g.stroke();
    if (q.cobrador === i && q.fase !== 'jogo' && q.fase !== 'gol') {
      g.strokeStyle = '#fff'; g.lineWidth = 0.1 * k; g.setLineDash([0.5 * k, 0.35 * k]); g.lineDashOffset = -this.t * 2 * k;
      g.beginPath(); g.ellipse(p.x, p.y, 1.75 * k, 1.05 * k, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    }
  }
  /** Cada figura deitada no chão do lado contrário ao da luz, na mesma pose do corpo. E a sombra das traves. */
  private sombras(q: QuadroFut, nivel: number) {
    const { g, cam } = this, luzes = LUZES[this.c.campo.cenario].sombras, { L, P, golL, golA } = this.c.campo;
    for (const luz of nivel > 1 ? luzes : luzes.slice(0, 1)) {
      g.globalAlpha = luz[2];
      q.j.forEach((j, i) => {
        if (j.expulso) return;
        const c = this.corpos[i]!, p = cam.p(j.x, j.y), k = p.k;
        if (p.x < -7 * k || p.x > cam.W + 7 * k) return;
        const o = this.pose(j, i), w = c.w * k, h = c.h * k, deitado = Math.abs(Math.sin(o.rot)) * (Math.abs(o.rot) > 0.9 ? 1 : 0);
        g.setTransform(...deitar(cam, j.x, j.y, luz, c.h));
        g.translate(o.dx * k, 0.12 * k - (o.z + j.z) * k - (h * 0.5 - deitado * (h * 0.5 - Math.min(w, h) * 0.42)));
        g.rotate(o.rot); g.scale(o.sx, o.sy);
        g.drawImage(c.fig.sombra, -w / 2, -h / 2, w, h);
      });
      g.setTransform(1, 0, 0, 1, 0, 0);
      // traves e travessão
      g.globalAlpha = luz[2] * 0.9; g.strokeStyle = '#000'; g.lineJoin = 'round';
      for (const X of [0, L]) {
        const k = cam.k(P / 2), dx = luz[0] * golA, dy = luz[1] * golA;
        g.lineWidth = 0.24 * k; g.beginPath();
        this.linha([[X, P / 2 - golL / 2], [X + dx, P / 2 - golL / 2 + dy], [X + dx, P / 2 + golL / 2 + dy], [X, P / 2 + golL / 2]]);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }
  /** Nome pintado no chão, embaixo da base; força do chute e fôlego junto, só nos deste aparelho. */
  private etiqueta(q: QuadroFut, j: JogadorQ, i: number, pessoas: readonly number[], op: OpcoesQuadro) {
    const { g, cam, m } = this, p = cam.p(j.x, j.y), S = m.S, minha = pessoas.find(x => op.meu.includes(x)), pessoa = minha ?? pessoas[0]!;
    const e = (i < this.n0 ? this.c.times[0][i] : this.c.times[1][i - this.n0])!;
    const gente = q.sel.filter(x => x >= 0).length > 1 ? op.nomes[pessoa] ?? '' : '';
    const nome = gente && minha === undefined ? gente : e.nome, extra = minha !== undefined ? gente : '', cor = corPessoa(pessoa), chave = `${nome}|${extra}|${cor}|${j.amarelo}|${minha !== undefined}`;
    let c = this.etiquetas.get(chave);
    if (!c) {
      const t = (minha !== undefined ? 15 : 12) * (m.compacto ? 0.85 : 1), [, md] = tela(2, 2);
      md.font = `700 ${t}px ${FONTE}`;
      const wn = md.measureText(nome).width, we = extra ? md.measureText(extra).width + 8 : 0, wc = j.amarelo ? 14 : 0, w = wn + we + wc + 18, h = t + 9;
      const [cv, x] = tela(w * S, h * S);
      x.scale(S, S);
      x.fillStyle = minha !== undefined ? '#0f1420f0' : '#0f1420b0'; x.beginPath(); x.roundRect(0.5, 0.5, w - 1, h - 1, h / 2); x.fill();
      x.strokeStyle = cor; x.lineWidth = 1.2; x.stroke();
      x.font = `700 ${t}px ${FONTE}`; x.textBaseline = 'middle';
      x.fillStyle = '#fff'; x.fillText(nome, 9, h / 2 + 1);
      if (extra) { x.fillStyle = cor; x.fillText(extra, 9 + wn + 8, h / 2 + 1); }
      if (j.amarelo) { x.fillStyle = '#ffd34d'; x.beginPath(); x.roundRect(w - 17, h / 2 - 6, 8, 12, 1.5); x.fill(); }
      this.etiquetas.set(chave, c = cv);
    }
    // olhando pra câmera, a seta fica embaixo da base: o nome desce pra não tapar
    const y = p.y + (0.95 + Math.max(0, -Math.sin(j.ang)) * 1.05) * p.k;
    g.drawImage(c, Math.round(p.x - c.width / 2), Math.round(y));
    if (minha === undefined) return;
    const carga = q.carga[minha] ?? 0, w = 62 * S, x = p.x - w / 2, yb = y + c.height + 3 * S;
    const barra = (yy: number, h: number, v: number, corB: string) => {
      g.fillStyle = '#0f1420d0'; g.beginPath(); g.roundRect(x - S, yy - S, w + 2 * S, h + 2 * S, h); g.fill();
      g.fillStyle = corB; g.beginPath(); g.roundRect(x, yy, Math.max(h, w * v), h, h / 2); g.fill();
    };
    if (carga > 0) barra(yb, 7 * S, carga, carga > 0.85 ? '#ff4438' : carga > 0.5 ? '#ffc93d' : '#54d98a');
    else if (j.folego < 0.6) barra(yb, 4 * S, j.folego, j.folego > 0.22 ? '#ffc93d' : '#ff5a4f');
  }

  /** O corpo conforme a ação: as imagens são paradas, então tudo sai de girar, esticar e pular. */
  private pose(j: JogadorQ, i: number): Pose {
    const c = this.corpos[i]!, v = Math.hypot(j.vx, j.vy), s = Math.cos(j.ang) < -0.05 ? -1 : 1, p = lim(j.p, 0, 1), t = this.t;
    const r: Pose = { rot: 0, dx: 0, z: 0, sx: 1, sy: 1, fantasma: 0 };
    switch (j.acao) {
      case 'livre': case 'segura': {
        if (v > 0.6) {
          // corre em pulinhos, inclinado pra frente
          const f = lim(v / 11, 0.35, 1.2), a = Math.abs(Math.sin(c.passo));
          r.z = a * 0.42 * f; r.rot = lim(j.vx * 0.014, -0.2, 0.2) + Math.sin(c.passo) * 0.06;
          r.sy = 1 + (a - 0.5) * 0.09; r.sx = 1 / r.sy;
        } else { r.sy = 1 + Math.sin(t * 2.6 + i) * 0.014; r.sx = 1 / r.sy; }
        if (j.acao === 'segura') { r.sy *= 0.94; r.sx *= 1.05; }
        break;
      }
      case 'chute': r.rot = s * (p < 0.35 ? -0.42 * (p / 0.35) : -0.42 + 0.85 * solta((p - 0.35) / 0.3) - 0.43 * lim((p - 0.65) / 0.35, 0, 1)); r.dx = s * arco(p) * 0.4; r.z = arco(p) * 0.25; break;
      case 'passe': r.rot = s * (p < 0.3 ? -0.2 * (p / 0.3) : 0.2 * arco((p - 0.3) / 0.7)); break;
      case 'lateral': r.sy = 1 + 0.07 * arco(p); r.rot = s * (p < 0.6 ? -0.22 * (p / 0.6) : 0.25 * arco((p - 0.6) / 0.4)); break;
      case 'cabeca': r.rot = s * (p < 0.4 ? -0.35 * (p / 0.4) : -0.35 + 0.95 * solta((p - 0.4) / 0.25) - 0.6 * lim((p - 0.65) / 0.35, 0, 1)); r.z = j.z > 0.2 ? 0 : arco(p) * 1.2; break;
      case 'voleio': r.rot = -s * 1.25 * arco(p * 1.1); r.z = arco(p) * (j.z > 0.2 ? 0.3 : 1); r.fantasma = 1; break;
      case 'bicicleta': r.rot = -s * TAU * solta(p); r.z = arco(p) * (j.z > 0.2 ? 0.6 : 2); r.fantasma = 1; break;
      case 'carrinho': { const d = solta(p / 0.18) * (1 - solta((p - 0.82) / 0.18)); r.rot = -s * 1.28 * d; r.z = -0.15 * d; r.fantasma = p < 0.6 ? 1 : 0; break; }
      case 'bote': r.rot = s * 0.42 * arco(p); r.dx = s * 0.7 * arco(p); r.sy = 1 - 0.1 * arco(p); r.sx = 1 + 0.06 * arco(p); break;
      case 'caido': { const d = solta(p / 0.16) * (1 - solta((p - 0.8) / 0.2)); r.rot = s * 1.5 * d; r.z = p < 0.16 ? arco(p / 0.16) * 0.6 : 0; break; }
      case 'corte': r.rot = lim(j.vx * 0.03, -0.4, 0.4); r.sx = 1 - 0.14 * arco(p); r.sy = 1 + 0.08 * arco(p); r.fantasma = 2; break;
      case 'caneta': r.rot = s * 0.3 * arco(p); r.z = 0.35 * arco(p); r.sy = 1 + 0.12 * arco(p); r.sx = 1 / r.sy; r.fantasma = 1; break;
      case 'giro': r.sx = Math.cos(p * TAU); if (Math.abs(r.sx) < 0.12) r.sx = r.sx < 0 ? -0.12 : 0.12; r.z = arco(p) * 0.25; break;
      case 'chapeu': r.rot = -s * 0.3 * arco(p * 1.5); r.z = arco(p) * 0.5; r.sy = 1 + 0.09 * arco(p); break;
      case 'tonto': r.rot = Math.sin(t * 9 + i) * 0.16; r.dx = Math.sin(t * 9 + i) * 0.1; break;
      case 'salto': {
        // pro fundo cai pra dentro do campo com a cabeça pra cima; pra perto, com a cabeça pra baixo
        const d = solta(p / 0.3) * (1 - solta((p - 0.85) / 0.15));
        r.rot = s * (j.lado > 0 ? 0.75 : j.lado < 0 ? 1.95 : 0) * d; r.z = j.z > 0.2 ? 0.2 : arco(p / 0.6) * (j.lado ? 0.9 : 1.5); r.sy = 1 + 0.12 * arco(p / 0.6); r.fantasma = p < 0.5 ? 1 : 0;
        break;
      }
      case 'soco': r.rot = s * 0.35 * arco(p); r.z = arco(p) * 1.1; r.sy = 1 + 0.15 * arco(p); r.sx = 0.95; break;
      case 'comemora': { const a = Math.abs(Math.sin(t * 7 + i * 0.8)); r.z = a * 1.5; r.rot = Math.sin(t * 3.5 + i) * 0.22; r.sy = 0.94 + a * 0.12; r.sx = 1 / r.sy; break; }
      case 'lamenta': r.rot = s * 0.17 + Math.sin(t * 2 + i) * 0.03; r.sy = 0.88; r.sx = 1.05; break;
    }
    return r;
  }
  private corpo(j: JogadorQ, i: number, pessoas: number[] | undefined, op: OpcoesQuadro) {
    const { g, cam } = this, c = this.corpos[i]!, p = cam.p(j.x, j.y), k = p.k;
    if (p.x < -4 * k || p.x > cam.W + 4 * k) return;
    const o = this.pose(j, i), im = nivelPara(c.fig, c.h * k), w = c.w * k, h = c.h * k;
    // gira em torno do meio; deitado, desce o meio pra ficar no chão
    const deitado = Math.abs(Math.sin(o.rot)) * (Math.abs(o.rot) > 0.9 ? 1 : 0), eixo = h * 0.5 - deitado * (h * 0.5 - Math.min(w, h) * 0.42);
    const carimbo = (x: number, y: number) => {
      const co = Math.cos(o.rot), si = Math.sin(o.rot);
      g.setTransform(co * o.sx, si * o.sx, -si * o.sy, co * o.sy, x + o.dx * k, y + 0.32 * k - (o.z + j.z) * k - eixo);
      g.drawImage(im, -w / 2, -h / 2, w, h);
    };
    if (o.fantasma && !this.calmo) for (let f = o.fantasma; f > 0; f--) { g.globalAlpha = 0.34 / f; const a = cam.p(j.x - j.vx * 0.055 * f, j.y - j.vy * 0.055 * f); carimbo(a.x, a.y); }
    g.globalAlpha = 1;
    carimbo(p.x, p.y);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const topo = p.y - (o.z + j.z) * k - (deitado ? Math.min(w, h) : h);
    if (j.acao === 'tonto') {
      for (let n = 0; n < 4; n++) { const a = this.t * 5 + (n * TAU) / 4; this.estrela(p.x + Math.cos(a) * 1.15 * k, topo - 0.1 * k + Math.sin(a) * 0.35 * k, 0.34 * k); }
    }
    if (j.acao === 'caido' && j.p > 0.1 && j.p < 0.5) this.estrela(p.x + 0.9 * k, topo - 0.3 * k, 0.3 * k);
    if (j.acao === 'lamenta') { g.fillStyle = '#7fc4ff'; g.beginPath(); g.ellipse(p.x + 0.85 * k, topo + 0.5 * k + ((this.t * 1.2 + i * 0.3) % 1) * 0.8 * k, 0.13 * k, 0.22 * k, 0, 0, TAU); g.fill(); }
    if (j.amarelo && !pessoas) { g.fillStyle = '#ffd34d'; g.strokeStyle = '#0f1420'; g.lineWidth = Math.max(0.8, 0.05 * k); g.beginPath(); g.roundRect(p.x + Math.min(w * 0.44, 0.95 * k), topo, 0.46 * k, 0.66 * k, 0.07 * k); g.fill(); g.stroke(); }
    if (pessoas) {
      // triângulo em cima de quem é controlado; os dos outros aparelhos, menores
      const minha = pessoas.some(x => op.meu.includes(x)), e = (minha ? 9 : 6) * this.m.S * (this.m.compacto ? 0.8 : 1), y = topo - 5 * this.m.S - Math.abs(Math.sin(this.t * 4)) * 3 * this.m.S;
      g.fillStyle = corPessoa(pessoas.find(x => op.meu.includes(x)) ?? pessoas[0]!); g.strokeStyle = '#0f1420'; g.lineWidth = 1.5 * this.m.S;
      g.beginPath(); g.moveTo(p.x - e, y - e * 1.25); g.lineTo(p.x + e, y - e * 1.25); g.lineTo(p.x, y); g.closePath(); g.stroke(); g.fill();
    }
  }
  private estrela(x: number, y: number, r: number) {
    const { g } = this;
    g.fillStyle = '#ffe14d'; g.strokeStyle = '#8a5a00'; g.lineWidth = Math.max(0.6, r * 0.14);
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath(); g.fill(); g.stroke();
  }

  // ---------- bola ----------
  private pintarBolha() {
    const [c, g] = tela(128, 128), d = g.createRadialGradient(46, 38, 6, 64, 64, 60);
    d.addColorStop(0, '#ffffffb0'); d.addColorStop(0.55, '#ffffff10'); d.addColorStop(0.86, '#bfe4ff38'); d.addColorStop(1, '#8fd0ffb0');
    g.fillStyle = d; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.strokeStyle = '#ff9b21'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke();
    g.strokeStyle = '#7a3c00'; g.lineWidth = 2; g.beginPath(); g.arc(64, 64, 62.5, 0, 7); g.stroke();
    g.strokeStyle = '#ffffffe0'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.arc(64, 64, 43, 3.5, 4.5); g.stroke();
    return c;
  }
  private sombraBola(q: QuadroFut) {
    const { g, cam } = this, b = q.bola, p = cam.p(b.x, b.y), r = RAIO_BOLA * p.k * (1 + Math.min(b.z, 8) * 0.05);
    g.fillStyle = `rgb(0 0 0/${lim(0.42 - b.z * 0.03, 0.16, 0.42)})`;
    g.beginPath(); g.ellipse(p.x, p.y, r, r * 0.55, 0, 0, TAU); g.fill();
    // bola no alto: alvo no chão embaixo dela, pra dar pra calcular onde cai
    if (b.z > 2) { g.strokeStyle = '#ffffffb0'; g.lineWidth = Math.max(1, 0.07 * p.k); g.beginPath(); g.ellipse(p.x, p.y, r * 1.5, r * 0.85, 0, 0, TAU); g.stroke(); }
  }
  private bola(q: QuadroFut, naMao: JogadorQ | null, dt: number) {
    const { g, cam } = this, b = q.bola, x = naMao ? naMao.x : b.x, y = naMao ? naMao.y : b.y, z = naMao ? ALTURA + 0.5 - 0.5 * naMao.p : b.z;
    const v = Math.hypot(b.vx, b.vy, b.vz), rs = this.rastro;
    if (v > 23 && dt > 0) { rs.unshift({ x, y, z }); if (rs.length > 9) rs.pop(); } else rs.pop();
    if (rs.length > 1) {
      g.lineCap = 'round';
      for (let i = rs.length - 1; i > 0; i--) {
        const a = cam.p(rs[i]!.x, rs[i]!.y, rs[i]!.z + RAIO_BOLA), c = cam.p(rs[i - 1]!.x, rs[i - 1]!.y, rs[i - 1]!.z + RAIO_BOLA), t = 1 - i / rs.length;
        g.strokeStyle = `rgb(255 ${190 + Math.round(t * 60)} ${90 + Math.round(t * 120)}/${0.1 + t * 0.5})`; g.lineWidth = RAIO_BOLA * 1.7 * a.k * (0.25 + t * 0.75);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke();
      }
      g.lineCap = 'butt';
    }
    this.giroBola += ((b.vx || (b.vy > 0 ? 1 : -1) * Math.abs(b.vy) * 0.6) / RAIO_BOLA) * dt * 0.55;
    const p = cam.p(x, y, z + RAIO_BOLA), r = RAIO_BOLA * p.k * 1.06;
    // rápida, estica na direção em que vai
    const puxa = this.calmo || naMao ? 0 : lim((v - 16) / 70, 0, 0.34), na = cam.p(x + b.vx * 0.02, y + b.vy * 0.02, z + RAIO_BOLA + b.vz * 0.02), dir = Math.atan2(na.y - p.y, na.x - p.x);
    const cd = Math.cos(dir), sd = Math.sin(dir), ex = 1 + puxa, ey = 1 - puxa * 0.45;
    const forma = (giro: number) => { g.setTransform(cd * ex, sd * ex, -sd * ey, cd * ey, p.x, p.y); g.rotate(giro - dir); };
    forma(0);
    g.fillStyle = '#eaf6ffb8'; g.beginPath(); g.arc(0, 0, r * 0.93, 0, TAU); g.fill();
    if (this.recheio) { const e = r * 0.9; forma(this.giroBola); g.drawImage(this.recheio, -e, -e, e * 2, e * 2); forma(0); }
    g.drawImage(this.bolha!, -r * 1.05, -r * 1.05, r * 2.1, r * 2.1);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---------- efeitos ----------
  private soltar(n: number, f: () => Partial<Grao> & { x: number; y: number }) {
    if (this.calmo) return;
    for (let i = 0; i < n && this.graos.length < 170; i++) this.graos.push({ z: 0.1, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4, vz: 2 + Math.random() * 4, t: 0, vida: 0.5, r: 0.16, cor: '#dff0c8', cai: 16, ...f() });
  }
  private lances(q: QuadroFut) {
    if (this.ultimoLance < 0) {
      // entrou no meio da partida: não repete o que já passou
      this.ultimoLance = q.k > 120 ? q.lances.at(-1)?.n ?? 0 : 0;
    }
    for (const l of q.lances) {
      if (l.n <= this.ultimoLance) continue;
      this.ultimoLance = l.n;
      this.hud.anunciar(l, this.t, this.m.S);
      this.pancada(q, l);
      const fala = noLance(l.tipo);
      if (fala) this.falar(fala, l.x, l.y);
      if (l.tipo === 'gol' || l.tipo === 'golcontra') {
        const { L } = this.c.campo;
        this.rede = { lado: q.bola.x > L / 2 ? 1 : 0, y: q.bola.y, z: q.bola.z, v: 1.5 };
        const autor = l.tipo === 'gol' ? this.corpos[l.j] : undefined, quem = this.escalado(l.j), de = this.escalado(l.outro);
        if (autor && quem) this.destaque.mostrar(() => autor.fig, quem.nome, de ? `Passe de ${de.nome}` : '', l.time);
        if (!this.calmo) { this.cam.tremer(9 * this.m.S); this.festa.fumar(l.time, q.bola.x > L / 2); this.festa.flash(34); }
        const cores = [CORES_TIME[l.time], '#ffffff', '#ffd34d'], cx = q.bola.x > L / 2 ? L - 5 : 5;
        this.soltar(90, () => ({ x: cx + (Math.random() - 0.5) * 22, y: Math.random() * this.c.campo.P, z: 9 + Math.random() * 9, vz: Math.random() * 2, vida: 2.6 + Math.random(), r: 0.18, cor: cores[Math.floor(Math.random() * 3)]!, cai: 2.6 }));
      }
      if (l.tipo === 'trave' && !this.calmo) this.cam.tremer(6 * this.m.S);
      if (l.tipo === 'falta' || l.tipo === 'desarme') this.soltar(10, () => ({ x: l.x, y: l.y, cor: '#e9dcc0', r: 0.22 }));
    }
  }
  private escalado(i: number): Escalado | undefined { return i < 0 ? undefined : i < this.n0 ? this.c.times[0][i] : this.c.times[1][i - this.n0]; }
  /** O peso de cada batida: imagem parada um instante, câmera jogada na direção da bola e um anel no chão. */
  private pancada(q: QuadroFut, l: Lance) {
    if (l.tipo === 'inicio') this.destaque.esconder();
    if (this.calmo) return;
    const b = q.bola, v = Math.hypot(b.vx, b.vy), f = lim((v - 18) / 24, 0, 1);
    this.gelo = Math.max(this.gelo, CONGELA[l.tipo] ?? 0);
    if (l.tipo === 'chute' && f > 0) {
      this.aneis.push({ x: l.x, y: l.y, z: b.z, t: 0, r: 1.4 + f * 1.8 });
      this.cam.tranco((b.vx / v) * (0.25 + f * 0.5), (-b.vy / v) * 0.008 * f);
      this.soltar(4 + Math.round(f * 6), () => ({ x: l.x, y: l.y, vx: b.vx * 0.12 + (Math.random() - 0.5) * 4, vy: b.vy * 0.12 + (Math.random() - 0.5) * 3, cor: this.c.campo.cenario === 'quadra' ? '#d8cdbb' : '#bfe88e', r: 0.14 }));
      if (f > 0.4) this.festa.flash(5);
    } else if (l.tipo === 'gol' || l.tipo === 'golcontra') this.cam.tranco(b.x > this.c.campo.L / 2 ? 1 : -1, 0);
    else if (l.tipo === 'trave' || l.tipo === 'defesa') { this.aneis.push({ x: l.x, y: l.y, z: b.z, t: 0, r: 2.4 }); this.cam.tranco(b.x > this.c.campo.L / 2 ? 0.6 : -0.6, 0); this.festa.flash(9); }
    else if (l.tipo === 'penalti') this.festa.flash(12);
    if (this.aneis.length > 8) this.aneis.shift();
  }
  private desenharAneis(dt: number) {
    const { g, cam } = this;
    for (let i = this.aneis.length - 1; i >= 0; i--) {
      const a = this.aneis[i]!, u = (a.t += dt) / 0.34;
      if (u >= 1) { this.aneis.splice(i, 1); continue; }
      const p = cam.p(a.x, a.y, a.z), r = a.r * (0.35 + 0.65 * solta(u)) * p.k;
      g.globalAlpha = (1 - u) * 0.8; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, 0.24 * (1 - u) * p.k);
      g.beginPath(); g.ellipse(p.x, p.y, r, r * 0.6, 0, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
  }
  private falar(s: string, x: number, y: number) {
    const S = this.m.S, t = this.m.compacto ? 17 : 24, [, md] = tela(2, 2);
    md.font = `700 ${t}px ${FONTE}`;
    const w = md.measureText(s).width + 20, [c, g] = tela(w * S, t * 1.6 * S);
    g.scale(S, S); g.font = `700 ${t}px ${FONTE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = '#0f1420'; g.lineWidth = 6; g.strokeText(s, w / 2, t * 0.82); g.fillStyle = '#ffe14d'; g.fillText(s, w / 2, t * 0.82);
    this.falas.push({ x, y, c, t: 0 });
    if (this.falas.length > 4) this.falas.shift();
  }
  private desenharFalas(dt: number) {
    for (let i = this.falas.length - 1; i >= 0; i--) {
      const f = this.falas[i]!;
      f.t += dt;
      if (f.t > 1.2) { this.falas.splice(i, 1); continue; }
      const p = this.cam.p(f.x, f.y, ALTURA + 1.2 + f.t * 1.4), e = Math.min(1, 0.5 + f.t * 4);
      this.g.globalAlpha = Math.min(1, (1.2 - f.t) * 4);
      this.g.drawImage(f.c, p.x - (f.c.width * e) / 2, p.y - f.c.height * e, f.c.width * e, f.c.height * e);
    }
    this.g.globalAlpha = 1;
  }
  /** Passos da corrida, poeira do carrinho e queda dos grãos. */
  private mover(q: QuadroFut, dt: number) {
    const grama = this.c.campo.cenario === 'quadra' ? '#d8cdbb' : '#c9f0a0';
    this.rede.v = Math.max(0, this.rede.v - dt * 1.1);
    q.j.forEach((j, i) => {
      const c = this.corpos[i]!, v = Math.hypot(j.vx, j.vy);
      c.passo += dt * (5 + Math.min(v, 14) * 0.85);
      if (j.expulso || !dt) return;
      if (j.acao === 'carrinho' && v > 3) this.soltar(2, () => ({ x: j.x + (Math.random() - 0.5) * 1.6, y: j.y + (Math.random() - 0.5), vx: -j.vx * 0.15 + (Math.random() - 0.5) * 3, cor: grama, r: 0.15 }));
      else if (v > 11.5 && Math.random() < dt * 9) this.soltar(1, () => ({ x: j.x, y: j.y, vx: -j.vx * 0.1, vz: 1.2, cor: grama, r: 0.17, vida: 0.35 }));
      if (j.acao !== c.antes) {
        if (j.acao === 'caido' || j.acao === 'salto') this.soltar(7, () => ({ x: j.x, y: j.y, cor: grama }));
        c.antes = j.acao;
      }
    });
    for (let i = this.graos.length - 1; i >= 0; i--) {
      const p = this.graos[i]!;
      p.t += dt;
      if (p.t > p.vida) { this.graos[i] = this.graos.at(-1)!; this.graos.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= p.cai * dt;
      if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; }
    }
  }
  private desenharGraos() {
    const { g, cam } = this;
    for (const p of this.graos) {
      const q = cam.p(p.x, p.y, p.z), r = p.r * q.k;
      g.fillStyle = p.cor; g.globalAlpha = Math.min(1, (p.vida - p.t) * 4);
      g.fillRect(q.x - r, q.y - r * Math.abs(Math.cos(p.t * 7 + p.r * 40)), r * 2, r * 2 * Math.max(0.3, Math.abs(Math.cos(p.t * 7 + p.r * 40))));
    }
    g.globalAlpha = 1;
  }
}
