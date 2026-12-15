// Filtro por franquia nos modos que sorteiam personagens (Desenho, Campeonato, Draft e Ranking, na sala online e
// sozinho): as listas já filtradas, quantos personagens entram, o que impede de começar e os avisos de configuração
// (filtro que deixa poucos personagens pro tamanho do modo). Lógica pura; o contrato das facetas está em facetas.ts.
import type { Catalogo } from '../catalog/model';
import type { Item } from '../types';
import { filtrarLista, temFacetas, type Filtros } from './facetas';

/** Catálogo de cada franquia: undefined = ainda não carregou; null = a franquia não tem catálogo. */
export type Catalogos = Record<string, Catalogo | null | undefined>;
/** Rótulo da franquia nos textos ("Pokémon"). */
type Rotulo = (fr: string) => string;

/** As franquias de `frs` com filtro ligado (só as que têm facetas). */
export const comFiltro = (frs: readonly string[], filtros: Filtros | null | undefined): string[] =>
  frs.filter(fr => !!filtros?.[fr] && temFacetas(fr));

/** O mesmo objeto de configuração com o filtro trocado (filtro vazio = sem o campo, como a configuração antiga). */
export function comFiltros<T extends object>(c: T, filtros: Filtros): T & { filtros?: Filtros } {
  const { filtros: _, ...resto } = c as T & { filtros?: Filtros };
  return (Object.keys(filtros).length ? { ...resto, filtros } : resto) as T & { filtros?: Filtros };
}

// a lista filtrada fica guardada enquanto a lista, o filtro da franquia e o catálogo forem os mesmos (o host filtra a
// cada ação da sala; assim a conta é feita uma vez e a lista continua o mesmo array)
const guardadas = new WeakMap<readonly Item[], { chave: string; cat: Catalogo; r: Item[] }>();

/** A lista da franquia com o filtro. Sem filtro pra ela, ou sem catálogo, devolve a própria lista. */
export function listaComFiltro(fr: string, lista: Item[], filtros: Filtros | null | undefined, cat: Catalogo | null | undefined): Item[] {
  const f = filtros?.[fr];
  if (!f || !cat || !temFacetas(fr)) return lista;
  const chave = JSON.stringify(f);
  const g = guardadas.get(lista);
  if (g && g.chave === chave && g.cat === cat) return g.r;
  const r = filtrarLista(fr, lista, filtros, cat);
  guardadas.set(lista, { chave, cat, r });
  return r;
}

/** Todas as listas com o filtro (a mesma lista nas franquias sem filtro; sem filtro nenhum, o mesmo objeto). */
export function listasComFiltro(listas: Record<string, Item[] | null>, filtros: Filtros | null | undefined, cats: Catalogos): Record<string, Item[] | null> {
  const frs = Object.keys(filtros ?? {}).filter(fr => listas[fr]);
  if (!frs.length) return listas;
  const out = { ...listas };
  for (const fr of frs) out[fr] = listaComFiltro(fr, listas[fr] as Item[], filtros, cats[fr]);
  return out;
}

/** Quantos personagens de cada franquia entram com o filtro (lista que não carregou = 0). */
export function contagemComFiltro(frs: readonly string[], listas: Record<string, Item[] | null>, filtros: Filtros | null | undefined, cats: Catalogos): Record<string, number> {
  return Object.fromEntries(frs.map(fr => {
    const l = listas[fr];
    return [fr, l ? listaComFiltro(fr, l, filtros, cats[fr]).length : 0];
  }));
}

/**
 * O que impede de começar por causa do filtro ('' = nada): o catálogo de uma franquia filtrada não carregou (o filtro
 * não teria como valer) ou o filtro não deixou ninguém. Franquia cuja lista ainda não carregou fica pro aviso do modo.
 */
