// Ajudantes dos testes de ponta a ponta: APIs falsas (sem internet), sorteio com semente e atalhos.
import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { sujidexResponse, type SujidexFixture } from './sujidex-mock';
import { RENDER_HOSTS, rendersResponse, type RendersFixture } from './wiki-renders-mock';

const FIX = new URL('./fixtures/', import.meta.url);
export const fixture = <T = unknown>(name: string): T => JSON.parse(fs.readFileSync(new URL(name, FIX), 'utf8')) as T;

// PNG 1×1 cinza, gerado na hora (as imagens externas viram isto).
function pngPixel(r: number, g: number, b: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, r, g, b]))), chunk('IEND', Buffer.alloc(0))]);
}
export const PNG = pngPixel(150, 150, 160);

export type Franquia = 'pokemon' | 'digimon' | 'smt' | 'persona' | 'jojo' | 'ygo' | 'bakugan' | 'lol' | 'overwatch' | 'deadlock' | 'ff' | 'zelda' | 'brainrot' | 'minecraft' | 'kamenrider' | 'mario' | 'dk' | 'megaman' | 'marvel' | 'dc' | 'sujimon';
export const LABEL: Record<Franquia, string> = {
  pokemon: 'Pokémon', digimon: 'Digimon', smt: 'SMT', persona: 'Persona', jojo: 'JoJo', ygo: 'Yu-Gi-Oh!', bakugan: 'Bakugan',
  lol: 'LoL', overwatch: 'Overwatch', deadlock: 'Deadlock', ff: 'Final Fantasy', zelda: 'Zelda', brainrot: 'Brainrot', minecraft: 'Minecraft', kamenrider: 'Kamen Rider', mario: 'Super Mario', dk: 'Donkey Kong', megaman: 'Mega Man', marvel: 'Marvel', dc: 'DC', sujimon: 'Sujimon',
};
// SMT e Persona são listas fixas do próprio site (src/sources/smt.json e persona.json): não passam pelo mock
export const CONTAGEM: Record<Franquia, number> = {
  pokemon: 40, digimon: 40, smt: 297, persona: 95, jojo: 38, ygo: 45, bakugan: 49, lol: 40, overwatch: 54, deadlock: 44, ff: 40, zelda: 40, brainrot: 40, minecraft: 40, kamenrider: 40, mario: 40, dk: 40, megaman: 40, marvel: 40, dc: 40, sujimon: 40,
};

export interface MockOpts {
  /** franquias cuja API responde erro 500 */
  falha?: Franquia[];
  /** 'fixture' (padrão), 'ausente' (404) ou uma lista própria [[nome, "NNN"]] */
  sujimon?: 'fixture' | 'ausente' | [string, string][];
  /** responde a API da Yakuza Wiki (Sujidex) com a fixture; sem isso ela fica bloqueada */
  sujimonWiki?: boolean;
  /** responde a lista de variedades da PokéAPI com tests/fixtures/pokemon-forms.json (sem isso, vem vazia) */
  pokemonFormas?: boolean;
  /** as wikis dos renders (Overwatch, Deadlock) respondem erro 500: fica a imagem da API */
  semRenders?: boolean;
  /** atraso (ms) antes de responder cada franquia */
  atraso?: Partial<Record<Franquia, number>>;
  /** catalogo/set1-base.json responde 404 (sem o grupo base, as classes e as linhas da base) */
  semBase?: boolean;
  /** chaves trocadas na fixture da base (ex.: classes com ult, habilidades) */
  baseExtra?: Record<string, unknown>;
  /**
   * Adivinha: o catálogo de cada franquia vem de adivinha-catalogo-<chave>.json quando existe (recorte com todos os
   * campos do Clássico; os testes do Catálogo contam com os catálogo-<chave>.json menores e com o SMT sem catálogo)
   */
  adivinha?: boolean;
  /** Adivinha: serve a fixture adivinha-skins-<chave>.json (sem isto, a franquia fica sem skins: 404) */
  skins?: boolean;
}
export interface Chamadas { [k: string]: number }

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });
const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms));

