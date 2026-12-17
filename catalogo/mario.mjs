// Super Mario: os personagens de public/mario/list.json (gerada pelo mario.mjs da raiz), com a ficha e as categorias
// de cada página da Super Mario Wiki: tipo (jogável, aliado, coadjuvante, inimigo, chefe), espécie, série e jogo de
// estreia e o ano. A lógica é a mesma do Donkey Kong e fica no mario.mjs.
import { CAMPOS, catalogo } from '../mario.mjs';

export default { chave: 'mario', fonte: 'Super Mario Wiki', campos: CAMPOS, gerar: () => catalogo('mario') };
