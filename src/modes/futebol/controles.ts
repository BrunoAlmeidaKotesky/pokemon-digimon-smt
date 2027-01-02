// Quem aperta o quê: teclado, toque e controles de videogame, pra até 4 pessoas no mesmo aparelho. Cada fonte devolve um
// Comando do futebol. O botão de trocar vira efeito quando a pessoa está com a bola (gamepad.ts explica).
import { useSyncExternalStore } from 'react';
import { BOTOES, PARADO, type Botao, type Comando } from '../../futebol/tipos';
import { dobrarCorrida, lerPad, marcaDe, NOME_MARCA, resolverDuplo, validarMapa, type Duplo, type Mapa, type Marca, type Toques } from './gamepad';

/** 'tudo': uma pessoa só no aparelho, que pode pegar qualquer coisa (teclado, toque e todos os controles livres). */
export type Fonte = 'tudo' | 'teclado' | 'toque' | `controle:${number}`;
export const MAX_PESSOAS_APARELHO = 4;

export const TECLAS: Record<string, Botao> = {
  KeyJ: 'passe', KeyK: 'chute', KeyL: 'lancar', KeyI: 'enfiada', KeyU: 'drible', KeyO: 'chapeu', ShiftLeft: 'correr', ShiftRight: 'correr', Space: 'trocar', KeyH: 'efeito',
};
/** como mostrar na ajuda */
export const NOME_TECLA: Record<Botao, string> = {
  passe: 'J', chute: 'K', lancar: 'L', enfiada: 'I', drible: 'U', chapeu: 'O', correr: 'Shift', trocar: 'Espaço', efeito: 'H',
};
const SETAS: Record<string, [number, number]> = {
  ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};

// ---------- botões do controle: guardados no aparelho ----------
const CHAVE = 'pdx-futebol-controles';
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
const avisar = () => ouvintes.forEach(f => f());
let mapa: Mapa = (() => { try { return validarMapa((JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as { botoes?: unknown } | null)?.botoes); } catch { return validarMapa(null); } })();
export const mapaAtual = () => mapa;
export function guardarMapa(m: Mapa) {
  mapa = validarMapa(m);
  try { localStorage.setItem(CHAVE, JSON.stringify({ botoes: mapa })); } catch { /* sem armazenamento: vale até fechar */ }
  avisar();
}
export const useMapa = () => useSyncExternalStore(assinar, mapaAtual);

// ---------- controles ligados ----------
export interface ControleLigado { indice: number; id: string; marca: Marca; nome: string }
const pads = () => [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g && g.connected);
let ligados: readonly ControleLigado[] = [];
function atualizarLigados() {
  ligados = pads().map(g => { const marca = marcaDe(g.id); return { indice: g.index, id: g.id, marca, nome: `${NOME_MARCA[marca]} ${g.index + 1}` }; });
  avisar();
}
if (typeof addEventListener === 'function') {
  addEventListener('gamepadconnected', atualizarLigados);
  addEventListener('gamepaddisconnected', atualizarLigados);
}
export const controlesLigados = () => ligados;
/** Os controles que o navegador já enxerga (só aparecem depois de apertar um botão neles). */
export const useControlesLigados = () => useSyncExternalStore(assinar, controlesLigados);
export const estadoDoControle = (indice: number) => pads().find(g => g.index === indice) ?? null;

export interface Opcoes { aoPausar?: () => void; aoAvisar?: (texto: string) => void }
type Tremor = 'gol' | 'falta' | 'trave';
const TREMOR: Record<Tremor, [ms: number, forte: number, fraco: number]> = { gol: [600, 1, 0.8], falta: [220, 0.7, 0.4], trave: [160, 0.4, 0.9] };
/** empurrão no analógico direito: por quanto tempo vale como drible na direção dele */
const EMPURRAO_MS = 110;

