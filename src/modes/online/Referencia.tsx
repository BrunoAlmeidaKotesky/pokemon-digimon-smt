// Imagem de referência dos modos de desenho (o personagem, o recorte do Monstro em partes, o desenho a adivinhar):
// clicar amplia por cima da tela. E a mesa: a referência do lado do quadro (embaixo dele só na tela estreita).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './referencia.css';

/** A imagem ampliada por cima de tudo. Esc, clique em qualquer lugar ou o ✕ fecham. */
function Ampliada({ children, legenda, fechar }: { children: ReactNode; legenda?: string; fechar: () => void }) {
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    botao.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // o Esc é daqui: não chega no quadro (que usaria pra soltar a seleção)
      e.preventDefault();
      e.stopImmediatePropagation();
      fechar();
    };
    window.addEventListener('keydown', tecla, true);
    return () => {
      window.removeEventListener('keydown', tecla, true);
      antes?.focus?.();
    };
  }, [fechar]);
  return createPortal(
    <div className="ref-tela" id="refAmpliada" role="dialog" aria-modal="true" aria-label={legenda ?? 'Imagem ampliada'} onClick={fechar}>
      <div className="ref-tela-in">{children}</div>
      {legenda && <p className="ref-tela-legenda">{legenda}</p>}
      <button ref={botao} type="button" className="ref-fechar" id="refFechar" aria-label="Fechar" title="Fechar (Esc)">✕</button>
    </div>,
    document.body,
  );
}

/**
 * Referência que amplia no clique. `children` é o que aparece no lugar (uma <img>, o recorte); `grande` é o que
 * aparece ampliado (por padrão, o mesmo). Some junto com quem a mostra: na Memória, a imagem ampliada fecha quando
 * a fase de olhar acaba.
 */
export function Referencia({ children, grande, legenda, className }: { children: ReactNode; grande?: ReactNode; legenda?: string; className?: string }) {
  const [aberta, setAberta] = useState(false);
  const fechar = useCallback(() => setAberta(false), []);
  return (
    <>
      <button type="button" className={'ref-botao' + (className ? ' ' + className : '')} title="Clique pra ampliar" aria-label={legenda ? `Ampliar: ${legenda}` : 'Ampliar a imagem'}
        onClick={() => setAberta(true)}>
        {children}
        <span className="ref-lupa" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M10.5 4a6.5 6.5 0 0 1 5.2 10.4l4.4 4.4-1.4 1.4-4.4-4.4A6.5 6.5 0 1 1 10.5 4Zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm-1 1.5h2v2h2v2h-2v2h-2v-2h-2v-2h2z" /></svg>
        </span>
      </button>
      {aberta && <Ampliada legenda={legenda} fechar={fechar}>{grande ?? children}</Ampliada>}
    </>
  );
}

/**
 * O quadro com a referência do lado esquerdo (maior, e fica visível ao rolar a página). Sem referência, só o quadro.
 * Em tela estreita a referência vai pra cima do quadro, menor (o clique amplia).
 */
export function Mesa({ lado, children }: { lado?: ReactNode; children: ReactNode }) {
  return (
    <div className="ref-mesa">
      <div className={'ref-mesa-in' + (lado ? ' com-lado' : '')}>
        {lado && <aside className="ref-lado">{lado}</aside>}
        <div className="ref-centro">{children}</div>
      </div>
    </div>
  );
}
