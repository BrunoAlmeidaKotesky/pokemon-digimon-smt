// Quadros da partida: misturar dois (pra desenhar entre um passo e outro) e empacotar pra rede. Um quadro com 22 em campo
// dá uns 500 caracteres; o que se move vai em bytes (base64), o resto em números.
import { ACOES, FASES, type JogadorQ, type Lance, type QuadroFut } from './tipos';

const mistura = (a: number, b: number, f: number) => a + (b - a) * f;
function giro(a: number, b: number, f: number) {
  let d = b - a;
  d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  return a + d * f;
}
/** pulo maior que isto entre dois quadros é troca de lugar (intervalo, bola no ponto da cobrança), não corrida */
const SALTO = 4;

/** O instante entre a (f = 0) e b (f = 1). O que não é movimento vem de b. */
export function misturar(a: QuadroFut, b: QuadroFut, f: number): QuadroFut {
  if (f >= 1 || a === b || a.j.length !== b.j.length) return b;
  const m = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y) > SALTO * Math.max(1, (b.k - a.k) / 3);
  const bola = m(a.bola, b.bola) ? b.bola : { ...b.bola, x: mistura(a.bola.x, b.bola.x, f), y: mistura(a.bola.y, b.bola.y, f), z: mistura(a.bola.z, b.bola.z, f) };
  return {
    ...b, bola, tf: a.fase === b.fase ? mistura(a.tf, b.tf, f) : b.tf,
    j: b.j.map((q, i) => {
      const p = a.j[i]!;
      if (m(p, q)) return q;
      return { ...q, x: mistura(p.x, q.x, f), y: mistura(p.y, q.y, f), z: mistura(p.z, q.z, f), ang: giro(p.ang, q.ang, f), p: p.acao === q.acao && q.p >= p.p ? mistura(p.p, q.p, f) : q.p };
    }),
  };
}

// ---------- rede ----------
const POR_JOGADOR = 9, FOLGA = 8, ESCALA = 400;
/** Quadro na rede: bytes em base64, números e os últimos lances. */
export interface QuadroRede { b: string; n: number[]; l: (number | string)[][] }

const paraTexto = (u: Uint8Array) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
function deTexto(s: string): Uint8Array { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
const arred = (v: number, c = 100) => Math.round(v * c) / c;

/** `desde`: só manda os lances mais novos que este número. */
export function empacotar(q: QuadroFut, desde = 0): QuadroRede {
  const u = new Uint8Array(q.j.length * POR_JOGADOR), v = new DataView(u.buffer);
  const pos = (x: number) => Math.max(0, Math.min(65535, Math.round((x + FOLGA) * ESCALA)));
  q.j.forEach((j, i) => {
    const o = i * POR_JOGADOR;
    v.setUint16(o, pos(j.x)); v.setUint16(o + 2, pos(j.y));
    u[o + 4] = Math.round((((j.ang / (2 * Math.PI)) % 1) + 1) * 256) & 255;
    u[o + 5] = ACOES.indexOf(j.acao);
    u[o + 6] = Math.round(j.p * 255);
    u[o + 7] = Math.round(j.folego * 15) | ((j.lado + 1) << 4) | (j.amarelo ? 64 : 0) | (j.expulso ? 128 : 0);
    u[o + 8] = Math.round(Math.min(5, Math.max(0, j.z)) * 50);
  });
  const b = q.bola, d = q.disputa;
  return {
    b: paraTexto(u),
    n: [
      q.k, FASES.indexOf(q.fase), arred(q.tf), arred(q.minuto), q.acrescimo, q.tempo, q.placar[0], q.placar[1], q.ataque[0], q.dono, q.cobrador,
      arred(b.x), arred(b.y), arred(b.z), arred(b.vx, 10), arred(b.vy, 10), arred(b.vz, 10),
      // cobranças: -1 = não houve; senão, cada uma é um dígito (2 fez, 1 perdeu) em base 3, com a conta de cada lado
      ...(d ? [d[0].length, d[1].length, bits(d[0]), bits(d[1])] : [-1, -1, 0, 0]),
      q.sel.length, ...q.sel, ...q.carga.map(c => arred(c)),
    ],
    l: q.lances.filter(l => l.n > desde).map(l => [l.n, l.tipo, l.j, l.time, l.outro, arred(l.x, 10), arred(l.y, 10)]),
  };
}
const bits = (c: readonly boolean[]) => c.reduce((s, x, i) => s + (x ? 2 ** i : 0), 0);
const desbits = (n: number, v: number) => Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** i) % 2 === 1);

/** Desfaz empacotar. `antes`: o quadro anterior, de onde saem a velocidade e os lances já conhecidos. null = estragado. */
export function desempacotar(r: unknown, antes: QuadroFut | null): QuadroFut | null {
  try {
    const { b, n, l } = r as QuadroRede;
    if (typeof b !== 'string' || b.length > 600 || !Array.isArray(n) || n.length > 80 || !n.every(Number.isFinite) || !Array.isArray(l) || l.length > 32) return null;
    const u = deTexto(b), v = new DataView(u.buffer), fase = FASES[n[1]!];
    if (!fase || !u.length || u.length % POR_JOGADOR || u.length > 22 * POR_JOGADOR) return null;
    const total = u.length / POR_JOGADOR, k = n[0]!, dt = antes ? (k - antes.k) / 60 : 0;
    const dentro = (i: number) => (Number.isInteger(i) && i >= -1 && i < total ? i : -1);
    const j = Array.from({ length: total }, (_, i): JogadorQ => {
      const o = i * POR_JOGADOR, x = v.getUint16(o) / ESCALA - FOLGA, y = v.getUint16(o + 2) / ESCALA - FOLGA, f = u[o + 7]!, a = antes?.j[i];
      const anda = a && dt > 0 && dt < 0.5 && Math.hypot(x - a.x, y - a.y) < SALTO * 2;
      return {
        x, y, z: u[o + 8]! / 50, vx: anda ? (x - a.x) / dt : 0, vy: anda ? (y - a.y) / dt : 0, ang: (u[o + 4]! / 256) * 2 * Math.PI, acao: ACOES[u[o + 5]!] ?? 'livre',
        p: u[o + 6]! / 255, lado: ((f >> 4) & 3) - 1, folego: (f & 15) / 15, amarelo: !!(f & 64), expulso: !!(f & 128),
      };
    });
    const ns = n[21]!, novos = l.map((x): Lance => ({ n: +x[0]!, tipo: String(x[1]) as Lance['tipo'], j: dentro(+x[2]!), time: x[3] ? 1 : 0, outro: dentro(+x[4]!), x: +x[5]!, y: +x[6]! }));
    const ultimo = antes?.lances.at(-1)?.n ?? 0;
    return {
      k, fase, tf: n[2]!, minuto: n[3]!, acrescimo: n[4]!, tempo: n[5] === 2 ? 2 : 1, placar: [n[6]!, n[7]!], ataque: n[8]! > 0 ? [1, -1] : [-1, 1], dono: dentro(n[9]!), cobrador: dentro(n[10]!),
      bola: { x: n[11]!, y: n[12]!, z: n[13]!, vx: n[14]!, vy: n[15]!, vz: n[16]! },
      disputa: n[17]! < 0 ? null : [desbits(Math.min(40, n[17]!), n[19]!), desbits(Math.min(40, n[18]!), n[20]!)],
      j, sel: n.slice(22, 22 + ns).map(dentro), carga: n.slice(22 + ns, 22 + 2 * ns),
      lances: [...(antes?.lances ?? []), ...novos.filter(x => x.n > ultimo)].slice(-16),
    };
  } catch { return null; }
}
