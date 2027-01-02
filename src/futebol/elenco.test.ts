import { describe, expect, it } from 'vitest';
import type { Entry } from '../types';
import { cotas, montarTimes, SORTEIO } from './elenco';
import { porTimeCom } from './jogo';
import { sorteDe } from './sorte';
import { timePronto } from './times';

const e = (fr: string, name: string): Entry => ({ fr, name, img: '' });
const listas = Object.fromEntries(['pokemon', 'lol', 'dk'].map(f => [f, Array.from({ length: 20 }, (_, i) => e(f, `${f}${i}`))]));
const acha = (fr: string, nome: string) => (fr === 'bakugan' ? undefined : e(fr, nome));
const ids = (t: Entry[]) => t.map(x => `${x.fr}|${x.name}`);

describe('montar os times', () => {
  it('sorteio: completa os dois, mistura franquias e não repete', () => {
    const t = montarTimes(11, [{ escolhidos: [], base: SORTEIO }, { escolhidos: [], base: SORTEIO }], listas, acha, sorteDe(3));
    expect(t.map(x => x.length)).toEqual([11, 11]);
    expect(new Set(t.flatMap(ids)).size).toBe(22);
    for (const x of t) expect(new Set(x.map(k => k.fr)).size).toBe(3);
  });
  it('escolhidos entram primeiro e o goleiro do time pronto vai pro gol', () => {
    const p = timePronto('gelo')!;
    const [a] = montarTimes(5, [{ escolhidos: [e('lol', 'Ahri')], base: 'gelo' }, { escolhidos: [], base: SORTEIO }], listas, acha, sorteDe(1));
    expect(a.map(x => x.name)).toEqual([p.gente[0]![1], 'Ahri', p.gente[1]![1], p.gente[2]![1], p.gente[3]![1]]);
  });
  it('time cheio de escolhidos fica na ordem em que a pessoa pôs', () => {
    const meus = ['a', 'b', 'c'].map(n => e('lol', n));
    const [a] = montarTimes(3, [{ escolhidos: meus, base: 'gelo' }, { escolhidos: [], base: SORTEIO }], listas, acha, sorteDe(1));
    expect(a).toEqual(meus);
  });
  it('os dois no mesmo time pronto: ninguém repete, e quem falta é sorteado', () => {
    const t = montarTimes(11, [{ escolhidos: [], base: 'rochedo' }, { escolhidos: [], base: 'rochedo' }], listas, acha, sorteDe(2));
    expect(t.map(x => x.length)).toEqual([11, 11]);
    expect(new Set(t.flatMap(ids)).size).toBe(22);
  });
  it('sem lista nenhuma não trava', () => {
    expect(montarTimes(5, [{ escolhidos: [], base: SORTEIO }, { escolhidos: [], base: SORTEIO }], {}, acha, sorteDe(2))).toEqual([[], []]);
  });
});
describe('divisão das vagas', () => {
  it('reparte por igual', () => { expect(cotas(5, 2)).toEqual([3, 2]); expect(cotas(11, 3)).toEqual([4, 4, 3]); expect(cotas(5, 1)).toEqual([5]); });
  it('o time cresce se tiver gente demais', () => { expect(porTimeCom(2, [0, 0, 0, 1])).toBe(4); expect(porTimeCom(5, [0])).toBe(5); });
});
