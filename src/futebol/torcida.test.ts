import { describe, expect, it } from 'vitest';
import type { Item } from '../types';
import { sorteDe } from './sorte';
import { sortearTorcida } from './torcida';

const lista = (fr: string, n: number, img = true): Item[] => Array.from({ length: n }, (_, i) => ({ name: `${fr}${i}`, img: img ? `https://x/${fr}/${i}.png` : '' }) as Item);
const listas = { a: lista('a', 50), b: lista('b', 50), c: lista('c', 50), d: lista('d', 50), e: lista('e', 50), vazia: null, semImagem: lista('semImagem', 9, false) };
const franquia = (u: string) => u.split('/')[3];

describe('torcida', () => {
  it('só franquias que não estão em campo, sem repetir ninguém e sem uma dominar', () => {
    const t = sortearTorcida(listas, [{ fr: 'a', name: 'a1' }], 20, sorteDe(5));
    expect(new Set(t).size).toBe(20);
    for (const fr of ['b', 'c', 'd', 'e']) expect(t.filter(u => franquia(u) === fr).length).toBeGreaterThanOrEqual(3);
    expect(t.filter(u => franquia(u) === 'a')).toEqual([]);
  });
  it('a mesma semente dá a mesma torcida; outra, outra', () => {
    const t = (s: number) => sortearTorcida(listas, [{ fr: 'a', name: 'a1' }], 20, sorteDe(s));
    expect(t(5)).toEqual(t(5));
    expect(t(5)).not.toEqual(t(6));
  });
  it('com poucas franquias de fora, elas vêm primeiro e as que jogam completam', () => {
    const t = sortearTorcida({ a: listas.a, b: listas.b, c: listas.c }, [{ fr: 'a', name: 'a1' }, { fr: 'b', name: 'b1' }], 30, sorteDe(2));
    expect(t.map(franquia).slice(0, 5)).toEqual(['c', 'c', 'c', 'c', 'c']);
    expect(t.length).toBe(30);
    expect(new Set(t.slice(5).map(franquia))).toEqual(new Set(['a', 'b']));
  });
  it('quem está em campo não aparece na torcida', () => {
    const emCampo = [...lista('a', 48).map(x => ({ fr: 'a', name: x.name })), { fr: 'b', name: 'b0' }], t = sortearTorcida({ a: listas.a, b: listas.b }, emCampo, 60, sorteDe(1));
    expect(new Set(t.map(franquia))).toEqual(new Set(['a', 'b']));
    for (const e of emCampo) expect(t).not.toContain(`https://x/${e.fr}/${e.name.slice(1)}.png`);
  });
  it('sem lista nenhuma, arquibancada sem personagens', () => {
    expect(sortearTorcida({ vazia: null, semImagem: listas.semImagem }, [], 20, sorteDe(1))).toEqual([]);
  });
});
