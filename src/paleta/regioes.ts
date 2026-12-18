// Recolorir a figura no modo Paleta, sem navegador (a tela só põe o resultado num canvas). Duas partes separadas:
//   1. O mapa: de qual região é cada pixel. mapaDosPixels lê a imagem (já reduzida a LADO_MAPA) e diz, pra cada pixel,
//      de qual cor do resumo ele é (a mais perto no OKLab, como no k-means de extrair.ts), a claridade e a opacidade
//      dele; o fundo removido (a mesma conta da paleta, pesosDoFundo) fica de fora. regioesDe junta as cores do resumo
//      nas N cores reais da rodada (paletaComGrupos): cada pixel fica na região de uma cor real, e um filtro de maioria
//      limpa os pixels soltos. Sai uma vez por rodada.
//   2. A pintura (pintar): cada região ganha a cor que a pessoa escolheu, mantendo a luz e a sombra do original. No
//      OKLab, a claridade do pixel é a da cor escolhida mais a diferença entre a dele e a da cor real da região; o
//      croma (a, b) é o da cor escolhida, apagando na direção do branco ou do preto quando a claridade sobe ou desce
//      (como misturar a tinta com branco ou preto). Pintada com as cores reais, a figura volta quase ao original.
//      Região ainda sem cor: cinza neutro (sem matiz nem croma) com a luz e a sombra do original, num tom claro e com
//      pouco contraste (forma de desenho a lápis), e listras finas como as das casas vazias.
// A pintura usa uma tabela por região (256 níveis de claridade), refeita a cada troca de cor: o laço dos pixels só
// copia bytes, então dá pra repintar a cada movimento do seletor.
import { hexParaLab, labParaRgb, rgbParaLab, type Lab } from './cor.ts';
import { pesosDoFundo, type Amostra, type Resumo } from './extrair.ts';

/** Lado maior do mapa (e do canvas): a imagem é reduzida a isso (imagem menor fica do tamanho que é). */
export const LADO_MAPA = 300;
/** Pixel fora da figura (fundo removido). */
export const FUNDO = 255;
/** Abaixo dessa opacidade, o pixel de um render transparente é fundo; acima, entra com a opacidade dele (borda suave). */
const ALFA_MINIMO = 16;
/** Região sem cor: o cinza vai de CINZA_MIN (onde o original é preto) a CINZA_MIN + CINZA_FAIXA (onde é branco). */
const CINZA_MIN = 0.5;
const CINZA_FAIXA = 0.45;
/** Listra das regiões sem cor: um pouco mais escura, na diagonal, como nas casas vazias. */
const LISTRA = 0.045;

/** Cada pixel aponta pra uma cor do resumo (ou é fundo), com a claridade e a opacidade dele. */
export interface MapaDoResumo {
  w: number;
  h: number;
  /** índice da cor do resumo; FUNDO = fora da figura */
  cor: Uint8Array;
  /** claridade (L do OKLab) de 0 a 255 */
  luz: Uint8Array;
  /** opacidade de 0 a 255 */
  alfa: Uint8Array;
}

/** O mapa da rodada: cada pixel numa região (o índice da cor real, que é o da casa), pronto pra pintar. */
export interface MapaRegioes {
  w: number;
  h: number;
  /** quantas regiões (as cores reais) */
  n: number;
  /** região de cada pixel; FUNDO = fora da figura */
  regiao: Uint8Array;
  luz: Uint8Array;
  alfa: Uint8Array;
  /** claridade (L do OKLab) de cada cor real: o sombreado é a diferença entre a luz do pixel e esta */
  luzReal: number[];
}

const limitar = (x: number) => Math.min(1, Math.max(0, x));