/** Intercepta tudo o que sairia pra internet. Devolve um contador de chamadas por API. */
export async function mockApis(ctx: BrowserContext | Page, opts: MockOpts = {}): Promise<Chamadas> {
  const calls: Chamadas = {};
  const count = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };
  const falha = new Set(opts.falha ?? []);
  const espera = (k: Franquia) => sleep(opts.atraso?.[k] ?? 0);
  const jojo = fixture<Record<string, unknown[]>>('jojo.json');
  const bakugan = fixture<unknown[]>('bakugan.json');

  await ctx.route('**/*', async route => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      if (u.pathname.endsWith('/sujimon/list.json')) {
        count('sujimon');
        const s = opts.sujimon ?? 'fixture';
        await espera('sujimon');
        if (s === 'ausente') return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
        return json(route, s === 'fixture' ? fixture('sujimon-list.json') : s);
      }
      if (/\/sujimon\/\d+\.webp$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      // Final Fantasy: a lista é um arquivo do próprio site (public/ff/list.json, milhares de monstros); aqui vira a fixture
      if (u.pathname.endsWith('/ff/list.json')) {
        count('ff'); await espera('ff');
        return falha.has('ff') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('ff-list.json'));
      }
      if (u.pathname.endsWith('/zelda/list.json')) {
        count('zelda'); await espera('zelda');
        return falha.has('zelda') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('zelda-list.json'));
      }
      if (u.pathname.endsWith('/minecraft/list.json')) {
        count('minecraft'); await espera('minecraft');
        return falha.has('minecraft') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('minecraft-list.json'));
      }
      if (u.pathname.endsWith('/brainrot/list.json')) {
        count('brainrot'); await espera('brainrot');
        return falha.has('brainrot') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('brainrot-list.json'));
      }
      if (u.pathname.endsWith('/kamenrider/list.json')) {
        count('kamenrider'); await espera('kamenrider');
        return falha.has('kamenrider') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('kamenrider-list.json'));
      }
      if (u.pathname.endsWith('/mario/list.json')) {
        count('mario'); await espera('mario');
        return falha.has('mario') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('mario-list.json'));
      }
      if (u.pathname.endsWith('/dk/list.json')) {
        count('dk'); await espera('dk');
        return falha.has('dk') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('dk-list.json'));
      }
      if (u.pathname.endsWith('/megaman/list.json')) {
        count('megaman'); await espera('megaman');
        return falha.has('megaman') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('megaman-list.json'));
      }
      if (u.pathname.endsWith('/marvel/list.json')) {
        count('marvel'); await espera('marvel');
        return falha.has('marvel') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('marvel-list.json'));
      }
      if (u.pathname.endsWith('/dc/list.json')) {
        count('dc'); await espera('dc');
        return falha.has('dc') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('dc-list.json'));
      }
      // Base do planejamento do Set 1 (classes, grupo base, linhas): a fixture catalogo-set1-base.json, ou 404
      if (u.pathname.endsWith('/catalogo/set1-base.json')) {
        count('set1-base');
        const nome = 'catalogo-set1-base.json';
        return !opts.semBase && fs.existsSync(new URL(nome, FIX)) ? json(route, { ...fixture<Record<string, unknown>>(nome), ...opts.baseExtra }) : route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      }
      // Catálogo do Set 1: public/catalogo/<chave>.json vira a fixture catalogo-<chave>.json; sem fixture, 404
      const cat = u.pathname.match(/\/catalogo\/([\w-]+)\.json$/);
      if (cat) {
        count('catalogo');
        const proprio = `adivinha-catalogo-${cat[1]}.json`;
        const nome = opts.adivinha && fs.existsSync(new URL(proprio, FIX)) ? proprio : `catalogo-${cat[1]}.json`;
        return fs.existsSync(new URL(nome, FIX)) ? json(route, fixture(nome)) : route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      }
      // Emojis do Adivinha: public/adivinha/emoji/<chave>.json vira a fixture adivinha-emoji-<chave>.json; sem fixture, 404
      const emo = u.pathname.match(/\/adivinha\/emoji\/([\w-]+)\.json$/);
      if (emo) {
        count('emoji');
        const nome = `adivinha-emoji-${emo[1]}.json`;
        return fs.existsSync(new URL(nome, FIX)) ? json(route, fixture(nome)) : route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      }
      // Skins do Imagem: só com `skins`, pra os outros testes seguirem com a arte padrão
      const sk = u.pathname.match(/\/adivinha\/skins\/([\w-]+)\.json$/);
      if (sk) {
        count('skins');
        const nome = `adivinha-skins-${sk[1]}.json`;
        return opts.skins && fs.existsSync(new URL(nome, FIX)) ? json(route, fixture(nome)) : route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      }
      return route.continue();
    }
    if (u.hostname === 'pokeapi.co') {
      // Megas e formas regionais: só com pokemonFormas (os outros testes contam com os 40 da fixture de espécies)
      if (u.pathname === '/api/v2/pokemon') {
        count('pokemon-formas');
        if (falha.has('pokemon')) return route.fulfill({ status: 500, body: 'erro' });
        return json(route, opts.pokemonFormas ? fixture('pokemon-forms.json') : { count: 0, results: [] });
      }
      count('pokemon'); await espera('pokemon');
      return falha.has('pokemon') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('pokemon-species.json'));
    }
    if (u.hostname === 'digi-api.com' && u.pathname.startsWith('/api/v1/digimon')) {
      const id = u.pathname.match(/\/digimon\/(\d+)$/)?.[1];
      if (id) { count('digimon-detalhe'); return json(route, fixture(`digimon-detail-${id}.json`)); }
      count('digimon'); await espera('digimon');
      if (falha.has('digimon')) return route.fulfill({ status: 500, body: 'erro' });
      return json(route, fixture(`digimon-page${u.searchParams.get('page') === '1' ? 1 : 0}.json`));
    }
    if (u.hostname === 'jojowiki.com' && u.pathname === '/api.php') {
      count('jojo'); await espera('jojo');
      if (falha.has('jojo')) return route.fulfill({ status: 500, body: 'erro' });
      const cat = (u.searchParams.get('gcmtitle') ?? '').replace(/^Category:/, '');
      const pages = jojo[cat] ?? [{ batchcomplete: '', query: { pages: {} } }];
      return json(route, pages[u.searchParams.get('gcmcontinue') ? 1 : 0]);
    }
    if (u.hostname === 'db.ygoprodeck.com') {
      count('ygo'); await espera('ygo');
      return falha.has('ygo') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('ygo-cardinfo.json'));
    }
    if (u.hostname === 'bakugan.fandom.com' && u.pathname === '/api.php') {
      count('bakugan'); await espera('bakugan');
      if (falha.has('bakugan')) return route.fulfill({ status: 500, body: 'erro' });
      return json(route, bakugan[u.searchParams.get('geicontinue') ? 1 : 0]);
    }
    if (u.hostname === 'ddragon.leagueoflegends.com') {
      // duas chamadas: a lista de versões (é ela que falha) e os campeões da versão mais nova
      if (u.pathname === '/api/versions.json') {
        count('lol'); await espera('lol');
        return falha.has('lol') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('lol-versions.json'));
      }
      if (u.pathname.endsWith('/data/en_US/champion.json')) { count('lol-campeoes'); return json(route, fixture('lol-champions.json')); }
    }
    if (u.hostname === 'overfast-api.tekrop.fr' && u.pathname === '/heroes') {
      count('overwatch'); await espera('overwatch');
      return falha.has('overwatch') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('overwatch-heroes.json'));
    }
    if (u.hostname === 'api.deadlock-api.com' && u.pathname === '/v1/assets/heroes') {
      count('deadlock'); await espera('deadlock');
      return falha.has('deadlock') ? route.fulfill({ status: 500, body: 'erro' }) : json(route, fixture('deadlock-heroes.json'));
    }
    if (RENDER_HOSTS.includes(u.hostname) && u.pathname === '/api.php') {
      count('renders');
      if (opts.semRenders) return route.fulfill({ status: 500, body: 'erro' });
      const body = rendersResponse(u, fixture<RendersFixture>('wiki-renders.json'));
      if (body !== undefined) return json(route, body);
    }
    if (u.hostname === 'yakuza.fandom.com' && u.pathname === '/api.php' && opts.sujimonWiki) {
      count('sujidex');
      const body = sujidexResponse(u, fixture<SujidexFixture>('sujidex.json'));
      if (body !== undefined) return json(route, body);
    }
    if (u.hostname === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    // a splash do CommunityDragon (LoL) não tem extensão: /latest/champion/{key}/splash-art/centered
    const cdragon = u.hostname === 'cdn.communitydragon.org';
    if (req.resourceType() === 'image' || cdragon || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(u.pathname)) {
      count('imagem');
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    }
    count('bloqueado');
    return route.abort();
  });
  return calls;
}

