// Os adversários do computador no Pilote a bolinha sem sala: correm no piloto automático (Corrida), ao lado da bolinha de
// quem joga. A bolinha da pessoa é simulada pela cena; daqui só sai onde cada adversário está, como se viesse da rede.
import { Corrida, vaga } from './corrida';
import { H, PASSOS_S } from './fisica';
import { gerarPista } from './pista';
import type { EstadoBolinha, PistaCfg } from './tipos';

export const NIVEIS_RIVAIS = ['calmo', 'normal', 'veloz'] as const;
export type NivelRivais = (typeof NIVEIS_RIVAIS)[number];
/** quanto cada nível multiplica o ritmo do piloto automático */
export const RITMO: Record<NivelRivais, number> = { calmo: 0.8, normal: 1, veloz: 1.25 };

export class Rivais {
  private readonly c: Corrida;

  constructor(cfg: PistaCfg, semente: number, readonly n: number, nivel: NivelRivais) {
    const pista = gerarPista(cfg);
    this.c = new Corrida(pista, semente, n, undefined, RITMO[nivel]);
    // a primeira vaga da largada é de quem joga
    const m = this.c.mundo;
    for (let i = 0; i < n; i++) {
      const p = vaga(pista, i + 1);
      m.px[i] = p.x; m.py[i] = p.y; m.pz[i] = p.z;
      (this.c.rastros[i] as Corrida['rastros'][number]).no = 8 - Math.floor((i + 1) / 7);
    }
  }

  /** Corre até `ms` depois da largada. `humano`: a bolinha de quem joga (as do computador batem nela). */
  avancar(ms: number, humano: EstadoBolinha | null = null) {
    const m = this.c.mundo, ate = Math.floor((ms / 1000) * PASSOS_S);
    while (m.k < ate) {
      this.c.passo();
      if (humano) for (let i = 0; i < this.n; i++) m.baterEm(i, humano[0], humano[1], humano[2], humano[3], humano[4], humano[5]);
    }
  }
  /** Corre até a última chegar. */
  terminar() { while (!this.c.acabou) this.c.passo(); }

  estado(i: number): EstadoBolinha {
    const m = this.c.mundo, v = m.parada[i] ? 0 : 1;
    return [m.px[i] as number, m.py[i] as number, m.pz[i] as number, (m.vx[i] as number) * v, (m.vy[i] as number) * v, (m.vz[i] as number) * v,
      (this.c.rastros[i] as Corrida['rastros'][number]).s];
  }
  /** ms da largada até chegar; null = ainda corre */
  chegou(i: number): number | null {
    const k = (this.c.rastros[i] as Corrida['rastros'][number]).chegou;
    return k < 0 ? null : Math.round(k * H * 1000);
  }
}
