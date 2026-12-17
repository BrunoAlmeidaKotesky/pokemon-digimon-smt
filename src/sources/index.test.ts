import { describe, expect, it } from 'vitest';
import { KEYS, LABELS, SOURCES, nice, resolve } from './index';
import { resolve as resolveDireto } from './resolve';
import { nice as niceDireto } from './text';

describe('SOURCES / KEYS / LABELS', () => {
  it('as dezenove franquias, na ordem do site', () => {
    expect(KEYS).toEqual(['pokemon', 'digimon', 'smt', 'persona', 'jojo', 'ygo', 'bakugan', 'lol', 'overwatch', 'deadlock', 'ff', 'zelda', 'brainrot', 'minecraft', 'kamenrider', 'mario', 'dk', 'megaman', 'sujimon']);
    expect(SOURCES.map(s => s.key)).toEqual(KEYS);
  });

  it('rótulos', () => {
    expect(LABELS).toEqual({
      pokemon: 'Pokémon', digimon: 'Digimon', smt: 'SMT', persona: 'Persona', jojo: 'JoJo', ygo: 'Yu-Gi-Oh!', bakugan: 'Bakugan', lol: 'LoL', overwatch: 'Overwatch', deadlock: 'Deadlock', ff: 'Final Fantasy', zelda: 'Zelda', brainrot: 'Brainrot', minecraft: 'Minecraft', kamenrider: 'Kamen Rider', mario: 'Super Mario', dk: 'Donkey Kong', megaman: 'Mega Man', sujimon: 'Sujimon',
    });
  });

  it('só Sujimon é opcional, só SMT e Persona têm lista pronta', () => {
    expect(SOURCES.filter(s => s.optional).map(s => s.key)).toEqual(['sujimon']);
    expect(SOURCES.filter(s => s.initial).map(s => s.key)).toEqual(['smt', 'persona']);
  });

  it('reexporta nice e resolve', () => {
    expect(nice).toBe(niceDireto);
    expect(resolve).toBe(resolveDireto);
  });
});
