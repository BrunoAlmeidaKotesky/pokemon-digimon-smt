// As imagens de uma lista de personagens que veio numa visão da sala (useImagem é a versão pra um só). Digimon vem sem
// imagem na lista: busca o detalhe da API, uma vez por personagem na sessão.
import { useEffect, useMemo, useState } from 'react';
import type { Entry } from '../../types';
import { resolveImg } from '../../customs/store';
import { resolve } from '../../sources/resolve';

/** endereço do detalhe -> imagem ('' = não tem) */
const achadas = new Map<string, string>();
const buscando = new Map<string, Promise<void>>();
/** Com muita gente, não espera a mais lenta: mostra as que já chegaram e completa depois. */
const ESPERA_MS = 1500;
/** Na cena 3D, menos que a contagem da largada: lista nova recomeça a cena, e no meio da corrida isso tiraria a bolinha do lugar. */
const ESPERA_CENA_MS = 2500;

function buscar(e: Pick<Entry, 'name' | 'img'> & { href: string }): Promise<void> {
  let p = buscando.get(e.href);
  if (!p) {
    p = resolve({ name: e.name, img: '', href: e.href }).then(x => { achadas.set(e.href, x.img); });
    buscando.set(e.href, p);
  }
  return p;
}

/** O mesmo valor de antes enquanto o conteúdo não muda (cada visão da sala chega como objeto novo). */
export function useEstavel<T>(valor: T): T {
  const json = JSON.stringify(valor);
  return useMemo(() => JSON.parse(json) as T, [json]);
}

/** Endereço da imagem de cada um, na mesma ordem ('' enquanto não chega, ou se não tem). A lista só muda com as imagens;
 * com `cena`, muda uma vez só: a que não chegou a tempo fica sem imagem. */
export function useImagens(es: readonly Entry[], cena = false): string[] {
  const lista = useEstavel(es.map(({ name, img, href }) => ({ name, img, href: href ?? '' })));
  const [prontas, setProntas] = useState<Record<string, string>>(() => Object.fromEntries(achadas));
  useEffect(() => {
    const faltam = lista.filter(e => !e.img && e.href && !achadas.has(e.href));
    let vivo = true;
    const mostrar = () => {
      if (vivo) setProntas(Object.fromEntries(achadas));
      if (cena) vivo = false;
    };
    const t = faltam.length ? setTimeout(mostrar, cena ? ESPERA_CENA_MS : ESPERA_MS) : undefined;
    if (faltam.length) void Promise.all(faltam.map(buscar)).then(() => { clearTimeout(t); mostrar(); });
    return () => { vivo = false; clearTimeout(t); };
  }, [lista, cena]);
  return useEstavel(lista.map(e => {
    const src = e.img || prontas[e.href];
    return src ? resolveImg(src) : '';
  }));
}
