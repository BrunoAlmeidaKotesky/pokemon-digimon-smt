import { describe, expect, it } from 'vitest';
import { distancia, hexParaLab, hexParaRgb, lch, rgbParaLab, type Lab } from './cor';
import { paletaComGrupos, resumir, type Amostra } from './extrair';
import { FUNDO, contorno, mapaDosPixels, mascara, periodoListra, pintar, regiaoEm, regioesDe, type MapaDoResumo, type MapaRegioes } from './regioes';

type Px = [number, number, number, number];
/** Imagem sintética w×h: cada pixel vem de `px(x, y)` (RGBA). */
function imagem(w: number, h: number, px: (x: number, y: number) => Px): Amostra {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(px(x, y), (y * w + x) * 4);
  return { data, w, h };
}
const rgba = (hex: string, a = 255): Px => [...hexParaRgb(hex)!, a];
const TRANSP: Px = [0, 0, 0, 0];
const VERMELHO = '#d6302a', SOMBRA = '#8a1e1a', AZUL = '#1f6fd1', VERDE = '#2e9e4a';

/**
 * Personagem 40×40 no meio de 60×60 transparente: em cima, vermelho (metade esquerda clara, direita na sombra); embaixo,
 * azul liso. A borda de baixo do azul tem um pixel semitransparente (serrilhado).
 */
const FIGURA = imagem(60, 60, (x, y) => {
  if (x < 10 || x >= 50 || y < 10 || y >= 50) return x === 30 && y === 50 ? rgba(AZUL, 100) : TRANSP;
  if (y < 30) return rgba(x < 30 ? VERMELHO : SOMBRA);
  return rgba(AZUL);
});
const px = (x: number, y: number) => y * 60 + x;

/** O pipeline do jogo: resumo da imagem, paleta de `n` cores com os grupos, mapa e regiões. */
function rodada(a: Amostra, n: number) {
  const { resumo } = resumir(a);
  const { paleta, grupo } = paletaComGrupos(resumo, n);
  const mapa = regioesDe(mapaDosPixels(a, resumo), grupo, paleta);
  return { paleta, mapa };
}
/** Índice da cor da paleta mais perto de `hex`. */
const indice = (paleta: { hex: string }[], hex: string) => {
  const d = paleta.map(c => distancia(hexParaLab(c.hex), hexParaLab(hex)));
  return d.indexOf(Math.min(...d));
};
/** Pinta e devolve a cor (OKLab) e a opacidade de cada pixel. */
function pintado(m: MapaRegioes, cores: (string | null)[]) {
  const out = new Uint8ClampedArray(m.w * m.h * 4);
  pintar(m, cores, out);
  return {
    lab: (i: number): Lab => rgbParaLab([out[i * 4]!, out[i * 4 + 1]!, out[i * 4 + 2]!]),
    rgb: (i: number) => [out[i * 4]!, out[i * 4 + 1]!, out[i * 4 + 2]!],
    alfa: (i: number) => out[i * 4 + 3]!,
  };
}

