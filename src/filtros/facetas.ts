// Filtros por franquia (gerações do Pokémon, partes do JoJo, jogo do Zelda...) pros modos que sorteiam personagens:
// Desenho, Campeonato, Draft e Ranking (sala online e sozinho). Cada faceta é um campo do catálogo da franquia
// (public/catalogo/<chave>.json, o mesmo da aba Catálogo). Lógica pura, sem React nem rede.
//
// Contrato (combinado entre os dados e as telas):
// - DEF_FACETAS diz, por franquia, quais campos do catálogo viram filtro, com rótulo e ordem dos valores.
// - facetasDe(fr, catálogo) monta as facetas com os valores que existem no catálogo (e quantos personagens cada um tem).
// - Filtros = franquia -> faceta -> valores ligados. Franquia ou faceta ausente = tudo entra.
// - passa / filtrarLista: entra quem tem, em cada faceta filtrada, pelo menos um dos valores ligados (campo de lista:
//   basta um). Faceta filtrada e personagem sem o campo = fica de fora. Catálogo que não carregou = não filtra.
import { valores, type Catalogo } from '../catalog/model';

export interface DefFaceta {
  /** id estável (vai na configuração salva e na sala online) */
  id: string;
  /** campo do catálogo */
  campo: string;
  /** "Gerações", "Partes", "Jogos" */
  rotulo: string;
  /** ordem dos valores; os que não estão aqui vão no fim, em ordem alfabética */
  ordem?: readonly string[];
  /** rótulo de um valor na tela (padrão: o próprio valor) */
  rotuloValor?: (v: string) => string;
  /** valores que não viram opção (ex.: "Desconhecido") */
  ignorar?: readonly string[];
}

export interface Faceta {
  id: string;
  campo: string;
  rotulo: string;
  valores: { id: string; rotulo: string; /** personagens com esse valor */ n: number }[];
}

/** Franquia -> faceta -> valores ligados. */
export type Filtros = Record<string, Record<string, string[]>>;

const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** As facetas de cada franquia (franquia fora daqui, inclusive as customizadas, não tem filtro). */
export const DEF_FACETAS: Record<string, readonly DefFaceta[]> = {
  pokemon: [{ id: 'geracao', campo: 'geracao', rotulo: 'Gerações', ordem: ROMANOS }],
  jojo: [{
    id: 'parte', campo: 'parte', rotulo: 'Partes',
    ordem: ['Part 1', 'Part 2', 'Part 3', 'Part 4', 'Part 5', 'Part 6', 'Part 7', 'Part 8', 'Part 9', 'Thus Spoke Kishibe Rohan'],
    rotuloValor: p => (p.startsWith('Part ') ? 'Parte ' + p.slice(5) : p === 'Thus Spoke Kishibe Rohan' ? 'Kishibe Rohan' : p),
  }],
};

export const temFacetas = (fr: string): boolean => !!DEF_FACETAS[fr]?.length;

/** As facetas da franquia com os valores do catálogo (vazio sem catálogo ou sem definição). */
export function facetasDe(fr: string, cat: Catalogo | null | undefined): Faceta[] {
  const defs = DEF_FACETAS[fr];
  if (!defs || !cat) return [];
  return defs.flatMap(d => {
    const n = new Map<string, number>();
    for (const info of cat.itens.values()) {
      for (const v of new Set(valores(info[d.campo]))) if (!d.ignorar?.includes(v)) n.set(v, (n.get(v) ?? 0) + 1);
    }
    if (n.size < 2) return [];
    const pos = (v: string) => { const i = d.ordem?.indexOf(v) ?? -1; return i < 0 ? Infinity : i; };
    const ids = [...n.keys()].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'pt-BR'));
    return [{ id: d.id, campo: d.campo, rotulo: d.rotulo, valores: ids.map(v => ({ id: v, rotulo: d.rotuloValor?.(v) ?? v, n: n.get(v)! })) }];
  });
}

/** O personagem entra? Sem filtro pra franquia ou sem catálogo, entra. */
export function passa(fr: string, nome: string, filtros: Filtros | null | undefined, cat: Catalogo | null | undefined): boolean {
  const f = filtros?.[fr];
  if (!f || !cat) return true;
  const defs = DEF_FACETAS[fr] ?? [];
  const info = cat.itens.get(nome);
  for (const [faceta, ligados] of Object.entries(f)) {
    const d = defs.find(x => x.id === faceta);
    if (!d || !ligados.length) continue;
    if (!info || !valores(info[d.campo]).some(v => ligados.includes(v))) return false;
  }
  return true;
}

