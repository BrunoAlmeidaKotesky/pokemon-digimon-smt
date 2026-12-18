// Paleta real de uma imagem, sem navegador: quem lê os pixels é a tela (canvas, em fonte.ts).
//   1. Tira o fundo: transparente (render sem fundo) ou, sem transparência, a cor da borda (branco, cinza, qualquer
//      fundo liso), apagada por inundação a partir da borda. Arte com cenário (splash, carta) fica inteira, com mais
//      peso no meio, onde o personagem costuma estar.
//   2. Agrupa as cores (k-means no OKLab, com pesos) num resumo de até 12 cores, cada uma com a fração da área.
//   3. paletaDe(resumo, n) junta o resumo nas n cores principais: tira as manchas pequenas (contorno, brilho, serrilhado)
//      e junta as cores mais parecidas entre si até sobrarem n (ou menos, se o resto for quase igual).
// O resumo também diz de qual região é cada pixel na hora de recolorir (paletaComGrupos e regioes.ts).
// Os números (12 cores, 1%, ALFA, PESO_L) foram escolhidos olhando ~20 imagens reais de franquias diferentes
// (Pikachu: amarelo, marrom, preto e, com 5, o vermelho da bochecha; Lapras: o casco cinza separado do azul).
import { distancia, hexParaLab, labParaHex, rgbParaLab, type Lab } from './cor.ts';

/** Pixels RGBA de uma imagem já reduzida. */
export interface Amostra {
  data: ArrayLike<number>;
  w: number;
  h: number;
}
/** Uma cor da imagem e a fração da área (de 0 a 1) que ela ocupa. */
export interface CorPeso {
  hex: string;
  w: number;
}
/** Cores da imagem, da que mais aparece pra que menos aparece; os pesos somam 1. */
export type Resumo = CorPeso[];
export type Fundo = 'transparente' | 'borda' | 'cenario';

/** Lado maior da amostra: a imagem é reduzida a isso antes de ler os pixels. */
export const LADO_AMOSTRA = 96;
/** Cores do resumo guardado (bem mais do que o máximo do jogo: um detalhe pequeno, como a bochecha, ganha grupo próprio). */
export const K_RESUMO = 12;
/** Abaixo disso (fração da área), a cor é mancha: contorno serrilhado, brilho, sombra pequena. */
export const PESO_MINIMO = 0.01;
/** Cores a menos que isso (ΔE no OKLab) uma da outra viram uma só: de memória não dá pra separar. */
export const DISTINCAO = 0.04;
/**
 * Ao juntar, a distância é multiplicada pelo peso da menor das duas elevado a ALFA: área pequena junta mais fácil, e
 * duas áreas grandes de cores próximas (o casco cinza e o corpo azul da Lapras) continuam separadas.
 */
export const ALFA = 0.25;
/** Ao juntar, a diferença de claridade conta pela metade: luz e sombra da mesma cor juntam antes de cores diferentes. */
export const PESO_L = 0.5;
/** Tolerância (ΔE) pra um pixel contar como a cor do fundo na inundação. */
const TOLERANCIA_FUNDO = 0.08;
/** Pixels usados no agrupamento (amostra espaçada quando há mais). */
const MAX_PONTOS = 4000;

