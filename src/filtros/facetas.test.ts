import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCatalogo, type Catalogo } from '../catalog/model';
import { SOURCES } from '../sources';
import {
  alternarValor, comFaceta, DEF_FACETAS, facetasDe, filtrarLista, ligadoNoFiltro, limparFiltros, passa, temFacetas, textoFiltros,
  type Filtros,
} from './facetas';

afterEach(() => { vi.unstubAllGlobals(); });

const cat = (itens: Record<string, Record<string, unknown>>): Catalogo =>
  parseCatalogo({ campos: [{ id: 'geracao' }, { id: 'tipo' }, { id: 'parte' }, { id: 'ano' }, { id: 'nivel' }], itens }) as Catalogo;

const POKE = cat({
  Bulbasaur: { geracao: 'I', tipo: ['Grass', 'Poison'] },
  Charmander: { geracao: 'I', tipo: 'Fire' },
  Chikorita: { geracao: 'II', tipo: 'Grass' },
  Treecko: { geracao: 'III', tipo: 'Grass' },
  Mew: { geracao: 'I', tipo: 'Psychic' },
  SemNada: {},
});
const lista = (...nomes: string[]) => nomes.map(name => ({ name, img: `img/${name}.png` }));

describe('facetasDe', () => {
  it('valores na ordem da definição, com rótulo e quantos têm cada um', () => {
    const [ger, tipo] = facetasDe('pokemon', POKE);
    expect(ger).toEqual({
      id: 'geracao', campo: 'geracao', rotulo: 'Gerações',
      valores: [{ id: 'I', rotulo: 'I', n: 3 }, { id: 'II', rotulo: 'II', n: 1 }, { id: 'III', rotulo: 'III', n: 1 }],
    });
    // tipos na ordem dos jogos, com o nome em português; campo de lista conta pra cada valor
    expect(tipo!.valores).toEqual([
      { id: 'Fire', rotulo: 'Fogo', n: 1 }, { id: 'Grass', rotulo: 'Planta', n: 3 }, { id: 'Poison', rotulo: 'Venenoso', n: 1 },
      { id: 'Psychic', rotulo: 'Psíquico', n: 1 },
    ]);
  });

  it('sem catálogo, sem definição ou com menos de 2 valores: nada', () => {
    expect(facetasDe('pokemon', null)).toEqual([]);
    expect(facetasDe('pokemon', undefined)).toEqual([]);
    expect(facetasDe('custom-123', POKE)).toEqual([]);
    expect(facetasDe('pokemon', cat({ A: { geracao: 'I', tipo: 'Fire' }, B: { geracao: 'I', tipo: 'Water' } })).map(f => f.id)).toEqual(['tipo']);
    expect(temFacetas('pokemon')).toBe(true);
    expect(temFacetas('sujimon')).toBe(false);
    expect(temFacetas('custom-123')).toBe(false);
  });

  it('valor fora da ordem vai pro fim, em ordem alfabética; `ignorar` não vira opção', () => {
    const c = cat({ A: { parte: 'Part 4' }, B: { parte: ['Part 3', 'The Book'] }, C: { parte: 'Zeta' }, D: { parte: 'Alfa' }, E: { parte: 'Light Novel' } });
    expect(facetasDe('jojo', c)[0]!.valores.map(v => [v.id, v.rotulo])).toEqual([['Part 3', 'Parte 3'], ['Part 4', 'Parte 4'], ['Alfa', 'Alfa'], ['Zeta', 'Zeta']]);
  });

  it('grupo: o ano de estreia do Digimon vira faixa de anos, no filtro e na contagem', () => {
    const c = cat({ A: { ano: 1997 }, B: { ano: 1999 }, C: { ano: 2003 }, D: { ano: 2004 }, E: { ano: 2005 }, F: { ano: 2024 }, G: { ano: 'x' }, H: { nivel: 'Child' } });
    const epoca = facetasDe('digimon', c).find(f => f.id === 'epoca')!;
    expect(epoca.valores).toEqual([
      { id: '1997–1999', rotulo: '1997–1999', n: 2 }, { id: '2000–2004', rotulo: '2000–2004', n: 2 },
      { id: '2005–2009', rotulo: '2005–2009', n: 1 }, { id: '2020 em diante', rotulo: '2020 em diante', n: 1 },
    ]);
    const f: Filtros = { digimon: { epoca: ['2000–2004'] } };
    expect(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].filter(n => passa('digimon', n, f, c))).toEqual(['C', 'D']);
  });
});

