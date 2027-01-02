// Futebol sem sala: a configuração guardada, os times e a partida rodando neste aparelho, com 1 a 4 pessoas na mesma
// tela (teclado, toque e controles de videogame).
import { useSyncExternalStore } from 'react';
import { catalogosProntos } from '../../filtros/catalogos';
import type { Filtros } from '../../filtros/facetas';
import { listaComFiltro } from '../../filtros/listas';
import { AREA_BANDEIRA } from '../../futebol/bandeira';
import { campoPara } from '../../futebol/campo';
import { montarTimes, SORTEIO, type Base } from '../../futebol/elenco';
import { comAtributos, criarPartida, FIM_NA_TELA, porTimeCom, resumir, validarRegras, type Elenco, type RegrasFut, type ResumoFut } from '../../futebol/jogo';
import type { Partida } from '../../futebol/partida';
import { misturar } from '../../futebol/quadro';
import { timePronto } from '../../futebol/times';
import { PARADO, PASSOS_S, POR_TIME, type Campo, type Comando, type QuadroFut, type Time } from '../../futebol/tipos';
import { isDataImg } from '../../online/artes';
import { lerOp, type OpQuadro } from '../../online/ops';
import { MAX_NAME } from '../../online/room';
import { app } from '../../state/app';
import type { Entry } from '../../types';
import { MAX_PESSOAS_APARELHO, type Fonte } from './controles';

export interface PessoaLocal { nome: string; time: Time; fonte: Fonte }
export interface LadoFut { base: Base; escolhidos: { fr: string; nome: string }[] }
export interface CfgFut extends RegrasFut { pessoas: PessoaLocal[]; frs: string[]; filtros: Filtros; lados: [LadoFut, LadoFut] }

export const FONTES: readonly Fonte[] = ['teclado', 'toque', 'controle:0', 'controle:1', 'controle:2', 'controle:3'];
const CHAVE = 'pdx-futebol';
const ehTexto = (x: unknown): x is string => typeof x === 'string';
function lerLado(x: unknown): LadoFut {
  const l = (x ?? {}) as Partial<LadoFut>;
  return {
    base: ehTexto(l.base) && timePronto(l.base) ? l.base : SORTEIO,
    escolhidos: Array.isArray(l.escolhidos) ? l.escolhidos.filter(e => e && ehTexto(e.fr) && ehTexto(e.nome)).slice(0, POR_TIME.max).map(({ fr, nome }) => ({ fr, nome })) : [],
  };
}
export function validarCfg(x: unknown): CfgFut {
  const c = (x && typeof x === 'object' ? x : {}) as Partial<CfgFut>;
  const ps = (Array.isArray(c.pessoas) ? c.pessoas : []).slice(0, MAX_PESSOAS_APARELHO).map((p, i): PessoaLocal => ({
    nome: ehTexto(p?.nome) ? p.nome.slice(0, MAX_NAME) : '', time: p?.time === 1 ? 1 : 0, fonte: FONTES.includes(p?.fonte as Fonte) ? (p!.fonte as Fonte) : FONTES[i ? i + 1 : 0]!,
  }));
  return {
    ...validarRegras(c),
    pessoas: ps.length ? ps : [{ nome: '', time: 0, fonte: 'teclado' }],
    frs: Array.isArray(c.frs) && c.frs.some(ehTexto) ? c.frs.filter(ehTexto) : ['pokemon', 'digimon', 'smt', 'persona', 'lol', 'mario', 'dk', 'zelda', 'minecraft', 'megaman', 'overwatch', 'marvel', 'dc'],
    filtros: c.filtros && typeof c.filtros === 'object' ? c.filtros : {},
    lados: [lerLado(c.lados?.[0]), lerLado(c.lados?.[1])],
  };
}
function ler(): CfgFut { try { return validarCfg(JSON.parse(localStorage.getItem(CHAVE) ?? 'null')); } catch { return validarCfg(null); } }

