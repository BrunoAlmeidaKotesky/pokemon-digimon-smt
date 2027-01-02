// A bandeira desenhada pelo time como pano: carregar a imagem e ondular em fatias a partir do mastro.
import { tela } from './figuras';

/** A imagem (data URL) num canvas de `largura` pixels, três por dois; null = sem bandeira ou imagem que não abriu. */
export async function carregarPano(url: string, largura: number): Promise<HTMLCanvasElement | null> {
  if (!url) return null;
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { return null; }
  const [c, g] = tela(largura, (largura * 2) / 3);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
/** Quanto o pano sobe ou desce em `u` (0 no mastro, 1 na ponta), de -1 a 1: no mastro ele está preso. */
export const onda = (u: number, t: number) => Math.sin(t - u * 5.2) * Math.min(1, u * 1.25);

/** Desenha o pano com o canto de cima do mastro em (x, y). `t`: tempo da onda; `forca`: altura da onda, em partes do pano. */
export function ondular(g: CanvasRenderingContext2D, pano: HTMLCanvasElement, x: number, y: number, w: number, h: number, t: number, forca: number, fatias: number) {
  const sw = pano.width / fatias, fw = w / fatias, antes = g.globalAlpha;
  for (let i = 0; i < fatias; i++) {
    const u = (i + 0.5) / fatias, a = onda(i / fatias, t) * forca * h, b = onda((i + 1) / fatias, t) * forca * h;
    // cada fatia é inclinada até encostar na próxima: a borda sai lisa, sem degrau
    g.save();
    g.transform(1, (b - a) / fw, 0, 1, x + i * fw, y + a);
    g.drawImage(pano, i * sw, 0, sw, pano.height, 0, 0, fw + 0.7, h);
    // a dobra que sobe pega luz, a que desce fica na sombra
    const dobra = Math.cos(t - u * 5.2) * Math.min(1, u * 2);
    g.globalAlpha = antes * Math.abs(dobra) * (dobra > 0 ? 0.16 : 0.2);
    g.fillStyle = dobra > 0 ? '#ffffff' : '#0a1028';
    g.fillRect(0, 0, fw + 0.7, h);
    g.restore();
  }
}