/** Mapa do resumo a partir dos pixels (RGBA) da imagem reduzida. */
export function mapaDosPixels(a: Amostra, resumo: Resumo): MapaDoResumo {
  const n = a.w * a.h;
  const labs: Lab[] = new Array(n);
  for (let i = 0; i < n; i++) labs[i] = rgbParaLab([a.data[i * 4]! & 255, a.data[i * 4 + 1]! & 255, a.data[i * 4 + 2]! & 255]);
  const { pesos, fundo } = pesosDoFundo(a, labs);
  const centros = resumo.map(c => hexParaLab(c.hex));
  const cor = new Uint8Array(n).fill(FUNDO), luz = new Uint8Array(n), alfa = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const op = a.data[i * 4 + 3] ?? 255;
    const dentro = fundo === 'transparente' ? op >= ALFA_MINIMO : pesos[i]! > 0;
    if (!dentro || !centros.length) continue;
    const p = labs[i]!;
    let g = 0, dm = Infinity;
    for (let c = 0; c < centros.length; c++) {
      const q = centros[c]!;
      const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
      if (d < dm) { dm = d; g = c; }
    }
    cor[i] = g;
    luz[i] = Math.round(limitar(p[0]) * 255);
    alfa[i] = fundo === 'transparente' ? op : 255;
  }
  return { w: a.w, h: a.h, cor, luz, alfa };
}

/**
 * Mapa da rodada: `grupo[i]` diz em qual cor real (`real`) foi parar a cor `i` do resumo (paletaComGrupos). Pixel solto
 * (com 6 ou mais dos 8 vizinhos numa outra região: ponto ou risco de 1 pixel) passa pra região dos vizinhos.
 */
export function regioesDe(m: MapaDoResumo, grupo: readonly number[], real: Resumo): MapaRegioes {
  const { w, h } = m, n = w * h, k = real.length;
  const bruto = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const c = m.cor[i]!;
    bruto[i] = c === FUNDO ? FUNDO : Math.min(k - 1, Math.max(0, grupo[c] ?? 0));
  }
  const regiao = new Uint8Array(bruto);
  const cont = new Uint8Array(k);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, r = bruto[i]!;
      if (r === FUNDO) continue;
      cont.fill(0);
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if ((!dx && !dy) || xx < 0 || xx >= w) continue;
          const v = bruto[yy * w + xx]!;
          if (v !== FUNDO) cont[v] = cont[v]! + 1;
        }
      }
      let melhor = r, mc = cont[r]!;
      for (let c = 0; c < k; c++) if (cont[c]! > mc) { mc = cont[c]!; melhor = c; }
      if (melhor !== r && mc >= 6) regiao[i] = melhor;
    }
  }
  return { w, h, n: k, regiao, luz: m.luz, alfa: m.alfa, luzReal: real.map(c => hexParaLab(c.hex)[0]) };
}

/** Quanto do croma da cor escolhida fica numa claridade `l` (1 na claridade dela; 0 no branco ou no preto). */
function croma(l: number, base: number): number {
  if (l >= base) return base >= 0.999 ? 1 : limitar((1 - l) / (1 - base));
  return base <= 0.001 ? 1 : limitar(l / base);
}

/** Tabela de uma região pintada: pra cada nível de claridade do pixel (0 a 255), a cor (r, g, b). */
function tabela(luzReal: number, cor: Lab): Uint8Array {
  const t = new Uint8Array(256 * 3);
  for (let v = 0; v < 256; v++) {
    const l = limitar(cor[0] + v / 255 - luzReal), f = croma(l, cor[0]);
    t.set(labParaRgb([l, cor[1] * f, cor[2] * f]), v * 3);
  }
  return t;
}

/** Tabela das regiões sem cor (com ou sem a listra): o cinza de cada nível de claridade. */
function tabelaCinza(listra: number): Uint8Array {
  const t = new Uint8Array(256 * 3);
  for (let v = 0; v < 256; v++) t.set(labParaRgb([limitar(CINZA_MIN + CINZA_FAIXA * (v / 255) - listra), 0, 0]), v * 3);
  return t;
}
const CINZA = tabelaCinza(0), CINZA_LISTRA = tabelaCinza(LISTRA);

/** Largura (e espaço) da listra das regiões sem cor, em pixels do mapa: fina na tela em qualquer tamanho de mapa. */
export const periodoListra = (m: { w: number; h: number }): number => Math.max(4, Math.round(Math.max(m.w, m.h) / 38));

