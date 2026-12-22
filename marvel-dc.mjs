// Marvel e DC (só heróis, vilões e anti-heróis) pela Marvel Database (https://marvel.fandom.com) e pela DC Database
// (https://dc.fandom.com). Gera public/marvel/list.json e public/dc/list.json pro site.
//
// As duas wikis têm ~140 mil páginas de personagem: quem entra e com que nome está escolhido à mão em
// marvel-dc-escolhas.mjs, a partir do número de aparições. Este script busca o resto nas páginas: imagem, lado, equipes,
// ano de estreia, nome verdadeiro, gênero, espécie, olhos, cabelo, criadores e aparições. A API das wikis manda CORS, mas
// seriam ~150 pedidos e dezenas de MB de texto a cada visita (e a Fandom às vezes responde o desafio do Cloudflare): a
// lista fica salva no repositório e só as imagens vêm de static.wikia.nocookie.net.
//
// Uso (na pasta do repositório, Node 18 ou mais novo):
//   node marvel-dc.mjs             -> as duas (~1 minuto)
//   node marvel-dc.mjs marvel      -> só uma
//   git add public/marvel/list.json public/dc/list.json
//
// Formato: [nome, url da imagem, lado, equipes, ano, nome verdadeiro, gênero, espécies, identidade, olhos, cabelo,
// criadores, aparições]. Do 3º em diante é só pro catálogo (catalogo/marvel.mjs e catalogo/dc.mjs); campo que a wiki não diz fica ""
// (listas vazias, número 0).
//
// De onde vem cada coisa:
//   - Aparições: a categoria "<página>/Appearances" (uma por página; list=allcategories com acprop=size traz todas).
//     Na DC é a soma das páginas da pessoa em cada continuidade com 25 aparições ou mais.
//   - Página da DC: a da Prime Earth (a atual), senão a da New Earth, senão a que mais aparece.
//   - Lado: @H/@V/@A das escolhas, senão a fonte (na DC, o campo Alignment; na Marvel, o conjunto do FiveThirtyEight,
//     cruzado pelo número da página). "Neutral" = anti-herói.
//   - Equipe: só as grandes (EQUIPES), pelas categorias de membros. Vale quem já passou por ela, não só a formação atual.
//   - Estreia: a categoria "AAAA Character Debuts". Na DC, a página da Prime Earth diz 2011: vale a mais antiga entre as
//     versões da pessoa, seguindo também o "criado originalmente como" (predefinições PEthing, NEthing... e Boilerplate).

import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { DC, FORA, MARVEL } from './marvel-dc-escolhas.mjs';
import { categoriasDe, chunks, miniaturas, pool, sleep, UA, wiki } from './catalogo/util.mjs';

/** Abaixo disso a categoria de aparições nem é pedida (na DC, a continuidade não entra na soma). */
const MIN_APARICOES = 25;
/** Quem passa disso e não foi escolhido nem está em FORA aparece no fim, pra revisar. */
const REVISAR = { marvel: 200, dc: 250 };

const M = nome => new RegExp(`^(${nome}) \\(Earth-616\\)/Members$`);
const D = nome => new RegExp(`^(${nome})( I+V?)? members$`);
/**
 * Equipes grandes: nome no site e a categoria de membros da wiki. Só a formação principal: as wikis têm dezenas de
 * "Avengers (alguma coisa)" de uma aventura só. A ordem é a das facetas (src/filtros/facetas.ts).
 */
