// Filtros por franquia (gerações do Pokémon, partes do JoJo, jogo do Zelda...) pros modos que sorteiam personagens:
// Desenho, Campeonato, Draft e Ranking (sala online e sozinho). Cada faceta é um campo do catálogo da franquia
// (public/catalogo/<chave>.json, o mesmo da aba Catálogo). Lógica pura, sem React nem rede.
//
// Contrato (combinado entre os dados e as telas):
// - DEF_FACETAS diz, por franquia, quais campos do catálogo viram filtro, com rótulo e ordem dos valores.
// - facetasDe(fr, catálogo) monta as facetas com os valores que existem no catálogo (e quantos personagens cada um tem).
// - Filtros = franquia -> faceta -> valores ligados. Franquia ou faceta ausente = tudo entra.
// - passa / filtrarLista: entra quem tem, em cada faceta filtrada, pelo menos um dos valores ligados (campo de lista:
//   basta um). Faceta filtrada e personagem sem o campo = fica de fora. Catálogo que não carregou = não filtra.
//
// Os dados: cada faceta abaixo foi medida contra a lista que o site sorteia (src/filtros/facetas.test.ts confere a
// ordem e a cobertura com os catálogos reais). O rótulo é um plural que vira singular tirando o "s" ou trocando "ões"
// por "ão" (textoFiltros depende disso: "Gerações" -> "geração I").
import { valores, type Catalogo, type Info } from '../catalog/model';

export interface DefFaceta {
  /** id estável (vai na configuração salva e na sala online) */
  id: string;
  /** campo do catálogo */
  campo: string;
  /** "Gerações", "Partes", "Jogos" */
  rotulo: string;
  /** ordem dos valores; os que não estão aqui vão no fim, em ordem alfabética */
  ordem?: readonly string[];
  /** rótulo de um valor na tela (padrão: o próprio valor) */
  rotuloValor?: (v: string) => string;
  /** valores que não viram opção (ex.: "Desconhecido") */
  ignorar?: readonly string[];
  /**
   * Junta os valores do catálogo num valor do filtro (ex.: ano de estreia -> faixa de anos); null = não vira opção.
   * Sem isso, o valor do filtro é o do catálogo.
   */
  grupo?: (v: string) => string | null;
}

export interface Faceta {
  id: string;
  campo: string;
  rotulo: string;
  valores: { id: string; rotulo: string; /** personagens com esse valor */ n: number }[];
}

/** Franquia -> faceta -> valores ligados. */
export type Filtros = Record<string, Record<string, string[]>>;

const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI'];

/** Valores com tradução: a ordem é a do objeto e o rótulo, a tradução. */
const traduzido = (mapa: Record<string, string>) => ({ ordem: Object.keys(mapa), rotuloValor: (v: string) => mapa[v] ?? v });
/** Valores com tradução, em ordem alfabética da tradução. */
const traduzidoAbc = (mapa: Record<string, string>) => ({
  ordem: Object.keys(mapa).sort((a, b) => mapa[a]!.localeCompare(mapa[b]!, 'pt-BR')),
  rotuloValor: (v: string) => mapa[v] ?? v,
});

// Nomes oficiais em português dos tipos de Pokémon, na ordem dos jogos.
const TIPOS_POKEMON: Record<string, string> = {
  Normal: 'Normal', Fire: 'Fogo', Water: 'Água', Grass: 'Planta', Electric: 'Elétrico', Ice: 'Gelo', Fighting: 'Lutador',
  Poison: 'Venenoso', Ground: 'Terrestre', Flying: 'Voador', Psychic: 'Psíquico', Bug: 'Inseto', Rock: 'Pedra',
  Ghost: 'Fantasma', Dragon: 'Dragão', Dark: 'Sombrio', Steel: 'Aço', Fairy: 'Fada',
};

/** Ano de estreia do Digimon -> faixa de 5 anos ("2000–2004"); de 2020 em diante fica junto. */
function faixaDigimon(v: string): string | null {
  const a = Number(v);
  if (!Number.isInteger(a) || a < 1990) return null;
  if (a < 2000) return '1997–1999';
  if (a >= 2020) return '2020 em diante';
  const i = a - (a % 5);
  return `${i}–${i + 4}`;
}

