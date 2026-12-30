// Gerador das pistas: uma fila de peças (reta, curva, ladeira, pinos, ponte estreita, salto...) ligadas ponta com ponta,
// quase sempre descendo, da largada até o arco de chegada. A pista é uma lista de nós (o meio do piso a cada metro e
// pouco, com a largura, a inclinação e os muros) mais os obstáculos; a física e a cena 3D saem dela.
// Uma peça só entra se não passar por cima nem por baixo de outra com pouco espaço; se não couber nenhuma, a anterior
// sai e o gerador tenta de novo. Que dá pra chegar ao fim quem confere é o piloto automático (corrida.ts).
import { cosseno, PI, seno, sorteador } from './mat';
import type { Dificuldade, PistaCfg, Tamanho } from './tipos';

export type TipoPeca =
  | 'largada' | 'reta' | 'curva' | 'esse' | 'ladeira' | 'onda' | 'ponte' | 'pinos' | 'barra' | 'pendulos'
  | 'salto' | 'plataforma' | 'turbo' | 'espiral' | 'degraus' | 'chegada';

/** Um ponto do meio do piso. O piso vai deste nó até o próximo. */
export interface No {
  x: number; y: number; z: number;
  /** pra frente, na horizontal (unitário) */
  fx: number; fz: number;
  /** pra esquerda de quem anda, na horizontal (unitário) */
  lx: number; lz: number;
  /** metade da largura */
  meia: number;
  /** subida do piso por metro pra esquerda (curva inclinada) */
  inc: number;
  /** altura do muro de cada lado (0 = sem muro) */
  muroE: number; muroD: number;
  /** metros que o piso cai de uma vez logo antes deste nó */
  degrau: number;
  /** tem piso daqui até o próximo nó */
  piso: boolean;
  peca: number;
  /** metros desde a largada */
  s: number;
  /** velocidade que o piloto automático tenta manter aqui */
  vel: number;
}

export interface Peca {
  tipo: TipoPeca;
  /** primeiro e último nó */
  de: number; ate: number;
  /** quem cai volta pro começo da última peça segura por onde passou */
  segura: boolean;
}

export type Obstaculo =
  /** cilindro parado que rebate */
  | { t: 'pino'; x: number; y: number; z: number; r: number; h: number }
  /** braço deitado que gira no próprio meio */
  | { t: 'barra'; x: number; y: number; z: number; meia: number; r: number; vel: number; fase: number }
  /** bola pesada pendurada, balançando de lado (x, y, z: onde pendura) */
  | { t: 'pendulo'; x: number; y: number; z: number; lx: number; lz: number; comp: number; r: number; amp: number; vel: number; fase: number }
  /** piso que vai e volta de lado no meio de um vão (x, y, z: meio do tampo) */
  | { t: 'plataforma'; x: number; y: number; z: number; fx: number; fz: number; lx: number; lz: number; meiaL: number; meiaC: number; curso: number; vel: number; fase: number; de: number; ate: number }
  /** faixa no chão que empurra pra frente */
  | { t: 'turbo'; x: number; y: number; z: number; fx: number; fz: number; lx: number; lz: number; meiaL: number; meiaC: number; sobe: number };

export interface Pista {
  cfg: PistaCfg;
  nos: No[];
  pecas: Peca[];
  obstaculos: Obstaculo[];
  /** metros até o arco de chegada (a partir do começo do primeiro nó) */
  chegada: number;
  /** metros da linha de largada */
  largada: number;
}

/** distância entre nós */
const PASSO = 1.5;
/** espaço livre entre dois trechos que se cruzam em alturas diferentes */
const VAO_ALTURA = 7;
const ALVO: Record<Tamanho, number> = { curta: 170, media: 290, longa: 430 };

interface Nivel {
  /** metade da largura normal: mínimo e máximo */
  meia: [number, number];
  /** chance de muro num trecho comum */
  muro: number;
  /** metade da largura da ponte */
  ponte: number;
  muroPonte: boolean;
  /** comprimento do vão do salto */
  vao: [number, number];
  /** muro nas curvas */
  muroCurva: number;
  barraVel: number;
  pesos: Partial<Record<TipoPeca, number>>;
}
const NIVEIS: Record<Dificuldade, Nivel> = {
  facil: {
    meia: [3.6, 4.6], muro: 1, ponte: 2.1, muroPonte: true, vao: [2, 3], muroCurva: 1, barraVel: 0.9,
    pesos: { reta: 2, curva: 4, esse: 3, ladeira: 3, onda: 2, ponte: 1.5, pinos: 3, barra: 1.5, pendulos: 1, salto: 1.5, turbo: 2, espiral: 1.5, degraus: 2 },
  },
  media: {
    meia: [3, 4], muro: 0.65, ponte: 1.5, muroPonte: false, vao: [2.4, 3.8], muroCurva: 1, barraVel: 1.3,
    pesos: { reta: 1.5, curva: 4, esse: 3, ladeira: 3, onda: 2, ponte: 2, pinos: 3, barra: 2, pendulos: 2, salto: 2, plataforma: 1.5, turbo: 2, espiral: 2, degraus: 2 },
  },
  dificil: {
    meia: [2.3, 3.2], muro: 0.2, ponte: 1.05, muroPonte: false, vao: [2.8, 4], muroCurva: 0.55, barraVel: 1.7,
    pesos: { reta: 1, curva: 4, esse: 3, ladeira: 2.5, onda: 2, ponte: 3, pinos: 2.5, barra: 2.5, pendulos: 2.5, salto: 2.5, plataforma: 2.5, turbo: 1.5, espiral: 1.5, degraus: 1.5 },
  },
};

