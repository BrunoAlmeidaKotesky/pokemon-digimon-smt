// Donkey Kong: os personagens de public/dk/list.json (gerada pelo mario.mjs da raiz), com a ficha e as categorias de
// cada página da Super Mario Wiki. Os mesmos campos do Super Mario; a lógica fica no mario.mjs.
import { CAMPOS, catalogo } from '../mario.mjs';

export default { chave: 'dk', fonte: 'Super Mario Wiki', campos: CAMPOS, gerar: () => catalogo('dk') };
