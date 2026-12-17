// Paletas pré-calculadas do modo Paleta: public/paleta/<chave>.json e public/paleta/index.json.
//
// O modo Paleta compara as cores que o jogador monta com as cores reais do personagem. No navegador, ler os pixels de
// uma imagem de outro site (canvas getImageData) só funciona se o servidor dela manda CORS. Medido em 17/12/2026
// (Chromium, página na origem do site publicado): deixam Pokémon, Digimon, LoL, Zelda, Minecraft e as imagens da
// Fandom (Bakugan, Kamen Rider, render do Overwatch); SMT, Persona, Sujimon e as personalizadas são do próprio site.
// Não deixam: JoJo (static.jojowiki.com), Yu-Gi-Oh! (images.ygoprodeck.com), Final Fantasy (images.moogleapi.com),
// Brainrot (static.animalbrainrot.com) e os renders da Deadlock Wiki (CORS só pra deadlock.wiki). Pra essas, este
// script baixa cada imagem, tira o resumo das cores (o mesmo código do site, src/paleta/extrair.ts) e grava o
// arquivo; o site usa o arquivo e, sem ele, lê a imagem na hora.
//
// Uso (na pasta do repositório):
//   node paleta.mjs                 -> as franquias sem CORS (jojo ygo ff brainrot deadlock)
//   node paleta.mjs jojo deadlock   -> só essas
//   node paleta.mjs --de-novo ygo   -> recalcula tudo, sem aproveitar o que já está no arquivo
//   git add public/paleta
//
// A lista de cada franquia sai do próprio código do site (src/sources, carregado pelo Vite), então os nomes e as
// imagens são os mesmos que o site usa. Rodar de novo só baixa o que mudou: cada linha guarda um hash do endereço da
// imagem ("hash|rrggbb:peso,..."; peso em milésimos da área), e a linha cujo endereço mudou é refeita. O site também
// confere o hash: paleta de outra imagem não vale.

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createServer } from 'vite';

const PADRAO = ['jojo', 'ygo', 'ff', 'brainrot', 'deadlock'];
const DIR = 'public/paleta';
const UA = 'Mozilla/5.0 (compatible; paleta.mjs; script pessoal do site Quem Voce Prefere)';
const PARALELO = 4;
const PAUSA_MS = 150;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const args = process.argv.slice(2);
const deNovo = args.includes('--de-novo');
const chaves = args.filter(a => !a.startsWith('--'));
const alvo = chaves.length ? chaves : PADRAO;

// as listas locais do site (ff/list.json, brainrot/list.json...) são pedidas com endereço relativo: vêm de public/
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (!/^[a-z]+:/i.test(u)) return new Response(await fs.readFile(path.join('public', u)), { headers: { 'content-type': 'application/json' } });
  return fetchReal(url, { ...opts, headers: { 'User-Agent': UA, ...opts?.headers } });
};

async function baixar(url) {
  let ultimo = '';
  for (let t = 1; t <= 3; t++) {
    try {
      const r = await fetchReal(url, { headers: { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/png,image/*;q=0.8' } });
      if (r.ok && /^image\//.test(r.headers.get('content-type') ?? '')) return Buffer.from(await r.arrayBuffer());
      ultimo = `${r.status} ${r.headers.get('content-type')}`;
      if (r.status === 404) break;
    } catch (e) {
      ultimo = String(e);
    }
    await sleep(1000 * t * t);
  }
  throw new Error(ultimo);
}

const vite = await createServer({
  configFile: false, logLevel: 'error', appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { SOURCES } = await vite.ssrLoadModule('/src/sources/index.ts');
  const { resumir, tamanhoAmostra, codificar, decodificar } = await vite.ssrLoadModule('/src/paleta/extrair.ts');
  const { hashTexto } = await vite.ssrLoadModule('/src/paleta/cor.ts');
  await fs.mkdir(DIR, { recursive: true });

  async function resumoDe(url) {
    const buf = await baixar(url);
    const meta = await sharp(buf).metadata();
    const { w, h } = tamanhoAmostra(meta.width ?? 1, meta.height ?? 1);
    const data = await sharp(buf).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
    return resumir({ data, w, h }).resumo;
  }

  for (const k of alvo) {
    const src = SOURCES.find(s => s.key === k);
    if (!src) { console.warn(`! franquia desconhecida: ${k}`); continue; }
    const lista = (src.initial ?? (await src.load())).filter(it => it.img);
    const arq = path.join(DIR, `${k}.json`);
    const antes = deNovo ? {} : await fs.readFile(arq, 'utf8').then(t => JSON.parse(t).itens ?? {}, () => ({}));
    const itens = {}, falhas = [];
    const falta = [];
    for (const it of lista) {
      const hash = hashTexto(it.img);
      const velho = antes[it.name] && decodificar(antes[it.name]);
      if (velho && velho.hash === hash) itens[it.name] = antes[it.name];
      else falta.push({ it, hash });
    }
    console.log(`${k}: ${lista.length} personagens, ${falta.length} pra baixar`);
    let feitos = 0, i = 0;
    await Promise.all(Array.from({ length: Math.min(PARALELO, falta.length) }, async () => {
      while (i < falta.length) {
        const { it, hash } = falta[i++];
        try {
          const resumo = await resumoDe(it.img);
          if (resumo.length) itens[it.name] = codificar(hash, resumo);
          else falhas.push(`${it.name} (nada na frente do fundo)`);
        } catch (e) {
          falhas.push(`${it.name} (${String(e.message ?? e).slice(0, 60)})`);
        }
        if (++feitos % 200 === 0) console.log(`  ${feitos}/${falta.length}`);
        await sleep(PAUSA_MS);
      }
    }));
    const nomes = Object.keys(itens).sort();
    await fs.writeFile(arq, '{"v":1,"itens":{\n' + nomes.map(n => JSON.stringify(n) + ':' + JSON.stringify(itens[n])).join(',\n') + '\n}}\n');
    console.log(`  gravado ${arq}: ${nomes.length} de ${lista.length}`);
    if (falhas.length) console.warn(`  ! ${falhas.length} sem paleta: ${falhas.slice(0, 12).join('; ')}${falhas.length > 12 ? '...' : ''}`);
  }

  // índice: quais franquias têm arquivo (o site só pede o arquivo dessas)
  const frs = (await fs.readdir(DIR)).filter(f => f.endsWith('.json') && f !== 'index.json').map(f => f.slice(0, -5)).sort();
  await fs.writeFile(path.join(DIR, 'index.json'), JSON.stringify({ v: 1, frs }) + '\n');
  console.log(`índice: ${frs.join(', ')}`);
} finally {
  await vite.close();
}
