// Mata-mata de fichas (os times do Time dos sonhos e as criaturas do Frankenstein; serve pra qualquer modo em que cada
// um monta uma ficha e a sala vota na melhor). As fichas entram pelos ids dos donos, em ordem sorteada; com número ímpar, uma passa direto (e na fase
// seguinte entra primeiro, então ninguém passa direto duas vezes seguidas). Cada duelo é votado por quem o modo disser
// (todos no ar, inclusive os donos); empate, ou duelo sem ninguém pra votar, vai pra roleta; com a roleta nas rodadas
// ligada, o host também pode girar. Ficha cujo dono saiu da sala (removido pelo host) perde por W.O. e sai da chave.
// Pontos (CHAVE_PONTOS): duelo vencido e campeã; W.O. e passar direto não contam.
// Lógica pura, como o resto da sala: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import { planSpin } from '../core/spin';
import { nomeEtapa } from './batizado';
import type { ChaveDuelo, ChaveEtapa, ChaveVista, Ctx, DueloVisto, FichaVista, MataMata, RoomState } from './types';

export const CHAVE_PONTOS = { duelo: 1, campea: 2 } as const;

/** O que a chave precisa do modo. */
export interface ChaveIO {
  /** o dono ainda está na sala (senão a ficha dele perde por W.O.); também apaga o voto de quem saiu */
  naSala: (id: string) => boolean;
  /** quem pode votar agora (ids) */
  eleitores: () => string[];
  /** soma pontos pro dono */
  somar: (id: string, n: number) => void;
}

export const novaChave = (): MataMata => ({ etapas: [], atual: 0, campeao: null, fim: false });

/** Duelo da vez (o aberto, ou o que acabou de decidir, esperando o host seguir); null fora do mata-mata. */
export function dueloDaVez(m: MataMata): ChaveDuelo | null {
  if (m.fim) return null;
  return m.etapas[m.etapas.length - 1]?.duelos[m.atual] ?? null;
}

/** Começa a chave com estas fichas (sorteia a ordem). Menos de 2: a única (se houver) já é a campeã. */
export function abrirChave(s: RoomState, m: MataMata, ids: readonly string[], ctx: Ctx, io: ChaveIO): void {
  Object.assign(m, novaChave());
  const ordem = shuffle([...ids], ctx.rand);
  if (ordem.length < 2) coroar(m, ordem[0] ?? null, io);
  else abrirEtapa(s, m, ordem, ctx, io);
}

function abrirEtapa(s: RoomState, m: MataMata, ids: string[], ctx: Ctx, io: ChaveIO) {
  const duelos: ChaveDuelo[] = [];
  for (let i = 0; i + 1 < ids.length; i += 2) {
    duelos.push({ seq: 0, a: ids[i] as string, b: ids[i + 1] as string, w: null, votos: {}, como: null, giro: null });
  }
  const etapa: ChaveEtapa = { ids, duelos, folga: ids.length % 2 ? (ids[ids.length - 1] as string) : null };
  m.etapas.push(etapa);
  irPara(s, m, 0, ctx, io);
}

/** Abre o próximo duelo ainda sem vencedor a partir de `desde` (W.O. no caminho fica decidido); sem nenhum, fecha a fase. */
function irPara(s: RoomState, m: MataMata, desde: number, ctx: Ctx, io: ChaveIO) {
  const e = m.etapas[m.etapas.length - 1];
  if (!e) return;
  for (let i = desde; i < e.duelos.length; i++) {
    const d = e.duelos[i] as ChaveDuelo;
    if (!d.w && (!io.naSala(d.a) || !io.naSala(d.b))) wo(d, io);
    if (d.w) continue;
    m.atual = i;
    d.seq = s.nextSeq++;
    // ninguém no ar pra votar: a roleta decide
    if (!io.eleitores().length) apurar(s, d, ctx, io);
    return;
  }
  fecharEtapa(s, m, ctx, io);
}

/** Fase decidida: quem passou direto entra primeiro na próxima; sobrou uma, é a campeã. */
function fecharEtapa(s: RoomState, m: MataMata, ctx: Ctx, io: ChaveIO) {
  const e = m.etapas[m.etapas.length - 1] as ChaveEtapa;
  const vivos = [...(e.folga ? [e.folga] : []), ...e.duelos.map(d => d.w as string)].filter(id => io.naSala(id));
  if (vivos.length >= 2) abrirEtapa(s, m, vivos, ctx, io);
  else coroar(m, vivos[0] ?? null, io);
}