const MITOLOGIAS: Record<string, string> = {
  Abrahamic: 'Abraâmica', Aboriginal: 'Aborígene', Arabian: 'Árabe', 'ATLUS Original': 'Original da Atlus', Balinese: 'Balinesa',
  Buddhist: 'Budista', Buryat: 'Buriata', Canaanite: 'Cananeia', Celtic: 'Celta', Chinese: 'Chinesa', Egyptian: 'Egípcia',
  European: 'Europeia', Filipino: 'Filipina', 'Greco-Roman': 'Greco-romana', Haitian: 'Haitiana', Hindu: 'Hindu',
  Historical: 'Histórica', Japanese: 'Japonesa', Lithuanian: 'Lituana', Lovecraftian: 'Lovecraftiana',
  Mesopotamian: 'Mesopotâmica', 'Modern Fiction': 'Ficção moderna', Norse: 'Nórdica', 'North American': 'Norte-americana',
  Slavic: 'Eslava', 'South American': 'Sul-americana', Universal: 'Universal', Zoroastrian: 'Zoroastriana',
};

// Arcanos na ordem do tarô (0 a 21) e depois os que a série inventou.
const ARCANOS: Record<string, string> = {
  Fool: 'Louco', Magician: 'Mago', Priestess: 'Sacerdotisa', Empress: 'Imperatriz', Emperor: 'Imperador',
  Hierophant: 'Hierofante', Lovers: 'Amantes', Chariot: 'Carruagem', Justice: 'Justiça', Hermit: 'Eremita',
  Fortune: 'Fortuna', Strength: 'Força', Hanged: 'Enforcado', Death: 'Morte', Temperance: 'Temperança', Devil: 'Diabo',
  Tower: 'Torre', Star: 'Estrela', Moon: 'Lua', Sun: 'Sol', Judgement: 'Julgamento', World: 'Mundo', Aeon: 'Éon',
  Jester: 'Bobo', Hunger: 'Fome', Faith: 'Fé', Councillor: 'Conselheiro', Hope: 'Esperança', Apostle: 'Apóstolo',
};

// Yu-Gi-Oh!: moldura da carta na ordem em que cada uma surgiu (Sincro no 5D's, Xyz no ZEXAL, Pêndulo no ARC-V, Link no
// VRAINS). Regulador, Virar, Espírito, Toon, União e Gêmeos são habilidades, não moldura: ficam de fora (a carta ainda
// tem a moldura dela).
const CARTAS_YGO: Record<string, string> = {
  Normal: 'Normal', Effect: 'Efeito', Ritual: 'Ritual', Fusion: 'Fusão', Synchro: 'Sincro', Xyz: 'Xyz', Pendulum: 'Pêndulo',
  Link: 'Link',
};
const ATRIBUTOS_YGO: Record<string, string> = {
  LIGHT: 'Luz', DARK: 'Trevas', WATER: 'Água', FIRE: 'Fogo', EARTH: 'Terra', WIND: 'Vento', DIVINE: 'Divino',
};
const TIPOS_YGO: Record<string, string> = {
  Aqua: 'Aqua', Beast: 'Besta', 'Beast-Warrior': 'Besta-Guerreira', 'Creator God': 'Deus Criador', Cyberse: 'Ciberso',
  Dinosaur: 'Dinossauro', 'Divine-Beast': 'Besta Divina', Dragon: 'Dragão', Fairy: 'Fada', Fiend: 'Demônio', Fish: 'Peixe',
  Illusion: 'Ilusão', Insect: 'Inseto', Machine: 'Máquina', Plant: 'Planta', Psychic: 'Psíquico', Pyro: 'Piro',
  Reptile: 'Réptil', Rock: 'Rocha', 'Sea Serpent': 'Serpente Marinha', Spellcaster: 'Mago', Thunder: 'Trovão',
  Warrior: 'Guerreiro', 'Winged Beast': 'Besta Alada', Wyrm: 'Wyrm', Zombie: 'Zumbi',
};

