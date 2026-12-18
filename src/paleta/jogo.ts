// Aba Paleta: estado da tela e ações. A partida em si (pura) fica em partida.ts; aqui ficam o sorteio, a leitura da
// paleta (fonte.ts), o relógio de olhar, as cores sendo montadas e o recorde. Nada da partida fica salvo: só a
// configuração e os recordes (placar.ts). Toda mudança avisa quem assinou (useSyncExternalStore).
import { useSyncExternalStore } from 'react';
import type { Entry } from '../types';
import { app } from '../state/app';
import { KEYS } from '../sources';
import { Bags, memoryBagStore } from '../core/bags';
import { rnd } from '../core/random';
import { readJSON, writeJSON } from '../core/storage';
import { hexParaRgb, rgbParaHex } from './cor.ts';
import { paletaComGrupos } from './extrair.ts';
import { lerPersonagem, recolorivel } from './fonte.ts';
import { regioesDe } from './regioes.ts';
import {
  configPadrao, encerrar, esconder as esconderImagem, novaPartida, novaRodada, notas, proxima as proximaRodada,
  responder, rodadaAtual, temProxima, type Config, type Partida, type Rodada,
} from './partida.ts';
import { PALETA_KEY, lerSalvo, registrarPartida, type Recorde, type Salvo } from './placar.ts';

/** Tentativas de achar um personagem com paleta antes de desistir (imagem que não deixa ler os pixels, que não carrega...). */
const TENTATIVAS = 12;
const COR_INICIAL = '#808080';

export interface EstadoPaleta {
  cfg: Config;
  partida: Partida | null;
  /** sorteando e lendo a imagem da próxima rodada */
  preparando: boolean;
  erro: string;
  /**
   * cores sendo montadas, uma casa por região da figura (a cor real `i` é a da região `i`); null = casa ainda sem cor
   * (todas começam assim, pra não dar ponto de graça: só confirma com todas pintadas)
   */
  chute: (string | null)[];
  /** casa sendo editada */
  sel: number;
  /** cor do seletor numa casa ainda sem cor: a última escolhida (começa num cinza médio) */
  ultima: string;
  /** quando a imagem some (Date.now) */
  fimOlhar: number;
  /** recorde batido no fim da partida e o anterior */
  fim: { recorde: boolean; anterior: Recorde | null } | null;
}

let ver = 0;
const subs = new Set<() => void>();
function mudou() {
  ver++;
  for (const fn of Array.from(subs)) fn();
}
const assinar = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export function usePaleta(): EstadoPaleta {
  useSyncExternalStore(assinar, () => ver);
  return estado;
}

let salvo: Salvo | null = null;
const tudo = (): Salvo => (salvo ??= lerSalvo(readJSON(PALETA_KEY)));
function gravar(s: Salvo) {
  salvo = s;
  writeJSON(PALETA_KEY, s);
}
export const salvoAtual = (): Salvo => tudo();

export const estado: EstadoPaleta = {
  cfg: tudo().cfg ?? configPadrao([...KEYS]),
  partida: null,
  preparando: false,
  erro: '',
  chute: [],
  sel: 0,
  ultima: COR_INICIAL,
  fimOlhar: 0,
  fim: null,
};

/** Sacos só na memória: não mexe no saco salvo do Duelo (pdx-bags) e evita repetir personagem na sessão. */
const bags = new Bags(memoryBagStore());
/** personagens sem paleta nesta sessão (não adianta tentar de novo) */
const semPaleta = new Set<string>();
const chaveDe = (e: Entry) => `${e.fr}|${e.name}`;
/** cada partida e cada preparo tem um número: resposta atrasada de uma partida abandonada não entra */
let geracao = 0;
let relogio: ReturnType<typeof setTimeout> | null = null;

const pronta = (k: string) => !!app.lists[k]?.length;
/** Franquias marcadas que podem sortear agora (lista carregada e imagens que deixam recolorir). */
export const franquiasProntas = (cfg: Config = estado.cfg): string[] => app.avail.filter(k => cfg.frs.includes(k) && recolorivel(k) && pronta(k));

export function mudarConfig(patch: Partial<Config>) {
  estado.cfg = { ...estado.cfg, ...patch };
  gravar({ ...tudo(), cfg: estado.cfg });
  mudou();
}
export function marcarFranquia(k: string, on: boolean) {
  const frs = on ? [...estado.cfg.frs.filter(x => x !== k), k] : estado.cfg.frs.filter(x => x !== k);
  mudarConfig({ frs });
}

/** Sorteia um personagem com paleta: franquia ao acaso entre as marcadas, personagem pelo saco; tenta outro se falhar. */
async function sortear(cfg: Config, usados: ReadonlySet<string>): Promise<Rodada | null> {
  const fora = (fr: string, x: { name: string }) => usados.has(`${fr}|${x.name}`) || semPaleta.has(`${fr}|${x.name}`);
  for (let t = 0; t < TENTATIVAS; t++) {
    // só as franquias que ainda têm alguém que não saiu nesta partida nem falhou
    const frs = franquiasProntas(cfg).filter(fr => app.lists[fr]!.some(x => !fora(fr, x)));
    if (!frs.length) return null;
    const fr = rnd(frs);
    const lista = app.lists[fr]!;
    const alvo = bags.pick(fr, lista, lista.filter(x => fora(fr, x)));
    if (usados.has(chaveDe(alvo)) || semPaleta.has(chaveDe(alvo))) continue;
    const lida = await lerPersonagem(alvo);
    const pal = lida ? paletaComGrupos(lida.resumo, cfg.cores) : null;
    if (!lida || !pal || pal.paleta.length < 2) {
      semPaleta.add(chaveDe(alvo));
      continue;
    }
    return novaRodada(alvo, lida.img, pal.paleta, regioesDe(lida.mapa, pal.grupo, pal.paleta));
  }
  return null;
}

