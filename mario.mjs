// Super Mario e Donkey Kong pela Super Mario Wiki (https://www.mariowiki.com). Gera public/mario/list.json e
// public/dk/list.json pro site.
//
// A API manda CORS (com origin=*), mas a lista sai de dezenas de categorias (uma por jogo) e cada página precisa da
// ficha (o texto) pra filtrar e separar as duas franquias: uns 150 pedidos, pesado demais pra cada visita. As listas
// ficam salvas no repositório e só as imagens vêm de mario.wiki.gallery.
//
// Uso (na pasta do repositório, Node 18 ou mais novo):
//   node mario.mjs          -> baixa tudo e grava public/mario/list.json e public/dk/list.json
//   git add public/mario/list.json public/dk/list.json
//
// Formato: [nome, url da imagem]. O catálogo (catalogo/mario.mjs e catalogo/dk.mjs) lê as fichas de novo por coletar().
//
// Escopo:
//   - Super Mario: personagens, inimigos e chefes da série principal (do Super Mario Bros. ao Wonder, com Land, Maker,
//     Run e Bowser's Fury) e as espécies dos jogos principais (Luma, Noki), os pilotos do Mario Kart, os chefes dos RPGs
//     (Paper Mario, Mario & Luigi e Super Mario RPG) e os parceiros do Paper Mario, mais EXTRAS (Geno, Mallow, E. Gadd...).
//   - Donkey Kong: personagens, inimigos, chefes e espécies da série Donkey Kong (arcade, Country, Land, 64, Jungle Beat,
//     Returns, Tropical Freeze, Bananza...), sem o Mario vs. Donkey Kong (é da série Super Mario) e sem desenho e TV.
// Quem aparece nas duas (Donkey Kong no Mario Kart, Mario no Donkey Kong de 1981) entra uma vez só, na franquia de
// origem: a do jogo de estreia, pela ficha da wiki (first_appearance). Estreia num jogo da série Donkey Kong = dk; o
// resto = mario. Exceção (ORIGEM): Mario e Pauline estrearam no Donkey Kong de 1981, mas são da série Super Mario.
// Quem só veio das categorias do Donkey Kong, não estreou num jogo dele e não está em nenhum jogo da série (Kong do
// desenho ou do mangá, Rabbid Kong) fica de fora.
//
// Filtros (a wiki chama de inimigo coisa que não é personagem e põe transformação na lista de pilotos):
//   - Sai página de redirecionamento, sem ficha, ficha de item ou lugar e quem não tem imagem.
//   - Transformação dos heróis (Fire Mario, Cat Peach, Gold Mario...) sai; forma de chefe (Fury Bowser, Meowser) fica,
//     porque é luta própria com arte própria. Metal Mario fica: é piloto do Mario Kart.
//   - Grupo (Koopalings, Axem Rangers) sai quando os membros têm página na lista; grupo que é chefe sem membros com
//     página (Koopa Bros., Broodals) fica.
//   - Personagem de outra empresa (PAC-MAN, Sonic) e de outro jogo da Nintendo (Link, Inkling, Isabelle) sai. Os do
//     Doki Doki Panic que viraram chefes do Super Mario Bros. 2 (Birdo, Wart) ficam.
//   - Revanche "X" dos Mario & Luigi (Antasma X, Mount Pajamaja X) sai.
//   - NAO_PERSONAGEM: obstáculos e objetos que a wiki põe em "enemies".
//   - Mesma imagem em duas páginas: fica o título mais curto.
// Imagem: a da ficha da página (arte oficial mais recente na maioria; sprite, modelo ou print quando a wiki só tem
// isso), em 400px. IMAGEM troca a de quem tem ficha ruim.

import fs from 'node:fs/promises';
import { chunks, miniaturas, wiki } from './catalogo/util.mjs';

export const API = 'https://www.mariowiki.com/api.php';
const OUT = { mario: 'public/mario/list.json', dk: 'public/dk/list.json' };