describe('passa e filtrarLista', () => {
  const f: Filtros = { pokemon: { geracao: ['I', 'III'] } };

  it('entra quem tem um dos valores ligados; sem o campo ou fora do catálogo, fica de fora', () => {
    expect(passa('pokemon', 'Bulbasaur', f, POKE)).toBe(true);
    expect(passa('pokemon', 'Treecko', f, POKE)).toBe(true);
    expect(passa('pokemon', 'Chikorita', f, POKE)).toBe(false);
    expect(passa('pokemon', 'SemNada', f, POKE)).toBe(false);
    expect(passa('pokemon', 'Agumon', f, POKE)).toBe(false);
  });

  it('campo de lista: basta um; várias facetas: precisa passar em todas', () => {
    const g: Filtros = { pokemon: { tipo: ['Poison'] } };
    expect(passa('pokemon', 'Bulbasaur', g, POKE)).toBe(true);
    expect(passa('pokemon', 'Chikorita', g, POKE)).toBe(false);
    const h: Filtros = { pokemon: { geracao: ['I'], tipo: ['Grass'] } };
    expect(['Bulbasaur', 'Charmander', 'Chikorita', 'Treecko', 'Mew'].filter(n => passa('pokemon', n, h, POKE))).toEqual(['Bulbasaur']);
  });

  it('sem filtro da franquia, sem catálogo, faceta desconhecida ou lista vazia: entra', () => {
    expect(passa('pokemon', 'Chikorita', null, POKE)).toBe(true);
    expect(passa('pokemon', 'Chikorita', { jojo: { parte: ['Part 4'] } }, POKE)).toBe(true);
    expect(passa('pokemon', 'Chikorita', f, null)).toBe(true);
    expect(passa('pokemon', 'Chikorita', { pokemon: { cor: ['Red'] } }, POKE)).toBe(true);
    expect(passa('pokemon', 'Chikorita', { pokemon: { geracao: [] } }, POKE)).toBe(true);
  });

  it('filtrarLista: só quem passa, sempre numa lista nova', () => {
    const l = lista('Bulbasaur', 'Chikorita', 'Treecko', 'Agumon');
    expect(filtrarLista('pokemon', l, f, POKE).map(x => x.name)).toEqual(['Bulbasaur', 'Treecko']);
    const igual = filtrarLista('pokemon', l, null, POKE);
    expect(igual).toEqual(l);
    expect(igual).not.toBe(l);
    expect(filtrarLista('pokemon', l, f, null).map(x => x.name)).toEqual(['Bulbasaur', 'Chikorita', 'Treecko', 'Agumon']);
  });
});

describe('limparFiltros', () => {
  it('só franquias e facetas conhecidas, textos curtos, sem repetir e sem lista vazia', () => {
    expect(limparFiltros({
      pokemon: { geracao: ['I', 'I', 3, '', 'x'.repeat(121), 'II'], cor: ['Red'], tipo: [] },
      jojo: { parte: 'Part 4' },
      inventada: { x: ['1'] },
      zelda: { jogo: ['Ocarina of Time'] },
    })).toEqual({ pokemon: { geracao: ['I', 'II'] }, zelda: { jogo: ['Ocarina of Time'] } });
  });

  it('lixo vira vazio; `frs` limita às franquias escolhidas', () => {
    for (const x of [null, undefined, 3, 'a', [], [{ pokemon: {} }]]) expect(limparFiltros(x)).toEqual({});
    expect(limparFiltros({ pokemon: [] })).toEqual({});
    const f = { pokemon: { geracao: ['I'] }, ff: { jogo: ['FF VII'] } };
    expect(limparFiltros(f, ['ff'])).toEqual({ ff: { jogo: ['FF VII'] } });
    expect(limparFiltros({ pokemon: { geracao: Array.from({ length: 400 }, (_, i) => String(i)) } }).pokemon!.geracao).toHaveLength(300);
  });
});

