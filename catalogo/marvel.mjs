// Marvel: tudo já vem em public/marvel/list.json (o marvel-dc.mjs da raiz lê as páginas da Marvel Database).

import fs from 'node:fs/promises';

/** Campos das duas editoras (o catalogo/dc.mjs usa os mesmos). */
export const CAMPOS = [
  { id: 'lado', rotulo: 'Lado' },
  { id: 'equipe', rotulo: 'Equipe' },
  { id: 'decada', rotulo: 'Década de estreia' },
  { id: 'ano', rotulo: 'Ano de estreia' },
  { id: 'nomeReal', rotulo: 'Nome verdadeiro' },
  { id: 'genero', rotulo: 'Gênero' },
  { id: 'especie', rotulo: 'Espécie' },
  { id: 'identidade', rotulo: 'Identidade' },
  { id: 'olhos', rotulo: 'Olhos' },
  { id: 'cabelo', rotulo: 'Cabelo' },
  { id: 'criador', rotulo: 'Criadores' },
  { id: 'aparicoes', rotulo: 'Aparições nos quadrinhos' },
];

/** Linhas da lista -> itens do catálogo; campo vazio fica de fora. */
export async function itensDe(arquivo) {
  const itens = {};
  for (const [nome, , lado, equipes, ano, nomeReal, genero, especies, identidade, olhos, cabelo, criadores, aparicoes] of JSON.parse(await fs.readFile(arquivo, 'utf8'))) {
    const info = { lado, equipe: equipes, decada: ano && `Anos ${ano - (ano % 10)}`, ano, nomeReal, genero, especie: especies, identidade, olhos, cabelo, criador: criadores, aparicoes };
    // lista de um item vira texto (compara igual ou diferente no Adivinha)
    itens[nome] = Object.fromEntries(Object.entries(info).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => [k, Array.isArray(v) && v.length === 1 ? v[0] : v]));
  }
  return itens;
}

export default {
  chave: 'marvel',
  fonte: 'Marvel Database',
  campos: CAMPOS,
  async gerar() { return { itens: await itensDe('public/marvel/list.json') }; },
};
