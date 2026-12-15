// Liga um quadro aos traços que chegam pela rede (Ao vivo, Monstro em partes): a cada mudança na loja de traços,
// aplica no quadro só as operações novas do canal. O quadro guarda numa fila o que chegar antes de ficar pronto.
import { useEffect, useRef, type RefObject } from 'react';
import type { QuadroHandle } from '../../components/desenho/Quadro';
import { tracos, useTracos } from '../../online/tracos';

export function useAplicarTracos(canal: string, quadro: RefObject<QuadroHandle | null>): void {
  const versao = useTracos();
  const aplicadas = useRef({ canal: '', n: 0 });
  useEffect(() => {
    const q = quadro.current;
    if (!q) return;
    if (aplicadas.current.canal !== canal) aplicadas.current = { canal, n: 0 };
    const lista = tracos(canal);
    // a lista foi trocada pela inteira (reconexão): aplica tudo de novo (o quadro substitui o que já tem o mesmo id)
    if (lista.length < aplicadas.current.n) aplicadas.current.n = 0;
    if (lista.length > aplicadas.current.n) {
      q.aplicar(lista.slice(aplicadas.current.n));
      aplicadas.current.n = lista.length;
    }
  }, [versao, canal, quadro]);
}
