// Imagens dos desenhos do modo Desenho, guardadas em cada aparelho fora da visão da sala (que vai a cada ação):
// chegam uma vez por partida, quando a votação abre (mensagem 'desenhos' do host), e ficam até a sala acabar.
// A chave de cada desenho é anônima ("q1", "q2"...) e só vale dentro da partida.
import { useSyncExternalStore } from 'react';

const artes = new Map<string, string>();
let versao = 0;
const subs = new Set<() => void>();
const avisar = () => {
  versao++;
  for (const f of Array.from(subs)) f();
};
const chave = (partida: number, k: string) => `${partida}:${k}`;

/** Guarda as imagens de uma partida (substitui as que já tinham a mesma chave). */
export function guardarArtes(partida: number, lista: readonly { chave: string; data: string }[]): void {
  for (const x of lista) artes.set(chave(partida, x.chave), x.data);
  avisar();
}
/** A imagem do desenho (data URL), ou '' se ainda não chegou. */
export const arte = (partida: number, k: string): string => artes.get(chave(partida, k)) ?? '';
/** Esquece tudo (a sala acabou ou o jogo recomeçou). */
export function limparArtes(): void {
  if (!artes.size) return;
  artes.clear();
  avisar();
}
/** Assina as mudanças (a tela redesenha quando chegam imagens). */
export function useArtes(): number {
  return useSyncExternalStore(
    f => { subs.add(f); return () => { subs.delete(f); }; },
    () => versao,
  );
}

/** Desenho mandado pela rede: só imagem webp, png ou jpeg em base64 (nada de SVG), até este tamanho. */
export const MAX_DESENHO = 700_000;
const DATA_IMG = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
export const isDataImg = (x: unknown): x is string => typeof x === 'string' && x.length <= MAX_DESENHO && DATA_IMG.test(x);
