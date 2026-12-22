// Aba Adivinha: as franquias do jogo (cada uma é um "grupo"; SMT e Persona jogam juntas), os submodos e as colunas
// do Clássico. Os ids das colunas são os campos de public/catalogo/<chave>.json.
import type { FranchiseKey } from '../types';
import type { Info } from '../catalog/model';
import { LADOS, SERIES_DK, SERIES_MARIO } from '../filtros/facetas';

/** Imagem = recorte nítido que abre a cada erro; Blur = zoom desfocado (até 21/11/2026 se chamava Imagem). */
export type Submodo = 'classico' | 'imagem' | 'blur' | 'emoji';
/** Os submodos, na ordem do percurso do dia e do "Todos" do livre. */
export const SUBMODOS: { id: Submodo; rotulo: string }[] = [
  { id: 'classico', rotulo: 'Clássico' },
  { id: 'imagem', rotulo: 'Imagem' },
  { id: 'blur', rotulo: 'Blur' },
  { id: 'emoji', rotulo: 'Emoji' },
];
export const ETAPAS: readonly Submodo[] = SUBMODOS.map(s => s.id);
export const rotuloSubmodo = (s: Submodo) => SUBMODOS.find(x => x.id === s)?.rotulo ?? s;
export const isSubmodo = (x: unknown): x is Submodo => SUBMODOS.some(s => s.id === x);

/** texto compara por conjunto (igual, em parte, nada); número e romano mostram seta pra cima ou pra baixo */
export type TipoColuna = 'texto' | 'numero' | 'romano';
export interface Coluna {
  id: string;
  rotulo: string;
  tipo: TipoColuna;
  /** valor quando a franquia não tem o campo no catálogo (Persona não tem raça: vira "Persona") */
  fixo?: Record<FranchiseKey, string>;
  /** campo do catálogo de onde vem o valor, quando não é o `id` (Tipo 1 e Tipo 2 vêm de `tipo`) */
  campo?: string;
  /** item da lista do campo (0 = primeiro); sem esse item, `vazio` (o 2º tipo de quem só tem um: "Nenhum") */
  indice?: number;
  vazio?: string;
  /** número com unidade: "0,2 m", "0,8 kg" */
  unidade?: string;
}
export interface Grupo {
  id: string;
  rotulo: string;
  /** franquias do site que entram no grupo */
  frs: FranchiseKey[];
  colunas: Coluna[];
  /**
   * Quem entra no jogo, pelas informações do catálogo e pelo nome (vale em todos os submodos, no do dia, no livre, no online e no
   * autocompletar; o resto do site continua com a lista inteira). Sem isso, entra todo mundo que tem catálogo.
   */
  aceita?: (info: Info, nome: string) => boolean;
  /**
   * Recorte que o jogador pode escolher no livre e na sala online (nunca no desafio do dia): quais valores do campo
   * entram. Campo de lista (parte do JoJo): entra quem tem pelo menos um dos valores ligados.
   */
  recorte?: Recorte;
}
export interface Recorte {
  campo: string;
  /** "Gerações", "Partes" */
  rotulo: string;
  valores: { id: string; rotulo: string }[];
}

/** JoJo: só Stands do anime e do mangá (pelo menos uma parte de 3 a 9 ou o Kishibe Rohan). */
export const PARTES_JOJO = ['Part 3', 'Part 4', 'Part 5', 'Part 6', 'Part 7', 'Part 8', 'Part 9', 'Thus Spoke Kishibe Rohan'];
const jojoDoAnime = (info: Info) => [info.parte ?? []].flat().some(p => PARTES_JOJO.includes(String(p)));
/** Pokémon que o usuário tirou do Adivinha (21/11/2026): os Paradoxos e o Unown (28 formas de letra). */
export const POKEMON_FORA: ReadonlySet<string> = new Set([
  'Unown', 'Great Tusk', 'Scream Tail', 'Brute Bonnet', 'Flutter Mane', 'Slither Wing', 'Sandy Shocks', 'Roaring Moon', 'Walking Wake', 'Gouging Fire',
  'Raging Bolt', 'Iron Treads', 'Iron Bundle', 'Iron Hands', 'Iron Jugulis', 'Iron Moth', 'Iron Thorns', 'Iron Valiant', 'Iron Leaves', 'Iron Boulder',
  'Iron Crown',
]);
/** Pokémon: só as espécies (sem Mega, Gigantamax nem formas alternativas, que têm `variante` no catálogo), menos POKEMON_FORA. */
const soEspecie = (info: Info, nome: string) => info.variante === undefined && !POKEMON_FORA.has(nome);
/** SMT + Persona: sem as variantes Picaro do Persona 5 Royal (a mesma Persona com outra roupa). */
const semPicaro = (_info: Info, nome: string) => !/ Picaro$/.test(nome);

const t = (id: string, rotulo: string, tipo: TipoColuna = 'texto'): Coluna => ({ id, rotulo, tipo });
const tipoN = (n: number): Coluna => ({ id: `tipo${n + 1}`, rotulo: `Tipo ${n + 1}`, tipo: 'texto', campo: 'tipo', indice: n, vazio: 'Nenhum' });

/** Tipo (jogável, aliado, coadjuvante, inimigo, chefe), espécie, série e jogo de estreia e o ano. */
const COLUNAS_MARIO_DK: Coluna[] = [
  t('tipo', 'Tipo'), t('especie', 'Espécie'), t('serie', 'Série de estreia'), t('estreia', 'Jogo de estreia'), t('ano', 'Ano de estreia', 'numero'),
];

