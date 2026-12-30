// Regras de quem corre: por onde cada bolinha já passou, quando caiu e pra onde volta, quando chegou; o piloto
// automático; e a corrida automática inteira (Corrida), que cada aparelho roda igual a partir da semente.
import { H, Mundo, poseDe, RAIO, type Malha, type Pose } from './fisica';
import { limitar, seno, sorteador } from './mat';
import { gerarPista, noDe, type No, type Pista } from './pista';
import { MAX_BOLINHAS, type Dificuldade, type PistaCfg, type ResultadoCorrida, type Tamanho } from './tipos';

/** quanto a bolinha fica parada antes de voltar pra pista (s) */
export const VOLTA_S = 1.1;
/** quedas no mesmo trecho até ele ser pulado */
const PULA_DEPOIS = 4;
/** sem avançar por este tempo (s), a bolinha automática volta pro começo do trecho */
const EMPACOU_S = 6;
/** a corrida automática nunca passa disto (s): quem faltar entra na ordem do progresso */
const LIMITE_S = 240;

const COLUNAS = [0, -1, 1, -2, 2, -3, 3];
/** Posições de largada, em fileiras, do meio pros lados e da frente pra trás. */
export function vaga(pista: Pista, i: number): { x: number; y: number; z: number } {
  const fila = Math.floor(i / 7);
  const n = noDe(pista, 8 - fila);
  const d = (COLUNAS[i % 7] as number) * 1.25 + (fila % 2 ? 0.3 : -0.3);
  return { x: n.x + n.lx * d, y: n.y + RAIO + 0.02, z: n.z + n.lz * d };
}

/** Por onde uma bolinha anda na pista: o nó mais perto, o progresso, as quedas. */
export class Rastro {
  /** nó mais perto */
  no = 0;
  /** metros desde a largada, e o máximo até agora */
  s = 0; max = 0;
  quedas = 0;
  /** passo em que volta pra pista (0 = está nela) */
  voltaEm = 0;
  /** passo em que chegou (-1 = ainda não) */
  chegou = -1;
  /** trechos pulados depois de muitas quedas */
  pulos = 0;
  private trecho = -1;
  private quedasNoTrecho = 0;
  private maxVisto = 0;
  private maxEm = 0;

  constructor(readonly pista: Pista) {}

  /** Depois de cada passo do mundo. Devolve o que aconteceu com a bolinha `i`. */
  seguir(m: Mundo, i: number, empaca = false): '' | 'caiu' | 'voltou' | 'chegou' {
    const { nos } = this.pista;
    if (this.voltaEm) {
      if (m.k < this.voltaEm) return '';
      this.voltaEm = 0;
      m.parada[i] = 0;
      return 'voltou';
    }
    const x = m.px[i] as number, y = m.py[i] as number, z = m.pz[i] as number;
    let melhor = Infinity, no = this.no;
    for (let k = Math.max(0, this.no - 3); k <= this.no + 5 && k < nos.length; k++) {
      const n = nos[k] as No;
      const dx = x - n.x, dz = z - n.z, dy = (y - n.y) * 0.5, q = dx * dx + dz * dz + dy * dy;
      if (q < melhor) { melhor = q; no = k; }
    }
    this.no = no;
    const n = nos[no] as No;
    const dx = x - n.x, dz = z - n.z;
    this.s = n.s + limitar(dx * n.fx + dz * n.fz, -1.5, 1.5);
    if (this.s > this.max) this.max = this.s;
    if (this.chegou < 0 && this.s >= this.pista.chegada) { this.chegou = m.k; return 'chegou'; }
    const lado = dx * n.lx + dz * n.lz;
    const fora = y < n.y - Math.abs(n.inc) * n.meia - 3.5 || lado > n.meia + 7 || lado < -n.meia - 7;
    if (this.max > this.maxVisto + 1) { this.maxVisto = this.max; this.maxEm = m.k; }
    const parou = empaca && this.chegou < 0 && (m.k - this.maxEm) * H > EMPACOU_S;
    if (!fora && !parou) return '';
    this.maxEm = m.k;
    this.voltar(m, i);
    return 'caiu';
  }