/** Categorias de onde sai a lista; `paginas: false` = só as subcategorias (a raiz tem página solta que não interessa). */
const RAIZES = [
  { fr: 'mario', cat: 'Super Mario series characters' },
  { fr: 'mario', cat: 'Super Mario series enemies' },
  { fr: 'mario', cat: 'Super Mario series bosses' },
  // espécies que não são inimigo nem personagem com nome (Luma, Noki, Tostarenense) só aparecem por jogo
  ...['Super Mario World', 'Super Mario 64', 'Super Mario Sunshine', 'Super Mario Galaxy', 'Super Mario Galaxy 2', 'New Super Mario Bros. U',
    'Super Mario 3D World', 'Super Mario Odyssey', 'Super Mario Bros. Wonder'].map(j => ({ fr: 'mario', cat: `${j} species` })),
  { fr: 'mario', cat: 'Mario Kart series playable characters' },
  { fr: 'mario', cat: 'Paper Mario series bosses' },
  { fr: 'mario', cat: 'Paper Mario series party members' },
  { fr: 'mario', cat: 'Mario & Luigi series bosses' },
  { fr: 'mario', cat: 'Super Mario RPG: Legend of the Seven Stars bosses' },
  { fr: 'dk', cat: 'Donkey Kong characters', paginas: false },
  { fr: 'dk', cat: 'Donkey Kong enemies', paginas: false },
  { fr: 'dk', cat: 'Donkey Kong bosses' },
  { fr: 'dk', cat: 'Donkey Kong species' },
];
/**
 * Subcategoria que não desce: desenho, TV e gibi não são jogo; no Donkey Kong, o Mario vs. Donkey Kong (série Super
 * Mario), com os Minis e os robôs do Donkey Kong, que são brinquedos dele.
 */
const FORA_SUBCAT = {
  mario: /television series|DKTV|Saturday Supercade|comics?\b|Nintendo Adventure Books/i,
  dk: /Mario vs\. Donkey Kong|^Category:Minis$|^Category:Donkey Kong's robots$|television series|DKTV|Saturday Supercade|comics?\b|Nintendo Adventure Books/i,
};
/** Personagens conhecidos que não estão em nenhuma raiz (só nos RPGs, no Luigi's Mansion...). */
const EXTRAS = ['Geno', 'Mallow', 'Starlow', 'Prince Peasley', 'Professor E. Gadd'];
/** Estrearam num jogo do Donkey Kong, mas são da série Super Mario. */
const ORIGEM = { Mario: 'mario', Pauline: 'mario' };
/** A imagem da ficha não serve (foto escura com fundo): arquivo escolhido à mão. */
const IMAGEM = { 'King K. Rool': 'MSS King K Rool Artwork.png' };
/** Transformação que fica: é piloto do Mario Kart. */
const FORMA_FICA = new Set(['Metal Mario']);
/** Heróis cuja transformação (power-up, fantasia) não entra. */
const HEROIS = /\b(Mario|Luigi|Peach|Daisy|Toad|Toadette|Yoshi|Rosalina|Wario|Nabbit)\b/;
/** Obstáculos, objetos e projéteis que a wiki põe em "enemies" (sem rosto nem vontade própria). */
const NAO_PERSONAGEM = new Set([
  'Falling spike', 'Grinder', 'Big Grinder', 'Space Mine', 'Tox Box', 'Ring Burner', 'Roto-Disc', 'Satellite', 'Spiked ball (Pumpkin Zone)',
  'Coursebot', 'Worldbot', 'Zap Ball', 'Pulse Beam', 'Spiny Egg', 'Rope (ghost)', 'Fragment', 'Drop',
]);

/** Jogo da série Donkey Kong (o Mario vs. Donkey Kong é da série Super Mario; o desenho não é jogo). */
export const estreiaDK = jogo => /^(Donkey Kong|Diddy Kong|Dixie Kong|DK[:\s]|Donkey Konga)/.test(jogo) && !/^Mario vs\. Donkey Kong|television series/.test(jogo);
/** Categoria de um jogo da série Donkey Kong ("Donkey Kong 64 enemies"), não a da franquia inteira ("Donkey Kong enemies"). */
const categoriaDeJogoDK = c => { const m = /^(.+) (?:enemies|bosses|characters|species)$/.exec(c); return !!m && m[1] !== 'Donkey Kong' && estreiaDK(m[1]); };

