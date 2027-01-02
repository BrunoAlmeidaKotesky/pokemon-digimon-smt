// Quem vai ver o jogo: personagens de franquias que não estão em campo, no meio da torcida comum. Lógica pura.
import type { Item } from '../types';
import type { Sorte } from './sorte';

/** com menos franquias livres que isto, as que estão em campo também mandam gente (nunca os próprios jogadores) */
const VARIEDADE = 4;
/**
 * Até `n` imagens pra arquibancada, uma franquia de cada vez pra nenhuma dominar. A mesma sorte dá a mesma torcida.
 * `emCampo`: os jogadores e a bola.
 */
export function sortearTorcida(listas: Readonly<Record<string, readonly Item[] | null>>, emCampo: readonly { fr: string; name: string }[], n: number, r: Sorte): string[] {
  const jogam = new Set(emCampo.map(e => e.fr)), fora = new Set(emCampo.map(e => e.fr + '|' + e.name));
  const com = Object.keys(listas).filter(k => listas[k]?.some(x => x.img)).sort(), livres = com.filter(k => !jogam.has(k));
  const frs = livres.length >= VARIEDADE ? livres : com, sai = new Set<string>();
  for (let i = frs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [frs[i], frs[j]] = [frs[j]!, frs[i]!]; }
  for (let i = 0; i < n * 4 && sai.size < n && frs.length; i++) {
    const fr = frs[i % frs.length]!, l = listas[fr]!, it = l[Math.floor(r() * l.length)]!;
    if (it.img && !fora.has(fr + '|' + it.name)) sai.add(it.img);
  }
  return [...sai];
}
