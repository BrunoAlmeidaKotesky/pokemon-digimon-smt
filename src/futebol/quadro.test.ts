import { describe, expect, it } from 'vitest';
import { Partida } from './partida';
import { desempacotar, empacotar, misturar } from './quadro';
import type { QuadroFut, Time } from './tipos';

const at = { vel: 65, chu: 65, pas: 65, dri: 65, def: 65, for: 65 };
const time = () => Array.from({ length: 11 }, () => ({ at }));
const p = new Partida({ times: [time(), time()], pessoas: Array.from({ length: 16 }, (_, i) => (i % 2) as Time), semente: 3, duracao: 60, nivel: 'normal', faltas: true, impedimento: true, empate: 'penaltis' });
const quadros: QuadroFut[] = [];
for (let i = 0; i < 60 * 200 && p.fase !== 'fim'; i++) { p.passo([]); if (i % 3 === 0) quadros.push(p.quadro()); }
quadros.push(p.quadro());

describe('quadro na rede', () => {
  it('vai e volta igual, com folga de arredondamento, a partida inteira', () => {
    let antes: QuadroFut | null = null;
    for (const q of quadros) {
      const r: QuadroFut = desempacotar(JSON.parse(JSON.stringify(empacotar(q, antes?.lances.at(-1)?.n ?? 0))), antes)!;
      expect(r).not.toBeNull();
      expect([r.k, r.fase, r.placar, r.dono, r.cobrador, r.sel, r.tempo, r.ataque, r.disputa]).toEqual([q.k, q.fase, q.placar, q.dono, q.cobrador, q.sel, q.tempo, q.ataque, q.disputa]);
      expect(r.lances.map(l => l.n)).toEqual(q.lances.map(l => l.n));
      q.j.forEach((j, i) => {
        const s = r.j[i]!;
        expect(Math.hypot(s.x - j.x, s.y - j.y)).toBeLessThan(0.01);
        expect([s.acao, s.lado, s.amarelo, s.expulso]).toEqual([j.acao, j.lado, j.amarelo, j.expulso]);
      });
      antes = r;
    }
  });
  it('é pequeno', () => {
    const t = quadros.map(q => JSON.stringify(empacotar(q, q.lances.at(-1)?.n ?? 0)).length);
    expect(Math.max(...t)).toBeLessThan(620);
  });
  it('recusa lixo', () => {
    const bom = empacotar(quadros[50]!);
    for (const x of [null, 1, 'a', {}, { b: '', n: [], l: [] }, { ...bom, b: 'AAAA' }, { ...bom, n: [NaN] }, { ...bom, n: [0, 99] }, { ...bom, l: 3 }]) expect(desempacotar(x, null)).toBeNull();
  });
});
describe('misturar', () => {
  it('meio do caminho, sem arrastar quem trocou de lugar', () => {
    const a = quadros[60]!, b: QuadroFut = { ...a, k: a.k + 1, j: a.j.map((j, i) => ({ ...j, x: j.x + (i ? 1 : 30) })) };
    const m = misturar(a, b, 0.5);
    expect(m.j[1]!.x).toBeCloseTo(a.j[1]!.x + 0.5);
    expect(m.j[0]!.x).toBe(b.j[0]!.x);
  });
});
