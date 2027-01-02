// A arena do Empurra-empurra: um chão de ladrilhos de seis lados flutuando, que sai inteiro de uma semente (o desenho, os
// pinos, a barra que gira e a hora em que cada pedaço avisa e cai). Como tudo sai da semente, o que viaja pela rede é só
// ela e o relógio da rodada. Nada daqui mexe nas pistas das corridas.
import { limitar, sorteador } from './mat';
import { PASSOS_S } from './fisica';

/** Versão da arena e da física do Empurra-empurra: mudou algo aqui ou em ringue.ts, some 1 (a tela avisa quem está com outra). */
export const VERSAO_EMPURRA = 1;
export const TAMANHOS_ARENA = ['pequena', 'media', 'grande'] as const;
export type TamanhoArena = (typeof TAMANHOS_ARENA)[number];
/** a velocidade com que o chão cai */
export const RITMOS = ['calmo', 'normal', 'rapido'] as const;
export type RitmoArena = (typeof RITMOS)[number];
export const FORMAS = ['disco', 'anel', 'triangulo', 'estrela', 'ilhas', 'mancha'] as const;
export type FormaArena = (typeof FORMAS)[number];

/** O que define uma arena inteira. `n`: quantas bolinhas (com muita gente, o chão é maior). */
export interface ArenaCfg { semente: number; tamanho: TamanhoArena; ritmo: RitmoArena; n: number }

/** do meio do ladrilho até o meio de um lado, e até um canto */
export const APOTEMA = 0.95;
export const CANTO = (2 * APOTEMA) / 1.7320508075688772;
export const ESPESSURA = 0.7;
const ALTO_LINHA = 1.5 * CANTO;

export interface Ladrilho {
  q: number; r: number; x: number; z: number;
  /** passo (da física) em que começa a tremer e em que cai */
  avisa: number; cai: number;
  /** pedaço a que pertence: os do mesmo pedaço caem juntos */
  pedaco: number;
  /** índices dos vizinhos */
  viz: number[];
}
/** Um pino redondo: quem bate é jogado de volta. Cai com o ladrilho dele. */
export interface PinoArena { x: number; z: number; r: number; ladrilho: number }
/** A barra que gira no meio, em cima de um ladrilho. */
export interface BarraArena { x: number; z: number; meia: number; r: number; y: number; fase: number; vel: number; ladrilho: number }
export interface Arena {
  cfg: ArenaCfg;
  forma: FormaArena;
  ladrilhos: Ladrilho[];
  pinos: PinoArena[];
  barra: BarraArena | null;
  /** onde cada bolinha começa */
  vagas: { x: number; z: number }[];
  /** passo em que o último ladrilho cai: dali em diante ninguém fica de pé */
  fim: number;
  /** distância do meio (0, 0) até o ladrilho mais longe */
  raio: number;
  /** (q, r) -> índice do ladrilho */
  mapa: Map<number, number>;
}

const QUANTOS: Record<TamanhoArena, number> = { pequena: 46, media: 68, grande: 100 };
/** segundos até o último pedaço cair, e o aviso antes de cada queda */
export const DURACAO_S: Record<RitmoArena, number> = { calmo: 85, normal: 62, rapido: 42 };
export const AVISO_S: Record<RitmoArena, number> = { calmo: 2.2, normal: 1.8, rapido: 1.4 };
const FATOR: Record<TamanhoArena, number> = { pequena: 0.85, media: 1, grande: 1.15 };
/** segundos antes da primeira queda */
const CALMA_S = 7;

export const chaveHex = (q: number, r: number): number => (q + 64) * 128 + (r + 64);
const VIZ = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const;
const centro = (q: number, r: number) => ({ x: 2 * APOTEMA * (q + r / 2), z: ALTO_LINHA * r });

