// A figura recolorida (canvas): cada região com a cor da casa dela, ou cinza listrado se a casa ainda não tem cor
// (src/paleta/regioes.ts). Com `onEscolher`, um toque numa parte escolhe a casa dela; a parte da casa escolhida pisca
// duas vezes quando é escolhida e fica com um contorno que pulsa devagar (sem piscar nem pulsar com movimento reduzido).
import { useEffect, useRef, type CSSProperties, type MouseEvent } from 'react';
import { contorno, mascara, pintar, regiaoEm, type MapaRegioes } from '../../paleta/regioes';

interface Props {
  id: string;
  mapa: MapaRegioes;
  cores: readonly (string | null)[];
  rotulo: string;
  /** casa escolhida (realçada na figura) */
  sel?: number;
  onEscolher?: (regiao: number) => void;
}

export function Recolorida({ id, mapa, cores, rotulo, sel, onEscolher }: Props) {
  const tela = useRef<HTMLCanvasElement>(null);
  const realce = useRef<HTMLCanvasElement>(null);
  const pisca = useRef<HTMLCanvasElement>(null);
  const quadro = useRef<ImageData | null>(null);

  // repinta quando muda a cor (no máximo uma vez por quadro: arrastar o seletor manda vários eventos)
  useEffect(() => {
    const pedido = requestAnimationFrame(() => {
      const g = tela.current?.getContext('2d');
      if (!g) return;
      if (quadro.current?.width !== mapa.w || quadro.current.height !== mapa.h) quadro.current = g.createImageData(mapa.w, mapa.h);
      pintar(mapa, cores, quadro.current.data);
      g.putImageData(quadro.current, 0, 0);
    });
    return () => cancelAnimationFrame(pedido);
  }, [mapa, cores]);

  // a casa escolhida, em duas camadas por cima: o contorno e a parte inteira (que pisca ao escolher)
  useEffect(() => {
    const desenhar = (c: HTMLCanvasElement | null, px: Uint8Array | null) => {
      const g = c?.getContext('2d');
      if (!g) return;
      g.clearRect(0, 0, mapa.w, mapa.h);
      if (!px) return;
      const im = g.createImageData(mapa.w, mapa.h);
      for (let i = 0; i < px.length; i++) if (px[i]) im.data.fill(255, i * 4, i * 4 + 4);
      g.putImageData(im, 0, 0);
    };
    const ok = sel !== undefined && sel >= 0;
    desenhar(realce.current, ok ? contorno(mapa, sel, Math.max(1, Math.round(Math.max(mapa.w, mapa.h) / 150))) : null);
    desenhar(pisca.current, ok ? mascara(mapa, sel) : null);
  }, [mapa, sel]);

  const escolher = onEscolher && ((ev: MouseEvent<HTMLCanvasElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = ((ev.clientX - r.left) / r.width) * mapa.w, y = ((ev.clientY - r.top) / r.height) * mapa.h;
    const reg = regiaoEm(mapa, x, y, Math.max(2, Math.round(Math.max(mapa.w, mapa.h) / 60)));
    if (reg >= 0) onEscolher(reg);
  });

  return (
    <div className={'pal-rec' + (escolher ? ' toque' : '')} style={{ '--prop': mapa.w / mapa.h } as CSSProperties}>
      <canvas ref={tela} id={id} width={mapa.w} height={mapa.h} role="img" aria-label={rotulo} onClick={escolher} />
      {onEscolher && <canvas ref={pisca} key={sel} className="pal-pisca" width={mapa.w} height={mapa.h} aria-hidden="true" />}
      {onEscolher && <canvas ref={realce} className="pal-realce" width={mapa.w} height={mapa.h} aria-hidden="true" />}
    </div>
  );
}
