// Os céus (skybox) das pistas: cada um é um panorama de 360 graus pintado na hora num canvas, sem baixar imagem
// nenhuma, com as cores da pista e a luz que combinam com ele. Também monta o panorama de uma imagem do próprio usuário.
import { sorteador } from '../../bolinhas/mat';
import type { Ceu } from '../../bolinhas/tipos';

export interface Tema {
  /** cores do piso, uma por peça, em rodízio */
  piso: string[];
  muro: string;
  topo: string;
  borda: string;
  saia: string;
  /** enfeites que flutuam em volta */
  enfeite: string[];
  sol: string; solForca: number;
  /** luz que vem de cima e de baixo */
  ceuLuz: string; chaoLuz: string; ambiente: number;
}

export const TEMAS: Record<Ceu, Tema> = {
  dia: { piso: ['#4fb3ff', '#6fd36b', '#ffd34d', '#ff8f6b'], muro: '#ffffff', topo: '#ff5a5f', borda: '#ffffff', saia: '#2b6ea8', enfeite: ['#ffffff', '#ffe27a', '#8fd3ff'], sol: '#fff4d6', solForca: 2.4, ceuLuz: '#cfe9ff', chaoLuz: '#8fb98a', ambiente: 1.1 },
  entardecer: { piso: ['#ff9e5e', '#f2698b', '#b46be0', '#ffc65c'], muro: '#ffe9d6', topo: '#7a3fb0', borda: '#fff0dc', saia: '#6b2f63', enfeite: ['#ffb37a', '#d96fa0', '#7f5bc4'], sol: '#ffc48a', solForca: 2.6, ceuLuz: '#ffb7a8', chaoLuz: '#7a4a86', ambiente: 1.1 },
  noite: { piso: ['#5b7cff', '#38c6c6', '#9a6bff', '#4fd38d'], muro: '#c9d6ff', topo: '#ffe066', borda: '#dfe7ff', saia: '#1c2452', enfeite: ['#3a4a9a', '#5a4fb0', '#ffe9a0'], sol: '#cfdcff', solForca: 1.9, ceuLuz: '#8ea4ff', chaoLuz: '#2b2f5e', ambiente: 1.2 },
  espaco: { piso: ['#b06bff', '#3fd0ff', '#ff6bb3', '#7dff9e'], muro: '#e6dcff', topo: '#3fd0ff', borda: '#ffffff', saia: '#2a1450', enfeite: ['#7a6a9a', '#554a78', '#9a86c4'], sol: '#ffffff', solForca: 2.2, ceuLuz: '#b9a4ff', chaoLuz: '#3a2a6a', ambiente: 1.1 },
  doce: { piso: ['#ff9ccf', '#9be7ff', '#fff0a0', '#c9a6ff'], muro: '#ffffff', topo: '#ff6fae', borda: '#ffffff', saia: '#c4679a', enfeite: ['#ffd1e8', '#d6f3ff', '#fff3b8'], sol: '#fff0f6', solForca: 2.2, ceuLuz: '#ffe3f2', chaoLuz: '#d9b6ff', ambiente: 1.2 },
  vulcao: { piso: ['#ff7a3c', '#8f8a94', '#ffb03c', '#d9483b'], muro: '#5a4a50', topo: '#ffb03c', borda: '#ffd08a', saia: '#3a1a1c', enfeite: ['#3a2a30', '#5a2a2a', '#ff7a3c'], sol: '#ffb084', solForca: 2.2, ceuLuz: '#ff9a7a', chaoLuz: '#a02a1a', ambiente: 1.2 },
  fundodomar: { piso: ['#ffd98a', '#4fd6c4', '#ff8f8a', '#7ab8ff'], muro: '#e9fff8', topo: '#ff8f8a', borda: '#ffffff', saia: '#1a6a7a', enfeite: ['#ff9a8a', '#ffd08a', '#8affd6'], sol: '#d6fff4', solForca: 2, ceuLuz: '#9af0ff', chaoLuz: '#1f7a86', ambiente: 1.3 },
};

const L = 2048, A = 1024;
type G = CanvasRenderingContext2D;

