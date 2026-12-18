import { describe, expect, it } from 'vitest';
import { distancia, hexParaLab, hexParaRgb } from './cor';
import { DISTINCAO, K_RESUMO, agrupar, paletaComGrupos, paletaDe, pesosDoFundo, resumir, tamanhoAmostra, type Amostra, type Resumo } from './extrair';

type Px = [number, number, number, number];
/** Imagem sintética w×h: cada pixel vem de `px(x, y)` (RGBA). */
function imagem(w: number, h: number, px: (x: number, y: number) => Px): Amostra {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(px(x, y), (y * w + x) * 4);
  return { data, w, h };
}
const rgba = (hex: string, a = 255): Px => [...hexParaRgb(hex)!, a];
const TRANSP: Px = [0, 0, 0, 0];
/** Cor do resumo mais perto de `hex` e a distância. */
const perto = (r: Resumo, hex: string) => r.map(c => ({ ...c, d: distancia(hexParaLab(c.hex), hexParaLab(hex)) })).sort((a, b) => a.d - b.d)[0]!;

/** Personagem de três faixas (vermelho 50%, azul 30%, amarelo 20%) num quadrado de 40×40 no meio de 80×80. */
const faixas = (fundo: Px) => imagem(80, 80, (x, y) => {
  if (x < 20 || x >= 60 || y < 20 || y >= 60) return fundo;
  const f = (y - 20) / 40;
  return f < 0.5 ? rgba('#d6302a') : f < 0.8 ? rgba('#1f6fd1') : rgba('#f5d142');
});

describe('extrair: fundo', () => {
  it('render transparente: o que é transparente fica de fora', () => {
    const { pesos, fundo } = pesosDoFundo(faixas(TRANSP));
    expect(fundo).toBe('transparente');
    expect(Array.from(pesos).filter(p => p > 0)).toHaveLength(40 * 40);
  });

  it('fundo branco liso: a inundação a partir da borda tira o branco (e só ele)', () => {
    const { pesos, fundo } = pesosDoFundo(faixas(rgba('#ffffff')));
    expect(fundo).toBe('borda');
    expect(Array.from(pesos).filter(p => p > 0)).toHaveLength(40 * 40);
  });

  it('fundo cinza com um pouco de ruído também sai', () => {
    let s = 1;
    const ruido = () => ((s = (s * 16807) % 2147483647) % 7) - 3;
    const { fundo, pesos } = pesosDoFundo(faixas([200 + ruido(), 200 + ruido(), 205 + ruido(), 255]));
    expect(fundo).toBe('borda');
    expect(Array.from(pesos).filter(p => p > 0)).toHaveLength(40 * 40);
  });

  it('o branco de dentro do personagem (cercado pela cor dele) não é fundo', () => {
    const a = imagem(60, 60, (x, y) => {
      if (x < 10 || x >= 50 || y < 10 || y >= 50) return rgba('#ffffff');
      return x >= 25 && x < 35 && y >= 25 && y < 35 ? rgba('#ffffff') : rgba('#2e8b57');
    });
    const { pesos } = pesosDoFundo(a);
    expect(Array.from(pesos).filter(p => p > 0)).toHaveLength(40 * 40);
  });

  it('arte com cenário (borda sem cor dominante): nada sai, e o meio pesa mais que o canto', () => {
    const a = imagem(50, 50, (x, y) => [(x * 5) % 256, (y * 5) % 256, ((x + y) * 3) % 256, 255]);
    const { pesos, fundo } = pesosDoFundo(a);
    expect(fundo).toBe('cenario');
    expect(pesos[25 * 50 + 25]!).toBeGreaterThan(pesos[0]! * 5);
    expect(Array.from(pesos).every(p => p > 0)).toBe(true);
  });

  it('imagem de uma cor só não vira "tudo fundo": fica como cenário', () => {
    expect(pesosDoFundo(imagem(10, 10, () => rgba('#808080'))).fundo).toBe('cenario');
  });
});

