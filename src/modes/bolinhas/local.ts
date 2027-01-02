// Corrida de bolinhas, Pilote a bolinha e Empurra-empurra sem sala: as mesmas regras da sala online (reduce e viewFor), rodando só neste
// aparelho, sem conexão com ninguém. Na corrida, uma ou mais pessoas jogam na mesma tela, uma de cada vez; na pilotada,
// uma pessoa corre contra adversários do computador; no Empurra-empurra, a rodada do host roda aqui mesmo, e os do
// computador vêm das próprias regras (empurra.ts).
import { useSyncExternalStore } from 'react';
import { Rivais, NIVEIS_RIVAIS, type NivelRivais } from '../../bolinhas/rivais';
import type { EstadoBolinha } from '../../bolinhas/tipos';
import { shuffle } from '../../core/random';
import { catalogosProntos } from '../../filtros/catalogos';
import { listaComFiltro } from '../../filtros/listas';
import { corSettings, corVenceu, inteiroEntre } from '../../online/corrida';
import { EMP_CPUS, empDePe, empSettings, empVenceu } from '../../online/empurra';
import { MesaEmpurra } from '../../online/empurra-mesa';
import { pilSettings, pilVenceu } from '../../online/pilotos';
import { createRoom, DEFAULT_CONFIG, MAX_NAME, reduce } from '../../online/room';
import type { Action, OnlineConfig, RoomState, RoomView } from '../../online/types';
import { viewFor } from '../../online/view';
import { app } from '../../state/app';
import type { Entry } from '../../types';
import type { Mesa } from './mesa';

export type ModoLocal = 'corrida' | 'pilotos' | 'empurra';
/** pessoas na mesma tela (corrida) e adversários do computador (pilotada) */
export const PESSOAS = { min: 1, max: 8, def: 1 } as const;
export const RIVAIS = { min: 0, max: 9, def: 5 } as const;
export interface CfgLocal {
  modo: ModoLocal;
  corrida: OnlineConfig['corrida'];
  pilotos: OnlineConfig['pilotos'];
  empurra: OnlineConfig['empurra'];
  pessoas: number;
  /** apelido de cada pessoa ('' = "Jogador N") */
  nomes: string[];
  rivais: number;
  nivel: NivelRivais;
}

const CHAVE = 'pdx-bolinhas';
/** sem sala, tem que ter contra quem jogar */
const soComRival = (c: OnlineConfig['empurra']): OnlineConfig['empurra'] => ({ ...c, cpus: Math.max(1, Math.min(EMP_CPUS.max, c.cpus)) });
function ler(): CfgLocal {
  let c: Partial<CfgLocal> = {};
  try { c = (JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Partial<CfgLocal> | null) ?? {}; } catch { /* configuração ilegível: a padrão */ }
  return {
    modo: c.modo === 'pilotos' || c.modo === 'empurra' ? c.modo : 'corrida',
    corrida: corSettings(c.corrida),
    pilotos: pilSettings(c.pilotos),
    empurra: soComRival(empSettings(c.empurra ?? { cpus: 5 })),
    pessoas: inteiroEntre(c.pessoas, PESSOAS),
    nomes: Array.isArray(c.nomes) ? c.nomes.slice(0, PESSOAS.max).map(n => (typeof n === 'string' ? n.slice(0, MAX_NAME) : '')) : [],
    rivais: inteiroEntre(c.rivais, RIVAIS),
    nivel: NIVEIS_RIVAIS.includes(c.nivel as NivelRivais) ? (c.nivel as NivelRivais) : 'normal',
  };
}

export const local = {
  cfg: ler(),
  /** a partida como quem está na vez vê; null = configuração */
  view: null as RoomView | null,
  /** por que não deu pra começar */
  aviso: '',
};
let recebido = 0;
let sala: RoomState | null = null;
let relogio: ReturnType<typeof setInterval> | null = null;

let version = 0;
const ouvintes = new Set<() => void>();
const assinar = (l: () => void) => { ouvintes.add(l); return () => { ouvintes.delete(l); }; };
export function useLocal() { useSyncExternalStore(assinar, () => version); return local; }
function emit() {
  recebido = Date.now();
  local.view = sala ? ver(sala, recebido) : null;
  version++;
  ouvintes.forEach(l => l());
}

export function mudarLocal(p: Partial<CfgLocal>) {
  local.cfg = { ...local.cfg, ...p };
  local.aviso = '';
  try { localStorage.setItem(CHAVE, JSON.stringify(local.cfg)); } catch { /* sem armazenamento */ }
  emit();
}
/** O nome de cada pessoa, sem repetir ("Ana", "Ana 2"). */
export function nomesDasPessoas(c: CfgLocal): string[] {
  if (c.pessoas === 1) return ['Você'];
  const usados: string[] = [];
  for (let i = 0; i < c.pessoas; i++) {
    const base = c.nomes[i]?.trim() || `Jogador ${i + 1}`;
    let n = base;
    for (let k = 2; usados.includes(n); k++) n = `${base} ${k}`;
    usados.push(n);
  }
  return usados;
}