describe('mapa de regiões', () => {
  it('cada pixel da figura cai na região da cor real dele (luz e sombra na mesma), o fundo fica de fora', () => {
    const { paleta, mapa } = rodada(FIGURA, 2);
    expect(paleta).toHaveLength(2);
    const vermelho = indice(paleta, '#b02824'), azul = indice(paleta, AZUL);
    expect(vermelho).not.toBe(azul);
    expect(mapa.n).toBe(2);
    expect(mapa.regiao[px(15, 15)]).toBe(vermelho);
    expect(mapa.regiao[px(45, 15)]).toBe(vermelho);
    expect(mapa.regiao[px(30, 40)]).toBe(azul);
    expect(mapa.regiao[px(5, 5)]).toBe(FUNDO);
    expect(mapa.regiao[px(55, 30)]).toBe(FUNDO);
    // a área de cada região bate com a fração da paleta (a mesma conta)
    let v = 0, total = 0;
    for (let i = 0; i < mapa.regiao.length; i++) if (mapa.regiao[i] !== FUNDO) { total++; if (mapa.regiao[i] === vermelho) v++; }
    expect(v / total).toBeCloseTo(paleta[vermelho]!.w, 1);
    // o pixel serrilhado entra, com a opacidade dele
    expect(mapa.regiao[px(30, 50)]).toBe(azul);
    expect(mapa.alfa[px(30, 50)]).toBe(100);
    expect(mapa.alfa[px(30, 40)]).toBe(255);
  });

  it('com mais cores, a sombra vira região própria', () => {
    const { paleta, mapa } = rodada(FIGURA, 3);
    expect(paleta).toHaveLength(3);
    expect(mapa.regiao[px(15, 15)]).toBe(indice(paleta, VERMELHO));
    expect(mapa.regiao[px(45, 15)]).toBe(indice(paleta, SOMBRA));
  });

  it('fundo liso sem transparência também sai (a mesma conta da paleta)', () => {
    const a = imagem(60, 60, (x, y) => (x < 10 || x >= 50 || y < 10 || y >= 50 ? rgba('#ffffff') : rgba(y < 30 ? VERMELHO : AZUL)));
    const { mapa } = rodada(a, 2);
    expect(mapa.regiao[px(2, 2)]).toBe(FUNDO);
    expect(mapa.regiao[px(20, 20)]).not.toBe(FUNDO);
    expect(mapa.alfa[px(20, 20)]).toBe(255);
  });

  it('pixel solto vai pra região dos vizinhos; fundo continua fundo', () => {
    // 7×7: região 0 em volta, região 1 só no pixel do meio (solto), fundo na primeira coluna
    const w = 7, h = 7, n = w * h;
    const cor = new Uint8Array(n).fill(0);
    for (let y = 0; y < h; y++) cor[y * w] = FUNDO;
    cor[3 * w + 3] = 1;
    const m: MapaDoResumo = { w, h, cor, luz: new Uint8Array(n).fill(128), alfa: new Uint8Array(n).fill(255) };
    const r = regioesDe(m, [0, 1], [{ hex: VERMELHO, w: 0.9 }, { hex: AZUL, w: 0.1 }]);
    expect(r.regiao[3 * w + 3]).toBe(0);
    expect(r.regiao[3 * w]).toBe(FUNDO);
    expect(r.regiao[3 * w + 1]).toBe(0);
    // um bloco de 2×2 de outra região não é solto: fica
    const cor2 = new Uint8Array(cor);
    cor2[3 * w + 3] = 1;
    cor2[3 * w + 4] = 1;
    cor2[4 * w + 3] = 1;
    cor2[4 * w + 4] = 1;
    const r2 = regioesDe({ ...m, cor: cor2 }, [0, 1], [{ hex: VERMELHO, w: 0.9 }, { hex: AZUL, w: 0.1 }]);
    expect(r2.regiao[3 * w + 3]).toBe(1);
  });
});

describe('recolorir', () => {
  it('pinta cada região com a cor escolhida, mantendo a luz e a sombra do original', () => {
    const { paleta, mapa } = rodada(FIGURA, 2);
    const vermelho = indice(paleta, '#b02824'), azul = indice(paleta, AZUL);
    const cores: (string | null)[] = [];
    cores[vermelho] = VERDE;
    cores[azul] = '#f5d142';
    const p = pintado(mapa, cores);
    const claro = p.lab(px(15, 15)), sombra = p.lab(px(45, 15));
    // as duas partes do vermelho viram verde (o matiz do verde), a sombra mais escura que a luz
    for (const c of [claro, sombra]) expect(Math.abs(lch(c).h - lch(hexParaLab(VERDE)).h)).toBeLessThan(12);
    const dOriginal = hexParaLab(VERMELHO)[0] - hexParaLab(SOMBRA)[0];
    expect(claro[0] - sombra[0]).toBeCloseTo(dOriginal, 1);
    // a média das duas fica na claridade do verde escolhido
    expect((claro[0] + sombra[0]) / 2).toBeCloseTo(hexParaLab(VERDE)[0], 1);
    // o azul liso vira o amarelo escolhido
    expect(distancia(p.lab(px(30, 40)), hexParaLab('#f5d142'))).toBeLessThan(0.02);
    // fundo transparente; o serrilhado mantém a opacidade
    expect(p.alfa(px(5, 5))).toBe(0);
    expect(p.alfa(px(30, 50))).toBe(100);
    expect(p.alfa(px(30, 40))).toBe(255);
  });

  it('pintada com as cores reais, a figura volta perto do original', () => {
    const { paleta, mapa } = rodada(FIGURA, 3);
    const p = pintado(mapa, paleta.map(c => c.hex));
    for (const [x, y, hex] of [[15, 15, VERMELHO], [45, 15, SOMBRA], [30, 40, AZUL]] as const) {
      expect(distancia(p.lab(px(x, y)), hexParaLab(hex))).toBeLessThan(0.02);
    }
  });

  it('região sem cor: cinza neutro e claro, com a luz e a sombra do original, listrado', () => {
    const { paleta, mapa } = rodada(FIGURA, 2);
    const vermelho = indice(paleta, '#b02824'), azul = indice(paleta, AZUL);
    const p = pintado(mapa, paleta.map(() => null));
    // um pixel fora da listra em cada parte (a listra é diagonal: (x + y) % (2·período) >= período)
    const per = periodoListra(mapa);
    const fora = (x: number, y: number) => { while ((x + y) % (2 * per) < per) x++; return px(x, y); };
    const claro = p.lab(fora(15, 15)), sombra = p.lab(fora(45, 15)), liso = p.lab(fora(30, 40));
    for (const c of [claro, sombra, liso]) {
      expect(lch(c).c).toBeLessThan(0.01);
      expect(c[0]).toBeGreaterThan(0.5);
    }
    // a sombra continua mais escura que a luz, com menos contraste que no original
    const dOriginal = hexParaLab(VERMELHO)[0] - hexParaLab(SOMBRA)[0];
    expect(claro[0] - sombra[0]).toBeGreaterThan(dOriginal * 0.3);
    expect(claro[0] - sombra[0]).toBeLessThan(dOriginal * 0.7);
    // listra: o mesmo tom, um pouco mais escuro, na diagonal
    let x = 30;
    const y = 40;
    while ((x + y) % (2 * per) >= per) x++;
    expect(p.lab(px(x, y))[0]).toBeLessThan(liso[0] - 0.02);
    expect(lch(p.lab(px(x, y))).c).toBeLessThan(0.01);
    // pintada uma, a outra continua cinza
    const cores: (string | null)[] = [null, null];
    cores[vermelho] = VERDE;
    const q = pintado(mapa, cores);
    expect(lch(q.lab(px(15, 15))).c).toBeGreaterThan(0.05);
    expect(lch(q.lab(px(30, 40))).c).toBeLessThan(0.01);
    expect(azul).not.toBe(vermelho);
  });

  it('a mesma entrada dá a mesma pintura; trocar uma cor só muda a região dela', () => {
    const { mapa } = rodada(FIGURA, 2);
    const a = new Uint8ClampedArray(mapa.w * mapa.h * 4), b = new Uint8ClampedArray(a.length);
    pintar(mapa, ['#123456', '#abcdef'], a);
    pintar(mapa, ['#123456', '#abcdef'], b);
    expect(b).toEqual(a);
    pintar(mapa, ['#123456', '#fedcba'], b);
    let mudou = 0, fora = 0;
    for (let i = 0; i < mapa.regiao.length; i++) {
      const dif = a[i * 4] !== b[i * 4] || a[i * 4 + 1] !== b[i * 4 + 1] || a[i * 4 + 2] !== b[i * 4 + 2];
      if (dif) { mudou++; if (mapa.regiao[i] !== 1) fora++; }
    }
    expect(mudou).toBeGreaterThan(100);
    expect(fora).toBe(0);
  });
});

