// Mega Man pela Mega Man Knowledge Base (https://megaman.fandom.com). Gera public/megaman/list.json pro site.
//
// Duas séries: a clássica (os Robot Masters de cada jogo, do Mega Man de 1987 ao 11, com o Mega Man & Bass, os de Game
// Boy, os Mega Man Killers e os Stardroids) e a X (os Mavericks e os outros chefes Reploides do X ao X8, dos dois Xtreme
// e do Command Mission). Os personagens principais (Mega Man, Proto Man, Roll, Bass, Dr. Wily; X, Zero, Sigma, Vile)
// entram à mão. A API da wiki manda CORS, mas seriam ~50 pedidos e alguns MB de texto a cada visita (e a Fandom às
// vezes responde o desafio do Cloudflare): a lista fica salva no repositório e só as imagens vêm de
// static.wikia.nocookie.net.
//
// Uso (na pasta do repositório, Node 18 ou mais novo):
//   node megaman.mjs          -> baixa tudo e grava public/megaman/list.json
//   git add public/megaman/list.json
//
// Formato: [nome, url da imagem, série, jogo, número de série, criadores, arma especial, fraqueza]. Do 3º em diante é
// só pro catálogo (catalogo/megaman.mjs); campo sem informação fica "" (criadores: lista, vazia no Dr. Wily).
//
// Quem entra:
//   - Clássica: chefe do jogo (categoria "<jogo> bosses" da wiki) que está numa das categorias de Robot Master
//     (Light/Wily/King Numbers, Mega Man Killers, Stardroids) ou em ROBOT_MASTER (Quint). Máquinas do castelo (Yellow
//     Devil, Wily Machine) e chefes que não são Robot Master (Dark Man, King, Fake Man) ficam de fora.
//   - X: chefe do jogo que está em Mavericks ou Repliforce, sem Mechaniloids (Velguarder, Bospider), sem FORMAS (a mesma
//     pessoa em outra forma ou fusão: Vile MK-II, Zero Nightmare, Godkarmachine O Inary) e sem MAQUINAS (Mega Scorpio).
//   - Páginas com "/" são dos quadrinhos ou de remakes (Air Man/Archie Comics, Sigma/Mega Man X): saem.
//   - O jogo é o primeiro da lista JOGOS (ordem de lançamento) em que a pessoa é chefe: Cut Man é do Mega Man (1987),
//     não do 8 nem do Dr. Wily's Revenge.
//   - Fora do escopo: Genesis Unit (The Wily Wars), os robôs do Mega Man: Dual Override (Twinkle Girl...) e dos jogos de
//     fliperama, celular e quadrinhos.
// A imagem é a da caixa de informações da página (arte oficial na maioria); IMAGEM troca as que não servem.

import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { categoriasDe, chunks, miniaturas, wiki } from './catalogo/util.mjs';

const API = 'https://megaman.fandom.com/api.php';
const OUT = 'public/megaman/list.json';

