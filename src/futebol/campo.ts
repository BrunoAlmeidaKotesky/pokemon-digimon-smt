// O campo cresce com a quantidade de jogadores: pouca gente, quadra de bairro; time completo, estádio.
import type { Campo } from './tipos';

const arred = (v: number) => Math.round(v * 2) / 2;

/** n: jogadores por time, contando o goleiro. */
export function campoPara(n: number): Campo {
  const L = arred(40 + n * 9), P = arred(L * 0.63);
  const golL = arred(6.6 + n * 0.31);
  const areaX = arred(6 + L * 0.085), peqX = arred(areaX * 0.36);
  return {
    L, P, golL, golA: 3.9,
    areaX, areaY: arred(Math.min(P * 0.66, golL + areaX * 1.7)),
    peqX, peqY: arred(golL + peqX * 1.6),
    penalti: arred(areaX * 0.69), raio: arred(5 + L * 0.045),
    vista: 34 + n * 2.5,
    ritmo: 1.03 + (n - 2) * 0.02,
    cenario: n <= 3 ? 'quadra' : n <= 7 ? 'arena' : 'estadio',
  };
}