/** Tamanho da amostra: o lado maior vira LADO_AMOSTRA (imagem menor fica do tamanho que é). */
export function tamanhoAmostra(w: number, h: number, lado = LADO_AMOSTRA): { w: number; h: number } {
  const k = Math.min(1, lado / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Gerador com semente (mulberry32): o mesmo resumo sai igual no navegador e no Node. */
function gerador(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Peso de cada pixel (0 = fundo) e qual fundo foi achado. Transparente: o que tem pelo menos 3% da imagem transparente
 * é render sem fundo. Borda: mais da metade da borda numa cor só. Cenário: nenhum dos dois; o meio pesa mais.
 */
export function pesosDoFundo(a: Amostra, labs?: Lab[]): { pesos: Float32Array; fundo: Fundo } {
  const n = a.w * a.h;
  const pesos = new Float32Array(n);
  let transparentes = 0;
  for (let i = 0; i < n; i++) if ((a.data[i * 4 + 3] ?? 255) < 128) transparentes++;
  if (transparentes >= n * 0.03) {
    for (let i = 0; i < n; i++) pesos[i] = (a.data[i * 4 + 3] ?? 255) >= 160 ? 1 : 0;
    return { pesos, fundo: 'transparente' };
  }
  const lab = labs ?? labsDe(a);
  const borda: number[] = [];
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) if (x < 2 || y < 2 || x >= a.w - 2 || y >= a.h - 2) borda.push(y * a.w + x);
  }
  // a cor que mais se repete na borda (cada ponto conta quantos da borda estão perto dele)
  const passo = Math.max(1, Math.floor(borda.length / 200));
  const amostra = borda.filter((_, i) => i % passo === 0);
  let melhor = -1, vizinhos = 0;
  for (const i of amostra) {
    let c = 0;
    for (const j of amostra) if (distancia(lab[i]!, lab[j]!) < 0.05) c++;
    if (c > vizinhos) { vizinhos = c; melhor = i; }
  }
  if (melhor >= 0 && vizinhos >= amostra.length * 0.5) {
    const cor = lab[melhor]!;
    const fundo = new Uint8Array(n);
    const fila: number[] = [];
    for (const i of borda) if (distancia(lab[i]!, cor) < TOLERANCIA_FUNDO) { fundo[i] = 1; fila.push(i); }
    for (let k = 0; k < fila.length; k++) {
      const i = fila[k]!, x = i % a.w, y = (i - x) / a.w;
      const viz = [x > 0 ? i - 1 : -1, x < a.w - 1 ? i + 1 : -1, y > 0 ? i - a.w : -1, y < a.h - 1 ? i + a.w : -1];
      for (const j of viz) if (j >= 0 && !fundo[j] && distancia(lab[j]!, cor) < TOLERANCIA_FUNDO) { fundo[j] = 1; fila.push(j); }
    }
    let frente = 0;
    for (let i = 0; i < n; i++) { pesos[i] = fundo[i] ? 0 : 1; frente += pesos[i]!; }
    // a inundação comeu quase tudo (imagem de uma cor só, ou o personagem da cor do fundo): fica como cenário
    if (frente >= n * 0.03) return { pesos, fundo: 'borda' };
  }
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const dx = (x + 0.5) / a.w - 0.5, dy = (y + 0.5) / a.h - 0.5;
      pesos[y * a.w + x] = Math.exp(-(dx * dx + dy * dy) / (2 * 0.3 * 0.3));
    }
  }
  return { pesos, fundo: 'cenario' };
}

function labsDe(a: Amostra): Lab[] {
  const out: Lab[] = new Array(a.w * a.h);
  for (let i = 0; i < out.length; i++) out[i] = rgbParaLab([a.data[i * 4]! & 255, a.data[i * 4 + 1]! & 255, a.data[i * 4 + 2]! & 255]);
  return out;
}

/**
 * Resumo das cores da imagem: k-means com pesos no OKLab (início k-means++ com semente fixa), até `k` cores, da que
 * ocupa mais área pra que ocupa menos. Imagem sem nada na frente do fundo = resumo vazio.
 */
export function resumir(a: Amostra, k = K_RESUMO): { resumo: Resumo; fundo: Fundo } {
  const labs = labsDe(a);
  const { pesos, fundo } = pesosDoFundo(a, labs);
  const idx: number[] = [];
  for (let i = 0; i < pesos.length; i++) if (pesos[i]! > 0) idx.push(i);
  const passo = Math.max(1, Math.ceil(idx.length / MAX_PONTOS));
  const pts: Lab[] = [], ws: number[] = [];
  for (let j = 0; j < idx.length; j += passo) { pts.push(labs[idx[j]!]!); ws.push(pesos[idx[j]!]!); }
  return { resumo: agrupar(pts, ws, k), fundo };
}

/** k-means com pesos. Pontos iguais não viram dois grupos (o k-means++ para quando não há mais nada longe). */
export function agrupar(pts: readonly Lab[], ws: readonly number[], k: number, semente = 7): Resumo {
  if (!pts.length) return [];
  const rand = gerador(semente);
  const sorteio = (pesos: number[]) => {
    const tot = pesos.reduce((s, x) => s + x, 0);
    let r = rand() * tot;
    for (let i = 0; i < pesos.length; i++) { r -= pesos[i]!; if (r <= 0) return i; }
    return pesos.length - 1;
  };
  const centros: Lab[] = [pts[sorteio([...ws])]!];
  const d2 = pts.map(p => distancia(p, centros[0]!) ** 2);
  while (centros.length < k) {
    const pesos = d2.map((d, i) => d * ws[i]!);
    if (pesos.reduce((s, x) => s + x, 0) < 1e-9) break;
    const c = pts[sorteio(pesos)]!;
    centros.push(c);
    for (let i = 0; i < pts.length; i++) d2[i] = Math.min(d2[i]!, distancia(pts[i]!, c) ** 2);
  }
  const grupo = new Int32Array(pts.length).fill(-1);
  const k2 = centros.length;
  const massa = new Float64Array(k2), soma = new Float64Array(k2 * 3);
  for (let it = 0; it < 20; it++) {
    let mudou = false;
    for (let i = 0; i < pts.length; i++) {
      let g = 0, dm = Infinity;
      for (let c = 0; c < k2; c++) { const d = distancia(pts[i]!, centros[c]!); if (d < dm) { dm = d; g = c; } }
      if (grupo[i] !== g) { grupo[i] = g; mudou = true; }
    }
    massa.fill(0); soma.fill(0);
    for (let i = 0; i < pts.length; i++) {
      const g = grupo[i]!, w = ws[i]!, p = pts[i]!;
      soma[g * 3] = soma[g * 3]! + p[0] * w;
      soma[g * 3 + 1] = soma[g * 3 + 1]! + p[1] * w;
      soma[g * 3 + 2] = soma[g * 3 + 2]! + p[2] * w;
      massa[g] = massa[g]! + w;
    }
    for (let c = 0; c < k2; c++) if (massa[c]! > 0) centros[c] = [soma[c * 3]! / massa[c]!, soma[c * 3 + 1]! / massa[c]!, soma[c * 3 + 2]! / massa[c]!];
    if (!mudou) break;
  }
  const total = massa.reduce((s, x) => s + x, 0);
  return centros
    .map((c, i) => ({ hex: labParaHex(c), w: massa[i]! / total }))
    .filter(c => c.w > 0)
    .sort((x, y) => y.w - x.w);
}

