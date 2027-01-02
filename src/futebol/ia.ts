// O computador: onde cada jogador sem dono fica, quem aperta, quem marca, e o que faz quem está com a bola.
import { H } from './bola';
import { repor } from './goleiro';
import type { Jog, Nivel, Partida } from './partida';
import { limitar } from './sorte';
import type { Time } from './tipos';

/** passo: velocidade das pernas; pega: o que o goleiro soma na chance de defender */
interface Ajuste { pensa: number; erro: number; bote: number; reage: number; drible: number; passo: number; pega: number }
const AJUSTES: Record<Nivel, Ajuste> = {
  facil: { pensa: 1.7, erro: 1.5, bote: 0.45, reage: 0.07, drible: 0.5, passo: 0.93, pega: -0.1 },
  normal: { pensa: 1, erro: 1, bote: 1.5, reage: -0.03, drible: 1, passo: 1, pega: 0.03 },
  dificil: { pensa: 0.6, erro: 0.65, bote: 3, reage: -0.09, drible: 1.4, passo: 1.07, pega: 0.12 },
};
/** Time com gente joga sempre no normal: o nível é o do adversário. */
export const ajuste = (p: Partida, t: Time) => AJUSTES[p.pessoas.some(h => h.time === t && !h.fora) ? 'normal' : p.cfg.nivel];

/** Anda (ou corre) até um ponto, freando na chegada. */
export function irPara(j: Jog, x: number, y: number, correr: boolean, folga = 0.6) {
  const dx = x - j.x, dy = y - j.y, d = Math.hypot(dx, dy);
  if (d < folga) { j.qx = 0; j.qy = 0; j.qc = false; return; }
  const f = Math.min(1, d / 2.2);
  j.qx = (dx / d) * f; j.qy = (dy / d) * f; j.qc = correr && d > 2.5;
}
/** O menor espaço entre a linha A-B e um adversário de `t` (quem está atrás de A não conta). */
export function livreEntre(p: Partida, t: Time, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1;
  let m = 99;
  for (const o of p.j) {
    if (o.time === t || o.expulso) continue;
    const f = ((o.x - ax) * dx + (o.y - ay) * dy) / q;
    if (f < 0.04 || f > 1.1) continue;
    const g = Math.min(1, f), d = Math.hypot(o.x - ax - dx * g, o.y - ay - dy * g);
    // no fim do caminho o adversário teve mais tempo de chegar
    m = Math.min(m, d - g * 1.1);
  }
  return m;
}
/** x do penúltimo adversário (a linha do impedimento), em u de quem ataca. */
function linha(p: Partida, t: Time): number {
  let a = -1, b = -1;
  for (const o of p.j) {
    if (o.time === t || o.expulso) continue;
    const u = p.uDe(t, o.x);
    if (u > a) { b = a; a = u; } else if (u > b) b = u;
  }
  return Math.max(0.5, b, p.uDe(t, p.bola.x));
}

/** O lugar no desenho do time, acompanhando a bola. */
export function lugar(p: Partida, j: Jog, atacando: boolean): { x: number; y: number } {
  const c = p.campo, bu = p.uDe(j.time, p.bola.x), bv = p.bola.y / c.P;
  let u = atacando ? j.u + (bu - 0.5) * 0.6 + 0.1 : j.u + (bu - 0.5) * 0.62 - 0.07;
  // com a bola, o time abre o campo; sem ela, fecha
  const v = atacando ? 0.5 + (j.v - 0.5) * 1.14 + (bv - j.v) * 0.1 : j.v + (bv - j.v) * 0.36;
  u = limitar(u, 0.07, 0.9);
  if (atacando && p.cfg.impedimento) u = Math.min(u, linha(p, j.time) - 0.012);
  return { x: p.xDe(j.time, u), y: limitar(v, 0.05, 0.95) * c.P };
}

export function pensar(p: Partida) {
  if (p.fase !== 'jogo') {
    for (const j of p.j) {
      if (j.expulso) continue;
      const livre = p.pronto && p.pessoaDe(j.i) && j.i !== p.cobrador;
      if (livre) continue;
      const a = p.alvos[j.i];
      if (a && p.fase !== 'gol' && p.fase !== 'intervalo') irPara(j, a.x, a.y, true, 0.4);
      else if (p.fase === 'intervalo' || p.fase === 'gol') { j.qx *= 0.97; j.qy *= 0.97; j.qc = false; }
      if (j.i === p.cobrador && p.pronto) { j.qx = 0; j.qy = 0; }
    }
    return;
  }
  const com = p.timeComBola();
  if (p.k % 6 === 0) distribuir(p, com);
  for (const j of p.j) {
    if (j.gol || j.expulso || p.pessoaDe(j.i)) continue;
    if (p.dono === j.i) { conduzir(p, j); continue; }
    if (p.dono < 0 && correrNaBola(p, j)) continue;
    if (com === j.time) atacar(p, j); else defender(p, j, com);
  }
}

