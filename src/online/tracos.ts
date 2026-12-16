// Traços dos quadros compartilhados (Ao vivo, Monstro em partes) em cada aparelho: o host repassa as operações de
// quem desenha e cada aparelho guarda a lista por canal ("av:3", "pt:2"), fora da visão da sala. A tela aplica no
// quadro só o que ainda não aplicou (pelo tamanho da lista).
import { useSyncExternalStore } from 'react';
import type { OpQuadro } from './ops';

const canais = new Map<string, OpQuadro[]>();
let versao = 0;
const subs = new Set<() => void>();
const avisar = () => {
  versao++;
  for (const f of Array.from(subs)) f();
};

/** Junta operações ao canal (`tudo` = a lista inteira, que substitui a que havia). */
export function receberTracos(canal: string, ops: readonly OpQuadro[], tudo = false): void {
  const lista = tudo ? [] : (canais.get(canal) ?? []);
  lista.push(...ops);
  canais.set(canal, lista);
  avisar();
}
/** Todas as operações do canal até agora. */
export const tracos = (canal: string): readonly OpQuadro[] => canais.get(canal) ?? [];
/** Esquece um canal (o personagem foi trocado e o quadro passou pra outro canal). */
export function esquecerTracos(canal: string): void {
  if (canais.delete(canal)) avisar();
}
export function limparTracos(): void {
  if (!canais.size) return;
  canais.clear();
  avisar();
}
export function useTracos(): number {
  return useSyncExternalStore(
    f => { subs.add(f); return () => { subs.delete(f); }; },
    () => versao,
  );
}
