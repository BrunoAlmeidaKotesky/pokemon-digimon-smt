// Imagem embaixo do desenho (desenhar por cima de um personagem): carga com ou sem CORS e o lugar dela na folha. Fica
// num canvas próprio, atrás do canvas do Fabric, então os traços continuam numa camada transparente (é só ela que sai
// na exportação) e uma imagem sem CORS não atrapalha a leitura dos traços. Sem Fabric aqui.
import { LADO, PAPEL, type Retangulo } from './pincel';
import { FUNDO_ESCALA } from './tipos';

export interface ImagemFundo {
  img: HTMLImageElement;
  /** o navegador deixa ler os pixels (CORS): sem isto, o balde e o conta-gotas não enxergam a imagem */
  legivel: boolean;
}

/** Onde a imagem fica na folha: inteira ("contain") e centralizada numa caixa de FUNDO_ESCALA do lado. */
export function lugarDoFundo(largura: number, altura: number): Retangulo {
  const caixa = LADO * FUNDO_ESCALA;
  const w0 = largura > 0 ? largura : caixa, h0 = altura > 0 ? altura : caixa;
  const k = Math.min(caixa / w0, caixa / h0);
  const w = w0 * k, h = h0 * k;
  return { x: (LADO - w) / 2, y: (LADO - h) / 2, w, h };
}

function carregar(url: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = url;
  });
}

/** Com crossOrigin (dá pra ler); se não vier, sem (só mostra); null se nem assim. */
export async function carregarFundo(url: string): Promise<ImagemFundo | null> {
  const lida = await carregar(url, true);
  if (lida) return { img: lida, legivel: true };
  const vista = await carregar(url, false);
  return vista ? { img: vista, legivel: false } : null;
}

/** O papel e a imagem, no plano da folha (o contexto já vem com a transformação da vista). */
export function pintarFundo(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null): void {
  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, LADO, LADO);
  if (!img) return;
  const r = lugarDoFundo(img.naturalWidth, img.naturalHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
}