/** Quem aperta a bola e quem marca quem. */
function distribuir(p: Partida, com: Time | -1) {
  for (const t of [0, 1] as const) {
    let m = -1, md = 1e9;
    for (const j of p.j) {
      if (j.time !== t || j.gol || j.expulso || !p.solto(j)) continue;
      const atras = p.uDe(t, j.x) > p.uDe(t, p.bola.x) ? 4 : 0;
      const d = p.dist(j, p.bola) + atras;
      if (d < md) { md = d; m = j.i; }
    }
    p.aperta[t] = m;
    if (com === t) continue;
    for (const j of p.j) if (j.time === t) p.marca[j.i] = -1;
    // do mais perigoso pro menos, o defensor livre mais perto
    const perigo = p.j.filter(o => o.time !== t && !o.gol && !o.expulso && o.i !== p.dono).sort((a, b) => p.uDe(t, a.x) - p.uDe(t, b.x));
    for (const o of perigo) {
      let d = -1, dd = p.campo.L * 0.3;
      for (const j of p.j) {
        if (j.time !== t || j.gol || j.expulso || j.i === m || p.marca[j.i] !== -1) continue;
        const q = p.dist(j, o);
        if (q < dd) { dd = q; d = j.i; }
      }
      if (d >= 0) p.marca[d] = o.i;
    }
  }
}

/** Bola solta: vai quem chega primeiro em cada time (e quem o passe procura). */
function correrNaBola(p: Partida, j: Jog): boolean {
  if (p.impedidos.has(j.i)) return false;
  const eu = p.chegada[j.i] ?? 99, para = p.passe?.para;
  if (para !== j.i) {
    if (p.passe && p.passe.time === j.time && para !== undefined && !p.impedidos.has(para)) return false;
    for (const o of p.j) if (o.time === j.time && !o.gol && !o.expulso && o.i !== j.i && (p.chegada[o.i] ?? 99) < eu) return false;
  }
  const q = p.preve[Math.min(p.preve.length - 1, Math.round(eu * 10))]!;
  irPara(j, q.x, q.y, true, 0.3);
  return true;
}

function atacar(p: Partida, j: Jog) {
  const c = p.campo, s = p.ataque[j.time], b = p.bola;
  const teto = p.cfg.impedimento && p.dono >= 0 ? linha(p, j.time) - 0.01 : 0.95;
  if (j.corrida) {
    const u = Math.min(p.uDe(j.time, j.corrida.x), Math.max(teto + 0.025, 0.5));
    irPara(j, p.xDe(j.time, u), j.corrida.y, true, 0.8);
    return;
  }
  const l = lugar(p, j, true), d = p.dist(j, b);
  // de vez em quando alguém da frente se projeta nas costas da defesa
  if (j.u > 0.4 && p.dono >= 0 && p.r() < H * 0.28) {
    j.corrida = { x: limitar(j.x + s * (9 + p.r() * 9), 3, c.L - 3), y: limitar(j.y + (p.r() - 0.5) * 10, 3, c.P - 3), t: 1.7 };
  }
  // cruzamento a caminho: gente na área
  if (p.uDe(j.time, b.x) > 0.74 && Math.abs(b.y - c.P / 2) > c.areaY * 0.4 && j.u > 0.42) {
    const gx = p.golDele(j.time);
    irPara(j, gx - s * (c.peqX + (j.i % 3) * 2.6), c.P / 2 + ((j.i * 7) % 5 - 2) * c.golL * 0.22, true, 0.8);
    return;
  }
  // perto de quem conduz: procura um ponto sem marcação
  if (p.dono >= 0 && d < c.L * 0.22) {
    if (!j.apoio || (j.apoio.t -= H) <= 0) {
      let m = l, mn = -1e9;
      for (let i = 0; i < 6; i++) {
        const x = limitar(l.x + (p.r() - 0.4) * c.L * 0.15 * s, 2, c.L - 2), y = limitar(l.y + (p.r() - 0.5) * c.L * 0.17, 2, c.P - 2);
        if (p.uDe(j.time, x) > teto) continue;
        const db = Math.hypot(x - b.x, y - b.y);
        const nota = Math.min(4, livreEntre(p, j.time, b.x, b.y, x, y)) * 1.2 + Math.min(8, p.rival({ x, y, time: j.time }).d) - Math.abs(db - c.L * 0.14) * 0.25 + p.uDe(j.time, x) * 5;
        if (nota > mn) { mn = nota; m = { x, y }; }
      }
      j.apoio = { x: m.x, y: m.y, t: 0.5 + p.r() * 0.5 };
    }
    irPara(j, j.apoio.x, j.apoio.y, p.dist(j, j.apoio) > 5, 1);
    return;
  }
  irPara(j, l.x, l.y, p.dist(j, l) > 7, 1.2);
}

