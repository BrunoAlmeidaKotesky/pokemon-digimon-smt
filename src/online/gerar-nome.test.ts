// Gerador de nome de time: cabe no limite, concorda o gênero, às vezes usa um personagem do time e cada clique traz um
// nome diferente do de agora.
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../core/test-helpers';
import { ADJETIVOS, COMPLEMENTOS, GRUPOS, PLURAIS, gerarNomeTime, nomeCurto } from './gerar-nome';
import { MAX_NOME_TIME } from './times';

const TIME = ['Charmander', 'Blastoise', 'Gimmighoul (Roaming)', 'Shoutmon X5S', 'Crazy Diamond', 'Um Nome Comprido Demais Mesmo'];
const muitos = (seed: number, n = 3000, personagens = TIME) => {
  const rand = mulberry32(seed);
  return Array.from({ length: n }, () => gerarNomeTime(personagens, rand, { max: MAX_NOME_TIME }));
};

describe('gerarNomeTime', () => {
  it('sempre cabe no limite do nome do time e nunca vem vazio', () => {
    for (const n of muitos(1)) {
      expect(n.length).toBeGreaterThan(0);
      expect(n.length).toBeLessThanOrEqual(MAX_NOME_TIME);
    }
  });

  it('o adjetivo concorda com o grupo ("Liga Suprema", "Esquadrão Supremo")', () => {
    const generos = new Map(GRUPOS);
    let vistos = 0;
    for (const n of muitos(2)) {
      const adj = ADJETIVOS.find(([m, f]) => n.endsWith(` ${m}`) || n.endsWith(` ${f}`));
      const grupo = GRUPOS.find(([g]) => n.startsWith(`${g} `))?.[0];
      // só "Grupo Adjetivo" (fora "Bonde do Charmander" e companhia)
      if (!adj || !grupo || n.includes(' do ')) continue;
      const certo = generos.get(grupo) === 'm' ? adj[0] : adj[1];
      expect(n).toBe(`${grupo} ${certo}`);
      vistos++;
    }
    expect(vistos).toBeGreaterThan(100);
  });

  it('às vezes usa um personagem do time, sem o que vem entre parênteses e sem os nomes compridos demais', () => {
    const nomes = muitos(3);
    const comPersonagem = nomes.filter(n => /Charmander|Blastoise|Gimmighoul|Shoutmon X5S|Crazy Diamond/.test(n));
    expect(comPersonagem.length).toBeGreaterThan(nomes.length * 0.2);
    expect(comPersonagem.length).toBeLessThan(nomes.length * 0.6);
    expect(nomes.some(n => n.includes('Gimmighoul'))).toBe(true);
    expect(nomes.some(n => n.includes('(') || n.includes('Comprido'))).toBe(false);
  });

  it('sem personagens, só grupos, complementos, adjetivos e "Os ___"', () => {
    const conhecidos = new Set<string>();
    for (const [g, gen] of GRUPOS) {
      for (const c of COMPLEMENTOS) conhecidos.add(`${g} ${c}`);
      for (const a of ADJETIVOS) conhecidos.add(`${g} ${a[gen === 'm' ? 0 : 1]}`);
    }
    for (const p of PLURAIS) conhecidos.add(`Os ${p}`);
    for (const n of muitos(4, 1000, [])) expect(conhecidos.has(n)).toBe(true);
  });

  it('nunca repete o nome de agora (cada clique traz outro)', () => {
    const rand = mulberry32(5);
    let atual = 'Tropa do Caos';
    for (let i = 0; i < 2000; i++) {
      const n = gerarNomeTime(TIME, rand, { max: MAX_NOME_TIME, evitar: atual });
      expect(n).not.toBe(atual);
      atual = n;
    }
  });

  it('varia bastante', () => {
    expect(new Set(muitos(6, 500)).size).toBeGreaterThan(300);
  });

  it('com um limite apertado demais, cai num "Os ___" que caiba', () => {
    const n = gerarNomeTime(TIME, mulberry32(7), { max: 9 });
    expect(n.length).toBeLessThanOrEqual(9);
  });
});

describe('nomeCurto', () => {
  it('tira o que vem entre parênteses e os espaços sobrando', () => {
    expect(nomeCurto('Gimmighoul (Roaming)')).toBe('Gimmighoul');
    expect(nomeCurto('Bomb (FF VII)')).toBe('Bomb');
    expect(nomeCurto('  Crazy   Diamond ')).toBe('Crazy Diamond');
  });
});