/** Marvel e DC: os mesmos campos (marvel-dc.mjs); só a Marvel tem espécie. O nome verdadeiro e os criadores ficam de fora. */
const colunasHerois = (especie: boolean): Coluna[] => [
  t('lado', 'Lado'), t('equipe', 'Equipe'), t('genero', 'Gênero'), ...(especie ? [t('especie', 'Espécie')] : []), t('identidade', 'Identidade'),
  t('olhos', 'Olhos'), t('cabelo', 'Cabelo'), t('ano', 'Ano de estreia', 'numero'), t('aparicoes', 'Aparições', 'numero'),
];
const recorteLado = (): Recorte => ({ campo: 'lado', rotulo: 'Lados', valores: LADOS.map(l => ({ id: l, rotulo: l })) });

export const GRUPOS: Grupo[] = [
  {
    id: 'lol', rotulo: 'LoL', frs: ['lol'],
    colunas: [t('classe', 'Classe'), t('regiao', 'Região'), t('alcance', 'Alcance'), t('dano', 'Dano'), t('recurso', 'Recurso'), t('ano', 'Lançamento', 'numero'), t('genero', 'Gênero')],
  },
  { id: 'overwatch', rotulo: 'Overwatch', frs: ['overwatch'], colunas: [t('funcao', 'Função'), t('subfuncao', 'Subfunção'), t('afiliacao', 'Afiliação'), t('pais', 'País'), t('especie', 'Espécie')] },
  { id: 'deadlock', rotulo: 'Deadlock', frs: ['deadlock'], colunas: [t('tipo', 'Tipo'), t('arma', 'Arma'), t('disparo', 'Disparo'), t('genero', 'Gênero')] },
  {
    id: 'pokemon', rotulo: 'Pokémon', frs: ['pokemon'], aceita: soEspecie,
    recorte: { campo: 'geracao', rotulo: 'Gerações', valores: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map(g => ({ id: g, rotulo: g })) },
    colunas: [
      tipoN(0), tipoN(1), t('geracao', 'Geração', 'romano'), t('estagio', 'Estágio', 'numero'), t('cor', 'Cor'), t('forma', 'Forma'), t('habitat', 'Habitat'),
      { ...t('altura', 'Altura', 'numero'), unidade: 'm' }, { ...t('peso', 'Peso', 'numero'), unidade: 'kg' },
    ],
  },
  {
    id: 'jojo', rotulo: 'JoJo', frs: ['jojo'], aceita: jojoDoAnime,
    recorte: { campo: 'parte', rotulo: 'Partes', valores: PARTES_JOJO.map(p => ({ id: p, rotulo: p.startsWith('Part ') ? 'Parte ' + p.slice(5) : 'Kishibe Rohan' })) },
    colunas: [t('parte', 'Parte'), t('alcance', 'Alcance'), t('forma', 'Forma'), t('mecanica', 'Mecânica')],
  },
  {
    id: 'megaten', rotulo: 'SMT + Persona', frs: ['smt', 'persona'], aceita: semPicaro,
    colunas: [
      { ...t('raca', 'Raça'), fixo: { persona: 'Persona' } }, t('arcana', 'Arcana'), t('mitologia', 'Mitologia'), t('nivel', 'Nível', 'numero'),
      t('fraco', 'Fraqueza'), t('resiste', 'Resiste'), t('atributo', 'Atributo mais forte'),
    ],
  },
  // Super Mario e Donkey Kong: os mesmos campos (mario.mjs); o recorte é a série do jogo de estreia
  {
    id: 'mario', rotulo: 'Super Mario', frs: ['mario'],
    recorte: { campo: 'serie', rotulo: 'Séries', valores: SERIES_MARIO.map(s => ({ id: s, rotulo: s })) },
    colunas: COLUNAS_MARIO_DK,
  },
  {
    id: 'dk', rotulo: 'Donkey Kong', frs: ['dk'],
    recorte: { campo: 'serie', rotulo: 'Séries', valores: SERIES_DK.map(s => ({ id: s, rotulo: s })) },
    colunas: COLUNAS_MARIO_DK,
  },
  {
    // série e jogo de estreia; o número de série e a arma especial são de um personagem só e não dariam pista
    id: 'megaman', rotulo: 'Mega Man', frs: ['megaman'],
    recorte: { campo: 'serie', rotulo: 'Séries', valores: [{ id: 'Clássica', rotulo: 'Clássica' }, { id: 'X', rotulo: 'X' }] },
    colunas: [t('serie', 'Série'), t('jogo', 'Jogo'), t('ano', 'Lançamento', 'numero'), t('criador', 'Criador'), t('fraqueza', 'Fraqueza')],
  },
  { id: 'marvel', rotulo: 'Marvel', frs: ['marvel'], recorte: recorteLado(), colunas: colunasHerois(true) },
  { id: 'dc', rotulo: 'DC', frs: ['dc'], recorte: recorteLado(), colunas: colunasHerois(false) },
];
export const GRUPO_PADRAO = 'lol';

export const grupoDe = (id: string): Grupo | undefined => GRUPOS.find(g => g.id === id);
/** Cor do grupo pra CSS: a da primeira franquia (SMT + Persona fica com a do SMT). */
export const corDoGrupo = (g: Grupo) => `var(--${g.frs[0]})`;