function defender(p: Partida, j: Jog, com: Time | -1) {
  const b = p.bola, c = p.campo, gx = p.meuGol(j.time), s = p.ataque[j.time], n = ajuste(p, j.time);
  const dono = p.dono >= 0 ? p.j[p.dono]! : null;
  if (p.aperta[j.time] === j.i && dono && com !== j.time) {
    if (p.maos) { const l = lugar(p, j, false); irPara(j, l.x, l.y, false); return; }
    const d = p.dist(j, b), dg = Math.hypot(gx - dono.x, c.P / 2 - dono.y) || 1;
    // entre a bola e o gol, e em cima quando dá
    const k = d < 3.5 ? 0.3 : 1.4;
    irPara(j, b.x + dono.vx * 0.18 + ((gx - dono.x) / dg) * k, b.y + dono.vy * 0.18 + ((c.P / 2 - dono.y) / dg) * k, d > 3, 0.2);
    if (d < 1.8 && p.solto(j) && p.r() < H * 1.5 * n.bote) p.darBote(j);
    else if (d > 1.6 && d < 3.4 && p.solto(j) && p.uDe(j.time, b.x) < 0.6 && !p.naArea(j.time, b.x, b.y) && !j.amarelo && p.r() < H * 0.5 * (j.at.for / 65) * n.bote) p.darCarrinho(j);
    return;
  }
  const l = lugar(p, j, false), m = p.marca[j.i] ?? -1;
  if (m >= 0) {
    const o = p.j[m]!, d = Math.hypot(gx - o.x, c.P / 2 - o.y) || 1, perigo = limitar(1.15 - p.uDe(j.time, o.x) * 1.3, 0.1, 0.9);
    // longe do próprio gol, marca de longe; dentro da área, em cima
    const longe = limitar(2 + (d - c.areaX) * 0.09, 2, 5.5);
    const x = o.x + ((gx - o.x) / d) * longe, y = o.y + ((c.P / 2 - o.y) / d) * longe;
    const tx = l.x + (x - l.x) * perigo, ty = l.y + (y - l.y) * perigo;
    irPara(j, tx, ty, Math.hypot(tx - j.x, ty - j.y) > 4, 0.7);
    return;
  }
  // sobra: fecha o meio, atrás da bola
  const x = s > 0 ? Math.min(l.x, Math.max(c.areaX * 0.6, b.x - 4)) : Math.max(l.x, Math.min(c.L - c.areaX * 0.6, b.x + 4));
  irPara(j, x, l.y, Math.abs(x - j.x) > 6, 1);
}

