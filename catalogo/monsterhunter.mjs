// Monster Hunter: os monstros de public/monsterhunter/list.json (gerada pelo monsterhunter.mjs da raiz), com as
// informações do monster-hunter-DB (https://github.com/CrimsonNynja/monster-hunter-DB, licença MIT), achadas pelo nome.
// O banco cobre ~340 monstros e vai até o Wilds: quem não está nele fica só com o tamanho, que vem da lista do site.
//
// Os jogos (filtro "Jogos" dos modos que sorteiam) juntam três fontes, agrupados por jogo com as versões e expansões
// (World e Iceborne, Rise e Sunbreak...), na ordem de lançamento de JOGOS:
// - as categorias "<sigla> Monsters" da Monster Hunter Wiki da Fandom, que listam todas as aparições;
// - a sigla do render da lista ("MHWI-Acidic_Glavenus_Render.png" é do Iceborne), que cobre quem não tem página na
//   Fandom (Frontier com o nome romanizado lá, Riders, Outlanders, Online);
// - os jogos do banco.
// A monsterhunterwiki.org, de onde vem a lista, passou a responder o desafio do Cloudflare pro Node (dezembro de 2026);
// a API da Fandom responde normal.

import fs from 'node:fs/promises';
import { chunks, getJson, wiki } from './util.mjs';

const DB = 'https://raw.githubusercontent.com/CrimsonNynja/monster-hunter-DB/master/monsters.json';
const FANDOM = 'https://monsterhunter.fandom.com/api.php';
const LISTA = 'public/monsterhunter/list.json';

const TIPO = {
  Leviathan: 'Leviatã', 'Brute Wyvern': 'Wyvern Bruta', Neopteron: 'Neóptero', 'Fanged Beast': 'Fera com Presas',
  'Flying Wyvern': 'Wyvern Voadora', 'Bird Wyvern': 'Wyvern Ave', 'Elder Dragon': 'Dragão Ancião', Relict: 'Relíquia',
  Relicts: 'Relíquia', Herbivore: 'Herbívoro', 'Fanged Wyvern': 'Wyvern com Presas', Wingdrake: 'Dragão Alado',
  'Piscine Wyvern': 'Wyvern Aquática', Amphibian: 'Anfíbio', Lynian: 'Lyniano', Carapaceon: 'Carapaceon', Fish: 'Peixe',
  'Demi Elder': 'Semiancião', Construct: 'Construto', Temnoceran: 'Temnocerano', 'Snake Wyvern': 'Wyvern Serpente',
  Cephalopod: 'Cefalópode',
};
const ELEMENTO = { Fire: 'Fogo', Water: 'Água', Thunder: 'Trovão', Ice: 'Gelo', Dragon: 'Dragão', Poison: 'Veneno' };

/**
 * Jogo -> siglas que levam a ele: da Fandom ("MHWI Monsters"), do render ("MHWI-...") e do banco ("MH World", depois de
 * trocar "Monster Hunter" por "MH"). A ordem daqui é a de lançamento (src/filtros/facetas.ts repete essa ordem).
 * As temporadas do Frontier (MHFZ, MHFG5, MHFS3...) vão pelo FRONTIER. Ficam de fora os spin-offs pequenos (MHi,
 * Dynamic Hunting, Diary, Puzzles, Spirits) e as artes de aniversário ("15th-", "20th-").
 */
export const JOGOS = {
  'MH 1 / Freedom': ['MH', 'MH1', 'MHG', 'MHF1', 'MHFreed'],
  'MH 2 / Freedom Unite': ['MH2', 'MHF2', 'MHFU', 'MHFree 2', '2ndGen', 'MH Freedom Unite'],
  'MH Frontier': ['Frontier', 'MHFrontier'],
  'MH 3 / 3 Ultimate': ['MH3', 'MHP3', 'MH3G', 'MH3U', 'MH 3 Ultimate'],
  'MH 4 / 4 Ultimate': ['MH4', 'MH4U', 'MH 4 Ultimate'],
  'MH Online': ['MHO', 'MHOnline'],
  'MH Explore': ['MHXR', 'MHExplore'],
  'MH Generations / GU': ['MHGen', 'MHGenU', 'MHX', 'MHXX', 'MHGU', 'MH Generations Ultimate'],
  'MH Stories': ['MHST', 'MHST1', 'MH Stories'],
  'MH World / Iceborne': ['MHW', 'MHWI', 'MHWorld', 'MH World'],
  'MH Riders': ['MHRiders'],
  'MH Rise / Sunbreak': ['MHRise', 'MHRS', 'MH Rise'],
  'MH Stories 2': ['MHST2', 'MH Stories 2'],
  'MH Now': ['MHNow'],
  'MH Wilds': ['MHWilds', 'MHwilds', 'MHWA', 'MH Wilds'],
  'MH Outlanders': ['MHOutlanders'],
  'MH Stories 3': ['MHST3'],
};
const SIGLA = new Map(Object.entries(JOGOS).flatMap(([jogo, siglas]) => siglas.map(s => [s, jogo])));
/** Temporadas do Frontier na Fandom: MHF, MHFZ, MHFZZ, MHFGG, MHFG5, MHFS3.5, MHFF1 (MHF1 e MHF2 são o Freedom). */
const FRONTIER = /^MHF(Z|ZZ|GG|G\d*|S[\d.]+|F\d+)?$/;
const jogoDaSigla = s => SIGLA.get(s) ?? (FRONTIER.test(s) ? 'MH Frontier' : undefined);

