// Peças de uma fase com relógio (modos de bolinhas): o tempo que falta, contado da última visão do host, e o que fazer
// quando ele está acabando.
import { useEffect, useRef } from 'react';
import { useMesa } from '../bolinhas/mesa';
import { useAgora } from '../adivinha/relogio';

/** Quanto falta (ms), a partir da última visão que chegou do host; null = sem relógio. */
export function useResta(relogio: boolean, restante: number): number | null {
  const agora = useAgora(), { recebido } = useMesa();
  return relogio ? Math.max(0, restante - Math.max(0, agora - recebido())) : null;
}
export function Relogio({ ms, id }: { ms: number; id: string }) {
  const seg = Math.ceil(ms / 1000);
  return <span className={'bol-seg' + (seg <= 10 ? ' pouco' : '')} id={id}>{Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</span>;
}
/** O tempo está acabando: faz uma vez (manda o que a pessoa tinha, sem ela ter apertado o botão). */
export function useNoFim(resta: number | null, fn: () => void) {
  const fez = useRef(false);
  useEffect(() => {
    if (resta === null || resta > 900 || fez.current) return;
    fez.current = true;
    fn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta]);
}
