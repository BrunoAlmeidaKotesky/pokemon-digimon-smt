// As pessoas na partida: cada uma controla um jogador do seu time por vez e troca quando quiser. Aqui os botões viram
// passe, chute, drible, carrinho; quem está com a bola no time puxa o controle da pessoa mais perto.
import { H } from './bola';
import type { Jog, Partida } from './partida';
import { irPara } from './ia';
import { BOTOES, PARADO, type Comando, type Time } from './tipos';

export type BotaoBola = 'passe' | 'chute' | 'lancar' | 'enfiada';
const DE_BOLA: readonly BotaoBola[] = ['passe', 'chute', 'lancar', 'enfiada'];
/** Um chute ou passe pedido: vale na hora ou, com a bola chegando, de primeira. */
export interface Ordem { botao: BotaoBola; carga: number; x: number; y: number; efeito: boolean; t: number }
export interface Pessoa {
  time: Time;
  sel: number;
  /** botões do passo anterior */
  ant: number;
  botao: BotaoBola | 0;
  carga: number;
  ordem: Ordem | null;
  /** segundos desde a última troca, e quem já foi visitado apertando de novo */
  troca: number;
  vistos: number[];
  x: number; y: number; b: number;
  /** caiu da sala: o computador joga por ela até voltar */
  fora: boolean;
}
/** segundos pra encher a força */
const ENCHE = 0.8;

export function trocarPara(h: Pessoa, i: number) {
  if (i < 0 || i === h.sel) return;
  h.sel = i; h.botao = 0; h.carga = 0; h.ordem = null;
}
/** A bola está com j (ou a caminho dele): a pessoa mais perto do time passa a controlar. `de`: quem passou, que tem a preferência. */
export function seguirPosse(p: Partida, j: Jog, de = -1) {
  if (p.pessoas.some(h => h.sel === j.i)) return;
  let m: Pessoa | null = null, md = 1e9;
  for (const h of p.pessoas) {
    if (h.time !== j.time || h.fora) continue;
    const s = p.j[h.sel], d = h.sel === de ? -1 : s ? p.dist(s, j) : 0;
    if (d < md) { md = d; m = h; }
  }
  if (!m) return;
  // no passe, só quem passou acompanha a bola: os outros continuam com quem estão
  if (de >= 0 && m.sel !== de) return;
  trocarPara(m, j.i);
}

export function lerPessoas(p: Partida, cmds: readonly Comando[]) {
  p.sai[0] = false; p.sai[1] = false;
  p.pessoas.forEach((h, n) => {
    if (h.fora) { h.sel = -1; h.botao = 0; h.carga = 0; h.ordem = null; h.x = 0; h.y = 0; h.b = 0; h.ant = 0; return; }
    const c = cmds[n] ?? PARADO, q = Math.hypot(c.x, c.y), f = q > 1 ? 1 / q : 1;
    h.x = q < 0.12 ? 0 : c.x * f; h.y = q < 0.12 ? 0 : c.y * f; h.b = c.b;
    const novo = c.b & ~h.ant, solto = h.ant & ~c.b;
    h.ant = c.b;
    h.troca += H;
    if (h.ordem && (h.ordem.t -= H) <= 0) h.ordem = null;
    if (h.sel < 0 || p.j[h.sel]!.expulso) trocarPara(h, p.livrePra(h));
    let j = p.j[h.sel];
    if (!j) return;
    const cobra = p.cobrador === j.i;
    if (novo & BOTOES.trocar && p.dono !== j.i && !cobra) {
      if (h.troca > 1.2) h.vistos = [];
      h.vistos.push(j.i);
      let i = p.livrePra(h, h.vistos);
      if (i < 0) { h.vistos = [j.i]; i = p.livrePra(h, h.vistos); }
      trocarPara(h, i);
      h.troca = 0;
      j = p.j[h.sel]!;
    }
    // antes da cobrança, todo mundo vai pro lugar sozinho
    if (p.fase !== 'jogo' && !p.pronto) { h.botao = 0; h.carga = 0; return; }
    j.qx = h.x; j.qy = h.y; j.qc = (c.b & BOTOES.correr) !== 0;

    const comBola = p.dono === j.i || cobra, b = p.bola;
    const nossa = p.ultimo >= 0 && p.j[p.ultimo]!.time === j.time;
    const chegando = p.dono < 0 && p.fase === 'jogo' && (p.passe?.para === j.i || (nossa && p.dist(j, b) < 9) || (b.z > 2.2 && p.dist(j, b) < 8));
    if (comBola || chegando) {
      for (const k of DE_BOLA) if (novo & BOTOES[k]) { h.botao = k; h.carga = 0; }
      if (h.botao) {
        h.carga = Math.min(1, h.carga + H / ENCHE);
        if (solto & BOTOES[h.botao]) {
          const o: Ordem = { botao: h.botao, carga: h.carga, x: h.x, y: h.y, efeito: (c.b & BOTOES.efeito) !== 0, t: 0.9 };
          h.botao = 0; h.carga = 0;
          if (comBola) p.cumprir(j, o); else h.ordem = o;
          return;
        }
      }
      if (p.dono === j.i) {
        if (novo & BOTOES.drible) p.driblar(j, h.x, h.y);
        else if (novo & BOTOES.chapeu) p.darChapeu(j, h.x, h.y);
      }
    } else {
      h.botao = 0; h.carga = 0;
      if (novo & BOTOES.chute) p.darCarrinho(j, h.x, h.y);
      else if (novo & BOTOES.lancar) p.darBote(j);
      if (c.b & BOTOES.enfiada) p.sai[h.time] = true;
      // pressão: vai sozinho em cima da bola
      if (c.b & BOTOES.passe && p.fase === 'jogo' && p.timeComBola() !== h.time) irPara(j, b.x + b.vx * 0.2, b.y + b.vy * 0.2, true, 0.2);
    }
    if (p.fase !== 'jogo') return;
    // ajuda a chegar no passe: sozinho se ninguém mexe, meio a meio se a pessoa está guiando
    const alvo = p.dono < 0 && p.passe?.para === j.i ? p.preve[Math.min(p.preve.length - 1, Math.round((p.chegada[j.i] ?? 1) * 10))] : j.corrida;
    if (alvo) {
      const gx = j.qx, gy = j.qy, guia = Math.hypot(gx, gy) > 0.1, corre = j.qc;
      irPara(j, alvo.x, alvo.y, true, 0.3);
      if (guia) { j.qx = (j.qx + gx) / 2; j.qy = (j.qy + gy) / 2; j.qc = j.qc || corre; }
    }
  });
}
