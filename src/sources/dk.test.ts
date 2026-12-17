import { afterEach, describe, expect, it, vi } from 'vitest';
import { dk, DK_URL } from './dk';
import { json, stubFetch, text, urls } from './test-utils';

afterEach(() => { vi.unstubAllGlobals(); });

// A lista real (public/dk/list.json) e o catálogo são conferidos junto com os do Super Mario em mario.test.ts: os dois
// saem do mesmo mario.mjs.
describe('dk', () => {
  it('rótulo e chave', () => {
    expect(dk.key).toBe('dk');
    expect(dk.label).toBe('Donkey Kong');
    expect(dk.optional).toBeUndefined();
  });

  it('lê a lista local', async () => {
    const f = stubFetch();
    await dk.load();
    expect(urls(f)).toEqual([DK_URL]);
    expect(DK_URL).toBe('dk/list.json');
  });

  it('40 na fixture, só nome e imagem; nomes com vírgula, acento, apóstrofo e parênteses passam iguais', async () => {
    stubFetch();
    const d = await dk.load();
    expect(d).toHaveLength(40);
    expect(d[0]).toEqual({ name: 'Donkey Kong', img: 'https://mario.wiki.gallery/images/thumb/6/66/Donkey_Kong_Thumbs_Up_2025.png/400px-Donkey_Kong_Thumbs_Up_2025.png' });
    expect(d.map(x => x.name)).toEqual(expect.arrayContaining(['K. Rool, King of Rot', 'Dōryī', "Tsutan'ōmen", 'Buzzard (character)', 'Buzzard (enemy)']));
    expect(new Set(d.map(x => x.name)).size).toBe(40);
    for (const x of d) expect(Object.keys(x).sort()).toEqual(['img', 'name']);
  });

  it('falha se a lista vier vazia ou não carregar', async () => {
    stubFetch(() => json([]));
    await expect(dk.load()).rejects.toThrow('vazio');
    stubFetch(() => text('not found', 404));
    await expect(dk.load()).rejects.toThrow();
  });
});