/** Os jogos em ordem de lançamento (Japão), com a categoria de chefes da wiki e o ano. */
export const JOGOS = [
  { serie: 'Clássica', jogo: 'Mega Man (1987)', cat: 'Mega Man bosses', ano: 1987 },
  { serie: 'Clássica', jogo: 'Mega Man 2', cat: 'Mega Man 2 bosses', ano: 1988 },
  { serie: 'Clássica', jogo: 'Mega Man 3', cat: 'Mega Man 3 bosses', ano: 1990 },
  { serie: 'Clássica', jogo: "Mega Man: Dr. Wily's Revenge (GB)", cat: "Mega Man: Dr. Wily's Revenge bosses", ano: 1991 },
  { serie: 'Clássica', jogo: 'Mega Man 4', cat: 'Mega Man 4 bosses', ano: 1991 },
  { serie: 'Clássica', jogo: 'Mega Man II (GB)', cat: 'Mega Man II bosses', ano: 1991 },
  { serie: 'Clássica', jogo: 'Mega Man 5', cat: 'Mega Man 5 bosses', ano: 1992 },
  { serie: 'Clássica', jogo: 'Mega Man III (GB)', cat: 'Mega Man III bosses', ano: 1992 },
  { serie: 'Clássica', jogo: 'Mega Man IV (GB)', cat: 'Mega Man IV bosses', ano: 1993 },
  { serie: 'Clássica', jogo: 'Mega Man 6', cat: 'Mega Man 6 bosses', ano: 1993 },
  { serie: 'Clássica', jogo: 'Mega Man V (GB)', cat: 'Mega Man V bosses', ano: 1994 },
  { serie: 'Clássica', jogo: 'Mega Man 7', cat: 'Mega Man 7 bosses', ano: 1995 },
  { serie: 'Clássica', jogo: 'Mega Man 8', cat: 'Mega Man 8 bosses', ano: 1996 },
  { serie: 'Clássica', jogo: 'Mega Man & Bass', cat: 'Mega Man & Bass bosses', ano: 1998 },
  { serie: 'Clássica', jogo: 'Mega Man Powered Up', cat: 'Mega Man: Powered Up bosses', ano: 2006 },
  { serie: 'Clássica', jogo: 'Mega Man 9', cat: 'Mega Man 9 bosses', ano: 2008 },
  { serie: 'Clássica', jogo: 'Mega Man 10', cat: 'Mega Man 10 bosses', ano: 2010 },
  { serie: 'Clássica', jogo: 'Mega Man 11', cat: 'Mega Man 11 bosses', ano: 2018 },
  { serie: 'X', jogo: 'Mega Man X', cat: 'Mega Man X bosses', ano: 1993 },
  { serie: 'X', jogo: 'Mega Man X2', cat: 'Mega Man X2 bosses', ano: 1994 },
  { serie: 'X', jogo: 'Mega Man X3', cat: 'Mega Man X3 bosses', ano: 1995 },
  { serie: 'X', jogo: 'Mega Man X4', cat: 'Mega Man X4 bosses', ano: 1997 },
  { serie: 'X', jogo: 'Mega Man Xtreme', cat: 'Mega Man Xtreme bosses', ano: 2000 },
  { serie: 'X', jogo: 'Mega Man X5', cat: 'Mega Man X5 bosses', ano: 2000 },
  { serie: 'X', jogo: 'Mega Man Xtreme 2', cat: 'Mega Man Xtreme 2 bosses', ano: 2001 },
  { serie: 'X', jogo: 'Mega Man X6', cat: 'Mega Man X6 bosses', ano: 2001 },
  { serie: 'X', jogo: 'Mega Man X7', cat: 'Mega Man X7 bosses', ano: 2003 },
  { serie: 'X', jogo: 'Mega Man X: Command Mission', cat: 'Mega Man X: Command Mission bosses', ano: 2004 },
  { serie: 'X', jogo: 'Mega Man X8', cat: 'Mega Man X8 bosses', ano: 2004 },
];

