// A arena do Empurra-empurra: sai igual da mesma semente, nasce ligada, o chão nunca se parte e acaba no tempo certo.
import { expect, it } from 'vitest';
import { AVISO_S, chaveHex, FORMAS, gerarArena, hexDe, ladrilhoEm, RITMOS, TAMANHOS_ARENA, type Arena, type ArenaCfg } from './arena';
import { PASSOS_S } from './fisica';

const cfg = (semente: number, p: Partial<ArenaCfg> = {}): ArenaCfg => ({ semente, tamanho: 'media', ritmo: 'normal', n: 6, ...p });
/** quantos ladrilhos dá pra alcançar a partir de um, entre os que estão de pé no passo k */
function alcance(a: Arena, k: number): [number, number] {
  const vivos = a.ladrilhos.map((l, i) => (l.cai > k ? i : -1)).filter(i => i >= 0);
  if (!vivos.length) return [0, 0];
  const visto = new Set([vivos[0]!]), fila = [vivos[0]!];
  while (fila.length) for (const j of a.ladrilhos[fila.pop()!]!.viz) if (a.ladrilhos[j]!.cai > k && !visto.has(j)) { visto.add(j); fila.push(j); }
  return [visto.size, vivos.length];
}

it('a mesma semente dá a mesma arena; outra dá outra', () => {
  expect(gerarArena(cfg(7))).toEqual(gerarArena(cfg(7)));
  expect(gerarArena(cfg(7)).ladrilhos).not.toEqual(gerarArena(cfg(8)).ladrilhos);
});

it('acha o ladrilho de qualquer ponto', () => {
  const a = gerarArena(cfg(3));
  a.ladrilhos.forEach((l, i) => {
    expect(hexDe(l.x, l.z)).toEqual([l.q, l.r]);
    expect(a.mapa.get(chaveHex(l.q, l.r))).toBe(i);
    for (const [x, z] of [[0.9, 0], [-0.9, 0], [0, 1], [0, -1], [0.4, 0.75]] as const) expect(ladrilhoEm(a, l.x + x, l.z + z)).toBe(i);
  });
  expect(ladrilhoEm(a, 500, 0)).toBe(-1);
});

it('em muitas sementes: todas as formas, chão ligado do começo ao fim, aviso antes de cada queda e vagas boas', { timeout: 60_000 }, () => {
  const formas = new Set<string>();
  for (let s = 1; s <= 120; s++) {
    const n = 2 + (s % 15), c = cfg(s * 7919, { n, tamanho: TAMANHOS_ARENA[s % 3]!, ritmo: RITMOS[Math.floor(s / 3) % 3]! });
    const a = gerarArena(c), nome = `semente ${c.semente}`;
    formas.add(a.forma);
    expect(a.ladrilhos.length, nome).toBeGreaterThanOrEqual(Math.max(46, n * 7));
    for (const k of new Set(a.ladrilhos.map(l => l.cai))) { const [foi, tem] = alcance(a, k); expect(foi, `${nome} passo ${k}`).toBe(tem); }
    for (const l of a.ladrilhos) expect(l.cai - l.avisa, nome).toBe(Math.round(AVISO_S[c.ritmo] * PASSOS_S));
    expect(Math.min(...a.ladrilhos.map(l => l.avisa)) / PASSOS_S, nome).toBeGreaterThan(4);
    expect(a.fim).toBe(Math.max(...a.ladrilhos.map(l => l.cai)));
    expect(a.fim / PASSOS_S, nome).toBeGreaterThan(30);
    expect(a.fim / PASSOS_S, nome).toBeLessThan(105);
    expect(a.vagas).toHaveLength(n);
    for (const [i, v] of a.vagas.entries()) {
      const l = a.ladrilhos[ladrilhoEm(a, v.x, v.z)]!;
      expect(l.cai / PASSOS_S, nome).toBeGreaterThan(7);
      for (const w of a.vagas.slice(0, i)) expect(Math.hypot(v.x - w.x, v.z - w.z), nome).toBeGreaterThan(1.8);
      for (const p of a.pinos) expect(Math.hypot(v.x - p.x, v.z - p.z), nome).toBeGreaterThan(1.6);
      if (a.barra) expect(Math.hypot(v.x - a.barra.x, v.z - a.barra.z), nome).toBeGreaterThan(a.barra.meia + 1);
    }
  }
  expect(formas.size).toBe(FORMAS.length);
});
