// O céu escolhido neste aparelho: o da sala (padrão), um dos prontos ou uma imagem do usuário. Fica só aqui: a imagem
// não vai pra ninguém da sala nem pra servidor nenhum.
import { useSyncExternalStore } from 'react';
import { CEUS, type Ceu } from '../../bolinhas/tipos';
import { ceuDeImagem } from './ceus';

export type MeuCeu = 'sala' | Ceu | 'imagem';
const CHAVE = 'pdx-ceu', CHAVE_IMG = 'pdx-ceu-img';
const ler = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem espaço: vale só até recarregar */ } };

let imagem = ler(CHAVE_IMG) ?? '';
const salvo = ler(CHAVE) as MeuCeu | null;
let atual: MeuCeu = salvo && ((CEUS as readonly string[]).includes(salvo) || (salvo === 'imagem' && imagem)) ? salvo : 'sala';
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach(f => f());
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
let foto = { atual, imagem };

export function escolherCeu(c: MeuCeu) {
  atual = c;
  gravar(CHAVE, c);
  foto = { atual, imagem };
  avisar();
}
/** Usa uma imagem do aparelho como céu. Devolve um erro pra mostrar, ou ''. */
export async function usarImagem(arquivo: File): Promise<string> {
  try {
    const im = await createImageBitmap(arquivo);
    imagem = ceuDeImagem(im).toDataURL('image/jpeg', 0.82);
    im.close();
  } catch { return 'Não consegui abrir essa imagem. Tente um JPG ou PNG.'; }
  gravar(CHAVE_IMG, imagem);
  escolherCeu('imagem');
  return '';
}
export function useMeuCeu() { return useSyncExternalStore(assinar, () => foto); }
