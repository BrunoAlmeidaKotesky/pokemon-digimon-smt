// Top da galera: a busca e os filtros da grade de escolha. Lógica pura; as facetas (gerações, partes, lado...) são as
// mesmas do filtro por franquia (src/filtros/facetas.ts).
import { normalizar, type Catalogo, type Linha } from '../catalog/model';
import { passa, type Faceta, type Filtros } from '../filtros/facetas';

export interface FiltroGrade {
  /** busca no nome e nas informações do catálogo */
  q: string;
  /** id da faceta -> valor escolhido ('' ou ausente = todos) */
  facetas: Record<string, string>;
}
export const gradeVazia = (): FiltroGrade => ({ q: '', facetas: {} });
export const temFiltroGrade = (f: FiltroGrade): boolean => !!f.q.trim() || Object.values(f.facetas).some(Boolean);

function comFacetas(fr: string, linhas: readonly Linha[], facetas: Record<string, string>, cat: Catalogo | null): readonly Linha[] {
  const f = Object.fromEntries(Object.entries(facetas).filter(([, v]) => v).map(([id, v]) => [id, [v]]));
  if (!cat || !Object.keys(f).length) return linhas;
  const filtros: Filtros = { [fr]: f };
  return linhas.filter(l => passa(fr, l.nome, filtros, cat));
}

/**
 * Quem aparece na grade: passa em cada faceta e tem todas as palavras da busca. Primeiro quem começa com o texto,
 * depois quem tem o texto no nome, depois quem só tem nas informações; dentro de cada grupo, a ordem da lista.
 */
export function filtrarGrade(fr: string, linhas: readonly Linha[], f: FiltroGrade, cat: Catalogo | null): Linha[] {
  const base = comFacetas(fr, linhas, f.facetas, cat);
  const texto = normalizar(f.q.trim());
  if (!texto) return [...base];
  const termos = texto.split(/\s+/);
  const grupos: [Linha[], Linha[], Linha[]] = [[], [], []];
  for (const l of base) {
    if (!termos.every(t => l.busca.includes(t))) continue;
    const nome = normalizar(l.nome);
    grupos[nome.startsWith(texto) ? 0 : termos.every(t => nome.includes(t)) ? 1 : 2].push(l);
  }
  return grupos.flat();
}

/** As opções de cada faceta com quantos personagens cada valor traria junto com as OUTRAS facetas escolhidas (sem os vazios). */
export function opcoesGrade(fr: string, linhas: readonly Linha[], facetas: readonly Faceta[], f: FiltroGrade, cat: Catalogo | null): Faceta[] {
  return facetas.map(fa => {
    const resto = comFacetas(fr, linhas, { ...f.facetas, [fa.id]: '' }, cat);
    const valores = fa.valores
      .map(v => ({ ...v, n: comFacetas(fr, resto, { [fa.id]: v.id }, cat).length }))
      .filter(v => v.n > 0 || f.facetas[fa.id] === v.id);
    return { ...fa, valores };
  });
}