/** Páginas (namespace 0) da categoria e das subcategorias, sem as de FORA_SUBCAT: título -> categorias de onde veio. */
async function arvore(raiz, fora, paginas = true, vistas = new Set()) {
  const out = new Map();
  const fila = [[`Category:${raiz}`, true]];
  while (fila.length) {
    const lote = fila.splice(0, 8);
    await Promise.all(lote.map(async ([cat, ehRaiz]) => {
      if (vistas.has(cat)) return;
      vistas.add(cat);
      let cont = {};
      for (;;) {
        const d = await wiki(API, { action: 'query', list: 'categorymembers', cmtitle: cat, cmlimit: 'max', cmtype: 'page|subcat', ...cont });
        for (const m of d.query?.categorymembers ?? []) {
          if (m.ns === 14 && !fora.test(m.title)) fila.push([m.title, false]);
          else if (m.ns === 0 && (paginas || !ehRaiz)) {
            if (!out.has(m.title)) out.set(m.title, new Set());
            out.get(m.title).add(cat.replace(/^Category:/, ''));
          }
        }
        if (!d.continue) break;
        cont = d.continue;
      }
    }));
  }
  return out;
}

/** O primeiro {{... infobox ...}} do texto, com as chaves balanceadas: { tipo, corpo }. */
export function acharFicha(texto) {
  const m = /\{\{\s*([a-z ]*?)\s*infobox\s*[|\n}]/i.exec(texto);
  if (!m) return null;
  let n = 0;
  for (let k = m.index; k < texto.length - 1; k++) {
    if (texto[k] === '{' && texto[k + 1] === '{') { n++; k++; } else if (texto[k] === '}' && texto[k + 1] === '}') {
      n--; k++;
      if (n === 0) return { tipo: m[1].trim().toLowerCase(), corpo: texto.slice(m.index, k + 1) };
    }
  }
  return null;
}

/** Campos de primeiro nível da ficha (|campo=valor), sem confundir com | dentro de [[ ]] e {{ }}. */
export function camposDaFicha(corpo) {
  const partes = [];
  let n = 0, atual = '';
  for (let k = 2; k < corpo.length - 2; k++) {
    const par = corpo.slice(k, k + 2);
    if (par === '{{' || par === '[[') { n++; atual += par; k++; continue; }
    if (par === '}}' || par === ']]') { n--; atual += par; k++; continue; }
    if (corpo[k] === '|' && n === 0) { partes.push(atual); atual = ''; continue; }
    atual += corpo[k];
  }
  partes.push(atual);
  const out = {};
  for (const p of partes.slice(1)) {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).trim();
  }
  return out;
}

/** Arquivo da imagem da ficha: [[File:X|...]] ou {{CSS image crop|Image=X|...}}. */
export function arquivoDaFicha(image = '') {
  const m = /\[\[\s*(?:File|Image)\s*:\s*([^|\]]+)/i.exec(image) ?? /\|\s*Image\s*=\s*([^|}]+)/i.exec(image);
  return m ? m[1].trim().replace(/_/g, ' ') : null;
}

/** Ligações de um campo da ficha, com o texto que aparece: "[[Koopa clan|Koopa]]" -> [{ alvo, texto }]. */
const ligacoes = v => [...(v ?? '').matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)].map(m => ({ alvo: m[1].trim(), texto: (m[2] ?? m[1]).trim() }));

/**
 * Jogo e ano de estreia: "''[[Super Mario Bros.]]'' ([[1985]])". Com várias linhas (estreia fora e dentro da série,
 * como a Birdo: Doki Doki Panic e Super Mario Bros. 2), vale a primeira que não é de outra série.
 */
export function estreia(v = '') {
  const linhas = v.split(/<br\s*\/?>/i).map(l => l.trim()).filter(Boolean);
  const dentro = linhas.find(l => /Super Mario|Mario franchise|Donkey Kong franchise/i.test(l.replace(/\[\[[^\]]*\]\]/g, ''))) ?? linhas[0] ?? '';
  const jogo = ligacoes(dentro).find(l => !/^\d{4}$/.test(l.alvo)) ?? null;
  const ano = /\b(19[789]\d|20[0-4]\d)\b/.exec(dentro)?.[1];
  return { jogo: jogo?.alvo ?? null, jogoTexto: jogo?.texto ?? null, ano: ano ? Number(ano) : null };
}