/** A lista da franquia só com quem passa no filtro. */
export function filtrarLista<T extends { name: string }>(fr: string, itens: readonly T[], filtros: Filtros | null | undefined, cat: Catalogo | null | undefined): T[] {
  return filtros?.[fr] && cat ? itens.filter(it => passa(fr, it.name, filtros, cat)) : [...itens];
}

const MAX_VALORES = 300;
const MAX_TEXTO = 120;

/**
 * Filtros vindos de fora (configuração salva, mensagem da sala): só franquias e facetas conhecidas, valores em texto
 * curto, sem lista vazia. `frs` (opcional) limita às franquias escolhidas.
 */
export function limparFiltros(x: unknown, frs?: readonly string[]): Filtros {
  const out: Filtros = {};
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  for (const [fr, porFaceta] of Object.entries(x as Record<string, unknown>)) {
    const defs = DEF_FACETAS[fr];
    if (!defs || (frs && !frs.includes(fr)) || !porFaceta || typeof porFaceta !== 'object' || Array.isArray(porFaceta)) continue;
    const f: Record<string, string[]> = {};
    for (const [id, l] of Object.entries(porFaceta as Record<string, unknown>)) {
      if (!defs.some(d => d.id === id) || !Array.isArray(l)) continue;
      const vs = [...new Set(l.filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXTO))].slice(0, MAX_VALORES);
      if (vs.length) f[id] = vs;
    }
    if (Object.keys(f).length) out[fr] = f;
  }
  return out;
}

/**
 * Liga ou desliga um valor da faceta. O último ligado não desliga; todos ligados = a faceta sai do filtro (e a
 * franquia, se não sobrar faceta). Devolve um objeto novo.
 */
export function alternarValor(filtros: Filtros, fr: string, faceta: Faceta, v: string): Filtros {
  if (!faceta.valores.some(x => x.id === v)) return filtros;
  const todos = faceta.valores.map(x => x.id);
  const atual = filtros[fr]?.[faceta.id]?.filter(x => todos.includes(x)) ?? todos;
  const novo = atual.includes(v) ? (atual.length > 1 ? atual.filter(x => x !== v) : atual) : todos.filter(x => atual.includes(x) || x === v);
  return comFaceta(filtros, fr, faceta.id, novo.length >= todos.length ? null : novo);
}

/** Troca os valores de uma faceta (null = todos). */
export function comFaceta(filtros: Filtros, fr: string, faceta: string, ligados: readonly string[] | null): Filtros {
  const porFr = { ...(filtros[fr] ?? {}) };
  if (ligados && ligados.length) porFr[faceta] = [...ligados];
  else delete porFr[faceta];
  const out = { ...filtros };
  if (Object.keys(porFr).length) out[fr] = porFr;
  else delete out[fr];
  return out;
}

/** O valor está ligado? */
export const ligadoNoFiltro = (filtros: Filtros | null | undefined, fr: string, faceta: string, v: string): boolean => {
  const l = filtros?.[fr]?.[faceta];
  return !l || l.includes(v);
};

/** "gerações I e III" / "Parte 4 e Parte 5"; vazio = sem filtro na franquia. */
export function textoFiltros(fr: string, filtros: Filtros | null | undefined, facetas: readonly Faceta[]): string {
  const f = filtros?.[fr];
  if (!f) return '';
  return facetas.flatMap(fa => {
    const l = f[fa.id];
    if (!l) return [];
    const ns = fa.valores.filter(v => l.includes(v.id)).map(v => v.rotulo);
    if (!ns.length) return [];
    const lista = ns.length === 1 ? ns[0]! : ns.slice(0, -1).join(', ') + ' e ' + ns.at(-1);
    const um = fa.rotulo.replace(/s$/, '').replace(/õe$/, 'ão');
    return [ns.every(n => n.startsWith(um)) ? lista : `${(ns.length === 1 ? um : fa.rotulo).toLowerCase()} ${lista}`];
  }).join('; ');
}
