// Telefone sem fio (só online): cada jogador começa uma corrente desenhando um personagem sorteado (vê o nome e a
// imagem). Na etapa seguinte, cada desenho vai pro próximo jogador, que escreve o que acha que é; o seguinte desenha
// esse texto; e assim por diante, alternando, até a corrente passar por todo mundo. No fim, as correntes são mostradas
// passo a passo (o host avança). Sem pontos: é pra rir.
// A corrente c, na etapa k, é de jogadores[(c + k) % n]. Os desenhos (imagens) ficam no runtime do host: cada um vai
// só pra quem precisa dele (o próximo da corrente) e, na apresentação, pra todos. Aqui só se conta quem mandou.
// Na etapa 0, antes de mandar o desenho, cada um pode trocar o personagem da própria corrente (trocas.ts).
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now.
import type { Entry, FranchiseKey, Item } from '../types';
import type { Ctx, OnlineConfig, RoomState, TelefoneGame, TelefoneView } from './types';
import { sortearOutro, TROCAS_MAX, trocaSozinho, type TrocaIO } from './trocas';
import { limparLivre } from './texto';

export const TEL_TEMPOS_DESENHO = [60, 90, 120, 180, 0] as const;
export const TEL_TEMPOS_TEXTO = [20, 30, 45, 60, 0] as const;
export const TEL_MIN_JOGADORES = 2;
/** folga depois do prazo pros envios do último segundo */
export const TEL_GRACA_MS = 3000;
export const TEL_ENCERRAR_MS = 3000;
export const MAX_TEL_TEXTO = 120;
export const TEL_PADRAO: OnlineConfig['telefone'] = { frs: ['pokemon', 'digimon'], tempoDesenho: 90, tempoTexto: 30 };

export interface TelIO extends TrocaIO {
  label: (k: FranchiseKey) => string;
}

export function telSettings(c: Partial<OnlineConfig['telefone']> | null | undefined): OnlineConfig['telefone'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...TEL_PADRAO.frs];
  return {
    frs,
    // a tela oferece TEL_TEMPOS_DESENHO; dentro do Desenho vale o tempo dele (0 = sem limite)
    tempoDesenho: c?.tempoDesenho === 0 || (typeof c?.tempoDesenho === 'number' && Number.isInteger(c.tempoDesenho) && c.tempoDesenho >= 20 && c.tempoDesenho <= 600)
      ? c.tempoDesenho : TEL_PADRAO.tempoDesenho,
    tempoTexto: (TEL_TEMPOS_TEXTO as readonly number[]).includes(c?.tempoTexto as number) ? (c?.tempoTexto as number) : TEL_PADRAO.tempoTexto,
  };
}

/** Chave da imagem do desenho da corrente c na etapa k (no runtime e na loja de imagens de cada aparelho). */
export const chaveTel = (c: number, k: number) => `t${c}e${k}`;
/** As imagens do Telefone ficam na loja de imagens sob esta "partida". */
export const PARTIDA_TEL = 0;
/** Etapas pares são desenho (a 0 desenha o personagem); ímpares, texto. */
export const tipoDaEtapa = (k: number): 'desenho' | 'texto' => (k % 2 === 0 ? 'desenho' : 'texto');

/**
 * O texto de uma etapa como o host guarda: espaços viram um só, sem o que não aparece, até MAX_TEL_TEXTO caracteres
 * ('' = não vale). A tela compara com isto pra saber se o texto do campo é o que já está valendo.
 */
