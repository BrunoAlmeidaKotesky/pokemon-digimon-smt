// De onde sai a paleta real de um personagem, no navegador:
//   1. arquivo pré-calculado (public/paleta/<chave>.json, gerado pelo paleta.mjs), pras franquias cujas imagens o
//      navegador não deixa ler; vale só se o hash do endereço da imagem bater (a imagem pode ter mudado);
//   2. senão, lendo os pixels da imagem aqui (canvas), o que só funciona se o servidor dela manda CORS (ou se a imagem
//      é do próprio site, como SMT, Persona, Sujimon e as franquias personalizadas).
// Nenhum dos dois: null, e o jogo sorteia outro personagem. A imagem é carregada aqui por inteiro antes de a rodada
// começar, pra os segundos de olhar não irem embora esperando a rede.
import type { Entry } from '../types';
import { resolve } from '../sources/resolve';
import { resolveImg } from '../customs/store';
import { hashTexto } from './cor.ts';
import { decodificar, resumir, tamanhoAmostra, type Resumo } from './extrair.ts';

export interface Lida {
  /** endereço pra mostrar */
  img: string;
  resumo: Resumo;
  /** lida no aparelho (com crossOrigin) */
  cors: boolean;
}

let indice: Promise<Set<string>> | null = null;
const arquivos = new Map<string, Promise<Record<string, string>>>();
const lidas = new Map<string, Promise<Lida | null>>();

const json = async (url: string): Promise<unknown> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
/** Franquias com arquivo pré-calculado (public/paleta/index.json); sem o índice, nenhuma. */
function franquiasPrecalculadas(): Promise<Set<string>> {
  indice ??= json('paleta/index.json').then(
    j => new Set(((j as { frs?: unknown }).frs as unknown[] | undefined)?.filter((x): x is string => typeof x === 'string') ?? []),
    () => new Set<string>(),
  );
  return indice;
}
function arquivo(fr: string): Promise<Record<string, string>> {
  let p = arquivos.get(fr);
  if (!p) {
    p = json(`paleta/${fr}.json`).then(j => ((j as { itens?: Record<string, string> }).itens ?? {}), () => ({}));
    arquivos.set(fr, p);
  }
  return p;
}

/** Carrega a imagem (inteira); com `cors`, pede com crossOrigin pra poder ler os pixels. */
function carregar(src: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const im = new Image();
    if (cors) im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    im.onload = () => res(im.naturalWidth > 0 ? im : null);
    im.onerror = () => res(null);
    im.src = src;
  });
}

/** Resumo das cores lendo os pixels; canvas "sujo" (sem CORS) ou imagem que não carrega = null. */
async function lerPixels(src: string): Promise<Resumo | null> {
  const im = await carregar(src, true);
  if (!im) return null;
  try {
    const { w, h } = tamanhoAmostra(im.naturalWidth, im.naturalHeight);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, w, h);
    return resumir({ data: g.getImageData(0, 0, w, h).data, w, h }).resumo;
  } catch {
    return null;
  }
}

async function ler(it: Entry): Promise<Lida | null> {
  await resolve(it);
  const src = resolveImg(it.img);
  if (!src) return null;
  if ((await franquiasPrecalculadas()).has(it.fr)) {
    const linha = (await arquivo(it.fr))[it.name];
    const d = linha ? decodificar(linha) : null;
    if (d && d.hash === hashTexto(it.img)) return (await carregar(src, false)) ? { img: src, resumo: d.resumo, cors: false } : null;
  }
  const resumo = await lerPixels(src);
  return resumo && resumo.length ? { img: src, resumo, cors: true } : null;
}

/** Paleta (resumo) e imagem do personagem, já carregada; null = não deu pra saber as cores. Fica guardada. */
export function lerPersonagem(it: Entry): Promise<Lida | null> {
  const chave = `${it.fr}|${it.name}|${it.img}`;
  let p = lidas.get(chave);
  if (!p) {
    p = ler(it);
    lidas.set(chave, p);
  }
  return p;
}
