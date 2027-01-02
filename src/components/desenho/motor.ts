// Motor do quadro de desenho, em cima do Fabric.js: ferramentas, pincéis, borracha (@erase2d/fabric), balde, formas,
// texto, seleção, área de transferência interna, zoom e arraste (roda, pinça, espaço, botão do meio), desfazer/refazer
// e as operações pra transmitir ao vivo. Sem React: o Quadro.tsx carrega este módulo com import() dinâmico (o Fabric é
// grande e só chega quando alguém abre um quadro) e conversa com ele pelos métodos e callbacks.
import { ActiveSelection, Canvas, Ellipse, FabricImage, FabricObject, IText, Path, Point, Rect, Triangle, util, type ModifiedEvent, type TPointerEventInfo } from 'fabric';
import { EraserBrush, type ErasingEvent } from '@erase2d/fabric';
import { PROPS_EXTRAS, PincelQuadro, TracoQuadro, instalarRecorte } from './tracos';
import { folga, misturaDoPincel, type DadosTraco, type TipoPincel } from './pinceis';
import { carregarFundo, lugarDoFundo, pintarFundo, type ImagemFundo } from './fundo';
import { LADO, PAPEL, camadaDoBalde, exportarImagem, paraHex, paraRgb, quaseBranca, temPixel, temTinta, type Retangulo } from './pincel';
import type { AreaQuadro, DivisaoQuadro, EstadoMotor, Ferramenta, OpQuadro, Preenchimento, TipoForma } from './tipos';

type Json = Record<string, unknown>;

/** Um objeto antes e depois de uma ação (null = não existia / deixou de existir). */
interface Mudanca {
  id: string;
  antes: Json | null;
  depois: Json | null;
}
interface Acao {
  mudancas: Mudanca[];
  /** "limpar tudo" sem área: vai pela rede como { t: 'limpar' } */
  limpou?: boolean;
}

type Gesto =
  | { tipo: 'arraste'; id: number; x: number; y: number }
  | { tipo: 'pinca'; a: number; b: number; dist: number; mx: number; my: number; zoom: number; tx: number; ty: number }
  /** a pinça acabou mas ainda tem dedo na tela: ignora até soltar todos */
  | { tipo: 'resto' };

export interface OpcoesMotor {
  autor: string;
  area: AreaQuadro | null;
  divisoes: DivisaoQuadro[];
  somenteVer: boolean;
  /** imagem embaixo do desenho (null = ainda não chegou); undefined = quadro comum, só o papel */
  fundo?: string | null;
  aoMudar(): void;
  aoOperar(op: OpQuadro): void;
  aoEstado(e: EstadoMotor): void;
  /** conta-gotas pegou uma cor; `fim` = soltou o dedo/botão */
  aoPegarCor(cor: string, fim: boolean): void;
  /** o motor pediu outra ferramenta (Ctrl+A vai pra seleção) */
  aoFerramenta(f: Ferramenta): void;
  /** a imagem do fundo não carregou nem sem CORS */
  aoFalharFundo(): void;
  /** recado curto pra quem desenha (ferramenta que não deu pra usar ali) */
  aoAvisar(texto: string): void;
}

const MAX_HISTORICO = 200;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 8;
/** sobra (px de tela) além da borda da folha ao arrastar a vista ampliada */
const MARGEM_VISTA = 24;
const FONTE = 'Arial, Helvetica, sans-serif';
/** o balde trabalha com a folha em 2× pra borda não serrilhar no zoom */
const ESCALA_BALDE = 2;
/** tipos de objeto aceitos de fora (aplicar) */
const TIPOS_OK = new Set(['tracoquadro', 'rect', 'ellipse', 'triangle', 'line', 'path', 'itext', 'text', 'textbox', 'image', 'clipping', 'group', 'circle', 'polygon', 'polyline']);
const AZUL = 'rgba(41,121,255,.95)';
const AVISO_BALDE = 'Nesta imagem, o balde só pinta dentro de um contorno fechado.';
const AVISO_COR = 'Esta imagem não deixa ler a cor: pegue de um traço ou da paleta.';

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const dentro = (p: { x: number; y: number }, r: Retangulo) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;
const cruza = (a: Retangulo, b: Retangulo) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const arred = (v: number, casas: number) => Math.round(v * 10 ** casas) / 10 ** casas;
/** espessura → tamanho da letra do texto */
export const tamanhoFonte = (t: number) => Math.round(limitar(12 + t * 1.6, 12, 160));

/**
 * JSON de outro jogador é aceitável? Objeto de um tipo conhecido e imagem só de data URL, em qualquer nível (nada de
 * buscar URL de fora, nem em padrão de preenchimento). Profundidade limitada.
 */
function seguro(v: unknown, prof = 0): boolean {
  if (prof > 12) return false;
  if (Array.isArray(v)) return v.every(x => typeof x !== 'object' || x === null || seguro(x, prof + 1));
  if (!v || typeof v !== 'object') return true;
  for (const [k, x] of Object.entries(v)) {
    if ((k === 'src' || k === 'source') && typeof x === 'string' && !x.startsWith('data:image/')) return false;
    if ((k === 'src' || k === 'source') && typeof x === 'object' && x !== null) return false;
    if (k === 'type' && prof === 0 && (typeof x !== 'string' || !TIPOS_OK.has(x.toLowerCase()))) return false;
    if (typeof x === 'object' && x !== null && !seguro(x, prof + 1)) return false;
  }
  return true;
}

let fabricPreparado = false;
function prepararFabric(): void {
  if (fabricPreparado) return;
  fabricPreparado = true;
  instalarRecorte();
  // no array da classe base (o toObject de todas as classes junta este com o da própria classe)
  for (const p of PROPS_EXTRAS) if (!FabricObject.customProperties.includes(p)) FabricObject.customProperties.push(p);
  // O campo escondido do texto (onde o teclado digita) fica dentro do quadro (.qd-tela, via hiddenTextareaContainer),
  // mas o Fabric calcula a posição dele na página: soma a do canvas. Dentro do quadro, isso joga o campo pra longe da
  // folha, e o foco rola o .qd-tela pra mostrar o campo (a folha escorrega e, no celular, some). Com contêiner, a
  // posição fica relativa ao canvas, que ocupa o contêiner inteiro: o campo fica no cursor do texto, dentro da folha.
  const calcular = IText.prototype._calcTextareaPosition;
  IText.prototype._calcTextareaPosition = function (this: IText) {
    const pos = calcular.call(this);
    const c = this.canvas;
    if (!this.hiddenTextareaContainer || !c) return pos;
    return { ...pos, left: `${parseFloat(pos.left) - c._offset.left}px`, top: `${parseFloat(pos.top) - c._offset.top}px` };
  };
}

/** Canvas do Fabric com a folha branca só no quadrado da folha (fora dela aparece a mesa, o fundo do CSS). */
class Tela extends Canvas {
  /** desenho por cima de uma imagem: nada de papel aqui (ele e a imagem ficam no canvas de trás) */
  transparente = false;
  override _renderBackground(ctx: CanvasRenderingContext2D): void {
    if (this.transparente) return;
    const v = this.viewportTransform;
    ctx.save();
    ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
    ctx.fillStyle = PAPEL;
    ctx.fillRect(0, 0, LADO, LADO);
    ctx.restore();
  }
  estaDesenhando(): boolean {
    return this._isCurrentlyDrawing;
  }
  pararDesenho(): void {
    this._isCurrentlyDrawing = false;
  }
}

function cursorCirculo(diametro: number, tracejado: boolean): string {
  if (diametro > 120) return 'crosshair';
  const r = Math.max(2, diametro / 2);
  const lado = Math.ceil(r * 2 + 6);
  const c = lado / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}">` +
    `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#fff" stroke-width="3" opacity=".85"/>` +
    `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#000" stroke-width="1.2"${tracejado ? ' stroke-dasharray="3 2"' : ''}/>` +
    `<path d="M${c - 1} ${c}h2M${c} ${c - 1}v2" stroke="#000" stroke-width="1"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(c)} ${Math.round(c)}, crosshair`;
}

export class Motor {
  private readonly canvas: Tela;
  private readonly host: HTMLElement;
  private readonly elCanvas: HTMLCanvasElement;
  private readonly sobre: HTMLCanvasElement;
  /** atrás do Fabric: o papel e a imagem do fundo (só existe com fundo) */
  private tras: HTMLCanvasElement | null = null;
  private trasVelho = false;
  private urlFundo: string | null | undefined = undefined;
  private fundo: ImagemFundo | null = null;
  private readonly pincel: PincelQuadro;
  private readonly borracha: EraserBrush;
  private readonly op: OpcoesMotor;
  private readonly prefixos = new Set<string>();
  private autor: string;
  private readonly sessao = Math.random().toString(36).slice(2, 6);
  private contador = 0;

  private area: Retangulo | null = null;
  private divisoes: DivisaoQuadro[] = [];
  private somenteVer: boolean;
  private travado = false;
  private ferramenta: Ferramenta = 'pincel';
  private forma: TipoForma = 'retangulo';
  private preenchimento: Preenchimento = 'contorno';
  private cor = '#000000';
  private cor2 = '#ffffff';
  private tamanho = 8;
  private opacidade = 1;
  private espaco = false;