/** O ladrilho (existente ou não) que tem o ponto: as coordenadas dele no desenho. */
export function hexDe(x: number, z: number): [number, number] {
  const r = z / ALTO_LINHA, q = x / (2 * APOTEMA) - r / 2, s = -q - r;
  let a = Math.round(q), b = Math.round(r);
  const c = Math.round(s), da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c - s);
  if (da > db && da > dc) a = -b - c;
  else if (db > dc) b = -a - c;
  return [a + 0, b + 0];
}
export function ladrilhoEm(a: Arena, x: number, z: number): number {
  const [q, r] = hexDe(x, z);
  return q < -60 || q > 60 || r < -60 || r > 60 ? -1 : a.mapa.get(chaveHex(q, r)) ?? -1;
}

const dist = (x: number, z: number) => Math.sqrt(x * x + z * z);

/** Nota de cada ponto na forma: os de nota menor entram no chão. */
function medida(forma: FormaArena, n: number, rand: () => number): (x: number, z: number) => number {
  // o raio que um disco com esta quantidade de ladrilhos teria
  const R = Math.sqrt((n * 2 * APOTEMA * ALTO_LINHA) / 3.14159);
  // gira a forma numa direção sorteada
  let gx = 0, gz = 0;
  do { gx = rand() * 2 - 1; gz = rand() * 2 - 1; } while (gx * gx + gz * gz > 1 || gx * gx + gz * gz < 0.1);
  const g = dist(gx, gz); gx /= g; gz /= g;
  const gira = (x: number, z: number): [number, number] => [x * gx - z * gz, x * gz + z * gx];
  const C = 0.8660254;
  if (forma === 'disco') return dist;
  if (forma === 'anel') return (x, z) => { const d = dist(x, z); return d < R * 0.36 ? 1e3 - d : d; };
  if (forma === 'triangulo') return (x, z) => { const [a, b] = gira(x, z); return Math.max(b, a * C - b / 2, -a * C - b / 2) + dist(x, z) * 0.25; };
  if (forma === 'estrela') return (x, z) => {
    const [a, b] = gira(x, z), d = dist(a, b) || 1;
    const m = Math.max(Math.abs(a), Math.abs(a / 2 + b * C), Math.abs(a / 2 - b * C)) / d;
    return d * (1 + (1 - m) * 6);
  };
  if (forma === 'ilhas') {
    const L = R * 0.78;
    return (x, z) => {
      const [a, b] = gira(x, z);
      const ponte = Math.abs(a) < L ? Math.abs(b) * 2.6 : 1e3;
      return Math.min(dist(a - L, b), dist(a + L, b), ponte);
    };
  }
  const bolhas = Array.from({ length: 5 }, () => ({ x: (rand() * 2 - 1) * R * 0.75, z: (rand() * 2 - 1) * R * 0.75, k: 0.7 + rand() * 0.6 }));
  return (x, z) => Math.min(dist(x, z) * 1.15, ...bolhas.map(b => dist(x - b.x, z - b.z) / b.k + 0.8));
}

