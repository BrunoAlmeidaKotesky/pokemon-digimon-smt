// Filtro por franquia: a ponte com os catálogos baixados (src/catalog/store.ts, os mesmos da aba Catálogo). O host da
// sala e os modos sozinhos leem daqui o que já chegou; as telas pedem o que falta e se redesenham quando chega.
import { useSyncExternalStore } from 'react';
import { assinar, catalogo, pedirCatalogo, versao } from '../catalog/store';
import type { Item } from '../types';
import { DEF_FACETAS, temFacetas, type Filtros } from './facetas';
import { listaComFiltro, type Catalogos } from './listas';

/** Os catálogos que já chegaram (`ks`: padrão, todas as franquias com facetas). Carregando = undefined. */
export function catalogosProntos(ks: readonly string[] = Object.keys(DEF_FACETAS)): Catalogos {
  return Object.fromEntries(ks.map(k => {
    const c = catalogo(k);
    return [k, c === 'carregando' ? undefined : c];
  }));
}

/** Baixa (uma vez por sessão) o catálogo das franquias com facetas; resolve quando todos chegaram (ou falharam). */
export async function pedirCatalogos(frs: readonly string[]): Promise<void> {
  await Promise.all(frs.filter(temFacetas).map(pedirCatalogo));
}

/** Redesenha o componente quando algum catálogo chega. */
export function useCatalogos(): void {
  useSyncExternalStore(assinar, versao);
}

/**
 * Sozinho: a lista de cada franquia de `frs` com o filtro (franquia que fica sem ninguém sai). O catálogo de quem tem
 * filtro já chegou: a tela só mostra as opções do filtro depois que ele chega.
 */
export function listasSolo(frs: readonly string[], listas: Record<string, Item[] | null>, filtros: Filtros): Record<string, Item[]> {
  const cats = catalogosProntos(frs);
  return Object.fromEntries(frs.flatMap(k => {
    const l = listaComFiltro(k, listas[k] ?? [], filtros, cats[k]);
    return l.length ? [[k, l]] : [];
  }));
}