  private readonly objetos = new Map<string, FabricObject>();
  /** último JSON confirmado de cada objeto do próprio jogador (o "antes" das próximas mudanças) */
  private readonly estados = new Map<string, Json>();
  private feitas: Acao[] = [];
  private desfeitas: Acao[] = [];
  private copia: Json[] = [];
  private colagens = 0;
  private maiorOrdem = 0;
  private versao = 0;
  private cacheVazio = { versao: -1, valor: true };
  private fila: Promise<void> = Promise.resolve();
  private geracao = 0;
  /** texto recém-criado que ainda não foi confirmado */
  private provisorios = new WeakSet<FabricObject>();
  /** texto esvaziado, que sai do quadro logo depois do evento do Fabric */
  private descartados = new WeakSet<FabricObject>();
  /** mudança contínua na seleção (cor, opacidade, setas): confirma quando para de mexer */
  private pendenteSel: { antes: Map<string, Json>; timer: ReturnType<typeof setTimeout> } | null = null;

  private lado: number;
  private zoom = 1;
  private tx = 0;
  private ty = 0;

  private readonly toques = new Map<number, { x: number; y: number }>();
  private gesto: Gesto | null = null;
  /** dedo que o Fabric está tratando (pra cancelar se virar pinça) */
  private toqueFabric: number | null = null;
  /** durante o cancelamento de um gesto: o que terminar agora é descartado */
  private descartar = false;
  private readonly sinteticos = new WeakSet<Event>();

  private baixou = false;
  private formaInicio: Point | null = null;
  private formaObj: FabricObject | null = null;
  private pegando = false;
  private saiuDoTexto = false;
  private textoAtivo: IText | null = null;
  private ultimoEstado = '';
  private destruido = false;
  /** 1 px pra onde o conta-gotas copia o pixel (lido sempre daqui, sem pedir leituras repetidas ao canvas do Fabric) */
  private amostraCor: CanvasRenderingContext2D | null = null;

  constructor(host: HTMLElement, lado: number, op: OpcoesMotor) {
    prepararFabric();
    this.host = host;
    this.op = op;
    this.autor = op.autor;
    this.prefixos.add(op.autor + ':');
    this.somenteVer = op.somenteVer;
    this.lado = Math.max(40, Math.round(lado));

    const el = document.createElement('canvas');
    this.elCanvas = el;
    host.appendChild(el);
    this.canvas = new Tela(el, {
      width: this.lado,
      height: this.lado,
      preserveObjectStacking: true,
      renderOnAddRemove: false,
      stopContextMenu: true,
      selection: false,
      skipTargetFind: true,
      targetFindTolerance: 6,
      selectionColor: 'rgba(41,121,255,.08)',
      selectionBorderColor: AZUL,
      selectionLineWidth: 1,
      enableRetinaScaling: true,
    });
    this.sobre = document.createElement('canvas');
    this.sobre.className = 'qd-sobre';
    this.sobre.setAttribute('aria-hidden', 'true');
    host.appendChild(this.sobre);

    this.pincel = new PincelQuadro(this.canvas, {
      pontoDaCena: e => this.pontoDaCena(e.clientX, e.clientY),
      limite: () => this.area ?? { x: 0, y: 0, w: LADO, h: LADO },
      podeComecar: () => !this.bloqueado() && !this.gesto,
      terminar: d => this.criarTraco(d),
    });
    this.borracha = new EraserBrush(this.canvas);
    this.borracha.on('start', e => {
      if (this.bloqueado() || this.gesto) e.preventDefault();
    });
    this.borracha.on('end', e => this.aoApagar(e));

    const c = this.canvas;
    c.on('mouse:down:before', () => {
      // clique com o texto em edição: o Fabric só sai da edição (não cria outro texto nesse clique)
      if (this.ferramenta === 'texto' && this.textoAtivo?.isEditing && !this.bloqueado()) this.saiuDoTexto = true;
    });
    c.on('mouse:down', o => this.aoBaixar(o));
    c.on('mouse:move', o => this.aoMover(o));
    c.on('mouse:up', o => this.aoSoltar(o));
    c.on('object:modified', o => this.aoModificar(o));
    c.on('selection:created', () => this.emitirEstado());
    c.on('selection:updated', () => this.emitirEstado());
    c.on('selection:cleared', () => this.emitirEstado());
    c.on('text:editing:entered', o => {
      this.textoAtivo = o.target;
      this.emitirEstado();
    });
    c.on('text:editing:exited', o => this.aoSairDoTexto(o.target));
    // digitando: o texto em edição já conta (vazio(), o botão de enviar e o envio no fim do tempo)
    c.on('text:changed', () => {
      this.versao++;
      this.op.aoMudar();
    });
    c.on('after:render', o => {
      if (o.ctx !== c.getContext()) return;
      if (this.trasVelho) this.desenharTras();
      this.desenharSobre();
    });

    host.addEventListener('pointerdown', this.aoApertarCaptura, true);
    window.addEventListener('pointermove', this.aoMoverJanela, true);
    window.addEventListener('pointerup', this.aoSoltarJanela, true);
    window.addEventListener('pointercancel', this.aoSoltarJanela, true);
    host.addEventListener('wheel', this.aoRodar, { passive: false });
    for (const tipo of ['paste', 'drop', 'dragover']) host.addEventListener(tipo, this.bloquearDeFora, true);

    this.dimensionarSobre();
    this.divisoes = op.divisoes;
    this.area = this.converterArea(op.area);
    this.ajustar();
    this.aplicarModo();
    this.definirFundo(op.fundo);
  }

  // ---------- configuração (vinda da interface) ----------

  definirAutor(autor: string): void {
    if (!autor || autor === this.autor) return;
    this.autor = autor;
    this.prefixos.add(autor + ':');
  }

  definirArea(a: AreaQuadro | null): void {
    const nova = this.converterArea(a);
    if (igual(nova, this.area)) return;
    this.area = nova;
    this.ajustar();
  }

  /**
   * Imagem embaixo do desenho; os traços ficam como estão. null: ainda sem imagem, mas já no modo de camada (a
   * exportação sai transparente); undefined: quadro comum.
   */
  definirFundo(url: string | null | undefined): void {
    if (url === this.urlFundo || this.destruido) return;
    this.urlFundo = url;
    this.fundo = null;
    const camada = url !== undefined;
    this.canvas.transparente = camada;
    this.host.toggleAttribute('data-fundo', camada);
    if (camada && !this.tras) {
      this.tras = document.createElement('canvas');
      this.tras.className = 'qd-tras';
      this.tras.setAttribute('aria-hidden', 'true');
      this.host.prepend(this.tras);
    } else if (!camada) {
      this.tras?.remove();
      this.tras = null;
    }
    this.dimensionarTras();
    this.versao++;
    this.canvas.requestRenderAll();
    if (!url) return;
    void carregarFundo(url).then(f => {
      if (this.destruido || this.urlFundo !== url) return;
      if (!f) {
        this.op.aoFalharFundo();
        return;
      }
      this.fundo = f;
      this.desenharTras();
    });
  }

  private converterArea(a: AreaQuadro | null): Retangulo | null {
    if (!a) return null;
    const r = { x: limitar(a.x, 0, 1) * LADO, y: limitar(a.y, 0, 1) * LADO, w: limitar(a.w, 0, 1) * LADO, h: limitar(a.h, 0, 1) * LADO };
    return r.w > 1 && r.h > 1 ? r : null;
  }

  definirDivisoes(d: DivisaoQuadro[]): void {
    if (igual(d, this.divisoes)) return;
    this.divisoes = d;
    this.desenharSobre();
  }

  definirSomenteVer(v: boolean): void {
    if (v === this.somenteVer) return;
    // termina antes de travar: o que já foi riscado fica
    if (v) this.finalizarTudo();
    this.somenteVer = v;
    this.aplicarModo();
  }

  travar(v: boolean): void {
    if (v === this.travado) return;
    if (v) this.finalizarTudo();
    this.travado = v;
    this.aplicarModo();
  }

  definirFerramenta(f: Ferramenta): void {
    if (f === this.ferramenta) return;
    this.sairDoTexto();
    this.cancelarForma();
    this.ferramenta = f;
    this.aplicarModo();
  }

  definirPincel(p: TipoPincel): void {
    this.pincel.tipo = p;
    this.atualizarCursor();
  }

  definirForma(f: TipoForma): void {
    this.forma = f;
  }

  definirPreenchimento(p: Preenchimento): void {
    this.preenchimento = p;
  }

  definirCores(cor: string, cor2: string): void {
    const mudou = cor !== this.cor;
    this.cor = cor;
    this.cor2 = cor2;
    this.pincel.color = cor;
    if (mudou && this.ferramenta === 'selecao') this.mexerNaSelecao(o => this.pintarObjeto(o, cor));
    if (mudou && this.textoAtivo?.isEditing) {
      this.textoAtivo.set({ fill: cor, cursorColor: cor });
      this.canvas.requestRenderAll();
    }
  }

  definirTamanho(t: number): void {
    this.tamanho = t;
    this.pincel.tamanho = t;
    this.borracha.width = t;
    this.atualizarCursor();
  }

  definirOpacidade(o: number): void {
    const mudou = o !== this.opacidade;
    this.opacidade = o;
    this.pincel.opacidade = o;
    if (mudou && this.ferramenta === 'selecao') this.mexerNaSelecao(x => x.set('opacity', o));
  }

  definirEspaco(v: boolean): void {
    if (v === this.espaco) return;
    this.espaco = v;
    this.host.toggleAttribute('data-espaco', v);
  }

