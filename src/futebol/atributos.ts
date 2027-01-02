// Atributos de cada personagem: sorteados a cada partida. A franquia não dá ponto a mais pra ninguém, só puxa a
// distribuição (pra onde os pontos tendem a ir); um Pokémon lento ou um Creeper artilheiro continuam possíveis.
import { ATRIBUTOS, type Atributo, type Atributos } from './tipos';
import { limitar, sino, type Sorte } from './sorte';

/** O que cada franquia puxa pra cima (fica com mais pontos) e pra baixo. */
export const TENDENCIAS: Record<string, { mais: readonly Atributo[]; menos: readonly Atributo[] }> = {
  pokemon: { mais: ['vel', 'dri'], menos: ['for'] },
  digimon: { mais: ['for', 'chu'], menos: ['pas'] },
  smt: { mais: ['def', 'chu'], menos: ['vel'] },
  persona: { mais: ['pas', 'dri'], menos: ['for'] },
  jojo: { mais: ['chu', 'vel'], menos: ['pas'] },
  ygo: { mais: ['pas', 'def'], menos: ['vel'] },
  bakugan: { mais: ['chu', 'def'], menos: ['dri'] },
  lol: { mais: ['dri', 'chu'], menos: ['def'] },
  overwatch: { mais: ['vel', 'pas'], menos: ['for'] },
  deadlock: { mais: ['dri', 'def'], menos: ['pas'] },
  ff: { mais: ['for', 'def'], menos: ['vel'] },
  zelda: { mais: ['def', 'pas'], menos: ['chu'] },
  brainrot: { mais: ['dri', 'vel'], menos: ['def'] },
  minecraft: { mais: ['def', 'for'], menos: ['dri'] },
  kamenrider: { mais: ['chu', 'for'], menos: ['pas'] },
  mario: { mais: ['dri', 'pas'], menos: ['def'] },
  dk: { mais: ['for', 'dri'], menos: ['def'] },
  megaman: { mais: ['chu', 'pas'], menos: ['for'] },
  marvel: { mais: ['for', 'pas'], menos: ['dri'] },
  dc: { mais: ['vel', 'for'], menos: ['dri'] },
  sujimon: { mais: ['for', 'pas'], menos: ['vel'] },
};
export const ATRIBUTO = { min: 30, max: 99, media: 65 } as const;

export function sortearAtributos(fr: string, r: Sorte): Atributos {
  const t = TENDENCIAS[fr];
  // todo mundo tem quase o mesmo total de pontos; o que muda é onde eles caem
  const total = ATRIBUTO.media * ATRIBUTOS.length * (1 + sino(r) * 0.08);
  const pesos = ATRIBUTOS.map(a => 1 + sino(r) * 0.55 + (t?.mais.includes(a) ? 0.13 : t?.menos.includes(a) ? -0.13 : 0));
  const soma = pesos.reduce((a, b) => a + b, 0);
  const out = {} as Atributos;
  ATRIBUTOS.forEach((a, i) => { out[a] = Math.round(limitar((total * pesos[i]!) / soma, ATRIBUTO.min, ATRIBUTO.max)); });
  return out;
}
/** A nota geral do cartão. */
export const geral = (a: Atributos) => Math.round(ATRIBUTOS.reduce((s, k) => s + a[k], 0) / ATRIBUTOS.length);