export function problemaDoFiltro(frs: readonly string[], listas: Record<string, Item[] | null>, filtros: Filtros | null | undefined, cats: Catalogos, rotulo: Rotulo): string {
  for (const fr of comFiltro(frs, filtros)) {
    const l = listas[fr];
    if (!l?.length) continue;
    const c = cats[fr];
    if (c === undefined) return `As informações de ${rotulo(fr)} pro filtro ainda não carregaram. Tente de novo em instantes.`;
    if (c === null) return `Não consegui carregar as informações de ${rotulo(fr)} pro filtro. Tire o filtro de ${rotulo(fr)} pra começar.`;
    if (!listaComFiltro(fr, l, filtros, c).length) return `Nenhum personagem de ${rotulo(fr)} passa no filtro. Ligue mais opções.`;
  }
  return '';
}

// ---------- avisos de configuração (filtro que deixa poucos personagens) ----------
const pers = (n: number) => `${n} ${n === 1 ? 'personagem' : 'personagens'}`;
const juntar = (ns: string[]) => (ns.length <= 1 ? ns.join('') : ns.slice(0, -1).join(', ') + ' e ' + ns.at(-1));
const soma = (frs: readonly string[], n: Record<string, number>) => frs.reduce((t, fr) => t + (n[fr] ?? 0), 0);

/** Tamanho da chave do campeonato com `n` personagens: a maior potência de 2 que cabe (como o buildEntrants monta). */
export function chaveCom(n: number): number {
  let k = 2;
  while (k * 2 <= n) k *= 2;
  return k;
}

/** Campeonato: o filtro deixou menos personagens (somando as franquias) que o tamanho escolhido. */
export function avisoCampeonato(size: number, frs: readonly string[], n: Record<string, number>): string {
  const total = soma(frs, n);
  if (total >= size) return '';
  if (total < 2) return `Com o filtro, ${total ? 'sobra só 1 personagem' : 'não sobra ninguém'}: não dá pra montar o campeonato.`;
  const fica = chaveCom(Math.min(size, total));
  return `Com o filtro, só ${pers(total)} entram: o campeonato fica com ${fica} em vez de ${size}.`;
}

/**
 * Ranking: top misturado (ou de uma franquia só) com menos personagens que o tamanho; separado, cada franquia
 * filtrada com menos personagens que o tamanho fica com o top menor.
 */
export function avisoRanking(size: number, mix: boolean, frs: readonly string[], n: Record<string, number>, filtradas: readonly string[], rotulo: Rotulo): string {
  if (!frs.length) return '';
  if (mix || frs.length === 1) {
    const total = soma(frs, n);
    if (total >= size) return '';
    return total ? `Com o filtro, só ${pers(total)} entram: o top fica com ${total} em vez de ${size}.` : 'Com o filtro, não sobra ninguém pro ranking.';
  }
  const curtas = filtradas.filter(fr => frs.includes(fr) && (n[fr] ?? 0) < size);
  if (!curtas.length) return '';
  if (curtas.length === 1) {
    const fr = curtas[0]!, c = n[fr] ?? 0;
    return c ? `Com o filtro, ${rotulo(fr)} tem só ${pers(c)}: o top de ${rotulo(fr)} fica com ${c} em vez de ${size}.` : `Com o filtro, não sobra ninguém de ${rotulo(fr)}.`;
  }
  return `Com o filtro, ${juntar(curtas.map(fr => `${rotulo(fr)} (${n[fr] ?? 0})`))} têm menos de ${size} personagens: os tops dessas franquias ficam menores.`;
}

/** Draft: franquia filtrada com menos personagens que as opções de cada um. */
export function avisoDraft(x: number, frs: readonly string[], n: Record<string, number>, filtradas: readonly string[], rotulo: Rotulo): string {
  const curtas = filtradas.filter(fr => frs.includes(fr) && (n[fr] ?? 0) < x);
  if (!curtas.length) return '';
  if (curtas.length === 1) {
    const fr = curtas[0]!, c = n[fr] ?? 0;
    return c ? `Com o filtro, ${rotulo(fr)} tem só ${pers(c)}: cada um vê menos de ${x} opções dessa franquia.` : `Com o filtro, não sobra ninguém de ${rotulo(fr)}.`;
  }
  return `Com o filtro, ${juntar(curtas.map(fr => `${rotulo(fr)} (${n[fr] ?? 0})`))} têm menos de ${x} personagens: cada um vê menos opções dessas franquias.`;
}