/** Texto, categorias e ficha de cada título; o que for redirecionamento vem com `redirect`. */
async function paginasDaWiki(titulos) {
  const out = new Map(titulos.map(t => [t, { titulo: t, cats: [] }]));
  for (const lote of chunks(titulos, 50)) {
    let cont = {};
    for (;;) {
      const d = await wiki(API, { action: 'query', prop: 'categories|pageimages|info', clshow: '!hidden', cllimit: 'max', piprop: 'name', pilimit: '50', titles: lote.join('|'), ...cont });
      for (const p of Object.values(d.query?.pages ?? {})) {
        const o = out.get(p.title);
        if (!o) continue;
        o.cats.push(...(p.categories ?? []).map(c => c.title.replace(/^Category:/, '')));
        if (p.pageimage) o.pageimage = p.pageimage.replace(/_/g, ' ');
        if (p.redirect !== undefined) o.redirect = true;
      }
      if (!d.continue) break;
      cont = d.continue;
    }
  }
  for (const lote of chunks(titulos.filter(t => !out.get(t).redirect), 25)) {
    let cont = {};
    for (;;) {
      const d = await wiki(API, { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: lote.join('|'), ...cont });
      for (const p of Object.values(d.query?.pages ?? {})) {
        const c = p.revisions?.[0]?.slots?.main?.['*'];
        const o = out.get(p.title);
        if (!o || !c) continue;
        const f = acharFicha(c);
        if (f) o.ficha = { tipo: f.tipo, ...camposDaFicha(f.corpo) };
      }
      if (!d.continue) break;
      cont = d.continue;
    }
  }
  for (const o of out.values()) o.cats = [...new Set(o.cats)];
  return out;
}

let coletado = null;
/**
 * Todas as páginas candidatas das duas franquias, já com ficha, categorias, franquia e o motivo de ter ficado de
 * fora (`fora`). Uma vez por processo: o catálogo das duas franquias chama isto.
 */
export function coletar() {
  coletado ??= (async () => {
    const vistas = { mario: new Set(), dk: new Set() };
    const deOnde = new Map(); // título -> Set de franquias das raízes
    const cats = new Map();
    for (const r of RAIZES) {
      for (const [t, cs] of await arvore(r.cat, FORA_SUBCAT[r.fr], r.paginas !== false, vistas[r.fr])) {
        if (!deOnde.has(t)) { deOnde.set(t, new Set()); cats.set(t, new Set()); }
        deOnde.get(t).add(r.fr);
        cs.forEach(c => cats.get(t).add(c));
      }
    }
    for (const t of EXTRAS) if (!deOnde.has(t)) { deOnde.set(t, new Set(['mario'])); cats.set(t, new Set()); }
    const paginas = await paginasDaWiki([...deOnde.keys()]);
    const todas = [...paginas.values()];
    for (const p of todas) {
      p.raizes = [...deOnde.get(p.titulo)];
      p.deCategorias = [...cats.get(p.titulo)];
      const f = p.ficha;
      p.estreia = estreia(f?.first_appearance);
      // franquia de origem: estreia num jogo do Donkey Kong = dk; senão, quem veio das raízes do Mario é mario; quem
      // só veio das do Donkey Kong precisa estar num jogo da série (Kong do desenho, do mangá ou do Mario + Rabbids sai)
      p.fr = ORIGEM[p.titulo] ?? (p.estreia.jogo && estreiaDK(p.estreia.jogo) ? 'dk'
        : p.raizes.includes('mario') ? 'mario' : p.cats.some(categoriaDeJogoDK) ? 'dk' : null);
      p.arquivo = IMAGEM[p.titulo] ?? arquivoDaFicha(f?.image) ?? p.pageimage ?? null;
    }
    const naLista = new Set(todas.filter(p => !p.redirect && p.ficha).map(p => p.titulo));
    const ehChefe = p => p.cats.some(c => /bosses$/i.test(c));
    for (const p of todas) {
      const f = p.ficha;
      p.fora = p.redirect ? 'redirecionamento'
        : !f ? 'sem ficha'
        : ['item', 'location'].includes(f.tipo) ? `ficha de ${f.tipo}`
        : f.tipo === 'form' && !FORMA_FICA.has(p.titulo) && (HEROIS.test(f.applies_to ?? '') || !ehChefe(p)) ? 'transformação'
        : f.tipo === 'group' && (!ehChefe(p) || ligacoes(f.members).filter(l => naLista.has(l.alvo)).length >= 2) ? 'grupo'
        : p.cats.includes('Third-party characters') ? 'outra empresa'
        : p.cats.includes('Characters from other Nintendo games') && !p.cats.some(c => /^Super Mario Bros\. 2/.test(c)) ? 'outro jogo da Nintendo'
        : !p.fr ? 'estreia fora da série'
        : / X$/.test(p.titulo) ? 'revanche X'
        : NAO_PERSONAGEM.has(p.titulo) ? 'não é personagem'
        : !p.arquivo ? 'sem imagem'
        : null;
    }
    // "(boss)", "(enemy)", "(character)" só explicam a página da wiki: saem quando o nome curto não é de outra página
    // da lista (Buzzard (character) e Buzzard (enemy) ficam como estão)
    const curto = t => t.replace(/ \((?:boss|enemy|character)\)$/, '');
    const vezes = new Map();
    for (const p of todas.filter(x => !x.fora)) vezes.set(curto(p.titulo), (vezes.get(curto(p.titulo)) ?? 0) + 1);
    for (const p of todas) p.nome = vezes.get(curto(p.titulo)) === 1 ? curto(p.titulo) : p.titulo;
    return todas;
  })();
  return coletado;
}