function coroar(m: MataMata, id: string | null, io: ChaveIO) {
  m.campeao = id;
  m.fim = true;
  if (id) io.somar(id, CHAVE_PONTOS.campea);
}

/** O dono de um lado saiu da sala: o outro passa, sem ponto (os dois saíram: nenhum passa). */
function wo(d: ChaveDuelo, io: ChaveIO) {
  d.w = io.naSala(d.a) ? d.a : d.b;
  d.como = 'wo';
}

/** Roleta entre as duas fichas: o mesmo plano pra todos (a animação é igual em todos os aparelhos). */
function girar(s: RoomState, d: ChaveDuelo, ctx: Ctx) {
  const { start, total } = planSpin(2, ctx.rand);
  d.giro = { id: s.nextSeq++, among: [0, 1], start, total, at: ctx.now };
  d.w = (start + total) % 2 === 0 ? d.a : d.b;
}

/** Decide o duelo: mais votada; empate (ou ninguém votou) vai pra roleta. A vencedora ganha o ponto do duelo. */
function apurar(s: RoomState, d: ChaveDuelo, ctx: Ctx, io: ChaveIO) {
  const votos = Object.values(d.votos);
  const va = votos.filter(v => v === 0).length, vb = votos.length - va;
  if (va !== vb) {
    d.w = va > vb ? d.a : d.b;
    d.como = 'votos';
  } else {
    girar(s, d, ctx);
    d.como = va + vb ? 'empate' : 'sorteio';
  }
  io.somar(d.w as string, CHAVE_PONTOS.duelo);
}

/** Voto numa das duas fichas (dá pra trocar até a votação fechar). Vale votar na própria. */
export function chaveVoto(s: RoomState, m: MataMata, a: { id: string; seq: number; idx: number }, ctx: Ctx, io: ChaveIO): boolean {
  const d = dueloDaVez(m);
  if (!d || d.w || a.seq !== d.seq || (a.idx !== 0 && a.idx !== 1)) return false;
  if (!io.eleitores().includes(a.id) || d.votos[a.id] === a.idx) return false;
  d.votos[a.id] = a.idx;
  chaveConferir(s, m, ctx, io);
  return true;
}

/** O host fecha a votação do duelo com os votos que já tem. */
export function chaveFechar(s: RoomState, m: MataMata, ctx: Ctx, io: ChaveIO): boolean {
  const d = dueloDaVez(m);
  if (!d || d.w) return false;
  apurar(s, d, ctx, io);
  return true;
}

/** O host gira a roleta no duelo (só com a roleta nas rodadas ligada); a vencedora ganha o ponto do duelo. */
export function chaveGirar(s: RoomState, m: MataMata, ctx: Ctx, io: ChaveIO): boolean {
  const d = dueloDaVez(m);
  if (!s.cfg.roulette || !d || d.w) return false;
  girar(s, d, ctx);
  d.como = 'roleta';
  io.somar(d.w as string, CHAVE_PONTOS.duelo);
  return true;
}

/** O host segue: próximo duelo, próxima fase ou a campeã (aí `m.fim`). */
export function chaveSeguir(s: RoomState, m: MataMata, ctx: Ctx, io: ChaveIO): boolean {
  const d = dueloDaVez(m);
  if (!d || !d.w) return false;
  irPara(s, m, m.atual + 1, ctx, io);
  return true;
}

/** Fecha a votação sozinha quando todos que podem votar votaram. */
export function chaveConferir(s: RoomState, m: MataMata, ctx: Ctx, io: ChaveIO): void {
  const d = dueloDaVez(m);
  if (d && !d.w && io.eleitores().every(id => Object.hasOwn(d.votos, id))) apurar(s, d, ctx, io);
}

/**
 * Alguém entrou, voltou, caiu ou saiu: ficha de quem saiu da sala perde por W.O. (nos duelos ainda abertos da fase), o
 * voto de quem saiu sai da contagem e a votação pode fechar (quem faltava caiu).
 */
