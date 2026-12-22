import { describe, expect, it } from 'vitest';
import { comparar, explicar, pistas, romano, textoDe, valorDe } from './comparar';
import { grupoDe, type Coluna, type Grupo } from './grupos';

const texto: Coluna = { id: 'x', rotulo: 'X', tipo: 'texto' };
const num: Coluna = { id: 'n', rotulo: 'N', tipo: 'numero' };
const rom: Coluna = { id: 'g', rotulo: 'G', tipo: 'romano' };
const G = (id: string) => grupoDe(id) as Grupo;

describe('romano', () => {
  it('converte as gerações', () => {
    expect(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'].map(romano)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(romano(' iv ')).toBe(4);
    expect(romano('Kanto')).toBeNull();
    expect(romano('')).toBeNull();
  });
});

describe('comparar', () => {
  it('texto: igual é verde, diferente é vermelho', () => {
    expect(comparar(texto, 'Ionia', 'Ionia')).toEqual({ t: 'Ionia', c: 'certo' });
    expect(comparar(texto, 'Ionia', 'Noxus')).toEqual({ t: 'Ionia', c: 'errado' });
  });

  it('lista: mesmos itens em qualquer ordem é verde; parte em comum é amarelo; nada em comum é vermelho', () => {
    expect(comparar(texto, ['Mago', 'Assassino'], ['Assassino', 'Mago'])).toEqual({ t: 'Mago, Assassino', c: 'certo' });
    expect(comparar(texto, ['Mago', 'Assassino'], ['Mago'])).toEqual({ t: 'Mago, Assassino', c: 'parcial' });
    expect(comparar(texto, 'Mago', ['Mago', 'Suporte'])).toEqual({ t: 'Mago', c: 'parcial' });
    expect(comparar(texto, ['Grass', 'Poison'], ['Fire'])).toEqual({ t: 'Grass, Poison', c: 'errado' });
  });

  it('número: igual é verde; diferente é vermelho com seta pra onde está o secreto', () => {
    expect(comparar(num, 4, 4)).toEqual({ t: '4', c: 'certo' });
    expect(comparar(num, 4, 7)).toEqual({ t: '4', c: 'errado', s: 'cima' });
    expect(comparar(num, 7, 4)).toEqual({ t: '7', c: 'errado', s: 'baixo' });
    expect(comparar(num, 0, 10)).toEqual({ t: '0', c: 'errado', s: 'cima' });
  });

  it('geração em romano compara como número e mostra o romano', () => {
    expect(comparar(rom, 'IV', 'IX')).toEqual({ t: 'IV', c: 'errado', s: 'cima' });
    expect(comparar(rom, 'IX', 'IV')).toEqual({ t: 'IX', c: 'errado', s: 'baixo' });
    expect(comparar(rom, 'III', 'III')).toEqual({ t: 'III', c: 'certo' });
  });

  it('sem informação: "?"; dois "?" contam como iguais, um só é diferente (sem seta)', () => {
    expect(comparar(texto, undefined, undefined)).toEqual({ t: '?', c: 'certo' });
    expect(comparar(texto, undefined, 'Talon')).toEqual({ t: '?', c: 'errado' });
    expect(comparar(texto, 'Talon', undefined)).toEqual({ t: 'Talon', c: 'errado' });
    expect(comparar(num, undefined, 3)).toEqual({ t: '?', c: 'errado' });
  });

  it('explicação da célula', () => {
    expect(explicar({ t: '4', c: 'errado', s: 'cima' })).toBe('diferente: o personagem tem mais');
    expect(explicar({ t: 'a', c: 'parcial' })).toBe('em parte');
    expect(explicar({ t: 'a', c: 'certo' })).toBe('igual');
  });
});

describe('pistas por grupo', () => {
  it('LoL: as sete colunas, na ordem (com gênero)', () => {
    const ahri = { fr: 'lol', info: { classe: ['Mago', 'Assassino'], regiao: 'Ionia', alcance: 'À distância', dano: 'Mágico', recurso: 'Mana', ano: 2011, genero: 'Feminino' } };
    const akali = { fr: 'lol', info: { classe: 'Assassino', regiao: 'Ionia', alcance: 'Corpo a corpo', dano: 'Mágico', recurso: 'Energia', ano: 2010, genero: 'Feminino' } };
    expect(G('lol').colunas.map(c => c.id)).toEqual(['classe', 'regiao', 'alcance', 'dano', 'recurso', 'ano', 'genero']);
    expect(pistas(G('lol'), ahri, akali)).toEqual([
      { t: 'Mago, Assassino', c: 'parcial' },
      { t: 'Ionia', c: 'certo' },
      { t: 'À distância', c: 'errado' },
      { t: 'Mágico', c: 'certo' },
      { t: 'Mana', c: 'errado' },
      { t: '2011', c: 'errado', s: 'baixo' },
      { t: 'Feminino', c: 'certo' },
    ]);
  });

  it('Pokémon: Tipo 1 e Tipo 2 separados ("Nenhum" sem o segundo), habitat, altura e peso com unidade e seta', () => {
    const g = G('pokemon');
    expect(g.colunas.map(c => c.rotulo)).toEqual(['Tipo 1', 'Tipo 2', 'Geração', 'Estágio', 'Cor', 'Forma', 'Habitat', 'Altura', 'Peso']);
    const pikachu = { fr: 'pokemon', info: { tipo: ['Electric'], geracao: 'I', estagio: 2, cor: 'Yellow', forma: 'Quadruped', habitat: 'Forest', altura: 0.4, peso: 6 } };
    const charizard = { fr: 'pokemon', info: { tipo: ['Fire', 'Flying'], geracao: 'I', estagio: 3, cor: 'Red', forma: 'Upright', habitat: 'Mountain', altura: 1.7, peso: 90.5 } };
    const voltorb = { fr: 'pokemon', info: { tipo: ['Electric'], geracao: 'I', estagio: 1, cor: 'Red', forma: 'Ball', altura: 0.5, peso: 10.4 } };
    expect(pistas(g, pikachu, charizard)).toEqual([
      { t: 'Electric', c: 'errado' },
      { t: 'Nenhum', c: 'errado' },
      { t: 'I', c: 'certo' },
      { t: '2', c: 'errado', s: 'cima' },
      { t: 'Yellow', c: 'errado' },
      { t: 'Quadruped', c: 'errado' },
      { t: 'Forest', c: 'errado' },
      { t: '0,4 m', c: 'errado', s: 'cima' },
      { t: '6 kg', c: 'errado', s: 'cima' },
    ]);
    // dois "Nenhum" no Tipo 2 são iguais; habitat que falta é "?"
    const p = pistas(g, voltorb, pikachu);
    expect(p[0]).toEqual({ t: 'Electric', c: 'certo' });
    expect(p[1]).toEqual({ t: 'Nenhum', c: 'certo' });
    expect(p[6]).toEqual({ t: '?', c: 'errado' });
    expect(p[7]).toEqual({ t: '0,5 m', c: 'errado', s: 'baixo' });
    expect(p[8]).toEqual({ t: '10,4 kg', c: 'errado', s: 'baixo' });
    // sem o campo tipo: "?" nos dois
    const sem = { fr: 'pokemon', info: {} };
    expect(valorDe(g.colunas[1]!, sem)).toBeUndefined();
    expect(valorDe(g.colunas[1]!, charizard)).toBe('Flying');
    expect(textoDe(g.colunas[8]!, 0.8)).toBe('0,8 kg');
  });

  it('SMT + Persona: Persona não tem raça e aparece como "Persona"; resiste e atributo mais forte', () => {
    const g = G('megaten');
    const raca = g.colunas.find(c => c.id === 'raca') as Coluna;
    const persona = { fr: 'persona', info: { arcana: 'Fool', mitologia: 'European', nivel: 1, fraco: ['Elec'], resiste: ['Curse'], atributo: ['Força', 'Magia'] } };
    const outra = { fr: 'persona', info: { arcana: 'Fool', mitologia: 'Greco-Roman', nivel: 1, atributo: 'Magia' } };
    const demonio = { fr: 'smt', info: { raca: 'Fairy', mitologia: 'European', nivel: 2, fraco: ['Elec', 'Phys'], resiste: ['Force'], atributo: 'Agilidade' } };
    expect(valorDe(raca, persona)).toBe('Persona');
    expect(valorDe(raca, demonio)).toBe('Fairy');
    expect(pistas(g, persona, demonio)).toEqual([
      { t: 'Persona', c: 'errado' },
      { t: 'Fool', c: 'errado' },
      { t: 'European', c: 'certo' },
      { t: '1', c: 'errado', s: 'cima' },
      { t: 'Elec', c: 'parcial' },
      { t: 'Curse', c: 'errado' },
      { t: 'Força, Magia', c: 'errado' },
    ]);
    // duas Personas: a raça bate; atributo com parte em comum
    expect(pistas(g, persona, outra)[0]).toEqual({ t: 'Persona', c: 'certo' });
    expect(pistas(g, persona, outra)[6]).toEqual({ t: 'Força, Magia', c: 'parcial' });
  });

  it('cada grupo tem as colunas pedidas', () => {
    expect(G('overwatch').colunas.map(c => c.id)).toEqual(['funcao', 'subfuncao', 'afiliacao', 'pais', 'especie']);
    expect(G('deadlock').colunas.map(c => [c.id, c.tipo])).toEqual([['tipo', 'texto'], ['arma', 'texto'], ['disparo', 'texto'], ['genero', 'texto']]);
    expect(G('pokemon').colunas.map(c => [c.id, c.tipo])).toEqual([
      ['tipo1', 'texto'], ['tipo2', 'texto'], ['geracao', 'romano'], ['estagio', 'numero'], ['cor', 'texto'], ['forma', 'texto'], ['habitat', 'texto'], ['altura', 'numero'], ['peso', 'numero'],
    ]);
    expect(G('jojo').colunas.map(c => c.id)).toEqual(['parte', 'alcance', 'forma', 'mecanica']);
    expect(G('megaten').colunas.map(c => c.id)).toEqual(['raca', 'arcana', 'mitologia', 'nivel', 'fraco', 'resiste', 'atributo']);
    expect(G('megaten').frs).toEqual(['smt', 'persona']);
    expect(G('megaman').colunas.map(c => [c.id, c.tipo])).toEqual([['serie', 'texto'], ['jogo', 'texto'], ['ano', 'numero'], ['criador', 'texto'], ['fraqueza', 'texto']]);
    // a DC é igual à Marvel, sem a espécie
    const marvel = G('marvel').colunas.map(c => [c.id, c.tipo]);
    expect(marvel).toEqual([['lado', 'texto'], ['equipe', 'texto'], ['genero', 'texto'], ['especie', 'texto'], ['identidade', 'texto'], ['olhos', 'texto'], ['cabelo', 'texto'], ['ano', 'numero'], ['aparicoes', 'numero']]);
    expect(G('dc').colunas.map(c => [c.id, c.tipo])).toEqual(marvel.filter(([id]) => id !== 'especie'));
    expect(G('marvel').recorte?.valores.map(v => v.id)).toEqual(['Herói', 'Anti-herói', 'Vilão']);
  });

  it('Mega Man: o mesmo jogo é verde, o ano aponta pro do secreto e os dois criadores do Mega Man 3 são parte em comum', () => {
    const g = G('megaman');
    const it = (info: Record<string, string | number | string[]>) => ({ fr: 'megaman', info });
    const metal = it({ serie: 'Clássica', jogo: 'Mega Man 2', ano: 1988, criador: 'Dr. Wily', fraqueza: 'Quick Boomerang' });
    const gemini = it({ serie: 'Clássica', jogo: 'Mega Man 3', ano: 1990, criador: ['Dr. Light', 'Dr. Wily'], fraqueza: 'Search Snake' });
    const spark = it({ serie: 'X', jogo: 'Mega Man X', ano: 1993, criador: 'Desconhecido', fraqueza: 'Shotgun Ice' });
    expect(pistas(g, metal, gemini)).toEqual([
      { t: 'Clássica', c: 'certo' },
      { t: 'Mega Man 2', c: 'errado' },
      { t: '1988', c: 'errado', s: 'cima' },
      { t: 'Dr. Wily', c: 'parcial' },
      { t: 'Quick Boomerang', c: 'errado' },
    ]);
    expect(pistas(g, spark, metal).slice(0, 3)).toEqual([{ t: 'X', c: 'errado' }, { t: 'Mega Man X', c: 'errado' }, { t: '1993', c: 'errado', s: 'baixo' }]);
  });

  it('Marvel: equipes em comum são parte, ano e aparições apontam pro secreto, e espécie que falta é "?"', () => {
    const it = (info: Record<string, string | number | string[]>) => ({ fr: 'marvel', info });
    const wolverine = it({ lado: 'Herói', equipe: ['Vingadores', 'X-Men'], genero: 'Masculino', especie: 'Mutante', identidade: 'Secreta', olhos: 'Azuis', cabelo: 'Preto', ano: 1974, aparicoes: 9000 });
    const visao = it({ lado: 'Herói', equipe: 'Vingadores', genero: 'Masculino', identidade: 'Pública', olhos: 'Vermelhos', cabelo: 'Sem cabelo', ano: 1968, aparicoes: 3000 });
    expect(pistas(G('marvel'), visao, wolverine)).toEqual([
      { t: 'Herói', c: 'certo' },
      { t: 'Vingadores', c: 'parcial' },
      { t: 'Masculino', c: 'certo' },
      { t: '?', c: 'errado' },
      { t: 'Pública', c: 'errado' },
      { t: 'Vermelhos', c: 'errado' },
      { t: 'Sem cabelo', c: 'errado' },
      { t: '1968', c: 'errado', s: 'cima' },
      { t: expect.stringMatching(/^3\.?000$/) as string, c: 'errado', s: 'cima' },
    ]);
  });
});