  redimensionar(lado: number): void {
    lado = Math.round(lado);
    if (lado < 40 || lado === this.lado || this.destruido) return;
    const k = lado / this.lado;
    this.lado = lado;
    this.canvas.setDimensions({ width: lado, height: lado });
    // o efeito da borracha tem um canvas do tamanho da tela
    const r = this.canvas.getRetinaScaling();
    const ef = this.borracha.effectContext;
    ef.canvas.width = lado * r;
    ef.canvas.height = lado * r;
    ef.setTransform(r, 0, 0, r, 0, 0);
    this.dimensionarSobre();
    this.dimensionarTras();
    this.tx *= k;
    this.ty *= k;
    this.aplicarVista();
  }

  destruir(): void {
    if (this.destruido) return;
    this.destruido = true;
    this.geracao++;
    clearTimeout(this.pendenteSel?.timer);
    this.host.removeEventListener('pointerdown', this.aoApertarCaptura, true);
    window.removeEventListener('pointermove', this.aoMoverJanela, true);
    window.removeEventListener('pointerup', this.aoSoltarJanela, true);
    window.removeEventListener('pointercancel', this.aoSoltarJanela, true);
    this.host.removeEventListener('wheel', this.aoRodar);
    for (const tipo of ['paste', 'drop', 'dragover']) this.host.removeEventListener(tipo, this.bloquearDeFora, true);
    this.pincel.encerrar(false);
    this.borracha.dispose();
    // o dispose devolve o <canvas> original no lugar da moldura do Fabric (na hora); aí sai tudo que é deste motor
    void this.canvas.dispose().catch(() => undefined);
    this.elCanvas.remove();
    this.sobre.remove();
    this.tras?.remove();
  }

  // ---------- API do handle ----------

  /** A imagem de um pedaço da folha (webp, ou png onde não há), com `largura` pixels, depois de tudo o que foi aplicado; '' se está em branco. */
  async retrato(area: AreaQuadro, largura: number): Promise<string> {
    await this.fila;
    if (this.destruido || this.vazio()) return '';
    const mult = largura / (area.w * LADO), folha = this.renderizarFolha(mult), tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = Math.round(area.h * LADO * mult);
    const ctx = tela.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = PAPEL;
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(folha, -area.x * LADO * mult, -area.y * LADO * mult);
    return tela.toDataURL('image/webp', 0.86);
  }

  exportar(): string {
    this.finalizarTudo();
    return exportarImagem(this.renderizarFolha(1), this.canvas.transparente);
  }

  /**
   * Sem tinta visível (na área do jogador, se tiver área). O texto novo que ainda está sendo digitado conta, se já tem
   * letra: exportar() fecha a edição e ele vai junto.
   */
  vazio(): boolean {
    if (this.cacheVazio.versao === this.versao) return this.cacheVazio.valor;
    const area = this.area;
    const emEdicao = (o: FabricObject) => o === this.textoAtivo && !!this.textoAtivo.isEditing;
    const objs = [...this.objetos.values()].filter(o => (!this.provisorios.has(o) || emEdicao(o)) && !this.descartados.has(o) && (!area || this.proprio(o)));
    let valor = true;
    if (objs.length) {
      const visivel = (o: FabricObject) => !area || cruza(this.caixa(o), area);
      if (objs.some(o => !o.clipPath && this.temTintaClara(o) && visivel(o))) valor = false;
      else if (objs.some(o => o.clipPath && this.temTintaClara(o) && visivel(o))) {
        // apagado em parte pela borracha: só olhando os pixels
        const esc = 0.25;
        const tela = this.renderizarFolha(esc);
        const ctx = tela.getContext('2d');
        if (ctx) {
          const r = area ?? { x: 0, y: 0, w: LADO, h: LADO };
          const x = Math.floor(r.x * esc), y = Math.floor(r.y * esc);
          const img = ctx.getImageData(x, y, Math.max(1, Math.ceil(r.w * esc)), Math.max(1, Math.ceil(r.h * esc)));
          valor = this.canvas.transparente ? !temPixel(img) : !temTinta(img, 2);
        }
      }
    }
    this.cacheVazio = { versao: this.versao, valor };
    return valor;
  }

  /** Nova rodada: apaga tudo, zera o histórico e a vista. */
  limpar(): void {
    this.geracao++;
    this.fila = Promise.resolve();
    clearTimeout(this.pendenteSel?.timer);
    this.pendenteSel = null;
    this.pincel.encerrar(false);
    this.canvas.pararDesenho();
    this.cancelarForma();
    if (this.textoAtivo) {
      this.provisorios.delete(this.textoAtivo);
      this.descartados.add(this.textoAtivo);
    }
    this.canvas.discardActiveObject();
    for (const o of this.canvas.getObjects()) this.canvas.remove(o);
    this.objetos.clear();
    this.estados.clear();
    this.feitas = [];
    this.desfeitas = [];
    this.copia = [];
    this.colagens = 0;
    this.maiorOrdem = 0;
    this.versao++;
    this.ajustar();
    this.canvas.requestRenderAll();
    this.emitirEstado();
    this.op.aoMudar();
  }

