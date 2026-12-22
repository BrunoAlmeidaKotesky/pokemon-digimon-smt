import type { Source } from '../types';
import { listaLocal } from './lista-local';

export const MARVEL_URL = 'marvel/list.json';

// Marvel: 350 heróis, vilões e anti-heróis, pela Marvel Database (Fandom), com a imagem da caixa de informações de cada
// página. A wiki tem dezenas de milhares de personagens: quem entra é escolhido à mão no marvel-dc-escolhas.mjs, e a lista
// fica em public/marvel/list.json (gerada pelo marvel-dc.mjs); só as imagens vêm da wiki.
export const marvel: Source = { key: 'marvel', label: 'Marvel', load: listaLocal(MARVEL_URL) };