describe('alternarValor, comFaceta e ligadoNoFiltro', () => {
  const ger = facetasDe('pokemon', POKE)[0]!;

  it('com tudo ligado, desliga o valor; o último ligado não desliga', () => {
    let f = alternarValor({}, 'pokemon', ger, 'II');
    expect(f).toEqual({ pokemon: { geracao: ['I', 'III'] } });
    f = alternarValor(f, 'pokemon', ger, 'I');
    expect(f).toEqual({ pokemon: { geracao: ['III'] } });
    expect(alternarValor(f, 'pokemon', ger, 'III')).toEqual(f);
    expect(ligadoNoFiltro(f, 'pokemon', 'geracao', 'III')).toBe(true);
    expect(ligadoNoFiltro(f, 'pokemon', 'geracao', 'I')).toBe(false);
  });

  it('religar na ordem da faceta; todos ligados = a faceta e a franquia saem do filtro', () => {
    let f: Filtros = { pokemon: { geracao: ['III'] }, ff: { jogo: ['FF X'] } };
    f = alternarValor(f, 'pokemon', ger, 'I');
    expect(f.pokemon).toEqual({ geracao: ['I', 'III'] });
    f = alternarValor(f, 'pokemon', ger, 'II');
    expect(f).toEqual({ ff: { jogo: ['FF X'] } });
    expect(ligadoNoFiltro(f, 'pokemon', 'geracao', 'II')).toBe(true);
    expect(ligadoNoFiltro(null, 'pokemon', 'geracao', 'II')).toBe(true);
  });

  it('valor que a faceta não tem: nada muda; a entrada não é alterada', () => {
    const f: Filtros = { pokemon: { geracao: ['I'] } };
    expect(alternarValor(f, 'pokemon', ger, 'IX')).toBe(f);
    alternarValor(f, 'pokemon', ger, 'II');
    expect(f).toEqual({ pokemon: { geracao: ['I'] } });
  });

  it('comFaceta troca os valores; null ou vazio tira a faceta', () => {
    const f = comFaceta({}, 'pokemon', 'tipo', ['Fire']);
    expect(f).toEqual({ pokemon: { tipo: ['Fire'] } });
    expect(comFaceta(f, 'pokemon', 'geracao', ['I'])).toEqual({ pokemon: { tipo: ['Fire'], geracao: ['I'] } });
    expect(comFaceta(f, 'pokemon', 'tipo', null)).toEqual({});
    expect(comFaceta(f, 'pokemon', 'tipo', [])).toEqual({});
  });
});

describe('textoFiltros', () => {
  it('rótulo no singular com um valor, no plural com vários; o nome da parte já diz o que é', () => {
    const fac = facetasDe('pokemon', POKE);
    expect(textoFiltros('pokemon', { pokemon: { geracao: ['I'] } }, fac)).toBe('geração I');
    expect(textoFiltros('pokemon', { pokemon: { geracao: ['III', 'I'] } }, fac)).toBe('gerações I e III');
    expect(textoFiltros('pokemon', { pokemon: { geracao: ['I', 'II', 'III'], tipo: ['Grass'] } }, fac)).toBe('gerações I, II e III; tipo Planta');
    const jojo = facetasDe('jojo', cat({ A: { parte: 'Part 4' }, B: { parte: 'Part 5' } }));
    expect(textoFiltros('jojo', { jojo: { parte: ['Part 4', 'Part 5'] } }, jojo)).toBe('Parte 4 e Parte 5');
    // valor que não começa com "Parte" não faz repetir a palavra ("partes Parte 4 e Kishibe Rohan")
    expect(textoFiltros('jojo', { jojo: { parte: ['Part 4', 'Thus Spoke Kishibe Rohan'] } }, facetasDe('jojo', cat({ A: { parte: 'Part 4' }, B: { parte: 'Part 5' }, C: { parte: 'Thus Spoke Kishibe Rohan' } })))).toBe('Parte 4 e Kishibe Rohan');
    expect(textoFiltros('pokemon', null, fac)).toBe('');
    expect(textoFiltros('pokemon', { ff: { jogo: ['FF X'] } }, fac)).toBe('');
  });
});