// Kamen Rider: as séries em ordem de estreia (filmes e especiais no ano deles).
const SERIES_KR = [
  'Kamen Rider (1971)', 'Kamen Rider V3', 'Kamen Rider X', 'Kamen Rider Amazon', 'Kamen Rider Stronger', 'Kamen Rider (Skyrider)',
  'Kamen Rider Super-1', 'Kamen Rider ZX', 'Kamen Rider Black', 'Kamen Rider Black RX', 'Shin Kamen Rider: Prologue',
  'Kamen Rider ZO', 'Kamen Rider J', 'Kamen Rider Kuuga', 'Kamen Rider Agito', 'Kamen Rider Ryuki', 'Kamen Rider 555',
  'Kamen Rider Blade', 'Kamen Rider Hibiki', 'Kamen Rider The First', 'Kamen Rider Kabuto', 'Kamen Rider Den-O',
  'Kamen Rider The Next', 'Kamen Rider Kiva', 'Kamen Rider Decade', 'Kamen Rider W', 'Kamen Rider OOO', 'Kamen Rider Fourze',
  'Kamen Rider Wizard', 'Kamen Rider Gaim', 'Kamen Rider Drive', 'Kamen Rider Ghost', 'Kamen Rider Amazons',
  'Kamen Rider Ex-Aid', 'Kamen Rider Build', 'Kamen Rider Zi-O', 'Kamen Rider Zero-One', 'Kamen Rider Saber',
  'Kamen Rider Revice', 'Kamen Rider Geats', 'Kamen Rider Black Sun', 'Shin Kamen Rider', 'Kamen Rider Gotchard',
  'Kamen Rider Outsiders', 'Kamen Rider Gavv', 'Kamen Rider Zeztz',
];

// Zelda: os jogos em ordem de lançamento (o remake fica no lugar do original, como na Zelda Wiki).
const JOGOS_ZELDA = [
  'The Legend of Zelda', 'The Adventure of Link', 'A Link to the Past', "Link's Awakening", 'Ocarina of Time',
  "Majora's Mask", 'Oracle of Seasons', 'Oracle of Ages', 'Four Swords', 'The Wind Waker', 'Four Swords Adventures',
  'The Minish Cap', 'Twilight Princess', 'Phantom Hourglass', 'Spirit Tracks', 'Skyward Sword', 'A Link Between Worlds',
  'Hyrule Warriors', 'Tri Force Heroes', 'Breath of the Wild', 'Cadence of Hyrule', 'Age of Calamity',
  'Tears of the Kingdom', 'Echoes of Wisdom', 'Age of Imprisonment',
];

// Super Mario e Donkey Kong (mario.mjs): a série do jogo de estreia, na ordem em que a série estreou, e o tipo pelas
// categorias da Super Mario Wiki. Um personagem pode ter vários tipos (o Bowser é jogável e chefe).
export const SERIES_MARIO = [
  'Arcade', 'Super Mario Bros.', 'Super Mario Bros. 2', 'Super Mario Bros. 3', 'Super Mario Land', 'Super Mario World', 'Mario Kart',
  'Super Mario Land 2', 'Yoshi', 'Super Mario RPG', 'Super Mario 64', 'Paper Mario', 'Super Mario Sunshine', 'Mario & Luigi',
  'New Super Mario Bros.', 'Super Mario Galaxy', 'Super Mario Galaxy 2', 'Super Mario 3D Land', 'Super Mario 3D World',
  'Super Mario Maker e Run', 'Super Mario Odyssey', 'Super Mario Bros. Wonder', 'Outros',
];
export const SERIES_DK = [
  'Arcade e Game & Watch', 'Donkey Kong (Game Boy)', 'Donkey Kong Country', 'Donkey Kong Land', 'Donkey Kong Country 2',
  'Donkey Kong Country 3', 'Diddy Kong Racing', 'Donkey Kong 64', 'King of Swing e Jungle Climber', 'Donkey Kong Jungle Beat',
  'Donkey Kong: Barrel Blast', 'Donkey Kong Country Returns', 'Donkey Kong Country: Tropical Freeze', 'Donkey Kong Bananza', 'Outros',
];
export const TIPOS_MARIO = ['Jogável', 'Aliado', 'Coadjuvante', 'Inimigo', 'Chefe'];