describe('toque e realce', () => {
  it('região no ponto; no fundo, a mais perto dentro do raio; longe de tudo = -1', () => {
    const { paleta, mapa } = rodada(FIGURA, 2);
    const azul = indice(paleta, AZUL);
    expect(regiaoEm(mapa, 30.5, 40.2)).toBe(azul);
    expect(regiaoEm(mapa, 30, 53)).toBe(-1);
    expect(regiaoEm(mapa, 30, 53, 3)).toBe(azul);
    expect(regiaoEm(mapa, 2, 2, 3)).toBe(-1);
    expect(regiaoEm(mapa, -5, 400, 3)).toBe(-1);
  });

  it('contorno da região, com a espessura pedida, só dentro dela', () => {
    const { paleta, mapa } = rodada(FIGURA, 2);
    const azul = indice(paleta, AZUL);
    const c1 = contorno(mapa, azul, 1), c2 = contorno(mapa, azul, 2);
    expect(c1[px(30, 30)]).toBe(1); // encosta no vermelho
    expect(c1[px(10, 40)]).toBe(1); // encosta no fundo
    expect(c1[px(30, 40)]).toBe(0); // meio
    expect(c1[px(30, 31)]).toBe(0);
    expect(c2[px(30, 31)]).toBe(1);
    expect(c2[px(30, 32)]).toBe(0);
    for (let i = 0; i < c2.length; i++) if (c2[i]) expect(mapa.regiao[i]).toBe(azul);
    // a parte inteira (pro piscar) é a região, nada mais
    const m = mascara(mapa, azul);
    for (let i = 0; i < m.length; i++) expect(m[i]).toBe(mapa.regiao[i] === azul ? 1 : 0);
  });

  it('furo ou falha de 1 pixel na região não vira contorno (a borda picotada não fica pontilhada)', () => {
    // 20×20 da região 0, com um furo de 1 pixel no meio e uma coluna de falhas alternadas
    const w = 20, h = 20, n = w * h;
    const regiao = new Uint8Array(n);
    regiao[10 * w + 10] = 1;
    for (let y = 0; y < h; y += 2) regiao[y * w + 5] = 1;
    const m: MapaRegioes = { w, h, n: 2, regiao, luz: new Uint8Array(n), alfa: new Uint8Array(n).fill(255), luzReal: [0.5, 0.5] };
    const c = contorno(m, 0, 1);
    expect(c[10 * w + 9]).toBe(0);
    expect(c[10 * w + 11]).toBe(0);
    expect(c[4 * w + 4]).toBe(0);
    expect(c[4 * w + 6]).toBe(0);
    // a beira da imagem não é contorno (a região continua fora dela)
    expect(c[0]).toBe(0);
  });
});
