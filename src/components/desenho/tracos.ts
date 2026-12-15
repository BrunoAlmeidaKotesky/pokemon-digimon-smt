// Peças do quadro que dependem do Fabric (só carregam junto com o motor, por import() dinâmico): o objeto de traço
// (TracoQuadro, guarda os pontos e se desenha com pinceis.ts), o pincel que desenha a prévia ao vivo (PincelQuadro) e o
// recorte de cada objeto na folha / na área do jogador.
import { BaseBrush, FabricObject, classRegistry, type Canvas, type FabricObjectProps, type TBrushEventData, type TPointerEvent, type Point } from 'fabric';
import { alfaProprio, geometria, larguraEfetiva, misturaDoPincel, pintar, type DadosTraco, type Geometria, type TipoPincel } from './pinceis';
import { LADO, type Retangulo } from './pincel';

declare module 'fabric' {
  interface FabricObject {
    /** id estável do objeto (autor:sessão:contador) */
    id?: string;
    /** posição na pilha, igual em todos os aparelhos (maior = mais na frente) */
    ordem?: number;
    /** retângulo da folha (em unidades internas) fora do qual o objeto não aparece: a área do autor */
    recorte?: Retangulo;
    /** cor do balde (a imagem não diz a cor) */
    tinta?: string;
    /** a borracha do @erase2d/fabric só apaga quem tem isto */
    erasable?: boolean | 'deep';
  }
}

/** Propriedades extras que vão no JSON de todo objeto. */
export const PROPS_EXTRAS = ['id', 'ordem', 'recorte', 'tinta'];

const CAMPOS_TRACO = ['pincel', 'cor', 'tamanho', 'semente', 'pressao', 'pontos'];

export interface PropsTraco {
  pincel: TipoPincel;
  cor: string;
  tamanho: number;
  semente: number;
  pressao: boolean;
  /** x, y relativos ao centro do objeto, e a pressão */
  pontos: number[];
}

/** Um traço de pincel: só os pontos e o tipo; a tinta sai de pinceis.ts, igual em todo aparelho. */
export class TracoQuadro extends FabricObject {
  static override type = 'TracoQuadro';
  static override cacheProperties = [...FabricObject.cacheProperties, ...CAMPOS_TRACO];
  static override customProperties = [...CAMPOS_TRACO];

  declare pincel: TipoPincel;
  declare cor: string;
  declare tamanho: number;
  declare semente: number;
  declare pressao: boolean;
  declare pontos: number[];
  private geo: Geometria | null = null;

  constructor(opcoes?: Partial<FabricObjectProps> & Partial<PropsTraco>) {
    super(opcoes);
  }

  dados(): DadosTraco {
    return { pincel: this.pincel, cor: this.cor, tamanho: this.tamanho, semente: this.semente, pressao: !!this.pressao, pontos: this.pontos ?? [] };
  }

  override _set(chave: string, valor: unknown): this {
    if (CAMPOS_TRACO.includes(chave)) this.geo = null;
    return super._set(chave, valor);
  }

  override _render(ctx: CanvasRenderingContext2D): void {
    const d = this.dados();
    if (!d.pontos.length) return;
    this.geo ??= geometria(d, true);
    ctx.save();
    ctx.globalAlpha *= alfaProprio(d.pincel);
    pintar(ctx, d, this.geo);
    ctx.restore();
  }
}
classRegistry.setClass(TracoQuadro);

const FOLHA: Retangulo = { x: 0, y: 0, w: LADO, h: LADO };
let recorteInstalado = false;

/**
 * Faz todo objeto de primeiro nível (ou dentro da seleção múltipla) se desenhar recortado: na folha e, se tiver, no
 * `recorte` (a área do autor). Vale pra tela, exportação, balde, clique por pixel e a prévia da borracha, porque todos
 * passam por `render` com o contexto no plano da folha.
 */
export function instalarRecorte(): void {
  if (recorteInstalado) return;
  recorteInstalado = true;
  const original = FabricObject.prototype.render;
  FabricObject.prototype.render = function (this: FabricObject, ctx: CanvasRenderingContext2D) {
    const g = this.group;
    if (g && g.type !== 'activeselection') {
      original.call(this, ctx);
      return;
    }
    const r = this.recorte ?? FOLHA;
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    original.call(this, ctx);
    ctx.restore();
  };
}

export interface OpcoesPincel {
  /** ponto da folha de um evento (pros eventos agrupados, que o Fabric não converte) */
  pontoDaCena(e: PointerEvent): { x: number; y: number };
  /** onde a prévia pode pintar (folha ou área do jogador) */
  limite(): Retangulo;
  podeComecar(): boolean;
  /** traço solto, com os pontos no plano da folha */
  terminar(d: DadosTraco): void;
}

const ehCaneta = (e: TPointerEvent | PointerEvent): boolean => typeof PointerEvent !== 'undefined' && e instanceof PointerEvent && e.pointerType === 'pen';
const pressaoDe = (e: TPointerEvent | PointerEvent): number => (ehCaneta(e) && e instanceof PointerEvent ? e.pressure || 0.5 : 0.5);