// Mega Man: os jogos de estreia, cada série em ordem de lançamento no Japão (os de Game Boy no ano deles; o Powered Up é
// o remake do primeiro, com o Oil Man e o Time Man). A mesma lista do megaman.mjs.
const JOGOS_MEGAMAN = [
  'Mega Man (1987)', 'Mega Man 2', 'Mega Man 3', "Mega Man: Dr. Wily's Revenge (GB)", 'Mega Man 4', 'Mega Man II (GB)',
  'Mega Man 5', 'Mega Man III (GB)', 'Mega Man IV (GB)', 'Mega Man 6', 'Mega Man V (GB)', 'Mega Man 7', 'Mega Man 8',
  'Mega Man & Bass', 'Mega Man Powered Up', 'Mega Man 9', 'Mega Man 10', 'Mega Man 11',
  'Mega Man X', 'Mega Man X2', 'Mega Man X3', 'Mega Man X4', 'Mega Man Xtreme', 'Mega Man X5', 'Mega Man Xtreme 2',
  'Mega Man X6', 'Mega Man X7', 'Mega Man X: Command Mission', 'Mega Man X8',
];

// Marvel e DC (marvel-dc.mjs): herói, vilão ou anti-herói; as equipes grandes na ordem do script (heróis, depois
// vilões) e a década da primeira aparição.
export const LADOS = ['Herói', 'Anti-herói', 'Vilão'];
const EQUIPES_MARVEL = [
  'Vingadores', 'X-Men', 'Quarteto Fantástico', 'Guardiões da Galáxia', 'Defensores', 'S.H.I.E.L.D.',
  'Família Real Inumana', 'Novos Mutantes', 'X-Force', 'X-Factor', 'Excalibur', 'Tropa Alfa', 'Campeões',
  'Jovens Vingadores', 'Fugitivos', 'Novos Guerreiros', 'Heróis de Aluguel', 'Filhos da Meia-Noite',
  'Guerreiros da Teia', 'Thunderbolts', 'Irmandade de Mutantes', 'Clube do Inferno', 'Mestres do Terror',
  'Sexteto Sinistro', 'Quarteto Terrível', 'Ordem Negra', 'Hidra', 'I.M.A.', 'Outra ou nenhuma',
];
const EQUIPES_DC = [
  'Liga da Justiça', 'Sociedade da Justiça', 'Novos Titãs', 'Família Batman', 'Família Superman', 'Família Flash',
  'Justiça Jovem', 'Tropa dos Lanternas Verdes', 'Legião dos Super-Heróis', 'Aves de Rapina', 'Renegados',
  'Patrulha do Destino', 'StormWatch e Authority', 'Novos Deuses', 'Esquadrão Suicida', 'Sexteto Secreto',
  'Liga da Injustiça', 'Sociedade Secreta', 'Liga dos Assassinos', 'Galeria de Vilões', 'Tropa Sinestro',
  'Lanternas Vermelhos', 'Outra ou nenhuma',
];
const DECADAS = [1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map(d => `Anos ${d}`);
const facetasHerois = (equipes: readonly string[]): DefFaceta[] => [
  { id: 'lado', campo: 'lado', rotulo: 'Lados', ordem: LADOS },
  { id: 'equipe', campo: 'equipe', rotulo: 'Equipes', ordem: equipes },
  { id: 'decada', campo: 'decada', rotulo: 'Décadas', ordem: DECADAS, rotuloValor: d => d.replace('Anos ', '') },
];

/** As facetas de cada franquia (franquia fora daqui, inclusive as customizadas, não tem filtro). */
export const DEF_FACETAS: Record<string, readonly DefFaceta[]> = {
  pokemon: [
    { id: 'geracao', campo: 'geracao', rotulo: 'Gerações', ordem: ROMANOS },
    { id: 'tipo', campo: 'tipo', rotulo: 'Tipos', ...traduzido(TIPOS_POKEMON) },
  ],
  // níveis com os nomes da Digi-API, que são os japoneses (Child = Rookie, Adult = Champion, Perfect = Ultimate,
  // Ultimate = Mega); "Estágios" porque "Níveis" não vira singular tirando o "s"
  digimon: [
    {
      id: 'nivel', campo: 'nivel', rotulo: 'Estágios', ignorar: ['Unknown'],
      ordem: ['Baby I', 'Baby II', 'Child', 'Adult', 'Perfect', 'Ultimate', 'Armor', 'Hybrid'],
    },
    {
      id: 'epoca', campo: 'ano', rotulo: 'Épocas', grupo: faixaDigimon,
      ordem: ['1997–1999', '2000–2004', '2005–2009', '2010–2014', '2015–2019', '2020 em diante'],
    },
  ],
  // demônios do compêndio de cada jogo
  smt: [
    { id: 'jogo', campo: 'jogo', rotulo: 'Jogos', ordem: ['Persona 4', 'Persona 5', 'SMT V'] },
    { id: 'mitologia', campo: 'mitologia', rotulo: 'Mitologias', ...traduzidoAbc(MITOLOGIAS) },
  ],
  persona: [
    { id: 'jogo', campo: 'jogo', rotulo: 'Jogos', ordem: ['Persona 3', 'Persona 4', 'Persona 5'] },
    { id: 'arcana', campo: 'arcana', rotulo: 'Arcanas', ...traduzido(ARCANOS) },
  ],
  // romances e light novel não são opção: o site só tem Stands do anime e do mangá (quem aparece neles também tem a
  // parte do mangá)
  jojo: [{
    id: 'parte', campo: 'parte', rotulo: 'Partes',
    ordem: ['Part 1', 'Part 2', 'Part 3', 'Part 4', 'Part 5', 'Part 6', 'Part 7', 'Part 8', 'Part 9', 'Thus Spoke Kishibe Rohan'],
    rotuloValor: p => (p.startsWith('Part ') ? 'Parte ' + p.slice(5) : p === 'Thus Spoke Kishibe Rohan' ? 'Kishibe Rohan' : p),
    ignorar: ['The Book', 'Synchronicity in Morioh', 'Lonesome Tim', 'Light Novel'],
  }],
  ygo: [
    { id: 'carta', campo: 'carta', rotulo: 'Tipos de carta', ...traduzido(CARTAS_YGO), ignorar: ['Tuner', 'Flip', 'Spirit', 'Toon', 'Union', 'Gemini'] },
    { id: 'atributo', campo: 'atributo', rotulo: 'Atributos', ...traduzido(ATRIBUTOS_YGO) },
    { id: 'tipo', campo: 'raca', rotulo: 'Tipos de monstro', ...traduzidoAbc(TIPOS_YGO) },
  ],
  // séries do anime (e o jogo online Dimensions) em ordem; "Classes" separa as criaturas do equipamento (Battle Gear,
  // armas, armadilhas): o atributo fica de fora porque falta em 1 de cada 5 Bakugan
  bakugan: [
    {
      id: 'serie', campo: 'serie', rotulo: 'Séries',
      ordem: ['Battle Brawlers', 'New Vestroia', 'Bakugan Dimensions', 'Gundalian Invaders', 'Mechtanium Surge', 'BakuTech',
        'Battle Planet', 'Armored Alliance', 'Geogan Rising', 'Evolutions', 'Legends', 'Bakugan (2023)'],
      rotuloValor: s => (s === 'Bakugan Dimensions' ? 'Dimensions (jogo)' : s),
    },
    { id: 'classe', campo: 'classe', rotulo: 'Classes', ordem: ['Bakugan', 'Bakugan e equipamento', 'Equipamento'] },
  ],
  lol: [
    {
      id: 'regiao', campo: 'regiao', rotulo: 'Regiões',
      ordem: ['Águas de Sentina', 'Bandópolis', 'Demacia', 'Freljord', 'Ilhas das Sombras', 'Ionia', 'Ixtal', 'Noxus', 'O Vazio',
        'Piltover', 'Shurima', 'Targon', 'Zaun', 'Sem região'],
    },
    { id: 'classe', campo: 'classe', rotulo: 'Classes' },
  ],
  overwatch: [
    { id: 'funcao', campo: 'funcao', rotulo: 'Funções', ordem: ['Tanque', 'Dano', 'Suporte'] },
    {
      id: 'subfuncao', campo: 'subfuncao', rotulo: 'Subfunções',
      ordem: ['Brigão', 'Iniciador', 'Inabalável', 'Atirador de elite', 'Flanqueador', 'Especialista', 'Reconhecimento',
        'Tático', 'Médico', 'Sobrevivente'],
    },
  ],
  deadlock: [{ id: 'tipo', campo: 'tipo', rotulo: 'Tipos' }],
  ff: [
    { id: 'jogo', campo: 'jogo', rotulo: 'Jogos', ordem: ROMANOS.map(r => 'FF ' + r) },
    { id: 'categoria', campo: 'categoria', rotulo: 'Categorias', ordem: ['Inimigo', 'Chefe'] },
  ],
  zelda: [
    { id: 'jogo', campo: 'jogos', rotulo: 'Jogos', ordem: JOGOS_ZELDA },
    { id: 'tipo', campo: 'tipo', rotulo: 'Tipos', ordem: ['Inimigo', 'Subchefe', 'Chefe'] },
  ],
  brainrot: [{ id: 'categoria', campo: 'categoria', rotulo: 'Categorias', ignorar: ['Sem categoria'] }],
  // só o comportamento: os traços (Nether, Morto-vivo...) faltam em 1 de cada 4 mobs
  minecraft: [{ id: 'comportamento', campo: 'comportamento', rotulo: 'Comportamentos', ordem: ['Passivo', 'Neutro', 'Hostil'] }],
  kamenrider: [
    { id: 'era', campo: 'era', rotulo: 'Eras', ordem: ['Showa', 'Heisei', 'Reiwa'] },
    {
      id: 'serie', campo: 'serie', rotulo: 'Séries', ordem: SERIES_KR,
      rotuloValor: s => (s === 'Kamen Rider (1971)' ? s : s.replace(/^Kamen Rider /, '').replace(/^\((.+)\)$/, '$1')),
    },
  ],
  mario: [
    { id: 'serie', campo: 'serie', rotulo: 'Séries', ordem: SERIES_MARIO },
    { id: 'tipo', campo: 'tipo', rotulo: 'Tipos', ordem: TIPOS_MARIO },
  ],
  dk: [
    { id: 'serie', campo: 'serie', rotulo: 'Séries', ordem: SERIES_DK },
    { id: 'tipo', campo: 'tipo', rotulo: 'Tipos', ordem: TIPOS_MARIO },
  ],
  // "Fabricantes" e não "Criadores": o resumo do filtro tira o "s" pro singular. A wiki quase nunca diz quem fez os
  // Reploides da série X: ficam em "Desconhecido", como os Stardroids e vários Robot Masters (Mega Man 6, 10 e 11).
  megaman: [
    { id: 'serie', campo: 'serie', rotulo: 'Séries', ordem: ['Clássica', 'X'] },
    { id: 'jogo', campo: 'jogo', rotulo: 'Jogos', ordem: JOGOS_MEGAMAN },
    {
      id: 'criador', campo: 'criador', rotulo: 'Fabricantes',
      ordem: ['Dr. Light', 'Dr. Wily', 'Dr. Cossack', 'King', 'Dr. Cain', 'Gate', 'Desconhecido'],
    },
  ],
  marvel: facetasHerois(EQUIPES_MARVEL),
  dc: facetasHerois(EQUIPES_DC),
  // Sujimon fica sem filtro: elemento e raridade só existem pros recrutáveis (1 de cada 3)
};

export const temFacetas = (fr: string): boolean => !!DEF_FACETAS[fr]?.length;

/** Os valores do personagem na faceta, já agrupados e sem repetir (sem `ignorar`: isso é com quem chama). */
function valoresNaFaceta(d: DefFaceta, info: Info | undefined): string[] {
  const vs = valores(info?.[d.campo]);
  return d.grupo ? [...new Set(vs.map(d.grupo).filter((v): v is string => !!v))] : vs;
}

/** As facetas da franquia com os valores do catálogo (vazio sem catálogo ou sem definição). */
export function facetasDe(fr: string, cat: Catalogo | null | undefined): Faceta[] {
  const defs = DEF_FACETAS[fr];
  if (!defs || !cat) return [];
  return defs.flatMap(d => {
    const n = new Map<string, number>();
    for (const info of cat.itens.values()) {
      for (const v of new Set(valoresNaFaceta(d, info))) if (!d.ignorar?.includes(v)) n.set(v, (n.get(v) ?? 0) + 1);
    }
    if (n.size < 2) return [];
    const pos = (v: string) => { const i = d.ordem?.indexOf(v) ?? -1; return i < 0 ? Infinity : i; };
    const ids = [...n.keys()].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'pt-BR'));
    return [{ id: d.id, campo: d.campo, rotulo: d.rotulo, valores: ids.map(v => ({ id: v, rotulo: d.rotuloValor?.(v) ?? v, n: n.get(v)! })) }];
  });
}