/** "MHWI Monsters", "MHXX Large Monsters", "MH3U: Monsters" -> sigla. */
const siglaDaCategoria = c => /^(.+?):? (?:(?:Large|Small|Medium) )?Monsters$/.exec(c)?.[1];
/** "https://.../400px-MHWI-Acidic_Glavenus_Render.png.webp" -> "MHWI". */
const siglaDoRender = url => decodeURIComponent(url.split('/').pop() ?? '').replace(/^\d+px-/, '').split('-')[0];
/** Nome da página na Fandom quando é outro e o render não diz o jogo (o do Bulluk é "MHWiki-"). */
const NOME_FANDOM = { Bulluk: 'Burukku' };

/** Nome da lista -> categorias da página na Fandom (seguindo redirecionamento), 50 por pedido. */
async function categoriasFandom(nomes) {
  const out = new Map();
  for (const lote of chunks(nomes, 50)) {
    let cont = {};
    for (;;) {
      const d = await wiki(FANDOM, { action: 'query', prop: 'categories', cllimit: 'max', redirects: '1', titles: lote.join('|'), ...cont });
      const volta = new Map();
      for (const x of d.query?.normalized ?? []) volta.set(x.to, x.from);
      for (const x of d.query?.redirects ?? []) volta.set(x.to, volta.get(x.from) ?? x.from);
      for (const p of Object.values(d.query?.pages ?? {})) {
        const nome = volta.get(p.title) ?? p.title;
        out.set(nome, [...(out.get(nome) ?? []), ...(p.categories ?? []).map(c => c.title.replace(/^Category:/, ''))]);
      }
      if (!d.continue) break;
      cont = d.continue;
    }
  }
  return out;
}

const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Lista traduzida, sem repetir; um valor só vira texto; nada vira undefined. */
const valores = (l, mapa) => {
  const a = [...new Set((l ?? []).map(x => mapa[x] ?? x))];
  return a.length > 1 ? a : a[0];
};

export default {
  chave: 'monsterhunter',
  fonte: 'monster-hunter-DB, Monster Hunter Wiki e Monster Hunter Wiki (Fandom)',
  campos: [
    { id: 'tamanho', rotulo: 'Tamanho' },
    { id: 'tipo', rotulo: 'Tipo' },
    { id: 'elementos', rotulo: 'Elementos' },
    { id: 'fraqueza', rotulo: 'Fraqueza' },
    { id: 'jogos', rotulo: 'Jogos' },
  ],
  async gerar() {
    const lista = JSON.parse(await fs.readFile(LISTA, 'utf8'));
    const db = await getJson(DB);
    const porNome = new Map((Array.isArray(db) ? db : db.monsters).map(m => [norm(m.name), m]));
    const naFandom = nome => NOME_FANDOM[nome] ?? nome;
    const fandom = await categoriasFandom(lista.map(([nome]) => naFandom(nome)));
    const itens = {};
    for (const [nome, img, tamanho] of lista) {
      const m = porNome.get(norm(nome));
      const info = { tamanho };
      if (TIPO[m?.type]) info.tipo = TIPO[m.type];
      const elementos = valores(m?.elements, ELEMENTO);
      const fraqueza = valores(m?.weakness, ELEMENTO);
      const siglas = [
        ...(fandom.get(naFandom(nome)) ?? []).map(siglaDaCategoria),
        siglaDoRender(img),
        ...(m?.games ?? []).map(g => g.game.replace(/^Monster Hunter/, 'MH')),
      ];
      const tem = new Set(siglas.filter(Boolean).map(jogoDaSigla));
      const jogos = valores(Object.keys(JOGOS).filter(j => tem.has(j)), {});
      if (elementos) info.elementos = elementos;
      if (fraqueza) info.fraqueza = fraqueza;
      if (jogos) info.jogos = jogos;
      itens[nome] = info;
    }
    const semJogo = lista.filter(([nome]) => !itens[nome].jogos).map(([nome]) => nome);
    if (semJogo.length) console.warn(`monsterhunter: sem jogo: ${semJogo.join(', ')}`);
    return { itens };
  },
};
