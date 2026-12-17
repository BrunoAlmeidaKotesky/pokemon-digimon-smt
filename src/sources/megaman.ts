import type { Source } from '../types';
import { listaLocal } from './lista-local';

export const MEGAMAN_URL = 'megaman/list.json';

// Mega Man: os Robot Masters da série clássica e os Mavericks da série X, com os principais (Mega Man, X, Zero...),
// pela Mega Man Knowledge Base (Fandom), com a arte da caixa de informações de cada página. A API da wiki manda CORS,
// mas seriam ~40 pedidos a cada visita: a lista fica em public/megaman/list.json (gerada pelo megaman.mjs) e só as
// imagens vêm da wiki.
export const megaman: Source = { key: 'megaman', label: 'Mega Man', load: listaLocal(MEGAMAN_URL) };