// ---------- catálogo (catalogo/mario.mjs e catalogo/dk.mjs) ----------

export const CAMPOS = [
  { id: 'tipo', rotulo: 'Tipo' },
  { id: 'especie', rotulo: 'Espécie' },
  { id: 'serie', rotulo: 'Série' },
  { id: 'estreia', rotulo: 'Estreia' },
  { id: 'ano', rotulo: 'Ano' },
];
/** Tipos na ordem dos filtros: quem dá pra jogar, quem ajuda, quem só aparece, quem atrapalha e quem é chefe. */
export const TIPOS = ['Jogável', 'Aliado', 'Coadjuvante', 'Inimigo', 'Chefe'];
/** Pelas categorias da página (um personagem pode ter vários: o Bowser é jogável e chefe). */
export function tipos(cats) {
  const t = new Set();
  for (const c of cats) {
    if (/playable characters$/i.test(c)) t.add('Jogável');
    if (/^Allies$|\ballies$|party members$/i.test(c)) t.add('Aliado');
    if (/bosses$/i.test(c)) t.add('Chefe');
    if (/enemies$/i.test(c)) t.add('Inimigo');
  }
  return t.size ? TIPOS.filter(x => t.has(x)) : ['Coadjuvante'];
}

/** Jogo de estreia sem o que só diferencia a página da wiki: "Mario Tennis (Nintendo 64)" -> "Mario Tennis". */
export const nomeDoJogo = j => j.replace(/ \((?:game|Nintendo Switch(?: 2)?|Nintendo 3DS|Nintendo 64|Game Boy Advance|Wii U|GameCube)\)$/, '');

