// DC: tudo já vem em public/dc/list.json (o marvel-dc.mjs da raiz lê as páginas da DC Database). Os mesmos campos da
// Marvel, sem a espécie: a DC Database não tem uma categoria confiável pra ela.

import { CAMPOS, itensDe } from './marvel.mjs';

export default {
  chave: 'dc',
  fonte: 'DC Database',
  campos: CAMPOS.filter(c => c.id !== 'especie'),
  async gerar() { return { itens: await itensDe('public/dc/list.json') }; },
};
