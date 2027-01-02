import fs from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { comandar, Corrida, correr, medidasDaPista, pilotar, provar, Rastro, sortearPista, vaga } from './corrida';
import { H, montarMalha, Mundo, RAIO } from './fisica';
import { sorteador } from './mat';
import { gerarPista } from './pista';
import type { Dificuldade, PistaCfg, Tamanho } from './tipos';

// corridas inteiras: com a máquina ocupada (a suíte toda junto), passam dos 5 s de fábrica
vi.setConfig({ testTimeout: 60_000 });

const CFG: PistaCfg = { semente: 12345, tamanho: 'curta', dificuldade: 'media' };

describe('corrida automática', () => {
  test('a mesma semente dá o mesmo resultado; outra, outro', () => {
    const a = correr(CFG, 9, 12);
    expect(correr(CFG, 9, 12)).toEqual(a);
    expect(correr(CFG, 10, 12).tempos).not.toEqual(a.tempos);
  });

  test('o resultado não muda sem querer (é o que garante a mesma corrida em todos os aparelhos)', () => {
    // se este teste quebrar porque a física ou o gerador mudou de propósito: some 1 em VERSAO_BOLINHAS e atualize
    const r = correr(CFG, 9, 8);
    expect(`${r.ordem.join()} ${r.tempos.join()}`).toMatchInlineSnapshot(`"0,5,1,4,3,2,7,6 22308,23933,29950,24467,24008,23542,35467,33817"`);
  });

  test('todas chegam, uma vez cada, e a ordem segue os tempos', () => {
    for (const n of [2, 7, 40]) {
      const r = correr(CFG, 3, n);
      expect([...r.ordem].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      const t = r.ordem.map(i => r.tempos[i] as number);
      expect(t).toEqual([...t].sort((a, b) => a - b));
      expect(r.duracao).toBe(t.at(-1));
    }
  });

  test('ganhar não depende da ordem de escolha', () => {
    const vitorias = Array.from({ length: 6 }, () => 0);
    const pista = gerarPista(CFG), malha = montarMalha(pista);
    for (let s = 0; s < 60; s++) {
      const c = new Corrida(pista, s * 31 + 1, 6, malha);
      while (!c.chegada.length) c.passo();
      vitorias[c.chegada[0] as number]!++;
    }
    // com 60 corridas, o esperado é 10 pra cada
    for (const v of vitorias) { expect(v).toBeGreaterThan(1); expect(v).toBeLessThan(25); }
  });

  test('nenhuma bolinha atravessa o piso nem sai voando', () => {
    const c = new Corrida(gerarPista(CFG), 4, 20);
    while (!c.acabou) {
      c.passo();
      for (let i = 0; i < 20; i++) {
        if (c.mundo.parada[i]) continue;
        const n = c.pista.nos[c.rastros[i]!.no]!;
        expect(c.mundo.py[i]!).toBeLessThan(n.y + 9);
      }
    }
    // cair até acontece na média; quase sempre, não
    expect(c.rastros.reduce((t, r) => t + r.quedas, 0)).toBeLessThan(20);
  });
});

describe('pista conferida', () => {
  test('toda pista sorteada dá pra terminar, em todos os tamanhos e dificuldades', () => {
    const rand = sorteador(2026);
    for (const d of ['facil', 'media', 'dificil'] as Dificuldade[]) for (const t of ['curta', 'media', 'longa'] as Tamanho[]) for (let k = 0; k < 3; k++) {
      const cfg = sortearPista(rand, t, d), p = provar(cfg);
      expect(p.acabou, `${d} ${t}`).toBe(true);
      expect(p.pulos, `${d} ${t}`).toBe(0);
      const m = medidasDaPista(cfg);
      expect(m.tempoPiloto).toBeGreaterThan(10_000);
      expect(m.tempoPiloto).toBeLessThan(120_000);
      expect(m.comprimento).toBeGreaterThan(120);
    }
  });
});

describe('bolinha pilotada', () => {
  const nova = () => {
    const pista = gerarPista({ ...CFG, dificuldade: 'facil' });
    const m = new Mundo(pista, 1), r = new Rastro(pista), v = vaga(pista, 0);
    m.px[0] = v.x; m.py[0] = v.y; m.pz[0] = v.z; r.no = 8;
    return { pista, m, r, ax: new Float64Array(1), az: new Float64Array(1) };
  };

  test('anda pra onde o jogador inclina e não passa de uma velocidade controlável no plano', () => {
    const { m, ax, az } = nova();
    for (let k = 0; k < 60; k++) { comandar(m, 0, 0, 1, ax, az); m.passo(ax, az); }
    expect(m.vz[0]!).toBeGreaterThan(3);
    expect(Math.abs(m.vx[0]!)).toBeLessThan(0.3);
    m.vx[0] = 0; m.vz[0] = 16;
    m.chao[0] = 1;
    comandar(m, 0, 0, 1, ax, az);
    expect(az[0]!).toBeLessThan(4);
  });

  test('quem cai volta pra pista, no começo do trecho, depois de um instante', () => {
    const { pista, m, r, ax, az } = nova();
    m.px[0] = 60; m.py[0] = -40;
    m.passo(ax, az);
    expect(r.seguir(m, 0)).toBe('caiu');
    expect(m.parada[0]).toBe(1);
    let passos = 0;
    while (r.seguir(m, 0) !== 'voltou') { m.passo(ax, az); passos++; }
    expect(passos * H).toBeGreaterThan(0.8);
    expect(passos * H).toBeLessThan(1.5);
    expect(m.py[0]!).toBeGreaterThan(pista.nos[r.no]!.y);
    expect(r.quedas).toBe(1);
  });

  test('muitas quedas no mesmo trecho pulam o trecho: ninguém fica preso', () => {
    const { m, r, ax, az } = nova();
    const antes = r.no;
    for (let q = 0; q < 5; q++) {
      m.py[0] = -300;
      m.passo(ax, az);
      while (r.seguir(m, 0) !== 'voltou') m.passo(ax, az);
    }
    expect(r.pulos).toBe(1);
    expect(r.no).toBeGreaterThan(antes);
  });

  test('com o comando do jogador dá pra terminar as pistas sorteadas, sem pular trecho', () => {
    const rand = sorteador(99);
    for (const d of ['facil', 'media', 'dificil'] as Dificuldade[]) for (let k = 0; k < 4; k++) {
      const cfg = sortearPista(rand, 'media', d), pista = gerarPista(cfg);
      const m = new Mundo(pista, 1), r = new Rastro(pista), v = vaga(pista, 0), ax = new Float64Array(1), az = new Float64Array(1);
      m.px[0] = v.x; m.py[0] = v.y; m.pz[0] = v.z; r.no = 8;
      const gx = new Float64Array(1), gz = new Float64Array(1);
      while (r.chegou < 0 && m.t < 180) {
        // um jogador que mira como o piloto, mas só tem a inclinação (até 1) pra mandar
        pilotar(m, 0, r, 1, 0, gx, gz);
        const q = Math.max(1, Math.hypot(gx[0]!, gz[0]!) / 6);
        comandar(m, 0, gx[0]! / 6 / q, gz[0]! / 6 / q, ax, az);
        m.passo(ax, az);
        r.seguir(m, 0);
      }
      expect(r.chegou, d).toBeGreaterThan(0);
      expect(r.pulos, d).toBeLessThan(2);
    }
  });

  test('batida com a bolinha de outro aparelho empurra só a minha', () => {
    const { m } = nova();
    const x = m.px[0]!, y = m.py[0]!, z = m.pz[0]!;
    m.baterEm(0, x - RAIO, y, z, 6, 0, 0);
    expect(m.vx[0]!).toBeGreaterThan(3);
    expect(m.px[0]!).toBeGreaterThan(x);
    m.baterEm(0, x + 50, y, z, -6, 0, 0);
    expect(m.vx[0]!).toBeGreaterThan(3);
  });
});

test('a simulação só usa contas que saem iguais em todo navegador', () => {
  for (const f of ['mat', 'pista', 'fisica', 'corrida', 'tipos', 'arena', 'ringue']) {
    const cod = fs.readFileSync(new URL(`./${f}.ts`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    const usadas = new Set([...cod.matchAll(/Math\.(\w+)/g)].map(m => m[1] as string));
    for (const u of usadas) expect(['floor', 'round', 'min', 'max', 'abs', 'sqrt', 'imul'], `${f}: Math.${u}`).toContain(u);
    expect(cod, f).not.toMatch(/\*\*|Date\.|performance\./);
  }
});
