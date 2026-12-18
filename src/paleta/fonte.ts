// De onde sai a paleta real de um personagem, no navegador: os pixels da imagem, lidos num canvas. Isso só funciona se
// o servidor da imagem manda CORS (ou se a imagem é do próprio site: SMT, Persona, Sujimon e as personalizadas). Sem os
// pixels não dá pra recolorir a figura, então as franquias cujas imagens não deixam ler ficam fora da Paleta
// (SEM_CORS). Se a imagem de um personagem não deixar ler mesmo assim (o servidor mudou), sai null e o jogo sorteia
// outro. A imagem é carregada aqui por inteiro antes de a rodada começar, pra os segundos de olhar não irem embora
// esperando a rede.
import type { Entry } from '../types';
import { resolve } from '../sources/resolve';
import { resolveImg } from '../customs/store';
import { LADO_AMOSTRA, resumir, tamanhoAmostra, type Resumo } from './extrair.ts';
import { LADO_MAPA, mapaDosPixels, type MapaDoResumo } from './regioes.ts';

/**
 * Franquias cujas imagens o navegador não deixa ler (sem CORS). Medido em 17/12/2026 num Chromium headless na origem
 * do site publicado (canvas com crossOrigin): JoJo (static.jojowiki.com), Yu-Gi-Oh! (images.ygoprodeck.com), Final
 * Fantasy (images.moogleapi.com), Brainrot (static.animalbrainrot.com) e Deadlock (cdn.deadlock.wiki) carregam, mas
 * não com crossOrigin. Franquia nova entra sozinha; só vem pra cá se as imagens dela não deixarem ler.
 */
export const SEM_CORS: ReadonlySet<string> = new Set(['jojo', 'ygo', 'ff', 'brainrot', 'deadlock']);
/**
 * Franquias cuja arte é uma cena inteira, com fundo (a splash do LoL): dá pra ler, mas a figura vira manchas grandes
 * do cenário, sem partes do personagem. O usuário tirou o LoL da Paleta em 17/12/2026.
 */
export const COM_CENARIO: ReadonlySet<string> = new Set(['lol']);
export const MOTIVO_SEM_CORS = 'a imagem dessa franquia não deixa recolorir';
export const MOTIVO_CENARIO = 'a arte dessa franquia é uma cena com fundo, sem partes do personagem pra pintar';
/** Por que a franquia está fora da Paleta ('' = está dentro). */
export const motivoFora = (fr: string): string => (SEM_CORS.has(fr) ? MOTIVO_SEM_CORS : COM_CENARIO.has(fr) ? MOTIVO_CENARIO : '');
export const recolorivel = (fr: string): boolean => !motivoFora(fr);

export interface Lida {
  /** endereço pra mostrar (carregar com crossOrigin, pra usar o mesmo pedido) */
  img: string;
  resumo: Resumo;
  /** de qual cor do resumo é cada pixel (pra recolorir) */
  mapa: MapaDoResumo;
}

/** As últimas lidas (o mapa pesa algumas centenas de KB: não guarda a sessão inteira). */
const GUARDADAS = 6;
const lidas = new Map<string, Promise<Lida | null>>();

/** Carrega a imagem (inteira) com crossOrigin, pra poder ler os pixels. */
function carregar(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    im.onload = () => res(im.naturalWidth > 0 ? im : null);
    im.onerror = () => res(null);
    im.src = src;
  });
}

/** Pixels da imagem reduzida (lado maior `lado`); canvas "sujo" (sem CORS) = exceção. */
function pixels(im: HTMLImageElement, lado: number) {
  const { w, h } = tamanhoAmostra(im.naturalWidth, im.naturalHeight, lado);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('sem canvas');
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, w, h };
}

async function ler(it: Entry): Promise<Lida | null> {
  await resolve(it);
  const src = resolveImg(it.img);
  if (!src) return null;
  const im = await carregar(src);
  if (!im) return null;
  try {
    // a paleta sai da amostra pequena (os números de extrair.ts foram escolhidos nela); o mapa, da grande
    const { resumo } = resumir(pixels(im, LADO_AMOSTRA));
    if (!resumo.length) return null;
    return { img: src, resumo, mapa: mapaDosPixels(pixels(im, LADO_MAPA), resumo) };
  } catch {
    return null;
  }
}

/** Paleta (resumo), mapa e imagem do personagem, já carregada; null = não deu pra ler as cores. */
export function lerPersonagem(it: Entry): Promise<Lida | null> {
  const chave = `${it.fr}|${it.name}|${it.img}`;
  let p = lidas.get(chave);
  if (!p) {
    p = ler(it);
    lidas.set(chave, p);
    for (const k of lidas.keys()) {
      if (lidas.size <= GUARDADAS) break;
      lidas.delete(k);
    }
  }
  return p;
}
