// Os adversários do computador no Empurra-empurra. Cada um pensa algumas vezes por segundo: testa 16 direções (e ficar
// parado), imagina onde estaria no próximo segundo e fica com a melhor, fugindo de buraco, da beirada e do chão que já está
// tremendo. Eles só sabem o que aparece na tela: a hora em que um ladrilho cai, só depois que ele começa a avisar.
import { H, PASSOS_S } from './fisica';
import { cosseno, seno, sorteador } from './mat';
import { ladrilhoEm, type Arena, type Ladrilho } from './arena';
import { IMPULSO, VEL, type Ringue } from './ringue';

export const NIVEIS_BRIGA = ['calmo', 'normal', 'bravo'] as const;
export type NivelBriga = (typeof NIVEIS_BRIGA)[number];
interface Jeito {
  /** segundos entre uma decisão e outra, e até notar que o chão está avisando */
  pensa: number; nota: number;
  /** erro da mira (radianos), vontade de atacar e chance de usar o impulso quando dá */
  erro: number; garra: number; impulso: number;
  /** quanto do comando usa, e quanto evita ficar com um buraco nas costas e alguém na frente */
  forca: number; esperto: number;
  /** só dá o impulso com o alvo a até `perto` metros e um buraco a até `fundo` atrás dele; `solto`: chance de dar assim mesmo */
  perto: number; fundo: number; solto: number;
}
const JEITOS: Record<NivelBriga, Jeito> = {
  calmo: { pensa: 0.3, nota: 0.7, erro: 0.5, garra: 0.45, impulso: 0.22, forca: 0.8, esperto: 0, perto: 3.4, fundo: 5, solto: 0.25 },
  normal: { pensa: 0.22, nota: 0.45, erro: 0.3, garra: 0.75, impulso: 0.4, forca: 0.88, esperto: 0, perto: 3.4, fundo: 5, solto: 0.25 },
  bravo: { pensa: 0.1, nota: 0.2, erro: 0.08, garra: 0.85, impulso: 0.8, forca: 1, esperto: 2, perto: 2.4, fundo: 3, solto: 0 },
};
const DIRS = Array.from({ length: 16 }, (_, i) => [seno((i * 3.141592653589793) / 8), cosseno((i * 3.141592653589793) / 8)] as const);
/** instantes (s) em que o caminho imaginado é conferido */
const TEMPOS = [0.12, 0.25, 0.4, 0.55, 0.75, 1] as const;

interface Cabeca {
  proxima: number; alvo: number; alvoAte: number;
  /** direção de agora e o erro de mira da vez */
  x: number; z: number; torto: number;
  /** manha de cada um: uns atacam mais, outros esperam */
  garra: number; lado: number;
}

export class Brigoes {
  private readonly rand: () => number;
  private readonly j: Jeito;
  private readonly cabecas: Cabeca[];
  private readonly arena: Arena;
  /** ladrilhos de distância até o chão firme (o que não está avisando) */
  private readonly firme: Int16Array;
  private readonly rota: Int16Array;
  private readonly fila: Int16Array;
  private firmeEm = -1;

  constructor(private readonly m: Ringue, semente: number, nivel: NivelBriga) {
    this.arena = m.arena;
    this.rand = sorteador(semente);
    this.j = JEITOS[nivel];
    const n = this.arena.ladrilhos.length;
    this.firme = new Int16Array(n); this.rota = new Int16Array(n); this.fila = new Int16Array(n);
    this.cabecas = Array.from({ length: m.n }, () => ({ proxima: Math.floor(this.rand() * 30), alvo: -1, alvoAte: 0, x: 0, z: 0, torto: 0, garra: this.j.garra * (0.75 + this.rand() * 0.5), lado: this.rand() < 0.5 ? -1 : 1 }));
  }

  /** o que se vê de um ladrilho: 0 = firme, 1 = avisando, 2 = já caiu */
  private ve(l: number): 0 | 1 | 2 {
    if (l < 0) return 2;
    const a = this.arena.ladrilhos[l] as Ladrilho, k = this.m.kChao;
    return k >= a.cai ? 2 : k >= a.avisa + this.j.nota * PASSOS_S ? 1 : 0;
  }

