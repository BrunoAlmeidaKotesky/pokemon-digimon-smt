// Itens editáveis de uma ficha (os papéis do Time dos sonhos; serve pra qualquer modo em que o host define a lista de
// itens que cada um preenche com um personagem): limpeza, limites e as mudanças do editor do lobby. Lógica pura.
import { normalizar } from '../catalog/model';
import { limparLivre } from './texto';

/** Os limites de uma lista de itens: quantos, o tamanho de cada nome, a lista padrão e o nome de um item novo. */
export interface LimitesItens {
  min: number;
  max: number;
  /** caracteres de cada nome */
  maxTexto: number;
  padrao: readonly string[];
  /** nome de um item acrescentado ("Novo papel"; o segundo vira "Novo papel 2") */
  novo: string;
}

/** Dois nomes são o mesmo item sem diferença de maiúscula nem de acento ("Lider" = "Líder"). */
export const mesmoItem = (a: string, b: string) => normalizar(a) === normalizar(b);

/** Nome de um item como fica guardado: espaços viram um, sem o que não aparece, até `maxTexto` ('' = não vale). */
export const limparItem = (s: string, l: LimitesItens) => limparLivre(s, l.maxTexto);

/**
 * A lista que veio da configuração (salva ou da rede): só textos, limpos, sem vazio nem repetido, até `max`. Com menos
 * de `min` (ou o que não for lista), volta a padrão.
 */
export function limparItens(x: unknown, l: LimitesItens): string[] {
  if (!Array.isArray(x)) return [...l.padrao];
  const out: string[] = [];
  for (const v of x) {
    if (out.length >= l.max) break;
    const t = typeof v === 'string' ? limparItem(v, l) : '';
    if (t && !out.some(o => mesmoItem(o, t))) out.push(t);
  }
  return out.length >= l.min ? out : [...l.padrao];
}

/** Troca o nome do item `i`; nome vazio ou repetido não vale (devolve o motivo). */
export function renomearItem(itens: readonly string[], i: number, texto: string, l: LimitesItens): { itens: string[] } | { erro: string } {
  const t = limparItem(texto, l);
  if (!t) return { erro: 'Escreva um nome.' };
  if (itens.some((x, j) => j !== i && mesmoItem(x, t))) return { erro: `Já tem “${t}” na lista.` };
  return { itens: itens.map((x, j) => (j === i ? t : x)) };
}

/** Um item a mais no fim ("Novo papel", "Novo papel 2"...); no máximo, a lista fica igual. */
export function novoItem(itens: readonly string[], l: LimitesItens): string[] {
  if (itens.length >= l.max) return [...itens];
  let nome = l.novo;
  for (let n = 2; itens.some(x => mesmoItem(x, nome)); n++) nome = `${l.novo} ${n}`;
  return [...itens, limparItem(nome, l)];
}

/** Tira o item `i`; no mínimo, a lista fica igual. */
export function tirarItem(itens: readonly string[], i: number, l: LimitesItens): string[] {
  return itens.length <= l.min ? [...itens] : itens.filter((_, j) => j !== i);
}
