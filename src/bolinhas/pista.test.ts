import { describe, expect, test } from 'vitest';
import { cosseno, seno } from './mat';
import { gerarPista, type No } from './pista';
import type { Dificuldade, Tamanho } from './tipos';

const DIF: Dificuldade[] = ['facil', 'media', 'dificil'];
const TAM: Tamanho[] = ['curta', 'media', 'longa'];
const varias = (f: (p: ReturnType<typeof gerarPista>, nome: string) => void, n = 25) => {
  for (const dificuldade of DIF) for (const tamanho of TAM) for (let k = 1; k <= n; k++)
    f(gerarPista({ semente: k * 104729, tamanho, dificuldade }), `${dificuldade} ${tamanho} ${k}`);
};

test('seno e cosseno próprios batem com os do JavaScript', () => {
  for (let x = -40; x < 40; x += 0.037) {
    expect(Math.abs(seno(x) - Math.sin(x))).toBeLessThan(1e-8);
    expect(Math.abs(cosseno(x) - Math.cos(x))).toBeLessThan(1e-8);
  }
});

describe('gerador de pistas', () => {
  test('a mesma semente dá a mesma pista, e outra semente dá outra', () => {
    const a = gerarPista({ semente: 5, tamanho: 'media', dificuldade: 'media' });
    expect(gerarPista({ semente: 5, tamanho: 'media', dificuldade: 'media' })).toEqual(a);
    expect(gerarPista({ semente: 6, tamanho: 'media', dificuldade: 'media' }).nos).not.toEqual(a.nos);
  });

  test('toda pista começa na largada, acaba na chegada e tem só números de verdade', () => {
    varias((p, nome) => {
      expect(p.pecas[0]?.tipo, nome).toBe('largada');
      expect(p.pecas.at(-1)?.tipo, nome).toBe('chegada');
      expect(p.pecas.filter(x => x.tipo === 'chegada'), nome).toHaveLength(1);
      expect(p.chegada, nome).toBeLessThan((p.nos.at(-1) as No).s);
      for (const n of p.nos) for (const v of [n.x, n.y, n.z, n.meia, n.s, n.vel]) expect(Number.isFinite(v), nome).toBe(true);
      // desce: a chegada fica abaixo da largada
      expect((p.nos.at(-1) as No).y, nome).toBeLessThan(0);
    });
  });

  test('dois trechos nunca se atravessam', () => {
    varias((p, nome) => {
      const { nos } = p;
      for (let i = 0; i < nos.length; i++) for (let j = 0; j < i; j++) {
        const a = nos[i] as No, b = nos[j] as No;
        if (a.s - b.s < a.meia + b.meia + 7.5) continue;
        const longe = Math.hypot(a.x - b.x, a.z - b.z) >= a.meia + b.meia;
        if (!longe) expect(Math.abs(a.y - b.y), nome).toBeGreaterThanOrEqual(6);
      }
    }, 8);
  });

  test('a longa é maior que a curta, e a peça não repete em seguida', () => {
    const comp = (t: Tamanho) => gerarPista({ semente: 77, tamanho: t, dificuldade: 'media' }).chegada;
    expect(comp('longa')).toBeGreaterThan(comp('media'));
    expect(comp('media')).toBeGreaterThan(comp('curta'));
    varias((p, nome) => p.pecas.forEach((x, i) => { if (i) expect(x.tipo, nome).not.toBe(p.pecas[i - 1]?.tipo); }), 6);
  });

  test('a fácil não tem trecho sem muro (fora o vão do salto)', () => {
    for (let k = 1; k < 20; k++) for (const n of gerarPista({ semente: k, tamanho: 'media', dificuldade: 'facil' }).nos)
      if (n.piso) expect(n.muroE && n.muroD).toBeGreaterThan(0);
  });
});