export function gerarArena(cfg: ArenaCfg): Arena {
  const rand = sorteador(cfg.semente);
  const forma = FORMAS[Math.floor(rand() * FORMAS.length)] as FormaArena;
  const n = Math.max(QUANTOS[cfg.tamanho], cfg.n * 7);
  const nota = medida(forma, n, rand);
  // cresce a partir do melhor ponto, sempre encostado no que já tem: o chão nasce inteiro ligado
  const notas = new Map<number, { q: number; r: number; v: number }>();
  for (let q = -24; q <= 24; q++) for (let r = -24; r <= 24; r++) {
    const c = centro(q, r);
    if (c.x * c.x + c.z * c.z < 900) notas.set(chaveHex(q, r), { q, r, v: nota(c.x, c.z) + rand() * 0.35 });
  }
  const dentro = new Map<number, { q: number; r: number }>(), beira = new Map<number, { q: number; r: number; v: number }>();
  let melhor: { q: number; r: number; v: number } | null = null;
  for (const p of notas.values()) if (!melhor || p.v < melhor.v) melhor = p;
  if (melhor) beira.set(chaveHex(melhor.q, melhor.r), melhor);
  while (dentro.size < n && beira.size) {
    let k = -1, v = Infinity;
    for (const [c, p] of beira) if (p.v < v) { v = p.v; k = c; }
    const p = beira.get(k) as { q: number; r: number };
    beira.delete(k);
    dentro.set(k, { q: p.q, r: p.r });
    for (const [a, b] of VIZ) {
      const c = chaveHex(p.q + a, p.r + b), o = notas.get(c);
      if (o && !dentro.has(c)) beira.set(c, o);
    }
  }
  // o meio do chão fica em (0, 0), sem sair do desenho dos ladrilhos
  let mx = 0, mz = 0;
  for (const p of dentro.values()) { const c = centro(p.q, p.r); mx += c.x; mz += c.z; }
  const [oq, or] = hexDe(mx / dentro.size, mz / dentro.size);
  const ladrilhos = [...dentro.values()].map(({ q, r }): Ladrilho => ({ q: q - oq, r: r - or, ...centro(q - oq, r - or), avisa: 0, cai: 0, pedaco: 0, viz: [] }));
  const mapa = new Map(ladrilhos.map((l, i) => [chaveHex(l.q, l.r), i]));
  for (const l of ladrilhos) for (const [a, b] of VIZ) { const j = mapa.get(chaveHex(l.q + a, l.r + b)); if (j !== undefined) l.viz.push(j); }

  const fim = marcarQuedas(ladrilhos, cfg, rand);
  const barra = porBarra(ladrilhos, rand);
  const vagas = largada(ladrilhos, cfg.n, barra, rand);
  const pinos = porPinos(ladrilhos, vagas, barra, rand);
  const raio = Math.max(...ladrilhos.map(l => dist(l.x, l.z))) + CANTO;
  return { cfg, forma, ladrilhos, pinos, barra, vagas, fim, raio, mapa };
}

/** Os que continuam ligados a `de`, entre os que estão `vivos`. */
function ligados(l: Ladrilho[], vivos: Uint8Array, de: number): number {
  const visto = new Uint8Array(l.length), fila = [de];
  visto[de] = 1;
  let n = 0;
  while (fila.length) {
    const i = fila.pop() as number;
    n++;
    for (const j of (l[i] as Ladrilho).viz) if (vivos[j] && !visto[j]) { visto[j] = 1; fila.push(j); }
  }
  return n;
}

/**
 * Sorteia o último ladrilho e derruba o resto em pedaços de 1 a 4, mais ou menos de longe pra perto dele, sem nunca partir o
 * chão em dois (separadas, as bolinhas não teriam como se empurrar). Devolve o passo da última queda.
 */
function marcarQuedas(l: Ladrilho[], cfg: ArenaCfg, rand: () => number): number {
  const meio = [...l.keys()].sort((a, b) => dist(l[a]!.x, l[a]!.z) - dist(l[b]!.x, l[b]!.z));
  const ultimo = meio[Math.floor(rand() * Math.min(meio.length, 1 + l.length * 0.45))] as number, u = l[ultimo] as Ladrilho;
  const longe = Math.max(...l.map(x => dist(x.x - u.x, x.z - u.z))) || 1;
  const vez = l.map(x => dist(x.x - u.x, x.z - u.z) / longe + rand() * 0.55);
  const vivos = new Uint8Array(l.length).fill(1);
  let resta = l.length;
  const pedacos: number[][] = [];
  const tira = (i: number): boolean => {
    vivos[i] = 0;
    if (ligados(l, vivos, ultimo) === resta - 1) { resta--; return true; }
    vivos[i] = 1;
    return false;
  };
  while (resta > 1) {
    const fila = [...l.keys()].filter(i => vivos[i] && i !== ultimo).sort((a, b) => (vez[b] as number) - (vez[a] as number));
    const i = fila.find(tira);
    if (i === undefined) break;
    const p = [i], quer = resta < 8 ? 1 : 1 + Math.floor(rand() * 4);
    while (p.length < quer && resta > 1) {
      const perto = p.flatMap(k => l[k]!.viz).filter(j => vivos[j] && j !== ultimo).sort((a, b) => (vez[b] as number) - (vez[a] as number));
      const j = perto.find(tira);
      if (j === undefined) break;
      p.push(j);
    }
    pedacos.push(p);
  }
  pedacos.push([ultimo]);
  const T = Math.max(CALMA_S + 12, DURACAO_S[cfg.ritmo] * FATOR[cfg.tamanho]), aviso = AVISO_S[cfg.ritmo];
  // cada ladrilho leva o mesmo tempo, com os últimos caindo mais devagar: o fim é disputado num chão pequeno
  const peso = pedacos.map((p, i) => p.length + (pedacos.length - i <= 6 ? 1.6 : 0));
  const total = peso.reduce((a, b) => a + b, 0) - (peso[0] as number);
  let soma = -(peso[0] as number), fim = 0;
  pedacos.forEach((p, k) => {
    soma += peso[k] as number;
    const s = CALMA_S + (T - CALMA_S) * (total > 0 ? soma / total : 1);
    for (const i of p) {
      const x = l[i] as Ladrilho;
      x.pedaco = k;
      x.cai = Math.round(s * PASSOS_S);
      x.avisa = x.cai - Math.round(aviso * PASSOS_S);
      fim = Math.max(fim, x.cai);
    }
  });
  return fim;
}

