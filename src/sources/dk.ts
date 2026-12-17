import type { Source } from '../types';
import { listaLocal } from './lista-local';

export const DK_URL = 'dk/list.json';

// Donkey Kong: Kongs, Kremlings, bichos, inimigos e chefes da série Donkey Kong (arcade, Country, Land, 64, Jungle Beat,
// Returns, Tropical Freeze, Bananza...), pela Super Mario Wiki. Sai do mesmo mario.mjs que a lista do Super Mario: quem
// aparece nas duas fica na franquia em que estreou. Lista em public/dk/list.json; imagens de mario.wiki.gallery.
export const dk: Source = { key: 'dk', label: 'Donkey Kong', load: listaLocal(DK_URL) };