/**
 * Pinta o mapa em `saida` (RGBA, w×h×4): a região `i` com `cores[i]` (hex), ou cinza listrado se a casa ainda não
 * tem cor (null). O fundo fica transparente.
 */
export function pintar(m: MapaRegioes, cores: readonly (string | null)[], saida: Uint8ClampedArray | Uint8Array): void {
  const tabs: (Uint8Array | null)[] = [];
  for (let r = 0; r < m.n; r++) {
    const c = cores[r] ?? null;
    tabs.push(c === null ? null : tabela(m.luzReal[r] ?? 0.5, hexParaLab(c)));
  }
  const p = periodoListra(m);
  for (let y = 0, i = 0, o = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++, i++, o += 4) {
      const r = m.regiao[i]!;
      if (r === FUNDO || r >= m.n) {
        saida[o] = saida[o + 1] = saida[o + 2] = saida[o + 3] = 0;
        continue;
      }
      const t = tabs[r] ?? ((x + y) % (2 * p) < p ? CINZA_LISTRA : CINZA), v = m.luz[i]! * 3;
      saida[o] = t[v]!; saida[o + 1] = t[v + 1]!; saida[o + 2] = t[v + 2]!;
      saida[o + 3] = m.alfa[i]!;
    }
  }
}

/** A região `r` (1 = pixel dela): o piscar da casa escolhida. */
export function mascara(m: MapaRegioes, r: number): Uint8Array {
  const out = new Uint8Array(m.w * m.h);
  for (let i = 0; i < out.length; i++) if (m.regiao[i] === r) out[i] = 1;
  return out;
}

/** Dilata (`cresce`) ou erode a máscara com a vizinhança 3×3; fora da imagem conta como "dentro" na erosão. */
function morfologia(a: Uint8Array, w: number, h: number, cresce: boolean): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = cresce ? 0 : 1;
      for (let dy = -1; dy <= 1 && v === (cresce ? 0 : 1); dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          const p = xx < 0 || yy < 0 || xx >= w || yy >= h ? (cresce ? 0 : 1) : a[yy * w + xx]!;
          if (cresce && p) { v = 1; break; }
          if (!cresce && !p) { v = 0; break; }
        }
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

/**
 * Contorno da região `r` (1 = pixel do contorno), com `espessura` pixels pra dentro: o realce da casa escolhida. A
 * região é fechada antes (cresce e encolhe 1 pixel), pra a borda picotada de uma região fina não virar pontilhado.
 */
export function contorno(m: MapaRegioes, r: number, espessura = 2): Uint8Array {
  const { w, h } = m;
  const dentro = morfologia(morfologia(mascara(m, r), w, h, true), w, h, false);
  let borda = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!dentro[i]) continue;
      if ((x > 0 && !dentro[i - 1]) || (x < w - 1 && !dentro[i + 1]) || (y > 0 && !dentro[i - w]) || (y < h - 1 && !dentro[i + w])) borda[i] = 1;
    }
  }
  for (let k = 1; k < espessura; k++) {
    const prox = new Uint8Array(borda);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!dentro[i] || borda[i]) continue;
        if ((x > 0 && borda[i - 1]) || (x < w - 1 && borda[i + 1]) || (y > 0 && borda[i - w]) || (y < h - 1 && borda[i + w])) prox[i] = 1;
      }
    }
    borda = prox;
  }
  return borda;
}

/**
 * Região no ponto (x, y) do mapa; no fundo, a mais perto num quadrado de `raio` pixels (toque um pouco fora de uma
 * parte fina ainda acerta). Nada perto = -1.
 */
export function regiaoEm(m: MapaRegioes, x: number, y: number, raio = 0): number {
  const cx = Math.floor(x), cy = Math.floor(y);
  for (let d = 0; d <= raio; d++) {
    for (let dy = -d; dy <= d; dy++) {
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const xx = cx + dx, yy = cy + dy;
        if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) continue;
        const r = m.regiao[yy * m.w + xx]!;
        if (r !== FUNDO && r < m.n) return r;
      }
    }
  }
  return -1;
}