  /** Tira da pista e deixa pronta no começo do último trecho seguro (ou do próximo, depois de muitas quedas). */
  private voltar(m: Mundo, i: number) {
    const { pecas } = this.pista;
    this.quedas++;
    let alvo = 0;
    for (let k = 0; k < pecas.length; k++) if ((pecas[k] as { segura: boolean }).segura && (pecas[k] as { de: number }).de <= this.no) alvo = k;
    this.quedasNoTrecho = alvo === this.trecho ? this.quedasNoTrecho + 1 : 1;
    if (this.quedasNoTrecho > PULA_DEPOIS && this.chegou < 0) {
      for (let k = alvo + 1; k < pecas.length; k++) if ((pecas[k] as { segura: boolean }).segura) { alvo = k; break; }
      this.pulos++;
      this.quedasNoTrecho = 1;
    }
    this.trecho = alvo;
    // no começo do trecho, um pouco pra dentro; de lados alternados pra não nascerem uma dentro da outra
    this.no = Math.min(pecas[alvo] ? (pecas[alvo] as { de: number }).de + 1 : 0, this.pista.nos.length - 1);
    const n = this.pista.nos[this.no] as No;
    const d = (((i * 5) % 7) - 3) / 3 * Math.max(0, n.meia - 1.2);
    m.px[i] = n.x + n.lx * d; m.py[i] = n.y + n.inc * d + 1.6; m.pz[i] = n.z + n.lz * d;
    m.vx[i] = n.fx * 2; m.vy[i] = 0; m.vz[i] = n.fz * 2;
    m.parada[i] = 1;
    this.voltaEm = m.k + Math.round(VOLTA_S / H);
    this.s = n.s;
  }
}

const pose: Pose = { x: 0, y: 0, z: 0, ang: 0 };

/**
 * Piloto automático: mira num ponto mais à frente no meio da pista (mais um desvio só dele) e acelera pra manter a
 * velocidade do trecho. `ritmo` multiplica a velocidade; `desvio` vai de -1 a 1 da largura. Escreve em ax/az.
 */
export function pilotar(m: Mundo, i: number, r: Rastro, ritmo: number, desvio: number, ax: Float64Array, az: Float64Array) {
  const { pista } = m;
  const n = noDe(pista, r.no);
  const vx = m.vx[i] as number, vz = m.vz[i] as number;
  if (r.chegou >= 0) {
    // depois do arco: vai até o fundo e para
    const falta = (pista.nos[pista.nos.length - 1] as No).s - 3 - r.s;
    const q = falta > 0 ? Math.min(5, falta) : 0;
    ax[i] = (n.fx * q - vx) * 2; az[i] = (n.fz * q - vz) * 2;
    return;
  }
  const v = Math.sqrt(vx * vx + vz * vz);
  const alvo = noDe(pista, r.no + 2 + Math.floor(v * 0.22));
  let d = desvio * Math.max(0, alvo.meia - 1.1);
  for (const o of pista.obstaculos) {
    // na plataforma, o meio da pista é onde ela está agora
    if (o.t === 'plataforma' && r.no >= o.de - 3 && r.no <= o.ate - 1) {
      poseDe(o, m.t + 0.25, pose);
      d = (pose.x - o.x) * o.lx + (pose.z - o.z) * o.lz + desvio * 0.5;
    }
  }
  const dx = alvo.x + alvo.lx * d - (m.px[i] as number), dz = alvo.z + alvo.lz * d - (m.pz[i] as number);
  const q = Math.sqrt(dx * dx + dz * dz) || 1;
  const quer = n.vel * ritmo;
  // quase parada (presa num pino, num muro): balança de lado até sair
  if (v < 1.5 && m.t > 3) {
    const b = 9 * seno(2.6 * m.t + i * 1.7);
    ax[i] = n.fx * 6 + n.lx * b; az[i] = n.fz * 6 + n.lz * b;
    return;
  }
  let gx = (dx / q * quer - vx) * 3, gz = (dz / q * quer - vz) * 3;
  const g = Math.sqrt(gx * gx + gz * gz), max = m.chao[i] ? 11 : 2.5;
  if (g > max) { gx *= max / g; gz *= max / g; }
  ax[i] = gx; az[i] = gz;
}