interface Ponta { x: number; y: number; z: number; rumo: number; queda: number; meia: number; inc: number; s: number }
interface Trecho {
  comp: number;
  /** quanto vira (radianos, pra esquerda) */
  vira?: number;
  /** metros que desce por metro andado */
  queda: number;
  meia: number;
  inc?: number;
  muroE?: number; muroD?: number;
  piso?: boolean;
  /** altura e quantidade das ondas do piso */
  onda?: [number, number];
  /** degrau logo no começo (metros que cai de uma vez) */
  degrau?: number;
  vel: number;
}
const MURO = 1.1;

/** Monta a pista da semente. A mesma configuração dá sempre a mesma pista. */
export function gerarPista(cfg: PistaCfg): Pista {
  const rand = sorteador(cfg.semente);
  const nv = NIVEIS[cfg.dificuldade];
  const entre = (a: number, b: number) => a + (b - a) * rand();
  const lado = () => (rand() < 0.5 ? -1 : 1);

  const nos: No[] = [];
  const pecas: Peca[] = [];
  const obstaculos: Obstaculo[] = [];
  let p: Ponta = { x: 0, y: 0, z: 0, rumo: 0, queda: 0, meia: 5, inc: 0, s: 0 };

  function andar(t: Trecho) {
    const n = Math.max(1, Math.round(t.comp / PASSO));
    const d = t.comp / n;
    const giro = (t.vira ?? 0) / n;
    if (t.degrau) p.y -= t.degrau;
    for (let i = 0; i < n; i++) {
      // largura, descida e inclinação mudam aos poucos (três nós) quando a peça troca
      const k = t.piso === false || t.degrau ? 1 : 0.45;
      p.meia += (t.meia - p.meia) * k;
      p.queda += (t.queda - p.queda) * k;
      p.inc += ((t.inc ?? 0) - p.inc) * 0.35;
      const fx = seno(p.rumo), fz = cosseno(p.rumo);
      let y = p.y;
      if (t.onda) y += t.onda[0] * 0.5 * (1 - cosseno((2 * PI * t.onda[1] * i) / n));
      nos.push({
        x: p.x, y, z: p.z, fx, fz, lx: fz, lz: -fx, meia: p.meia, inc: p.inc, muroE: t.muroE ?? 0, muroD: t.muroD ?? 0,
        degrau: i === 0 && nos[nos.length - 1]?.piso ? (t.degrau ?? 0) : 0,
        piso: t.piso !== false, peca: pecas.length, s: p.s, vel: t.vel,
      });
      p.rumo += giro;
      const mx = seno(p.rumo - giro / 2), mz = cosseno(p.rumo - giro / 2);
      p.x += mx * d;
      p.z += mz * d;
      p.y -= p.queda * d;
      p.s += d;
    }
  }

  const muros = (chance: number) => ({ muroE: rand() < chance ? MURO : 0, muroD: rand() < chance ? MURO : 0 });
  const dois = { muroE: MURO, muroD: MURO };
  const larg = () => entre(nv.meia[0], nv.meia[1]);

  /** Constrói uma peça a partir da ponta; quem chama confere o espaço. */
  function construir(tipo: TipoPeca) {
    const de = nos.length;
    const no = (i: number) => nos[i] as No;
    switch (tipo) {
      case 'largada':
        andar({ comp: 15, queda: 0.03, meia: 5, ...dois, vel: 8 });
        andar({ comp: 6, queda: 0.12, meia: 4.2, ...dois, vel: 9 });
        break;
      case 'reta':
        andar({ comp: entre(9, 16), queda: entre(0.04, 0.12), meia: larg(), ...muros(nv.muro), vel: 10 });
        break;
      case 'curva': {
        const v = lado(), r = entre(8, 14), ang = entre(0.7, 1.7);
        const m = rand() < nv.muroCurva ? MURO : 0;
        // o lado de fora sobe: quem vai rápido encosta nele
        andar({ comp: r * ang, vira: v * ang, queda: entre(0.06, 0.13), meia: larg() + 0.3, inc: -v * 0.16,
          muroE: v < 0 ? m : m * (nv.muro > 0.5 ? 1 : 0), muroD: v > 0 ? m : m * (nv.muro > 0.5 ? 1 : 0), vel: m ? 9.5 : 6.5 });
        break;
      }
      case 'esse': {
        const v = lado(), r = entre(8, 11), ang = entre(0.7, 1.15), q = entre(0.06, 0.12), l = larg();
        const m = rand() < nv.muroCurva ? dois : {};
        for (const k of [1, -1, 1]) andar({ comp: r * ang, vira: v * k * ang, queda: q, meia: l, inc: -v * k * 0.1, ...m, vel: 'muroE' in m ? 9 : 6 });
        break;
      }
      case 'ladeira':
        andar({ comp: entre(9, 15), queda: entre(0.32, 0.5), meia: larg(), ...muros(nv.muro), vel: 13 });
        andar({ comp: 6, queda: 0.02, meia: larg(), ...dois, vel: 12 });
        break;
      case 'onda':
        andar({ comp: entre(15, 20), queda: 0.11, meia: larg(), ...muros(Math.max(nv.muro, 0.4)), onda: [entre(0.8, 1.25), 2], vel: 10 });
        break;
      case 'ponte': {
        const m = nv.muroPonte ? dois : {};
        andar({ comp: 4.5, queda: 0.03, meia: nv.ponte, ...dois, vel: 6 });
        andar({ comp: entre(8, 14), vira: lado() * entre(0, 0.5), queda: 0.05, meia: nv.ponte, ...m, vel: 5.5 });
        andar({ comp: 4.5, queda: 0.05, meia: 3.4, ...m, vel: 8 });
        break;
      }
      case 'pinos': {
        const l = 4.8, comp = entre(15, 21);
        andar({ comp, queda: 0.2, meia: l, ...dois, vel: 9 });
        let fila = 0;
        for (let i = de + 3; i < nos.length - 2; i += 2, fila++) {
          const n = no(i);
          for (let d = fila % 2 ? -3.3 : -2.2; d <= 3.4; d += 2.2)
            obstaculos.push({ t: 'pino', x: n.x + n.lx * d, y: n.y + n.inc * d, z: n.z + n.lz * d, r: 0.32, h: 1.5 });
        }
        break;
      }
      case 'barra': {
        andar({ comp: 13.5, queda: 0.03, meia: 5, ...(nv.muro > 0.5 ? dois : {}), vel: 8 });
        const n = no(de + 5);
        obstaculos.push({ t: 'barra', x: n.x, y: n.y + 0.5, z: n.z, meia: 4, r: 0.32, vel: lado() * nv.barraVel * entre(0.85, 1.2), fase: entre(0, 6) });
        break;
      }
      case 'pendulos': {
        andar({ comp: 18, queda: 0.07, meia: 3.4, ...muros(nv.muro), vel: 8.5 });
        const f = entre(0, 6), v = entre(1.5, 1.9);
        for (let i = 0; i < 3; i++) {
          const n = no(de + 3 + i * 3);
          obstaculos.push({ t: 'pendulo', x: n.x, y: n.y + 7, z: n.z, lx: n.lx, lz: n.lz, comp: 6, r: 0.85, amp: 0.62, vel: v, fase: f + i * 1.4 });
        }
        break;
      }
      case 'salto': {
        const l = larg();
        andar({ comp: 10.5, queda: 0.34, meia: l, ...dois, vel: 13 });
        andar({ comp: 3, queda: -0.1, meia: l, ...dois, vel: 13 });
        andar({ comp: entre(nv.vao[0], nv.vao[1]), queda: 0, meia: l, piso: false, vel: 12 });
        andar({ comp: 12, queda: 0.05, meia: Math.max(l, 3.8), ...dois, degrau: 1.2, vel: 9 });
        break;
      }
      case 'plataforma': {
        andar({ comp: 6, queda: 0.03, meia: 3.4, vel: 6.5 });
        const a = nos.length - 1;
        const vao = 7.5;
        andar({ comp: vao, queda: 0, meia: 2.2, piso: false, vel: 6.5 });
        const b = nos.length;
        const n = no(a + 1);
        obstaculos.push({ t: 'plataforma', x: n.x + n.fx * vao / 2, y: n.y - 0.02, z: n.z + n.fz * vao / 2, fx: n.fx, fz: n.fz, lx: n.lx, lz: n.lz,
          meiaL: 2.2, meiaC: vao / 2 - 0.15, curso: 2.2, vel: entre(0.8, 1.1), fase: entre(0, 6), de: a, ate: b });
        andar({ comp: 7.5, queda: 0.04, meia: 4.4, ...(nv.muro > 0.5 ? dois : {}), degrau: 0.15, vel: 8 });
        break;
      }
      case 'turbo': {
        andar({ comp: 15, queda: 0.05, meia: Math.max(larg(), 3), ...dois, vel: 13 });
        for (const i of [2, 6]) {
          const n = no(de + i), n2 = no(de + i + 1);
          obstaculos.push({ t: 'turbo', x: n.x, y: n.y, z: n.z, fx: n.fx, fz: n.fz, lx: n.lx, lz: n.lz, meiaL: 1.5, meiaC: 1.4, sobe: (n2.y - n.y) / PASSO });
        }
        break;
      }
      case 'espiral': {
        const v = lado(), r = entre(9, 11), ang = entre(4.2, 7.5);
        andar({ comp: r * ang, vira: v * ang, queda: 0.17, meia: Math.max(larg(), 3), inc: -v * 0.2, ...dois, vel: 10 });
        break;
      }
      case 'degraus': {
        const l = larg(), n = 3 + Math.floor(rand() * 3), m = muros(Math.max(nv.muro, 0.5));
        for (let i = 0; i < n; i++) andar({ comp: 4.5, queda: 0.02, meia: l, ...m, degrau: 0.55, vel: 8 });
        break;
      }
      case 'chegada':
        andar({ comp: 9, queda: 0.05, meia: 4.5, ...dois, vel: 11 });
        andar({ comp: 24, queda: 0, meia: 7, ...dois, vel: 6 });
        break;
    }
    pecas.push({ tipo, de, ate: nos.length - 1, segura: tipo !== 'plataforma' && tipo !== 'barra' && tipo !== 'pinos' && tipo !== 'pendulos' });
  }

  /** Os nós novos ficam longe dos antigos (de lado ou em altura)? */
  function cabe(de: number): boolean {
    for (let i = de; i < nos.length; i++) {
      const a = nos[i] as No;
      for (let j = 0; j < i; j++) {
        const b = nos[j] as No;
        const dx = a.x - b.x, dz = a.z - b.z, m = a.meia + b.meia + 2.5;
        // os vizinhos no caminho podem ficar perto
        if (a.s - b.s < m + 5) continue;
        const dy = a.y - b.y;
        if (dx * dx + dz * dz < m * m && dy < VAO_ALTURA && dy > -VAO_ALTURA) return false;
      }
    }
    return true;
  }

  const tipos = Object.keys(nv.pesos) as TipoPeca[];
  function sortearTipo(ant: TipoPeca | undefined, usados: Map<TipoPeca, number>): TipoPeca {
    // peça que já saiu pesa menos, e a mesma nunca vem duas vezes seguidas: as pistas ficam variadas
    const peso = (t: TipoPeca) => (t === ant ? 0 : (nv.pesos[t] ?? 0) / (1 + (usados.get(t) ?? 0) * 1.5));
    let x = rand() * tipos.reduce((n, t) => n + peso(t), 0);
    for (const t of tipos) if ((x -= peso(t)) < 0) return t;
    return 'reta';
  }

  type Guarda = { p: Ponta; nos: number; obs: number };
  const pilha: Guarda[] = [];
  const guardar = (): Guarda => ({ p: { ...p }, nos: nos.length, obs: obstaculos.length });
  const voltar = (g: Guarda) => { p = { ...g.p }; nos.length = g.nos; obstaculos.length = g.obs; };

  construir('largada');
  for (let volta = 0; volta < 400; volta++) {
    const acabou = p.s >= ALVO[cfg.tamanho];
    let entrou = false;
    for (let k = 0; k < 8 && !entrou; k++) {
      const g = guardar();
      const usados = new Map<TipoPeca, number>();
      for (const x of pecas) usados.set(x.tipo, (usados.get(x.tipo) ?? 0) + 1);
      construir(acabou ? 'chegada' : sortearTipo(pecas[pecas.length - 1]?.tipo, usados));
      if (cabe(g.nos)) { pilha.push(g); entrou = true; } else { pecas.pop(); voltar(g); if (acabou) break; }
    }
    if (entrou && acabou) break;
    if (!entrou && pilha.length) {
      // sem saída: tira as duas últimas e tenta outro caminho
      for (let k = 0; k < 2 && pilha.length; k++) { voltar(pilha.pop() as Guarda); pecas.pop(); }
    }
  }
  const fim = pecas[pecas.length - 1] as Peca;
  return { cfg, nos, pecas, obstaculos, largada: 13.5, chegada: (nos[fim.de] as No).s + 12 };
}

/** O nó `i`, preso às pontas da pista. */
export const noDe = (p: Pista, i: number): No => p.nos[i < 0 ? 0 : i >= p.nos.length ? p.nos.length - 1 : i] as No;