export interface JogoFut {
  n: number;
  campo: Campo;
  times: [Elenco[], Elenco[]];
  semente: number;
  /** quem vai dentro da bola */
  bola: Entry | null;
}
/** A bandeira de um time: a imagem e os traços, pra continuar desenhando depois. */
export interface BandeiraLocal { img: string; ops: OpQuadro[] }
const CHAVE_BANDEIRAS = 'pdx-futebol-bandeiras', LISA: BandeiraLocal = { img: '', ops: [] };
export function validarBandeiras(x: unknown): [BandeiraLocal, BandeiraLocal] {
  const uma = (b: Partial<BandeiraLocal> | null | undefined): BandeiraLocal => (isDataImg(b?.img) ? { img: b.img, ops: (Array.isArray(b.ops) ? b.ops : []).flatMap(o => lerOp(o) ?? []) } : LISA);
  return Array.isArray(x) ? [uma(x[0]), uma(x[1])] : [LISA, LISA];
}
function lerBandeiras() { try { return validarBandeiras(JSON.parse(localStorage.getItem(CHAVE_BANDEIRAS) ?? 'null')); } catch { return validarBandeiras(null); } }

export const fut = {
  cfg: ler(),
  bandeiras: lerBandeiras(),
  passo: 'config' as 'config' | 'escala' | 'jogo' | 'fim',
  jogo: null as JogoFut | null,
  fim: null as ResumoFut | null,
  pausado: false,
  aviso: '',
};
let versao = 0;
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export function useFut() { useSyncExternalStore(assinar, () => versao); return fut; }
const emitir = () => { versao++; ouvintes.forEach(f => f()); };

export function mudarFut(p: Partial<CfgFut>) {
  fut.cfg = { ...fut.cfg, ...p };
  fut.aviso = '';
  try { localStorage.setItem(CHAVE, JSON.stringify(fut.cfg)); } catch { /* sem armazenamento */ }
  emitir();
}
export function mudarLado(t: Time, p: Partial<LadoFut>) {
  const l: [LadoFut, LadoFut] = [...fut.cfg.lados];
  l[t] = { ...l[t], ...p };
  mudarFut({ lados: l });
}
/** Guarda o que foi desenhado (sem traço nenhum, o time volta pra bandeira lisa). */
export async function guardarBandeira(t: Time, ops: OpQuadro[]): Promise<void> {
  const { retratar } = await import('../../components/desenho/motor');
  const img = ops.length ? await retratar(ops, AREA_BANDEIRA, 384) : '', b: BandeiraLocal = isDataImg(img) ? { img, ops } : LISA;
  fut.bandeiras = t ? [fut.bandeiras[0], b] : [b, fut.bandeiras[1]];
  // desenho grande demais pro armazenamento: fica só a imagem
  for (const l of [fut.bandeiras, fut.bandeiras.map(x => ({ img: x.img, ops: [] }))]) {
    try { localStorage.setItem(CHAVE_BANDEIRAS, JSON.stringify(l)); break; } catch { /* tenta a menor */ }
  }
  emitir();
}
/** O nome de cada pessoa na tela. */
export const nomePessoa = (c: CfgFut, i: number) => c.pessoas[i]?.nome.trim() || (c.pessoas.length === 1 ? 'Você' : `Jogador ${i + 1}`);
/** O tamanho de time que vale: cabe todo mundo de cada lado. */
export const porTime = (c: CfgFut) => porTimeCom(c.n, c.pessoas.map(p => p.time));