export const limparTexto = (s: string) => limparLivre(s, MAX_TEL_TEXTO);
/** a chave é de uma imagem do Telefone (as do Desenho são "q1", "q2"...)? */
export const ehChaveTel = (k: string) => /^t\d+e\d+$/.test(k);
const jogo = (s: RoomState): TelefoneGame | null => (s.game?.mode === 'telefone' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
/** de quem é a corrente c na etapa k */
export const donoDaEtapa = (g: TelefoneGame, c: number, k: number) => g.jogadores[(c + k) % g.jogadores.length] as string;
/** a corrente que o jogador faz na etapa k (-1 = não joga) */
export function cadeiaDe(g: TelefoneGame, pid: string, k: number): number {
  const i = g.jogadores.indexOf(pid);
  if (i < 0) return -1;
  const n = g.jogadores.length;
  return (((i - k) % n) + n) % n;
}

export function startTelefone(s: RoomState, ctx: Ctx, io: TelIO): boolean {
  const cfg = telSettings(s.cfg.telefone);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  const jogadores = online(s).map(p => p.id);
  if (jogadores.length < TEL_MIN_JOGADORES) return aviso(`O Telefone sem fio precisa de pelo menos ${TEL_MIN_JOGADORES} jogadores no ar.`);
  // um personagem diferente pra cada corrente (o saco da sala evita repetir)
  const frs = cfg.frs.filter(k => ctx.lists[k]?.length);
  const cadeias = jogadores.map(() => {
    const k = frs[Math.floor(ctx.rand() * frs.length)] as string;
    return { alvo: io.sortear(s, ctx, k, ctx.lists[k] as Item[]), itens: [], trocas: 0 };
  });
  const g: TelefoneGame = {
    mode: 'telefone', frs: cfg.frs, tempoDesenho: cfg.tempoDesenho, tempoTexto: cfg.tempoTexto,
    jogadores, passo: 'jogando', etapa: 0, prazo: 0, encerrando: false, cadeias,
    mostra: { cadeia: 0, item: 0 },
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
    lote: PARTIDA_TEL,
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  abrirEtapa(g, 0, ctx);
  return true;
}

function abrirEtapa(g: TelefoneGame, k: number, ctx: Ctx) {
  g.etapa = k;
  const tipo = tipoDaEtapa(k);
  g.cadeias.forEach((c, i) => { c.itens[k] = { autor: donoDaEtapa(g, i, k), tipo, texto: '', enviado: false }; });
  const t = tipo === 'desenho' ? g.tempoDesenho : g.tempoTexto;
  g.prazo = t > 0 ? ctx.now + t * 1000 : 0;
  g.encerrando = false;
}

function fecharEtapa(g: TelefoneGame, ctx: Ctx) {
  if (g.etapa + 1 >= g.jogadores.length) {
    g.passo = 'mostrar';
    g.mostra = { cadeia: 0, item: 0 };
    g.prazo = 0;
    g.encerrando = false;
    return;
  }
  abrirEtapa(g, g.etapa + 1, ctx);
}

/**
 * O passo do jogador: o texto (etapa de texto) ou "mandei o desenho" (a imagem foi pro runtime). Dá pra mandar de novo.
 * Na etapa 0, desenho de antes de trocar o personagem (`troca` diferente da conta da corrente) não vale.
 */
export function telEnviar(s: RoomState, a: { id: string; etapa: number; texto: string; desenho: boolean; troca?: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'jogando' || a.etapa !== g.etapa) return false;
  const c = cadeiaDe(g, a.id, g.etapa);
  const item = c >= 0 ? g.cadeias[c]?.itens[g.etapa] : undefined;
  if (!item) return false;
  if (g.etapa === 0 && a.troca !== undefined && a.troca !== g.cadeias[c]?.trocas) return false;
  if (item.tipo === 'texto') {
    const texto = typeof a.texto === 'string' ? limparTexto(a.texto) : '';
    if (!texto || a.desenho || (item.enviado && item.texto === texto)) return false;
    item.texto = texto;
  } else if (!a.desenho) return false;
  item.enviado = true;
  conferir(s, g, ctx);
  return true;
}

/** Fecha a etapa quando todos (no ar) mandaram. */
function conferir(s: RoomState, g: TelefoneGame, ctx: Ctx) {
  if (g.passo !== 'jogando') return;
  const on = new Set(online(s).map(p => p.id));
  const faltam = g.cadeias.some((c) => {
    const it = c.itens[g.etapa];
    return it && !it.enviado && on.has(it.autor);
  });
  if (!faltam) fecharEtapa(g, ctx);
}

/** Relógio do host: acabou o tempo da etapa (com folga pros envios do último segundo). */
export function telTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'jogando' || g.prazo <= 0 || ctx.now < g.prazo + TEL_GRACA_MS) return false;
  fecharEtapa(g, ctx);
  return true;
}

/** O host encerra a etapa: todos têm uns segundos pra mandar o que fizeram. */
export function telPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'jogando' || g.encerrando) return false;
  g.encerrando = true;
  g.prazo = ctx.now + TEL_ENCERRAR_MS;
  return true;
}

/** Apresentação: o host mostra o próximo passo (ou a próxima corrente, ou acaba). */
export function telNext(s: RoomState): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'mostrar') return false;
  const c = g.cadeias[g.mostra.cadeia];
  if (c && g.mostra.item + 1 < c.itens.length) g.mostra = { ...g.mostra, item: g.mostra.item + 1 };
  else if (g.mostra.cadeia + 1 < g.cadeias.length) g.mostra = { cadeia: g.mostra.cadeia + 1, item: 0 };
  else g.passo = 'fim';
  return true;
}

/** A corrente que o jogador pode trocar agora: a dele, na etapa 0, antes de mandar o desenho (-1 = nenhuma). */
function corrente0(g: TelefoneGame, pid: string): number {
  if (g.passo !== 'jogando' || g.etapa !== 0 || g.encerrando) return -1;
  const c = cadeiaDe(g, pid, 0);
  const item = c >= 0 ? g.cadeias[c]?.itens[0] : undefined;
  return item && !item.enviado ? c : -1;
}

/**
 * O dono troca o personagem da própria corrente (etapa 0, antes de mandar o desenho; até TROCAS_MAX por corrente).
 * O novo evita os personagens das outras correntes e `usados` (das partidas anteriores do Desenho). O tempo da etapa
 * é de todos e continua.
 */
