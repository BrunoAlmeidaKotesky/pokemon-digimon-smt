// A física e a rodada do Empurra-empurra: o chão segura, a beirada não, o empurrão vale pros dois lados, o impulso e a
// recarga; e os adversários do computador, medidos em muitas sementes.
import { describe, expect, it } from 'vitest';
import { gerarArena, TAMANHOS_ARENA, type Arena, type ArenaCfg } from './arena';
import { NIVEIS_BRIGA } from './brigoes';
import { PASSOS_S, RAIO } from './fisica';
import { IMPULSO, RECARGA_PASSOS, Ringue, VEL } from './ringue';
import { Rodada } from './rodada';

const cfg = (semente: number, p: Partial<ArenaCfg> = {}): ArenaCfg => ({ semente, tamanho: 'media', ritmo: 'normal', n: 4, ...p });
/** um chão que não cai, sem nada em cima, pra medir só as bolinhas */
function liso(n = 2): Arena {
  let s = 1;
  while (gerarArena(cfg(s)).forma !== 'disco') s++;
  const a = gerarArena(cfg(s, { n, tamanho: 'grande' }));
  for (const l of a.ladrilhos) { l.cai = l.avisa = 1e9; }
  return { ...a, pinos: [], barra: null };
}
const andar = (m: Ringue, s: number) => { for (let i = 0; i < s * PASSOS_S; i++) m.passo(); };
function por(m: Ringue, i: number, x: number, z: number, vx = 0, vz = 0) { m.px[i] = x; m.pz[i] = z; m.py[i] = RAIO; m.vx[i] = vx; m.vz[i] = vz; m.vy[i] = 0; }

describe('física', () => {
  it('na contagem nada se mexe; depois anda na velocidade do comando e freia sozinha', () => {
    const m = new Ringue(liso(1), 1);
    por(m, 0, -5, 0);
    m.k = -10;
    m.comandar(0, 1, 0);
    for (let i = 0; i < 10; i++) m.passo();
    expect(m.px[0]).toBe(-5);
    andar(m, 1);
    expect(m.vx[0]!).toBeGreaterThan(VEL * 0.9);
    expect(m.vx[0]!).toBeLessThan(VEL * 1.05);
    expect(m.py[0]!).toBeCloseTo(RAIO, 2);
    m.comandar(0, 0, 0);
    andar(m, 0.8);
    expect(Math.abs(m.vx[0]!)).toBeLessThan(0.3);
    expect(m.fora[0]).toBe(0);
  });
  it('sai da beirada: despenca e fica fora; ladrilho que cai leva quem está em cima', () => {
    const m = new Ringue(liso(2), 2), a = m.arena;
    por(m, 0, 0, 0);
    por(m, 1, 0, 3);
    m.comandar(0, 1, 0);
    andar(m, a.raio / VEL + 1.5);
    expect(m.fora[0]).toBe(1);
    expect(m.fora[1]).toBe(0);
    for (const l of a.ladrilhos) l.cai = m.k;
    andar(m, 1);
    expect(m.fora[1]).toBe(1);
  });
  it('rola por cima das emendas sem tropeçar', () => {
    const m = new Ringue(liso(1), 1);
    for (const [x, z] of [[1, 0], [0, 1], [0.6, 0.8], [-0.3, 0.95]] as const) {
      por(m, 0, 0, 0);
      m.comandar(0, x, z);
      let alto = 0, baixo = 9;
      for (let i = 0; i < 0.9 * PASSOS_S; i++) { m.passo(); alto = Math.max(alto, m.py[0]!); baixo = Math.min(baixo, m.py[0]!); }
      expect(alto).toBeLessThan(RAIO + 0.02);
      expect(baixo).toBeGreaterThan(RAIO - 0.02);
    }
  });
  it('batida de frente é igual pros dois lados', () => {
    const m = new Ringue(liso(), 2);
    por(m, 0, -2, 0); por(m, 1, 2, 0);
    m.comandar(0, 1, 0); m.comandar(1, -1, 0);
    andar(m, 1);
    expect(m.px[0]! + m.px[1]!).toBeCloseTo(0, 6);
    expect(m.toque[0]).toBe(1);
    expect(m.toque[1]).toBe(0);
    expect(m.culpado(0)).toBe(1);
  });
  it('o impulso empurra bem mais longe que o encontrão, e quem dá quase não volta', () => {
    const empurrao = (impulso: boolean) => {
      const m = new Ringue(liso(), 2);
      por(m, 0, -2, 0); por(m, 1, 0, 0);
      m.rec.fill(0);
      m.comandar(0, 1, 0);
      if (impulso) m.impulsar(0);
      for (let i = 0; i < PASSOS_S && m.toque[0]! < 0; i++) m.passo();
      m.comandar(0, 0, 0);
      andar(m, 1.2);
      return { alvo: m.px[1]!, eu: m.px[0]! };
    };
    const sem = empurrao(false), com = empurrao(true);
    expect(sem.alvo).toBeGreaterThan(0.5);
    expect(com.alvo).toBeGreaterThan(sem.alvo * 1.8);
    expect(com.alvo).toBeLessThan(6);
    expect(com.eu).toBeGreaterThan(-1.5);
  });
  it('recarga: o segundo pedido logo depois não vale', () => {
    const m = new Ringue(liso(1), 1);
    por(m, 0, -5, 0);
    expect(m.rec[0]).toBe(RECARGA_PASSOS);
    m.rec[0] = 0;
    m.comandar(0, 1, 0);
    m.impulsar(0);
    m.passo();
    expect(m.vx[0]!).toBeGreaterThan(IMPULSO * 0.9);
    expect(m.rec[0]).toBe(RECARGA_PASSOS);
    andar(m, 0.5);
    const v = m.vx[0]!;
    m.impulsar(0);
    m.passo();
    expect(Math.abs(m.vx[0]! - v)).toBeLessThan(0.5);
  });
  it('pino rebate; a foto leva e traz o estado', () => {
    const a = { ...liso(1), pinos: [{ x: 0, z: 0, r: 0.42, ladrilho: 0 }] }, m = new Ringue(a, 1);
    por(m, 0, -2.5, 0, 6, 0);
    m.comandar(0, 1, 0);
    for (let i = 0; i < PASSOS_S && m.vx[0]! > 0; i++) m.passo();
    expect(m.vx[0]!).toBeLessThan(-4);
    const o = new Ringue(a, 1);
    o.carregar(0, m.estado(0));
    o.k = m.k;
    expect(o.estado(0)).toEqual(m.estado(0));
    andar(m, 0.5); andar(o, 0.5);
    expect(Math.hypot(o.px[0]! - m.px[0]!, o.pz[0]! - m.pz[0]!)).toBeLessThan(0.05);
  });
});

