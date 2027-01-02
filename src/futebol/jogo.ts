// O que define uma partida, igual sem sala e na sala: as regras escolhidas, os elencos com atributos e o resumo do fim.
import type { Entry } from '../types';
import { sortearAtributos } from './atributos';
import { NIVEIS, Partida, type GolFeito, type Nivel } from './partida';
import { limparPlacas } from './placas';
import { vencedor } from './regras';
import type { Sorte } from './sorte';
import { POR_TIME, type Atributos, type Time } from './tipos';

/** Versão do que viaja na rede (quadros e campo): aparelho com outra veria outra coisa. Mudou algo aqui, some 1. */
export const VERSAO_FUTEBOL = 1;
export const MINUTOS = [1, 2, 3, 5] as const;
/** com menos gente que isto por time, impedimento não faz sentido */
export const IMPEDIMENTO_DE = 5;
export interface RegrasFut { n: number; minutos: number; nivel: Nivel; faltas: boolean; impedimento: boolean; penaltis: boolean; /** mensagens das placas em volta do campo */ placas: string[] }
export function validarRegras(c: Partial<RegrasFut> | null | undefined): RegrasFut {
  const n = Math.round(Number(c?.n));
  return {
    n: Number.isFinite(n) && c?.n !== undefined ? Math.max(POR_TIME.min, Math.min(POR_TIME.max, n)) : POR_TIME.def,
    minutos: (MINUTOS as readonly unknown[]).includes(c?.minutos) ? c!.minutos! : 2, nivel: NIVEIS.includes(c?.nivel as Nivel) ? c!.nivel! : 'normal',
    faltas: c?.faltas !== false, impedimento: c?.impedimento !== false, penaltis: c?.penaltis !== false, placas: limparPlacas(c?.placas),
  };
}
export interface Elenco { e: Entry; at: Atributos }
export const comAtributos = (t: readonly Entry[], r: Sorte): Elenco[] => t.map(e => ({ e, at: sortearAtributos(e.fr, r) }));
/** O tamanho de time que vale: cabe todo mundo de cada lado, mais o goleiro. */
export const porTimeCom = (n: number, pessoas: readonly Time[]) => Math.min(POR_TIME.max, Math.max(n, ...[0, 1].map(t => pessoas.filter(p => p === t).length + 1)));

export function criarPartida(r: RegrasFut, times: readonly [readonly Elenco[], readonly Elenco[]], pessoas: readonly Time[], semente: number): Partida {
  return new Partida({
    times, pessoas, semente, duracao: r.minutos * 60, nivel: r.nivel, faltas: r.faltas, impedimento: r.impedimento && Math.min(times[0].length, times[1].length) >= IMPEDIMENTO_DE,
    empate: r.penaltis ? 'penaltis' : 'empate',
  });
}
/** segundos que o apito final fica na tela antes do resumo */
export const FIM_NA_TELA = 3.5;
export interface ResumoFut { placar: [number, number]; vence: Time | null; disputa: [boolean[], boolean[]] | null; gols: GolFeito[]; numeros: Partida['numeros'] }
export const resumir = (p: Partida): ResumoFut => structuredClone({ placar: p.placar, vence: vencedor(p), disputa: p.disputa?.cob ?? null, gols: p.gols, numeros: p.numeros });