  aplicar(ops: OpQuadro[]): void {
    if (!Array.isArray(ops) || !ops.length) return;
    const gen = this.geracao;
    this.enfileirar(async () => {
      const vivos = await Promise.all(ops.map(o => (o && (o.t === 'add' || o.t === 'mod') ? this.reviver(o.obj) : Promise.resolve(null))));
      if (gen !== this.geracao) return;
      let mexeu = false;
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        if (!o) continue;
        if (o.t === 'add' || o.t === 'mod') {
          const obj = vivos[i];
          if (obj && typeof o.id === 'string' && o.id) mexeu = this.colocarDeFora(o.id, obj, o.obj) || mexeu;
        } else if (o.t === 'del' && Array.isArray(o.ids)) {
          for (const id of o.ids) {
            const velho = typeof id === 'string' ? this.objetos.get(id) : undefined;
            if (!velho) continue;
            this.tirarDaSelecao(velho);
            this.remover(velho);
            this.estados.delete(id);
            mexeu = true;
          }
        } else if (o.t === 'limpar') {
          for (const obj of [...this.objetos.values()]) {
            if (this.proprio(obj)) continue;
            this.tirarDaSelecao(obj);
            this.remover(obj);
            mexeu = true;
          }
        }
      }
      if (mexeu) {
        this.canvas.requestRenderAll();
        this.emitirEstado();
      }
    });
  }

  serializar(): OpQuadro[] {
    return this.canvas
      .getObjects()
      .filter(o => o.id && this.objetos.get(o.id) === o && !this.provisorios.has(o) && !this.descartados.has(o))
      .map(o => ({ t: 'add', id: o.id!, obj: this.json(o) }));
  }

  // ---------- comandos da interface ----------

  desfazer(): void {
    this.sairDoTexto();
    this.confirmarSelecao();
    const a = this.feitas.pop();
    if (!a) return;
    this.desfeitas.push(a);
    const reversa = a.mudancas.map(m => ({ id: m.id, antes: m.depois, depois: m.antes })).reverse();
    this.executarMudancas(reversa, false);
  }

  refazer(): void {
    this.sairDoTexto();
    this.confirmarSelecao();
    const a = this.desfeitas.pop();
    if (!a) return;
    this.feitas.push(a);
    this.executarMudancas(a.mudancas, !!a.limpou);
  }

  /** "Limpar tudo" do botão: entra no desfazer. Com área, só os próprios objetos (e vai como 'del'). */
  limparTudo(): void {
    if (this.bloqueado()) return;
    this.sairDoTexto();
    this.confirmarSelecao();
    this.canvas.discardActiveObject();
    const proprios = [...this.objetos.values()].filter(o => this.proprio(o));
    const mudancas = proprios.map(o => ({ id: o.id!, antes: this.estados.get(o.id!) ?? this.json(o), depois: null }));
    const todos = this.area ? proprios : [...this.objetos.values()];
    if (!todos.length) return;
    for (const o of todos) this.remover(o);
    this.canvas.requestRenderAll();
    this.registrar({ mudancas, limpou: !this.area });
  }

  copiar(): boolean {
    const sel = this.selecionados();
    if (!sel.length) return false;
    this.confirmarSelecao();
    this.copia = sel.map(o => this.json(o));
    this.colagens = 0;
    this.emitirEstado();
    return true;
  }

  recortar(): boolean {
    if (!this.copiar()) return false;
    this.apagarSelecao();
    return true;
  }

  colar(): void {
    if (this.bloqueado() || !this.copia.length) return;
    this.colagens++;
    this.clonar(this.copia, 16 * this.colagens);
  }

  duplicar(): void {
    const sel = this.selecionados();
    if (this.bloqueado() || !sel.length) return;
    this.confirmarSelecao();
    this.clonar(sel.map(o => this.json(o)), 16);
  }

  apagarSelecao(): void {
    const sel = this.selecionados();
    if (this.bloqueado() || !sel.length) return;
    this.confirmarSelecao();
    this.canvas.discardActiveObject();
    const mudancas = sel.map(o => ({ id: o.id!, antes: this.estados.get(o.id!) ?? this.json(o), depois: null }));
    for (const o of sel) this.remover(o);
    this.canvas.requestRenderAll();
    this.registrar({ mudancas });
  }

  selecionarTudo(): void {
    if (this.bloqueado()) return;
    const objs = this.canvas.getObjects().filter(o => this.proprio(o) && !this.provisorios.has(o));
    if (this.ferramenta !== 'selecao') this.op.aoFerramenta('selecao');
    this.definirFerramenta('selecao');
    this.canvas.discardActiveObject();
    if (!objs.length) return;
    this.canvas.setActiveObject(objs.length === 1 ? objs[0]! : new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
    this.emitirEstado();
  }

  soltarSelecao(): void {
    this.confirmarSelecao();
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
  }

  espelhar(eixo: 'h' | 'v'): void {
    const alvo = this.canvas.getActiveObject();
    if (this.bloqueado() || !alvo || !this.selecionados().length) return;
    this.confirmarSelecao();
    const antes = this.selecionados().map(o => ({ o, antes: this.estados.get(o.id!) ?? this.json(o) }));
    if (eixo === 'h') alvo.set('flipX', !alvo.flipX);
    else alvo.set('flipY', !alvo.flipY);
    alvo.setCoords();
    this.canvas.requestRenderAll();
    this.registrar({ mudancas: antes.map(({ o, antes: a }) => ({ id: o.id!, antes: a, depois: this.json(o) })) });
  }

  /** Traz a seleção pra frente de tudo ou manda pra trás de tudo. */
  ordenar(pra: 'frente' | 'tras'): void {
    const sel = this.selecionados().sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
    if (this.bloqueado() || !sel.length) return;
    this.confirmarSelecao();
    const antes = sel.map(o => this.estados.get(o.id!) ?? this.json(o));
    if (pra === 'frente') {
      for (const o of sel) {
        o.ordem = ++this.maiorOrdem;
        this.canvas.bringObjectToFront(o);
      }
    } else {
      let menor = Math.min(0, ...this.canvas.getObjects().map(o => o.ordem ?? 0));
      for (const o of [...sel].reverse()) {
        o.ordem = --menor;
        this.canvas.sendObjectToBack(o);
      }
    }
    this.versao++;
    this.canvas.requestRenderAll();
    this.registrar({ mudancas: sel.map((o, i) => ({ id: o.id!, antes: antes[i]!, depois: this.json(o) })) });
  }

  /** Setas: move a seleção (as batidas seguidas viram um passo só do desfazer). */
  mover(dx: number, dy: number): boolean {
    const alvo = this.canvas.getActiveObject();
    if (this.bloqueado() || !alvo || !this.selecionados().length || this.textoAtivo?.isEditing) return false;
    this.mexerNaSelecao(() => undefined, () => {
      alvo.set({ left: alvo.left + dx, top: alvo.top + dy });
      alvo.setCoords();
    });
    return true;
  }

  zoomPasso(dir: 1 | -1): void {
    this.zoomEm(this.lado / 2, this.lado / 2, this.zoom * (dir > 0 ? 1.25 : 0.8));
  }

  /** Enquadra a folha inteira (ou a área do jogador). */
  ajustar(): void {
    if (this.area) {
      this.enquadrar(this.area);
      return;
    }
    this.zoom = 1;
    this.tx = 0;
    this.ty = 0;
    this.aplicarVista();
  }

  // ---------- modo, cursor, vista ----------

  private bloqueado(): boolean {
    return this.travado || this.somenteVer;
  }

  private modoVista(): boolean {
    return this.bloqueado() || this.ferramenta === 'mao';
  }

  private podeArrastar(): boolean {
    return this.ferramenta === 'mao' || this.zoom > 1.0001;
  }

  private aplicarModo(): void {
    const c = this.canvas;
    const b = this.bloqueado();
    const f = this.ferramenta;
    c.isDrawingMode = !b && (f === 'pincel' || f === 'borracha');
    c.freeDrawingBrush = f === 'borracha' ? this.borracha : this.pincel;
    c.selection = !b && f === 'selecao';
    c.skipTargetFind = b || f !== 'selecao';
    // fora da seleção não fica nada selecionado (a não ser o texto sendo digitado com a ferramenta Texto)
    if (b || (f !== 'selecao' && !(f === 'texto' && this.textoAtivo?.isEditing))) {
      if (c.getActiveObject()) c.discardActiveObject();
    }
    this.atualizarCursor();
    this.atualizarToque();
    c.requestRenderAll();
    this.emitirEstado();
  }

  private atualizarCursor(): void {
    const c = this.canvas;
    const s = this.escala();
    let cursor = 'default';
    if (this.modoVista()) cursor = this.podeArrastar() ? 'grab' : 'default';
    else if (this.ferramenta === 'pincel') cursor = cursorCirculo(this.pincel.larguraMira() * s, false);
    else if (this.ferramenta === 'borracha') cursor = cursorCirculo(this.tamanho * s, true);
    else if (this.ferramenta === 'texto') cursor = 'text';
    else if (this.ferramenta === 'balde' || this.ferramenta === 'contagotas' || this.ferramenta === 'forma') cursor = 'crosshair';
    c.freeDrawingCursor = cursor;
    c.defaultCursor = cursor;
    c.hoverCursor = this.ferramenta === 'selecao' && !this.bloqueado() ? 'move' : cursor;
    c.upperCanvasEl.style.cursor = cursor;
  }

  private atualizarToque(): void {
    // só olhando e sem zoom: um dedo rola a página; senão o quadro fica com o toque
    this.canvas.upperCanvasEl.style.touchAction = this.bloqueado() && this.zoom <= 1.0001 ? 'pan-x pan-y' : 'none';
  }

  private escala(): number {
    return (this.lado / LADO) * this.zoom;
  }

  private aplicarVista(): void {
    const s = this.escala();
    const tam = LADO * s;
    if (tam <= this.lado + 0.5) {
      this.tx = (this.lado - tam) / 2;
      this.ty = (this.lado - tam) / 2;
    } else {
      this.tx = limitar(this.tx, this.lado - tam - MARGEM_VISTA, MARGEM_VISTA);
      this.ty = limitar(this.ty, this.lado - tam - MARGEM_VISTA, MARGEM_VISTA);
    }
    this.canvas.setViewportTransform([s, 0, 0, s, this.tx, this.ty]);
    this.trasVelho = true;
    this.atualizarCursor();
    this.atualizarToque();
    this.canvas.requestRenderAll();
    this.emitirEstado();
  }

  private zoomEm(px: number, py: number, z: number): void {
    z = limitar(z, ZOOM_MIN, ZOOM_MAX);
    const s0 = this.escala();
    const sx = (px - this.tx) / s0, sy = (py - this.ty) / s0;
    this.zoom = z;
    const s1 = this.escala();
    this.tx = px - sx * s1;
    this.ty = py - sy * s1;
    this.aplicarVista();
  }

  private enquadrar(r: Retangulo): void {
    this.zoom = limitar(0.94 * Math.min(LADO / r.w, LADO / r.h), ZOOM_MIN, ZOOM_MAX);
    const s = this.escala();
    this.tx = this.lado / 2 - (r.x + r.w / 2) * s;
    this.ty = this.lado / 2 - (r.y + r.h / 2) * s;
    this.aplicarVista();
  }

  private pontoDaCena(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.upperCanvasEl.getBoundingClientRect();
    const k = r.width ? this.lado / r.width : 1;
    const s = this.escala();
    return { x: ((clientX - r.left) * k - this.tx) / s, y: ((clientY - r.top) * k - this.ty) / s };
  }

  private dimensionarSobre(): void {
    const d = window.devicePixelRatio || 1;
    this.sobre.width = Math.round(this.lado * d);
    this.sobre.height = Math.round(this.lado * d);
    this.desenharSobre();
  }

  private dimensionarTras(): void {
    if (!this.tras) return;
    const d = window.devicePixelRatio || 1;
    this.tras.width = Math.round(this.lado * d);
    this.tras.height = Math.round(this.lado * d);
    this.desenharTras();
  }

  /** O papel e a imagem do fundo, com a mesma vista do Fabric (só redesenha quando a vista ou a imagem muda). */
  private desenharTras(): void {
    this.trasVelho = false;
    const ctx = this.tras?.getContext('2d');
    if (!this.tras || !ctx) return;
    const d = this.tras.width / this.lado || 1;
    const s = this.escala();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.tras.width, this.tras.height);
    ctx.setTransform(d * s, 0, 0, d * s, d * this.tx, d * this.ty);
    pintarFundo(ctx, this.fundo?.img ?? null);
  }

  /** Por cima da folha (fora dos pixels do desenho): borda da folha, véu fora da área do jogador e as divisões. */
  private desenharSobre(): void {
    const ctx = this.sobre.getContext('2d');
    if (!ctx) return;
    const d = this.sobre.width / this.lado || 1;
    const s = this.escala();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.sobre.width, this.sobre.height);
    ctx.setTransform(d * s, 0, 0, d * s, d * this.tx, d * this.ty);
    const fio = 1 / s;
    ctx.lineWidth = fio;
    ctx.strokeStyle = 'rgba(20,24,32,.16)';
    ctx.strokeRect(0, 0, LADO, LADO);
    if (this.area && !this.somenteVer) {
      const a = this.area;
      ctx.beginPath();
      ctx.rect(0, 0, LADO, LADO);
      ctx.rect(a.x, a.y, a.w, a.h);
      ctx.fillStyle = 'rgba(20,24,32,.09)';
      ctx.fill('evenodd');
    }
    if (!this.divisoes.length) return;
    ctx.setLineDash([6 * fio, 4 * fio]);
    ctx.lineWidth = 1.5 * fio;
    ctx.strokeStyle = 'rgba(20,24,32,.5)';
    for (const v of this.divisoes) ctx.strokeRect(v.x * LADO, v.y * LADO, v.w * LADO, v.h * LADO);
    ctx.setLineDash([]);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.font = '600 11px system-ui, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    for (const v of this.divisoes) {
      if (!v.rotulo) continue;
      const x = v.x * LADO * s + this.tx + 5, y = v.y * LADO * s + this.ty + 5;
      const texto = v.rotulo.length > 24 ? v.rotulo.slice(0, 23) + '…' : v.rotulo;
      const w = ctx.measureText(texto).width + 10;
      ctx.fillStyle = 'rgba(255,255,255,.88)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#2a2f3a';
      ctx.fillText(texto, x + 5, y + 9.5);
    }
  }

  // ---------- gestos (antes do Fabric) ----------

  private engolir(e: Event): void {
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  private bloquearDeFora = (e: Event): void => {
    // nada de fora entra no quadro: nem colar do sistema (imagem ou texto), nem arrastar arquivo
    e.preventDefault();
    e.stopPropagation();
  };

  private aoApertarCaptura = (e: PointerEvent): void => {
    if (this.sinteticos.has(e)) return;
    if (e.pointerType === 'touch') {
      this.toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = this.gesto;
      // arrastando a vista com um dedo (a Mão, a folha ampliada, o quadro travado) e chegou o segundo: vira pinça
      if (g?.tipo === 'arraste' && this.toques.has(g.id) && this.toques.size >= 2) {
        this.pararArraste(g.id);
        this.comecarPinca();
        this.engolir(e);
        return;
      }
      if (g) {
        this.engolir(e);
        return;
      }
      if (this.toques.size >= 2) {
        this.comecarPinca();
        this.engolir(e);
        return;
      }
      if (this.modoVista()) {
        if (this.podeArrastar()) {
          this.comecarArraste(e);
          this.engolir(e);
        }
        return;
      }
      this.toqueFabric = e.pointerId;
      return;
    }
    if (this.gesto) {
      this.engolir(e);
      return;
    }
    if (e.button === 1 || (e.button === 0 && (this.espaco || this.modoVista()))) {
      e.preventDefault();
      this.comecarArraste(e);
      this.engolir(e);
    }
  };

  private comecarArraste(e: PointerEvent): void {
    this.gesto = { tipo: 'arraste', id: e.pointerId, x: e.clientX, y: e.clientY };
    this.host.setAttribute('data-arrastando', '');
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {
      // ponteiro já solto
    }
  }

  /** Fim do arraste da vista (o dedo ou botão soltou, ou o arraste virou pinça). */
  private pararArraste(id: number): void {
    this.gesto = null;
    this.host.removeAttribute('data-arrastando');
    try {
      if (this.host.hasPointerCapture(id)) this.host.releasePointerCapture(id);
    } catch {
      // ponteiro já solto
    }
  }

  private comecarPinca(): void {
    const ids = [...this.toques.keys()].slice(-2);
    const a = ids[0]!, b = ids[1]!;
    this.cancelarFabric();
    const pa = this.toques.get(a)!, pb = this.toques.get(b)!;
    const r = this.canvas.upperCanvasEl.getBoundingClientRect();
    this.gesto = {
      tipo: 'pinca',
      a,
      b,
      dist: Math.max(10, Math.hypot(pa.x - pb.x, pa.y - pb.y)),
      mx: (pa.x + pb.x) / 2 - r.left,
      my: (pa.y + pb.y) / 2 - r.top,
      zoom: this.zoom,
      tx: this.tx,
      ty: this.ty,
    };
  }

  private atualizarPinca(): void {
    const g = this.gesto;
    if (g?.tipo !== 'pinca') return;
    const pa = this.toques.get(g.a), pb = this.toques.get(g.b);
    if (!pa || !pb) return;
    const r = this.canvas.upperCanvasEl.getBoundingClientRect();
    const mx = (pa.x + pb.x) / 2 - r.left, my = (pa.y + pb.y) / 2 - r.top;
    const s0 = (this.lado / LADO) * g.zoom;
    const sx = (g.mx - g.tx) / s0, sy = (g.my - g.ty) / s0;
    this.zoom = limitar((g.zoom * Math.hypot(pa.x - pb.x, pa.y - pb.y)) / g.dist, ZOOM_MIN, ZOOM_MAX);
    const s1 = this.escala();
    this.tx = mx - sx * s1;
    this.ty = my - sy * s1;
    this.aplicarVista();
  }

  /** O primeiro dedo já começou algo no Fabric e chegou o segundo: termina o gesto do Fabric e descarta o resultado. */
  private cancelarFabric(): void {
    const id = this.toqueFabric;
    this.toqueFabric = null;
    if (id === null) return;
    const p = this.toques.get(id);
    this.descartar = true;
    try {
      const ev = new PointerEvent('pointerup', {
        pointerId: id,
        pointerType: 'touch',
        isPrimary: true,
        clientX: p?.x ?? 0,
        clientY: p?.y ?? 0,
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: 0,
      });
      this.sinteticos.add(ev);
      this.canvas.upperCanvasEl.ownerDocument.dispatchEvent(ev);
    } finally {
      this.descartar = false;
    }
    this.pincel.encerrar(false);
    this.canvas.pararDesenho();
    this.cancelarForma();
    this.baixou = false;
    this.canvas.clearContext(this.canvas.contextTop);
    this.canvas.requestRenderAll();
  }

  private aoMoverJanela = (e: PointerEvent): void => {
    if (this.toques.has(e.pointerId)) this.toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.gesto;
    if (!g) return;
    if (g.tipo === 'arraste') {
      if (e.pointerId !== g.id) return;
      this.tx += e.clientX - g.x;
      this.ty += e.clientY - g.y;
      g.x = e.clientX;
      g.y = e.clientY;
      this.aplicarVista();
      this.engolir(e);
      return;
    }
    if (!this.toques.has(e.pointerId)) return;
    if (g.tipo === 'pinca') this.atualizarPinca();
    this.engolir(e);
  };

  private aoSoltarJanela = (e: PointerEvent): void => {
    if (this.sinteticos.has(e)) return;
    const eraToque = this.toques.delete(e.pointerId);
    if (e.pointerId === this.toqueFabric) this.toqueFabric = null;
    const g = this.gesto;
    if (!g) return;
    if (g.tipo === 'arraste') {
      if (e.pointerId !== g.id) return;
      this.pararArraste(g.id);
      this.engolir(e);
      return;
    }
    if (!eraToque) return;
    this.engolir(e);
    if (!this.toques.size) this.gesto = null;
    else if (g.tipo === 'pinca' && this.toques.size < 2) this.gesto = { tipo: 'resto' };
  };

  private aoRodar = (e: WheelEvent): void => {
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.lado : 1;
    const r = this.canvas.upperCanvasEl.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      // Ctrl+roda (e a pinça do touchpad, que chega assim): zoom no ponteiro
      e.preventDefault();
      this.zoomEm(e.clientX - r.left, e.clientY - r.top, this.zoom * Math.exp(-e.deltaY * k * 0.0025));
      return;
    }
    // sem Ctrl: com a folha ampliada, a roda passeia por ela; na borda (ou sem zoom) a página rola
    if (this.zoom <= 1.0001) return;
    let dx = -e.deltaX * k, dy = -e.deltaY * k;
    if (e.shiftKey && !e.deltaX) {
      dx = dy;
      dy = 0;
    }
    const x0 = this.tx, y0 = this.ty;
    this.tx += dx;
    this.ty += dy;
    this.aplicarVista();
    if (Math.abs(this.tx - x0) > 0.1 || Math.abs(this.ty - y0) > 0.1) e.preventDefault();
  };

  // ---------- ferramentas que não são pincel ----------

  private aoBaixar(o: TPointerEventInfo): void {
    if (this.bloqueado() || this.gesto) return;
    this.baixou = true;
    const p = o.scenePoint;
    if (this.ferramenta === 'forma') this.comecarForma(p);
    else if (this.ferramenta === 'contagotas') {
      this.pegando = true;
      this.pegarCor(o.viewportPoint, false);
    }
  }

  private aoMover(o: TPointerEventInfo): void {
    if (!this.baixou || this.gesto) return;
    if (this.ferramenta === 'forma') this.atualizarForma(o.scenePoint, o.e.shiftKey, o.e.altKey);
    else if (this.ferramenta === 'contagotas' && this.pegando) this.pegarCor(o.viewportPoint, false);
  }

  private aoSoltar(o: TPointerEventInfo): void {
    if (!this.baixou) return;
    this.baixou = false;
    const p = o.scenePoint;
    switch (this.ferramenta) {
      case 'forma':
        this.terminarForma(p, o.e.shiftKey, o.e.altKey);
        break;
      case 'contagotas':
        this.pegando = false;
        if (!this.descartar) this.pegarCor(o.viewportPoint, true);
        break;
      case 'balde':
        if (!this.descartar) this.encherEm(p);
        break;
      case 'texto':
        if (!this.descartar && !this.saiuDoTexto) this.textoEm(p);
        this.saiuDoTexto = false;
        break;
      default:
        break;
    }
  }

  private pegarCor(vp: Point, fim: boolean): void {
    const r = this.canvas.getRetinaScaling();
    const x = Math.floor(vp.x * r), y = Math.floor(vp.y * r);
    const el = this.canvas.lowerCanvasEl;
    if (x < 0 || y < 0 || x >= el.width || y >= el.height) {
      if (fim) this.op.aoPegarCor('', true);
      return;
    }
    if (!this.amostraCor) {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      this.amostraCor = c.getContext('2d', { willReadFrequently: true });
    }
    const a = this.amostraCor;
    if (!a) return;
    a.clearRect(0, 0, 1, 1);
    const p = this.canvas.transparente ? { x: (vp.x - this.tx) / this.escala(), y: (vp.y - this.ty) / this.escala() } : null;
    if (p && dentro(p, { x: 0, y: 0, w: LADO, h: LADO })) {
      // o que está atrás dos traços: a imagem, se der pra ler; fora dela, o papel
      const f = this.fundo;
      const naImagem = !!f && dentro(p, lugarDoFundo(f.img.naturalWidth, f.img.naturalHeight));
      if (this.tras && (!f || f.legivel)) {
        const k = this.tras.width / el.width;
        a.drawImage(this.tras, Math.floor(x * k), Math.floor(y * k), 1, 1, 0, 0, 1, 1);
      } else if (!naImagem) {
        a.fillStyle = PAPEL;
        a.fillRect(0, 0, 1, 1);
      }
    }
    a.drawImage(el, x, y, 1, 1, 0, 0, 1, 1);
    const px = a.getImageData(0, 0, 1, 1).data;
    if (fim && p && px[3]! < 128 && dentro(p, { x: 0, y: 0, w: LADO, h: LADO })) this.op.aoAvisar(AVISO_COR);
    // fora da folha (a mesa, transparente) não tem cor
    this.op.aoPegarCor(px[3]! < 128 ? '' : paraHex(px[0]!, px[1]!, px[2]!), fim);
  }

  private estiloForma(): Partial<{ fill: string; stroke: string | null; strokeWidth: number }> {
    const sw = this.tamanho;
    if (this.preenchimento === 'cheia') return { fill: this.cor, stroke: null, strokeWidth: 0 };
    if (this.preenchimento === 'ambas') return { fill: this.cor2, stroke: this.cor, strokeWidth: sw };
    return { fill: '', stroke: this.cor, strokeWidth: sw };
  }

  /** Forma de `a` até `b`. Shift: proporção 1:1 (ou linha a cada 45°); Alt: a partir do centro. */
  private construirForma(a: Point, b: Point, shift: boolean, alt: boolean): FabricObject | null {
    const comuns = { opacity: this.opacidade, strokeLineCap: 'round' as const, strokeLineJoin: 'round' as const, originX: 'center' as const, originY: 'center' as const };
    if (this.forma === 'linha' || this.forma === 'seta') {
      let dx = b.x - a.x, dy = b.y - a.y;
      if (shift) {
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        dx = Math.cos(ang) * len;
        dy = Math.sin(ang) * len;
      }
      const x0 = alt ? a.x - dx : a.x, y0 = alt ? a.y - dy : a.y, x1 = a.x + dx, y1 = a.y + dy;
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 2) return null;
      const f = (v: number) => arred(v, 2);
      const sw = this.tamanho;
      if (this.forma === 'linha') return new Path(`M ${f(x0)} ${f(y0)} L ${f(x1)} ${f(y1)}`, { ...comuns, fill: '', stroke: this.cor, strokeWidth: sw });
      const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      const h = Math.min(len * 0.6, Math.max(12, sw * 3.2));
      const meia = h * 0.55;
      const bx = x1 - ux * h, by = y1 - uy * h;
      const d = `M ${f(x0)} ${f(y0)} L ${f(bx + ux * 1)} ${f(by + uy * 1)} M ${f(bx - uy * meia)} ${f(by + ux * meia)} L ${f(x1)} ${f(y1)} L ${f(bx + uy * meia)} ${f(by - ux * meia)} Z`;
      return new Path(d, { ...comuns, fill: this.cor, stroke: this.cor, strokeWidth: sw });
    }
    let w = b.x - a.x, h = b.y - a.y;
    if (shift) {
      const m = Math.max(Math.abs(w), Math.abs(h));
      w = (w < 0 ? -1 : 1) * m;
      h = (h < 0 ? -1 : 1) * m;
    }
    let x0 = a.x, y0 = a.y;
    if (alt) {
      x0 -= w;
      y0 -= h;
      w *= 2;
      h *= 2;
    }
    const aw = Math.abs(w), ah = Math.abs(h);
    if (aw < 2 && ah < 2) return null;
    const cx = x0 + w / 2, cy = y0 + h / 2;
    const estilo = { ...comuns, ...this.estiloForma(), left: cx, top: cy };
    if (this.forma === 'elipse') return new Ellipse({ ...estilo, rx: aw / 2, ry: ah / 2 });
    if (this.forma === 'triangulo') return new Triangle({ ...estilo, width: aw, height: ah, flipY: h < 0 });
    return new Rect({ ...estilo, width: aw, height: ah, strokeLineJoin: 'miter' });
  }

  private comecarForma(p: Point): void {
    if (this.area && !dentro(p, this.area)) {
      this.baixou = false;
      return;
    }
    this.formaInicio = p;
    this.formaObj = null;
  }

  private atualizarForma(p: Point, shift: boolean, alt: boolean): void {
    if (!this.formaInicio) return;
    if (this.formaObj) this.canvas.remove(this.formaObj);
    const obj = this.construirForma(this.formaInicio, p, shift, alt);
    this.formaObj = obj;
    if (obj) {
      obj.ordem = this.maiorOrdem + 1;
      if (this.area) obj.recorte = { ...this.area };
      obj.selectable = false;
      obj.evented = false;
      this.canvas.add(obj);
    }
    this.canvas.requestRenderAll();
  }

  private terminarForma(p: Point, shift: boolean, alt: boolean): void {
    if (!this.formaInicio) return;
    if (!this.descartar) this.atualizarForma(p, shift, alt);
    const obj = this.formaObj;
    this.formaInicio = null;
    this.formaObj = null;
    if (!obj) return;
    this.canvas.remove(obj);
    if (this.descartar) {
      this.canvas.requestRenderAll();
      return;
    }
    this.adicionarNovo(obj);
  }

  private cancelarForma(): void {
    if (this.formaObj) this.canvas.remove(this.formaObj);
    this.formaObj = null;
    this.formaInicio = null;
    this.canvas.requestRenderAll();
  }

  private encherEm(p: Point): void {
    const area = this.area;
    if (area && !dentro(p, area)) return;
    if (p.x < 0 || p.y < 0 || p.x >= LADO || p.y >= LADO) return;
    const cor = this.cor, opac = this.opacidade, gen = this.geracao;
    this.enfileirar(async () => {
      const esc = ESCALA_BALDE;
      const tela = this.renderizarFolha(esc);
      const ctx = tela.getContext('2d');
      if (!ctx) return;
      const px = Math.floor(p.x * esc), py = Math.floor(p.y * esc);
      // com fundo, a folha vem só com os traços: põe por baixo o que se vê (a imagem, se der pra ler, e o papel)
      const legivel = this.fundo?.legivel ?? false;
      const cego = this.canvas.transparente && !legivel && ctx.getImageData(px, py, 1, 1).data[3]! < 128;
      if (this.canvas.transparente) {
        const base = document.createElement('canvas');
        base.width = tela.width;
        base.height = tela.height;
        const b = base.getContext('2d');
        if (!b) return;
        b.scale(esc, esc);
        pintarFundo(b, legivel ? this.fundo!.img : null);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'destination-over';
        ctx.drawImage(base, 0, 0);
      }
      const img = ctx.getImageData(0, 0, tela.width, tela.height);
      const lim = area ? { x: area.x * esc, y: area.y * esc, w: area.w * esc, h: area.h * esc } : null;
      const cam = camadaDoBalde(img, p.x * esc, p.y * esc, paraRgb(cor), lim);
      if (!cam) return;
      // sem enxergar a imagem, tinta que vaza até os quatro lados taparia o personagem inteiro
      if (cego && cam.x <= 0 && cam.y <= 0 && cam.x + cam.w >= tela.width && cam.y + cam.h >= tela.height) {
        this.op.aoAvisar(AVISO_BALDE);
        return;
      }
      const c = document.createElement('canvas');
      c.width = cam.w;
      c.height = cam.h;
      c.getContext('2d')?.putImageData(new ImageData(cam.data, cam.w, cam.h), 0, 0);
      const im = await FabricImage.fromURL(c.toDataURL('image/png'));
      if (gen !== this.geracao) return;
      im.set({ originX: 'center', originY: 'center', left: (cam.x + cam.w / 2) / esc, top: (cam.y + cam.h / 2) / esc, scaleX: 1 / esc, scaleY: 1 / esc, opacity: opac });
      im.tinta = cor;
      this.adicionarNovo(im);
    });
  }

  private textoEm(p: Point): void {
    if (this.area && !dentro(p, this.area)) return;
    const existente = [...this.objetos.values()].reverse().find(o => o instanceof IText && this.proprio(o) && o.containsPoint(p));
    if (existente instanceof IText) {
      this.editarTexto(existente);
      return;
    }
    const tam = tamanhoFonte(this.tamanho);
    const t = new IText('', {
      left: p.x,
      top: p.y - tam * 0.6,
      originX: 'left',
      originY: 'top',
      fontSize: tam,
      fontFamily: FONTE,
      fontWeight: 'bold',
      fill: this.cor,
      opacity: this.opacidade,
      cursorColor: this.cor,
      cursorWidth: 2,
      editingBorderColor: AZUL,
    });
    t.id = this.novoId();
    t.ordem = this.maiorOrdem + 1;
    if (this.area) t.recorte = { ...this.area };
    this.preparar(t, true);
    this.provisorios.add(t);
    this.inserir(t);
    this.editarTexto(t);
  }

  private editarTexto(t: IText): void {
    this.canvas.setActiveObject(t);
    t.enterEditing();
    if (t.text) t.selectAll();
    this.textoAtivo = t;
    this.canvas.requestRenderAll();
    this.emitirEstado();
  }

  private sairDoTexto(): void {
    const t = this.textoAtivo;
    if (t?.isEditing) t.exitEditing();
    this.textoAtivo = null;
  }

  private aoSairDoTexto(t: IText): void {
    if (this.textoAtivo === t) this.textoAtivo = null;
    const prov = this.provisorios.has(t);
    this.provisorios.delete(t);
    const id = t.id;
    if (!id || !this.proprio(t) || this.descartados.has(t) || this.objetos.get(id) !== t) {
      this.emitirEstado();
      return;
    }
    if (!t.text.trim()) {
      // vazio: sai do quadro (depois do evento: o Fabric ainda mexe no objeto em seguida)
      this.descartados.add(t);
      if (!prov) this.registrar({ mudancas: [{ id, antes: this.estados.get(id) ?? null, depois: null }] });
      queueMicrotask(() => {
        if (this.objetos.get(id) === t) this.remover(t);
        this.canvas.discardActiveObject();
        this.canvas.requestRenderAll();
        this.emitirEstado();
      });
      return;
    }
    if (prov) this.registrar({ mudancas: [{ id, antes: null, depois: this.json(t) }] });
    else {
      const antes = this.estados.get(id) ?? null, depois = this.json(t);
      if (!antes || !igual(antes, depois)) this.registrar({ mudancas: [{ id, antes, depois }] });
    }
    if (this.ferramenta !== 'selecao') this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.emitirEstado();
  }

  // ---------- pincel, borracha, seleção ----------

  private criarTraco(d: DadosTraco): void {
    if (this.descartar || this.bloqueado()) return;
    const p = d.pontos;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i + 2 < p.length; i += 3) {
      minX = Math.min(minX, p[i]!);
      maxX = Math.max(maxX, p[i]!);
      minY = Math.min(minY, p[i + 1]!);
      maxY = Math.max(maxY, p[i + 1]!);
    }
    if (!Number.isFinite(minX)) return;
    const pad = folga(d.pincel, d.tamanho);
    const caixa = { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };
    if (!cruza(caixa, this.area ?? { x: 0, y: 0, w: LADO, h: LADO })) return;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const rel: number[] = [];
    for (let i = 0; i + 2 < p.length; i += 3) rel.push(arred(p[i]! - cx, 1), arred(p[i + 1]! - cy, 1), arred(p[i + 2]!, 2));
    const t = new TracoQuadro({
      pincel: d.pincel,
      cor: d.cor,
      tamanho: d.tamanho,
      semente: d.semente,
      pressao: d.pressao,
      pontos: rel,
      left: arred(cx, 2),
      top: arred(cy, 2),
      width: arred(caixa.w, 2),
      height: arred(caixa.h, 2),
      originX: 'center',
      originY: 'center',
      strokeWidth: 0,
      opacity: this.opacidade,
      globalCompositeOperation: misturaDoPincel(d.pincel),
    });
    this.adicionarNovo(t);
    // sem esperar o próximo quadro: a prévia some na mesma hora em que o traço aparece
    this.canvas.renderAll();
  }

  private aoApagar(e: ErasingEvent<'end'>): void {
    e.preventDefault();
    if (this.descartar || this.bloqueado()) {
      this.canvas.requestRenderAll();
      return;
    }
    const { path, targets } = e.detail;
    const alvos = targets.filter(t => this.proprio(t) && this.objetos.get(t.id!) === t);
    if (!alvos.length) return;
    const antes = alvos.map(t => this.estados.get(t.id!) ?? this.json(t));
    const gen = this.geracao;
    void this.borracha.commit({ path, targets: alvos }).then(() => {
      if (gen !== this.geracao) return;
      this.versao++;
      this.registrar({ mudancas: alvos.map((t, i) => ({ id: t.id!, antes: antes[i]!, depois: this.json(t) })) });
      this.canvas.requestRenderAll();
    });
  }

  private aoModificar(o: ModifiedEvent): void {
    const t = o.target;
    const objs = t instanceof ActiveSelection ? t.getObjects() : [t];
    const mudancas: Mudanca[] = [];
    for (const x of objs) {
      const id = x.id;
      if (!id || !this.proprio(x) || this.provisorios.has(x) || this.descartados.has(x) || this.objetos.get(id) !== x) continue;
      const antes = this.estados.get(id) ?? null, depois = this.json(x);
      if (antes && !igual(antes, depois)) mudancas.push({ id, antes, depois });
    }
    this.versao++;
    this.registrar({ mudancas });
  }

  private selecionados(): FabricObject[] {
    return this.canvas.getActiveObjects().filter(o => this.proprio(o) && this.objetos.get(o.id!) === o);
  }

  /** Mudança contínua na seleção: aplica já e confirma (desfazer + operação) quando para de mexer. */
  private mexerNaSelecao(cada: (o: FabricObject) => void, antesDeTudo?: () => void): void {
    const sel = this.selecionados();
    if (this.bloqueado() || !sel.length) return;
    if (!this.pendenteSel) this.pendenteSel = { antes: new Map(sel.map(o => [o.id!, this.estados.get(o.id!) ?? this.json(o)])), timer: setTimeout(() => undefined, 0) };
    else for (const o of sel) if (!this.pendenteSel.antes.has(o.id!)) this.pendenteSel.antes.set(o.id!, this.estados.get(o.id!) ?? this.json(o));
    antesDeTudo?.();
    for (const o of sel) cada(o);
    this.canvas.requestRenderAll();
    clearTimeout(this.pendenteSel.timer);
    this.pendenteSel.timer = setTimeout(() => this.confirmarSelecao(), 450);
  }

  private confirmarSelecao(): void {
    const p = this.pendenteSel;
    if (!p) return;
    clearTimeout(p.timer);
    this.pendenteSel = null;
    const mudancas: Mudanca[] = [];
    for (const [id, antes] of p.antes) {
      const o = this.objetos.get(id);
      if (!o) continue;
      const depois = this.json(o);
      if (!igual(antes, depois)) mudancas.push({ id, antes, depois });
    }
    this.versao++;
    this.registrar({ mudancas });
  }

  private pintarObjeto(o: FabricObject, cor: string): void {
    if (o instanceof TracoQuadro) o.set('cor', cor);
    else if (o instanceof IText) o.set('fill', cor);
    else if (o instanceof FabricImage) return;
    else if (o instanceof Path) o.set(o.fill ? { stroke: cor, fill: cor } : { stroke: cor });
    else if (o.stroke && o.strokeWidth) o.set('stroke', cor);
    else if (o.fill) o.set('fill', cor);
  }

  private clonar(jsons: Json[], desloc: number): void {
    const gen = this.geracao;
    this.enfileirar(async () => {
      let objs: FabricObject[];
      try {
        objs = await util.enlivenObjects<FabricObject>(jsons.map(j => ({ ...j })));
      } catch {
        return;
      }
      if (gen !== this.geracao || !objs.length) return;
      this.canvas.discardActiveObject();
      const mudancas: Mudanca[] = [];
      for (const o of objs) {
        o.set({ left: o.left + desloc, top: o.top + desloc });
        o.setCoords();
        mudancas.push(this.adicionarNovo(o, false));
      }
      if (this.ferramenta !== 'selecao') this.op.aoFerramenta('selecao');
      this.definirFerramenta('selecao');
      this.canvas.setActiveObject(objs.length === 1 ? objs[0]! : new ActiveSelection(objs, { canvas: this.canvas }));
      this.canvas.requestRenderAll();
      this.registrar({ mudancas });
    });
  }

  // ---------- objetos, histórico, operações ----------

  private novoId(): string {
    return `${this.autor}:${this.sessao}:${(++this.contador).toString(36)}`;
  }

  private proprio(o: FabricObject): boolean {
    const id = o.id;
    if (!id) return false;
    for (const p of this.prefixos) if (id.startsWith(p)) return true;
    return false;
  }

  private preparar(o: FabricObject, proprio: boolean): void {
    o.includeDefaultValues = false;
    o.set({
      borderColor: AZUL,
      cornerColor: '#ffffff',
      cornerStrokeColor: AZUL,
      cornerStyle: 'circle',
      transparentCorners: false,
      cornerSize: 11,
      touchCornerSize: 30,
      borderScaleFactor: 1.5,
      padding: 4,
    });
    // o campo escondido do texto fica dentro do quadro (o bloqueio de colar de fora pega ele)
    if (o instanceof IText) o.hiddenTextareaContainer = this.host;
    if (proprio) {
      o.selectable = true;
      o.evented = true;
      o.erasable = true;
      o.hoverCursor = 'move';
      o.perPixelTargetFind = o instanceof TracoQuadro || (o instanceof Path && !o.fill);
    } else {
      o.selectable = false;
      o.evented = false;
      o.erasable = false;
      o.hoverCursor = null;
    }
  }

  /** Põe na pilha no lugar certo pela `ordem` (empate: pelo id), igual em todo aparelho. */
  private inserir(o: FabricObject): void {
    const lista = this.canvas.getObjects();
    const ord = o.ordem ?? 0, id = o.id ?? '';
    let i = lista.length;
    while (i > 0) {
      const a = lista[i - 1]!;
      const ao = a.ordem ?? 0;
      if (ao < ord || (ao === ord && (a.id ?? '') <= id)) break;
      i--;
    }
    this.canvas.insertAt(i, o);
    if (o.id) this.objetos.set(o.id, o);
    if (ord > this.maiorOrdem) this.maiorOrdem = ord;
    this.versao++;
  }

  private remover(o: FabricObject): void {
    this.canvas.remove(o);
    if (o.id && this.objetos.get(o.id) === o) this.objetos.delete(o.id);
    this.versao++;
  }

  private tirarDaSelecao(o: FabricObject): void {
    if (this.canvas.getActiveObjects().includes(o)) this.canvas.discardActiveObject();
    if (this.textoAtivo === o) this.textoAtivo = null;
  }

  /** Objeto novo do próprio jogador: id, ordem, área, na pilha; entra no desfazer (se `registrar`). */
  private adicionarNovo(o: FabricObject, registrar = true): Mudanca {
    o.id = this.novoId();
    o.ordem = this.maiorOrdem + 1;
    if (this.area) o.recorte = { ...this.area };
    else delete o.recorte;
    this.preparar(o, true);
    this.inserir(o);
    this.canvas.requestRenderAll();
    const m = { id: o.id, antes: null, depois: this.json(o) };
    if (registrar) this.registrar({ mudancas: [m] });
    return m;
  }

  /** JSON do objeto no plano da folha (dentro de uma seleção múltipla, o Fabric guarda relativo ao grupo). */
  private json(o: FabricObject): Json {
    const j = o.toObject() as unknown as Json;
    if (o.group) {
      const d = util.qrDecompose(o.calcTransformMatrix());
      Object.assign(j, {
        originX: 'center',
        originY: 'center',
        left: d.translateX,
        top: d.translateY,
        angle: d.angle,
        scaleX: d.scaleX,
        scaleY: d.scaleY,
        skewX: d.skewX,
        skewY: d.skewY,
        flipX: false,
        flipY: false,
      });
    }
    return j;
  }

  private caixa(o: FabricObject): Retangulo {
    const r = o.getBoundingRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  private temTintaClara(o: FabricObject): boolean {
    if (!o.visible || o.opacity < 0.03) return false;
    // por cima de uma imagem, tinta branca aparece
    const some = (c: string) => !this.canvas.transparente && quaseBranca(c);
    if (o instanceof TracoQuadro) return !some(o.cor);
    if (o instanceof IText) return !!o.text.trim() && !(typeof o.fill === 'string' && some(o.fill));
    if (o instanceof FabricImage) return !o.tinta || !some(o.tinta);
    const tinta = (c: unknown) => !!c && (typeof c !== 'string' || (c !== 'transparent' && !some(c)));
    return (tinta(o.stroke) && o.strokeWidth > 0) || tinta(o.fill);
  }

  private registrar(a: Acao): void {
    if (!a.mudancas.length && !a.limpou) return;
    if (a.mudancas.length) {
      this.feitas.push(a);
      if (this.feitas.length > MAX_HISTORICO) this.feitas.shift();
      this.desfeitas = [];
    }
    this.emitir(a.mudancas, !!a.limpou);
    this.versao++;
    this.emitirEstado();
    this.op.aoMudar();
  }

  /** Atualiza os estados confirmados e manda as operações das mudanças. */
  private emitir(ms: Mudanca[], limpou: boolean): void {
    const del: string[] = [];
    const ops: OpQuadro[] = [];
    for (const m of ms) {
      if (m.depois) {
        this.estados.set(m.id, m.depois);
        ops.push({ t: m.antes ? 'mod' : 'add', id: m.id, obj: m.depois });
      } else {
        this.estados.delete(m.id);
        del.push(m.id);
      }
    }
    if (limpou) this.op.aoOperar({ t: 'limpar' });
    else if (del.length) this.op.aoOperar({ t: 'del', ids: del });
    for (const op of ops) this.op.aoOperar(op);
  }

  /** Desfazer/refazer: põe cada objeto no estado pedido (recriando do JSON) e avisa a rede. */
  private executarMudancas(ms: Mudanca[], limpou: boolean): void {
    const gen = this.geracao;
    this.enfileirar(async () => {
      const vivos = await Promise.all(ms.map(m => (m.depois ? this.reviver(m.depois) : Promise.resolve(null))));
      if (gen !== this.geracao) return;
      this.canvas.discardActiveObject();
      if (limpou) for (const o of [...this.objetos.values()]) if (!this.proprio(o)) this.remover(o);
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i]!;
        const velho = this.objetos.get(m.id);
        if (velho) this.remover(velho);
        const novo = vivos[i];
        if (novo) {
          novo.id = m.id;
          this.preparar(novo, true);
          this.inserir(novo);
        }
      }
      this.canvas.requestRenderAll();
      this.emitir(ms, limpou);
      this.versao++;
      this.emitirEstado();
      this.op.aoMudar();
    });
  }

  private async reviver(obj: unknown): Promise<FabricObject | null> {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !seguro(obj)) return null;
    try {
      const [o] = await util.enlivenObjects<FabricObject>([obj]);
      return o ?? null;
    } catch {
      return null;
    }
  }

  /** Objeto que chegou de fora (ou o próprio, quando reconecta): substitui o de mesmo id ou entra no lugar certo. */
  private colocarDeFora(id: string, obj: FabricObject, json: unknown): boolean {
    obj.id = id;
    const proprio = this.proprio(obj);
    const velho = this.objetos.get(id);
    if (velho && proprio && igual(this.estados.get(id), json)) return false;
    if (velho) {
      this.tirarDaSelecao(velho);
      this.remover(velho);
    }
    this.preparar(obj, proprio);
    this.inserir(obj);
    if (proprio) this.estados.set(id, this.json(obj));
    return true;
  }

  private enfileirar(tarefa: () => Promise<void>): void {
    this.fila = this.fila.then(tarefa).catch(() => undefined);
  }

  /** Termina o que estiver em andamento (traço, borracha, forma, texto), mantendo o que já foi feito. */
  private finalizarTudo(): void {
    if (this.canvas.estaDesenhando()) {
      const ev = new PointerEvent('pointerup', { isPrimary: true });
      this.canvas.freeDrawingBrush?.onMouseUp({ e: ev, pointer: new Point(0, 0) });
      this.canvas.pararDesenho();
    }
    this.pincel.encerrar(true);
    if (this.formaObj) {
      const obj = this.formaObj;
      this.formaObj = null;
      this.formaInicio = null;
      this.canvas.remove(obj);
      this.adicionarNovo(obj);
    }
    this.baixou = false;
    this.sairDoTexto();
    this.confirmarSelecao();
  }

  /** A folha inteira (sem a vista de zoom) num canvas novo, `mult` pixels por unidade; com fundo, só os traços. */
  private renderizarFolha(mult: number): HTMLCanvasElement {
    const c = this.canvas;
    const vpt = c.viewportTransform;
    c.viewportTransform = [1, 0, 0, 1, 0, 0];
    try {
      return c.toCanvasElement(mult, { left: 0, top: 0, width: LADO, height: LADO, filter: x => this.exportavel(x as FabricObject) });
    } finally {
      c.viewportTransform = vpt;
      c.calcViewportBoundaries();
    }
  }

  private exportavel(o: FabricObject): boolean {
    return !!o.id && !this.provisorios.has(o) && !this.descartados.has(o);
  }

  private emitirEstado(): void {
    if (this.destruido) return;
    const area = this.area;
    const e: EstadoMotor = {
      desfazer: this.feitas.length > 0,
      refazer: this.desfeitas.length > 0,
      temAlgo: area ? [...this.objetos.values()].some(o => this.proprio(o)) : this.objetos.size > 0,
      selecao: this.selecionados().length,
      copia: this.copia.length > 0,
      zoom: arred(this.zoom, 3),
      editandoTexto: !!this.textoAtivo?.isEditing,
    };
    const chave = JSON.stringify(e);
    if (chave === this.ultimoEstado) return;
    this.ultimoEstado = chave;
    this.op.aoEstado(e);
  }
}

/** Desenha as operações de um quadro fora da tela e devolve a imagem de um pedaço da folha ('' = em branco). */
export async function retratar(ops: OpQuadro[], area: AreaQuadro, largura: number): Promise<string> {
  const nada = () => undefined;
  const m = new Motor(document.createElement('div'), LADO, {
    autor: 'retrato', area: null, divisoes: [], somenteVer: true, aoMudar: nada, aoOperar: nada, aoEstado: nada, aoPegarCor: nada, aoFerramenta: nada, aoFalharFundo: nada, aoAvisar: nada,
  });
  try {
    m.aplicar(ops);
    return await m.retrato(area, largura);
  } finally {
    m.destruir();
  }
}