  /** Preenche `d` com a distância (em ladrilhos) até as `origens`, andando pelo que não caiu. */
  private espalhar(d: Int16Array, origens: (i: number) => boolean) {
    const { ladrilhos } = this.arena, f = this.fila;
    let a = 0, b = 0;
    for (let i = 0; i < d.length; i++) { d[i] = -1; if (this.ve(i) < 2 && origens(i)) { d[i] = 0; f[b++] = i; } }
    while (a < b) {
      const i = f[a++] as number;
      for (const j of (ladrilhos[i] as Ladrilho).viz) if (d[j] === -1 && this.ve(j) < 2) { d[j] = (d[i] as number) + 1; f[b++] = j; }
    }
  }

  /** Decide o comando de `i` pra este passo. */
  comandar(i: number) {
    const c = this.cabecas[i] as Cabeca, { m } = this;
    if (m.k < c.proxima) return;
    c.proxima = m.k + Math.round(this.j.pensa * PASSOS_S * (0.8 + this.rand() * 0.4));
    if (m.k - this.firmeEm > 8 || this.firmeEm < 0) { this.firmeEm = m.k; this.espalhar(this.firme, l => this.ve(l) === 0); }
    this.pensar(i, c);
  }

  private pensar(i: number, c: Cabeca) {
    const { m, arena: a, j } = this;
    const x = m.px[i] as number, z = m.pz[i] as number, vx = m.vx[i] as number, vz = m.vz[i] as number;
    const aqui = ladrilhoEm(a, x, z);
    if (c.alvo < 0 || m.fora[c.alvo] || m.k > c.alvoAte) this.mirar(i, c);
    if (this.rand() < 0.25) c.torto = (this.rand() * 2 - 1) * j.erro;
    const fugindo = this.ve(aqui) !== 0;

    // pra onde quer ir: o chão firme, se este está caindo; senão, por trás do alvo, empurrando pra fora
    let qx = 0, qz = 0, vontade = 0;
    const t = c.alvo;
    let dt = 99, tx = 0, tz = 0;
    if (t >= 0) {
      tx = (m.px[t] as number) + (m.vx[t] as number) * 0.18 - x; tz = (m.pz[t] as number) + (m.vz[t] as number) * 0.18 - z;
      dt = Math.sqrt(tx * tx + tz * tz) || 1;
    }
    if (!fugindo && t >= 0) {
      const passo = this.rumo(i, aqui, t, dt);
      qx = passo[0]; qz = passo[1];
      vontade = c.garra;
    }
    const s = seno(c.torto), k = cosseno(c.torto), rx = qx * k - qz * s, rz = qx * s + qz * k;

    let melhor = -Infinity, bx = 0, bz = 0;
    for (let d = -1; d < DIRS.length; d++) {
      const ux = d < 0 ? 0 : (DIRS[d] as readonly [number, number])[0], uz = d < 0 ? 0 : (DIRS[d] as readonly [number, number])[1];
      let n = this.caminho(i, x, z, vx, vz, ux * j.forca, uz * j.forca);
      n += (ux * rx + uz * rz) * 2.2 * vontade;
      // não fica trocando de ideia à toa
      n += (ux * c.x + uz * c.z) * 0.35;
      if (n > melhor) { melhor = n; bx = ux; bz = uz; }
    }
    c.x = bx; c.z = bz;
    m.comandar(i, bx * j.forca, bz * j.forca);
    this.impulsos(i, c, fugindo, t, tx, tz, dt);
  }

