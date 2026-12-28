// Gerador de nome de time: junta um grupo ("Tropa", "Esquadrão") com um complemento ("do Caos") ou um adjetivo na
// concordância do grupo ("Liga Suprema", "Esquadrão Supremo") e, às vezes, usa um personagem do próprio time ("Bonde do
// Charmander", "Blastoise e os Brabos"). Puro: o sorteio vem de `rand` (o botão usa Math.random; os testes, uma semente).

type Genero = 'm' | 'f';

/** grupos, com o gênero pra concordar o adjetivo */
export const GRUPOS: readonly (readonly [string, Genero])[] = [
  ['Esquadrão', 'm'], ['Bonde', 'm'], ['Clã', 'm'], ['Conselho', 'm'], ['Pelotão', 'm'], ['Comando', 'm'], ['Bando', 'm'],
  ['Time', 'm'], ['Exército', 'm'],
  ['Liga', 'f'], ['Tropa', 'f'], ['Gangue', 'f'], ['Legião', 'f'], ['Patrulha', 'f'], ['Confraria', 'f'], ['Aliança', 'f'],
  ['Turma', 'f'], ['Brigada', 'f'], ['Irmandade', 'f'], ['Seita', 'f'], ['Facção', 'f'], ['Panelinha', 'f'], ['Galera', 'f'],
];

/** complementos que servem pra qualquer grupo */
export const COMPLEMENTOS: readonly string[] = [
  'do Caos', 'da Madrugada', 'do Trovão', 'do Pão de Queijo', 'do Sofá', 'do Fundão', 'do Café', 'da Pesada',
  'do Apocalipse', 'do Rolê', 'da Treta', 'do Churrasco', 'do Busão', 'da Zoeira', 'do Pastel', 'do Fim do Mundo',
  'das Sombras', 'da Firma', 'do Grito', 'da Meia-Noite', 'do Abismo', 'da Resenha',
];

/** adjetivos: [masculino, feminino] */
export const ADJETIVOS: readonly (readonly [string, string])[] = [
  ['Furioso', 'Furiosa'], ['Supremo', 'Suprema'], ['Relâmpago', 'Relâmpago'], ['Cósmico', 'Cósmica'],
  ['Lendário', 'Lendária'], ['Invicto', 'Invicta'], ['Brabo', 'Braba'], ['Sinistro', 'Sinistra'], ['Turbo', 'Turbo'],
  ['Implacável', 'Implacável'], ['Proibido', 'Proibida'], ['Galáctico', 'Galáctica'], ['Raiz', 'Raiz'],
  ['Fenomenal', 'Fenomenal'], ['Indomável', 'Indomável'], ['Maldito', 'Maldita'], ['Ninja', 'Ninja'],
  ['Selvagem', 'Selvagem'], ['Blindado', 'Blindada'], ['Atômico', 'Atômica'],
];

/** "Os ___" */
export const PLURAIS: readonly string[] = [
  'Imparáveis', 'Lendários', 'Invictos', 'Brabos', 'Sem Medo', 'Fenomenais', 'Sinistros', 'Indomáveis', 'Malditos',
  'Escolhidos', 'Intocáveis', 'Destruidores', 'Implacáveis', 'Caóticos', 'Brutos', 'Insanos',
];

/** Personagem mais comprido que isso não entra no nome (não caberia com o resto). */
const MAX_PERSONAGEM = 14;

const pega = <T>(xs: readonly T[], rand: () => number): T => xs[Math.min(xs.length - 1, Math.floor(rand() * xs.length))]!;

/** Nome do personagem pra caber num nome de time: sem o que vem entre parênteses ("Gimmighoul (Roaming)" → "Gimmighoul"). */
export const nomeCurto = (n: string) => n.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();

function umNome(personagens: readonly string[], rand: () => number): string {
  if (personagens.length && rand() < 0.4) {
    const p = pega(personagens, rand);
    const k = Math.floor(rand() * 3);
    if (k === 0) return `${pega(GRUPOS, rand)[0]} do ${p}`;
    if (k === 1) return `${p} e os ${pega(PLURAIS, rand)}`;
    return `Fã-clube do ${p}`;
  }
  const [grupo, genero] = pega(GRUPOS, rand);
  // "Os ___" é a lista menor: sai menos, pra não repetir
  const k = rand();
  if (k < 0.45) return `${grupo} ${pega(COMPLEMENTOS, rand)}`;
  if (k < 0.88) return `${grupo} ${pega(ADJETIVOS, rand)[genero === 'm' ? 0 : 1]}`;
  return `Os ${pega(PLURAIS, rand)}`;
}

/**
 * Um nome de time de até `max` letras, diferente de `evitar` (o nome de agora, pra cada clique trazer um novo).
 * `personagens`: os nomes do time (às vezes um deles entra no nome).
 */
export function gerarNomeTime(personagens: readonly string[], rand: () => number, { max = 30, evitar = '' } = {}): string {
  const curtos = [...new Set(personagens.map(nomeCurto).filter(n => n && n.length <= MAX_PERSONAGEM))];
  for (let i = 0; i < 30; i++) {
    const n = umNome(curtos, rand);
    if (n.length <= max && n !== evitar) return n;
  }
  return PLURAIS.map(p => `Os ${p}`).find(n => n !== evitar && n.length <= max) ?? 'Os Brabos';
}