/**
 * Pincel livre do quadro: junta os pontos (com os eventos agrupados do navegador, pra ficar liso), desenha a prévia na
 * camada de cima do Fabric com a mesma função do objeto final e, ao soltar, entrega os dados pro motor criar o
 * TracoQuadro. A transparência e a mistura da prévia vão no CSS da camada (fica igual ao resultado, sem acumular).
 */
export class PincelQuadro extends BaseBrush {
  tipo: TipoPincel = 'caneta';
  tamanho = 8;
  opacidade = 1;
  private pontos: number[] = [];
  private ativo = false;
  private pressaoReal = false;
  private semente = 1;
  private quadro = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private ultimoMov = 0;
  private readonly op: OpcoesPincel;

  constructor(canvas: Canvas, op: OpcoesPincel) {
    super(canvas);
    this.op = op;
  }

  get desenhando(): boolean {
    return this.ativo;
  }

  onMouseDown(ponto: Point, { e }: TBrushEventData): void {
    if (this.ativo || !this.op.podeComecar()) return;
    this.ativo = true;
    this.pontos = [];
    this.semente = (Math.random() * 2 ** 31) >>> 0;
    this.pressaoReal = ehCaneta(e);
    this.adicionar(ponto.x, ponto.y, pressaoDe(e), true);
    const el = this.canvas.upperCanvasEl;
    el.style.opacity = String(Math.max(0.02, this.opacidade * alfaProprio(this.tipo)));
    el.style.mixBlendMode = misturaDoPincel(this.tipo) === 'multiply' ? 'multiply' : '';
    if (this.tipo === 'spray') {
      // spray parado continua borrifando
      this.ultimoMov = performance.now();
      this.timer = setInterval(() => {
        if (!this.ativo || performance.now() - this.ultimoMov < 40) return;
        const n = this.pontos.length;
        if (n >= 3) this.pontos.push(this.pontos[n - 3]!, this.pontos[n - 2]!, this.pontos[n - 1]!);
        this.agendar();
      }, 45);
    }
    this.agendar();
  }

  onMouseMove(ponto: Point, { e }: TBrushEventData): void {
    if (!this.ativo) return;
    const juntos = this.tipo !== 'spray' && typeof PointerEvent !== 'undefined' && e instanceof PointerEvent && typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    if (juntos.length) {
      for (const ev of juntos) {
        const p = this.op.pontoDaCena(ev);
        this.adicionar(p.x, p.y, pressaoDe(ev), false);
      }
    } else this.adicionar(ponto.x, ponto.y, pressaoDe(e), false);
    this.ultimoMov = performance.now();
    this.agendar();
  }

  onMouseUp(): boolean {
    if (this.ativo) this.encerrar(true);
    return false;
  }

  /** Termina o traço: `manter` entrega pro motor; senão descarta (gesto de dois dedos, nova rodada). */
  encerrar(manter: boolean): void {
    if (!this.ativo) return;
    this.ativo = false;
    clearInterval(this.timer);
    this.timer = undefined;
    cancelAnimationFrame(this.quadro);
    this.quadro = 0;
    const d = this.dados();
    if (manter && d.pontos.length >= 3) this.op.terminar(d);
    this.canvas.clearContext(this.canvas.contextTop);
    const el = this.canvas.upperCanvasEl;
    el.style.opacity = '';
    el.style.mixBlendMode = '';
    this.pontos = [];
  }

  /** Largura da mira do cursor, em unidades da folha. */
  larguraMira(): number {
    return larguraEfetiva(this.tipo, this.tamanho);
  }

  private dados(): DadosTraco {
    return { pincel: this.tipo, cor: this.color, tamanho: this.tamanho, semente: this.semente, pressao: this.pressaoReal, pontos: this.pontos };
  }

  private adicionar(x: number, y: number, p: number, primeiro: boolean): void {
    const n = this.pontos.length;
    if (!primeiro && n >= 3) {
      // menos de ~0,75 px de tela desde o último ponto: não acrescenta nada
      const min = 0.75 / (this.canvas.getZoom() || 1);
      if (Math.abs(this.pontos[n - 3]! - x) < min && Math.abs(this.pontos[n - 2]! - y) < min) return;
    }
    this.pontos.push(x, y, p);
  }

  private agendar(): void {
    if (!this.quadro) this.quadro = requestAnimationFrame(() => {
      this.quadro = 0;
      if (this.ativo) this._render();
    });
  }

  _render(): void {
    const ctx = this.canvas.contextTop;
    this.canvas.clearContext(ctx);
    if (!this.ativo || !this.pontos.length) return;
    this._saveAndTransform(ctx);
    const l = this.op.limite();
    ctx.beginPath();
    ctx.rect(l.x, l.y, l.w, l.h);
    ctx.clip();
    const d = this.dados();
    pintar(ctx, d, geometria(d, false));
    ctx.restore();
  }
}