export function chaveMudou(s: RoomState, m: MataMata, ctx: Ctx, io: ChaveIO): void {
  const e = m.etapas[m.etapas.length - 1];
  if (m.fim || !e) return;
  for (const d of e.duelos) if (!d.w && (!io.naSala(d.a) || !io.naSala(d.b))) wo(d, io);
  const d = dueloDaVez(m);
  if (d && !d.w) for (const id of Object.keys(d.votos)) if (!io.naSala(id)) delete d.votos[id];
  chaveConferir(s, m, ctx, io);
}

/** Duelos que a ficha venceu (W.O. não conta). */
export const vitoriasDe = (m: MataMata, id: string): number =>
  m.etapas.reduce((n, e) => n + e.duelos.filter(d => d.w === id && d.como !== 'wo').length, 0);

/** Os donos das fichas que entraram na chave, na ordem sorteada. */
export const idsDaChave = (m: MataMata): string[] => [...(m.etapas[0]?.ids ?? (m.campeao ? [m.campeao] : []))];

/**
 * O nome de cada ficha como aparece (`pares`: dono e o nome dado, ou o padrão), na ordem; nome repetido (sem diferença
 * de maiúscula) ganha " (2)", " (3)"...
 */
export function nomesDasFichas(pares: Iterable<readonly [string, string]>): Map<string, string> {
  const out = new Map<string, string>();
  const vistos: string[] = [];
  for (const [id, base] of pares) {
    let nome = base;
    for (let n = 2; vistos.includes(nome.toLocaleLowerCase('pt-BR')); n++) nome = `${base} (${n})`;
    vistos.push(nome.toLocaleLowerCase('pt-BR'));
    out.set(id, nome);
  }
  return out;
}

/** As fichas da chave pra galeria do fim: a campeã primeiro, depois as de mais vitórias (empate: ordem da chave). */
export function galeriaDaChave<F extends FichaVista>(m: MataMata, ficha: (id: string) => F): F[] {
  return idsDaChave(m)
    .map((id, i) => ({ f: ficha(id), i, campea: id === m.campeao }))
    .sort((x, y) => Number(y.campea) - Number(x.campea) || y.f.vitorias - x.f.vitorias || x.i - y.i)
    .map(x => x.f);
}

/**
 * O duelo da vez e a chave como cada jogador vê: `ficha` monta o que aparece de cada lado (sem o dono, até o fim) e
 * `nome` o nome da ficha na chave. Com voto secreto, sem quem votou em quem.
 */
export function chaveVisao<F extends FichaVista>(
  s: RoomState, m: MataMata, pid: string, now: number,
  o: { eleitores: string[]; ficha: (id: string) => F; nome: (id: string) => string },
): { duelo: DueloVisto<F> | null; atual: number; chave: ChaveVista[] } {
  const d = dueloDaVez(m);
  const e = m.etapas[m.etapas.length - 1];
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? '';
  const lado = (i: 0 | 1) => (d ? Object.keys(d.votos).filter(id => d.votos[id] === i) : []);
  const votos = d ? Object.values(d.votos) : [];
  return {
    duelo: d && e
      ? {
          seq: d.seq,
          titulo: `${nomeEtapa(e.ids.length)}${e.duelos.length > 1 ? ` · duelo ${m.atual + 1} de ${e.duelos.length}` : ''}`,
          fichas: [o.ficha(d.a), o.ficha(d.b)],
          possoVotar: o.eleitores.includes(pid),
          mine: Object.hasOwn(d.votos, pid) ? (d.votos[pid] as 0 | 1) : null,
          podem: o.eleitores.length,
          votaram: o.eleitores.filter(id => Object.hasOwn(d.votos, id)).length,
          resultado: d.w && d.como
            ? {
                w: d.w === d.a ? 0 : 1,
                votos: [votos.filter(v => v === 0).length, votos.filter(v => v === 1).length],
                como: d.como,
                giro: d.giro ? { ...d.giro, among: [...d.giro.among], age: now - d.giro.at } : null,
                quem: s.cfg.secret ? null : [lado(0).map(apelido).filter(Boolean), lado(1).map(apelido).filter(Boolean)],
              }
            : null,
        }
      : null,
    atual: m.atual,
    chave: m.etapas.map(x => ({
      titulo: nomeEtapa(x.ids.length),
      duelos: x.duelos.map(y => ({ a: o.nome(y.a), b: o.nome(y.b), w: y.w === null ? null : y.w === y.a ? 0 : 1, wo: y.como === 'wo' })),
      folga: x.folga ? o.nome(x.folga) : null,
    })),
  };
}