// ---------- times ----------
/** O personagem de uma lista do site. */
export const acharPersonagem = (fr: string, nome: string): Entry | undefined => { const it = app.lists[fr]?.find(x => x.name === nome); return it && { ...it, fr }; };
/** As listas do sorteio, com os filtros. */
export function listasDoSorteio(frs: readonly string[], filtros: Filtros): Record<string, Entry[]> {
  const cats = catalogosProntos();
  return Object.fromEntries(frs.filter(f => app.avail.includes(f)).map(fr => [fr, listaComFiltro(fr, app.lists[fr] ?? [], filtros, cats[fr]).map((it): Entry => ({ ...it, fr }))]));
}
/** Um Bakugan pra ir dentro da bola; sem a lista deles, qualquer um. */
export function sortearBola(fora: readonly Entry[] = []): Entry | null {
  const fr = app.lists.bakugan?.length ? 'bakugan' : app.avail[0], l = (fr && app.lists[fr]) || [];
  for (let i = 0; i < 20 && l.length; i++) {
    const it = l[Math.floor(Math.random() * l.length)]!;
    if (!fora.some(e => e.fr === fr && e.name === it.name)) return { ...it, fr: fr! };
  }
  return null;
}
/** Monta (ou sorteia de novo) os dois times e mostra a escalação. */
export function escalar() {
  const c = fut.cfg, n = porTime(c);
  const pede = (t: Time) => ({ base: c.lados[t].base, escolhidos: c.lados[t].escolhidos.flatMap(e => acharPersonagem(e.fr, e.nome) ?? []) });
  const ts = montarTimes(n, [pede(0), pede(1)], listasDoSorteio(c.frs, c.filtros), acharPersonagem, Math.random);
  if (ts[0].length < n || ts[1].length < n) {
    fut.aviso = 'Faltam personagens pra completar os times. Marque mais franquias ou espere as listas carregarem.';
    emitir();
    return;
  }
  fut.aviso = '';
  fut.jogo = { n, campo: campoPara(n), times: [comAtributos(ts[0], Math.random), comAtributos(ts[1], Math.random)], semente: Math.floor(Math.random() * 2 ** 31), bola: sortearBola(ts.flat()) };
  fut.passo = 'escala'; fut.fim = null;
  emitir();
}
/** Troca dois de lugar no time (o primeiro é o goleiro). */
export function trocarVaga(t: Time, a: number, b: number) {
  const g = fut.jogo;
  if (!g || fut.passo !== 'escala') return;
  const l = [...g.times[t]];
  [l[a], l[b]] = [l[b]!, l[a]!];
  fut.jogo = { ...g, times: t ? [g.times[0], l] : [l, g.times[1]] };
  emitir();
}

// ---------- partida ----------
const PASSO = 1 / PASSOS_S;
let p: Partida | null = null, antes: QuadroFut | null = null, agora: QuadroFut | null = null, sobra = 0, relogio = -1;
let cmds: Comando[] = [];

export function jogar() {
  const g = fut.jogo, c = fut.cfg;
  if (!g) return;
  p = criarPartida(c, g.times, c.pessoas.map(x => x.time), g.semente);
  cmds = c.pessoas.map(() => PARADO);
  antes = agora = p.quadro();
  sobra = 0; relogio = -1;
  fut.passo = 'jogo'; fut.pausado = false;
  emitir();
}
export function comandar(i: number, c: Comando) { cmds[i] = c; }
/** Leva a partida até agora e devolve o que desenhar. */
export function lerQuadro(t: number): QuadroFut {
  // aba escondida ou engasgo: a partida espera, em vez de correr atrás
  const dt = relogio < 0 ? 0 : Math.min(0.1, (t - relogio) / 1000);
  relogio = t;
  if (p && !fut.pausado) {
    sobra += dt;
    while (sobra >= PASSO) {
      p.passo(cmds);
      sobra -= PASSO;
      antes = agora; agora = p.quadro();
    }
    if (p.fase === 'fim' && p.tf > FIM_NA_TELA && fut.passo === 'jogo') queueMicrotask(terminar);
  }
  return misturar(antes!, agora!, sobra / PASSO);
}
function terminar() {
  if (!p || fut.passo !== 'jogo') return;
  fut.fim = resumir(p);
  fut.passo = 'fim'; p = null;
  emitir();
}
export function pausar(v = !fut.pausado) { if (fut.passo === 'jogo') { fut.pausado = v; emitir(); } }
export function sairFut() { p = null; fut.passo = 'config'; fut.jogo = null; fut.fim = null; fut.pausado = false; fut.aviso = ''; emitir(); }
