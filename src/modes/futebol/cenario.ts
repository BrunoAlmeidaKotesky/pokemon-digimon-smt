// O lugar do jogo, que cresce com a quantidade de gente: quadra de bairro, arena e estádio. Tudo o que fica atrás do
// campo está a uma distância fixa da câmera (ela só anda de lado), então cada fileira é desenhada uma vez, num pedaço que
// se repete, e a cada quadro só é carimbada no lugar.
import { placasPadrao } from '../../futebol/placas';
import type { Campo } from '../../futebol/tipos';
import type { Camera } from './camera';
import { ola, type Festa } from './festa';
import { nivelPara, tela, type Niveis } from './figuras';

/** Sorteio simples e repetível: o mesmo lugar sai igual em todos os aparelhos. */
export function sorteio(semente: number) {
  let s = (Math.abs(Math.floor(semente)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
type Pintor = (g: CanvasRenderingContext2D, k: number, w: number, h: number) => void;
interface Faixa {
  /** distância (y do campo), altura da base e pedaço que se repete, em passos */
  y: number; z: number; passo: number; alt: number; desloca: number;
  /** quanto pula com a torcida, e em que compasso */
  pula: number; fase: number;
  /** em quantos pedaços a ola divide a fileira: um por personagem, pra não cortar ninguém */
  partes?: number;
  /** tampada pela fileira da frente: não desenha */
  some?: boolean;
  c: HTMLCanvasElement;
}
/** uma fileira da arquibancada: onde ela está em `faixas` (são duas metades), a distância, a altura e o quanto escurece */
interface Fila { onde: number; n: number; y: number; z: number; sombra: number }
/** personagens diferentes na arquibancada: mais que isso só pesa pra baixar. Com menos que `MINIMO`, fica a torcida comum */
export const TORCEDORES = 28;
const MINIMO = 6;
/** a fileira de personagens: pedaço que se repete, lugares em cada metade dela e altura, em passos */
const BLOCO = 54, POR_METADE = 12, ALT_FILA = 3.7;
const PELES = ['#f2c9a1', '#d9a073', '#a9714b', '#7a4d33', '#f6dcc2'];
const CAMISAS = ['#e2574c', '#f0c04a', '#4b8fe0', '#e9ebf2', '#8467d8', '#55b56c', '#e08bb8', '#3c4258'];
const CORES_PLACA = ['#1f2a6b', '#b3202f', '#0f141f', '#a87400', '#1c6b46', '#5a2a86', '#0d6e86'] as const;
/** altura das placas e da letra delas, em passos */
const PLACA = 2.5, LETRA = 1.6, FONTE_PLACA = `700 ${LETRA}px "Chakra Petch","Segoe UI","Segoe UI Emoji",sans-serif`;
/** o pedaço que se repete não passa disto em pixels: tela larga demais falha em celular */
const MAX_LARGURA = 8192;
const FAIXAS = ['RAÇA E CORAÇÃO', 'ATÉ O APITO FINAL', 'AQUI É CASA CHEIA', 'NUNCA PARE DE CANTAR'];
export const CORES_CHAO = {
  quadra: { fora: '#a9603f', a: '#3f9a6b', b: '#3f9a6b', perto: '#8b4d33', ceu: ['#6fb6ea', '#d8ecf6'] },
  arena: { fora: '#3c9a50', a: '#4cb464', b: '#3a9a50', perto: '#2f7f46', ceu: ['#4f9fe0', '#cfe6f5'] },
  estadio: { fora: '#22733f', a: '#33955a', b: '#237a46', perto: '#103a26', ceu: ['#070b1e', '#1c2850'] },
} as const;

export class Cenario {
  private readonly faixas: Faixa[] = [];
  private readonly pontas: { x: number; y: number; z: number; cor: number; quem: number; pe: boolean }[] = [];
  readonly cores;
  private readonly filas: Fila[] = [];

  constructor(private readonly campo: Campo, cam: Camera, private readonly dpr: number, semente: number, private readonly mensagens: readonly string[], /** personagens da torcida; a lista enche enquanto eles carregam */ private readonly plateia: readonly Niveis[] = []) {
    this.cores = CORES_CHAO[campo.cenario];
    const r = sorteio(semente + 7), P = campo.P;
    if (campo.cenario === 'quadra') this.quadra(cam, r, P);
    else if (campo.cenario === 'arena') this.arena(cam, r, P);
    else this.estadio(cam, r, P);
    this.vestir(cam);
    if (campo.cenario !== 'quadra') {
      const filas = campo.cenario === 'arena' ? 5 : 10;
      // do fundo pra frente e de fora pra dentro: quem está mais perto fica por cima
      for (let y = Math.ceil(P + 3); y > -6; y -= 1.5) for (let i = filas - 1; i >= 0; i--) this.pontas.push({ x: 1 + i * 1.3, y: y + r() * 0.5, z: 1 + i * 1.05, cor: Math.floor(r() * 4), quem: Math.floor(r() * 1e4), pe: false });
      for (const [n, p] of this.pontas.entries()) { const i = filas - 1 - (n % filas), j = Math.floor(n / filas); p.pe = !(i % 2) && !((j + i / 2) % 2); }
    }
  }

  /**
   * Troca a torcida comum por personagens. Cada um ocupa o lugar de duas pessoas e de duas fileiras, senão só apareceriam
   * as cabeças, umas por cima das outras.
   */
  vestir(cam: Camera) {
    const n = this.plateia.length, r = sorteio(this.campo.L * 7 + n), postos: { x: number; fila: number; quem: number }[] = [];
    if (n < MINIMO) return;
    const vao = BLOCO / POR_METADE, pulaFila = this.campo.cenario === 'quadra' ? 1 : 2;
    for (const f of this.filas) for (const par of [0, 1]) {
      if (f.n % pulaFila) { this.faixas[f.onde + par]!.some = true; continue; }
      const desloca = (f.n / pulaFila) * 1.3 + (par * vao) / 2;
      const gente = Array.from({ length: POR_METADE }, (_, i) => {
        // cada lugar fica com quem está mais longe dali: o mesmo personagem não aparece duas vezes perto
        const x = (i + 0.5) * vao + desloca, longe = Array.from({ length: n }, () => 99 + r());
        for (const p of postos) { const d = Math.abs(p.x - x) % BLOCO; longe[p.quem] = Math.min(longe[p.quem]!, Math.min(d, BLOCO - d) + Math.abs(p.fila - f.n) * 1.5); }
        const quem = longe.indexOf(Math.max(...longe));
        postos.push({ x, fila: f.n, quem });
        return { f: this.plateia[quem]!, x: (i + 0.5) * vao + (r() - 0.5) * 0.5, alt: 2.8 + r() * 0.5, vira: r() < 0.5 ? -1 : 1 };
      });
      this.faixas[f.onde + par] = this.pintada(cam, f.y, f.z, BLOCO, ALT_FILA, (g, k) => {
        for (const p of gente) {
          const im0 = p.f.niveis[0]!, e = Math.min(p.alt, (3.9 * im0.height) / im0.width), w = (e * im0.width) / im0.height, im = nivelPara(p.f, e * k);
          g.save(); g.translate(p.x, ALT_FILA); g.scale(p.vira, 1); g.drawImage(im, -w / 2, -e, w, e); g.restore();
        }
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = `rgb(12 16 38/${f.sombra})`; g.fillRect(0, 0, BLOCO, ALT_FILA);
      }, { desloca, pula: 1, fase: par * Math.PI + f.z * 0.9, partes: POR_METADE });
    }
  }
  /** Desenha uma faixa a `y` passos de distância; `passo` é o tamanho do pedaço que se repete. */
  private faixa(...a: Parameters<Cenario['pintada']>) { this.faixas.push(this.pintada(...a)); }
  private pintada(cam: Camera, y: number, z: number, passo: number, alt: number, pintar: Pintor, extra: Partial<Faixa> = {}): Faixa {
    const k = cam.f / cam.prof(y, z), q = Math.min(1, MAX_LARGURA / (passo * k)), [c, g] = tela(passo * k * q, alt * k * q);
    g.save();
    g.scale(c.width / passo, c.height / alt);
    pintar(g, k, passo, alt);
    g.restore();
    return { y, z, passo, alt, desloca: 0, pula: 0, fase: 0, c, ...extra };
  }
  /** Uma fileira de gente em dois pedaços, pra metade pular de cada vez. */
  private gente(cam: Camera, r: () => number, y: number, z: number, chance: number, sombra: number, fila: number) {
    const passo = 36, lugares = Math.floor(passo / 1.05);
    this.filas.push({ onde: this.faixas.length, n: fila, y, z, sombra });
    const pessoas = Array.from({ length: lugares }, (_, i) => ({ x: (i + 0.5) * (passo / lugares) + (r() - 0.5) * 0.25, t: r(), pele: PELES[Math.floor(r() * 5)]!, cor: CAMISAS[Math.floor(r() * 8)]!, a: 0.9 + r() * 0.25, braco: r() }));
    for (const par of [0, 1]) {
      this.faixa(cam, y, z, passo, 2.6, g => {
        g.lineCap = 'round';
        pessoas.forEach((p, i) => {
          if (i % 2 !== par || p.t > chance) return;
          const topo = 2.6 - 1.75 * p.a;
          g.fillStyle = p.cor;
          if (p.braco < 0.16) {
            g.strokeStyle = p.cor; g.lineWidth = 0.2;
            g.beginPath(); g.moveTo(p.x - 0.3, topo + 0.85); g.lineTo(p.x - 0.5, topo - 0.1); g.moveTo(p.x + 0.3, topo + 0.85); g.lineTo(p.x + 0.5, topo - 0.1); g.stroke();
          }
          g.beginPath(); g.roundRect(p.x - 0.42, topo + 0.6, 0.84, 2, 0.3); g.fill();
          g.fillStyle = p.pele;
          g.beginPath(); g.arc(p.x, topo + 0.3, 0.33, 0, 7); g.fill();
        });
        // quem está mais longe fica mais escuro: o campo aparece mais
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = `rgb(12 16 38/${sombra})`; g.fillRect(0, 0, passo, 2.6);
      }, { desloca: (z * 7.3) % passo, pula: 1, fase: par * Math.PI + z * 0.9 });
    }
  }
  private degraus(cam: Camera, r: () => number, y0: number, z0: number, filas: number, sombra: number, cor: string, chance: number) {
    for (let i = filas - 1; i >= 0; i--) {
      const y = y0 + i * 1.3, z = z0 + i * 1.15;
      this.faixa(cam, y + 0.6, z - 1.3, 12, 2.5, g => { g.fillStyle = cor; g.fillRect(0, 0, 12, 2.5); g.fillStyle = '#ffffff12'; g.fillRect(0, 0, 12, 0.12); });
      this.gente(cam, r, y, z, chance, sombra + i * 0.012, i);
    }
  }
  private placas(cam: Camera, y: number, brilho: boolean, z = 0) {
    // cada placa tem o tamanho da mensagem; com poucas, a lista se repete trocando de cor
    const m = this.mensagens, medida = tela(1, 1)[1];
    medida.font = FONTE_PLACA.replace(String(LETRA), '100');
    const largura = m.map(t => Math.max(9, (medida.measureText(t).width / 100) * LETRA + 2.6)), voltas = Math.ceil(6 / m.length);
    const placas = Array.from({ length: m.length * voltas }, (_, i) => ({ texto: m[i % m.length]!, w: largura[i % m.length]!, cor: CORES_PLACA[i % CORES_PLACA.length]! }));
    // a última encosta na primeira: cor repetida juntaria as duas
    if (placas.length > 1 && placas.at(-1)!.cor === placas[0]!.cor) placas.at(-1)!.cor = CORES_PLACA[3];
    const total = placas.reduce((s, x) => s + x.w, 0);
    this.faixa(cam, y, z, total, PLACA, g => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONTE_PLACA;
      let x = 0;
      for (const { texto, w, cor } of placas) {
        g.fillStyle = cor; g.fillRect(x, 0, w + 0.05, PLACA);
        g.fillStyle = '#ffffff30'; g.fillRect(x, 0, 0.12, PLACA);
        g.fillStyle = brilho ? '#fff' : '#ffffffe8'; g.fillText(texto, x + w / 2, PLACA * 0.54, w - 1);
        x += w;
      }
      g.fillStyle = '#ffffff40'; g.fillRect(0, 0, total, 0.12);
    });
  }

  private quadra(cam: Camera, r: () => number, P: number) {
    // prédios ao longe, casas, muro, gente em pé e o alambrado na frente
    this.faixa(cam, P + 46, -2, 120, 34, (g, _k, w, h) => {
      for (let x = 0; x < w;) {
        const l = Math.min(w - x, 7 + r() * 7), a = 12 + r() * 20;
        g.fillStyle = ['#93a9c4', '#a3b4c9', '#8799b5', '#b0b9c9'][Math.floor(r() * 4)]!;
        g.fillRect(x, h - a, l, a);
        g.fillStyle = '#ffffff50';
        for (let j = h - a + 1.4; j < h - 2; j += 2.3) for (let i = x + 1; i < x + l - 1.2; i += 1.9) if (r() < 0.7) g.fillRect(i, j, 0.9, 1.1);
        x += l + r() * 1.5;
      }
    });
    this.faixa(cam, P + 17, -1, 84, 15, (g, _k, w, h) => {
      const paredes = ['#e9c58d', '#d98e73', '#9cc4b2', '#e6dccb', '#c9a5c9', '#8fb3d6'];
      for (let x = 0, i = 0; x < w - 5; i++) {
        const l = Math.min(w - x - 0.4, 8 + r() * 5), a = 6.5 + r() * 5, t = h - a;
        g.fillStyle = paredes[(i * 5 + 1) % 6]!; g.fillRect(x, t, l, a);
        g.fillStyle = '#a4513a';
        g.beginPath(); g.moveTo(x - 0.5, t + 0.1); g.lineTo(x + l / 2, t - 2.2); g.lineTo(x + l + 0.5, t + 0.1); g.fill();
        g.fillStyle = '#3f5670';
        for (let v = x + 1.2; v < x + l - 2; v += 3) { g.fillRect(v, t + 1.5, 1.6, 1.7); g.fillStyle = '#ffffff90'; g.fillRect(v + 0.7, t + 1.5, 0.14, 1.7); g.fillStyle = '#3f5670'; }
        x += l + 0.9;
        if (r() < 0.5 && x < w - 4) {
          g.fillStyle = '#6b4a2f'; g.fillRect(x + 1.1, h - 6, 0.5, 6);
          g.fillStyle = '#3f8a4b'; for (let j = 0; j < 5; j++) { g.beginPath(); g.arc(x + 0.5 + r() * 1.9, h - 6 - r() * 2.4, 1.3, 0, 7); g.fill(); }
          x += 2.8;
        }
      }
    });
    this.faixa(cam, P + 8, 0, 60, 3.6, (g, _k, w, h) => {
      g.fillStyle = '#cfc6b4'; g.fillRect(0, 0, w, h);
      // mural pintado: formas grandes, sem palavra nenhuma
      for (let i = 0; i < 26; i++) { g.fillStyle = ['#e4573d', '#2f86c9', '#f2b632', '#3aa272', '#8c5bc0'][Math.floor(r() * 5)]!; g.globalAlpha = 0.75; g.beginPath(); if (i % 2) g.arc(r() * w, h, 0.8 + r() * 1.9, Math.PI, 0); else { const x = r() * w; g.moveTo(x, h); g.lineTo(x + 1.6, 0.9 + r()); g.lineTo(x + 3.2, h); } g.fill(); }
      g.globalAlpha = 1; g.fillStyle = '#b3a995'; g.fillRect(0, 0, w, 0.3);
    });
    // num degrau, que em pé no chão as placas tampariam todo mundo
    this.gente(cam, r, P + 6.4, 2.5, 0.3, 0.22, 1);
    this.faixa(cam, P + 5.7, 0, 12, 2.6, g => { g.fillStyle = '#a99f8b'; g.fillRect(0, 0, 12, 2.6); g.fillStyle = '#ffffff30'; g.fillRect(0, 0, 12, 0.14); });
    this.gente(cam, r, P + 5, 1.3, 0.2, 0.12, 0);
    this.faixa(cam, P + 3.4, 0, 24, 7, (g, _k, w, h) => {
      g.strokeStyle = '#e8eef280'; g.lineWidth = 0.045;
      g.beginPath();
      for (let x = -h; x < w + h; x += 0.62) { g.moveTo(x, 0); g.lineTo(x + h, h); g.moveTo(x, h); g.lineTo(x + h, 0); }
      g.stroke();
      g.fillStyle = '#5d6f7c'; for (const x of [0, 8, 16]) g.fillRect(x, 0, 0.28, h);
      g.fillRect(0, 0, w, 0.24); g.fillRect(0, h * 0.5, w, 0.16); g.fillRect(0, h - 0.24, w, 0.24);
    });
    // na quadra, as placas ficam penduradas no alambrado
    this.placas(cam, P + 3.3, false);
  }
  private arena(cam: Camera, r: () => number, P: number) {
    this.faixa(cam, P + 40, -2, 90, 22, (g, _k, w, h) => {
      for (let i = 0; i < 46; i++) { const a = 1.8 + r() * 2.6; g.fillStyle = ['#3f7f52', '#4b9160', '#356f48'][i % 3]!; g.beginPath(); g.arc(a + r() * (w - a * 2), h - 7 - r() * 4, a, 0, 7); g.fill(); g.fillRect(i * 2, h - 7, 2.1, 7); }
    });
    // cobertura em lona e os postes dela
    const y0 = P + 6.2, n = 8, yc = y0 + n * 1.3 + 1, zc = n * 1.15 + 1;
    this.faixa(cam, yc, zc - 1, 20, 7.5, (g, _k, w) => {
      g.fillStyle = '#d5dbe6'; g.fillRect(0, 4, w, 3.5);
      g.fillStyle = '#5b6678'; for (const x of [0, 10]) g.fillRect(x, 1, 0.4, 6.5);
      for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f4f6fa' : '#e2574c'; g.beginPath(); g.moveTo(i * 5, 0.3); g.lineTo(i * 5 + 5, 0.3); g.lineTo(i * 5 + 5, 2); g.quadraticCurveTo(i * 5 + 2.5, 3.1, i * 5, 2); g.fill(); }
    });
    this.degraus(cam, r, y0, 1.6, n, 0.1, '#55617a', 0.72);
    this.faixa(cam, y0 - 0.5, 0, 12, 1.9, g => { g.fillStyle = '#6b778f'; g.fillRect(0, 0, 12, 1.9); });
    this.placas(cam, P + 4, false);
  }
  private estadio(cam: Camera, r: () => number, P: number) {
    const y0 = P + 7, n1 = 9, n2 = 9, y2 = y0 + n1 * 1.3 + 1.5, z2 = 1.8 + n1 * 1.15 + 3.2;
    // cobertura com refletores
    this.faixa(cam, y2 + n2 * 1.3 + 1, z2 + n2 * 1.15 - 1, 30, 9, (g, _k, w) => {
      g.fillStyle = '#141b36'; g.fillRect(0, 4, w, 5);
      g.fillStyle = '#2b3661'; g.fillRect(0, 2.4, w, 1.8);
      for (let i = 0; i < 10; i++) {
        const x = 1.5 + i * 3, b = g.createRadialGradient(x, 3.3, 0.1, x, 3.3, 2.3);
        b.addColorStop(0, '#ffffff'); b.addColorStop(0.25, '#fff6d8b0'); b.addColorStop(1, '#fff6d800');
        g.fillStyle = b; g.fillRect(x - 2.3, 1, 4.6, 4.6);
      }
    });
    this.degraus(cam, r, y2, z2, n2, 0.3, '#1b2346', 0.95);
    // o anel de cima, com faixas da torcida penduradas
    this.faixa(cam, y2 - 0.6, z2 - 3.6, 88, 3.6, (g, _k, w, h) => {
      g.fillStyle = '#222c57'; g.fillRect(0, 0, w, h); g.fillStyle = '#3d4b86'; g.fillRect(0, 0, w, 0.35);
      // com mensagens escritas pelo host, as faixas da torcida também são dele
      const m = this.mensagens;
      (placasPadrao(m) ? FAIXAS : FAIXAS.map((_, i) => m[i % m.length]!)).forEach((t, i) => {
        g.fillStyle = ['#b3202f', '#f4f5f8', '#1f4fa8', '#e0a81a'][i]!; g.fillRect(i * 22 + 3, 0.7, 16, 2.2);
        g.fillStyle = i % 2 ? '#141b36' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 1.35px "Chakra Petch","Segoe UI",sans-serif';
        g.fillText(t, i * 22 + 11, 1.88, 15);
      });
    });
    this.degraus(cam, r, y0, 1.8, n1, 0.16, '#28325c', 0.97);
    this.faixa(cam, y0 - 0.6, 0, 12, 2.1, g => { g.fillStyle = '#2d3866'; g.fillRect(0, 0, 12, 2.1); });
    this.placas(cam, P + 4.6, true);
  }

  /** onde o chão termina na tela */
  horizonte(cam: Camera) { return Math.ceil(cam.sy(this.campo.P + (this.campo.cenario === 'quadra' ? 8 : 4.6), 0)); }
  /** Céu, construções, torcida e, antes das placas, a festa dela. `animo`: 0 parado, 1 festa de gol; `onda`: com a ola. */
  fundo(g: CanvasRenderingContext2D, cam: Camera, t: number, animo: number, festa: Festa, onda: boolean) {
    const chao = this.horizonte(cam);
    const grad = g.createLinearGradient(0, 0, 0, chao);
    grad.addColorStop(0, this.cores.ceu[0]); grad.addColorStop(1, this.cores.ceu[1]);
    g.fillStyle = grad; g.fillRect(0, 0, cam.W, chao);
    for (const a of this.faixas) {
      if (a.some) continue;
      // as placas são sempre a última faixa
      if (a === this.faixas.at(-1)) festa.desenhar(g, cam, t, animo);
      const k = cam.f / cam.prof(a.y, a.z), w = a.passo * k, h = a.alt * k;
      const pulo = a.pula ? Math.abs(Math.sin(t * (2.2 + animo * 7) + a.fase)) * (0.05 + animo * 0.75) * k : 0;
      const base = cam.sy(a.y, a.z) - pulo;
      if (base < 0 || base - h > cam.H) continue;
      const passo = a.passo * k, x0 = cam.W / 2 + (a.desloca - cam.x) * k;
      // na festa, cada pedaço da fileira pula na vez dele: a onda corre a arquibancada
      const n = onda && a.pula && animo > 0.05 ? a.partes ?? 6 : 1;
      for (let x = x0 - Math.ceil(x0 / passo) * passo; x < cam.W; x += passo) {
        if (n === 1) { g.drawImage(a.c, Math.round(x), Math.round(base - h), Math.ceil(w) + 1, h); continue; }
        for (let i = 0; i < n; i++) {
          const px = x + (passo * i) / n;
          if (px > cam.W || px + passo / n < 0) continue;
          const y = base - h - ola(cam.x + (px + passo / n / 2 - cam.W / 2) / k, t, this.campo.L) * animo * 1.5 * k;
          g.drawImage(a.c, (a.c.width * i) / n, 0, a.c.width / n, a.c.height, Math.round(px), Math.round(y), Math.ceil(passo / n) + 1, h);
        }
      }
    }
    festa.naCerca(g, cam, t, animo);
  }
  /** Atrás dos gols: arquibancada (ou alambrado), só quando aparece. */
  lados(g: CanvasRenderingContext2D, cam: Camera, t: number, animo: number) {
    const { L, P } = this.campo;
    for (const s of [-1, 1] as const) {
      const borda = s < 0 ? -6.5 : L + 6.5, perto = cam.p(borda, P + 3, 0).x;
      if (s < 0 ? perto < 0 : perto > cam.W) continue;
      if (this.campo.cenario === 'quadra') {
        g.fillStyle = this.cores.perto;
        cam.pol(g, [[borda, -12, 0], [borda + s * 40, -12, 0], [borda + s * 40, P + 3.4, 0], [borda, P + 3.4, 0]]);
        g.strokeStyle = '#5d6f7c'; g.lineWidth = Math.max(1, 0.2 * cam.k(P / 2));
        g.beginPath();
        for (let y = -10; y <= P + 3.4; y += 6) cam.seg(g, borda, y, 0, borda, y, 7);
        for (const z of [0.1, 3.5, 7]) cam.seg(g, borda, -12, z, borda, P + 3.4, z);
        g.stroke();
        g.strokeStyle = '#e8eef255'; g.lineWidth = Math.max(0.6, 0.04 * cam.k(P / 2));
        g.beginPath();
        for (let y = -12; y < P + 3; y += 1.1) { cam.seg(g, borda, y, 0, borda, y + 3.5, 7); cam.seg(g, borda, y, 7, borda, y + 3.5, 0); }
        g.stroke();
        continue;
      }
      const filas = this.campo.cenario === 'arena' ? 5 : 10;
      g.fillStyle = this.campo.cenario === 'arena' ? '#55617a' : '#232c55';
      cam.pol(g, [[borda, -12, 0], [borda + s * filas * 1.35, -12, filas * 1.1], [borda + s * filas * 1.35, P + 4, filas * 1.1], [borda, P + 4, 0]]);
      if (this.plateia.length >= MINIMO) this.plateiaAoLado(g, cam, s, borda, t, animo);
      else for (let c = 0; c < 4; c++) {
        g.fillStyle = ['#c9564d', '#4b79bd', '#d8c9a8', '#7f6bb8'][c]!;
        g.beginPath();
        for (const p of this.pontas) {
          if (p.cor !== c) continue;
          const q = cam.p(borda + s * p.x, p.y, p.z + Math.abs(Math.sin(t * (2 + animo * 7) + p.x + p.y)) * animo * 0.7);
          if (q.x < -20 || q.x > cam.W + 20) continue;
          const a = 0.42 * q.k;
          g.moveTo(q.x + a, q.y); g.arc(q.x, q.y, a, 0, 6.3);
        }
        g.fill();
      }
      g.fillStyle = '#1f2a6b';
      cam.pol(g, [[borda, -12, 0], [borda, P + 4, 0], [borda, P + 4, 1.5], [borda, -12, 1.5]]);
      g.fillStyle = '#ffffff55';
      cam.pol(g, [[borda, -12, 1.4], [borda, P + 4, 1.4], [borda, P + 4, 1.5], [borda, -12, 1.5]]);
    }
  }
  /** Os personagens atrás do gol, um a um: esse lado a câmera vê de viés, não dá pra assar a fileira. */
  private plateiaAoLado(g: CanvasRenderingContext2D, cam: Camera, s: number, borda: number, t: number, animo: number) {
    for (const p of this.pontas) {
      if (!p.pe) continue;
      const q = cam.p(borda + s * p.x, p.y, p.z - 0.9 + Math.abs(Math.sin(t * (2 + animo * 7) + p.x + p.y)) * animo * 0.9);
      if (q.x < -3 * q.k || q.x > cam.W + 3 * q.k) continue;
      const f = this.plateia[p.quem % this.plateia.length]!, a = f.niveis[0]!, h = Math.min(2.7, (3.2 * a.height) / a.width) * q.k, w = (h * a.width) / a.height;
      g.drawImage(nivelPara(f, h), q.x - w / 2, q.y - h, w, h);
    }
  }
  bytes() { return this.faixas.reduce((s, a) => s + a.c.width * a.c.height * 4, 0) * (this.dpr ? 1 : 0); }
}