/** Troca Math.random por um gerador com semente (mulberry32). window.__reseed(n) recomeça a sequência. */
export async function seedRandom(ctx: BrowserContext | Page, seed = 42) {
  await ctx.addInitScript((s: number) => {
    let a = s >>> 0;
    const w = window as unknown as { __reseed: (n: number) => void };
    w.__reseed = (n: number) => { a = n >>> 0; };
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
}

/** Preenche o localStorage antes de a página carregar (só na primeira carga de cada página). */
export async function presetStorage(ctx: BrowserContext | Page, data: Record<string, unknown>) {
  await ctx.addInitScript((d: Record<string, string>) => {
    if (sessionStorage.getItem('__preset')) return;
    sessionStorage.setItem('__preset', '1');
    for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v);
  }, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])));
}

export async function prepare(page: Page, opts: MockOpts & { seed?: number; storage?: Record<string, unknown> } = {}) {
  const calls = await mockApis(page, opts);
  await seedRandom(page, opts.seed ?? 42);
  if (opts.storage) await presetStorage(page, opts.storage);
  return calls;
}

export const statusEsperado = (sem: Franquia[] = [], extra: Partial<Record<Franquia, string | number>> = {}) =>
  (Object.keys(LABEL) as Franquia[]).filter(k => !sem.includes(k)).map(k => `${LABEL[k]}: ${extra[k] ?? CONTAGEM[k]}`).join(' · ');