/** Espalha as bolinhas: cada vaga é o ladrilho mais longe das outras, entre os que demoram a cair e não ficam na ponta. */
function largada(l: Ladrilho[], n: number, barra: BarraArena | null, rand: () => number): { x: number; z: number }[] {
  const ordem = [...l.keys()].sort((a, b) => l[b]!.cai - l[a]!.cai);
  const longe = ordem.filter(i => !barra || dist(l[i]!.x - barra.x, l[i]!.z - barra.z) > barra.meia + 1.2);
  const bons = longe.slice(0, Math.max(n, Math.floor(l.length * 0.75))).filter((i, k) => l[i]!.viz.length >= 4 || k < n);
  const usa: number[] = [bons[Math.floor(rand() * bons.length)] as number];
  while (usa.length < n) {
    let m = -1, v = -1;
    for (const i of bons) {
      if (usa.includes(i)) continue;
      const d = Math.min(...usa.map(j => dist(l[i]!.x - l[j]!.x, l[i]!.z - l[j]!.z)));
      if (d > v) { v = d; m = i; }
    }
    usa.push(m < 0 ? (usa[0] as number) : m);
  }
  return usa.slice(0, n).map(i => ({ x: l[i]!.x, z: l[i]!.z }));
}

function porBarra(l: Ladrilho[], rand: () => number): BarraArena | null {
  if (rand() >= 0.4) return null;
  // no meio de um trecho largo, pra dar pra passar em volta
  const i = [...l.keys()].filter(k => l[k]!.viz.length === 6 && l[k]!.viz.every(j => l[j]!.viz.length >= 5)).sort((a, b) => dist(l[a]!.x, l[a]!.z) - dist(l[b]!.x, l[b]!.z))[0];
  if (i === undefined) return null;
  return { x: l[i]!.x, z: l[i]!.z, meia: 2.3, r: 0.28, y: 0.5, fase: rand() * 6.28, vel: (rand() < 0.5 ? -1 : 1) * (1.1 + rand() * 0.7), ladrilho: i };
}

function porPinos(l: Ladrilho[], vagas: { x: number; z: number }[], barra: BarraArena | null, rand: () => number): PinoArena[] {
  const pinos: PinoArena[] = [], quer = Math.floor(rand() * limitar(l.length / 14, 3, 7));
  for (let t = 0; t < 60 && pinos.length < quer; t++) {
    const i = Math.floor(rand() * l.length), p = l[i] as Ladrilho;
    if (vagas.some(v => dist(v.x - p.x, v.z - p.z) < 1.7) || pinos.some(o => dist(o.x - p.x, o.z - p.z) < 3.4)) continue;
    if (barra && dist(barra.x - p.x, barra.z - p.z) < barra.meia + 1.6) continue;
    pinos.push({ x: p.x, z: p.z, r: 0.42, ladrilho: i });
  }
  return pinos;
}
