// Saco de sorteio de um jogador (as ofertas do Draft e do Frankenstein): os nomes saem embaralhados e só voltam quando
// o saco esvazia, então o jogador passa por todos antes de ver alguém de novo. Lógica pura: sorteio só com `rand`.
import { shuffle } from '../core/random';

/**
 * Tira até `quer` nomes diferentes de `todos` que passem em `elegivel`, do saco `saco` (o fim do saco sai primeiro).
 * Saco vazio é refeito com `todos` embaralhado (no máximo duas vezes: com `quer` <= elegíveis, um saco cheio sempre
 * basta). Nome que saiu e não é elegível fica fora até o saco ser refeito; nome sorteado de novo depois de refazer o
 * saco (já tirado nesta vez) volta pro fundo do saco novo. Nome que não está mais em `todos` some do saco.
 * Devolve os tirados, na ordem em que saíram, e o saco que sobrou.
 */
export function tirarDoSaco(
  saco: readonly string[], todos: readonly string[], quer: number, elegivel: (nome: string) => boolean, rand: () => number,
): { tirados: string[]; saco: string[] } {
  const existe = new Set(todos);
  let bag = saco.filter(n => existe.has(n));
  const out: string[] = [];
  const depois: string[] = [];
  for (let refeito = 0; out.length < quer; ) {
    if (!bag.length) {
      if (refeito++ >= 2) break;
      bag = shuffle([...todos], rand);
    }
    const n = bag.pop() as string;
    if (out.includes(n)) depois.push(n);
    else if (elegivel(n)) out.push(n);
  }
  return { tirados: out, saco: [...depois, ...bag] };
}
