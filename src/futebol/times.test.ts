import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POR_TIME } from './tipos';
import { TIMES_PRONTOS } from './times';

const lidos = new Map<string, Record<string, unknown>>();
const catalogo = (fr: string) => {
  let c = lidos.get(fr);
  if (!c) lidos.set(fr, c = (JSON.parse(readFileSync(`public/catalogo/${fr}.json`, 'utf8')) as { itens: Record<string, unknown> }).itens);
  return c;
};

describe('times prontos', () => {
  it.each(TIMES_PRONTOS.map(t => [t.nome, t] as const))('%s: todo mundo existe no site e mistura franquias', (_n, t) => {
    for (const [fr, nome] of t.gente) expect(catalogo(fr), `${fr}: ${nome}`).toHaveProperty([nome]);
    expect(t.gente.length).toBeGreaterThanOrEqual(POR_TIME.max);
    expect(new Set(t.gente.slice(0, POR_TIME.def).map(g => g[0])).size).toBeGreaterThanOrEqual(4);
  });
  it('ninguém joga em dois times', () => {
    const todos = TIMES_PRONTOS.flatMap(t => t.gente.map(g => g.join('|')));
    expect(new Set(todos).size).toBe(todos.length);
  });
});