export const EQUIPES = {
  marvel: [
    ['Vingadores', M('Avengers|New Avengers|West Coast Avengers')],
    ['X-Men', /^X-Men \(Earth-(616|295|811)\)\/Members$/],
    ['Quarteto Fantástico', M('Fantastic Four')],
    ['Guardiões da Galáxia', /^Guardians of the Galaxy \(Earth-(616|691)\)\/Members$/],
    ['Defensores', M('Defenders')],
    ['S.H.I.E.L.D.', M('Strategic Homeland Intervention, Enforcement and Logistics Division')],
    ['Família Real Inumana', M('House of Agon')],
    ['Novos Mutantes', M('New Mutants')],
    ['X-Force', M('X-Force( \\((Strike Team|Forge)\\))?')],
    ['X-Factor', M('X-Factor( \\((Government|Serval Industries)\\))?|X-Factor Investigations')],
    ['Excalibur', M('Excalibur')],
    ['Tropa Alfa', M('Alpha Flight')],
    ['Campeões', M('Champions')],
    ['Jovens Vingadores', M('Young Avengers')],
    ['Fugitivos', M('Runaways')],
    ['Novos Guerreiros', M('New Warriors')],
    ['Heróis de Aluguel', M('Heroes for Hire( \\([^()]*\\))?')],
    ['Filhos da Meia-Noite', M('Midnight Sons')],
    ['Guerreiros da Teia', /^(Web-Warriors|Spider-Society|Spider-Army) \(.*\)\/Members$/],
    ['Thunderbolts', M('Thunderbolts( \\((Red Hulk|Revolution)\\))?')],
    ['Irmandade de Mutantes', M('Brotherhood of Evil Mutants')],
    ['Clube do Inferno', M('Hellfire Club')],
    ['Mestres do Terror', M('Masters of Evil')],
    ['Sexteto Sinistro', M('Sinister Six')],
    ['Quarteto Terrível', M('Frightful Four')],
    ['Ordem Negra', M('Black Order')],
    ['Hidra', M('Hydra')],
    ['I.M.A.', M('Advanced Idea Mechanics')],
  ],
  dc: [
    ['Liga da Justiça', D('Justice League of America|Justice League International|Justice League Dark')],
    ['Sociedade da Justiça', D('Justice Society of America')],
    ['Novos Titãs', D('Teen Titans|Titans')],
    ['Família Batman', D('Batman Family')],
    ['Família Superman', D('Superman Family')],
    ['Família Flash', D('Flash Family')],
    ['Justiça Jovem', D('Young Justice')],
    ['Tropa dos Lanternas Verdes', D('Green Lantern Corps')],
    ['Legião dos Super-Heróis', D('Legion of Super-Heroes')],
    ['Aves de Rapina', D('Birds of Prey')],
    ['Renegados', D('Outsiders')],
    ['Patrulha do Destino', D('Doom Patrol')],
    ['StormWatch e Authority', D('StormWatch|Authority')],
    ['Novos Deuses', /^New Gods$/],
    ['Esquadrão Suicida', D('Suicide Squad')],
    ['Sexteto Secreto', D('Secret Six')],
    ['Liga da Injustiça', D('Injustice League|Injustice Gang|Legion of Doom')],
    ['Sociedade Secreta', D('Secret Society of Super-Villains')],
    ['Liga dos Assassinos', D('League of Assassins')],
    ['Galeria de Vilões', D('Rogues Gallery')],
    ['Tropa Sinestro', D('Sinestro Corps')],
    ['Lanternas Vermelhos', D('Red Lantern Corps')],
  ],
};
/** Vilão não fica nestas: a DC Database lista até o Coringa e o Lex Luthor como membros, por causa de uma aventura só. */
const SO_HEROIS = new Set(['Liga da Justiça', 'Sociedade da Justiça']);
/** "New Gods" é uma categoria de espécie: quem virou Novo Deus por umas edições (Batman, Shazam) não é da equipe. */
const NOVOS_DEUSES = new Set(['Darkseid', 'Orion', 'Mister Miracle', 'Big Barda', 'Lightray', 'Metron', 'Granny Goodness', 'Desaad', 'Kalibak', 'Steppenwolf', 'Lashina']);
export const SEM_EQUIPE = 'Outra ou nenhuma';

