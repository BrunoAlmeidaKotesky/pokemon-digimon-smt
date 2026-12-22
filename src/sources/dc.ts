import type { Source } from '../types';
import { listaLocal } from './lista-local';

export const DC_URL = 'dc/list.json';

// DC: 337 heróis, vilões e anti-heróis, pela DC Database (Fandom), do mesmo jeito da Marvel: escolha à mão no
// marvel-dc-escolhas.mjs, lista em public/dc/list.json (gerada pelo marvel-dc.mjs) e só as imagens vêm da wiki.
export const dc: Source = { key: 'dc', label: 'DC', load: listaLocal(DC_URL) };