/** O personagem entra? Sem filtro pra franquia ou sem catálogo, entra. */
export function passa(fr: string, nome: string, filtros: Filtros | null | undefined, cat: Catalogo | null | undefined): boolean {
  const f = filtros?.[fr];
  if (!f || !cat) return true;
  const defs = DEF_FACETAS[fr] ?? [];
  const info = cat.itens.get(nome);
  for (const [faceta, ligados] of Object.entries(f)) {
    const d = defs.find(x => x.id === faceta);
    if (!d || !ligados.length) continue;
    if (!info || !valoresNaFaceta(d, info).some(v => ligados.includes(v))) return false;
  }
  return true;
}

/** A lista da franquia só com quem passa no filtro. */
export function filtrarLista<T extends { name: string }>(fr: string, itens: readonly T[], filtros: Filtros | null | undefined, cat: Catalogo | null | undefined): T[] {
  return filtros?.[fr] && cat ? itens.filter(it => passa(fr, it.name, filtros, cat)) : [...itens];
}

const MAX_VALORES = 300;
const MAX_TEXTO = 120;

/**
 * Filtros vindos de fora (configuração salva, mensagem da sala): só franquias e facetas conhecidas, valores em texto
 * curto, sem lista vazia. `frs` (opcional) limita às franquias escolhidas.
 */
