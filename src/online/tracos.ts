// Traços dos quadros compartilhados (Ao vivo, Monstro em partes) em cada aparelho: o host repassa as operações de
// quem desenha e cada aparelho guarda a lista por canal ("av:3", "pt:2"), fora da visão da sala. A tela aplica no
// quadro só o que ainda não aplicou (pelo tamanho da lista); quando a lista é trocada pela inteira (`tudo`), a geração
// do canal muda e a tela aplica tudo de novo.
import { useSyncExternalStore } from 'react';
import type { OpQuadro } from './ops';

const canais = new Map<string, OpQuadro[]>();
const geracoes = new Map<string, number>();
let geracao = 0;
let versao = 0;
const subs = new Set<() => void>();
const avisar = () => {
  versao++;
  for (const f of Array.from(subs)) f();
};

/** Junta operações ao canal (`tudo` = a lista inteira, que substitui a que havia). */
export function receberTracos(canal: string, ops: readonly OpQuadro[], tudo = false): void {
  if (tudo || !geracoes.has(canal)) geracoes.set(canal, ++geracao);
  const lista = tudo ? [] : (canais.get(canal) ?? []);
  lista.push(...ops);
  canais.set(canal, lista);
  avisar();
}
/** Todas as operações do canal até agora. */
export const tracos = (canal: string): readonly OpQuadro[] => canais.get(canal) ?? [];
/** Muda quando a lista do canal é trocada (lista inteira nova, canal esquecido): aí a tela aplica tudo de novo. */
export const geracaoTracos = (canal: string): number => geracoes.get(canal) ?? 0;
/** Esquece um canal (o personagem foi trocado e o quadro passou pra outro canal). */
export function esquecerTracos(canal: string): void {
  geracoes.delete(canal);
  if (canais.delete(canal)) avisar();
}
export function limparTracos(): void {
  geracoes.clear();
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
