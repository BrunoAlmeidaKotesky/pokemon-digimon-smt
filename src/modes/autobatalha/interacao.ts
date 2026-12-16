// Estado de interação da tela da Autobatalha, fora do React pra não redesenhar o jogo a cada movimento do mouse:
// a dica (tooltip) aberta, o arrasto em andamento (pointer events, sem biblioteca), o formato da tela (computador,
// celular em pé ou deitado) e, no toque, a peça ou o item selecionado e o toque longo (que abre a dica completa).
import { useSyncExternalStore, type MouseEvent as MouseReact, type PointerEvent as PointerReact } from 'react';
import type { Custo, Estrela } from '../../autobatalha/tipos';

function loja<T>(inicial: T) {
  let v = inicial;
  const ouvintes = new Set<() => void>();
  return {
    get: () => v,
    set(x: T) { v = x; ouvintes.forEach(f => f()); },
    assinar(f: () => void) { ouvintes.add(f); return () => { ouvintes.delete(f); }; },
  };
}

// ---------- tela: computador, celular em pé ou celular deitado ----------
/** 'pe' e 'deitado' trocam o desenho da partida (autobatalha.css, pelo data-tela do #autobatalha): faixas e gavetas
 *  no lugar das colunas, dica e painéis em tela cheia. */
export type Tela = 'pc' | 'pe' | 'deitado';
const MQ_PE = '(orientation: portrait) and (max-width: 900px)';
const MQ_DEITADO = '(orientation: landscape) and (max-height: 540px) and (min-width: 560px) and (max-width: 1000px)';
const temJanela = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
export function telaAtual(): Tela {
  if (!temJanela) return 'pc';
  return window.matchMedia(MQ_PE).matches ? 'pe' : window.matchMedia(MQ_DEITADO).matches ? 'deitado' : 'pc';
}
function assinarTela(f: () => void) {
  if (!temJanela) return () => {};
  const qs = [window.matchMedia(MQ_PE), window.matchMedia(MQ_DEITADO)];
  qs.forEach(q => q.addEventListener('change', f));
  return () => qs.forEach(q => q.removeEventListener('change', f));
}
export const useTela = () => useSyncExternalStore(assinarTela, telaAtual, () => 'pc' as Tela);