  /** Nota de andar com este comando: o chão debaixo em cada instante, a beirada e os obstáculos. */
  private caminho(i: number, x: number, z: number, vx: number, vz: number, ux: number, uz: number): number {
    const { arena: a, m } = this;
    let px = x, pz = z, wx = vx, wz = vz, antes = 0, n = 0;
    for (let k = 0; k < TEMPOS.length; k++) {
      const t = TEMPOS[k] as number, dt = t - antes;
      antes = t;
      // a velocidade vai pro que o comando pede como na física (até uns 17 m/s²)
      const ex = ux * VEL - wx, ez = uz * VEL - wz, e = Math.sqrt(ex * ex + ez * ez), f = e > 1e-6 ? Math.min(1, (14 * dt) / e) : 0;
      const nx = wx + ex * f, nz = wz + ez * f;
      px += ((wx + nx) / 2) * dt; pz += ((wz + nz) / 2) * dt; wx = nx; wz = nz;
      const l = ladrilhoEm(a, px, pz), v = this.ve(l), perto = 1.4 - t;
      if (v === 2) { n -= 14 * (perto + 0.6); break; }
      if (v === 1) {
        // avisando: dá pra atravessar, se ainda estiver lá na hora; melhor é estar perto do firme
        const falta = ((a.ladrilhos[l] as Ladrilho).cai - m.kChao) * H;
        if (falta < t + 0.15) n -= 9 * perto;
        n -= 1.2 + 1.1 * Math.max(1, this.firme[l] as number);
      }
      const viz = (a.ladrilhos[l] as Ladrilho).viz;
      let abertos = 6 - viz.length;
      for (const o of viz) if (this.ve(o) === 2) abertos++; else if (this.ve(o) === 1) abertos += 0.5;
      n -= abertos * 0.16;
    }
    if (this.j.esperto) n -= this.exposto(i, px, pz) * this.j.esperto;
    const { barra, pinos } = a;
    if (barra && m.solido(barra.ladrilho)) {
      const dx = px - barra.x, dz = pz - barra.z, q = Math.sqrt(dx * dx + dz * dz);
      if (q < barra.meia + 0.9) n -= (barra.meia + 0.9 - q) * 1.1;
    }
    for (const p of pinos) { const dx = px - p.x, dz = pz - p.z; if (dx * dx + dz * dz < 1.1 && m.solido(p.ladrilho)) n -= 1.2; }
    return n;
  }

  /** O perigo de estar em (x, z): alguém por perto com o buraco logo atrás de mim, na linha do empurrão. */
  private exposto(i: number, x: number, z: number): number {
    const { m } = this;
    let pior = 0;
    for (let o = 0; o < m.n; o++) {
      if (o === i || m.fora[o]) continue;
      const dx = x - (m.px[o] as number) - (m.vx[o] as number) * 0.3, dz = z - (m.pz[o] as number) - (m.vz[o] as number) * 0.3, q = dx * dx + dz * dz;
      if (q > 12 || q < 0.01) continue;
      const d = Math.sqrt(q);
      for (let s = 1; s <= 3; s++) if (this.ve(ladrilhoEm(this.arena, x + (dx / d) * s, z + (dz / d) * s)) === 2) { pior = Math.max(pior, (4 - s) * (1 - d / 5)); break; }
    }
    return pior;
  }

  /** Pra que lado ir atrás do alvo: reto, se tem chão no meio; senão, contornando o buraco. */
  private rumo(i: number, aqui: number, t: number, d: number): [number, number] {
    const { m, arena: a } = this;
    const x = m.px[i] as number, z = m.pz[i] as number;
    const la = ladrilhoEm(a, m.px[t] as number, m.pz[t] as number);
    let reto = true;
    const tx = (m.px[t] as number) - x, tz = (m.pz[t] as number) - z;
    for (let s = 1; s * 0.8 < d && reto; s++) if (this.ve(ladrilhoEm(a, x + (tx / d) * s * 0.8, z + (tz / d) * s * 0.8)) === 2) reto = false;
    if (!reto && la >= 0 && aqui >= 0) {
      this.espalhar(this.rota, l => l === la);
      let p = aqui;
      for (let s = 0; s < 2; s++) for (const v of (a.ladrilhos[p] as Ladrilho).viz) if ((this.rota[v] as number) >= 0 && (this.rota[v] as number) < (this.rota[p] as number)) { p = v; break; }
      const l = a.ladrilhos[p] as Ladrilho, dx = l.x - x, dz = l.z - z, q = Math.sqrt(dx * dx + dz * dz);
      return q > 0.1 ? [dx / q, dz / q] : [0, 0];
    }
    // vai pelo lado de dentro: fica entre o alvo e o chão que sobra, pra empurrar pra fora
    const f = this.saida(m.px[t] as number, m.pz[t] as number);
    const mx = tx - f[0] * Math.min(1.1, d * 0.45) + (m.vx[t] as number) * 0.18, mz = tz - f[1] * Math.min(1.1, d * 0.45) + (m.vz[t] as number) * 0.18;
    const q = Math.sqrt(mx * mx + mz * mz) || 1;
    return [mx / q, mz / q];
  }

