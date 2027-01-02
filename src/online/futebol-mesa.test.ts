import { describe, expect, it } from 'vitest';
import { BOTOES, PARADO, type Time } from '../futebol/tipos';
import type { Elenco } from '../futebol/jogo';
import { validarRegras } from '../futebol/jogo';
import type { FutebolGame, FutebolView } from './futebol';
import { MesaFutebol, RecepcaoFutebol } from './futebol-mesa';
import type { RoomState } from './types';

const at = { vel: 65, chu: 65, pas: 65, dri: 65, def: 65, for: 65 };
const elenco = (n: number): Elenco[] => Array.from({ length: n }, (_, i) => ({ e: { fr: 'x', name: 'p' + i, img: '' }, at }));
function sala(gente = ['a', 'b'], minutos = 1): RoomState {
  const g = {
    mode: 'futebol', jogo: 1, partida: 1, passo: 'jogar', regras: { ...validarRegras({ n: 5 }), minutos }, elencos: [elenco(5), elenco(5)], semente: 5,
    jogadores: gente.map((id, i) => ({ id, time: (i % 2) as Time })),
  } as unknown as FutebolGame;
  return { phase: 'play', game: g, players: gente.map(id => ({ id, name: id, host: id === 'a', online: true })) } as unknown as RoomState;
}
const visao = { passo: 'jogar', jogo: 1, partida: 1 } as FutebolView;

describe('partida no host', () => {
  it('anda no ritmo do relógio e não corre atrás de um engasgo', () => {
    const m = new MesaFutebol(), s = sala();
    m.acompanhar(s, 0);
    for (let t = 0; t <= 2000; t += 33) m.avancar(t);
    expect(m.quadro(2000)!.k).toBeGreaterThan(115);
    const k = m.quadro(2000)!.k;
    m.avancar(12000);
    expect(m.quadro(12000)!.k - k).toBeLessThan(20);
  });
  it('um toque rápido, que chega apertado e solto no mesmo pacote, não se perde', () => {
    const m = new MesaFutebol(), s = sala();
    m.acompanhar(s, 0);
    let t = 0;
    for (; t < 12000 && !(m.quadro(t)!.fase === 'jogo'); t += 33) m.avancar(t);
    const antes = m.quadro(t)!.sel[0];
    for (let i = 0; i < 12 && m.quadro(t)!.sel[0] === antes; i++) {
      m.comandar('a', 1, 1, { x: 0, y: 0, b: BOTOES.trocar }); m.comandar('a', 1, 1, PARADO);
      t += 33; m.avancar(t);
    }
    expect(m.quadro(t)!.sel[0]).not.toBe(antes);
  });
  it('quem cai da sala solta o jogador; quando volta, pega outro', () => {
    const m = new MesaFutebol(), s = sala();
    m.acompanhar(s, 0); m.avancar(100);
    expect(m.quadro(100)!.sel[1]).toBeGreaterThanOrEqual(5);
    s.players[1]!.online = false;
    m.acompanhar(s, 100); m.avancar(200);
    expect(m.quadro(200)!.sel[1]).toBe(-1);
    s.players[1]!.online = true;
    m.acompanhar(s, 200); m.avancar(300);
    expect(m.quadro(300)!.sel[1]).toBeGreaterThanOrEqual(5);
  });
  it('acaba uma vez, com o resumo', () => {
    const m = new MesaFutebol(), s = sala();
    m.acompanhar(s, 0);
    let t = 0, r = null;
    while (!r && t < 400_000) { t += 200; r = m.avancar(t); }
    expect(r!.placar).toHaveLength(2);
    (s.game as FutebolGame).passo = 'fim';
    m.acompanhar(s, t);
    expect(m.viva).toBe(false);
  });
});

describe('convidado', () => {
  it('com rede que atrasa e varia, mostra o jogo sem voltar no tempo e a menos de 300 ms', () => {
    const m = new MesaFutebol(), r = new RecepcaoFutebol(), s = sala();
    m.acompanhar(s, 0); r.acompanhar(visao);
    const caminho: { em: number; q: unknown }[] = [];
    let desde = 0, ultimo = -1, x = 1, chega = 0;
    for (let t = 0; t < 8000; t += 10) {
      m.avancar(t);
      if (t % 50 === 0) { const f = m.foto(desde)!; desde = f.ultimo; x = (x * 16807) % 2147483647; chega = Math.max(chega, t + 60 + (x % 50)); caminho.push({ em: chega, q: JSON.parse(JSON.stringify(f.q)) }); }
      while (caminho[0] && caminho[0].em <= t) r.receber(1, 1, caminho.shift()!.q, t);
      const q = r.quadro(t);
      if (!q) continue;
      expect(q.k).toBeGreaterThanOrEqual(ultimo); ultimo = q.k;
      if (t > 1500) expect((m.quadro(t)!.k - q.k) * 16.7).toBeLessThan(300);
    }
    expect(ultimo).toBeGreaterThan(400);
    expect(r.quadro(8000)!.lances.length).toBe(m.quadro(8000)!.lances.length);
  });
  it('o comando viaja na hora quando o botão muda, e pouco quando nada muda', () => {
    const r = new RecepcaoFutebol();
    expect(r.comandar(PARADO, 0)).toBeNull();
    r.acompanhar(visao);
    let n = 0;
    for (let t = 0; t < 1000; t += 16) if (r.comandar({ x: 1, y: 0, b: 0 }, t)) n++;
    expect(n).toBeLessThan(5);
    expect(r.comandar({ x: 1, y: 0, b: 2 }, 1001)).toMatchObject({ jogo: 1, partida: 1, b: 2 });
    expect(r.comandar({ x: 1, y: 0, b: 0 }, 1003)).toMatchObject({ b: 0 });
  });
});