// ---------- toque ----------
/** tipo do último ponteiro que encostou na página ('mouse', 'touch', 'pen') */
let ultimoPonteiro = 'mouse';
/** depois de um toque longo, o clique que o navegador manda ao soltar o dedo não vale (não compra a carta) */
let engolirClique = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', e => { ultimoPonteiro = e.pointerType; engolirClique = false; }, true);
  window.addEventListener('click', e => {
    if (!engolirClique) return;
    engolirClique = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
/** o último toque na tela foi com o dedo (não mouse) */
export const foiToque = () => ultimoPonteiro === 'touch';

// ---------- dica ----------
export type AlvoDica =
  /** unidade de um jogador (tabuleiro ou banco); editavel = é sua e dá pra escolher ult e posição */
  | { tipo: 'unidade'; dono: string; uid: number; editavel: boolean }
  /** carta da loja, retrato do planejador ou opção do carrossel: o campeão na estrela 1 (ou na pedida); `item` = o que
   *  ele segura no carrossel; `etiqueta` = a marca no topo (padrão: "na loja: estrela 1") */
  | { tipo: 'campeao'; campeao: string; forma: string; estrela?: Estrela; item?: string; etiqueta?: string }
  /** lutador na luta (id da gravação) */
  | { tipo: 'lutador'; id: string }
  | { tipo: 'traco'; id: string; n: number; nivel: number }
  | { tipo: 'item'; id: string };

/**
 * Passar o mouse mostra a dica sem pegar o mouse (não tampa o retrato vizinho). Clicar numa unidade sua fixa a dica
 * (`fixa`): aí dá pra clicar nela (escolher a ult, a posição) e ela só fecha com clique fora ou Esc.
 * No toque não existe passar o mouse: o toque longo (ou o botão de detalhes da peça selecionada) abre a dica fixa.
 */
export interface EstadoDica { alvo: AlvoDica; el: HTMLElement; fixa: boolean }
const dica = loja<EstadoDica | null>(null);
let fechar: ReturnType<typeof setTimeout> | null = null;
const cancelarFechar = () => { if (fechar) clearTimeout(fechar); fechar = null; };
/** o retrato debaixo do mouse agora (o atalho E vende a unidade daqui, mesmo com outra dica fixa) */
let sob: AlvoDica | null = null;

export function abrirDica(alvo: AlvoDica, el: HTMLElement, fixa = false): void {
  if (arrasto.get()) return;
  if (dica.get()?.fixa && !fixa) return;
  cancelarFechar();
  dica.set({ alvo, el, fixa });
}
/** fecha a dica de passar o mouse (a fixa só com `forcar`) */
export function fecharDica(atraso = 60, forcar = false): void {
  if (dica.get()?.fixa && !forcar) return;
  cancelarFechar();
  if (atraso <= 0) { dica.set(null); return; }
  fechar = setTimeout(() => { fechar = null; if (!dica.get()?.fixa) dica.set(null); }, atraso);
}
export const useDica = () => useSyncExternalStore(dica.assinar, dica.get);
export const dicaAtual = () => dica.get();
export const alvoSobMouse = () => sob;

/** quanto tempo o dedo fica parado pra valer toque longo */
const TOQUE_LONGO_MS = 450;
let cancelarLongo: (() => void) | null = null;
/** ponteiro cujo toque longo já abriu a dica: ao soltar, não vale como toque simples */
let longoDisparou: number | null = null;
/** Toque longo (dedo parado) num retrato abre a dica fixa. Mexer o dedo, soltar ou a página rolar cancela. */
function armarToqueLongo(e: PointerReact<HTMLElement>, alvo: AlvoDica): void {
  if (e.pointerType !== 'touch') return;
  cancelarLongo?.();
  const el = e.currentTarget, x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
  const limpar = () => {
    clearTimeout(timer);
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', fim);
    window.removeEventListener('pointercancel', fim);
    if (cancelarLongo === limpar) cancelarLongo = null;
  };
  const mover = (ev: PointerEvent) => { if (ev.pointerId === id && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) limpar(); };
  const fim = (ev: PointerEvent) => { if (ev.pointerId === id) limpar(); };
  const timer = setTimeout(() => {
    limpar();
    if (arrasto.get() || !el.isConnected) return;
    longoDisparou = id;
    engolirClique = true;
    abrirDica(alvo, el, true);
  }, TOQUE_LONGO_MS);
  cancelarLongo = limpar;
  window.addEventListener('pointermove', mover);
  window.addEventListener('pointerup', fim);
  window.addEventListener('pointercancel', fim);
}

/** onPointerEnter/onPointerLeave pra pôr num retrato; o botão direito deixa a dica fixa (o esquerdo continua
 *  comprando, arrastando ou pegando). No toque, o toque longo faz o papel do botão direito. Quem passa o próprio
 *  onPointerDown precisa chamar o daqui também. */
export function propsDica(alvo: AlvoDica) {
  return {
    onPointerDown: (e: PointerReact<HTMLElement>) => armarToqueLongo(e, alvo),
    onPointerEnter: (e: PointerReact<HTMLElement>) => {
      sob = alvo;
      if (e.pointerType !== 'touch') abrirDica(alvo, e.currentTarget);
    },
    onPointerLeave: () => {
      if (sob === alvo) sob = null;
      fecharDica();
    },
    onContextMenu: (e: MouseReact<HTMLElement>) => {
      e.preventDefault();
      abrirDica(alvo, e.currentTarget, true);
    },
  };
}

/** propsDica pra retrato que não faz nada no clique (lutador, peça dos outros, traço): no toque, o toque simples já
 *  abre a dica fixa. */
export function propsDicaToque(alvo: AlvoDica) {
  return {
    ...propsDica(alvo),
    onClick: (e: MouseReact<HTMLElement>) => { if (foiToque()) abrirDica(alvo, e.currentTarget, true); },
  };
}

// ---------- seleção (toque): tocar numa peça ou item seleciona; tocar no destino move, troca ou equipa ----------
export type Selecao = { tipo: 'unidade'; uid: number } | { tipo: 'item'; i: number; id: string };
const selecao = loja<Selecao | null>(null);
export const useSelecao = () => useSyncExternalStore(selecao.assinar, selecao.get);
export const selecaoAtual = () => selecao.get();
export const selecionar = (s: Selecao | null) => { if (selecao.get() !== s) selecao.set(s); };

// ---------- traço em foco (passar o mouse num traço destaca as unidades dele) ----------
const foco = loja<string | null>(null);
export const useTracoEmFoco = () => useSyncExternalStore(foco.assinar, foco.get);
export const focarTraco = (id: string | null) => { if (foco.get() !== id) foco.set(id); };

// ---------- imagem grande (clicar na foto da dica fixa) ----------
export interface ImagemGrande { src: string; nome: string }
const imagem = loja<ImagemGrande | null>(null);
export const useImagemGrande = () => useSyncExternalStore(imagem.assinar, imagem.get);
export const abrirImagem = (x: ImagemGrande | null) => imagem.set(x);

// ---------- arrastar ----------
export type Carga =
  /** `venda` = valor de venda (aparece no que segue o mouse) */
  | { tipo: 'unidade'; uid: number; img: string; custo: Custo; nome: string; venda?: number }
  | { tipo: 'item'; i: number; id: string };

const arrasto = loja<Carga | null>(null);
export const useArrasto = () => useSyncExternalStore(arrasto.assinar, arrasto.get);

let fantasma: HTMLElement | null = null;
let pos = { x: 0, y: 0 };
/** no toque, o que segue o dedo fica um pouco acima dele (senão o dedo tampa); o alvo continua sendo o ponto do dedo */
let acimaDoDedo = 0;
let sobre: HTMLElement | null = null;
const moverFantasma = () => { if (fantasma) fantasma.style.transform = `translate(${pos.x}px, ${pos.y - acimaDoDedo}px)`; };
/** ref do elemento que segue o mouse */
export function registrarFantasma(el: HTMLElement | null): void {
  fantasma = el;
  moverFantasma();
}

/** alvo de soltar debaixo do ponto (o elemento com data-solta) */
export function alvoEm(x: number, y: number): HTMLElement | null {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-solta]') ?? null;
}
function marcar(el: HTMLElement | null) {
  if (el === sobre) return;
  sobre?.classList.remove('ab-sobre');
  sobre = el;
  sobre?.classList.add('ab-sobre');
}

/**
 * Começa um possível arrasto no pointerdown: só vira arrasto depois de mexer 5 px (10 no toque, que o dedo treme);
 * antes disso é clique, e chama `aoClicar` (com `true` se foi toque). Ao soltar, chama `soltar` com a carga e o alvo
 * (elemento com data-solta) debaixo do ponteiro. O elemento precisa de touch-action: none, senão a página rola.
 */
export function iniciarArrasto(e: PointerReact<HTMLElement>, carga: Carga, soltar: (c: Carga, alvo: HTMLElement | null) => void,
  aoClicar?: (toque: boolean) => void): void {
  if (e.button !== 0 || arrasto.get()) return;
  const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
  const toque = e.pointerType === 'touch';
  const folga = toque ? 10 : 5;
  let comecou = false;
  const mover = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    pos = { x: ev.clientX, y: ev.clientY };
    if (!comecou) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < folga) return;
      comecou = true;
      acimaDoDedo = toque ? 34 : 0;
      fecharDica(0, true);
      selecionar(null);
      arrasto.set(carga);
      document.body.classList.add('ab-arrastando');
    }
    ev.preventDefault();
    moverFantasma();
    marcar(alvoEm(ev.clientX, ev.clientY));
  };
  const fim = (ev: PointerEvent, cancelou: boolean) => {
    if (ev.pointerId !== id) return;
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', solto);
    window.removeEventListener('pointercancel', cancela);
    if (!comecou) {
      // o toque longo já abriu a dica: soltar o dedo não é um toque simples
      const longo = longoDisparou === id;
      if (longo) longoDisparou = null;
      if (!cancelou && !longo) aoClicar?.(toque);
      return;
    }
    const alvo = cancelou ? null : alvoEm(ev.clientX, ev.clientY);
    marcar(null);
    document.body.classList.remove('ab-arrastando');
    arrasto.set(null);
    if (!cancelou) soltar(carga, alvo);
  };
  const solto = (ev: PointerEvent) => fim(ev, false);
  const cancela = (ev: PointerEvent) => fim(ev, true);
  window.addEventListener('pointermove', mover, { passive: false });
  window.addEventListener('pointerup', solto);
  window.addEventListener('pointercancel', cancela);
}