/** Campos da caixa {{Marvel Database: Character Template}} / {{DC Database:Character Template}}; sem a caixa, null. */
export function caixa(texto) {
  const i = texto.search(/\{\{\s*(?:Marvel|DC) Database\s*:\s*Character Template/i);
  if (i < 0) return null;
  const campos = {};
  let prof = 0, atual = '';
  const fecha = () => { const m = /^\s*([\w ]+?)\s*=([\s\S]*)$/.exec(atual); if (m) campos[m[1]] = m[2].trim(); atual = ''; };
  for (let k = i + 2; k < texto.length; k++) {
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

/** Texto limpo: sem <ref>, comentários, predefinições e marcação; [[a|b]] vira b. Para na primeira quebra ou ";". */
export function limpar(s = '') {
  let t = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '');
  for (let antes = ''; antes !== t;) { antes = t; t = t.replace(/\{\{[^{}]*\}\}/g, ''); }
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/&nbsp;/g, ' ').trim();
  return t.split(/<br\s*\/?>|\n|;/i)[0].replace(/<[^>]+>/g, '').replace(/^\*\s*/, '').replace(/\s+/g, ' ').trim();
}

/** Arquivo do campo Image, sem os avisos em comentário, sem "File:" e sem legenda. */
export const arquivoDe = (v = '') => (/([^[\]|=\n{}:<>]+\.(?:png|jpe?g|gif|webp))/i.exec(v.replace(/<!--[\s\S]*?-->/g, ''))?.[1] ?? '').trim().replace(/_/g, ' ');

/** Ano da categoria "AAAA Character Debuts" (0 = a página não diz). */
export const anoDe = cats => Math.min(...cats.map(c => /^(\d{4}) Character Debuts$/.exec(c)?.[1]).filter(Boolean).map(Number), 9999) % 9999;

/** Equipes grandes de que a pessoa é (ou foi) membro. */
export const equipesDe = (w, cats, nome = '', lado = '') => EQUIPES[w]
  .filter(([n, re]) => cats.some(c => re.test(c)) && !(lado === 'Vilão' && SO_HEROIS.has(n)) && (n !== 'Novos Deuses' || NOVOS_DEUSES.has(nome)))
  .map(([n]) => n);

/** Espécie pelas categorias da Marvel Database (a DC não tem categoria confiável). Mais de uma: mestiço ou transformado. */
export function especiesDe(cats) {
  const tem = re => cats.some(c => re.test(c));
  const out = [
    ['Mutante', /^Mutants \(Homo superior\)$/], ['Inumano', /^Inhumans \(/], ['Eterno', /^Eternals \(Homo/], ['Asgardiano', /^Asgardians$/], ['Humano', /^Humans \(Homo sapiens\)$/],
  ].filter(([, re]) => tem(re)).map(([n]) => n);
  if (tem(/^Vampires$/)) out.push('Vampiro');
  if (!out.includes('Mutante') && tem(/^(Robots|Androids|Synthezoids)( \(Full Listing\))?$/)) out.push('Robô ou androide');
  if (!out.length && tem(/^Demons( \(Full Listing\))?$/)) out.push('Demônio');
  return out;
}

/** Primeira cor do campo (sem o que vem entre parênteses ou depois da vírgula), em português; desconhecida = "". */
const OLHOS = { blue: 'Azuis', brown: 'Castanhos', hazel: 'Castanhos', green: 'Verdes', black: 'Pretos', red: 'Vermelhos', yellow: 'Amarelos', amber: 'Amarelos', white: 'Brancos', grey: 'Cinza', gray: 'Cinza', silver: 'Cinza', purple: 'Roxos', pink: 'Rosa', variable: 'Variáveis', 'no iris': 'Sem íris', 'no eyes': 'Sem olhos', photocellular: 'Fotocelulares' };
const CABELO = { black: 'Preto', brown: 'Castanho', 'light brown': 'Castanho', blond: 'Loiro', blonde: 'Loiro', 'platinum blond': 'Loiro', 'strawberry blond': 'Loiro', 'strawberry blonde': 'Loiro', gold: 'Loiro', red: 'Ruivo', auburn: 'Ruivo', orange: 'Laranja', white: 'Branco', grey: 'Grisalho', gray: 'Grisalho', 'grey-haired': 'Grisalho', 'gray-haired': 'Grisalho', silver: 'Grisalho', green: 'Verde', blue: 'Azul', 'pale blue': 'Azul', purple: 'Roxo', pink: 'Rosa', magenta: 'Rosa', variable: 'Variável', none: 'Sem cabelo', no: 'Sem cabelo', 'no hair': 'Sem cabelo', bald: 'Sem cabelo', shaved: 'Sem cabelo' };
export const cor = (mapa, v) => mapa[v.toLowerCase().replace(/category:.*$/, '').split(/[,(;[]| with /)[0].replace(/^dyed /, '').trim()] ?? '';
const generoDe = v => (/^male/i.test(v) ? 'Masculino' : /^female/i.test(v) ? 'Feminino' : v ? 'Outro' : '');
const identidadeDe = v => (/^secret/i.test(v) ? 'Secreta' : /^public/i.test(v) ? 'Pública' : /^no dual/i.test(v) ? 'Sem identidade dupla' : /^known/i.test(v) ? 'Conhecida pelas autoridades' : '');

/** Nome verdadeiro que a página não diz, ou que muda a cada fase da editora. */
const REAL = {
  Mystique: 'Raven Darkhölme', 'Psylocke (Kwannon)': 'Kwannon', Wizard: 'Bentley Wittman', 'Scarlet Spider (Kaine Parker)': 'Kaine Parker', 'Devil Dinosaur': '',
  Catwoman: 'Selina Kyle', Riddler: 'Edward Nygma', 'Swamp Thing': 'Alec Holland', 'Lady Shiva': 'Sandra Wu-San', 'Black Canary': 'Dinah Lance', 'Talia al Ghul': '', Nubia: '',
  Superman: 'Kal-El / Clark Kent', 'Phantom Stranger': '', Mongul: '', Starro: '', Frankenstein: '', Brain: '',
};
/** Nome verdadeiro sem título, sem "(Birth Name)" e vazio quando a wiki diz que não se sabe ou é o próprio codinome. */
function nomeReal(nome, v) {
  if (nome in REAL) return REAL[nome];
  const t = v.replace(/\s*\([^)]*\)?\s*$/, '').replace(/^(Dr\.|Baron|Lord) /, '').trim();
  return /^(unknown|none|unpronounceable|unrevealed)/i.test(t) || t === nome ? '' : t;
}
/**
 * Estreia corrigida. A Marvel Database conta a primeira vez que a figura da mitologia (ou o Drácula) saiu em qualquer
 * revista da Timely ou da Atlas, nos anos 40 e 50; aqui vale a estreia do personagem que se conhece. Na DC, a página da
 * versão original tem menos de MIN_APARICOES ou não está ligada às outras.
 */
const ESTREIA = {
  marvel: { Thor: 1962, Loki: 1962, Hercules: 1965, Ares: 1966, Mephisto: 1968, Dracula: 1972, Sersi: 1976, Makkari: 1976, Thena: 1976 },
  dc: { 'Killer Croc': 1983, 'Captain Carrot': 1982 },
};

/** As páginas que esta diz ser a origem dela ("a versão da Prime Earth de Bruce Wayne (New Earth)"). */
export const origens = texto => [
  ...[...texto.matchAll(/\{\{\s*(?:PE|NE|E1|EXE2)thing\s*\|\s*([^|}]+)/g)].map(m => m[1].trim()),
  ...[...texto.matchAll(/\{\{\s*(?:PE|NE)Boilerplate[\s\S]{0,40}?\|\s*Page\s*=\s*([^|}\n]+)/g)].map(m => m[1].trim()),
];

/** "Categoria/Appearances" de todas as páginas com pelo menos MIN_APARICOES: página -> quantas. */
async function aparicoes(api) {
  const out = new Map();
  let cont = {};
  for (;;) {
    const d = await wiki(api, { action: 'query', list: 'allcategories', acmin: String(MIN_APARICOES), acprop: 'size', aclimit: 'max', ...cont });
    for (const c of d.query?.allcategories ?? []) if (c['*'].endsWith('/Appearances')) out.set(c['*'].slice(0, -12), c.pages);
    if (!d.continue) return out;
    cont = d.continue;
  }
}

/** Título pedido -> { title, id, texto }, seguindo redirecionamentos (as páginas da DC estão mudando de nome). */
async function paginas(api, titulos) {
  const out = new Map();
  await pool(chunks([...new Set(titulos)], 40), 4, async lote => {
    const redir = new Map(), achadas = new Map();
    let cont = {};
    for (;;) {
      const d = await wiki(api, { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: lote.join('|'), ...cont });
      for (const r of [...(d.query?.normalized ?? []), ...(d.query?.redirects ?? [])]) redir.set(r.from, r.to);
      for (const p of Object.values(d.query?.pages ?? {})) {
        const texto = p.revisions?.[0]?.slots?.main?.['*'];
        if (texto) achadas.set(p.title, { title: p.title, id: p.pageid, texto });
      }
      if (!d.continue) break;
      cont = d.continue;
    }
    for (const t of lote) {
      let k = t;
      while (redir.has(k) && !achadas.has(k)) k = redir.get(k);
      if (achadas.has(k)) out.set(t, achadas.get(k));
    }
  });
  return out;
}

/** Lado de cada página da Marvel (pelo número da página) em 2014. */
async function ladosDe2014() {
  const url = 'https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/marvel-wikia-data.csv';
  for (let t = 1; ; t++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    const txt = await r.text();
    if (r.ok && txt.startsWith('page_id,')) {
      return new Map(txt.split('\n').slice(1).map(l => [Number(l.slice(0, l.indexOf(','))), /,(Good|Bad|Neutral) Characters,/.exec(l)?.[1]]));
    }
    if (t === 4) throw new Error(`FiveThirtyEight: ${r.status}`);
    await sleep(1000 * t * t);
  }
}
const LADO = { good: 'Herói', bad: 'Vilão', neutral: 'Anti-herói' };

const semUniverso = t => t.replace(/ \([^()]*\)$/, '');
const universo = t => / \(([^()]*)\)$/.exec(t)?.[1] ?? '';
/** A página que representa a pessoa da DC: a atual, senão a de antes de 2011, senão a que mais aparece. */
const ORDEM = ['Prime Earth', 'New Earth'];

/** Páginas possíveis de uma escolha, a principal primeiro. */
function candidatas(w, paginasEscolhidas, ap, porBase) {
  if (w === 'marvel') return paginasEscolhidas.map(p => (/\((Earth-[^()]*|Mojoverse|Multiverse)\)$/.test(p) ? p : `${p} (Earth-616)`));
  const todas = paginasEscolhidas.flatMap(p => (universo(p) ? [p] : [...new Set([...ORDEM.map(u => `${p} (${u})`), ...(porBase.get(p) ?? [])])]));
  const pos = t => { const i = ORDEM.indexOf(universo(t)); return i < 0 ? ORDEM.length : i; };
  return todas.sort((a, b) => pos(a) - pos(b) || (ap.get(b) ?? 0) - (ap.get(a) ?? 0));
}

async function gerar(w) {
  const api = `https://${w}.fandom.com/api.php`;
  const escolhas = w === 'marvel' ? MARVEL : DC;
  const [ap, de2014] = await Promise.all([aparicoes(api), w === 'marvel' ? ladosDe2014() : new Map()]);
  // página escolhida com o universo (o Superboy-Prime é o Kal-El da Earth-Prime) não conta também pro Superman
  const comUniverso = new Set(escolhas.flatMap(e => e.paginas).filter(p => universo(p)));
  const porBase = new Map();
  for (const t of ap.keys()) if (!comUniverso.has(t)) porBase.set(semUniverso(t), [...(porBase.get(semUniverso(t)) ?? []), t]);

  const pessoas = escolhas.map(e => ({ ...e, cand: candidatas(w, e.paginas, ap, porBase) }));
  const pg = await paginas(api, pessoas.flatMap(p => p.cand));
  // a origem da origem (Prime Earth -> New Earth -> Earth-One -> Earth-Two)
  let novas = [...pg.values()].flatMap(p => origens(p.texto)).filter(t => !pg.has(t));
  for (let volta = 0; w === 'dc' && novas.length && volta < 3; volta++) {
    const mais = await paginas(api, novas);
    for (const [t, p] of mais) pg.set(t, p);
    novas = [...mais.values()].flatMap(p => origens(p.texto)).filter(t => !pg.has(t));
  }
  const titulosReais = [...new Set([...pg.values()].map(p => p.title))];
  const cats = new Map();
  await pool(chunks(titulosReais, 50), 4, async lote => { for (const [t, c] of await categoriasDe(api, lote)) cats.set(t, c); });

  const falta = [], semLado = [], semCaixa = [];
  const out = [];
  for (const p of pessoas) {
    const versoes = p.cand.filter(t => pg.has(t));
    const t = versoes.find(x => { const c = caixa(pg.get(x).texto); return c && arquivoDe(c.Image); });
    if (!t) { (versoes.length ? semCaixa : falta).push(`${p.nome} (${p.paginas.join(' + ')})`); continue; }
    const { title, id, texto } = pg.get(t);
    const c = caixa(texto), cs = cats.get(title) ?? [];
    // estreia: a mais antiga entre as versões e as origens delas
    const vistas = new Set();
    const anda = x => { const q = pg.get(x); if (!q || vistas.has(q.title)) return; vistas.add(q.title); if (w === 'dc') origens(q.texto).forEach(anda); };
    versoes.forEach(anda);
    const anos = [...vistas].map(x => anoDe(cats.get(x) ?? [])).filter(Boolean);
    const daFonte = LADO[(w === 'dc' ? limpar(c.Alignment) : de2014.get(id) ?? '').toLowerCase()];
    if (!p.lado && !daFonte) semLado.push(p.nome);
    // equipes: das continuidades principais (a da New Earth lembra de mais equipes que a da Prime Earth; a Legião clássica
    // está na Pre-Zero Hour), sem as dos desenhos e filmes
    const todasCats = [...new Set(versoes.filter(x => w === 'marvel' || ORDEM.includes(universo(x)) || universo(x) === 'Pre-Zero Hour' || x === t).flatMap(x => cats.get(pg.get(x).title) ?? []))];
    const lado = p.lado ?? daFonte ?? '';
    const equipes = equipesDe(w, todasCats, p.nome, lado);
    out.push({
      nome: p.nome, title, arquivo: arquivoDe(c.Image), lado, equipes: equipes.length ? equipes : [SEM_EQUIPE],
      ano: ESTREIA[w][p.nome] || (anos.length ? Math.min(...anos) : 0), real: nomeReal(p.nome, limpar(c.Name ?? c.RealName)),
      genero: generoDe(limpar(c.Gender)), especies: w === 'marvel' ? especiesDe(cs) : [], identidade: identidadeDe(limpar(c.Identity)),
      olhos: cor(OLHOS, limpar(c.Eyes)), cabelo: cor(CABELO, limpar(c.Hair)), criadores: (c.Creators ?? '').split(';').map(limpar).filter(Boolean),
      aparicoes: [...new Set(p.cand)].reduce((s, x) => s + (ap.get(x) ?? 0), 0),
    });
  }
  return { api, out, falta, semLado, semCaixa, ap, pg };
}

/** Página -> aparições de quem tem menos de MIN_APARICOES (Gorr) ou mudou de nome. */
async function poucasAparicoes(api, titulos) {
  const out = new Map();
  for (const lote of chunks(titulos, 50)) {
    const d = await wiki(api, { action: 'query', prop: 'categoryinfo', titles: lote.map(t => `Category:${t}/Appearances`).join('|') });
    for (const p of Object.values(d.query?.pages ?? {})) out.set(p.title.replace(/^Category:|\/Appearances$/g, ''), p.categoryinfo?.pages ?? 0);
  }
  return out;
}

async function main() {
  const pedidas = process.argv.slice(2);
  for (const w of pedidas.length ? pedidas : ['marvel', 'dc']) {
    const t0 = Date.now();
    const { api, out, falta, semLado, semCaixa, ap, pg } = await gerar(w);
    const poucas = await poucasAparicoes(api, out.filter(x => !x.aparicoes).map(x => x.title));
    const thumbs = await miniaturas(api, out.map(x => 'File:' + x.arquivo));
    const semImagem = [], nomes = new Set(), imagens = new Map(), list = [];
    for (const x of out.sort((a, b) => a.nome.localeCompare(b.nome, 'en'))) {
      const img = thumbs.get('File:' + x.arquivo);
      if (!img) { semImagem.push(`${x.nome} (${x.arquivo})`); continue; }
      if (nomes.has(x.nome)) throw new Error(`nome repetido: ${x.nome}`);
      if (imagens.has(img)) throw new Error(`mesma imagem: ${x.nome} e ${imagens.get(img)}`);
      nomes.add(x.nome);
      imagens.set(img, x.nome);
      list.push([x.nome, img, x.lado, x.equipes, x.ano, x.real, x.genero, x.especies, x.identidade, x.olhos, x.cabelo, x.criadores, x.aparicoes || poucas.get(x.title) || 0]);
    }
    await fs.mkdir(`public/${w}`, { recursive: true });
    await fs.writeFile(`public/${w}/list.json`, '[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
    const n = l => list.filter(x => x[2] === l).length;
    console.log(`${w}: ${list.length} personagens (${n('Herói')} heróis, ${n('Vilão')} vilões, ${n('Anti-herói')} anti-heróis) em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    for (const [rot, l] of [['página não achada', falta], ['sem caixa ou imagem', semCaixa], ['imagem sem URL', semImagem], ['sem lado (ponha @H, @V ou @A nas escolhas)', semLado]]) if (l.length) console.warn(`  ${rot}: ${l.join(' | ')}`);
    // quem aparece muito e não foi escolhido nem deixado de fora de propósito
    const escolhidas = new Set([...pg.values()].map(p => p.title));
    for (const [t] of pg) escolhidas.add(t);
    const fora = new Set(FORA[w]);
    const rever = [...ap].filter(([t, k]) => k >= REVISAR[w] && (w === 'dc' || t.endsWith('(Earth-616)')) && !escolhidas.has(t) && !fora.has(semUniverso(t)) && !fora.has(t.replace(/ \(Earth-616\)$/, '')));
    const personagens = await paginas(api, rever.map(([t]) => t));
    const l = rever.filter(([t]) => caixa(personagens.get(t)?.texto ?? '')).sort((a, b) => b[1] - a[1]);
    if (l.length) console.log(`  mais de ${REVISAR[w]} aparições, não escolhidos: ${l.map(([t, k]) => `${t} ${k}`).join(' | ')}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