export function limparFiltros(x: unknown, frs?: readonly string[]): Filtros {
  const out: Filtros = {};
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  for (const [fr, porFaceta] of Object.entries(x as Record<string, unknown>)) {
    const defs = DEF_FACETAS[fr];
    if (!defs || (frs && !frs.includes(fr)) || !porFaceta || typeof porFaceta !== 'object' || Array.isArray(porFaceta)) continue;
    const f: Record<string, string[]> = {};
    for (const [id, l] of Object.entries(porFaceta as Record<string, unknown>)) {
      if (!defs.some(d => d.id === id) || !Array.isArray(l)) continue;
      const vs = [...new Set(l.filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXTO))].slice(0, MAX_VALORES);
      if (vs.length) f[id] = vs;
    }
    if (Object.keys(f).length) out[fr] = f;
  }
  return out;
}

/**
 * Liga ou desliga um valor da faceta. O último ligado não desliga; todos ligados = a faceta sai do filtro (e a
 * franquia, se não sobrar faceta). Devolve um objeto novo.
 */
export function alternarValor(filtros: Filtros, fr: string, faceta: Faceta, v: string): Filtros {
  if (!faceta.valores.some(x => x.id === v)) return filtros;
  const todos = faceta.valores.map(x => x.id);
  const atual = filtros[fr]?.[faceta.id]?.filter(x => todos.includes(x)) ?? todos;
  const novo = atual.includes(v) ? (atual.length > 1 ? atual.filter(x => x !== v) : atual) : todos.filter(x => atual.includes(x) || x === v);
  return comFaceta(filtros, fr, faceta.id, novo.length >= todos.length ? null : novo);
}