/** Personagens principais: página, nome na carta, série e jogo de estreia. */
const PRINCIPAIS = [
  { title: 'Mega Man (character)', nome: 'Mega Man', serie: 'Clássica', jogo: 'Mega Man (1987)' },
  { title: 'Roll', nome: 'Roll', serie: 'Clássica', jogo: 'Mega Man (1987)' },
  { title: 'Doctor Albert W. Wily', nome: 'Dr. Wily', serie: 'Clássica', jogo: 'Mega Man (1987)' },
  { title: 'Proto Man', nome: 'Proto Man', serie: 'Clássica', jogo: 'Mega Man 3' },
  { title: 'Bass', nome: 'Bass', serie: 'Clássica', jogo: 'Mega Man 7' },
  { title: 'X', nome: 'X', serie: 'X', jogo: 'Mega Man X' },
  { title: 'Zero', nome: 'Zero', serie: 'X', jogo: 'Mega Man X' },
  { title: 'Sigma', nome: 'Sigma', serie: 'X', jogo: 'Mega Man X' },
  { title: 'Vile', nome: 'Vile', serie: 'X', jogo: 'Mega Man X' },
];
/** Categorias de Robot Master na wiki (os chefes da série clássica que são Robot Masters estão numa delas). */
const CATS_RM = ['Light Numbers', 'Wily Numbers', 'King Numbers', 'Mega Man Killers', 'Stardroids'];
/** Robot Masters fora dessas categorias. */
const ROBOT_MASTER = new Set(['Quint']);
/** A mesma pessoa em outra forma (o original já entra), uma fusão (Bit e Byte) ou um clone. */
const FORMAS = new Set([
  'Vile MK-II', 'Vile V', 'Zero Nightmare', 'Awakened Zero', 'Copy Sigma', 'Great Redips', 'Fake Zero', 'Sigma Head',
  'Ultimate Armor X', 'Super Bass', 'Godkarmachine O Inary',
]);
/** Máquina gigante que a wiki põe como Maverick (o chefe da fase de abertura do X7). */
const MAQUINAS = new Set(['Mega Scorpio']);
/** A imagem da caixa de informações não é arte do personagem (foto de um kit de montar): a arte oficial do X1. */
const IMAGEM = { X: 'MMXX.png', Zero: 'X1 zero.jpg' };
/** Criadores com o nome de sempre. */
const CRIADOR = { 'Doctor Albert W. Wily': 'Dr. Wily', 'Dr. Albert W. Wily': 'Dr. Wily', 'Thomas Light': 'Dr. Light', 'Doctor Thomas Light': 'Dr. Light', 'Dr. Thomas Light': 'Dr. Light' };
/** A página não diz quem criou, mas a série diz. */
const CRIADOR_MANUAL = { Sigma: ['Dr. Cain'] };
const CAT_CRIADOR = { 'Robots made by Dr. Light': 'Dr. Light', 'Robots made by Dr. Wily': 'Dr. Wily', 'Robots made by Dr. Cossack': 'Dr. Cossack' };
/** Fraqueza que não é fraqueza ("None", "Varies", "See below"). */
const SEM_FRAQUEZA = /^(none|nenhuma|varies|see below|\?+|n\/a)\b/i;

/**
 * Campos da caixa de informações {{robotmaster}} (minúsculas): o texto entre o "=" e o próximo "|" de fora de
 * [[...]] e {{...}}. Sem a caixa, {}.
 */
export function caixa(texto) {
  const i = texto.search(/\{\{\s*robotmaster\b/i);
  if (i < 0) return {};
  const campos = {};
  let prof = 0, atual = '', k = i + 2;
  const fecha = () => { const m = /^\s*([\w ]+?)\s*=([\s\S]*)$/.exec(atual); if (m) campos[m[1].toLowerCase()] = m[2].trim(); atual = ''; };
  for (; k < texto.length; k++) {
    const d = texto.slice(k, k + 2);
    if (d === '{{' || d === '[[') { prof++; atual += d; k++; continue; }
    if (d === '}}' || d === ']]') {
      if (prof === 0 && d === '}}') break;
      prof--; atual += d; k++; continue;
    }
    if (texto[k] === '|' && prof === 0) { fecha(); continue; }
    atual += texto[k];
  }
  fecha();
  return campos;
}

/** Texto limpo: sem <ref>, comentários, negrito, itálico e marcação; [[a|b]] vira b. */
export function limpar(s) {
  return s.replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{!\}\}/g, '|').replace(/\{\{[^}]*\}\}/g, '').replace(/'''?/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * O que o campo diz primeiro: o primeiro link (o jogo de estreia vem primeiro na lista; "[[Front Runner|Cannon]]" vira
 * "Front Runner") ou, sem link, a primeira linha de texto que não é o nome de um jogo. Sem parênteses.
 */
export function primeiro(v = '') {
  const semRef = v.replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  // link pro nome de um jogo ('''''[[Mega Man 2]]''''') é cabeçalho, não o valor
  const link = [...semRef.matchAll(/\[\[(?!File:|Image:)([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/gi)]
    .map(m => m[1].trim()).find(t => !/^(Mega Man|Rockman)\b/i.test(t));
  if (link) return link.replace(/\s*\([^)]*\)\s*$/, '').trim();
  for (const l of semRef.split(/<br\s*\/?>|\n/i)) {
    if (/^\s*'''/.test(l)) continue; // cabeçalho de jogo ('''''Mega Man 2''''')
    const t = limpar(l).replace(/\s*\([^)]*\)?/g, '').replace(/:$/, '').trim();
    if (t) return t;
  }
  return '';
}

