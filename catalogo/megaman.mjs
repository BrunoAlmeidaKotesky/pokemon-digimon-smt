// Mega Man: série, jogo, número de série, criador, arma especial e fraqueza já vêm em public/megaman/list.json (o
// megaman.mjs da raiz lê tudo da caixa de informações de cada página da Mega Man Knowledge Base). O ano sai do jogo.

import fs from 'node:fs/promises';
import { JOGOS } from '../megaman.mjs';

const LISTA = 'public/megaman/list.json';
const ANO = new Map(JOGOS.map(j => [j.jogo, j.ano]));

export default {
  chave: 'megaman',
  fonte: 'Mega Man Knowledge Base',
  campos: [
    { id: 'serie', rotulo: 'Série' },
    { id: 'jogo', rotulo: 'Jogo' },
    { id: 'ano', rotulo: 'Lançamento' },
    { id: 'numero', rotulo: 'Número de série' },
    { id: 'criador', rotulo: 'Criador' },
    { id: 'arma', rotulo: 'Arma especial' },
    { id: 'fraqueza', rotulo: 'Fraqueza' },
  ],
  async gerar() {
    const lista = JSON.parse(await fs.readFile(LISTA, 'utf8'));
    const itens = {};
    for (const [nome, , serie, jogo, numero, criadores, arma, fraqueza] of lista) {
      const info = { serie, jogo };
      if (ANO.has(jogo)) info.ano = ANO.get(jogo);
      if (numero) info.numero = numero;
      // um só vira texto (compara igual ou diferente no Adivinha); dois (o Mega Man 3 é do Light e do Wily), lista
      if (criadores.length) info.criador = criadores.length === 1 ? criadores[0] : criadores;
      if (arma) info.arma = arma;
      if (fraqueza) info.fraqueza = fraqueza;
      itens[nome] = info;
    }
    return { itens };
  },
};
