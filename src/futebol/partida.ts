// A partida de futebol: estado, um passo de simulação por vez, contatos com a bola e as regras (regras.ts). Quem decide
// pelos jogadores sem dono é ia.ts; quem lê os comandos das pessoas é pessoas.ts.
import { ATRITO, G, H, PREVE_N, RAIO, prever, rasteiro, rolar, subida, type Bola, type Ponto } from './bola';
import { campoPara } from './campo';
import { vagaDe } from './formacao';
import { moverGoleiros, tentarDefesa } from './goleiro';
import { ajuste, pensar } from './ia';
import { lerPessoas, seguirPosse, type Ordem, type Pessoa } from './pessoas';
import { aplicarFalta, impedidosAgora, passoRegras, retomar, saiu } from './regras';
import { limitar, sino, sorteDe, type Sorte } from './sorte';
import {
  ALTURA, type Acao, type Atributos, type Campo, type Comando, type Escalado, type Fase, type JogadorQ, type Lance, type QuadroFut, type Time,
  type TipoLance,
} from './tipos';

export const NIVEIS = ['facil', 'normal', 'dificil'] as const;
export type Nivel = (typeof NIVEIS)[number];
export interface CfgPartida {
  times: readonly [readonly Pick<Escalado, 'at'>[], readonly Pick<Escalado, 'at'>[]];
  /** de que time é cada pessoa, na ordem dos comandos */
  pessoas: readonly Time[];
  semente: number;
  /** segundos de verdade em cada tempo */
  duracao: number;
  /** como joga o time sem ninguém */
  nivel: Nivel;
  faltas: boolean;
  impedimento: boolean;
  /** empatou: fica empatado ou decide nos pênaltis */
  empate: 'empate' | 'penaltis';
}

export interface Jog extends JogadorQ {
  i: number;
  time: Time;
  gol: boolean;
  at: Atributos;
  /** vaga no desenho do time (só os de linha) */
  u: number; v: number;
  /** segundos na ação atual e quanto ela dura */
  ta: number; da: number;
  /** segundos sem poder tocar na bola */
  bloq: number;
  /** segundos driblando: difícil de desarmar */
  protegido: number;
  esperaDrible: number;
  /** segundos de arranque: mais rápido que correndo */
  arranque: number;
  /** quem controla segura a postura: com a bola, protege; sem ela, cerca */
  postura: boolean;
  /** segundos até o computador decidir de novo */
  pensa: number;
  /** corrida combinada pra um lugar (enfiada, tabela, desmarque), até acabar o tempo */
  corrida: { x: number; y: number; t: number } | null;
  /** o que quer fazer neste passo: direção (até 1) e se corre */
  qx: number; qy: number; qc: boolean;
  /** o carrinho já pegou a bola ou alguém */
  pegou: boolean;
  /** já tentou cortar o passe de agora */
  tentou: number;
  amarelos: number;
  apoio: { x: number; y: number; t: number } | null;
}
export interface Passe { n: number; de: number; time: Time; para: number; t: number; recuo: boolean; x: number; y: number }
export interface Chute { de: number; time: Time; t: number; reagiu: number }
export interface GolFeito { j: number; time: Time; minuto: number; contra: boolean; passe: number }

const vazio = (): Ponto => ({ x: 0, y: 0, z: 0 });