/** Arquivo de imagem citado no campo ([[File:x.png|...]] ou só "x.png"). */
const arquivoDe = (v = '') => (/(?:File:|Image:)?\s*([^[\]|=\n{}:]+\.(?:png|jpe?g|gif|webp))/i.exec(v)?.[1] ?? '').trim().replace(/_/g, ' ');

/** As informações da página pro catálogo (número de série, criadores, arma, fraqueza e as imagens). */
export function informacoes(texto, cats) {
  const c = caixa(texto);
  const numero = /[A-Z]{3}-(?:[0-9A-Z]{3}|∞)/.exec(c.number ?? '')?.[0] ?? '';
  const arma = primeiro(c.weapon ?? c.mmx);
  const fraco = primeiro(c.weak);
  const fraqueza = SEM_FRAQUEZA.test(fraco) ? '' : fraco;
  const criadores = [...new Set([
    ...cats.map(x => CAT_CRIADOR[x]).filter(Boolean),
    ...[...(c.relatives ?? '').matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\s*\(creator\)/gi)].map(m => CRIADOR[m[1]] ?? CRIADOR[m[2]] ?? m[2] ?? m[1]),
  ])];
  if (!criadores.length && cats.includes("Gate's creations")) criadores.push('Gate');
  if (!criadores.length && cats.some(x => x === 'Robots whose maker is unknown' || x === 'Reploids' || x === 'Mavericks')) criadores.push('Desconhecido');
  return { numero, arma, fraqueza, criadores, imagem: arquivoDe(c.image), mugshot: arquivoDe(c.name) };
}

/** Quem é Robot Master (clássica) ou Maverick (X), pelas categorias da página. */
export function entra(serie, title, cats) {
  if (title.includes('/') || FORMAS.has(title) || MAQUINAS.has(title)) return false;
  if (serie === 'Clássica') return ROBOT_MASTER.has(title) || cats.some(c => CATS_RM.includes(c));
  return (cats.includes('Mavericks') || cats.includes('Repliforce')) && !cats.includes('Mechaniloids');
}

/** Número de série -> página, pelas páginas de redirecionamento da categoria Serial numbers (DLN-028 -> Pharaoh Man). */
async function seriais() {
  const nums = await paginasDa('Serial numbers');
  const out = new Map();
  for (const lote of chunks(nums, 50)) {
    const d = await wiki(API, { action: 'query', redirects: '1', titles: lote.join('|') });
    // DLN-00A aponta pra página dos quadrinhos do Time Man: vale a do jogo
    for (const r of d.query?.redirects ?? []) if (/^[A-Z]{3}-/.test(r.from) && !r.tofragment) out.set(r.to.split('/')[0], r.from);
  }
  return out;
}

