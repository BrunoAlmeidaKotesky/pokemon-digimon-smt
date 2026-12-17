// Recordes e configuração do modo Paleta, em localStorage['pdx-paleta-v1'] (chave só dele; as outras não mudam).
// Recorde = a melhor média por rodada (0 a 10) numa partida inteira, separado por dificuldade (cores e segundos),
// porque 3 cores em 8 s é bem mais fácil que 5 cores em 3 s. Leitura tolerante: valor estragado vira padrão.
import { CORES, OLHAR, RODADAS, type Config } from './partida.ts';

export const PALETA_KEY = 'pdx-paleta-v1';

export interface Recorde {
  /** média por rodada (0 a 10) */
  media: number;
  /** soma das notas */
  total: number;
  rodadas: number;
  /** dia da partida (AAAA-MM-DD) */
  data: string;
}
export interface Salvo {
  v: 1;
  /** última configuração usada */
  cfg: Config | null;
  /** por dificuldade: chaveRecorde(cores, olhar) */
  recordes: Record<string, Recorde>;
  /** partidas terminadas */
  partidas: number;
}

export const vazio = (): Salvo => ({ v: 1, cfg: null, recordes: {}, partidas: 0 });
/** "4c-5s": 4 cores, 5 segundos. */
export const chaveRecorde = (cores: number, olhar: number): string => `${cores}c-${olhar}s`;

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const de = <T extends number>(lista: readonly T[], x: unknown, padrao: T): T => (lista.includes(x as T) ? (x as T) : padrao);

/** O que estava salvo, conferido campo a campo. */
export function lerSalvo(x: unknown): Salvo {
  const s = vazio();
  if (!x || typeof x !== 'object') return s;
  const o = x as Record<string, unknown>;
  const c = o.cfg as Record<string, unknown> | null | undefined;
  if (c && typeof c === 'object' && Array.isArray(c.frs)) {
    s.cfg = {
      frs: c.frs.filter((k): k is string => typeof k === 'string'),
      rodadas: de(RODADAS, c.rodadas, 5),
      cores: de(CORES, c.cores, 4),
      olhar: de(OLHAR, c.olhar, 5),
    };
  }
  if (o.recordes && typeof o.recordes === 'object') {
    for (const [k, r] of Object.entries(o.recordes as Record<string, unknown>)) {
      const v = r as Record<string, unknown> | null;
      if (/^\dc-\ds$/.test(k) && v && num(v.media) && num(v.total) && num(v.rodadas) && typeof v.data === 'string') {
        s.recordes[k] = { media: v.media, total: v.total, rodadas: v.rodadas, data: v.data };
      }
    }
  }
  if (num(o.partidas) && o.partidas >= 0) s.partidas = Math.floor(o.partidas);
  return s;
}

/**
 * Registra uma partida terminada: conta a partida e, se a média passou o recorde da dificuldade (empate não conta),
 * troca o recorde. Devolve o novo salvo, se bateu e o recorde anterior.
 */
export function registrarPartida(s: Salvo, cfg: Config, notas: readonly number[], data: string): { salvo: Salvo; recorde: boolean; anterior: Recorde | null } {
  const chave = chaveRecorde(cfg.cores, cfg.olhar);
  const anterior = s.recordes[chave] ?? null;
  const total = notas.reduce((a, b) => a + b, 0);
  const media = notas.length ? total / notas.length : 0;
  const recorde = notas.length > 0 && (!anterior || media > anterior.media + 1e-9);
  const recordes = recorde ? { ...s.recordes, [chave]: { media, total, rodadas: notas.length, data } } : s.recordes;
  return { salvo: { ...s, recordes, partidas: s.partidas + 1 }, recorde, anterior };
}