export function telTrocar(s: RoomState, a: { id: string; vez: number; troca: number }, ctx: Ctx, io: TelIO, usados: readonly Entry[] = []): boolean {
  const g = jogo(s);
  if (!g || a.vez !== 0) return false;
  const c = corrente0(g, a.id);
  const cad = c >= 0 ? g.cadeias[c] : undefined;
  if (!cad || a.troca !== cad.trocas || cad.trocas >= TROCAS_MAX) return false;
  const novo = sortearOutro(s, ctx, io, g.frs, cad.alvo, [...g.cadeias.map(x => x.alvo), ...usados]);
  if (!novo) return false;
  cad.alvo = novo;
  cad.trocas++;
  return true;
}

export function telMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) g.apelidos[p.id] = p.name;
  conferir(s, g, ctx);
}

/** Pro runtime: a imagem que o jogador mandou nesta etapa vale (é etapa de desenho e é a vez dele)? Devolve a chave. */
export function telChaveDoEnvio(s: RoomState, pid: string, etapa: number): string | null {
  const g = jogo(s);
  if (!g || g.passo !== 'jogando' || etapa !== g.etapa || tipoDaEtapa(etapa) !== 'desenho') return null;
  const c = cadeiaDe(g, pid, etapa);
  return c >= 0 ? chaveTel(c, etapa) : null;
}

/** Pro runtime: quais imagens cada jogador precisa agora (o desenho que vai descrever), ou todas na apresentação. */
export function telImagensPara(s: RoomState, pid: string): string[] {
  const g = jogo(s);
  if (!g) return [];
  if (g.passo !== 'jogando') {
    return g.cadeias.flatMap((c, ci) => c.itens.flatMap((it, k) => (it.tipo === 'desenho' && it.enviado ? [chaveTel(ci, k)] : [])));
  }
  if (tipoDaEtapa(g.etapa) !== 'texto') return [];
  const c = cadeiaDe(g, pid, g.etapa);
  return c >= 0 && g.cadeias[c]?.itens[g.etapa - 1]?.enviado ? [chaveTel(c, g.etapa - 1)] : [];
}

export function telView(s: RoomState, g: TelefoneGame, pid: string, now: number): TelefoneView {
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const c = g.passo === 'jogando' ? cadeiaDe(g, pid, g.etapa) : -1;
  const item = c >= 0 ? g.cadeias[c]?.itens[g.etapa] : undefined;
  let tarefa: TelefoneView['tarefa'] = null;
  if (item && c >= 0) {
    const ant = g.etapa > 0 ? g.cadeias[c]!.itens[g.etapa - 1] : undefined;
    const base: NonNullable<TelefoneView['tarefa']>['base'] = g.etapa === 0
      ? { de: 'alvo', alvo: { ...g.cadeias[c]!.alvo } }
      : ant?.tipo === 'texto' ? { de: 'texto', texto: ant.texto || '(não escreveram nada)' }
      // desenho que não veio: chave vazia (a tela diz que não desenharam nada)
      : { de: 'desenho', chave: ant?.enviado ? chaveTel(c, g.etapa - 1) : '' };
    const trocas = g.etapa === 0 ? g.cadeias[c]!.trocas : 0;
    tarefa = {
      cadeia: c, tipo: item.tipo, base, enviado: item.enviado,
      ...(item.tipo === 'texto' && item.enviado ? { texto: item.texto } : {}),
      ...(trocas > 0 ? { trocas } : {}),
    };
  }
  const minha = corrente0(g, pid);
  const mostrando = g.passo !== 'jogando';
  // "Mandaram X de N": N = quem faz esta etapa e está no ar; X = desses, quem já mandou (quem caiu não segura a etapa)
  const on = new Set(online(s).map(p => p.id));
  const autores = g.cadeias.flatMap(x => {
    const it = x.itens[g.etapa];
    return it && on.has(it.autor) ? [it] : [];
  });
  // a etapa tem prazo: depois dele, na folga pros envios do último segundo, `restante` é 0 mas o relógio continua (0 s)
  const relogio = g.passo === 'jogando' && g.prazo > 0;
  return {
    mode: 'telefone',
    lote: g.lote,
    passo: g.passo,
    etapa: g.etapa,
    etapas: g.jogadores.length,
    restante: relogio ? Math.max(0, g.prazo - now) : 0,
    relogio,
    encerrando: g.encerrando,
    tarefa,
    enviados: autores.filter(it => it.enviado).length,
    autores: autores.length,
    jogadores: g.jogadores.length,
    // na apresentação, só até onde o host já mostrou (no fim, tudo)
    cadeias: mostrando
      ? g.cadeias.flatMap((x, ci) => {
          if (g.passo === 'mostrar' && ci > g.mostra.cadeia) return [];
          const ate = g.passo === 'fim' || ci < g.mostra.cadeia ? x.itens.length : g.mostra.item + 1;
          return [{
            dono: apelido(g.jogadores[ci] as string),
            alvo: { ...x.alvo },
            itens: x.itens.slice(0, ate).map((it, k) => ({ autor: apelido(it.autor), tipo: it.tipo, texto: it.texto, chave: it.tipo === 'desenho' && it.enviado ? chaveTel(ci, k) : '' })),
          }];
        })
      : [],
    mostra: { ...g.mostra },
    troca: minha >= 0 ? trocaSozinho(g.cadeias[minha]!.trocas, 0) : null,
  };
}
