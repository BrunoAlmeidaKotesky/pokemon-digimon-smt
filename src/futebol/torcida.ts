// Quem vai ver o jogo: personagens das franquias que não estão em campo. Lógica pura.
import type { Item } from '../types';
import type { Sorte } from './sorte';

/** de cada franquia de fora, no máximo isto: com quase todas em campo, as poucas que sobram encheriam tudo de repetidos */
const POR_FRANQUIA = 5;
/**
 * Até `n` imagens pra arquibancada, em ordem de chegada: primeiro as franquias que não jogam, depois (pra completar) colegas
 * das que jogam, nunca os próprios jogadores. Uma franquia de cada vez, pra nenhuma dominar. A mesma sorte dá a mesma torcida.
 * `emCampo`: os jogadores e a bola.
 */
export function sortearTorcida(listas: Readonly<Record<string, readonly Item[] | null>>, emCampo: readonly { fr: string; name: string }[], n: number, r: Sorte): string[] {
  const jogam = new Set(emCampo.map(e => e.fr)), fora = new Set(emCampo.map(e => e.fr + '|' + e.name)), sai = new Set<string>();
  const com = Object.keys(listas).filter(k => listas[k]?.some(x => x.img)).sort();
  const chamar = (frs: string[], limite: number) => {
    for (let i = frs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [frs[i], frs[j]] = [frs[j]!, frs[i]!]; }
    const total = Math.min(n, sai.size + limite);
    for (let i = 0; i < n * 4 && sai.size < total && frs.length; i++) {
      const fr = frs[i % frs.length]!, l = listas[fr]!, it = l[Math.floor(r() * l.length)]!;
      if (it.img && !fora.has(fr + '|' + it.name)) sai.add(it.img);
    }
  };
  const livres = com.filter(k => !jogam.has(k));
  chamar(livres, livres.length * POR_FRANQUIA);
  chamar(com.filter(k => jogam.has(k)), n);
  return [...sai];
}
