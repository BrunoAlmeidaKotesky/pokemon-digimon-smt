import type { Source } from '../types';
import { listaLocal } from './lista-local';

export const MARIO_URL = 'mario/list.json';

// Super Mario: personagens, inimigos e chefes da série principal, pilotos do Mario Kart e chefes e parceiros dos RPGs,
// pela Super Mario Wiki. A API manda CORS, mas a lista sai de dezenas de categorias e da ficha de cada página: fica em
// public/mario/list.json (gerada pelo mario.mjs, que também separa o que é do Donkey Kong) e só as imagens vêm de
// mario.wiki.gallery. A imagem é a da ficha da wiki.
export const mario: Source = { key: 'mario', label: 'Super Mario', load: listaLocal(MARIO_URL) };
