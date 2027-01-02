// Comando da bolinha: teclado (setas ou WASD), dedo ou mouse arrastando na cena, e controle de videogame. Devolve pra
// onde inclinar: x pra direita, y pra frente, com tamanho até 1. No Empurra-empurra, também o impulso (espaço, botão A do
// controle ou o botão na tela, que chama impulsar()).
export interface Comando { x: number; y: number }
export interface Manche { ativo: boolean; x0: number; y0: number; x: number; y: number }

const TECLAS: Record<string, [number, number]> = {
  ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};
/** arrasto (px) que vale a inclinação inteira */
const ALCANCE = 60;

export class Controles {
  readonly manche: Manche = { ativo: false, x0: 0, y0: 0, x: 0, y: 0 };
  private readonly apertadas = new Set<string>();
  private dedo = -1;
  private readonly fim = new AbortController();

  private pediu = false;
  private apertado = false;

  /** `impulso`: o espaço é da bolinha (senão, continua rolando a página) */
  constructor(area: HTMLElement, private readonly impulso = false) {
    const op = { signal: this.fim.signal };
    const digitando = (e: Event) => e.target instanceof HTMLElement && !!e.target.closest('input,textarea,select,[contenteditable]');
    addEventListener('keydown', e => {
      if (impulso && e.code === 'Space' && !digitando(e)) { e.preventDefault(); if (!e.repeat) this.pediu = true; return; }
      if (!TECLAS[e.code] || digitando(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.apertadas.add(e.code);
    }, op);
    // o espaço solto em cima de um botão (tela cheia, céu) não pode clicar nele no meio da briga
    addEventListener('keyup', e => { if (impulso && e.code === 'Space' && !digitando(e)) e.preventDefault(); this.apertadas.delete(e.code); }, op);
    addEventListener('blur', () => this.apertadas.clear(), op);
    const m = this.manche;
    area.addEventListener('pointerdown', e => {
      if (this.dedo >= 0 || (e.target instanceof Element && e.target.closest('button,select,label,input,.bol-menu'))) return;
      this.dedo = e.pointerId;
      area.setPointerCapture(e.pointerId);
      const r = area.getBoundingClientRect();
      m.ativo = true; m.x0 = e.clientX - r.left; m.y0 = e.clientY - r.top; m.x = 0; m.y = 0;
    }, op);
    area.addEventListener('pointermove', e => {
      if (e.pointerId !== this.dedo) return;
      const r = area.getBoundingClientRect();
      let x = (e.clientX - r.left - m.x0) / ALCANCE, y = -(e.clientY - r.top - m.y0) / ALCANCE;
      const q = Math.hypot(x, y);
      if (q > 1) { x /= q; y /= q; }
      m.x = x; m.y = y;
    }, op);
    const soltar = (e: PointerEvent) => { if (e.pointerId === this.dedo) { this.dedo = -1; m.ativo = false; m.x = 0; m.y = 0; } };
    area.addEventListener('pointerup', soltar, op);
    area.addEventListener('pointercancel', soltar, op);
  }

  ler(): Comando {
    let x = this.manche.x, y = this.manche.y;
    for (const k of this.apertadas) { const t = TECLAS[k] as [number, number]; x += t[0]; y += t[1]; }
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g) continue;
      const a = g.axes[0] ?? 0, b = g.axes[1] ?? 0;
      if (Math.hypot(a, b) > 0.18) { x += a; y -= b; }
      if (g.buttons[12]?.pressed) y += 1;
      if (g.buttons[13]?.pressed) y -= 1;
      if (g.buttons[14]?.pressed) x -= 1;
      if (g.buttons[15]?.pressed) x += 1;
    }
    const q = Math.hypot(x, y);
    return q > 1 ? { x: x / q, y: y / q } : { x, y };
  }
  impulsar() { this.pediu = true; }
  /** Pediram o impulso desde a última pergunta? */
  lerImpulso(): boolean {
    let on = false;
    if (this.impulso) for (const g of navigator.getGamepads?.() ?? []) if (g && [0, 1, 2, 3, 5, 7].some(b => g.buttons[b]?.pressed)) on = true;
    const r = this.pediu || (on && !this.apertado);
    this.apertado = on; this.pediu = false;
    return r;
  }
  encerrar() { this.fim.abort(); }
}