  /** A direção do buraco mais perto de um ponto, e a distância até ele. */
  private saida(x: number, z: number): [number, number, number] {
    let bx = 0, bz = 0, melhor = 7;
    for (let d = 0; d < DIRS.length; d += 2) {
      const u = DIRS[d] as readonly [number, number];
      for (let s = 0.9; s < melhor; s += 0.9) if (this.ve(ladrilhoEm(this.arena, x + u[0] * s, z + u[1] * s)) === 2) { melhor = s; bx = u[0]; bz = u[1]; break; }
    }
    return [bx, bz, melhor];
  }

  private mirar(i: number, c: Cabeca) {
    const { m } = this;
    let melhor = Infinity;
    c.alvo = -1;
    for (let o = 0; o < m.n; o++) {
      if (o === i || m.fora[o]) continue;
      const dx = (m.px[o] as number) - (m.px[i] as number), dz = (m.pz[o] as number) - (m.pz[i] as number);
      // o mais perto, de preferência na beirada; um pouco de sorte, pra não irem todos no mesmo
      const v = Math.sqrt(dx * dx + dz * dz) + this.saida(m.px[o] as number, m.pz[o] as number)[2] * 0.4 + this.rand() * 3;
      if (v < melhor) { melhor = v; c.alvo = o; }
    }
    c.alvoAte = m.k + Math.round((1.5 + this.rand() * 2) * PASSOS_S);
  }

  /** Usa o impulso: pra acertar quem está na frente, se não for parar num buraco; ou pra escapar do chão que vai cair. */
  private impulsos(i: number, c: Cabeca, fugindo: boolean, t: number, tx: number, tz: number, d: number) {
    const { m, arena: a, j } = this;
    if ((m.rec[i] as number) > 0 || !m.chao[i]) return;
    const x = m.px[i] as number, z = m.pz[i] as number;
    const livre = (ux: number, uz: number, ate: number) => {
      for (let s = 0.7; s <= ate; s += 0.7) if (this.ve(ladrilhoEm(a, x + ux * s, z + uz * s)) !== 0) return false;
      return true;
    };
    if (fugindo) {
      const l = ladrilhoEm(a, x, z), falta = l >= 0 ? ((a.ladrilhos[l] as Ladrilho).cai - m.kChao) * H : 0;
      // em cima da hora: salta pro firme na direção que escolheu, se ele estiver lá
      const perto = this.ve(ladrilhoEm(a, x + c.x * 2.6, z + c.z * 2.6)) === 0 || this.ve(ladrilhoEm(a, x + c.x * 1.8, z + c.z * 1.8)) === 0;
      if (falta < 0.7 && perto && this.rand() < j.impulso) m.impulsar(i);
      return;
    }
    if (t < 0 || d > j.perto || d < 1.05 || this.rand() > j.impulso) return;
    const ux = tx / d, uz = tz / d;
    // vale a pena: o alvo tem um buraco atrás dele, ou está bem perto
    const s = this.saida(m.px[t] as number, m.pz[t] as number), pra = s[0] * ux + s[1] * uz;
    if (!(pra > 0.35 && s[2] < j.fundo) && this.rand() > j.solto) return;
    // depois da batida ele para quase no lugar do alvo; se errar, ainda precisa de chão
    if (!livre(ux, uz, Math.min(d + 0.4, 0.4 + IMPULSO * 0.3))) return;
    const e = (this.rand() * 2 - 1) * j.erro * 0.5, sn = seno(e), cs = cosseno(e);
    m.comandar(i, ux * cs - uz * sn, ux * sn + uz * cs);
    m.impulsar(i);
    c.proxima = m.k + Math.round(0.16 * PASSOS_S);
  }
}