export class Partida {
  readonly campo: Campo;
  readonly r: Sorte;
  readonly j: Jog[] = [];
  readonly pessoas: Pessoa[];
  /** quantos por time no começo */
  readonly n: [number, number];
  k = 0;
  fase: Fase = 'saida';
  tf = 0;
  /** segundos corridos neste tempo, segundos parados e o acréscimo (-1 = ainda não chegou) */
  relogio = 0; parado = 0; acrescimo = -1;
  tempo: 1 | 2 = 1;
  placar: [number, number] = [0, 0];
  ataque: [1 | -1, 1 | -1] = [1, -1];
  bola: Bola = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, giro: 0 };
  dono = -1;
  /** o goleiro está com a bola na mão */
  maos = false;
  ultimo = -1;
  passe: Passe | null = null;
  chute: Chute | null = null;
  ultimoPasse: { de: number; para: number; k: number } | null = null;
  /** quem estava impedido no último toque */
  impedidos = new Set<number>();
  /** quem cobrou não pode tocar de novo antes de outro */
  semToque = -1;
  // bola parada
  cobrador = -1;
  timeParada: Time = 0;
  px = 0; py = 0;
  alvos: { x: number; y: number }[] = [];
  /** time que sai com a bola no segundo tempo é o outro */
  saiuPrimeiro: Time;
  vantagem: { sofre: number; faz: number; x: number; y: number; t: number; cartao: 0 | 1 | 2 } | null = null;
  disputa: { cob: [boolean[], boolean[]]; vez: Time; sub: 'prepara' | 'chute' | 'pronto'; t: number } | null = null;
  /** a bola parada já pode ser cobrada */
  pronto = false;
  /** de onde veio a bola em jogo: de lateral e de tiro livre indireto não vale gol direto */
  origem: Fase | 'indireta' = 'saida';
  /** goleiro mandado sair do gol */
  sai: [boolean, boolean] = [false, false];
  /** quem cada um marca (-1 = ninguém) e quem aperta a bola em cada time */
  marca: number[] = [];
  aperta: [number, number] = [-1, -1];
  readonly preve: Ponto[] = Array.from({ length: PREVE_N }, vazio);
  /** tempo que cada um leva até alcançar a bola solta */
  readonly chegada: number[] = [];
  gols: GolFeito[] = [];
  numeros = {
    posse: [0, 0] as [number, number], chutes: [0, 0] as [number, number], noGol: [0, 0] as [number, number],
    passes: [0, 0] as [number, number], certos: [0, 0] as [number, number], faltas: [0, 0] as [number, number],
    escanteios: [0, 0] as [number, number], impedimentos: [0, 0] as [number, number], amarelos: [0, 0] as [number, number],
    vermelhos: [0, 0] as [number, number], desarmes: [0, 0] as [number, number], defesas: [0, 0] as [number, number],
  };
  lances: Lance[] = [];
  private nl = 0;
  private np = 0;

  constructor(readonly cfg: CfgPartida) {
    this.r = sorteDe(cfg.semente);
    this.n = [cfg.times[0].length, cfg.times[1].length];
    this.campo = campoPara(Math.max(...this.n));
    for (const t of [0, 1] as const) {
      cfg.times[t].forEach((e, i) => {
        const [u, v] = i ? vagaDe(i - 1, this.n[t] - 1) : [0.03, 0.5];
        this.j.push({
          i: this.j.length, time: t, gol: i === 0, at: e.at, u, v: t ? v : 1 - v, x: 0, y: 0, z: 0, vx: 0, vy: 0, ang: 0, acao: 'livre', p: 0, lado: 0,
          folego: 1, amarelo: false, expulso: false, ta: 0, da: 0, bloq: 0, protegido: 0, esperaDrible: 0, arranque: 0, postura: false, pensa: 0, corrida: null, qx: 0, qy: 0,
          qc: false, pegou: false, tentou: -1, amarelos: 0, apoio: null,
        });
      });
    }
    this.pessoas = cfg.pessoas.map(time => ({ time, sel: -1, ant: 0, botao: 0, tecla: 0, efeito: false, carga: 0, ordem: null, troca: 9, vistos: [], x: 0, y: 0, b: 0, fora: false }));
    this.saiuPrimeiro = this.r() < 0.5 ? 0 : 1;
    for (const h of this.pessoas) h.sel = this.livrePra(h);
    for (const j of this.j) { const q = this.casa(j); j.x = q.x; j.y = q.y; j.ang = this.ataque[j.time] > 0 ? 0 : Math.PI; }
    retomarSaida(this);
  }

  // ---------- consultas ----------
  /** x do gol que o time defende / ataca */
  meuGol(t: Time) { return this.ataque[t] > 0 ? 0 : this.campo.L; }
  golDele(t: Time) { return this.ataque[t] > 0 ? this.campo.L : 0; }
  /** u (0 = próprio gol, 1 = gol do outro) de um x, e o contrário */
  uDe(t: Time, x: number) { return this.ataque[t] > 0 ? x / this.campo.L : 1 - x / this.campo.L; }
  xDe(t: Time, u: number) { return this.ataque[t] > 0 ? u * this.campo.L : (1 - u) * this.campo.L; }
  /** A posição de saída: o time inteiro no próprio campo. */
  casa(j: Jog) { return { x: this.xDe(j.time, j.gol ? 0.02 : Math.min(0.46, j.u * 0.66)), y: j.v * this.campo.P }; }
  dist(a: { x: number; y: number }, b: { x: number; y: number }) { return Math.hypot(a.x - b.x, a.y - b.y); }
  /** time com a bola (ou que passou por último); -1 = de ninguém */
  timeComBola(): Time | -1 {
    if (this.dono >= 0) return this.j[this.dono]!.time;
    return this.passe ? this.passe.time : this.cobrador >= 0 ? this.timeParada : -1;
  }
  naArea(t: Time, x: number, y: number) {
    const c = this.campo;
    return Math.abs(x - this.meuGol(t)) <= c.areaX && Math.abs(y - c.P / 2) <= c.areaY / 2;
  }
  pessoaDe(i: number): Pessoa | undefined { return this.pessoas.find(h => h.sel === i); }
  livrePra(h: Pessoa, fora: readonly number[] = []): number {
    let m = -1, md = 1e9;
    for (const j of this.j) {
      if (j.time !== h.time || j.expulso || j.i === h.sel || fora.includes(j.i) || this.pessoas.some(o => o !== h && o.sel === j.i)) continue;
      // o goleiro é do computador; só sobra pra gente quando não há mais ninguém
      const d = (this.dono < 0 ? (this.chegada[j.i] ?? 5) * 8 : 0) + this.dist(j, this.bola) + (j.gol ? 1000 : 0);
      if (d < md) { md = d; m = j.i; }
    }
    return m;
  }
  /** o adversário mais perto e a distância */
  rival(j: { x: number; y: number; time: Time }): { o: Jog | null; d: number } {
    let o: Jog | null = null, d = 1e9;
    for (const x of this.j) {
      if (x.time === j.time || x.expulso || x.acao === 'caido' || x.acao === 'tonto') continue;
      const q = this.dist(x, j);
      if (q < d) { d = q; o = x; }
    }
    return { o, d };
  }
  velocidade(j: Jog, correndo: boolean) {
    const base = (7.4 + j.at.vel * 0.034) * ajuste(this, j.time).passo * this.campo.ritmo;
    const postura = j.postura ? (this.dono === j.i ? 0.74 : 0.84) : 1;
    return base * (correndo ? 1.16 + 0.14 * Math.min(1, j.folego * 2.5) : 1) * (this.dono === j.i ? 0.92 : 1) * (j.arranque > 0 ? 1.18 : 1) * postura;
  }
  /** pode agir: não está caído, tonto, no carrinho... */
  solto(j: Jog) { return !j.expulso && !['caido', 'tonto', 'carrinho', 'salto', 'soco', 'bote'].includes(j.acao); }
  /** Direção em que o jogador olha. */
  olha(j: Jog) { return { x: Math.cos(j.ang), y: Math.sin(j.ang) }; }

  // ---------- acontecimentos ----------
  lance(tipo: TipoLance, j: number, outro = -1, time: Time = this.j[j]?.time ?? 0) {
    this.lances.push({ n: ++this.nl, tipo, j, outro, time, x: this.bola.x, y: this.bola.y });
    if (this.lances.length > 16) this.lances.shift();
  }
  agir(j: Jog, acao: Acao, dura: number, lado = 0) { j.acao = acao; j.ta = 0; j.da = dura; j.p = 0; j.lado = lado; }
  minuto() { return (this.tempo - 1) * 45 + Math.min(45, (this.relogio / this.cfg.duracao) * 45); }

  // ---------- posse e toques ----------
  ganhar(j: Jog, maos = false) {
    const antes = this.ultimo >= 0 ? this.j[this.ultimo]! : null;
    const p = this.passe;
    if (p && p.time === j.time && p.de !== j.i) { this.numeros.certos[j.time]++; this.ultimoPasse = { de: p.de, para: j.i, k: this.k }; }
    if (antes && antes.time !== j.time && !this.chute) this.ultimoPasse = null;
    this.dono = j.i; this.maos = maos; this.ultimo = j.i;
    this.passe = null; this.chute = null; this.impedidos.clear(); this.semToque = -1;
    this.bola.giro = 0;
    j.pensa = 0.3 + this.r() * 0.35;
    j.corrida = null;
    if (maos) this.agir(j, 'segura', 99);
    seguirPosse(this, j);
  }
  /** A bola sai do pé (ou da mão, ou da cabeça) de j. */
  soltar(j: Jog, vx: number, vy: number, vz: number, giro = 0) {
    const b = this.bola, parada = this.fase !== 'jogo';
    if (parada) retomar(this, j);
    // impedimento se mede agora; lateral, tiro de meta e escanteio não têm
    this.impedidos = parada && this.cobrancaSemImpedimento ? new Set() : impedidosAgora(this, j);
    this.cobrancaSemImpedimento = false;
    b.vx = vx; b.vy = vy; b.vz = vz; b.giro = giro;
    this.dono = -1; this.maos = false; this.ultimo = j.i;
    this.passe = null; this.chute = null;
    j.bloq = 0.35; j.protegido = 0;
    if (Math.hypot(vx, vy) > 2 && j.acao !== 'cabeca' && j.acao !== 'bicicleta') j.ang = Math.atan2(vy, vx);
  }
  cobrancaSemImpedimento = false;

  // ---------- chutes e passes ----------
  /** Chute com a força `carga` (0 a 1). mx, my: pra onde a pessoa aponta. */
  chutar(j: Jog, carga: number, mx: number, my: number, efeito = false) {
    const c = this.campo, gx = this.golDele(j.time), s = this.ataque[j.time];
    if (mx * s < -0.35 && this.fase === 'jogo') { this.afastar(j, mx, my, carga); return; }
    const gol = this.j.find(o => o.time !== j.time && o.gol);
    // sem apontar: o canto mais longe do goleiro
    const canto = Math.abs(my) > 0.25 ? Math.sign(my) : (gol && gol.y > c.P / 2 ? -1 : 1);
    const ty = c.P / 2 + canto * (c.golL / 2 - 0.95) * (Math.abs(my) > 0.25 ? 0.55 + 0.45 * Math.abs(my) : 0.85);
    const tz = carga < 0.25 ? 0.2 : carga < 0.9 ? 0.5 + carga * 2.6 : 3.2 + (carga - 0.9) * 16;
    this.chutarEm(j, gx, ty, tz, 23 + carga * 15, efeito);
  }
  /** Chute num ponto do gol. `v`: força antes do atributo. */
  chutarEm(j: Jog, gx: number, ty: number, tz: number, v: number, efeito = false, erro = 1) {
    const b = this.bola, dx = gx - b.x, dy = ty - b.y, d = Math.max(1, Math.hypot(dx, dy));
    v = (v + j.at.chu * 0.07) * (efeito ? 0.84 : 1) * this.campo.ritmo;
    const aperto = this.fase === 'jogo' && this.rival(j).d < 2.2 ? 1.25 : 1;
    const o = this.olha(j), costas = (o.x * dx + o.y * dy) / d < 0 ? 1.5 : 1;
    const noAr = b.z > 1.2 ? 1.5 : 1;
    const sig = (0.1 - j.at.chu * 0.00075) * erro * aperto * costas * noAr * (efeito ? 0.75 : 1) * (1 + Math.max(0, v / this.campo.ritmo - 38) * 0.03);
    const t = d / v;
    const giro = efeito ? (b.y > this.campo.P / 2 === gx > b.x ? 1 : -1) * 0.75 : 0;
    const a = Math.atan2(dy, dx) + sino(this.r) * 3 * sig - (giro * t) / 2;
    tz = Math.max(0.1, tz + sino(this.r) * 3 * sig * d * 0.55);
    const rasteira = tz < 0.5 && b.z < 0.3;
    const aereo = b.z > 2.7 ? 'cabeca' : b.z > 1.1 ? (costas > 1 ? 'bicicleta' : 'voleio') : null;
    const ataca = Math.abs(ty - this.campo.P / 2) < this.campo.golL;
    if (aereo) { this.agir(j, aereo, aereo === 'bicicleta' ? 0.8 : 0.45); this.lance(aereo, j.i); } else this.agir(j, 'chute', 0.4);
    const f = aereo === 'cabeca' ? 0.66 : 1;
    this.soltar(j, Math.cos(a) * v * f, Math.sin(a) * v * f, rasteira ? 0 : Math.min(17, subida(b.z, tz, t / f)), giro);
    if (ataca) {
      this.chute = { de: j.i, time: j.time, t: 0, reagiu: -1 };
      this.numeros.chutes[j.time]++;
    }
    this.lance('chute', j.i);
  }
  /** Chutão pra longe. */
  afastar(j: Jog, mx: number, my: number, carga = 0.7) {
    const q = Math.hypot(mx, my) || 1, v = 16 + carga * 12, a = Math.atan2(my / q, mx / q) + sino(this.r) * 0.2;
    this.agir(j, this.bola.z > 2.7 ? 'cabeca' : 'chute', 0.4);
    this.soltar(j, Math.cos(a) * v, Math.sin(a) * v, this.bola.z > 2.7 ? 5 : 9 + carga * 4);
    this.lance('chute', j.i);
  }
  /** O companheiro que a pessoa quer: o mais alinhado com a direção, perto da distância que a força pede. */
  companheiro(j: Jog, mx: number, my: number, carga: number, longe = false): Jog | null {
    const o = Math.hypot(mx, my) > 0.25 ? { x: mx, y: my } : this.olha(j), q = Math.hypot(o.x, o.y);
    const ideal = (longe ? 16 : 9) + carga * this.campo.L * 0.4;
    let m: Jog | null = null, mn = -1e9;
    for (const k of this.j) {
      if (k.time !== j.time || k.i === j.i || k.expulso || k.acao === 'caido') continue;
      const dx = k.x - this.bola.x, dy = k.y - this.bola.y, d = Math.hypot(dx, dy) || 1;
      const cos = (dx * o.x + dy * o.y) / (d * q);
      const nota = cos * 3 - Math.abs(d - ideal) / (this.campo.L * 0.35) - (cos < 0.3 ? 3 : 0) - (k.gol ? 0.7 : 0) - (this.estaImpedido(k) ? 0.35 : 0);
      if (nota > mn) { mn = nota; m = k; }
    }
    return m;
  }
  estaImpedido(k: Jog) { return this.cfg.impedimento && this.fase === 'jogo' && !k.gol && impedidosAgora(this, this.j[this.dono] ?? k).has(k.i); }

  private marcarPasse(j: Jog, para: Jog, x: number, y: number, recuo: boolean) {
    this.passe = { n: ++this.np, de: j.i, time: j.time, para: para.i, t: 0, recuo, x, y };
    this.numeros.passes[j.time]++;
    this.lance('passe', j.i, para.i);
    seguirPosse(this, para, j.i);
  }
  /** Passe rasteiro pro companheiro, na frente do movimento dele. */
  passar(j: Jog, k: Jog, frente = 0, erro = 1) {
    const b = this.bola, c = this.campo;
    let tx = k.x, ty = k.y, v = 12;
    for (let i = 0; i < 3; i++) {
      const d = Math.hypot(tx - b.x, ty - b.y), q = rasteiro(d, frente ? 7 : 10, 30);
      v = q.v;
      tx = limitar(k.x + k.vx * q.t * 0.85 + this.ataque[j.time] * frente, 1.5, c.L - 1.5);
      ty = limitar(k.y + k.vy * q.t * 0.85, 1.5, c.P - 1.5);
    }
    const a = Math.atan2(ty - b.y, tx - b.x) + sino(this.r) * 3 * (0.085 - j.at.pas * 0.00075) * erro;
    this.agir(j, b.z > 2.7 ? 'cabeca' : 'passe', 0.3);
    this.soltar(j, Math.cos(a) * v, Math.sin(a) * v, b.z > 1 ? -2 : 0);
    if (frente) k.corrida = { x: tx, y: ty, t: 1.8 };
    this.marcarPasse(j, k, tx, ty, k.gol);
  }
  /** Pelo alto, caindo no companheiro (ou um pouco na frente, na altura da cabeça). */
  lancar(j: Jog, k: Jog, cruza = false, erro = 1) {
    const b = this.bola, c = this.campo;
    let tx = k.x, ty = k.y, t = 1;
    for (let i = 0; i < 2; i++) {
      t = limitar(Math.hypot(tx - b.x, ty - b.y) / (cruza ? 19 : 21), 0.75, 1.9);
      tx = limitar(k.x + k.vx * t * 0.8, 1, c.L - 1); ty = limitar(k.y + k.vy * t * 0.8, 1.5, c.P - 1.5);
    }
    const e = (0.1 - j.at.pas * 0.0009) * Math.hypot(tx - b.x, ty - b.y) * erro;
    const x = tx + sino(this.r) * 3 * e, y = ty + sino(this.r) * 3 * e;
    this.agir(j, 'passe', 0.35);
    this.soltar(j, (x - b.x) / t, (y - b.y) / t, subida(b.z, cruza ? 3.4 : 1.6, t));
    this.marcarPasse(j, k, x, y, false);
  }
  /** Arremesso lateral. */
  arremessar(j: Jog, k: Jog, forte: boolean) {
    const b = this.bola, d = Math.min(forte ? 22 : 15, this.dist(b, k)), a = Math.atan2(k.y + k.vy * 0.4 - b.y, k.x + k.vx * 0.4 - b.x);
    const t = limitar(d / 15, 0.5, 1.3);
    b.z = ALTURA + 0.2;
    this.agir(j, 'lateral', 0.3);
    this.soltar(j, (Math.cos(a) * d) / t, (Math.sin(a) * d) / t, subida(b.z, 1, t));
    this.marcarPasse(j, k, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, false);
  }

  // ---------- jogadas ----------
  /** Corte pro lado, caneta pra frente ou giro pra trás, conforme a direção em relação a pra onde vai. */
  driblar(j: Jog, mx: number, my: number): boolean {
    if (this.dono !== j.i || j.esperaDrible > 0 || this.maos || this.fase !== 'jogo') return false;
    const o = this.olha(j), q = Math.hypot(mx, my);
    const f = q > 0.25 ? (mx * o.x + my * o.y) / q : 1, lado = q > 0.25 ? (o.x * my - o.y * mx) / q : 0;
    const tipo = f < -0.5 ? 'giro' : Math.abs(lado) > 0.5 ? 'corte' : 'caneta';
    let ax = o.x, ay = o.y;
    if (q > 0.25) { ax = mx / q; ay = my / q; }
    const v = (tipo === 'giro' ? 9 : 12.5) + j.at.dri * 0.03;
    j.vx = ax * v; j.vy = ay * v; j.ang = Math.atan2(ay, ax);
    j.protegido = 0.34 + j.at.dri * 0.0018;
    j.esperaDrible = 1.25 - j.at.dri * 0.004;
    j.folego = Math.max(0, j.folego - 0.05);
    this.agir(j, tipo, 0.36);
    // quem estava marcando em cima pode ficar pra trás
    for (const r of this.j) {
      if (r.time === j.time || r.gol || !this.solto(r)) continue;
      const d = this.dist(r, j);
      if (d > 3.2) continue;
      const frente = ((r.x - j.x) * o.x + (r.y - j.y) * o.y) / (d || 1);
      const chance = limitar(0.5 + (j.at.dri - r.at.def) / 120 - (tipo === 'caneta' && frente < 0.5 ? 0.2 : 0) - (d > 2.4 ? 0.2 : 0), 0.1, 0.88);
      if (this.r() < chance) { this.agir(r, 'tonto', 0.55 + this.r() * 0.3); this.lance(tipo, j.i, r.i); } else if (tipo === 'caneta' && frente > 0.5 && d < 2.2) {
        // a caneta que não passa fica no pé do marcador
        this.ganhar(r); this.numeros.desarmes[r.time]++; this.lance('desarme', r.i, j.i);
        return true;
      }
      break;
    }
    return true;
  }
  /** Chapéu: a bola sobe por cima de quem está na frente e cai no pé de quem deu. */
  darChapeu(j: Jog, mx: number, my: number): boolean {
    if (this.dono !== j.i || this.maos || j.esperaDrible > 0 || this.fase !== 'jogo') return false;
    const o = Math.hypot(mx, my) > 0.25 ? { x: mx, y: my } : this.olha(j), q = Math.hypot(o.x, o.y), ax = o.x / q, ay = o.y / q;
    const passa = this.j.find(r => r.time !== j.time && !r.expulso && this.dist(r, j) < 4.5 && ((r.x - j.x) * ax + (r.y - j.y) * ay) / (this.dist(r, j) || 1) > 0.55);
    const e = sino(this.r) * 3 * (0.13 - j.at.dri * 0.0011), a = Math.atan2(ay, ax) + e, v = 7.2;
    j.ang = a;
    this.agir(j, 'chapeu', 0.5);
    this.soltar(j, Math.cos(a) * v, Math.sin(a) * v, 13);
    j.bloq = 0.45; j.esperaDrible = 1.4; j.ang = a;
    j.corrida = { x: this.bola.x + Math.cos(a) * v * 1.12, y: this.bola.y + Math.sin(a) * v * 1.12, t: 1.3 };
    if (passa) {
      passa.bloq = Math.max(passa.bloq, 0.5);
      // quem leva o chapéu perde o tempo de virar
      if (this.solto(passa) && this.r() < limitar(0.8 + (j.at.dri - passa.at.def) / 150, 0.35, 0.95)) { this.agir(passa, 'tonto', 0.95); passa.bloq = 1.15; }
      this.lance('chapeu', j.i, passa.i);
    }
    return true;
  }
  /** Empurra a bola pra frente e corre atrás: ganha o espaço vazio, mas quem estiver no caminho fica com ela. */
  adiantar(j: Jog, mx: number, my: number): boolean {
    if (this.dono !== j.i || this.maos || j.esperaDrible > 0 || this.fase !== 'jogo') return false;
    const o = Math.hypot(mx, my) > 0.25 ? { x: mx, y: my } : this.olha(j), a = Math.atan2(o.y, o.x) + sino(this.r) * 3 * (0.05 - j.at.dri * 0.0004);
    j.arranque = Math.max(j.arranque, 0.6);
    // parado, um empurrão mais curto: as pernas ainda vão embalar
    const v = this.velocidade(j, true) * 0.45 + Math.max(0, j.vx * Math.cos(a) + j.vy * Math.sin(a)) * 0.55 + 5.8;
    this.agir(j, 'passe', 0.25);
    this.soltar(j, Math.cos(a) * v, Math.sin(a) * v, 0);
    j.bloq = 0.3; j.esperaDrible = 0.6;
    j.folego = Math.max(0, j.folego - 0.03);
    j.corrida = { x: limitar(this.bola.x + Math.cos(a) * v, 1, this.campo.L - 1), y: limitar(this.bola.y + Math.sin(a) * v, 1, this.campo.P - 1), t: 1.2 };
    this.lance('passe', j.i);
    return true;
  }
  /** Explosão curta pra ganhar a corrida. */
  arrancar(j: Jog) {
    if (j.folego < 0.25 || j.arranque > 0 || !this.solto(j)) return;
    j.arranque = 0.7;
    j.folego -= 0.15;
  }
  darCarrinho(j: Jog, mx = 0, my = 0) {
    if (!this.solto(j) || j.gol || this.dono === j.i || this.fase !== 'jogo') return;
    if (Math.hypot(mx, my) > 0.25) j.ang = Math.atan2(my, mx);
    else if (this.dist(j, this.bola) < 6) j.ang = Math.atan2(this.bola.y + this.bola.vy * 0.15 - j.y, this.bola.x + this.bola.vx * 0.15 - j.x);
    this.agir(j, 'carrinho', 1.05);
    j.pegou = false;
    const v = 14.5 + j.at.vel * 0.02;
    j.vx = Math.cos(j.ang) * v; j.vy = Math.sin(j.ang) * v;
    j.folego = Math.max(0, j.folego - 0.06);
  }
  /** Bote em pé: o pé na bola, sem se jogar. */
  darBote(j: Jog) {
    if (!this.solto(j) || this.dono === j.i || this.fase !== 'jogo') return;
    if (this.dist(j, this.bola) < 5) j.ang = Math.atan2(this.bola.y - j.y, this.bola.x - j.x);
    this.agir(j, 'bote', 0.5);
    j.pegou = false;
    j.vx += Math.cos(j.ang) * 4; j.vy += Math.sin(j.ang) * 4;
  }

  // ---------- um passo ----------
  passo(cmds: readonly Comando[]) {
    this.k++;
    this.tf += H;
    if (this.fase === 'fim') { this.esfriar(); return; }
    if (this.dono < 0 && this.fase === 'jogo' && this.k % 3 === 0) { prever(this.bola, this.preve); this.medirChegadas(); }
    lerPessoas(this, cmds);
    moverGoleiros(this);
    pensar(this);
    this.mover();
    if (this.fase === 'jogo') {
      const t = this.timeComBola();
      if (t >= 0) this.numeros.posse[t as Time] += H;
      this.conduzir();
      this.disputarBola();
    }
    this.moverBola();
    passoRegras(this);
  }
  /** fim de jogo: todo mundo para, com a bola rolando */
  private esfriar() {
    for (const j of this.j) { j.vx *= 0.9; j.vy *= 0.9; j.x += j.vx * H; j.y += j.vy * H; this.envelhecer(j); }
    if (this.dono < 0) rolar(this.bola);
  }
  private medirChegadas() {
    for (const j of this.j) {
      this.chegada[j.i] = 99;
      if (j.expulso || j.acao === 'caido') continue;
      const v = this.velocidade(j, true);
      for (let i = 0; i < PREVE_N; i++) {
        const p = this.preve[i]!;
        if (p.z > 2.7) continue;
        if (Math.hypot(p.x - j.x, p.y - j.y) - 1 <= v * i * 0.1) { this.chegada[j.i] = i * 0.1; break; }
      }
      if (this.chegada[j.i] === 99) { const f = this.preve[PREVE_N - 1]!; this.chegada[j.i] = 3 + Math.hypot(f.x - j.x, f.y - j.y) / v; }
    }
  }
  private envelhecer(j: Jog) {
    j.ta += H;
    j.p = j.da > 0 ? Math.min(1, j.ta / j.da) : 0;
    if (j.acao !== 'livre' && j.ta >= j.da) { j.acao = 'livre'; j.ta = 0; j.da = 0; j.p = 0; j.lado = 0; }
    j.z = j.acao === 'cabeca' ? Math.sin(j.p * Math.PI) * 1.1 : j.acao === 'bicicleta' ? Math.sin(j.p * Math.PI) * 1.5 : j.acao === 'salto' ? Math.sin(Math.min(1, j.p * 1.3) * Math.PI) * 1.2 : 0;
    if (j.bloq > 0) j.bloq -= H;
    if (j.protegido > 0) j.protegido -= H;
    if (j.esperaDrible > 0) j.esperaDrible -= H;
    if (j.arranque > 0) j.arranque -= H;
    if (j.corrida && (j.corrida.t -= H) <= 0) j.corrida = null;
  }
  private mover() {
    const c = this.campo, parada = this.fase !== 'jogo';
    for (const j of this.j) {
      if (j.expulso) continue;
      this.envelhecer(j);
      const q = Math.hypot(j.qx, j.qy);
      let ax = 0, ay = 0, ac = 42;
      if (j.acao === 'carrinho') ac = j.p < 0.5 ? 9 : 40;
      else if (j.acao === 'caido' || j.acao === 'tonto') ac = 22;
      else if (j.acao === 'salto' || j.acao === 'soco') ac = j.p < 0.6 ? 4 : 30;
      else if (j.acao === 'corte' || j.acao === 'caneta' || j.acao === 'giro') ac = 14;
      else if (q > 0.05) {
        const corre = j.qc && j.folego > 0.04, v = this.velocidade(j, corre || parada) * Math.min(1, q) * (parada ? 1.15 : 1);
        ax = (j.qx / q) * v; ay = (j.qy / q) * v;
        if (corre && !parada) j.folego = Math.max(0, j.folego - H * (0.13 - j.at.for * 0.0006));
      }
      if (!j.qc || q < 0.05) j.folego = Math.min(1, j.folego + H * 0.07);
      const dx = ax - j.vx, dy = ay - j.vy, d = Math.hypot(dx, dy), m = ac * H;
      if (d > m) { j.vx += (dx / d) * m; j.vy += (dy / d) * m; } else { j.vx = ax; j.vy = ay; }
      j.x = limitar(j.x + j.vx * H, -2.5, c.L + 2.5); j.y = limitar(j.y + j.vy * H, -2.5, c.P + 2.5);
      const v = Math.hypot(j.vx, j.vy), cerca = j.postura && this.dono !== j.i;
      if (v > 1 && !cerca && (j.acao === 'livre' || j.acao === 'segura')) {
        let da = Math.atan2(j.vy, j.vx) - j.ang;
        da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
        const g = (this.dono === j.i ? 9 : 14) * H;
        j.ang += limitar(da, -g, g);
      } else if ((v <= 1 || cerca) && this.dono !== j.i && j.acao === 'livre') {
        let da = Math.atan2(this.bola.y - j.y, this.bola.x - j.x) - j.ang;
        da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
        const g = (cerca ? 14 : 6) * H;
        j.ang += limitar(da, -g, g);
      }
    }
    // corpo a corpo: ninguém ocupa o mesmo lugar, e o mais forte cede menos
    for (let a = 0; a < this.j.length; a++) {
      const p = this.j[a]!;
      if (p.expulso || p.acao === 'caido') continue;
      for (let b = a + 1; b < this.j.length; b++) {
        const o = this.j[b]!;
        if (o.expulso || o.acao === 'caido') continue;
        const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy), m = 1.45;
        if (d >= m || d < 1e-6) continue;
        const e = (m - d) * 0.5, f = o.at.for / (o.at.for + p.at.for);
        p.x -= (dx / d) * e * f; p.y -= (dy / d) * e * f;
        o.x += (dx / d) * e * (1 - f); o.y += (dy / d) * e * (1 - f);
      }
    }
  }
  /** A bola no pé de quem conduz. */
  private conduzir() {
    if (this.dono < 0) return;
    const j = this.j[this.dono]!, b = this.bola;
    if (this.maos) { b.x = j.x + Math.cos(j.ang) * 0.8; b.y = j.y + Math.sin(j.ang) * 0.8; b.z = 1.5; b.vx = j.vx; b.vy = j.vy; b.vz = 0; return; }
    const v = Math.hypot(j.vx, j.vy), f = 1.05 + Math.max(0, v - 8) * 0.07;
    const tx = j.x + Math.cos(j.ang) * f, ty = j.y + Math.sin(j.ang) * f;
    const nx = b.x + (tx - b.x) * 0.3, ny = b.y + (ty - b.y) * 0.3;
    b.vx = j.vx; b.vy = j.vy; b.vz = 0; b.x = nx; b.y = ny; b.z *= 0.7;
    if (this.dist(b, j) > 3) { this.dono = -1; }
  }

  /** Carrinho, bote e disputa de quem encosta na bola do outro. */
  private disputarBola() {
    const b = this.bola;
    for (const j of this.j) {
      if (j.expulso) continue;
      const dono = this.dono >= 0 ? this.j[this.dono]! : null;
      if (j.acao === 'carrinho' && j.p < 0.6 && !j.pegou) {
        const fx = j.x + Math.cos(j.ang) * 0.9, fy = j.y + Math.sin(j.ang) * 0.9;
        const naBola = Math.hypot(b.x - fx, b.y - fy) < 1.25 && b.z < 1.4 && !this.maos && dono?.time !== j.time;
        const alvo = this.j.find(o => o.time !== j.time && !o.expulso && o.acao !== 'caido' && Math.hypot(o.x - fx, o.y - fy) < 1.05);
        const costas = alvo ? Math.cos(j.ang - alvo.ang) > 0.55 : false;
        const acerta = naBola && (!dono || dono.protegido <= 0 || this.r() < 0.25);
        if (acerta && !(costas && dono === alvo && this.r() < 0.45 - j.at.def * 0.003)) {
          j.pegou = true;
          const a = j.ang + sino(this.r) * 0.9;
          if (dono) { this.numeros.desarmes[j.time]++; this.lance('desarme', j.i, dono.i); dono.bloq = 0.5; if (this.r() < 0.5) this.agir(dono, 'caido', 0.7); }
          this.soltar(j, Math.cos(a) * 9, Math.sin(a) * 9, 2);
          j.bloq = 0.25;
        } else if (alvo) {
          j.pegou = true;
          const sofreuComBola = alvo === dono;
          this.agir(alvo, 'caido', 1.1);
          alvo.vx += Math.cos(j.ang) * 5; alvo.vy += Math.sin(j.ang) * 5;
          aplicarFalta(this, j, alvo, costas ? 0.75 : 0.35, sofreuComBola);
        }
        continue;
      }
      if (!dono || dono.time === j.time || this.maos) continue;
      const d = this.dist(j, b);
      if (j.acao === 'bote' && !j.pegou && j.ta > 0.08 && j.ta < 0.34 && d < 1.75) {
        j.pegou = true;
        const costas = Math.cos(j.ang - dono.ang) > 0.5;
        const chance = limitar(0.52 + (j.at.def - dono.at.dri) / 130 - (costas ? 0.18 : 0), 0.12, 0.88) * (dono.protegido > 0 ? 0.25 : dono.postura ? 0.5 : 1);
        if (this.r() < chance) this.desarmar(j, dono);
        else if (this.r() < (costas ? 0.3 : 0.1)) { this.agir(dono, 'caido', 0.9); aplicarFalta(this, j, dono, costas ? 0.3 : 0.12, true); } else this.agir(j, 'tonto', 0.4);
        continue;
      }
      // encostou na bola: um pouco de sorte por segundo, mais pra quem está apertando
      if (d < 1.15 && this.solto(j) && j.bloq <= 0) {
        const taxa = (0.55 + (j.at.def + j.at.for - dono.at.dri - dono.at.for) / 130) * (dono.protegido > 0 ? 0.1 : dono.postura ? 0.3 : 1) * (j.postura ? 1.7 : this.pessoaDe(j.i)?.b ? 1.3 : 1);
        if (this.r() < Math.max(0.08, taxa) * H * (j.gol ? 6 : 1.6)) this.desarmar(j, dono);
      }
    }
  }
  private desarmar(j: Jog, dono: Jog) {
    this.numeros.desarmes[j.time]++;
    this.lance('desarme', j.i, dono.i);
    dono.bloq = 0.45;
    if (this.r() < 0.7) this.ganhar(j);
    else {
      const a = j.ang + sino(this.r) * 2;
      this.soltar(j, Math.cos(a) * 8, Math.sin(a) * 8, 1.5);
      j.bloq = 0.15;
    }
  }

  private moverBola() {
    if (this.dono >= 0 && this.fase === 'jogo') { saiu(this, this.bola.x, this.bola.y); return; }
    if (this.passe) this.passe.t += H;
    if (this.chute) { this.chute.t += H; if (this.chute.t > 2.5) this.chute = null; }
    const b = this.bola, ax = b.x, ay = b.y, v = Math.hypot(b.vx, b.vy);
    const voando = this.fase === 'jogo' || (this.fase === 'disputa' && this.disputa!.sub === 'chute') || this.fase === 'gol' || (this.cobrador >= 0 && this.tf < 0.5);
    if (!voando) return;
    if (rolar(b)) this.lance('quique', -1);
    this.trave(ax, ay);
    if (this.fase === 'gol') { this.rede(); return; }
    if (this.fase !== 'jogo' && this.fase !== 'disputa') return;
    if (tentarDefesa(this, ax, ay)) return;
    if (this.fase === 'jogo') this.contatos(v);
    if (this.dono < 0) saiu(this, b.x, b.y);
  }
  /** Trave e travessão. */
  private trave(ax: number, ay: number) {
    const b = this.bola, c = this.campo;
    for (const gx of [0, c.L]) {
      const antes = ax - gx, depois = b.x - gx;
      if (antes === 0 || antes * depois > 0 || (gx === 0) !== antes > 0) continue;
      const f = antes / (antes - depois), y = ay + (b.y - ay) * f, dy = Math.abs(y - c.P / 2), z = b.z;
      const poste = Math.abs(dy - c.golL / 2) < 0.5 && z < c.golA + 0.3, alto = dy < c.golL / 2 && Math.abs(z + RAIO - c.golA) < 0.42;
      if (!poste && !alto) continue;
      b.x = gx + (gx === 0 ? 0.4 : -0.4);
      b.vx *= -0.55; b.giro = 0;
      if (poste) b.vy = b.vy * 0.5 + (this.r() - 0.5) * 8; else b.vz = (b.z + RAIO > c.golA ? 1 : -1) * 4;
      this.lance('trave', this.ultimo);
    }
  }
  /** Depois do gol a bola fica na rede. */
  private rede() {
    const b = this.bola, c = this.campo, gx = b.x < c.L / 2 ? 0 : c.L, s = gx ? 1 : -1;
    if (Math.abs(b.x - gx) > 2) { b.x = gx + s * 2; b.vx *= -0.12; b.vy *= 0.4; }
    if (Math.abs(b.y - c.P / 2) > c.golL / 2 - RAIO) { b.y = c.P / 2 + Math.sign(b.y - c.P / 2) * (c.golL / 2 - RAIO); b.vy *= -0.2; }
    if (b.z > c.golA - RAIO) { b.z = c.golA - RAIO; b.vz = -1; }
    b.vx *= 0.97; b.vy *= 0.97;
  }

  /** Quem alcança a bola solta neste passo. */
  private contatos(v: number) {
    const b = this.bola;
    let m: Jog | null = null, md = 1e9;
    for (const j of this.j) {
      if (j.expulso || j.bloq > 0 || j.i === this.semToque || ['caido', 'tonto', 'carrinho', 'salto', 'soco'].includes(j.acao)) continue;
      const naMao = j.gol && this.naArea(j.time, j.x, j.y), cabeceia = b.z > 2.7 && !naMao;
      // chute no gol é com tentarDefesa
      if (j.gol && this.chute && this.chute.time !== j.time && v > 14) continue;
      if (b.z > 4.6 || (cabeceia && !this.querCabecear(j))) continue;
      let alcance = this.passe?.para === j.i ? 1.55 : 1.15;
      if (this.chute && this.chute.time !== j.time) alcance = 0.95;
      if (naMao) alcance = 1.5;
      if (cabeceia) alcance = 1.25 + j.at.for * 0.002;
      const d = this.dist(j, b);
      if (d < alcance && d < md) { md = d; m = j; }
    }
    if (!m) return;
    const j = m, p = this.passe;
    // cortar um passe do outro não é certo: uma tentativa por passe
    if (p && p.time !== j.time && p.para !== j.i && !j.gol) {
      if (j.tentou === p.n) return;
      j.tentou = p.n;
      if (this.r() > limitar(0.5 + (j.at.def - 65) * 0.008 - Math.max(0, v - 14) * 0.02 + (b.z > 2.7 ? 0.2 : 0), 0.15, 0.9)) { j.bloq = 0.3; return; }
    }
    this.tocar(j, v);
  }
  private querCabecear(j: Jog) {
    const h = this.pessoaDe(j.i);
    if (h) return !!h.ordem || (this.ultimo >= 0 && this.j[this.ultimo]!.time !== j.time && this.uDe(j.time, j.x) < 0.3);
    const u = this.uDe(j.time, j.x);
    return u > 0.78 || u < 0.28 || this.rival(j).d < 3;
  }
  private tocar(j: Jog, v: number) {
    const b = this.bola;
    if (this.impedidos.has(j.i)) { saiu(this, b.x, b.y, j); return; }
    const ch = this.chute;
    if (ch && ch.time !== j.time && !j.gol && v > 13) {
      // o corpo na frente do chute
      const a = Math.atan2(b.vy, b.vx) + Math.PI + sino(this.r) * 1.6;
      b.vx = Math.cos(a) * v * 0.35; b.vy = Math.sin(a) * v * 0.35; b.vz = 3 + this.r() * 4; b.giro = 0;
      j.bloq = 0.3; this.ultimo = j.i; this.semToque = -1;
      return;
    }
    const h = this.pessoaDe(j.i);
    if (h?.ordem) { const o = h.ordem; h.ordem = null; this.semToque = -1; this.cumprir(j, o); return; }
    const s = this.ataque[j.time], u = this.uDe(j.time, j.x);
    if (!(j.gol && this.naArea(j.time, j.x, j.y)) && (b.z > 2.7 || (b.z > 1.3 && !h && u > 0.8))) {
      this.semToque = -1;
      const dg = Math.hypot(this.golDele(j.time) - b.x, this.campo.P / 2 - b.y);
      if (u > 0.7 && dg < this.campo.areaX * 1.9) {
        const ty = this.campo.P / 2 + (this.r() < 0.5 ? -1 : 1) * this.campo.golL * 0.32;
        this.chutarEm(j, this.golDele(j.time), ty, 0.5 + this.r() * 2, 27);
      } else if (u < 0.32) this.afastar(j, s, (b.y > this.campo.P / 2 ? 1 : -1) * 0.6, 0.5);
      else {
        const k = this.companheiro(j, s, 0, 0.1);
        if (k) this.passar(j, k, 0, 1.6); else this.afastar(j, s, 0, 0.3);
      }
      return;
    }
    // dominar: bola rápida demais escapa
    const limite = 17 + j.at.dri * 0.12 + (this.passe?.para === j.i ? 5 : 0) + (j.gol ? 8 : 0);
    if (v > limite && !j.gol) {
      const a = Math.atan2(b.vy, b.vx) + sino(this.r) * 1.2;
      b.vx = Math.cos(a) * v * 0.45; b.vy = Math.sin(a) * v * 0.45; b.vz = 2 + this.r() * 3;
      j.bloq = 0.2; this.ultimo = j.i; this.passe = null; this.semToque = -1;
      return;
    }
    const maos = j.gol && this.naArea(j.time, b.x, b.y) && !(this.passe?.time === j.time && this.passe.recuo);
    if (ch && ch.time !== j.time && j.gol) { this.numeros.defesas[j.time]++; this.numeros.noGol[ch.time]++; this.lance('defesa', j.i, ch.de); }
    this.ganhar(j, maos);
  }

  /** Faz o que a pessoa mandou com um dos quatro botões de bola. */
  cumprir(j: Jog, o: Ordem) {
    const lateral = this.fase === 'lateral' && this.cobrador === j.i;
    if (o.botao === 'chute' && !lateral) { this.chutar(j, o.carga, o.x, o.y, o.efeito); return; }
    const alto = o.botao === 'lancar', k = this.companheiro(j, o.x, o.y, o.carga, alto);
    if (!k) { if (!lateral) this.afastar(j, Math.hypot(o.x, o.y) > 0.25 ? o.x : Math.cos(j.ang), Math.hypot(o.x, o.y) > 0.25 ? o.y : Math.sin(j.ang), o.carga * 0.5); return; }
    if (lateral) { this.arremessar(j, k, o.carga > 0.35 || alto); return; }
    if (alto) { this.lancar(j, k, this.uDe(j.time, k.x) > 0.78); return; }
    if (o.botao === 'enfiada') { this.passar(j, k, 5 + o.carga * 8); return; }
    this.passar(j, k);
    // tabela: quem passou corre pra frente esperando de volta
    if (o.efeito) j.corrida = { x: limitar(j.x + this.ataque[j.time] * 14, 2, this.campo.L - 2), y: j.y, t: 2.2 };
  }

  // ---------- saída ----------
  quadro(): QuadroFut {
    const extra = this.relogio - this.cfg.duracao;
    return {
      k: this.k, fase: this.fase, tf: this.tf, minuto: this.minuto(), acrescimo: extra > 0 ? Math.ceil((extra / this.cfg.duracao) * 45) : 0, tempo: this.tempo,
      placar: [this.placar[0], this.placar[1]],
      disputa: this.disputa ? [[...this.disputa.cob[0]], [...this.disputa.cob[1]]] : null,
      ataque: [this.ataque[0], this.ataque[1]],
      bola: { x: this.bola.x, y: this.bola.y, z: this.bola.z, vx: this.bola.vx, vy: this.bola.vy, vz: this.bola.vz },
      dono: this.dono, cobrador: this.cobrador,
      j: this.j.map(j => ({ x: j.x, y: j.y, z: j.z, vx: j.vx, vy: j.vy, ang: j.ang, acao: j.acao, p: j.p, lado: j.lado, folego: j.folego, amarelo: j.amarelo, expulso: j.expulso })),
      sel: this.pessoas.map(h => h.sel), carga: this.pessoas.map(h => h.carga), lances: [...this.lances],
    };
  }
}
/** usado só pelo construtor: a primeira saída */
function retomarSaida(p: Partida) { passoRegras(p, true); }
export { ATRITO, G };