// ---------- dados reais (public/catalogo) ----------

const real = (fr: string) => parseCatalogo(JSON.parse(fs.readFileSync(new URL(`../../public/catalogo/${fr}.json`, import.meta.url), 'utf8'))) as Catalogo;

/** Franquias com lista salva no repositório: carrega com a própria fonte, lendo o arquivo de public/. */
const LOCAIS = ['smt', 'persona', 'ff', 'zelda', 'brainrot', 'minecraft', 'kamenrider', 'mario', 'dk', 'megaman', 'marvel', 'dc'];
async function listaDoSite(fr: string): Promise<string[]> {
  vi.stubGlobal('fetch', (u: string) => Promise.resolve(new Response(fs.readFileSync(new URL(`../../public/${u}`, import.meta.url)))));
  const s = SOURCES.find(x => x.key === fr)!;
  return (await s.load()).map(x => x.name);
}

/**
 * Cobertura mínima (fração dos personagens com valor na faceta). As listas que vêm de API em tempo real (Pokémon,
 * Digimon, JoJo, Yu-Gi-Oh!, Bakugan, LoL, Overwatch, Deadlock) são medidas sobre o catálogo, que é gerado a partir da
 * mesma lista; as outras, sobre a lista do site. Medido em dezembro de 2026 contra as listas reais: tudo 98% ou mais,
 * menos o estágio do Digimon (90%: a Digi-API não tem o nível de uns 140).
 */
const MINIMO: Record<string, number> = { 'digimon.nivel': 0.88 };