describe('rodada', () => {
  const nova = (pc = [false, true, true], semente = 11) => new Rodada(cfg(semente, { n: pc.length }), pc, 'normal', 1, 0);
  it('conta a partir da contagem; aba lenta acompanha; aparelho que dormiu espera', () => {
    const r = nova();
    expect(r.m.k).toBe(-480);
    for (let t = 1000; t <= 5000; t += 1000) r.avancar(t);
    expect(r.m.k).toBe(120);
    r.avancar(65_000);
    expect(r.m.k).toBe(126);
    r.avancar(64_000);
    expect(r.m.k).toBe(126);
  });
  it('comando velho, repetido ou de quem é do computador não vale; jogador mudo para de andar', () => {
    const r = nova();
    r.comandar(0, 5, 1, 0, false, 100);
    r.comandar(0, 5, 0, 1, false, 110);
    r.comandar(0, 4, 0, 1, false, 120);
    r.comandar(1, 1, 0, 1, false, 120);
    expect([r.m.cx[0], r.m.cz[0]]).toEqual([1, 0]);
    expect(r.m.cz[1]).toBe(0);
    expect(r.foto().b[0]!.slice(12)).toEqual([5, 0]);
    r.avancar(300);
    expect(r.m.cx[0]).toBe(1);
    expect(r.foto().b[0]!.slice(12)).toEqual([5, 36]);
    for (let t = 400; t < 1000; t += 100) r.avancar(t);
    expect(r.m.cx[0]).toBe(0);
    r.comandar(0, 6, 0, 1, false, 1000);
    expect(r.m.cz[0]).toBe(1);
  });
  it('quem é tirado cai na hora; sobrou um, acabou, e o chão para', () => {
    const r = nova();
    for (let t = 1000; t <= 5000; t += 1000) r.avancar(t);
    r.tirar(2);
    expect(r.quedas).toEqual([{ i: 2, ms: 1000, por: -1 }]);
    expect(r.m.fim).toBe(-1);
    r.tirar(0);
    expect(r.m.fim).toBe(r.m.k);
    r.tirar(1);
    expect(r.quedas).toHaveLength(2);
    const k = r.m.kChao;
    r.avancar(6000);
    expect(r.m.kChao).toBe(k);
  });
});

describe('adversários do computador', () => {
  const med = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]!;
  it.each(NIVEIS_BRIGA)('%s: em muitas sementes a rodada acaba, dura o bastante e ninguém se joga sozinho no começo', { timeout: 60_000 }, nivel => {
    const dur: number[] = [];
    let total = 0, sozinhos = 0, empurrados = 0;
    for (let s = 1; s <= 60; s++) {
      const n = [2, 4, 6, 10][s % 4]!, r = new Rodada(cfg(s * 104729, { n, tamanho: TAMANHOS_ARENA[s % 3]! }), Array<boolean>(n).fill(true), nivel, s, 0);
      r.terminar();
      expect(r.m.fim, `semente ${s}`).toBeGreaterThan(0);
      expect(r.m.fim, `semente ${s}`).toBeLessThan(r.m.arena.fim + 3 * PASSOS_S);
      expect(r.quedas.length).toBeGreaterThanOrEqual(n - 1);
      dur.push(r.m.fim / PASSOS_S);
      total += r.quedas.length;
      sozinhos += r.quedas.filter(q => q.por < 0 && q.ms < 12_000).length;
      empurrados += r.quedas.filter(q => q.por >= 0).length;
    }
    expect(med(dur)).toBeGreaterThan(20);
    expect(med(dur)).toBeLessThan(62);
    expect(sozinhos / total).toBeLessThan(0.02);
    // atacam de verdade: quase toda queda vem logo depois de um encontrão
    expect(empurrados / total).toBeGreaterThan(0.85);
  });
  it('sozinho na arena, o computador foge do chão que cai até quase o fim', { timeout: 60_000 }, () => {
    const sobra: number[] = [];
    for (let s = 1; s <= 30; s++) {
      const r = new Rodada(cfg(s * 7919, { n: 1 }), [true], 'normal', s, 0);
      r.terminar();
      sobra.push((r.m.arena.fim - r.m.fim) / PASSOS_S);
    }
    expect(med(sobra)).toBeLessThan(2);
    expect(Math.max(...sobra)).toBeLessThan(25);
  });
  it('quem fica parado é derrubado', { timeout: 60_000 }, () => {
    let caiu = 0;
    for (let s = 1; s <= 30; s++) {
      const r = new Rodada(cfg(s * 7717), [false, true, true, true], 'normal', s, 0);
      r.terminar();
      if (r.m.fora[0]) caiu++;
    }
    expect(caiu).toBeGreaterThan(22);
  });
});