/** Abre o site e espera todas as franquias terminarem de carregar. */
export async function abrir(page: Page, path = './') {
  await page.goto(path);
  await expect(page.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
}

export async function aba(page: Page, nome: 'Duelo' | 'Trio' | 'Quarteto' | 'Campeonato' | 'Ranking' | 'Placar' | 'Personalizar' | 'Catálogo' | 'Autobatalha' | 'Adivinha' | 'Paleta' | 'Bolinhas' | 'Futebol' | 'Online') {
  await page.locator('nav button', { hasText: nome }).click();
}

export const nomes = async (page: Page, sel: string) => (await page.locator(`${sel} .card .name`).allTextContents()).map(s => s.trim());
export const franquias = async (page: Page, sel: string) => page.locator(`${sel} .card`).evaluateAll(els => els.map(e => (e as HTMLElement).dataset.fr ?? ''));

export async function lerStorage<T = unknown>(page: Page, key: string): Promise<T | null> {
  return page.evaluate(k => { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); }, key) as Promise<T | null>;
}

export interface Stats { w: Record<string, number>; n: Record<string, number>; hist: string[]; best: { name: string; fr: string; streak: number } | null }

/**
 * A lista de Pokémon das fixtures só tem a geração I: aqui ela vem com dez espécies das gerações I a III (e o catálogo
 * delas, real). Chame depois de mockApis (a rota registrada por último vale primeiro).
 */
export async function pokemonDeVariasGeracoes(alvo: Page | BrowserContext) {
  const ESPECIES: [string, number][] = [['bulbasaur', 1], ['charmander', 4], ['squirtle', 7], ['pikachu', 25], ['chikorita', 152], ['cyndaquil', 155], ['totodile', 158], ['togepi', 175], ['treecko', 252], ['torchic', 255]];
  const real = JSON.parse(fs.readFileSync(new URL('../public/catalogo/pokemon.json', import.meta.url), 'utf8')) as { campos: unknown; itens: Record<string, unknown> };
  const nomes = ESPECIES.map(([n]) => n[0]!.toUpperCase() + n.slice(1));
  const corpo = (b: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(b), headers: { 'access-control-allow-origin': '*' } });
  await alvo.route(u => u.hostname === 'pokeapi.co' && u.pathname.startsWith('/api/v2/pokemon-species'), r =>
    r.fulfill(corpo({ count: ESPECIES.length, next: null, previous: null, results: ESPECIES.map(([name, id]) => ({ name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` })) })));
  await alvo.route(u => u.pathname.endsWith('/catalogo/pokemon.json'), r =>
    r.fulfill(corpo({ ...real, itens: Object.fromEntries(nomes.map(n => [n, real.itens[n]])) })));
}