/** Quem está com a bola: chuta, passa, dribla ou leva. */
function conduzir(p: Partida, j: Jog) {
  const c = p.campo, b = p.bola, s = p.ataque[j.time], gx = p.golDele(j.time), n = ajuste(p, j.time), r = p.r;
  const cy = c.P / 2, dg = Math.hypot(gx - b.x, cy - b.y), { o: rival, d: dr } = p.rival(j), u = p.uDe(j.time, b.x);
  // direção de condução: pra frente, fugindo de quem está perto
  if (p.k % 8 === j.i % 8 || Math.hypot(j.qx, j.qy) < 0.1) {
    let mn = -1e9, mx: number = s, my = 0;
    // aberto na ponta: desce pela lateral até a altura da área, e só então vira pro gol
    const ponta = Math.abs(b.y - cy) > c.P * 0.2 && u < 0.84, ay = ponta ? cy + Math.sign(b.y - cy) * c.P * 0.4 : cy, da = Math.hypot(gx - b.x, ay - b.y);
    for (let i = -4; i <= 4; i++) {
      const a = i * 0.42, x = Math.cos(a) * s, y = Math.sin(a), px = b.x + x * 5, py = b.y + y * 5;
      if (py < 1 || py > c.P - 1) continue;
      const perto = Math.min(7, p.rival({ x: px, y: py, time: j.time }).d), dd = Math.hypot(gx - px, ay - py);
      const nota = (da - dd) * 0.75 + perto * 0.95 + (Math.abs(j.qx * x + j.qy * y)) * 0.6 - (px < 0.5 || px > c.L - 0.5 ? 6 : 0);
      if (nota > mn) { mn = nota; mx = x; my = y; }
    }
    j.qx = mx; j.qy = my; j.qc = dr > 3.5 || u > 0.6;
  }
  j.pensa -= H;
  if (j.pensa > 0) return;
  j.pensa = (0.14 + r() * 0.16) * n.pensa;

  // chute
  const ang = Math.abs(Math.atan2(c.golL / 2, dg)) * Math.abs((gx - b.x) / (dg || 1)), alcance = c.areaX * 2.1 + j.at.chu * 0.05;
  if (dg < alcance && Math.abs(gx - b.x) > 1.5) {
    const gol = p.j.find(o => o.gol && o.time !== j.time), canto = gol && gol.y > cy ? -1 : 1;
    const ty = cy + canto * c.golL * 0.36, caminho = livreEntre(p, j.time, b.x, b.y, gx - s * 2.5, ty);
    const q = ang * 1.5 + (caminho > 0.9 ? 0.2 : -0.12) + (j.at.chu - 65) * 0.003 - (dg > c.areaX * 1.4 ? 0.14 : 0) + (dr < 2 ? 0.05 : 0);
    if (r() < q * (0.46 + c.L * 0.0012)) {
      const efeito = caminho < 1 && dg > c.areaX && r() < 0.4;
      const tz = r() < 0.4 ? 0.2 : 0.6 + r() * 2.5;
      if (gol && Math.abs(gol.x - gx) > c.areaX * 0.55 && dg > c.areaX * 0.7 && r() < 0.35) p.chutarEm(j, gx, cy + canto * c.golL * 0.2, 2.2, 15, false, 0.8 * n.erro);
      else p.chutarEm(j, gx, ty, tz, 26 + r() * 11, efeito, n.erro);
      return;
    }
  }
  // passe
  let m: Jog | null = null, mn = -1e9, modo: 'chao' | 'alto' | 'frente' | 'cruza' = 'chao';
  for (const k of p.j) {
    if (k.time !== j.time || k.i === j.i || k.expulso || k.acao === 'caido') continue;
    const d = p.dist(k, b);
    if (d < 4 || d > c.L * 0.55 || (k.gol && u > 0.3)) continue;
    if (p.estaImpedido(k) && r() < 0.9) continue;
    const ku = p.uDe(k.time, k.x), aberto = Math.min(6, p.rival(k).d), livre = livreEntre(p, j.time, b.x, b.y, k.x, k.y);
    const base = (ku - u) * 7 + aberto * 0.42 - Math.abs(d - 12) * 0.05 + (ku > 0.72 ? 0.8 : 0) + (ku > 0.35 && ku < 0.85 && Math.abs(k.y - cy) > c.P * 0.3 ? 0.7 : 0) - (k.gol ? 1.5 : 0) + r() * 0.8;
    const chao = base + Math.min(3, livre) * 0.9 - (livre < 1 ? 3 : 0);
    if (chao > mn) { mn = chao; m = k; modo = 'chao'; }
    if (d > 13 && livre < 1.3 && base + 0.4 > mn) { mn = base + 0.4; m = k; modo = 'alto'; }
    const fx = k.x + s * 8;
    if (k.corrida && ku > 0.45 && fx > 2 && fx < c.L - 2) {
      const f = base + 1.1 + Math.min(3, livreEntre(p, j.time, b.x, b.y, fx, k.y)) * 0.7 - 1;
      if (f > mn) { mn = f; m = k; modo = 'frente'; }
    }
    if (u > 0.74 && Math.abs(b.y - cy) > c.areaY * 0.42 && p.naArea(j.time ? 0 : 1, k.x, k.y)) {
      const f = base + 2.2;
      if (f > mn) { mn = f; m = k; modo = 'cruza'; }
    }
  }
  const aperto = dr < 2.2 ? 2.6 : dr < 3.5 ? 1.2 : 0;
  const leva = 5.1 + (j.at.dri - 65) * 0.012 - aperto + (u > 0.7 ? 0.5 : 0) + r() * 0.9;
  // drible em cima do marcador
  if (rival && dr < 2.9 && j.esperaDrible <= 0 && p.solto(j)) {
    const ro = ((rival.x - j.x) * j.qx + (rival.y - j.y) * j.qy) / dr;
    if (ro > 0.25 && r() < (0.12 + (j.at.dri - 40) * 0.006) * n.drible * (u < 0.25 ? 0.3 : 1)) {
      const e = r();
      if (e < 0.16 && dr > 1.5 && u > 0.35) { p.darChapeu(j, rival.x - j.x, rival.y - j.y); return; }
      if (e < 0.35) p.driblar(j, j.qx, j.qy);
      else { const l = r() < 0.5 ? 1 : -1; p.driblar(j, j.qx * 0.5 - j.qy * l, j.qy * 0.5 + j.qx * l); }
      return;
    }
  }
  if (m && mn > leva) {
    if (modo === 'alto') p.lancar(j, m, false, n.erro);
    else if (modo === 'cruza') p.lancar(j, m, true, n.erro);
    else if (modo === 'frente') p.passar(j, m, 6 + r() * 4, n.erro);
    else {
      p.passar(j, m, 0, n.erro);
      if (r() < 0.3 && u > 0.35) j.corrida = { x: limitar(j.x + s * 12, 3, c.L - 3), y: j.y, t: 1.8 };
    }
    return;
  }
  // sufoco perto do próprio gol: tira de qualquer jeito
  if (u < 0.2 && dr < 2 && r() < 0.35) p.afastar(j, s, b.y > cy ? 0.7 : -0.7, 0.8);
}

