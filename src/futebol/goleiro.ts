// O goleiro: fecha o ângulo, sai quando precisa, pula no chute e repõe a bola.
import { G, H, RAIO } from './bola';
import { ajuste, irPara, livreEntre } from './ia';
import type { Jog, Partida } from './partida';
import { limitar } from './sorte';

export function moverGoleiros(p: Partida) {
  for (const j of p.j) {
    if (!j.gol || j.expulso) continue;
    const h = p.pessoaDe(j.i);
    if (p.fase === 'jogo' && p.dono === j.i) {
      j.pensa -= H;
      // gente no controle tem 6 segundos pra repor; o computador, menos
      if (!h) { irPara(j, p.meuGol(j.time) + p.ataque[j.time] * p.campo.areaX * 0.7, p.campo.P / 2, false); if (j.ta > 1 || !p.maos) repor(p, j); } else if (p.maos) {
        const c = p.campo, gx = p.meuGol(j.time);
        if ((gx ? j.x < gx - c.areaX + 1.2 : j.x > c.areaX - 1.2) && j.qx * p.ataque[j.time] > 0) j.qx = 0;
        if (Math.abs(j.y - c.P / 2) > c.areaY / 2 - 1.2 && j.qy * (j.y - c.P / 2) > 0) j.qy = 0;
        if (j.ta > 6) repor(p, j);
      }
      continue;
    }
    if (p.fase !== 'jogo' || (h && Math.hypot(h.x, h.y) > 0)) continue;
    posicionar(p, j);
  }
}

function posicionar(p: Partida, j: Jog) {
  const c = p.campo, b = p.bola, gx = p.meuGol(j.time), s = p.ataque[j.time], cy = c.P / 2;
  const d = Math.hypot(b.x - gx, b.y - cy) || 1, dono = p.dono >= 0 ? p.j[p.dono]! : null;
  const perigo = dono && dono.time !== j.time ? dono : null;
  // bola solta perto: vai se chega antes
  if (!dono && !p.chute && d < c.areaX * 2) {
    const meu = p.chegada[j.i] ?? 9;
    let outro = 9;
    for (const o of p.j) if (o.time !== j.time && !o.expulso) outro = Math.min(outro, p.chegada[o.i] ?? 9);
    const q = p.preve[Math.min(p.preve.length - 1, Math.round(meu * 10))]!;
    if (meu < outro - 0.08 && p.naArea(j.time, q.x, q.y) && !(p.passe?.time === j.time && p.passe.para !== j.i)) { irPara(j, q.x, q.y, true, 0.2); return; }
  }
  // cara a cara: sai pra fechar o ângulo
  const sozinho = perigo && d < c.areaX * 1.7 && !p.j.some(o => o.time === j.time && !o.gol && !o.expulso && o.acao !== 'caido' && Math.hypot(o.x - gx, o.y - cy) < d && p.dist(o, perigo) < 5);
  let k = limitar(d * 0.17, 0.9, c.areaX * 0.75);
  if (sozinho) k = Math.min(c.areaX, d * 0.45);
  if (p.sai[j.time] && d < c.L * 0.45) { irPara(j, b.x, b.y, true, 0.2); return; }
  const x = gx + ((b.x - gx) / d) * k, y = cy + ((b.y - cy) / d) * k;
  irPara(j, s > 0 ? Math.max(0.5, x) : Math.min(c.L - 0.5, x), y, d < c.L * 0.4, 0.5);
}

/** Bola na mão (ou no pé): acha um companheiro livre ou manda longe. */
export function repor(p: Partida, j: Jog) {
  let m: Jog | null = null, mn = 0.9;
  for (const k of p.j) {
    if (k.time !== j.time || k.i === j.i || k.expulso || k.acao !== 'livre') continue;
    const d = p.dist(j, k);
    if (d > p.campo.L * 0.5) continue;
    const nota = Math.min(5, livreEntre(p, j.time, p.bola.x, p.bola.y, k.x, k.y)) * 0.5 + Math.min(6, p.rival(k).d) * 0.3 - d * 0.015 + p.r() * 0.6;
    if (nota > mn) { mn = nota; m = k; }
  }
  if (m && mn > 2) { p.bola.z = 0.4; p.passar(j, m); return; }
  let longe: Jog | null = null, mu = -1;
  for (const k of p.j) {
    if (k.time !== j.time || k.gol || k.expulso) continue;
    const u = p.uDe(k.time, k.x) + p.r() * 0.3 - (p.estaImpedido(k) ? 1 : 0);
    if (u > mu) { mu = u; longe = k; }
  }
  if (longe) p.lancar(j, longe, false, 1.2); else p.afastar(j, p.ataque[j.time], 0, 1);
}

