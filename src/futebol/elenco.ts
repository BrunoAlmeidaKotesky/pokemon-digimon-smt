// Monta o time de uma partida: os personagens escolhidos entram primeiro; as vagas que sobram vêm do time pronto ou do
// sorteio. Puro: as listas e a sorte vêm de fora.
import type { Entry } from '../types';
import type { Sorte } from './sorte';
import { timePronto } from './times';
import type { Time } from './tipos';

/** De onde vêm as vagas que ninguém escolheu: 'sorteio' ou o id de um time pronto. */
export type Base = string;
export const SORTEIO: Base = 'sorteio';
const id = (e: { fr: string; name: string }) => `${e.fr}|${e.name}`;

export interface PedidoTime { escolhidos: readonly Entry[]; base: Base }
/**
 * Os dois times com `n` cada um, sem personagem repetido na partida. `listas`: o que cada franquia marcada tem (já com os
 * filtros), pro sorteio; `acha`: o personagem de um time pronto, ou undefined se a lista dele não veio.
 */
export function montarTimes(n: number, pedidos: readonly [PedidoTime, PedidoTime], listas: Record<string, readonly Entry[]>, acha: (fr: string, nome: string) => Entry | undefined, r: Sorte): [Entry[], Entry[]] {
  const usados = new Set<string>(), out: [Entry[], Entry[]] = [[], []];
  const entra = (t: Time, e: Entry | undefined) => {
    if (!e || out[t].length >= n || usados.has(id(e))) return;
    usados.add(id(e)); out[t].push(e);
  };
  for (const t of [0, 1] as const) for (const e of pedidos[t].escolhidos) entra(t, e);
  for (const t of [0, 1] as const) {
    const pronto = timePronto(pedidos[t].base);
    if (!pronto) continue;
    // com vaga sobrando, o goleiro do time pronto continua no gol
    const vem = pronto.gente.map(([fr, nome]) => acha(fr, nome)), antes = out[t].length;
    for (const e of vem) entra(t, e);
    const g = vem[0], i = g ? out[t].indexOf(g) : -1;
    if (i > 0 && i >= antes) { out[t].splice(i, 1); out[t].unshift(g!); }
  }
  // sorteio: uma franquia por vez, pra misturar
  const frs = Object.keys(listas).filter(f => listas[f]!.length);
  for (let volta = 0, i = Math.floor(r() * (frs.length || 1)); frs.length && volta < 4000 && (out[0].length < n || out[1].length < n); volta++) {
    const l = listas[frs[i++ % frs.length]!]!;
    entra(out[0].length <= out[1].length && out[0].length < n ? 0 : out[1].length < n ? 1 : 0, l[Math.floor(r() * l.length)]);
  }
  return out;
}
/** Quantos cada pessoa do time escolhe: as vagas divididas por igual (quem entrou primeiro pega a sobra). */
export const cotas = (n: number, pessoas: number) => Array.from({ length: pessoas }, (_, i) => Math.floor(n / pessoas) + (i < n % pessoas ? 1 : 0));