describe('extrair: resumo e paleta', () => {
  it('três faixas: resumo com as três cores e a área de cada uma', () => {
    for (const fundo of [TRANSP, rgba('#ffffff'), rgba('#cccccc')]) {
      const { resumo } = resumir(faixas(fundo));
      expect(resumo.length).toBeLessThanOrEqual(K_RESUMO);
      expect(resumo.reduce((s, c) => s + c.w, 0)).toBeCloseTo(1, 6);
      const p = paletaDe(resumo, 3);
      expect(p).toHaveLength(3);
      expect(perto(p, '#d6302a').d).toBeLessThan(0.01);
      expect(perto(p, '#d6302a').w).toBeCloseTo(0.5, 2);
      expect(perto(p, '#1f6fd1').w).toBeCloseTo(0.3, 2);
      expect(perto(p, '#f5d142').w).toBeCloseTo(0.2, 2);
      // da que ocupa mais área pra que ocupa menos
      expect(p.map(c => c.w)).toEqual([...p.map(c => c.w)].sort((a, b) => b - a));
    }
  });

  it('pedindo mais cores do que existem: fica com as que existem (nunca inventa cor)', () => {
    const p = paletaDe(resumir(faixas(TRANSP)).resumo, 5);
    expect(p).toHaveLength(3);
  });

  it('luz e sombra da mesma cor juntam antes de cores diferentes', () => {
    const resumo: Resumo = [
      { hex: '#f5d142', w: 0.45 }, { hex: '#c9a227', w: 0.3 }, // amarelo claro e a sombra
      { hex: '#1a1a1a', w: 0.15 }, { hex: '#e3242b', w: 0.1 },
    ];
    const p = paletaDe(resumo, 3);
    expect(p).toHaveLength(3);
    expect(perto(p, '#1a1a1a').d).toBeLessThan(0.01);
    expect(perto(p, '#e3242b').d).toBeLessThan(0.01);
    expect(perto(p, '#e0b935').w).toBeCloseTo(0.75, 6);
  });

  it('mancha de menos de 1% da área sai; duas áreas grandes de cores próximas continuam separadas', () => {
    const resumo: Resumo = [
      { hex: '#5b8fc9', w: 0.5 }, { hex: '#9aa3ad', w: 0.42 }, // corpo azul e casco cinza (Lapras)
      { hex: '#20262e', w: 0.075 }, { hex: '#ff00ff', w: 0.005 },
    ];
    const p = paletaDe(resumo, 3);
    expect(p.map(c => c.hex)).not.toContain('#ff00ff');
    expect(perto(p, '#5b8fc9').d).toBeLessThan(0.02);
    expect(perto(p, '#9aa3ad').d).toBeLessThan(0.02);
  });

  it('cores quase iguais (menos de DISTINCAO) viram uma, mesmo abaixo de n; nunca menos de 2', () => {
    const quase: Resumo = [{ hex: '#808080', w: 0.4 }, { hex: '#828282', w: 0.3 }, { hex: '#2244aa', w: 0.3 }];
    expect(distancia(hexParaLab('#808080'), hexParaLab('#828282'))).toBeLessThan(DISTINCAO);
    expect(paletaDe(quase, 4)).toHaveLength(2);
    expect(paletaDe([{ hex: '#808080', w: 0.5 }, { hex: '#818181', w: 0.5 }], 4)).toHaveLength(2);
  });

  it('agrupar: pontos todos iguais dão um grupo só; nada = resumo vazio', () => {
    const lab = hexParaLab('#336699');
    expect(agrupar([lab, lab, lab], [1, 1, 1], 8)).toEqual([{ hex: '#336699', w: 1 }]);
    expect(agrupar([], [], 8)).toEqual([]);
    expect(resumir(imagem(8, 8, () => TRANSP)).resumo).toEqual([]);
  });

  it('o mesmo resultado sempre (semente fixa)', () => {
    const a = imagem(40, 40, (x, y) => [(x * 37 + y * 11) % 256, (x * y) % 256, (y * 23) % 256, 255]);
    expect(resumir(a)).toEqual(resumir(a));
  });

  it('tamanho da amostra: lado maior vira 96, proporção mantida, imagem pequena fica como está', () => {
    expect(tamanhoAmostra(475, 475)).toEqual({ w: 96, h: 96 });
    expect(tamanhoAmostra(1280, 720)).toEqual({ w: 96, h: 54 });
    expect(tamanhoAmostra(40, 20)).toEqual({ w: 40, h: 20 });
    expect(tamanhoAmostra(0, 0)).toEqual({ w: 1, h: 1 });
  });
});

describe('extrair: grupos (de qual cor da paleta é cada cor do resumo)', () => {
  it('cada cor do resumo aponta pra cor da paleta em que foi juntada; a mancha, pra mais perto', () => {
    const resumo: Resumo = [
      { hex: '#f5d142', w: 0.45 }, { hex: '#c9a227', w: 0.3 }, // amarelo e a sombra: juntam
      { hex: '#1a1a1a', w: 0.15 }, { hex: '#e3242b', w: 0.095 },
      { hex: '#ff2a30', w: 0.005 }, // mancha (menos de 1%): fica de fora da conta, mas vai pro vermelho
    ];
    const { paleta, grupo } = paletaComGrupos(resumo, 3);
    expect(paleta).toEqual(paletaDe(resumo, 3));
    expect(paleta).toHaveLength(3);
    const de = (hex: string) => paleta.findIndex(c => c.hex === perto(paleta, hex).hex);
    expect(grupo).toEqual([de('#e0b935'), de('#e0b935'), de('#1a1a1a'), de('#e3242b'), de('#e3242b')]);
    // a paleta continua da que mais ocupa área pra que menos ocupa
    expect(grupo[0]).toBe(0);
  });

  it('cores quase iguais juntas abaixo de n também ficam no mesmo grupo', () => {
    const { paleta, grupo } = paletaComGrupos([{ hex: '#808080', w: 0.4 }, { hex: '#828282', w: 0.3 }, { hex: '#2244aa', w: 0.3 }], 4);
    expect(paleta).toHaveLength(2);
    expect(grupo).toEqual([0, 0, 1]);
  });
});