/** Troca os valores de uma faceta (null = todos). */
export function comFaceta(filtros: Filtros, fr: string, faceta: string, ligados: readonly string[] | null): Filtros {
  const porFr = { ...(filtros[fr] ?? {}) };
  if (ligados && ligados.length) porFr[faceta] = [...ligados];
  else delete porFr[faceta];
  const out = { ...filtros };
  if (Object.keys(porFr).length) out[fr] = porFr;
  else delete out[fr];
  return out;
}

/** O valor está ligado? */
export const ligadoNoFiltro = (filtros: Filtros | null | undefined, fr: string, faceta: string, v: string): boolean => {
  const l = filtros?.[fr]?.[faceta];
  return !l || l.includes(v);
};

/** "gerações I e III" / "Parte 4 e Parte 5"; vazio = sem filtro na franquia. */
export function textoFiltros(fr: string, filtros: Filtros | null | undefined, facetas: readonly Faceta[]): string {
  const f = filtros?.[fr];
  if (!f) return '';
  return facetas.flatMap(fa => {
    const l = f[fa.id];
    if (!l) return [];
    const ns = fa.valores.filter(v => l.includes(v.id)).map(v => v.rotulo);
    if (!ns.length) return [];
    const lista = ns.length === 1 ? ns[0]! : ns.slice(0, -1).join(', ') + ' e ' + ns.at(-1);
    const um = fa.rotulo.replace(/s$/, '').replace(/õe$/, 'ão');
    return [fa.valores.some(v => v.rotulo.startsWith(um)) ? lista : `${(ns.length === 1 ? um : fa.rotulo).toLowerCase()} ${lista}`];
  }).join('; ');
}
