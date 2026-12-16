// Liga um quadro aos traços que chegam pela rede (Ao vivo, Monstro em partes): a cada mudança na loja de traços,
// aplica no quadro só as operações novas do canal. O quadro guarda numa fila o que chegar antes de ficar pronto.
// E, quando a conexão com o host cai e volta, manda de novo o quadro de quem está desenhando.
import { useEffect, useRef, type RefObject } from 'react';
import type { QuadroHandle } from '../../components/desenho/Quadro';
import { geracaoTracos, tracos, useTracos } from '../../online/tracos';
import { aoVoltar, player } from '../../online/runtime';

export function useAplicarTracos(canal: string, quadro: RefObject<QuadroHandle | null>): void {
  const versao = useTracos();
  const aplicadas = useRef({ canal: '', geracao: -1, n: 0 });
  useEffect(() => {
    const q = quadro.current;
    if (!q) return;
    // canal novo, ou a lista do canal foi trocada pela inteira (quem voltou): aplica tudo de novo (o quadro substitui
    // o que já tem o mesmo id, e a lista inteira começa limpando o que era dos outros)
    const geracao = geracaoTracos(canal);
    if (aplicadas.current.canal !== canal || aplicadas.current.geracao !== geracao) aplicadas.current = { canal, geracao, n: 0 };
    const lista = tracos(canal);
    if (lista.length < aplicadas.current.n) aplicadas.current.n = 0;
    if (lista.length > aplicadas.current.n) {
      q.aplicar(lista.slice(aplicadas.current.n));
      aplicadas.current.n = lista.length;
    }
  }, [versao, canal, quadro]);
}

/**
 * Voltou depois de a conexão com o host cair: quem está desenhando (`desenhando`) manda os próprios objetos inteiros
 * do quadro (ids "eu:..."), tirados na hora da volta, antes de chegar a lista do host (que pode estar velha). O que foi
 * feito ou apagado com a conexão fora não tinha chegado; o host troca os objetos dele por estes e repassa a diferença.
 */
export function useReenviarAoVoltar(canal: string, quadro: RefObject<QuadroHandle | null>, desenhando: boolean, eu: string): void {
  const atual = useRef({ canal, desenhando, eu });
  useEffect(() => {
    atual.current = { canal, desenhando, eu };
  });
  useEffect(() => aoVoltar(() => {
    const { canal: c, desenhando: d, eu: id } = atual.current;
    const q = quadro.current;
    if (!d || !q) return;
    player.quadroInteiro(c, q.serializar().filter(op => op.t === 'add' && op.id.startsWith(id + ':')));
  }), [quadro]);
}