/** Primeiros valores esperados de cada faceta (confere a ordem de lançamento ou a natural). */
const COMECO: Record<string, string[]> = {
  'pokemon.geracao': ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'],
  'pokemon.tipo': ['Normal', 'Fire', 'Water', 'Grass'],
  'digimon.nivel': ['Baby I', 'Baby II', 'Child', 'Adult', 'Perfect', 'Ultimate'],
  'digimon.epoca': ['1997–1999', '2000–2004', '2005–2009', '2010–2014', '2015–2019', '2020 em diante'],
  'smt.jogo': ['Persona 4', 'Persona 5', 'SMT V'],
  'persona.jogo': ['Persona 3', 'Persona 4', 'Persona 5'],
  'persona.arcana': ['Fool', 'Magician', 'Priestess'],
  'jojo.parte': ['Part 3', 'Part 4', 'Part 5', 'Part 6', 'Part 7', 'Part 8', 'Part 9', 'Thus Spoke Kishibe Rohan'],
  'ygo.carta': ['Normal', 'Effect', 'Ritual', 'Fusion', 'Synchro', 'Xyz', 'Pendulum', 'Link'],
  'ygo.atributo': ['LIGHT', 'DARK', 'WATER', 'FIRE', 'EARTH', 'WIND', 'DIVINE'],
  'bakugan.serie': ['Battle Brawlers', 'New Vestroia'],
  'lol.regiao': ['Águas de Sentina', 'Bandópolis', 'Demacia'],
  'overwatch.funcao': ['Tanque', 'Dano', 'Suporte'],
  'ff.jogo': ['FF I', 'FF II', 'FF III', 'FF IV', 'FF V', 'FF VI', 'FF VII', 'FF VIII', 'FF IX', 'FF X'],
  'ff.categoria': ['Inimigo', 'Chefe'],
  'zelda.jogo': ['The Legend of Zelda', 'The Adventure of Link', 'A Link to the Past', "Link's Awakening", 'Ocarina of Time'],
  'minecraft.comportamento': ['Passivo', 'Neutro', 'Hostil'],
  'kamenrider.era': ['Showa', 'Heisei', 'Reiwa'],
  'kamenrider.serie': ['Kamen Rider (1971)', 'Kamen Rider V3', 'Kamen Rider X'],
  'mario.serie': ['Arcade', 'Super Mario Bros.', 'Super Mario Bros. 2', 'Super Mario Bros. 3'],
  'mario.tipo': ['Jogável', 'Aliado', 'Coadjuvante', 'Inimigo', 'Chefe'],
  'dk.serie': ['Arcade e Game & Watch', 'Donkey Kong (Game Boy)', 'Donkey Kong Country'],
  'dk.tipo': ['Jogável', 'Aliado', 'Coadjuvante', 'Inimigo', 'Chefe'],
  'megaman.serie': ['Clássica', 'X'],
  'megaman.jogo': ['Mega Man (1987)', 'Mega Man 2', 'Mega Man 3', "Mega Man: Dr. Wily's Revenge (GB)", 'Mega Man 4'],
  'megaman.criador': ['Dr. Light', 'Dr. Wily', 'Dr. Cossack'],
  'marvel.lado': ['Herói', 'Anti-herói', 'Vilão'],
  'marvel.equipe': ['Vingadores', 'X-Men', 'Quarteto Fantástico'],
  'marvel.decada': ['Anos 1930', 'Anos 1940', 'Anos 1950', 'Anos 1960'],
  'dc.lado': ['Herói', 'Anti-herói', 'Vilão'],
  'dc.equipe': ['Liga da Justiça', 'Sociedade da Justiça', 'Novos Titãs'],
  'dc.decada': ['Anos 1930', 'Anos 1940', 'Anos 1950', 'Anos 1960'],
};
/** Últimos valores esperados. */
const FIM: Record<string, string[]> = {
  'ff.jogo': ['FF XV', 'FF XVI'],
  'zelda.jogo': ['Tears of the Kingdom', 'Echoes of Wisdom', 'Age of Imprisonment'],
  'lol.regiao': ['Zaun', 'Sem região'],
  'kamenrider.serie': ['Kamen Rider Gavv', 'Kamen Rider Zeztz'],
  'mario.serie': ['Super Mario Odyssey', 'Super Mario Bros. Wonder', 'Outros'],
  'dk.serie': ['Donkey Kong Country: Tropical Freeze', 'Donkey Kong Bananza', 'Outros'],
  'megaman.jogo': ['Mega Man X7', 'Mega Man X: Command Mission', 'Mega Man X8'],
  'megaman.criador': ['Desconhecido'],
  'marvel.equipe': ['Hidra', 'I.M.A.', 'Outra ou nenhuma'],
  'dc.equipe': ['Tropa Sinestro', 'Lanternas Vermelhos', 'Outra ou nenhuma'],
};