function olhar() {
  if (relogio) clearTimeout(relogio);
  const p = estado.partida;
  if (!p || p.fase !== 'olhando') return;
  const r = rodadaAtual(p);
  estado.chute = r.real.map(() => null);
  estado.sel = 0;
  estado.ultima = COR_INICIAL;
  estado.fimOlhar = Date.now() + p.cfg.olhar * 1000;
  const g = geracao;
  relogio = setTimeout(() => {
    relogio = null;
    if (g === geracao) esconder();
  }, p.cfg.olhar * 1000);
}

const usadosEm = (p: Partida | null) => new Set((p?.rodadas ?? []).map(r => chaveDe(r.alvo)));
/** A próxima rodada, sorteada (e com a imagem carregada) enquanto a pessoa olha o resultado da atual. */
let adiantada: { base: Partida; r: Promise<Rodada | null> } | null = null;

/** Sorteia (ou pega a adiantada), começa a rodada com `prox` e liga o relógio de olhar. */
async function preparar(prox: (r: Rodada) => void, pronta: Promise<Rodada | null> | null = null) {
  const g = ++geracao;
  estado.preparando = true;
  estado.erro = '';
  mudou();
  const r = await (pronta ?? sortear(estado.partida?.cfg ?? estado.cfg, usadosEm(estado.partida)));
  if (g !== geracao) return;
  estado.preparando = false;
  if (!r) {
    estado.erro = franquiasProntas().length
      ? 'Não consegui ler as cores de nenhum personagem sorteado dessas franquias. Tente outras franquias ou confira a conexão.'
      : 'Marque pelo menos uma franquia já carregada.';
    mudou();
    return;
  }
  prox(r);
  olhar();
  mudou();
}

/** "Começar": partida nova com a configuração atual. */
export function comecar() {
  if (estado.preparando) return;
  if (!franquiasProntas().length) {
    estado.erro = 'Marque pelo menos uma franquia já carregada.';
    mudou();
    return;
  }
  // franquia ainda carregando entra quando a lista chegar (o sorteio de cada rodada olha quem está pronta); o resumo da
  // partida anterior fica na tela até a nova estar pronta
  const cfg = { ...estado.cfg };
  void preparar(r => {
    estado.partida = novaPartida(cfg, r);
    estado.fim = null;
  });
}

/** A imagem some (fim do tempo ou "Já decorei"). */
export function esconder() {
  const p = estado.partida;
  if (!p || p.fase !== 'olhando') return;
  if (relogio) clearTimeout(relogio);
  relogio = null;
  estado.partida = esconderImagem(p);
  mudou();
}

export function escolherCasa(i: number) {
  if (i >= 0 && i < estado.chute.length) { estado.sel = i; mudou(); }
}
/** Troca a cor da casa escolhida (hex inválido é ignorado). */
export function mudarCor(hex: string, i = estado.sel) {
  const rgb = hexParaRgb(hex);
  if (!rgb || i < 0 || i >= estado.chute.length || estado.partida?.fase !== 'montando') return;
  estado.ultima = rgbParaHex(rgb);
  estado.chute = estado.chute.map((c, j) => (j === i ? estado.ultima : c));
  mudou();
}
/** Todas as casas têm cor (dá pra confirmar). */
export const tudoPintado = (): boolean => estado.chute.length > 0 && estado.chute.every(c => c !== null);

/** "Confirmar paleta": nota da rodada. */
export function confirmar() {
  const p = estado.partida;
  if (!p || p.fase !== 'montando' || !tudoPintado()) return;
  estado.partida = responder(p, estado.chute as string[]);
  const base = estado.partida;
  adiantada = temProxima(base) ? { base, r: sortear(base.cfg, usadosEm(base)) } : null;
  mudou();
}

/** Próxima rodada, ou o resumo depois da última (registra o recorde). */
export function seguir() {
  const p = estado.partida;
  if (!p || p.fase !== 'resultado' || estado.preparando) return;
  if (temProxima(p)) {
    const pronta = adiantada?.base === p ? adiantada.r : null;
    adiantada = null;
    void preparar(r => { estado.partida = proximaRodada(estado.partida!, r); }, pronta);
    return;
  }
  estado.partida = encerrar(p);
  const { salvo: s, recorde, anterior } = registrarPartida(tudo(), p.cfg, notas(p), hoje());
  gravar(s);
  estado.fim = { recorde, anterior };
  mudou();
}

/** "Abandonar" ou "Mudar configuração": volta pra configuração (partida pela metade não conta). */
export function sair() {
  geracao++;
  adiantada = null;
  if (relogio) clearTimeout(relogio);
  relogio = null;
  estado.partida = null;
  estado.preparando = false;
  estado.erro = '';
  estado.fim = null;
  mudou();
}

/** Dia local (AAAA-MM-DD). */
function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
