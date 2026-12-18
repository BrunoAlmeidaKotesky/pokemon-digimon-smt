// A camiseta do modo Camiseta: silhueta nossa em SVG, na cor escolhida, com o desenho e a frase estampados no peito.
// O desenho chega com o fundo branco do papel; aqui o branco vira transparente, pra cor da camiseta aparecer por baixo.
import { useEffect, useState, type ReactNode } from 'react';
import { corDa } from '../../online/camiseta';

/** Corpo da camiseta (frente), numa folha de 240 × 250: gola, ombros, mangas curtas e a barra embaixo. */
const CORPO = 'M92 14C102 31 138 31 148 14L196 30Q206 34 210 42L234 86L201 106L186 84L186 234Q186 244 176 244L64 244Q54 244 54 234L54 84L39 106L6 86L30 42Q34 34 44 30Z';
/** O lado de dentro da gola (a parte de trás aparecendo) e a ribana da frente. */
const GOLA_DENTRO = 'M92 14C104 21 136 21 148 14C138 31 102 31 92 14Z';
const GOLA = 'M92 14C102 31 138 31 148 14';
/** Costuras das mangas e da barra. */
const COSTURAS = 'M54 84Q50 58 44 30M186 84Q190 58 196 30M39 106L6 86M201 106L234 86M58 236L182 236';

/**
 * Tira o branco do papel (mexe nos pixels RGBA): quase branco fica transparente, com uma rampa curta pra borda do
 * traço não virar serrilhado. Cor clara de verdade (amarelo, tom de pele) fica.
 */
export function tirarBranco(px: Uint8ClampedArray): void {
  for (let i = 0; i + 3 < px.length; i += 4) {
    const m = Math.min(px[i] as number, px[i + 1] as number, px[i + 2] as number);
    if (m < 225) continue;
    const a = Math.max(0, Math.min(1, (247 - m) / 22));
    px[i + 3] = Math.round((px[i + 3] as number) * a);
  }
}

/** imagem original -> imagem sem o branco (as mesmas strings voltam a cada tela, então a busca é rápida) */
const prontas = new Map<string, string>();

/** O desenho sem o fundo branco ('' enquanto prepara). */
function useSemBranco(src: string): string {
  const [feita, setFeita] = useState<{ src: string; url: string } | null>(null);
  useEffect(() => {
    if (!src || prontas.has(src)) return;
    let vivo = true;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const x = c.getContext('2d', { willReadFrequently: true });
      let url = src;
      if (x && c.width && c.height) {
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height);
        tirarBranco(d.data);
        x.putImageData(d, 0, 0);
        url = c.toDataURL('image/png');
      }
      prontas.set(src, url);
      if (vivo) setFeita({ src, url });
    };
    img.onerror = () => { if (vivo) setFeita({ src, url: src }); };
    img.src = src;
    return () => { vivo = false; };
  }, [src]);
  if (!src) return '';
  return prontas.get(src) ?? (feita?.src === src ? feita.url : '');
}

/** Tamanho da letra pela quantidade de texto. */
const tamanho = (frase: string) => {
  const n = Array.from(frase).length;
  return n <= 16 ? 'g' : n <= 34 ? 'm' : 'p';
};

/**
 * Uma camiseta: `src` é a imagem do desenho ('' = ainda não chegou), `cor` o id da cor (CAM_CORES), `pos` onde vai a
 * frase. `children` aparece por cima (selos, votos).
 */
export function Estampa({ cor, frase, pos, src, id, className, children }: {
  cor: string; frase: string; pos: 'cima' | 'baixo'; src: string; id?: string; className?: string; children?: ReactNode;
}) {
  const c = corDa(cor);
  const arte = useSemBranco(src);
  const texto = frase ? <p className={'cam-frase ' + tamanho(frase)}>{frase}</p> : null;
  return (
    <figure className={'cam' + (className ? ' ' + className : '')} id={id} data-cor={c.id}
      style={{ ['--cam-cor' as string]: c.hex, ['--cam-tinta' as string]: c.tinta }}>
      <svg className="cam-svg" viewBox="0 0 240 250" aria-hidden="true">
        <path className="cam-corpo" d={CORPO} />
        <path className="cam-gola-dentro" d={GOLA_DENTRO} />
        <path className="cam-costura" d={COSTURAS} />
        <path className="cam-gola" d={GOLA} />
      </svg>
      <div className={'cam-estampa ' + pos}>
        {pos === 'cima' && texto}
        <div className="cam-arte">
          {arte ? <img src={arte} alt="" draggable={false} /> : <span className="cam-carregando" aria-label="carregando o desenho" />}
        </div>
        {pos === 'baixo' && texto}
      </div>
      {children}
    </figure>
  );
}