describe('facetas de cada franquia, com os catálogos reais', () => {
  it('toda franquia embutida tem faceta, menos o Sujimon; nenhuma definição sobra', () => {
    const chaves = SOURCES.map(s => s.key);
    expect(Object.keys(DEF_FACETAS).sort()).toEqual(chaves.filter(k => k !== 'sujimon').sort());
    for (const [fr, defs] of Object.entries(DEF_FACETAS)) {
      expect(new Set(defs.map(d => d.id)).size, fr).toBe(defs.length);
      const campos = real(fr).campos.map(c => c.id);
      for (const d of defs) expect(campos, `${fr}.${d.id}`).toContain(d.campo);
    }
  });

  for (const [fr, defs] of Object.entries(DEF_FACETAS)) {
    it(`${fr}: pelo menos 2 valores, na ordem esperada, e cobertura`, async () => {
      const c = real(fr);
      const facetas = facetasDe(fr, c);
      expect(facetas.map(f => f.id)).toEqual(defs.map(d => d.id));
      const nomes = LOCAIS.includes(fr) ? await listaDoSite(fr) : [...c.itens.keys()];
      expect(nomes.length).toBeGreaterThan(20);
      for (const d of defs) {
        const chave = `${fr}.${d.id}`;
        const fa = facetas.find(f => f.id === d.id)!;
        const ids = fa.valores.map(v => v.id);
        expect(ids.length, chave).toBeGreaterThanOrEqual(2);
        expect(ids.length, `${chave}: valores demais pra chips`).toBeLessThanOrEqual(50);
        // com `ordem`, todo valor do catálogo está nela (nada cai no fim em ordem alfabética) e na mesma sequência;
        // sem `ordem`, alfabética
        if (d.ordem) {
          expect(ids.filter(v => !d.ordem!.includes(v)), `${chave}: valores fora da ordem`).toEqual([]);
          expect(ids, chave).toEqual(d.ordem.filter(v => ids.includes(v)));
        } else {
          expect(ids, chave).toEqual([...ids].sort((a, b) => a.localeCompare(b, 'pt-BR')));
        }
        if (COMECO[chave]) expect(ids.slice(0, COMECO[chave].length), chave).toEqual(COMECO[chave]);
        if (FIM[chave]) expect(ids.slice(-FIM[chave].length), chave).toEqual(FIM[chave]);
        expect(fa.valores.every(v => v.n > 0 && v.rotulo.length > 0), chave).toBe(true);
        // cobertura: quem passa com todos os valores ligados de propósito (sem o campo, fica de fora)
        const f: Filtros = { [fr]: { [d.id]: ids } };
        const cobertos = nomes.filter(n => passa(fr, n, f, c)).length;
        expect(cobertos / nomes.length, `${chave}: cobertura ${cobertos}/${nomes.length}`).toBeGreaterThanOrEqual(MINIMO[chave] ?? 0.97);
      }
    });
  }

  it('rótulos na tela e o resumo do filtro', () => {
    const rot = (fr: string, faceta: string) => Object.fromEntries(facetasDe(fr, real(fr)).find(f => f.id === faceta)!.valores.map(v => [v.id, v.rotulo]));
    expect(rot('pokemon', 'tipo')).toMatchObject({ Fire: 'Fogo', Water: 'Água', Dark: 'Sombrio', Steel: 'Aço', Fairy: 'Fada' });
    expect(rot('ygo', 'carta')).toMatchObject({ Fusion: 'Fusão', Synchro: 'Sincro', Pendulum: 'Pêndulo' });
    expect(rot('ygo', 'tipo')).toMatchObject({ Spellcaster: 'Mago', Fiend: 'Demônio', 'Winged Beast': 'Besta Alada' });
    expect(rot('smt', 'mitologia')).toMatchObject({ Japanese: 'Japonesa', Norse: 'Nórdica', 'Greco-Roman': 'Greco-romana' });
    expect(rot('persona', 'arcana')).toMatchObject({ Fool: 'Louco', Chariot: 'Carruagem', Judgement: 'Julgamento' });
    expect(rot('kamenrider', 'serie')).toMatchObject({ 'Kamen Rider (1971)': 'Kamen Rider (1971)', 'Kamen Rider (Skyrider)': 'Skyrider', 'Kamen Rider Geats': 'Geats', 'Shin Kamen Rider': 'Shin Kamen Rider' });
    expect(rot('jojo', 'parte')).toMatchObject({ 'Part 3': 'Parte 3', 'Thus Spoke Kishibe Rohan': 'Kishibe Rohan' });
    // valores lixo e de fora do site não viram opção
    expect(rot('brainrot', 'categoria')).not.toHaveProperty('Sem categoria');
    expect(rot('digimon', 'nivel')).not.toHaveProperty('Unknown');
    expect(rot('ygo', 'carta')).not.toHaveProperty('Tuner');
    expect(rot('jojo', 'parte')).not.toHaveProperty('The Book');

    const texto = (fr: string, f: Record<string, string[]>) => textoFiltros(fr, { [fr]: f }, facetasDe(fr, real(fr)));
    expect(texto('digimon', { epoca: ['2000–2004'] })).toBe('época 2000–2004');
    expect(texto('overwatch', { funcao: ['Tanque', 'Suporte'] })).toBe('funções Tanque e Suporte');
    expect(texto('lol', { regiao: ['Ionia'] })).toBe('região Ionia');
    expect(texto('ff', { jogo: ['FF VII'], categoria: ['Chefe'] })).toBe('jogo FF VII; categoria Chefe');
    expect(texto('ygo', { carta: ['Fusion', 'Synchro'] })).toBe('tipos de carta Fusão e Sincro');
    expect(texto('megaman', { serie: ['X'], criador: ['Dr. Light'] })).toBe('série X; fabricante Dr. Light');
    expect(texto('marvel', { lado: ['Vilão'], decada: ['Anos 1960'] })).toBe('lado Vilão; década 1960');
    expect(texto('dc', { equipe: ['Liga da Justiça', 'Novos Titãs'] })).toBe('equipes Liga da Justiça e Novos Titãs');
  });

  it('filtro de verdade: Mega Man, só os Robot Masters do Dr. Light e só a série X', () => {
    const mm = real('megaman');
    const nomes = (f: Record<string, string[]>) => filtrarLista('megaman', lista(...mm.itens.keys()), { megaman: f }, mm).map(x => x.name);
    const light = nomes({ criador: ['Dr. Light'] });
    expect(light).toEqual(expect.arrayContaining(['Mega Man', 'Cut Man', 'Splash Woman', 'X', 'Gemini Man']));
    expect(light).not.toContain('Metal Man');
    const x = nomes({ serie: ['X'] });
    expect(x).toEqual(expect.arrayContaining(['X', 'Zero', 'Sigma', 'Vile', 'Spark Mandrill', 'Optic Sunflower']));
    expect(x).not.toContain('Mega Man');
    expect(x.length).toBeGreaterThan(90);
  });

  it('filtro de verdade: Marvel, vilões do Sexteto Sinistro; DC, heróis dos Novos Titãs', () => {
    const nomes = (fr: string, f: Record<string, string[]>) => { const c = real(fr); return filtrarLista(fr, lista(...c.itens.keys()), { [fr]: f }, c).map(x => x.name); };
    const sexteto = nomes('marvel', { lado: ['Vilão'], equipe: ['Sexteto Sinistro'] });
    expect(sexteto).toEqual(expect.arrayContaining(['Doctor Octopus', 'Vulture', 'Electro', 'Mysterio', 'Kraven the Hunter']));
    expect(sexteto).not.toContain('Spider-Man');
    const titas = nomes('dc', { lado: ['Herói'], equipe: ['Novos Titãs'] });
    expect(titas).toEqual(expect.arrayContaining(['Nightwing', 'Starfire', 'Raven', 'Beast Boy', 'Cyborg']));
    expect(titas).not.toContain('Deathstroke');
    expect(titas).not.toContain('Batman');
  });

  it('filtro de verdade: Zelda, só chefes do Ocarina', () => {
    const zelda = real('zelda');
    const oot = filtrarLista('zelda', lista(...zelda.itens.keys()), { zelda: { jogo: ['Ocarina of Time'], tipo: ['Chefe'] } }, zelda).map(x => x.name);
    expect(oot).toContain('Ganondorf');
    expect(oot.length).toBeGreaterThan(5);
    expect(oot.length).toBeLessThan(40);
  });
});