export class Controles {
  /** manche na tela: onde o dedo encostou e pra onde puxou (-1 a 1), em pixels da área */
  readonly manche = { ativo: false, x0: 0, y0: 0, x: 0, y: 0, correndo: false };
  private readonly setas = new Set<string>();
  private readonly teclas = new Set<string>();
  /** botões da tela: dedo -> botão */
  private readonly dedos = new Map<number, Botao>();
  /** toque mais curto que um quadro: conta uma vez mesmo assim */
  private breveTecla = 0;
  private breveDedo = 0;
  private dedoManche = -1;
  private readonly duplos = new Map<Fonte, Duplo>();
  private readonly empurroes = new Map<number, { dentro: boolean; ate: number; x: number; y: number }>();
  private readonly corridas = new Map<number, Toques>();
  private readonly pausados = new Set<number>();
  private readonly fim = new AbortController();

  constructor(private readonly area: HTMLElement, private readonly fontes: readonly Fonte[], private readonly op: Opcoes = {}) {
    const sinal = { signal: this.fim.signal };
    if (fontes.some(f => f === 'teclado' || f === 'tudo')) {
      addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]'))) return;
        if (e.code === 'KeyP') { if (!e.repeat) this.op.aoPausar?.(); return; }
        const b = TECLAS[e.code];
        if (!SETAS[e.code] && !b) return;
        // espaço também apertaria o botão da tela que estiver com foco
        e.preventDefault();
        if (b) { this.teclas.add(e.code); this.breveTecla |= BOTOES[b]; } else this.setas.add(e.code);
      }, sinal);
      addEventListener('keyup', e => { this.setas.delete(e.code); this.teclas.delete(e.code); }, sinal);
    }
    addEventListener('blur', () => this.soltarTudo(), sinal);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.soltarTudo(); }, sinal);
    addEventListener('gamepadconnected', e => this.op.aoAvisar?.(`Controle ligado: ${NOME_MARCA[marcaDe(e.gamepad.id)]} ${e.gamepad.index + 1}`), sinal);
    addEventListener('gamepaddisconnected', e => {
      this.op.aoAvisar?.(`Controle desligado: ${NOME_MARCA[marcaDe(e.gamepad.id)]} ${e.gamepad.index + 1}`);
      // era o de alguém que está jogando: para a partida em vez de deixar o jogador parado
      if (fontes.includes(`controle:${e.gamepad.index}`)) this.op.aoPausar?.();
    }, sinal);
    if (fontes.some(f => f === 'toque' || f === 'tudo')) this.ligarManche(sinal);
  }

  /** O dedo na metade esquerda da tela vira o manche, onde encostar. */
  private ligarManche(op: { signal: AbortSignal }) {
    const m = this.manche, area = this.area;
    area.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || this.dedoManche >= 0 || (e.target instanceof Element && e.target.closest('button'))) return;
      const r = area.getBoundingClientRect(), x = e.clientX - r.left;
      if (x > r.width * 0.5) return;
      this.dedoManche = e.pointerId;
      area.setPointerCapture(e.pointerId);
      m.ativo = true; m.x0 = x; m.y0 = e.clientY - r.top; m.x = 0; m.y = 0; m.correndo = false;
    }, op);
    area.addEventListener('pointermove', e => {
      if (e.pointerId !== this.dedoManche) return;
      const r = area.getBoundingClientRect(), x = (e.clientX - r.left - m.x0) / ALCANCE, y = -(e.clientY - r.top - m.y0) / ALCANCE, q = Math.hypot(x, y);
      // puxar além da borda do manche corre
      m.correndo = q > 1.45;
      m.x = q > 1 ? x / q : x; m.y = q > 1 ? y / q : y;
    }, op);
    const soltar = (e: PointerEvent) => {
      if (e.pointerId !== this.dedoManche) return;
      this.dedoManche = -1;
      m.ativo = false; m.x = 0; m.y = 0; m.correndo = false;
    };
    area.addEventListener('pointerup', soltar, op);
    area.addEventListener('pointercancel', soltar, op);
  }
  /** Botões da tela (Campo.tsx): dedo encostou e soltou. */
  apertar(dedo: number, b: Botao) { this.dedos.set(dedo, b); this.breveDedo |= BOTOES[b]; }
  soltar(dedo: number) { this.dedos.delete(dedo); }
  private soltarTudo() {
    this.setas.clear(); this.teclas.clear(); this.dedos.clear();
    this.breveTecla = 0; this.breveDedo = 0;
  }

  /** O comando de agora. Chamar uma vez por quadro em cada fonte. `comBola`: esta pessoa está com a bola. */
  ler(fonte: Fonte, comBola: boolean, agora = performance.now()): Comando {
    const c = { x: 0, y: 0, b: 0 };
    if (fonte === 'teclado' || fonte === 'tudo') this.somarTeclado(c);
    if (fonte === 'toque' || fonte === 'tudo') this.somarToque(c);
    if (fonte === 'tudo') {
      for (const g of pads()) if (!this.fontes.includes(`controle:${g.index}`)) this.somarControle(c, g, agora);
    } else if (fonte.startsWith('controle:')) {
      const g = estadoDoControle(Number(fonte.slice(9)));
      if (g) this.somarControle(c, g, agora);
    }
    const r = resolverDuplo(c.b, this.duplos.get(fonte) ?? { on: false, efeito: false }, comBola);
    this.duplos.set(fonte, r.duplo);
    const q = Math.hypot(c.x, c.y);
    if (q < 0.01 && !r.b) return PARADO;
    return { x: q > 1 ? c.x / q : c.x, y: q > 1 ? c.y / q : c.y, b: r.b };
  }
  private somarTeclado(c: Comando) {
    for (const k of this.setas) { const s = SETAS[k]!; c.x += s[0]; c.y += s[1]; }
    c.b |= this.breveTecla;
    this.breveTecla = 0;
    for (const k of this.teclas) c.b |= BOTOES[TECLAS[k]!];
  }
  private somarToque(c: Comando) {
    c.x += this.manche.x; c.y += this.manche.y;
    c.b |= this.breveDedo | (this.manche.correndo ? BOTOES.correr : 0);
    this.breveDedo = 0;
    for (const b of this.dedos.values()) c.b |= BOTOES[b];
  }
  private somarControle(c: Comando, g: Gamepad, agora: number) {
    const l = lerPad(g, mapa);
    let t = this.corridas.get(g.index);
    if (!t) this.corridas.set(g.index, t = { on: false, desde: -1e9, dobro: false });
    c.x += l.x; c.y += l.y; c.b |= dobrarCorrida(l.b, t, agora);
    if (l.pausa !== this.pausados.has(g.index)) {
      if (l.pausa) { this.pausados.add(g.index); this.op.aoPausar?.(); } else this.pausados.delete(g.index);
    }
    let e = this.empurroes.get(g.index);
    if (!e) this.empurroes.set(g.index, e = { dentro: false, ate: 0, x: 0, y: 0 });
    if (l.direito && !e.dentro) { e.ate = agora + EMPURRAO_MS; [e.x, e.y] = l.direito; }
    e.dentro = !!l.direito;
    if (agora < e.ate) { c.x = e.x; c.y = e.y; c.b |= BOTOES.drible; }
  }

  /** Treme o controle de quem joga com ele (todos, sem `fonte`). */
  vibrar(t: Tremor, fonte?: Fonte) {
    const [duration, strongMagnitude, weakMagnitude] = TREMOR[t];
    for (const g of pads()) {
      const dele = `controle:${g.index}` as const;
      if (fonte && fonte !== 'tudo' && fonte !== dele) continue;
      if (!this.fontes.includes('tudo') && !this.fontes.includes(dele)) continue;
      void g.vibrationActuator?.playEffect?.('dual-rumble', { duration, strongMagnitude, weakMagnitude }).catch(() => undefined);
    }
  }
  encerrar() { this.fim.abort(); this.soltarTudo(); }
}
/** arrasto (px) que vale o passo inteiro */
export const ALCANCE = 46;