/** aceleração do jogador inclinando tudo (m/s²); no ar manda bem menos */
const FORCA = 10, FORCA_AR = 3.5;
/**
 * O comando do jogador: (dx, dz) é pra onde ele inclina no mundo, com tamanho até 1. Freia melhor do que acelera e tem
 * um freio que cresce com a velocidade, senão descida vira bala.
 */
export function comandar(m: Mundo, i: number, dx: number, dz: number, ax: Float64Array, az: Float64Array) {
  const vx = m.vx[i] as number, vz = m.vz[i] as number;
  const contra = dx * vx + dz * vz < 0 ? 1.5 : 1;
  const f = (m.chao[i] ? FORCA : FORCA_AR) * contra, freio = m.chao[i] ? 0.4 : 0;
  ax[i] = dx * f - vx * freio;
  az[i] = dz * f - vz * freio;
}

/** Uma corrida automática em andamento. */
export class Corrida {
  readonly mundo: Mundo;
  readonly rastros: Rastro[];
  /** ordem de chegada até agora */
  readonly chegada: number[] = [];
  private readonly ax: Float64Array;
  private readonly az: Float64Array;
  /** jeito de cada uma: ritmo de base e as ondas do ritmo e do desvio */
  private readonly jeito: { r: number; a: number; b: number; c: number; d: number; e: number; f: number }[];

  /** `forca` multiplica o ritmo de todas (o nível dos adversários do computador); 1 = a corrida de sempre. */
  constructor(readonly pista: Pista, semente: number, readonly n: number, malha?: Malha, forca = 1) {
    this.mundo = new Mundo(pista, n, malha);
    this.rastros = Array.from({ length: n }, () => new Rastro(pista));
    this.ax = new Float64Array(n);
    this.az = new Float64Array(n);
    const rand = sorteador(semente);
    // as vagas de largada são sorteadas: escolher primeiro não dá vantagem
    const vagas = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [vagas[i], vagas[j]] = [vagas[j] as number, vagas[i] as number];
    }
    for (let i = 0; i < n; i++) {
      const p = vaga(pista, vagas[i] as number);
      this.mundo.px[i] = p.x; this.mundo.py[i] = p.y; this.mundo.pz[i] = p.z;
      (this.rastros[i] as Rastro).no = 8 - Math.floor((vagas[i] as number) / 7);
    }
    this.jeito = Array.from({ length: n }, () => ({
      r: (0.97 + rand() * 0.06) * forca, a: 0.5 + rand() * 0.5, b: rand() * 6.28, c: 0.25 + rand() * 0.35, d: rand() * 6.28, e: 0.9 + rand() * 0.6, f: rand() * 6.28,
    }));
  }

  get acabou(): boolean { return this.chegada.length === this.n; }

  passo() {
    const { mundo: m, rastros } = this;
    const t = m.t;
    let meio = 0;
    for (const r of rastros) meio += r.s;
    meio /= this.n;
    for (let i = 0; i < this.n; i++) {
      const r = rastros[i] as Rastro, j = this.jeito[i] as (typeof this.jeito)[number];
      // cada uma acelera e cansa em horas diferentes; quem ficou pra trás força um pouco mais
      const animo = 0.13 * seno(j.a * t + j.b) + 0.12 * limitar((meio - r.s) / 40, -1, 1);
      const desvio = limitar(0.75 * seno(j.c * t + j.d) + 0.35 * seno(j.e * t + j.f), -1, 1);
      pilotar(m, i, r, j.r * (1 + animo), desvio, this.ax, this.az);
    }
    m.passo(this.ax, this.az);
    for (let i = 0; i < this.n; i++) if ((rastros[i] as Rastro).seguir(m, i, true) === 'chegou') this.chegada.push(i);
    if (m.k * H >= LIMITE_S) this.fechar();
  }

  /** A colocação de agora: quem chegou, depois os outros por progresso. */
  colocacao(): number[] {
    const resto = Array.from({ length: this.n }, (_, i) => i).filter(i => (this.rastros[i] as Rastro).chegou < 0);
    resto.sort((a, b) => (this.rastros[b] as Rastro).s - (this.rastros[a] as Rastro).s || a - b);
    return [...this.chegada, ...resto];
  }

  private fechar() {
    for (const i of this.colocacao().slice(this.chegada.length)) {
      (this.rastros[i] as Rastro).chegou = this.mundo.k;
      this.chegada.push(i);
    }
  }

  resultado(): ResultadoCorrida {
    const tempos = this.rastros.map(r => Math.round(r.chegou * H * 1000));
    return { ordem: [...this.chegada], tempos, duracao: Math.max(...tempos) };
  }
}