function folha(): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  // os desenhos usam 2048 x 1024; no computador saem com o dobro do tamanho, pra não borrar
  const k = innerWidth > 900 ? 2 : 1;
  c.width = L * k; c.height = A * k;
  const g = c.getContext('2d') as G;
  g.scale(k, k);
  return [c, g];
}
function degrade(g: G, paradas: [number, string][]) {
  const d = g.createLinearGradient(0, 0, 0, A);
  for (const [p, c] of paradas) d.addColorStop(p, c);
  g.fillStyle = d;
  g.fillRect(0, 0, L, A);
}
/** Desenha também do outro lado da emenda, pra o panorama fechar sem corte. */
function emenda(x: number, r: number, f: (x: number) => void) {
  f(x);
  if (x - r < 0) f(x + L);
  if (x + r > L) f(x - L);
}
function brilho(g: G, x: number, y: number, r: number, cor: string, forca = 1) {
  emenda(x, r, xx => {
    const d = g.createRadialGradient(xx, y, 0, xx, y, r);
    d.addColorStop(0, cor); d.addColorStop(1, cor + '00');
    g.globalAlpha = forca; g.fillStyle = d;
    g.fillRect(xx - r, y - r, 2 * r, 2 * r);
    g.globalAlpha = 1;
  });
}
function disco(g: G, x: number, y: number, r: number, cor: string | CanvasGradient) {
  emenda(x, r, xx => { g.fillStyle = cor; g.beginPath(); g.arc(xx, y, r, 0, 7); g.fill(); });
}
/** Nuvem fofa: bolas com a parte de baixo mais escura. */
function nuvem(g: G, rand: () => number, x: number, y: number, t: number, claro: string, sombra: string) {
  const bolas = Array.from({ length: 9 }, () => ({ dx: (rand() - 0.5) * 3.4 * t, dy: -rand() * t * 0.55, r: t * (0.35 + rand() * 0.4) }));
  for (const b of bolas) disco(g, (x + b.dx + L) % L, y + b.dy + t * 0.14, b.r, sombra);
  for (const b of bolas) disco(g, (x + b.dx + L) % L, y + b.dy, b.r, claro);
}
function estrelas(g: G, rand: () => number, n: number, ate = A) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = 0.35 + rand() * 0.65;
    g.fillStyle = rand() < 0.15 ? '#ffd9a8' : rand() < 0.2 ? '#a8c8ff' : '#ffffff';
    const r = rand() < 0.05 ? 1.7 : 0.4 + rand() * 0.6;
    g.beginPath(); g.arc(rand() * L, rand() * ate, r, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
/** Fileira de montanhas em volta do horizonte (fecha na emenda). */
function montanhas(g: G, rand: () => number, base: number, alt: number, cor: string) {
  const f = [1, 2, 3, 5, 8, 13].map(k => ({ k, a: rand() / Math.sqrt(k), p: rand() * 7 }));
  g.fillStyle = cor;
  g.beginPath(); g.moveTo(0, A);
  for (let x = 0; x <= L; x += 8) {
    let h = 0;
    for (const o of f) h += o.a * Math.abs(Math.sin((x / L) * Math.PI * 2 * o.k + o.p));
    g.lineTo(x, base - h * alt);
  }
  g.lineTo(L, A); g.fill();
}

const PINTAR: Record<Ceu, (g: G, r: () => number) => void> = {
  dia(g, r) {
    degrade(g, [[0, '#1f7fe0'], [0.35, '#59b4ff'], [0.52, '#d4f0ff'], [0.62, '#a9def5'], [1, '#3f9fd6']]);
    brilho(g, 520, 250, 300, '#fff6cf'); disco(g, 520, 250, 46, '#fffbe6');
    for (let i = 0; i < 26; i++) { const y = 400 + r() * 170; nuvem(g, r, r() * L, y, 22 + (y - 380) * 0.2 + r() * 26, '#ffffff', '#cfe3f3'); }
    for (let i = 0; i < 18; i++) nuvem(g, r, r() * L, 680 + r() * 220, 40 + r() * 50, '#ffffff', '#cbe4f4');
  },
  entardecer(g, r) {
    degrade(g, [[0, '#2d2a6e'], [0.25, '#7a3f96'], [0.42, '#f0688a'], [0.52, '#ffb45e'], [0.6, '#ff8d5c'], [1, '#3a2560']]);
    brilho(g, 1000, 520, 480, '#fff0b0'); disco(g, 1000, 520, 84, '#fff3c4');
    for (let i = 0; i < 46; i++) {
      const y = 330 + r() * 260;
      g.globalAlpha = 0.35 + r() * 0.35; g.fillStyle = r() < 0.5 ? '#ffd0a0' : '#c65a92';
      const x = r() * L, w = 90 + r() * 260;
      emenda(x, w, xx => { g.beginPath(); g.ellipse(xx, y, w, 4 + r() * 9, 0, 0, 7); g.fill(); });
    }
    g.globalAlpha = 1;
    montanhas(g, r, 610, 60, '#5a2f6b'); montanhas(g, r, 680, 60, '#3d2154');
  },
  noite(g, r) {
    degrade(g, [[0, '#050a24'], [0.4, '#12205a'], [0.55, '#2d4a94'], [0.65, '#182a62'], [1, '#060b22']]);
    estrelas(g, r, 1500);
    for (let k = 0; k < 3; k++) for (let x = 0; x < L; x += 10) {
      const y = 300 + k * 46 + 40 * Math.sin((x / L) * Math.PI * 4 + k) + 18 * Math.sin((x / L) * Math.PI * 14 + k * 2);
      const d = g.createLinearGradient(0, y - 110, 0, y + 30);
      const cor = ['#4dffb8', '#5ad0ff', '#b98aff'][k] as string;
      d.addColorStop(0, cor + '00'); d.addColorStop(0.75, cor + '30'); d.addColorStop(1, cor + '00');
      g.fillStyle = d; g.fillRect(x, y - 110, 10, 140);
    }
    brilho(g, 1500, 210, 230, '#dfe8ff', 0.7); disco(g, 1500, 210, 62, '#f6f3e2');
    for (const [dx, dy, q] of [[-20, -14, 13], [18, 10, 17], [-8, 26, 9], [26, -24, 8]] as const) disco(g, 1500 + dx, 210 + dy, q, '#dcd7c0');
    montanhas(g, r, 640, 80, '#0f1a44');
  },
  espaco(g, r) {
    degrade(g, [[0, '#070314'], [0.5, '#160a33'], [1, '#05020f']]);
    for (let i = 0; i < 34; i++) brilho(g, r() * L, 180 + r() * 660, 130 + r() * 260, ['#7a2bd6', '#d62b8f', '#2b6cd6', '#2bd6c0'][i % 4] as string, 0.13 + r() * 0.12);
    estrelas(g, r, 2600);
    const planeta = (x: number, y: number, q: number, a: string, b: string) => {
      const d = g.createRadialGradient(x - q * 0.4, y - q * 0.4, q * 0.1, x, y, q);
      d.addColorStop(0, a); d.addColorStop(1, b);
      disco(g, x, y, q, d);
    };
    planeta(1450, 330, 120, '#ffd9a0', '#b0573a');
    g.strokeStyle = '#ffe6c0cc'; g.lineWidth = 12; g.beginPath(); g.ellipse(1450, 330, 215, 40, -0.3, -0.35, Math.PI + 0.35); g.stroke();
    g.strokeStyle = '#d6a0ff88'; g.lineWidth = 6; g.beginPath(); g.ellipse(1450, 330, 240, 48, -0.3, -0.35, Math.PI + 0.35); g.stroke();
    planeta(420, 480, 64, '#a8f0ff', '#2a5ab0'); planeta(760, 800, 170, '#ffb0e0', '#5a2a8a');
  },
  doce(g, r) {
    degrade(g, [[0, '#8ec9ff'], [0.35, '#d9c4ff'], [0.55, '#ffd9ec'], [0.7, '#ffc4e0'], [1, '#c9a6ff']]);
    const cores = ['#ff8a9a', '#ffc27a', '#fff08a', '#9af0a8', '#8accff', '#c49aff'];
    cores.forEach((c, i) => { g.globalAlpha = 0.6; g.strokeStyle = c; g.lineWidth = 17; g.beginPath(); g.arc(1350, 620, 330 - i * 16, Math.PI, 2 * Math.PI); g.stroke(); });
    g.globalAlpha = 1;
    for (let i = 0; i < 46; i++) { const c = i % 3; nuvem(g, r, r() * L, 470 + r() * 420, 30 + r() * 52, ['#ffffff', '#ffe3f2', '#e6f4ff'][c] as string, ['#f3cfe6', '#f7b8d8', '#c4defa'][c] as string); }
  },
  vulcao(g, r) {
    degrade(g, [[0, '#150a12'], [0.35, '#4a1420'], [0.52, '#d6482a'], [0.58, '#ff9a4a'], [0.66, '#7a1c18'], [1, '#2a0a0c']]);
    for (let i = 0; i < 40; i++) brilho(g, r() * L, 60 + r() * 360, 90 + r() * 190, '#2a1a22', 0.55);
    montanhas(g, r, 590, 90, '#4a1a20');
    for (const x of [380, 1240, 1780]) {
      g.fillStyle = '#2a1016'; g.beginPath(); g.moveTo(x - 210, 660); g.lineTo(x - 34, 410); g.lineTo(x + 34, 410); g.lineTo(x + 210, 660); g.fill();
      brilho(g, x, 400, 130, '#ffb04a', 0.9);
      g.strokeStyle = '#ff8a2a'; g.lineWidth = 9; g.beginPath(); g.moveTo(x, 412); g.quadraticCurveTo(x + 30, 500, x - 14, 560); g.lineTo(x + 20, 660); g.stroke();
    }
    g.fillStyle = '#2a0c10'; g.fillRect(0, 655, L, A);
    for (let i = 0; i < 60; i++) brilho(g, r() * L, 690 + r() * 320, 20 + r() * 90, '#ff6a2a', 0.5);
    for (let i = 0; i < 420; i++) { g.globalAlpha = 0.4 + r() * 0.6; disco(g, r() * L, r() * 620, 0.8 + r() * 1.8, r() < 0.5 ? '#ffcf7a' : '#ff7a3a'); }
    g.globalAlpha = 1;
  },
  fundodomar(g, r) {
    degrade(g, [[0, '#c4fff4'], [0.18, '#5fe0e6'], [0.5, '#1f9ab8'], [0.72, '#0f5f86'], [1, '#07304f']]);
    for (let i = 0; i < 26; i++) {
      const x = r() * L, w = 20 + r() * 60, k = (r() - 0.5) * 200;
      emenda(x, 300, xx => {
        const d = g.createLinearGradient(0, 0, 0, 640);
        d.addColorStop(0, '#ffffff50'); d.addColorStop(1, '#ffffff00');
        g.fillStyle = d; g.beginPath(); g.moveTo(xx, 0); g.lineTo(xx + w, 0); g.lineTo(xx + w * 2 + k, 640); g.lineTo(xx + k, 640); g.fill();
      });
    }
    montanhas(g, r, 720, 90, '#0e5676'); montanhas(g, r, 800, 80, '#0b4566');
    for (let i = 0; i < 26; i++) {
      const x = r() * L, y = 360 + r() * 300, t = 7 + r() * 15, s = r() < 0.5 ? 1 : -1;
      g.fillStyle = ['#0f6f90', '#ffb27a', '#ffe08a'][i % 3] as string;
      emenda(x, 60, xx => { g.beginPath(); g.ellipse(xx, y, t * 1.7, t * 0.8, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(xx - s * t * 1.4, y); g.lineTo(xx - s * t * 2.5, y - t * 0.8); g.lineTo(xx - s * t * 2.5, y + t * 0.8); g.fill(); });
    }
    g.lineWidth = 2;
    for (let i = 0; i < 240; i++) { g.strokeStyle = '#ffffff70'; g.beginPath(); g.arc(r() * L, r() * A, 2 + r() * 8, 0, 7); g.stroke(); }
  },
};

/** O panorama (2:1) de um céu pronto. */
export function pintarCeu(c: Ceu): HTMLCanvasElement {
  const [folhaC, g] = folha();
  PINTAR[c](g, sorteador(c.length * 977 + c.charCodeAt(0)));
  return folhaC;
}

/**
 * O panorama de uma imagem do usuário: 2:1 (foto 360) entra inteira; outra proporção entra duas vezes, a segunda
 * espelhada, pra dar a volta sem emenda.
 */
export function ceuDeImagem(im: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = L; c.height = A;
  const g = c.getContext('2d') as G;
  if (Math.abs(im.width / im.height - 2) < 0.12) { g.drawImage(im, 0, 0, L, A); return c; }
  const lado = L / 2, k = Math.max(lado / im.width, A / im.height);
  const w = lado / k, h = A / k;
  const sx = (im.width - w) / 2, sy = (im.height - h) / 2;
  g.drawImage(im, sx, sy, w, h, 0, 0, lado, A);
  g.translate(L, 0); g.scale(-1, 1);
  g.drawImage(im, sx, sy, w, h, 0, 0, lado, A);
  return c;
}