/** O computador cobra a bola parada. */
export function cobrar(p: Partida, j: Jog) {
  const c = p.campo, s = p.ataque[j.time], gx = p.golDele(j.time), cy = c.P / 2, n = ajuste(p, j.time), r = p.r, b = p.bola;
  if (p.fase === 'penalti' || p.fase === 'disputa') {
    p.chutarEm(j, gx, cy + (r() < 0.5 ? -1 : 1) * c.golL * (0.22 + r() * 0.18), 0.3 + r() * 2.6, 27 + r() * 8, false, 0.9 * n.erro);
    return;
  }
  if (p.fase === 'meta') { repor(p, j); return; }
  if (p.fase === 'falta' && p.origem !== 'indireta') {
    const d = Math.hypot(gx - b.x, cy - b.y);
    if (d < c.areaX * 2.5) {
      const lado = r() < 0.5 ? -1 : 1;
      p.chutarEm(j, gx, cy + lado * c.golL * 0.36, 2.6, 27, r() < 0.6, 0.8 * n.erro);
      return;
    }
  }
  const alvos = p.j.filter(k => k.time === j.time && k.i !== j.i && !k.expulso && !k.gol);
  if (!alvos.length) { const g = p.j.find(k => k.time === j.time && k.gol && k.i !== j.i); if (g) { if (p.fase === 'lateral') p.arremessar(j, g, false); else p.passar(j, g); } else p.afastar(j, s, 0, 0.3); return; }
  if (p.fase === 'escanteio') {
    const area = alvos.filter(k => p.naArea(j.time ? 0 : 1, k.x, k.y));
    const k = (area.length ? area : alvos)[Math.floor(r() * (area.length || alvos.length))]!;
    if (r() < 0.8) p.lancar(j, k, true, n.erro); else p.passar(j, alvos.reduce((a, o) => (p.dist(o, b) < p.dist(a, b) ? o : a)));
    return;
  }
  let m = alvos[0]!, mn = -1e9;
  for (const k of alvos) {
    const d = p.dist(k, b);
    if (p.fase === 'lateral' && d > 20) continue;
    const nota = Math.min(4, p.rival(k).d) + Math.min(3, livreEntre(p, j.time, b.x, b.y, k.x, k.y)) + p.uDe(j.time, k.x) * 3 - Math.abs(d - 11) * 0.12 + r();
    if (nota > mn) { mn = nota; m = k; }
  }
  if (p.fase === 'lateral') p.arremessar(j, m, p.dist(m, b) > 12); else p.passar(j, m, 0, n.erro);
}
