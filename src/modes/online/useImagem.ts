// A imagem de um personagem que veio numa visão da sala. Digimon vem sem imagem na lista: busca o detalhe da API.
import { useEffect, useState } from 'react';
import type { Entry } from '../../types';
import { resolveImg } from '../../customs/store';
import { resolve } from '../../sources/resolve';

/** A URL da imagem ('' enquanto não chega, ou se não tem). */
export function useImagem(e: Entry): string {
  const [achou, setAchou] = useState('');
  const { name, img, href } = e;
  // cada visão chega como objeto novo: depende do conteúdo, senão buscaria de novo a cada ação da sala
  useEffect(() => {
    if (img || !href) return;
    let vivo = true;
    void resolve({ name, img, href }).then(x => { if (vivo) setAchou(x.img); });
    return () => { vivo = false; };
  }, [name, img, href]);
  const src = img || achou;
  return src ? resolveImg(src) : '';
}