/** Chute a caminho do gol: pula e, se alcança, segura ou espalma. Devolve se defendeu. */
export function tentarDefesa(p: Partida, ax: number, ay: number): boolean {
  const b = p.bola, c = p.campo, ch = p.chute;
  if (!ch || p.dono >= 0) return false;
  const j = p.j.find(o => o.gol && o.time !== ch.time);
  if (!j || j.expulso || j.acao === 'caido') return false;
  const gx = p.meuGol(j.time), v = Math.hypot(b.vx, b.vy);
  if ((gx - b.x) * b.vx <= 0 || Math.abs(b.vx) < 3) return false;
  const penal = p.fase === 'disputa' || p.origem === 'penalti';
  const t = (j.x - b.x) / b.vx, tg = (gx - b.x) / b.vx;
  const yg = b.y + b.vy * tg + 0.5 * b.giro * b.vx * tg * tg, zg = b.z + b.vz * tg - 0.5 * G * tg * tg;
  const noGol = Math.abs(yg - c.P / 2) < c.golL / 2 + 1 && zg < c.golA + 1;
  const reage = (penal ? 0.06 : 0.3) - j.at.def * 0.0014 + ajuste(p, j.time).reage;
  if (noGol && t > 0 && ch.t >= reage && j.acao !== 'salto') {
    const y = b.y + b.vy * t + 0.5 * b.giro * b.vx * t * t;
    let dy = y - j.y;
    // no pênalti escolhe um canto: o que a pessoa aponta, ou no palpite
    if (penal) {
      const h = p.pessoas.find(q => q.time === j.time && Math.abs(q.y) > 0.3);
      const lado = h ? Math.sign(h.y) : p.r() < 0.5 ? 1 : -1;
      if (Math.abs(dy) > 1 && lado !== Math.sign(dy)) dy = lado * c.golL * 0.35;
    }
    if (Math.abs(dy) > 0.9 && t < 0.6) {
      const m = (6.4 + j.at.def * 0.05) * ajuste(p, j.time).passo;
      p.agir(j, 'salto', 0.85, Math.sign(dy));
      j.vy = limitar(dy / Math.max(0.12, t), -m, m); j.vx = 0;
    } else if (Math.abs(dy) > 0.15) { j.qy = Math.sign(dy) * Math.min(1, Math.abs(dy)); j.qx = 0; j.qc = true; }
  }
  if (ch.reagiu >= 0) return false;
  // passou por ele neste passo?
  const perto = Math.abs(b.x - j.x) < 0.7 || (ax - j.x) * (b.x - j.x) < 0;
  if (!perto) return false;
  const dy = Math.abs((ay + b.y) / 2 - j.y), salto = j.acao === 'salto', alcance = (salto ? 1.55 : 1.15) + RAIO * 0.5;
  if (dy > alcance || b.z > (salto ? 4 : 3.7)) return false;
  ch.reagiu = 1;
  const pega = limitar(0.97 - Math.max(0, v - 26) * 0.018 - (dy / alcance) * 0.22 + (j.at.def - 65) * 0.004 + ajuste(p, j.time).pega, 0.25, 0.98);
  if (p.r() > pega) { b.vy += (p.r() - 0.5) * 5; b.vx *= 0.8; return false; }
  p.numeros.defesas[j.time]++;
  if (noGol) p.numeros.noGol[ch.time]++;
  p.lance('defesa', j.i, ch.de);
  p.semToque = -1;
  if (p.fase === 'jogo' && v < 22 + j.at.def * 0.1 && dy < alcance * 0.65 && p.naArea(j.time, j.x, j.y)) { p.ganhar(j, true); return true; }
  // espalma pro lado
  const fora = Math.sign(b.y - c.P / 2 || 1);
  const falta = c.golL / 2 + 1.2 - Math.abs(b.y - c.P / 2), fundo = Math.abs(gx - b.x);
  if (falta < 3.2 && p.r() < 0.55) {
    // manda pela linha de fundo, por fora da trave
    b.vy = fora * (10 + p.r() * 4); b.vx = Math.sign(gx - b.x) * Math.min(Math.abs(b.vx), (fundo / Math.max(0.3, falta)) * Math.abs(b.vy) * 0.8);
  } else { b.vx = -Math.sign(b.vx) * (1 + p.r() * 6); b.vy = fora * (6 + p.r() * 8); }
  b.vz = 3 + p.r() * 5; b.giro = 0;
  p.ultimo = j.i; p.passe = null; j.bloq = 0.4;
  if (!salto) p.agir(j, 'soco', 0.4);
  return true;
}
