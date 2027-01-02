// O Empurra-empurra ao vivo no aparelho que manda na partida (o host da sala, ou este, sem sala): liga a física da rodada
// (src/bolinhas/rodada.ts) às regras (empurra.ts). Usado pelo runtime da sala e pela aba Bolinhas.
// No aparelho dos outros jogadores, PrevisaoDaSala faz o papel dela a partir das fotos que chegam.
import { gerarArena, type ArenaCfg } from '../bolinhas/arena';
import { ATRASO_MS, Previsao } from '../bolinhas/previsao';
import type { Ringue } from '../bolinhas/ringue';
import { Rodada, type Foto } from '../bolinhas/rodada';
import { CONTAGEM_MS } from '../bolinhas/tipos';
import { PASSOS_S } from '../bolinhas/fisica';
import { chaveCorrida } from './posicoes';
import type { Action, EmpurraGame, EmpurraView, RoomState } from './types';

/** O que a cena lê a cada quadro. */
export interface QuadroEmpurra {
  m: Ringue;
  x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number>;
  /** passos desde a largada (com fração; negativo na contagem) e o mesmo pro chão, que para quando a rodada acaba */
  k: number; kChao: number;
  /** faz tempo que não chega notícia do host */
  parado: boolean;
}
export interface FonteEmpurra {
  quadro: () => QuadroEmpurra | null;
  /** o comando da minha bolinha, a cada quadro: pra onde (no mundo, tamanho até 1) e se é pra dar o impulso */
  comandar: (jogo: number, rodada: number, x: number, z: number, impulso: boolean) => void;
}

/** A rodada no host: uma por vez, criada e largada conforme o estado da sala. */
export class MesaEmpurra {
  private r: Rodada | null = null;
  private de = '';
  private ids: string[] = [];
  private lidas = 0;
  private n = 0;

  /** Depois de cada mudança do estado: abre, fecha ou acerta a rodada (quem caiu da sala passa pro computador). */
  acompanhar(s: RoomState | null, agora: number) {
    const g = s?.game?.mode === 'empurra' && s.game.passo === 'jogar' ? s.game : null;
    if (!s || !g) { this.limpar(); return; }
    const pc = (id: string) => !s.players.some(p => p.id === id && p.online);
    const chave = chaveCorrida(g.jogo, g.rodada);
    if (chave !== this.de) {
      this.de = chave;
      this.ids = [...g.participantes];
      this.lidas = this.n = 0;
      this.r = new Rodada(g.arena as ArenaCfg, this.ids.map(pc), g.nivel, (g.arena as ArenaCfg).semente ^ 0x2f6e2b1, agora);
    }
    const r = this.r as Rodada;
    this.ids.forEach((id, i) => {
      r.pc[i] = pc(id);
      if (g.quedas[id] && !r.m.fora[i]) r.tirar(i);
    });
  }
  limpar() { this.r = null; this.de = ''; this.ids = []; this.lidas = 0; }
  get viva(): boolean { return !!this.r; }

  /** Anda até agora e devolve as quedas novas, prontas pra regra (null = nenhuma). */
  avancar(g: EmpurraGame | null, agora: number): Extract<Action, { type: 'empQuedas' }> | null {
    if (!this.r || !g) return null;
    this.r.avancar(agora);
    return this.colher(g);
  }
  /** As pessoas que ainda estão de pé desistem e a rodada vai até o fim na hora. */
  terminar(g: EmpurraGame, desiste: (id: string) => boolean): Extract<Action, { type: 'empQuedas' }> | null {
    if (!this.r) return null;
    this.ids.forEach((id, i) => { if (desiste(id)) this.r?.tirar(i); });
    this.r.terminar();
    return this.colher(g);
  }
  private colher(g: EmpurraGame) {
    const r = this.r as Rodada, novas = r.quedas.slice(this.lidas);
    this.lidas = r.quedas.length;
    if (!novas.length) return null;
    return { type: 'empQuedas' as const, jogo: g.jogo, rodada: g.rodada, quedas: novas.map(q => ({ id: this.ids[q.i] as string, ms: q.ms, por: q.por < 0 ? null : (this.ids[q.por] as string) })) };
  }

  /** O comando que chegou de um jogador. */
  receber(id: string, jogo: number, rodada: number, n: number, x: number, z: number, impulso: boolean, agora: number) {
    const i = this.ids.indexOf(id);
    if (this.r && i >= 0 && this.de === chaveCorrida(jogo, rodada)) this.r.comandar(i, n, x, z, impulso, agora);
  }
  /** O comando de quem joga neste aparelho. */
  comandar(id: string, jogo: number, rodada: number, x: number, z: number, impulso: boolean, agora: number) { this.receber(id, jogo, rodada, ++this.n, x, z, impulso, agora); }
  foto(): Foto | null { return this.r?.foto() ?? null; }

  quadro(): QuadroEmpurra | null {
    const r = this.r;
    if (!r) return null;
    const { m } = r, f = r.fracao, entre = (a: Float64Array, p: Float64Array) => p.map((v, i) => (a[i] as number) + (v - (a[i] as number)) * f);
    const k = m.k - 1 + f;
    return { m, x: entre(r.ax, m.px), y: entre(r.ay, m.py), z: entre(r.az, m.pz), k, kChao: m.fim >= 0 ? Math.min(k, m.fim) : k, parado: false };
  }
}

/** A rodada no aparelho de quem não é o host. */
export class PrevisaoDaSala {
  private p: Previsao | null = null;
  private de = '';
  /** arena de outra versão do site, ou ainda sem rodada: nada a mostrar */
  acompanhar(g: EmpurraView | null, eu: string, recebido: number, agora: number) {
    if (!g || g.passo !== 'jogar' || !g.arena || !g.participantes.length) { this.limpar(); return; }
    const chave = chaveCorrida(g.jogo, g.rodada);
    if (chave === this.de) return;
    this.de = chave;
    const k = ((g.decorrido + agora - recebido) / 1000) * PASSOS_S;
    this.p = new Previsao(gerarArena(g.arena), g.participantes.length, g.participantes.findIndex(p => p.id === eu), Math.max(-(CONTAGEM_MS / 1000) * PASSOS_S, k));
  }
  limpar() { this.p = null; this.de = ''; }
  receber(jogo: number, rodada: number, f: Foto, agora: number) { if (this.de === chaveCorrida(jogo, rodada)) this.p?.receber(f, agora); }
  comandar(jogo: number, rodada: number, x: number, z: number, impulso: boolean, agora: number) {
    return this.de === chaveCorrida(jogo, rodada) ? this.p?.comandar(x, z, impulso, agora) ?? null : null;
  }
  quadro(agora: number): QuadroEmpurra | null {
    const p = this.p;
    if (!p) return null;
    p.quadro(agora);
    return { m: p.m, x: p.x, y: p.y, z: p.z, k: p.k, kChao: p.m.fim >= 0 ? Math.min(p.k, p.m.fim) : p.k, parado: p.silencio(agora) > ATRASO_MS };
  }
  get idaVolta(): number { return this.p?.idaVolta ?? -1; }
}
