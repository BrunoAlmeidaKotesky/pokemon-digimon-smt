// A partida de futebol da sala. No host (MesaFutebol) ela roda de verdade e vira quadros pra mandar; nos outros
// (RecepcaoFutebol) os quadros que chegam são mostrados com um pequeno atraso, misturando dois a dois, e os comandos saem
// só quando mudam. Sem React e sem rede: o runtime liga as pontas.
import { criarPartida, FIM_NA_TELA, resumir, type ResumoFut } from '../futebol/jogo';
import type { Partida } from '../futebol/partida';
import { desempacotar, empacotar, misturar, type QuadroRede } from '../futebol/quadro';
import { PARADO, PASSOS_S, type Comando, type QuadroFut } from '../futebol/tipos';
import type { FutebolView } from './futebol';
import type { RoomState } from './types';

const PASSO_MS = 1000 / PASSOS_S;
/** aba travada ou aparelho lento: no máximo isto de partida de uma vez, pra não correr atrás do tempo perdido */
const MAX_ATRASO_MS = 250;
/** comandos esperando a vez: um por passo, pra um toque rápido não se perder */
const MAX_FILA = 12;

export class MesaFutebol {
  private p: Partida | null = null;
  private chave = '';
  private ids: string[] = [];
  private cmds: Comando[] = [];
  private filas: Comando[][] = [];
  private relogio = 0;
  private antes: QuadroFut | null = null;
  private agora: QuadroFut | null = null;

  get viva() { return !!this.p; }
  /** O estado da sala mudou: abre, fecha ou acerta quem está fora do ar. */
  acompanhar(s: RoomState | null, now: number) {
    const g = s?.phase === 'play' && s.game?.mode === 'futebol' && s.game.passo === 'jogar' ? s.game : null;
    if (!s || !g) { this.p = null; this.chave = ''; return; }
    const chave = `${g.jogo}:${g.partida}`;
    if (chave !== this.chave) {
      this.chave = chave;
      this.p = criarPartida(g.regras, g.elencos, g.jogadores.map(j => j.time), g.semente);
      this.ids = g.jogadores.map(j => j.id);
      this.cmds = this.ids.map(() => PARADO); this.filas = this.ids.map(() => []);
      this.relogio = now;
      this.antes = this.agora = this.p.quadro();
    }
    this.ids.forEach((id, i) => {
      const fora = !s.players.some(p => p.id === id && p.online), h = this.p?.pessoas[i];
      if (h && h.fora !== fora) { h.fora = fora; this.cmds[i] = PARADO; this.filas[i] = []; }
    });
  }
  comandar(id: string, jogo: number, partida: number, c: Comando) {
    const i = this.ids.indexOf(id);
    if (i < 0 || this.chave !== `${jogo}:${partida}`) return;
    const f = this.filas[i]!;
    // sem botão mudando, só o último importa
    if (f.length && f.at(-1)!.b === c.b) f[f.length - 1] = c; else f.push(c);
    if (f.length > MAX_FILA) f.shift();
  }
  /** Leva a partida até agora; quando acaba, devolve o resumo (uma vez só). */
  avancar(now: number): ResumoFut | null {
    const p = this.p;
    if (!p) return null;
    this.relogio = Math.max(this.relogio, now - MAX_ATRASO_MS);
    while (now - this.relogio >= PASSO_MS) {
      this.relogio += PASSO_MS;
      this.filas.forEach((f, i) => { const c = f.shift(); if (c) this.cmds[i] = c; });
      p.passo(this.cmds);
      this.antes = this.agora; this.agora = p.quadro();
    }
    return p.fase === 'fim' && p.tf > FIM_NA_TELA ? resumir(p) : null;
  }
  /** O host encerrou antes do fim: vale o placar de agora. */
  encerrar(): ResumoFut | null { return this.p ? resumir(this.p) : null; }
  foto(desde: number): { q: QuadroRede; ultimo: number } | null {
    return this.agora && { q: empacotar(this.agora, desde), ultimo: this.agora.lances.at(-1)?.n ?? 0 };
  }
  quadro(now: number): QuadroFut | null {
    return this.antes && this.agora && misturar(this.antes, this.agora, Math.min(1, Math.max(0, (now - this.relogio) / PASSO_MS)));
  }
}

/** quanto a imagem fica atrás do último quadro recebido: o bastante pra ter sempre dois pra misturar */
const ATRASO_MIN = 55, ATRASO_MAX = 220;
/** o comando só viaja quando muda; parado, um de vez em quando pra garantir */
const CMD_MS = 33, CMD_VIVO_MS = 400;

export class RecepcaoFutebol {
  private chave = '';
  private jogo = 0; private partida = 0;
  private quadros: QuadroFut[] = [];
  /** menor (chegada - instante do quadro): o caminho mais rápido já visto */
  private base = Infinity;
  private atraso = 90;
  private ultimoK = -1;
  private cmd: Comando = PARADO; private cmdEm = -1e9;

  acompanhar(g: FutebolView | null) {
    const chave = g?.passo === 'jogar' ? `${g.jogo}:${g.partida}` : '';
    if (chave === this.chave) return;
    this.chave = chave; this.jogo = g?.jogo ?? 0; this.partida = g?.partida ?? 0;
    this.quadros = []; this.base = Infinity; this.atraso = 90; this.ultimoK = -1; this.cmd = PARADO; this.cmdEm = -1e9;
  }
  receber(jogo: number, partida: number, q: unknown, now: number) {
    if (this.chave !== `${jogo}:${partida}`) return;
    const r = desempacotar(q, this.quadros.at(-1) ?? null);
    if (!r || r.k <= this.ultimoK) return;
    this.ultimoK = r.k;
    this.quadros.push(r);
    if (this.quadros.length > 40) this.quadros.shift();
    const d = now - r.k * PASSO_MS;
    // a base sobe devagar: se a partida do host engasgou, o relógio daqui acompanha
    this.base = d < this.base ? d : this.base + (d - this.base) * 0.02;
    const precisa = Math.min(ATRASO_MAX, Math.max(ATRASO_MIN, d - this.base + 45));
    this.atraso += (precisa - this.atraso) * (precisa > this.atraso ? 0.3 : 0.02);
  }
  quadro(now: number): QuadroFut | null {
    const q = this.quadros, k = (now - this.base - this.atraso) / PASSO_MS;
    if (!q.length) return null;
    let i = q.length - 1;
    while (i > 0 && q[i]!.k > k) i--;
    const a = q[i]!, b = q[i + 1];
    return b && k > a.k ? misturar(a, b, Math.min(1, (k - a.k) / (b.k - a.k))) : a;
  }
  /** Devolve o que mandar pro host (null = nada agora). */
  comandar(c: Comando, now: number): { jogo: number; partida: number; x: number; y: number; b: number } | null {
    if (!this.chave) return null;
    const x = Math.round(c.x * 100) / 100, y = Math.round(c.y * 100) / 100, a = this.cmd, t = now - this.cmdEm;
    const anda = x !== a.x || y !== a.y;
    if (c.b === a.b && !(anda && t >= CMD_MS) && t < CMD_VIVO_MS) return null;
    this.cmd = { x, y, b: c.b }; this.cmdEm = now;
    return { jogo: this.jogo, partida: this.partida, x, y, b: c.b };
  }
}
/** O que a tela usa pra jogar na sala: o mesmo no host e nos convidados. */
export interface FonteFutebol { quadro: (agora: number) => QuadroFut | null; comandar: (c: Comando) => void }