// ---------- adversários do computador ----------
const CPU = 'cpu';
const ehCpu = (id: string) => id.startsWith(CPU);
let rivais: { corrida: number; inicio: number; r: Rivais } | null = null;
let minha: EstadoBolinha | null = null;
const posicoes = new Map<string, { e: EstadoBolinha; em: number }>();
const pil = () => (sala?.game?.mode === 'pilotos' && sala.game.passo === 'correr' ? sala.game : null);

/** Leva os adversários até agora. */
function moverRivais() {
  const g = pil();
  if (!g || !rivais || rivais.corrida !== g.corrida) return;
  const em = Date.now();
  rivais.r.avancar(em - rivais.inicio, g.batem ? minha : null);
  for (let i = 0; i < rivais.r.n; i++) posicoes.set(CPU + (i + 1), { e: rivais.r.estado(i), em });
}
function anotarChegadas(agora: number) {
  for (let i = 0; rivais && i < rivais.r.n; i++) {
    const g = pil(), ms = rivais.r.chegou(i), id = CPU + (i + 1);
    if (g && ms !== null && g.chegadas[id] === undefined) aplicar({ type: 'pilChegou', id, jogo: g.jogo, corrida: g.corrida, ms }, Math.max(agora, g.inicio + ms));
  }
}

// ---------- Empurra-empurra ----------
const arena = new MesaEmpurra();
const emp = () => (sala?.game?.mode === 'empurra' && sala.game.passo === 'jogar' ? sala.game : null);
/** Leva a rodada até agora; quem caiu entra no estado. */
function andarEmpurra() {
  const quedas = arena.avancar(emp(), Date.now());
  if (quedas) agir(quedas);
}

// ---------- partida ----------
const ctx = (now: number) => ({
  rand: Math.random, now, lists: app.lists, catalogos: catalogosProntos(),
  progressos: { ...Object.fromEntries([...posicoes].map(([id, { e }]) => [id, e[6]])), ...(minha ? { p1: minha[6] } : {}) },
});
/** Aplica sem avisar a tela; devolve se mudou algo. */
function aplicar(a: Action, now = Date.now()): boolean {
  if (!sala) return false;
  const nova = reduce(sala, a, ctx(now));
  if (nova === sala) return false;
  sala = nova;
  arena.acompanhar(sala, now);
  const g = pil();
  if (g) {
    // contra o computador ninguém espera: quem joga termina a corrida no tempo dele (vale só o limite)
    g.prazo = 0;
    if (rivais?.corrida !== g.corrida) {
      minha = null;
      posicoes.clear();
      const n = g.pilotos.filter(ehCpu).length;
      rivais = { corrida: g.corrida, inicio: g.inicio, r: new Rivais(g.pista!, Math.floor(Math.random() * 2 ** 31), n, local.cfg.nivel) };
    }
  }
  return true;
}
const agir = (a: Action) => { if (aplicar(a)) emit(); };

/** Quem está na vez; '' = a tela é de todos. */
function vez(s: RoomState): string {
  const g = s.game, gente = s.players.filter(p => !ehCpu(p.id));
  if (gente.length === 1) return gente[0]!.id;
  if (g?.mode !== 'corrida') return '';
  if (g.passo === 'escolher') return gente.find(p => !g.prontos.includes(p.id))?.id ?? '';
  return g.passo === 'palpite' ? gente.find(p => !g.palpites[p.id])?.id ?? '' : '';
}
function ver(s: RoomState, now: number): RoomView {
  const me = vez(s);
  // quem está na vez também manda na partida
  return { ...viewFor(s, me, now), hostId: me };
}