/** Série do Super Mario pelo jogo de estreia, na ordem de lançamento do primeiro jogo de cada uma. */
export const SERIES_MARIO = [
  ['Arcade', /^(Donkey Kong|Mario Bros\.)( \(.*\))?$/],
  ['Super Mario Bros.', /^Super Mario Bros\.(: The Lost Levels|: Peach-hime| Special|$)|^All Night Nippon/],
  ['Super Mario Bros. 2', /^Super Mario Bros\. 2|^Yume Kojo|^Super Mario Advance$/],
  ['Super Mario Bros. 3', /^Super Mario Bros\. 3|^Super Mario Advance 4/],
  ['Super Mario Land', /^Super Mario Land$/],
  ['Super Mario World', /^Super Mario World( \(|$)|^Super Mario Advance 2/],
  ['Mario Kart', /^(Super )?Mario Kart/],
  ['Super Mario Land 2', /^Super Mario Land 2/],
  ['Yoshi', /^(Super Mario World 2: )?Yoshi/],
  ['Super Mario RPG', /^Super Mario RPG/],
  ['Super Mario 64', /^Super Mario 64/],
  ['Paper Mario', /^(Super )?Paper Mario/],
  ['Super Mario Sunshine', /^Super Mario Sunshine/],
  ['Mario & Luigi', /^Mario & Luigi/],
  ['New Super Mario Bros.', /^New Super (Mario Bros|Luigi)/],
  ['Super Mario Galaxy', /^Super Mario Galaxy( \(|$)/],
  ['Super Mario Galaxy 2', /^Super Mario Galaxy 2/],
  ['Super Mario 3D Land', /^Super Mario 3D Land/],
  ['Super Mario 3D World', /^Super Mario 3D World|^Bowser's Fury/],
  ['Super Mario Maker e Run', /^Super Mario (Maker|Run)/],
  ['Super Mario Odyssey', /^Super Mario Odyssey/],
  ['Super Mario Bros. Wonder', /^Super Mario Bros\. Wonder/],
];
/** Série do Donkey Kong pelo jogo de estreia, na ordem de lançamento. */
export const SERIES_DK = [
  ['Arcade e Game & Watch', /^Donkey Kong( \((game|Game & Watch|tabletop arcade game)\))?$|^Donkey Kong (Jr\.|3|Hockey|Circus)/],
  ['Donkey Kong (Game Boy)', /^Donkey Kong \(Game Boy\)/],
  ['Donkey Kong Country', /^Donkey Kong Country( \(Game Boy Advance\))?$/],
  ['Donkey Kong Land', /^Donkey Kong Land/],
  ['Donkey Kong Country 2', /^Donkey Kong Country 2/],
  ['Donkey Kong Country 3', /^Donkey Kong Country 3/],
  ['Diddy Kong Racing', /^Diddy Kong Racing/],
  ['Donkey Kong 64', /^Donkey Kong 64/],
  ['King of Swing e Jungle Climber', /^DK: (King of Swing|Jungle Climber)/],
  ['Donkey Kong Jungle Beat', /^Donkey Kong Jungle Beat/],
  ['Donkey Kong: Barrel Blast', /^Donkey Kong: Barrel Blast/],
  ['Donkey Kong Country Returns', /^Donkey Kong Country Returns/],
  ['Donkey Kong Country: Tropical Freeze', /^Donkey Kong Country: Tropical Freeze/],
  ['Donkey Kong Bananza', /^Donkey Kong Bananza/],
];
export const OUTROS = 'Outros';
export const serieDe = (fr, jogo) => (fr === 'dk' ? SERIES_DK : SERIES_MARIO).find(([, re]) => re.test(jogo ?? ''))?.[0] ?? OUTROS;

/** Estreia fora dos jogos (mangá, desenho, revista): o catálogo usa o primeiro jogo em que a página aparece. */
const FORA_DOS_JOGOS = /manga|-kun|Kodansha|The Adventures of Super Mario|Super Show|television series|anime|Print World|Club Nintendo|comic|4koma|Guide Book/i;
/**
 * Primeiro jogo das categorias da página ("Super Mario World enemies"), pela ordem das séries; null se não houver.
 * Não conta a categoria da franquia inteira ("Donkey Kong species") nem relançamento (Super Mario Advance 4 é de 2003).
 */
export function primeiroJogo(fr, cats) {
  const ordem = (fr === 'dk' ? SERIES_DK : SERIES_MARIO).map(([s]) => s);
  const jogos = cats.map(c => /^(.+) (?:enemies|bosses|characters|species|allies)$/.exec(c)?.[1])
    .filter(j => j && !/^(Super Mario|Donkey Kong|Yoshi|Wario)$| series$|Advance|Deluxe|All-Stars|\+|\(Nintendo Switch|\(Nintendo 3DS/.test(j))
    .filter(j => !FORA_DOS_JOGOS.test(j) && serieDe(fr, j) !== OUTROS);
  return jogos.sort((a, b) => ordem.indexOf(serieDe(fr, a)) - ordem.indexOf(serieDe(fr, b)) || a.localeCompare(b))[0] ?? null;
}

const ESPECIE = { Human: 'Humano', Humans: 'Humano' };
/**
 * Espécie: a da ficha do personagem ("Koopa"); numa ficha de espécie, a espécie de que ela é variante (Paragoomba:
 * "Goomba") ou ela mesma (Goomba); numa transformação de chefe, de quem ela é forma (Fury Bowser: "Bowser").
 */
export function especieDe(p) {
  const f = p.ficha ?? {};
  const primeira = v => ligacoes(v)[0]?.texto ?? (v ?? '').replace(/<[^>]*>.*$|\{\{[^}]*\}\}|'''?/gs, '').trim().split('\n')[0].trim();
  const e = f.tipo === 'species' ? (primeira(f.variant_of) || p.titulo) : f.tipo === 'form' ? primeira(f.applies_to) : primeira(f.species);
  return e ? ESPECIE[e] ?? e : undefined;
}

/** Informações do catálogo de cada personagem da lista salva da franquia (public/<fr>/list.json). */
export async function catalogo(fr) {
  const lista = JSON.parse(await fs.readFile(OUT[fr], 'utf8'));
  const porNome = new Map((await coletar()).filter(p => !p.fora && p.fr === fr).map(p => [p.nome, p]));
  const itens = {};
  const faltam = [];
  for (const [nome] of lista) {
    const p = porNome.get(nome);
    if (!p) { faltam.push(nome); continue; }
    // estreia num mangá ou desenho: vale o primeiro jogo, sem o ano (que era o do mangá)
    const trocar = FORA_DOS_JOGOS.test(p.estreia.jogo ?? '') ? primeiroJogo(fr, p.cats) : null;
    const jogo = trocar ?? p.estreia.jogo;
    const info = { tipo: tipos(p.cats), serie: serieDe(fr, jogo) };
    const especie = especieDe(p);
    if (especie) info.especie = especie;
    if (jogo) info.estreia = nomeDoJogo(jogo);
    if (p.estreia.ano && !trocar) info.ano = p.estreia.ano;
    itens[nome] = info;
  }
  if (faltam.length) console.warn(`${fr}: na lista mas não na wiki agora (rode node mario.mjs): ${faltam.join(', ')}`);
  return { itens };
}

async function main() {
  const todas = await coletar();
  const entram = todas.filter(p => !p.fora);
  const thumbs = await miniaturas(API, entram.map(p => 'File:' + p.arquivo));
  for (const p of entram) {
    p.img = thumbs.get('File:' + p.arquivo) ?? null;
    if (!p.img) p.fora = 'imagem não existe';
  }
  for (const fr of ['mario', 'dk']) {
    // pela miniatura: dois arquivos podem redirecionar pra mesma imagem
    const porImagem = new Map();
    for (const p of entram.filter(x => x.fr === fr && !x.fora)) {
      const dono = porImagem.get(p.img);
      if (!dono || p.titulo.length < dono.titulo.length) {
        if (dono) dono.fora = `mesma imagem de ${p.titulo}`;
        porImagem.set(p.img, p);
      } else p.fora = `mesma imagem de ${dono.titulo}`;
    }
    const list = [...porImagem.values()].map(p => [p.nome, p.img]).sort((a, b) => a[0].localeCompare(b[0], 'en'));
    await fs.mkdir(OUT[fr].replace(/\/[^/]+$/, ''), { recursive: true });
    await fs.writeFile(OUT[fr], '[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
    console.log(`${fr}: ${list.length} em ${OUT[fr]}.`);
  }
  // cada página vai pra uma franquia só, mas o nome curto podia repetir entre as duas
  const nomes = fr => new Set(entram.filter(p => p.fr === fr && !p.fora).map(p => p.nome));
  const repetidos = [...nomes('mario')].filter(n => nomes('dk').has(n));
  if (repetidos.length) console.warn(`nome nas duas franquias: ${repetidos.join(', ')}`);
  const motivos = {};
  for (const p of todas) if (p.fora) motivos[p.fora.replace(/ de .*$/, '')] = (motivos[p.fora.replace(/ de .*$/, '')] ?? 0) + 1;
  console.log(`${todas.length} páginas candidatas; fora:`, motivos);
  if (process.env.MARIO_DETALHE) await fs.writeFile(process.env.MARIO_DETALHE, JSON.stringify(todas, null, 1));
}

if (process.argv[1]?.endsWith('mario.mjs')) await main();