/**
 * As `n` cores principais: sem as manchas (menos de PESO_MINIMO da área, a não ser que faltem cores), juntando sempre
 * as duas mais parecidas (custo de juntar(): média com peso, no OKLab) até sobrarem `n`, e depois as que ainda
 * estiverem a menos de DISTINCAO uma da outra (pode sobrar menos que `n`, nunca menos que 2 se houver 2).
 */
export const paletaDe = (resumo: Resumo, n: number): Resumo => paletaComGrupos(resumo, n).paleta;

/**
 * paletaDe() e em qual cor da paleta cada cor do resumo foi parar (`grupo[i]` = índice na paleta da cor `resumo[i]`):
 * é isso que diz de qual região é cada pixel na hora de recolorir (regioes.ts). Mancha que ficou de fora vai pra cor
 * da paleta mais perto dela.
 */
export function paletaComGrupos(resumo: Resumo, n: number): { paleta: Resumo; grupo: number[] } {
  const todas = resumo.map((c, i) => ({ ...c, i })).sort((x, y) => y.w - x.w);
  const grandes = todas.filter(c => c.w >= PESO_MINIMO);
  let cs = (grandes.length >= n ? grandes : todas.slice(0, n)).map(c => ({ lab: hexParaLab(c.hex), w: c.w, membros: [c.i] }));
  type C = (typeof cs)[number];
  /** custo de juntar duas cores: claridade pela metade, vezes o peso da menor elevado a ALFA */
  const juntar = (a: C, b: C) =>
    Math.hypot((a.lab[0] - b.lab[0]) * PESO_L, a.lab[1] - b.lab[1], a.lab[2] - b.lab[2]) * Math.min(a.w, b.w) ** ALFA;
  const par = (custo: (a: C, b: C) => number) => {
    let bi = 0, bj = 1, bd = Infinity;
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) { const d = custo(cs[i]!, cs[j]!); if (d < bd) { bd = d; bi = i; bj = j; } }
    }
    return { bi, bj, bd };
  };
  for (;;) {
    if (cs.length < 2) break;
    // com n cores ou menos, só junta o que for quase igual (pela distância de verdade)
    const sobra = cs.length <= n;
    const { bi, bj, bd } = par(sobra ? (a, b) => distancia(a.lab, b.lab) : juntar);
    if (sobra && (bd >= DISTINCAO || cs.length <= 2)) break;
    const a = cs[bi]!, b = cs[bj]!, w = a.w + b.w;
    const lab: Lab = [(a.lab[0] * a.w + b.lab[0] * b.w) / w, (a.lab[1] * a.w + b.lab[1] * b.w) / w, (a.lab[2] * a.w + b.lab[2] * b.w) / w];
    cs = cs.filter((_, i) => i !== bi && i !== bj);
    cs.push({ lab, w, membros: [...a.membros, ...b.membros] });
  }
  const total = cs.reduce((s, c) => s + c.w, 0) || 1;
  const finais = cs.map(c => ({ hex: labParaHex(c.lab), w: c.w / total, lab: c.lab, membros: c.membros })).sort((x, y) => y.w - x.w);
  const grupo = resumo.map(() => -1);
  finais.forEach((c, g) => { for (const i of c.membros) grupo[i] = g; });
  // as manchas que ficaram de fora: a cor da paleta mais perto
  resumo.forEach((c, i) => {
    if (grupo[i] !== -1 || !finais.length) return;
    const lab = hexParaLab(c.hex);
    let g = 0, dm = Infinity;
    finais.forEach((f, j) => { const d = distancia(lab, f.lab); if (d < dm) { dm = d; g = j; } });
    grupo[i] = g;
  });
  return { paleta: finais.map(c => ({ hex: c.hex, w: c.w })), grupo };
}

