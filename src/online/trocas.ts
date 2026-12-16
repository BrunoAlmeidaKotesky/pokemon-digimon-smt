// Troca de personagem nos modos de desenho da sala ("reciclar" a imagem que parece impossível de desenhar): o novo sai
// do mesmo sorteio da partida (mesmas franquias e, como o reduce troca ctx.lists pelas listas filtradas, o mesmo
// filtro por franquia), nunca é o atual e, se der, não é nenhum dos já usados no jogo. No máximo TROCAS_MAX por
// partida do Desenho (por vez, no Ao vivo; por corrente, no Telefone sem fio). Quem pode trocar sozinho (o narrador,
// quem desenha no Ao vivo, o dono da corrente do Telefone) troca na hora; quando o alvo é da sala toda (Tema, Memória,
// Monstro em partes), cada um pede e troca quando mais da metade dos jogadores no ar pede. Tudo puro (ctx.rand).
import type { Entry, FranchiseKey, Item } from '../types';
import type { Ctx, RoomState, TrocaView } from './types';

/** Trocas de personagem por partida do Desenho (por vez no Ao vivo, por corrente no Telefone). */
export const TROCAS_MAX = 2;

/** O sorteio da sala (o saco de room.ts), evitando os nomes de `evitar` quando der. */
export interface TrocaIO {
  sortear: (s: RoomState, ctx: Ctx, k: FranchiseKey, list: Item[], evitar?: Entry[]) => Entry;
}

const mesmo = (x: { name: string }, fr: FranchiseKey, e: Entry) => x.name === e.name && fr === e.fr;

/**
 * Outro personagem no lugar de `atual`, de uma das franquias `frs` (sorteada entre as que têm mais alguém): pelo saco
 * da sala, evitando o atual e os de `evitar`; se o saco insistir no atual (lista pequena), qualquer outro da lista.
 * null = não tem outro personagem pra dar.
 */
export function sortearOutro(s: RoomState, ctx: Ctx, io: TrocaIO, frs: readonly FranchiseKey[], atual: Entry, evitar: readonly Entry[]): Entry | null {
  const com = frs.filter(k => (ctx.lists[k] ?? []).some(x => !mesmo(x, k, atual)));
  if (!com.length) return null;
  const k = com[Math.floor(ctx.rand() * com.length)] as FranchiseKey;
  const list = ctx.lists[k] as Item[];
  const novo = io.sortear(s, ctx, k, list, [atual, ...evitar]);
  if (!mesmo(novo, k, atual)) return novo;
  const outros = list.filter(x => !mesmo(x, k, atual));
  return { ...(outros[Math.floor(ctx.rand() * outros.length)] as Item), fr: k };
}

/** Votação da troca: pedidos de quem pode pedir agora (no ar); troca com mais da metade. */
export function contarPedidos(pedidos: readonly string[], podem: readonly string[]): { n: number; troca: boolean } {
  const n = pedidos.filter(id => podem.includes(id)).length;
  return { n, troca: podem.length > 0 && n * 2 > podem.length };
}

/** Liga ou desliga o pedido de `id` (false = não mudou nada). */
export function marcarPedido(pedidos: string[], id: string, pedir: boolean): boolean {
  const tem = pedidos.includes(id);
  if (tem === pedir) return false;
  if (pedir) pedidos.push(id);
  else pedidos.splice(pedidos.indexOf(id), 1);
  return true;
}

/** A visão da troca pra quem troca sozinho. */
export const trocaSozinho = (feitas: number, vez: number): TrocaView =>
  ({ como: 'sozinho', feitas, max: TROCAS_MAX, pedidos: 0, podem: 0, pedi: false, vez });

/** A visão da troca pra quem pode pedir (votação), com a contagem só de quem está no ar. */
export function trocaVotacao(feitas: number, vez: number, pedidos: readonly string[], podem: readonly string[], pid: string): TrocaView {
  return { como: 'votacao', feitas, max: TROCAS_MAX, pedidos: contarPedidos(pedidos, podem).n, podem: podem.length, pedi: pedidos.includes(pid), vez };
}