export function comecarLocal() {
  sairLocal();
  const c = local.cfg, existe = (k: string) => app.avail.includes(k);
  const cfg: OnlineConfig = {
    ...DEFAULT_CONFIG, mode: c.modo,
    // a vez passa de mão em mão: sem relógio
    corrida: { ...c.corrida, frs: c.corrida.frs.filter(existe), tempoPalpite: 0 },
    pilotos: { ...c.pilotos, frs: c.pilotos.frs.filter(existe) },
    empurra: soComRival({ ...c.empurra, frs: c.empurra.frs.filter(existe) }),
  };
  const nomes = c.modo === 'corrida' ? nomesDasPessoas(c) : ['Você'];
  sala = createRoom('', { id: 'p1', name: nomes[0]! }, cfg);
  nomes.slice(1).forEach((name, i) => sala!.players.push({ id: `p${i + 2}`, name, host: false, online: true }));
  const cpus = c.modo === 'pilotos' ? sortearRivais(cfg.pilotos, c.rivais) : [];
  cpus.forEach((e, i) => sala!.players.push({ id: CPU + (i + 1), name: e.name, host: false, online: true }));
  aplicar({ type: 'start' });
  if (!sala.game) {
    local.aviso = sala.notice || 'Não deu pra começar.';
    sala = null;
    emit();
    return;
  }
  const jogo = sala.game.mode === 'pilotos' ? sala.game.jogo : 0;
  cpus.forEach((e, i) => aplicar({ type: 'pilEscolher', id: CPU + (i + 1), jogo, fr: e.fr, nome: e.name }));
  relogio = setInterval(passarTempo, 200);
  emit();
}
/** Um personagem diferente pra cada adversário, uma franquia de cada vez. */
function sortearRivais(c: OnlineConfig['pilotos'], n: number): Entry[] {
  const cats = catalogosProntos(), out: Entry[] = [];
  const filas = shuffle([...c.frs], Math.random).map(fr => shuffle([...listaComFiltro(fr, app.lists[fr] ?? [], c.filtros, cats[fr])], Math.random).map((it): Entry => ({ ...it, fr })));
  while (out.length < n && filas.some(f => f.length)) {
    for (const f of filas) {
      const e = f.pop();
      if (e && out.length < n && !out.some(x => x.name === e.name)) out.push(e);
    }
  }
  return out;
}
export function sairLocal() {
  if (relogio) clearInterval(relogio);
  relogio = null;
  sala = null;
  rivais = null;
  arena.limpar();
  minha = null;
  posicoes.clear();
  local.aviso = '';
  emit();
}

function passarTempo() {
  const g = sala?.game, agora = Date.now(), antes = sala;
  moverRivais();
  anotarChegadas(agora);
  andarEmpurra();
  if ((g?.mode === 'corrida' && corVenceu(g, agora)) || (g?.mode === 'pilotos' && pilVenceu(g, agora)) || (g?.mode === 'empurra' && empVenceu(g, agora))) aplicar({ type: 'tempo' });
  if (sala !== antes) emit();
}

/** O mesmo que a sala oferece às telas (mesa.ts), só que neste aparelho. */
export const mesaLocal: Omit<Mesa, 'sozinho'> = {
  local: true,
  recebido: () => recebido,
  host: {
    skip: () => {
      // encerrar a corrida pilotada: os adversários que faltam terminam na hora, com o tempo que fariam
      if (pil() && rivais) {
        rivais.r.terminar();
        anotarChegadas(Date.now());
        if (pil()) aplicar({ type: 'skip' });
        emit();
        return;
      }
      // desistir da rodada (ou pular o que falta): a minha bolinha cai e o computador termina a briga na hora
      const g = emp();
      if (g) {
        const quedas = empDePe(g).length > 1 ? arena.terminar(g, id => id === 'p1') : null;
        if (quedas) aplicar(quedas);
      }
      agir({ type: 'skip' });
    },
    next: () => agir({ type: 'next' }),
  },
  player: {
    corEscolher: (jogo, fr, nome, on) => agir({ type: 'corEscolher', id: local.view?.me ?? '', jogo, fr, nome, on }),
    corPronto: (jogo, pronto) => agir({ type: 'corPronto', id: local.view?.me ?? '', jogo, pronto }),
    corPalpite: (jogo, corrida, palpite) => agir({ type: 'corPalpite', id: local.view?.me ?? '', jogo, corrida, palpite }),
    pilEscolher: (jogo, fr, nome) => agir({ type: 'pilEscolher', id: 'p1', jogo, fr, nome }),
    // os adversários já têm personagem: escolheu, largou
    pilPronto: (jogo, pronto) => { if (aplicar({ type: 'pilPronto', id: 'p1', jogo, pronto }) && pronto && !pil()) aplicar({ type: 'skip' }); emit(); },
    pilPos: (_jogo, corrida, e) => { if (pil()?.corrida === corrida) minha = e; },
    empEscolher: (jogo, fr, nome) => agir({ type: 'empEscolher', id: 'p1', jogo, fr, nome }),
    empPronto: (jogo, pronto) => agir({ type: 'empPronto', id: 'p1', jogo, pronto }),
    pilChegou: (jogo, corrida, ms) => agir({ type: 'pilChegou', id: 'p1', jogo, corrida, ms: Math.round(ms) }),
  },
  lerOutros: () => { moverRivais(); return posicoes; },
  empurra: {
    quadro: () => { andarEmpurra(); return arena.quadro(); },
    comandar: (jogo, rodada, x, z, impulso) => arena.comandar('p1', jogo, rodada, x, z, impulso, Date.now()),
  },
  palpites: () => {
    const g = sala?.game;
    if (g?.mode !== 'corrida' || !sala || sala.players.length === 1) return [];
    return sala.players.flatMap(p => (g.palpites[p.id] ? [{ nome: p.name, palpite: g.palpites[p.id]! }] : []));
  },
};
