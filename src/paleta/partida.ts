// Uma partida do modo Paleta, sem navegador: configuração, rodadas, resposta e soma. O sorteio e a leitura da imagem
// ficam em jogo.ts; aqui só entram personagens que já têm a paleta real e o mapa das regiões.
import type { Entry } from '../types';
import type { Resumo } from './extrair.ts';
import { comparar, notaDaRodada, type Par } from './nota.ts';
import type { MapaRegioes } from './regioes.ts';

export const RODADAS = [3, 5, 10] as const;
export const CORES = [3, 4, 5] as const;
/** Segundos que a imagem fica na tela. */
export const OLHAR = [3, 5, 8] as const;

export interface Config {
  /** franquias do sorteio (cada rodada sorteia uma delas e depois o personagem) */
  frs: string[];
  rodadas: number;
  /** cores da paleta (a real pode ter menos, se o personagem tiver menos cores distintas) */
  cores: number;
  olhar: number;
}
export const configPadrao = (frs: string[]): Config => ({ frs, rodadas: 5, cores: 4, olhar: 5 });

/** Fase da rodada: olhando a imagem, montando as cores, vendo a nota. */
export type Fase = 'olhando' | 'montando' | 'resultado';

export interface Rodada {
  alvo: Entry;
  /** endereço da imagem pra mostrar (já resolvido) */
  img: string;
  /** paleta real, da cor que mais ocupa área pra que menos ocupa: a cor `i` é a da região `i` (e da casa `i`) */
  real: Resumo;
  /** de qual região é cada pixel da figura (pra recolorir) */
  mapa: MapaRegioes;
  /** a cor que a pessoa pôs em cada casa (casa `i` = região `i`) */
  chute: string[] | null;
  /** uma comparação por região, na ordem da paleta real */
  pares: Par[] | null;
  nota: number | null;
}

export interface Partida {
  cfg: Config;
  /** as já jogadas e a da vez (a última) */
  rodadas: Rodada[];
  fase: Fase;
  /** a última rodada acabou e a tela mostra o resumo */
  fim: boolean;
}

/** Partida nova com a primeira rodada já pronta (olhando). */
export const novaPartida = (cfg: Config, r: Rodada): Partida => ({ cfg: { ...cfg, frs: [...cfg.frs] }, rodadas: [r], fase: 'olhando', fim: false });
export const rodadaAtual = (p: Partida): Rodada => p.rodadas[p.rodadas.length - 1]!;
/** Monta a rodada de um personagem com a paleta real e o mapa das regiões. */
export const novaRodada = (alvo: Entry, img: string, real: Resumo, mapa: MapaRegioes): Rodada => ({ alvo, img, real, mapa, chute: null, pares: null, nota: null });

/** A imagem sumiu: hora de montar as cores. */
export function esconder(p: Partida): Partida {
  return p.fase === 'olhando' ? { ...p, fase: 'montando' } : p;
}

/** Manda as cores montadas: compara cada casa com a cor real da região dela e dá a nota. Fora da fase de montar, nada muda. */
export function responder(p: Partida, chute: readonly string[]): Partida {
  if (p.fase !== 'montando' || p.fim) return p;
  const r = rodadaAtual(p);
  const pares = comparar(r.real.map(c => c.hex), chute);
  const nova: Rodada = { ...r, chute: [...chute], pares, nota: notaDaRodada(pares) };
  return { ...p, rodadas: [...p.rodadas.slice(0, -1), nova], fase: 'resultado' };
}

/** Ainda falta rodada? (vale depois do resultado da atual) */
export const temProxima = (p: Partida): boolean => p.rodadas.length < p.cfg.rodadas;

/** Próxima rodada (olhando), já com o personagem e a paleta. */
export function proxima(p: Partida, r: Rodada): Partida {
  if (p.fase !== 'resultado' || !temProxima(p)) return p;
  return { ...p, rodadas: [...p.rodadas, r], fase: 'olhando' };
}

/** Depois do resultado da última rodada: o resumo da partida. */
export function encerrar(p: Partida): Partida {
  return p.fase === 'resultado' && !temProxima(p) ? { ...p, fim: true } : p;
}

/** Notas das rodadas já respondidas. */
export const notas = (p: Partida): number[] => p.rodadas.flatMap(r => (r.nota === null ? [] : [r.nota]));
export const total = (p: Partida): number => notas(p).reduce((s, x) => s + x, 0);
/** Média por rodada (0 a 10) das respondidas; nenhuma = 0. */
export const media = (p: Partida): number => {
  const n = notas(p);
  return n.length ? total(p) / n.length : 0;
};