/** Corre a corrida automática inteira de uma vez (o host usa pra saber o resultado). */
export function correr(cfg: PistaCfg, semente: number, n: number): ResultadoCorrida {
  const c = new Corrida(gerarPista(cfg), semente, Math.min(n, MAX_BOLINHAS));
  while (!c.acabou) c.passo();
  return c.resultado();
}

/** Os números de uma prova com o piloto automático: serve pra aprovar a pista e pros limites da corrida pilotada. */
export function provar(cfg: PistaCfg, n = 6) {
  const pista = gerarPista(cfg);
  const c = new Corrida(pista, 7, n);
  while (!c.acabou && c.mundo.k * H < 150) c.passo();
  const quedas = c.rastros.reduce((t, r) => t + r.quedas, 0) / n;
  const pulos = c.rastros.reduce((t, r) => t + r.pulos, 0);
  const tempos = c.rastros.map(r => r.chegou * H).filter(t => t > 0).sort((a, b) => a - b);
  return { pista, acabou: c.acabou, quedas, pulos, tempo: tempos[Math.floor(tempos.length / 2)] ?? 150 };
}

const QUEDAS_MAX: Record<Dificuldade, number> = { facil: 0.5, media: 1.5, dificil: 3 };
const provas = new Map<string, ReturnType<typeof provar>>();
function prova(cfg: PistaCfg) {
  const k = `${cfg.semente}|${cfg.tamanho}|${cfg.dificuldade}`;
  let p = provas.get(k);
  if (!p) {
    p = provar(cfg);
    if (provas.size > 20) provas.clear();
    provas.set(k, p);
  }
  return p;
}

/**
 * Sorteia uma pista já conferida: seis bolinhas no piloto automático chegam ao fim, sem pular trecho e sem cair demais.
 * Pista reprovada é trocada por outra; se nenhuma passar em 12 tentativas, fica a de menos quedas.
 */
export function sortearPista(rand: () => number, tamanho: Tamanho, dificuldade: Dificuldade): PistaCfg {
  let melhor: PistaCfg | null = null, menos = Infinity;
  for (let i = 0; i < 12; i++) {
    const cfg: PistaCfg = { semente: Math.floor(rand() * 2147483648), tamanho, dificuldade };
    const p = prova(cfg);
    if (p.acabou && !p.pulos && p.quedas <= QUEDAS_MAX[dificuldade]) return cfg;
    const nota = p.quedas + p.pulos * 10 + (p.acabou ? 0 : 1000);
    if (nota < menos) { menos = nota; melhor = cfg; }
  }
  return melhor as PistaCfg;
}

/** Comprimento da pista em metros e o tempo (ms) que o piloto automático leva nela, pros limites da corrida pilotada. */
export function medidasDaPista(cfg: PistaCfg): { comprimento: number; tempoPiloto: number } {
  const p = prova(cfg);
  return { comprimento: p.pista.chegada - p.pista.largada, tempoPiloto: Math.round(p.tempo * 1000) };
}