/** Texto (wikitext) de cada página, 50 por pedido. */
async function textos(titulos) {
  const out = new Map();
  for (const lote of chunks(titulos, 50)) {
    let cont = {};
    for (;;) {
      const d = await wiki(API, { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: lote.join('|'), ...cont });
      for (const p of Object.values(d.query?.pages ?? {})) {
        const c = p.revisions?.[0]?.slots?.main?.['*'];
        if (c) out.set(p.title, c);
      }
      if (!d.continue) break;
      cont = d.continue;
    }
  }
  return out;
}

/** Membros (páginas) de uma categoria. */
async function paginasDa(cat) {
  const out = [];
  let cont = {};
  for (;;) {
    const d = await wiki(API, { action: 'query', list: 'categorymembers', cmtitle: 'Category:' + cat, cmnamespace: '0', cmlimit: 'max', ...cont });
    out.push(...(d.query?.categorymembers ?? []).map(x => x.title));
    if (!d.continue) return out;
    cont = d.continue;
  }
}

async function main() {
  const t0 = Date.now();
  let pedidos = 0;
  // candidatos: cada chefe no primeiro jogo em que aparece
  const candidatos = new Map(PRINCIPAIS.map(p => [p.title, { ...p, principal: true }]));
  for (const j of JOGOS) {
    const membros = await paginasDa(j.cat);
    pedidos++;
    for (const title of membros) if (!candidatos.has(title)) candidatos.set(title, { title, nome: title, serie: j.serie, jogo: j.jogo });
  }
  const titulos = [...candidatos.keys()].filter(t => !t.includes('/'));
  const cats = await categoriasDe(API, titulos);
  const tx = await textos(titulos);
  const numeros = await seriais();
  pedidos += 2 * Math.ceil(titulos.length / 50) + 4;
  const fora = [];
  const escolhidos = [];
  for (const t of titulos) {
    const p = candidatos.get(t);
    const cs = cats.get(t) ?? [];
    if (!p.principal && !entra(p.serie, t, cs)) { fora.push(t); continue; }
    const info = informacoes(tx.get(t) ?? '', cs);
    // o número das páginas de redirecionamento (DLN, como nos jogos em inglês) antes do da caixa (às vezes DRN)
    escolhidos.push({ ...p, ...info, numero: numeros.get(t) ?? info.numero, criadores: CRIADOR_MANUAL[p.nome] ?? info.criadores });
  }
  for (const p of escolhidos) p.arquivo = IMAGEM[p.nome] ?? p.imagem;
  const arquivo = a => 'File:' + a;
  const thumbs = await miniaturas(API, escolhidos.filter(p => p.arquivo).map(p => arquivo(p.arquivo)));
  pedidos += Math.ceil(escolhidos.length / 50);
  const semImagem = [];
  const vistos = new Set();
  const list = [];
  for (const p of escolhidos) {
    const img = p.arquivo ? thumbs.get(arquivo(p.arquivo)) : undefined;
    if (!img) { semImagem.push(p.nome); continue; }
    if (vistos.has(p.nome)) throw new Error(`nome repetido: ${p.nome}`);
    vistos.add(p.nome);
    list.push([p.nome, img, p.serie, p.jogo, p.numero, p.criadores, p.arma, p.fraqueza]);
  }
  list.sort((a, b) => a[0].localeCompare(b[0], 'en'));
  await fs.mkdir('public/megaman', { recursive: true });
  await fs.writeFile(OUT, '[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
  const porSerie = s => list.filter(x => x[2] === s).length;
  console.log(`${list.length} personagens em ${OUT} (clássica ${porSerie('Clássica')}, X ${porSerie('X')}), ~${pedidos} pedidos em ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
  if (semImagem.length) console.warn(`sem imagem (fora): ${semImagem.join(' | ')}`);
  console.log(`chefes que não são Robot Master nem Maverick (fora): ${fora.join(' | ')}`);
  if (process.env.MM_DETALHE) await fs.writeFile(process.env.MM_DETALHE, JSON.stringify({ escolhidos, fora, cats: Object.fromEntries(cats) }, null, 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
