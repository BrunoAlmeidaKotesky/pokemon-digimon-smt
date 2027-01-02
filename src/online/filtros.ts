// Filtro por franquia na sala online (gerações do Pokémon, partes do JoJo...): Campeonato, Draft, Ranking, Desenho,
// Camiseta (nas ideias), Top da galera, Time dos sonhos (quem dá pra escolher), Frankenstein (as ofertas), Tunado, Corrida de bolinhas, Pilote a bolinha e Empurra-empurra (quem dá pra escolher) e Futebol (só o sorteio das vagas que sobram) guardam o filtro na configuração do modo (`filtros`, opcional: configuração antiga não tem). O
// host aplica o filtro em todo sorteio do modo trocando as listas do ctx pelas filtradas (inclusive nas partidas de Ao
// vivo, Telefone sem fio e Monstro em partes do Desenho, que sorteiam com a configuração do Desenho). Lógica pura.
import { limparFiltros, type Filtros } from '../filtros/facetas';
import { listasComFiltro, problemaDoFiltro } from '../filtros/listas';
import type { Ctx, OnlineConfig, OnlineMode } from './types';

/** Modos da sala que têm filtro por franquia. */
export const MODOS_COM_FILTRO = ['cup', 'draft', 'rank', 'desenho', 'camiseta', 'galera', 'times', 'frank', 'tunado', 'corrida', 'pilotos', 'empurra', 'futebol'] as const;
type ModoComFiltro = (typeof MODOS_COM_FILTRO)[number];
const temFiltro = (m: OnlineMode): m is ModoComFiltro => (MODOS_COM_FILTRO as readonly string[]).includes(m);

/** Franquias e filtro do modo escolhido na sala (só das franquias do modo; modo sem filtro: nada). */
export function filtroDaSala(cfg: OnlineConfig): { frs: string[]; filtros: Filtros } {
  if (!temFiltro(cfg.mode)) return { frs: [], filtros: {} };
  const m = cfg[cfg.mode] as { frs?: unknown; filtros?: unknown } | undefined;
  const frs = Array.isArray(m?.frs) ? m.frs.filter((k): k is string => typeof k === 'string') : [];
  return { frs, filtros: limparFiltros(m?.filtros, frs) };
}

/** O ctx com as listas filtradas pelo modo da sala (sem filtro, o próprio ctx). */
export function ctxComFiltro(ctx: Ctx, cfg: OnlineConfig): Ctx {
  const { filtros } = filtroDaSala(cfg);
  // no Futebol o filtro vale só pro sorteio, que o aplica sozinho: quem escolhe pode pegar qualquer um
  if (cfg.mode === 'futebol') return ctx;
  if (!Object.keys(filtros).length) return ctx;
  return { ...ctx, lists: listasComFiltro(ctx.lists, filtros, ctx.catalogos ?? {}) };
}

/** O que impede o modo de começar por causa do filtro ('' = nada); `ctx` com as listas sem filtro. */
export function avisoDoFiltro(cfg: OnlineConfig, ctx: Ctx, rotulo: (fr: string) => string): string {
  const { frs, filtros } = filtroDaSala(cfg);
  return problemaDoFiltro(frs, ctx.lists, filtros, ctx.catalogos ?? {}, rotulo);
}

/**
 * Configuração salva ou recebida: o filtro de cada modo limpo (limparFiltros); filtro vazio sai. Sem nenhum `filtros`,
 * devolve o próprio objeto.
 */
export function limparFiltrosDaConfig<T extends Partial<OnlineConfig>>(cfg: T): T {
  let out = cfg;
  for (const m of MODOS_COM_FILTRO) {
    const c = cfg[m] as Record<string, unknown> | undefined;
    if (!c || typeof c !== 'object' || !('filtros' in c)) continue;
    const { filtros, ...resto } = c;
    const f = limparFiltros(filtros);
    out = { ...out, [m]: Object.keys(f).length ? { ...resto, filtros: f } : resto };
  }
  return out;
}
