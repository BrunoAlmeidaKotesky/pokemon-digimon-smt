// As regras: saída de bola, lateral, tiro de meta, escanteio, impedimento, falta, vantagem, cartões, barreira, pênalti,
// acréscimo, intervalo com troca de lado e decisão por pênaltis.
import { ALTURA, type Fase, type Time } from './tipos';
import { H, RAIO } from './bola';
import { cobrar, lugar } from './ia';
import type { Jog, Partida } from './partida';
import { trocarPara } from './pessoas';
import { limitar } from './sorte';

/** segundos que uma pessoa tem pra cobrar antes do computador cobrar por ela */
export const ESPERA_COBRANCA = 9;
const outro = (t: Time): Time => (t ? 0 : 1);

// ---------- impedimento ----------
export function impedidosAgora(p: Partida, de: Jog): Set<number> {
  const out = new Set<number>();
  if (!p.cfg.impedimento) return out;
  const t = de.time, b = p.uDe(t, p.bola.x);
  let a = -1, c = -1;
  for (const o of p.j) {
    if (o.time === t || o.expulso) continue;
    const u = p.uDe(t, o.x);
    if (u > a) { c = a; a = u; } else if (u > c) c = u;
  }
  const folga = 0.25 / p.campo.L;
  for (const k of p.j) {
    if (k.time !== t || k.i === de.i || k.expulso) continue;
    const u = p.uDe(t, k.x);
    if (u > 0.5 && u > b + folga && u > c + folga) out.add(k.i);
  }
  return out;
}

// ---------- faltas e cartões ----------
/** `gravidade` de 0 a 1; `comBola`: derrubou quem estava com ela. */
export function aplicarFalta(p: Partida, faz: Jog, sofre: Jog, gravidade: number, comBola: boolean) {
  if (comBola && p.dono === sofre.i) { p.dono = -1; p.bola.vx *= 0.5; p.bola.vy *= 0.5; }
  if (!p.cfg.faltas || p.fase !== 'jogo') return;
  p.numeros.faltas[faz.time]++;
  const u = p.uDe(sofre.time, sofre.x);
  // última chance: ninguém mais entre quem sofreu e o gol
  const ultima = comBola && u > 0.72 && !p.j.some(o => o.time === faz.time && !o.gol && !o.expulso && o.i !== faz.i && p.uDe(sofre.time, o.x) > u);
  const sorte = p.r();
  const cartao = ultima ? (sorte < 0.2 ? 2 : 1) : sorte < 0.03 * gravidade ? 2 : sorte < gravidade * 0.36 ? 1 : 0;
  const v = { sofre: sofre.i, faz: faz.i, x: sofre.x, y: sofre.y, t: 1.2, cartao } as const;
  const perto = p.j.some(o => o.time === sofre.time && o.i !== sofre.i && !o.expulso && o.acao === 'livre' && p.dist(o, p.bola) < 5);
  if (p.naArea(faz.time, sofre.x, sofre.y) || !perto) marcarFalta(p, { ...v }); else p.vantagem = { ...v };
}
function cartao(p: Partida, v: NonNullable<Partida['vantagem']>) {
  const j = p.j[v.faz]!;
  if (!v.cartao) return;
  const linha = p.j.filter(o => o.time === j.time && !o.gol && !o.expulso).length;
  j.amarelos++;
  j.amarelo = true;
  // o goleiro e o último de linha ficam: sem eles não tem jogo
  if ((v.cartao === 2 || j.amarelos >= 2) && !j.gol && linha > 1) {
    p.numeros.vermelhos[j.time]++;
    p.lance('vermelho', j.i, v.sofre);
    j.expulso = true; j.vx = 0; j.vy = 0;
    for (const h of p.pessoas) if (h.sel === j.i) trocarPara(h, p.livrePra(h));
  } else { p.numeros.amarelos[j.time]++; p.lance('amarelo', j.i, v.sofre); }
}
function marcarFalta(p: Partida, v: NonNullable<Partida['vantagem']>) {
  const faz = p.j[v.faz]!, sofre = p.j[v.sofre]!;
  p.vantagem = null;
  const penal = p.naArea(faz.time, v.x, v.y);
  p.lance('falta', faz.i, sofre.i);
  cartao(p, v);
  if (penal) { p.lance('penalti', sofre.i, faz.i); parar(p, 'penalti', sofre.time, p.golDele(sofre.time) - p.ataque[sofre.time] * p.campo.penalti, p.campo.P / 2); } else parar(p, 'falta', sofre.time, v.x, v.y);
}

// ---------- bola fora ----------
/** Confere se a bola saiu (ou entrou). `impedido`: quem tocou estando impedido. */
export function saiu(p: Partida, x: number, y: number, impedido?: Jog) {
  const c = p.campo, b = p.bola;
  if (p.fase === 'disputa') {
    if (x < c.L + RAIO && Math.abs(y - c.P / 2) < c.P) return;
    registrar(p, Math.abs(y - c.P / 2) < c.golL / 2 && b.z < c.golA);
    return;
  }
  if (impedido) {
    p.numeros.impedimentos[impedido.time]++;
    p.lance('impedimento', impedido.i);
    parar(p, 'falta', outro(impedido.time), limitar(impedido.x, 1, c.L - 1), limitar(impedido.y, 1, c.P - 1));
    p.origem = 'indireta';
    return;
  }
  const ult = p.ultimo >= 0 ? p.j[p.ultimo]! : p.j[0]!;
  if (x < -RAIO || x > c.L + RAIO) {
    const gx = x < 0 ? 0 : c.L, defende: Time = p.meuGol(0) === gx ? 0 : 1;
    if (Math.abs(y - c.P / 2) < c.golL / 2 && b.z < c.golA) {
      // direto do lateral ou de tiro livre indireto não vale
      const direto = p.semToque === ult.i && (p.origem === 'lateral' || p.origem === 'indireta');
      if (!direto) { gol(p, outro(defende)); return; }
    }
    if (ult.time === defende) {
      p.numeros.escanteios[outro(defende)]++;
      p.lance('escanteio', ult.i, -1, outro(defende));
      parar(p, 'escanteio', outro(defende), gx ? c.L - 0.5 : 0.5, y > c.P / 2 ? c.P - 0.5 : 0.5);
    } else {
      p.lance('meta', ult.i, -1, defende);
      parar(p, 'meta', defende, gx ? c.L - c.peqX : c.peqX, c.P / 2 + Math.sign(y - c.P / 2 || 1) * c.peqY * 0.35);
    }
    return;
  }
  if (y < -RAIO || y > c.P + RAIO) {
    p.lance('lateral', ult.i, -1, outro(ult.time));
    parar(p, 'lateral', outro(ult.time), limitar(x, 1.5, c.L - 1.5), y < 0 ? 0 : c.P);
  }
}
function gol(p: Partida, t: Time) {
  const ult = p.j[p.ultimo]!, ch = p.chute;
  const autor = ch && ch.time === t ? p.j[ch.de]! : ult, contra = autor.time !== t;
  p.placar[t]++;
  if (!contra) {
    if (!ch) p.numeros.chutes[t]++;
    p.numeros.noGol[t]++;
  }
  const a = p.ultimoPasse, passe = !contra && a && a.para === autor.i && p.k - a.k < 600 ? a.de : -1;
  p.gols.push({ j: autor.i, time: t, minuto: p.minuto(), contra, passe });
  p.lance(contra ? 'golcontra' : 'gol', autor.i, passe, t);
  p.fase = 'gol'; p.tf = 0; p.dono = -1; p.passe = null; p.vantagem = null; p.timeParada = outro(t); p.cobrador = -1; p.pronto = false;
  for (const j of p.j) {
    if (j.expulso) continue;
    if (j.time === t && !j.gol && p.dist(j, autor) < 30) { p.agir(j, 'comemora', 3.6); const q = p.dist(j, autor) || 1; if (j !== autor && q > 4) { j.qx = (autor.x - j.x) / q; j.qy = (autor.y - j.y) / q; } } else if (j.time !== t) p.agir(j, 'lamenta', 3);
  }
}

// ---------- bola parada ----------
export function parar(p: Partida, fase: Fase, time: Time, x: number, y: number) {
  p.fase = fase; p.tf = 0; p.timeParada = time; p.px = x; p.py = y;
  p.dono = -1; p.maos = false; p.passe = null; p.chute = null; p.vantagem = null; p.impedidos.clear(); p.pronto = false; p.semToque = -1;
  p.origem = fase;
  for (const j of p.j) { if (j.acao === 'segura') p.agir(j, 'livre', 0); j.corrida = null; j.apoio = null; j.bloq = 0; j.protegido = 0; }
  for (const h of p.pessoas) { h.ordem = null; h.botao = 0; h.carga = 0; }
  p.cobrador = escolherCobrador(p, fase, time, x, y);
  const k = p.cobrador;
  if (k >= 0 && !p.pessoas.some(h => h.sel === k)) {
    // a pessoa mais perto do lance cobra
    const hs = p.pessoas.filter(h => h.time === time && !h.fora).sort((a, b) => dSel(p, a.sel, x, y) - dSel(p, b.sel, x, y));
    if (hs[0]) trocarPara(hs[0], k);
  }
  p.alvos = montar(p);
}
const dSel = (p: Partida, i: number, x: number, y: number) => { const j = p.j[i]; return j ? Math.hypot(j.x - x, j.y - y) : 1e6; };

function escolherCobrador(p: Partida, fase: Fase, time: Time, x: number, y: number): number {
  const linha = p.j.filter(j => j.time === time && !j.gol && !j.expulso), gol = p.j.find(j => j.time === time && j.gol)!;
  if (fase === 'meta' || !linha.length) return gol.i;
  const melhor = (f: (j: Jog) => number) => linha.reduce((a, b) => (f(b) > f(a) ? b : a)).i;
  const perto = (j: Jog) => -Math.hypot(j.x - x, j.y - y);
  if (fase === 'penalti') return melhor(j => j.at.chu);
  if (fase === 'escanteio') return melhor(j => j.at.pas + perto(j) * 0.5);
  if (fase === 'saida') return melhor(j => j.u);
  if (fase === 'falta' && Math.hypot(p.golDele(time) - x, p.campo.P / 2 - y) < p.campo.areaX * 2.5) return melhor(j => j.at.chu + perto(j) * 0.6);
  return melhor(perto);
}

/** Onde cada um fica na bola parada. */
function montar(p: Partida): { x: number; y: number }[] {
  const c = p.campo, t = p.timeParada, s = p.ataque[t], gx = p.golDele(t), cy = c.P / 2, f = p.fase;
  const guarda = { x: p.bola.x, y: p.bola.y };
  p.bola.x = p.px; p.bola.y = p.py;
  const out = p.j.map(j => {
    if (f === 'saida') return p.casa(j);
    if (j.gol) { const g = p.meuGol(j.time), k = Math.min(c.areaX * 0.6, Math.abs(p.px - g) * 0.12 + 0.7); return { x: g + p.ataque[j.time] * k, y: cy + (p.py - cy) * 0.12 }; }
    return lugar(p, j, j.time === t);
  });
  p.bola.x = guarda.x; p.bola.y = guarda.y;
  const dele = p.j.filter(j => j.time !== t && !j.gol && !j.expulso), meus = p.j.filter(j => j.time === t && !j.gol && !j.expulso && j.i !== p.cobrador);
  const porPerto = (l: Jog[], x: number, y: number) => [...l].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  if (f === 'saida') {
    const k = meus.sort((a, b) => b.u - a.u)[0];
    if (k) out[k.i] = { x: p.px - s * 2.5, y: p.py + 3.5 };
  } else if (f === 'lateral') {
    const dentro = p.py > cy ? -1 : 1, ops = [[7 * s, 5], [-5 * s, 7], [13 * s, 9]] as const;
    porPerto(meus, p.px, p.py).slice(0, 3).forEach((j, i) => { const o = ops[i]!; out[j.i] = { x: limitar(p.px + o[0], 2, c.L - 2), y: p.py + dentro * o[1] }; });
    porPerto(dele, p.px, p.py).slice(0, 2).forEach((j, i) => { const o = ops[i]!; out[j.i] = { x: limitar(p.px + o[0] + s * 2, 2, c.L - 2), y: p.py + dentro * (o[1] + 1.5) }; });
  } else if (f === 'escanteio') {
    const vagas = [[c.peqX + 1, -0.3], [c.peqX + 2.5, 0.25], [c.penalti, 0], [c.peqX, 0.6], [c.penalti + 2, -0.5], [c.areaX + 2, 0.2]] as const;
    const sobem = [...meus].sort((a, b) => b.u - a.u), n = Math.max(1, Math.ceil(meus.length * 0.7));
    sobem.slice(0, n).forEach((j, i) => { const v = vagas[i % vagas.length]!; out[j.i] = { x: gx - s * v[0], y: cy + v[1] * c.golL }; });
    const marcam = [...dele].sort((a, b) => a.u - b.u).slice(0, Math.max(1, dele.length - 1));
    marcam.forEach((j, i) => { const v = vagas[i % vagas.length]!; out[j.i] = { x: gx - s * (v[0] - 1.6), y: cy + v[1] * c.golL * 0.9 }; });
  } else if (f === 'meta') {
    for (const j of dele) { const a = out[j.i]!; if (Math.abs(a.x - p.meuGol(t)) < c.areaX + 2) a.x = p.meuGol(t) + s * (c.areaX + 2); }
  } else if (f === 'falta') {
    const d = Math.hypot(gx - p.px, cy - p.py);
    if (d < c.areaX * 2.7 && dele.length > 1 && p.origem !== 'indireta') {
      const n = Math.min(dele.length - 1, d < c.areaX * 1.8 ? 4 : 2), ux = (gx - p.px) / d, uy = (cy - p.py) / d, r = Math.min(c.raio, d - 1.5);
      porPerto(dele, p.px + ux * r, p.py + uy * r).slice(0, n).forEach((j, i) => { const k = (i - (n - 1) / 2) * 1.5; out[j.i] = { x: p.px + ux * r - uy * k, y: p.py + uy * r + ux * k }; });
      [...meus].sort((a, b) => b.u - a.u).slice(0, 3).forEach((j, i) => { out[j.i] = { x: gx - s * (c.peqX + 3 + i), y: cy + (i - 1) * c.golL * 0.7 }; });
    }
  } else if (f === 'penalti') {
    const fora = gx - s * (c.areaX + 2.5);
    [...meus, ...dele].forEach((j, i) => { out[j.i] = { x: fora - s * (i % 3) * 1.8, y: cy + (i % 2 ? 1 : -1) * (2.5 + Math.floor(i / 2) * 2.4) }; });
    const g = p.j.find(j => j.time !== t && j.gol)!;
    out[g.i] = { x: gx - s * 0.4, y: cy };
  }
  if (p.cobrador >= 0) out[p.cobrador] = lugarCobrador(p);
  // quem marca guarda a distância
  const r = f === 'lateral' ? 2.5 : c.raio;
  for (const j of p.j) {
    if (j.time === t || f === 'penalti') continue;
    const a = out[j.i]!, dx = a.x - p.px, dy = a.y - p.py, q = Math.hypot(dx, dy);
    if (q < r && !(j.gol)) { const k = q > 0.1 ? r / q : 0; a.x = k ? p.px + dx * k : p.px + s * r; a.y = k ? p.py + dy * k : p.py; }
  }
  return out;
}
function lugarCobrador(p: Partida) {
  const c = p.campo, s = p.ataque[p.timeParada], gx = p.golDele(p.timeParada), cy = c.P / 2;
  if (p.fase === 'lateral') return { x: p.px, y: p.py > cy ? c.P + 0.7 : -0.7 };
  if (p.fase === 'escanteio') return { x: p.px + (p.px > c.L / 2 ? 1 : -1), y: p.py + (p.py > cy ? 1 : -1) };
  const d = Math.hypot(gx - p.px, cy - p.py) || 1, k = p.fase === 'penalti' || p.fase === 'disputa' ? 2 : 1.3;
  return p.fase === 'saida' ? { x: p.px - s * 1.2, y: p.py } : { x: p.px - ((gx - p.px) / d) * k, y: p.py - ((cy - p.py) / d) * k };
}

/** A bola voltou a rolar pelo pé (ou pela mão) de j. */
export function retomar(p: Partida, j: Jog) {
  p.semToque = j.i;
  p.cobrador = -1; p.pronto = false;
  if (p.fase === 'disputa') { p.disputa!.sub = 'chute'; p.disputa!.t = 0; return; }
  p.cobrancaSemImpedimento = p.fase === 'lateral' || p.fase === 'meta' || p.fase === 'escanteio';
  p.fase = 'jogo'; p.tf = 0;
}

// ---------- relógio ----------
export function passoRegras(p: Partida, inicio = false) {
  const c = p.campo;
  if (inicio) { parar(p, 'saida', p.saiuPrimeiro, c.L / 2, c.P / 2); colocarBola(p); p.lance('inicio', -1); return; }
  if (p.fase === 'jogo') {
    p.relogio += H;
    const v = p.vantagem;
    if (v) {
      v.t -= H;
      const com = p.timeComBola(), t = p.j[v.sofre]!.time;
      if (p.dono >= 0 && com !== t) marcarFalta(p, v);
      else if (v.t <= 0) {
        if (com === t) { p.vantagem = null; p.lance('vantagem', v.sofre, v.faz); cartao(p, v); } else marcarFalta(p, v);
      }
    }
    fimDoTempo(p);
    return;
  }
  if (p.fase === 'gol') { p.parado += H; if (p.tf > 3.8) { if (!fimDoTempo(p)) parar(p, 'saida', p.timeParada, c.L / 2, c.P / 2); } return; }
  if (p.fase === 'intervalo') {
    if (p.tf < 4.5) return;
    p.tempo = 2; p.relogio = 0; p.parado = 0; p.acrescimo = -1;
    p.ataque = [p.ataque[1], p.ataque[0]];
    for (const j of p.j) { j.v = 1 - j.v; j.folego = Math.min(1, j.folego + 0.5); const q = p.casa(j); j.x = q.x; j.y = q.y; j.vx = 0; j.vy = 0; }
    parar(p, 'saida', outro(p.saiuPrimeiro), c.L / 2, c.P / 2);
    return;
  }
  if (p.fase === 'disputa') { passoDisputa(p); return; }
  // bola parada
  p.parado += H;
  if (p.fase !== 'saida') p.relogio += H;
  if (p.fase !== 'penalti' && fimDoTempo(p)) return;
  esperarCobranca(p);
}
function colocarBola(p: Partida) { const b = p.bola; b.x = p.px; b.y = p.py; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0; b.giro = 0; }

/** Leva todo mundo pro lugar e, com tudo pronto, espera a cobrança. Devolve se já pode cobrar. */
function esperarCobranca(p: Partida) {
  const j = p.j[p.cobrador];
  if (!j) return;
  if (p.tf >= 0.5) colocarBola(p);
  const a = p.alvos[j.i]!;
  if (!p.pronto) {
    const minimo = p.fase === 'saida' ? 1.4 : p.fase === 'lateral' || p.fase === 'meta' ? 0.9 : 1.6;
    if (p.tf < minimo || (Math.hypot(j.x - a.x, j.y - a.y) > 0.7 && p.tf < 3)) return;
    p.pronto = true;
    j.x = a.x; j.y = a.y; j.vx = 0; j.vy = 0;
    p.tf = Math.max(p.tf, minimo);
    j.pensa = 0.5 + p.r() * 0.7;
    if (p.fase === 'lateral') p.agir(j, 'lateral', 99);
  }
  const h = p.pessoaDe(j.i), s = p.ataque[j.time];
  if (p.fase === 'lateral') { p.bola.x = j.x; p.bola.y = j.y; p.bola.z = ALTURA + 0.2; }
  if (h && Math.hypot(h.x, h.y) > 0.25) j.ang = Math.atan2(h.y, h.x);
  else if (p.fase === 'lateral') j.ang = Math.atan2(p.py > p.campo.P / 2 ? -1 : 1, s * 0.5);
  else j.ang = Math.atan2(p.campo.P / 2 - p.py, p.fase === 'saida' ? 0.01 * s : p.golDele(j.time) - p.px);
  // adversário perto demais é empurrado pra fora
  const r = p.fase === 'lateral' ? 2.5 : p.fase === 'penalti' || p.fase === 'disputa' ? 0 : p.campo.raio;
  for (const o of p.j) {
    if (o.expulso || o.i === j.i) continue;
    if (p.fase === 'penalti' && !(o.gol && o.time !== j.time)) { const x = p.golDele(j.time) - s * (p.campo.areaX + 1); if ((x - o.x) * s < 0) o.x = x; continue; }
    if (p.fase === 'saida' && p.uDe(o.time, o.x) > 0.5) o.x = p.campo.L / 2;
    if (o.time === j.time || o.gol) continue;
    const dx = o.x - p.px, dy = o.y - p.py, d = Math.hypot(dx, dy);
    if (d < r && d > 0.01) { o.x = p.px + (dx / d) * r; o.y = p.py + (dy / d) * r; }
  }
  j.pensa -= H;
  if (h ? j.pensa < -ESPERA_COBRANCA && !h.botao : j.pensa <= 0) cobrar(p, j);
}

function fimDoTempo(p: Partida): boolean {
  const d = p.cfg.duracao;
  if (p.relogio < d) return false;
  if (p.acrescimo < 0) p.acrescimo = limitar(p.parado * 0.12, 1, d * 0.07);
  const passou = p.relogio - d - p.acrescimo;
  if (passou < 0 || p.vantagem) return false;
  // o juiz deixa o ataque terminar
  if (p.fase === 'jogo' && passou < 5) {
    const t = p.timeComBola();
    if (p.chute || (t >= 0 && p.uDe(t as Time, p.bola.x) > 0.66)) return false;
  }
  p.dono = -1; p.maos = false; p.passe = null; p.cobrador = -1; p.pronto = false; p.alvos = [];
  for (const h of p.pessoas) { h.ordem = null; h.botao = 0; h.carga = 0; }
  p.tf = 0;
  if (p.tempo === 1) { p.fase = 'intervalo'; p.lance('intervalo', -1); } else if (p.placar[0] === p.placar[1] && p.cfg.empate === 'penaltis') {
    p.disputa = { cob: [[], []], vez: p.r() < 0.5 ? 0 : 1, sub: 'prepara', t: 0 };
    prepararPenal(p);
  } else { p.fase = 'fim'; p.lance('fim', -1); }
  return true;
}

// ---------- decisão por pênaltis ----------
function prepararPenal(p: Partida) {
  const d = p.disputa!, c = p.campo, t = d.vez;
  p.fase = 'disputa'; p.tf = 0; d.sub = 'prepara'; d.t = 0; p.pronto = false; p.chute = null; p.passe = null; p.semToque = -1; p.dono = -1; p.maos = false;
  p.ataque = t === 0 ? [1, -1] : [-1, 1];
  p.timeParada = t; p.px = c.L - c.penalti; p.py = c.P / 2;
  const fila = [...p.j.filter(j => j.time === t && !j.gol && !j.expulso), p.j.find(j => j.time === t && j.gol)!];
  p.cobrador = fila[d.cob[t].length % fila.length]!.i;
  for (const j of p.j) if (j.acao === 'segura' || j.acao === 'salto') p.agir(j, 'livre', 0);
  const hs = p.pessoas.filter(h => h.time === t && !h.fora);
  if (hs.length && !hs.some(h => h.sel === p.cobrador)) trocarPara(hs[d.cob[t].length % hs.length]!, p.cobrador);
  p.alvos = p.j.map((j, i) => {
    if (j.i === p.cobrador) return lugarCobrador(p);
    if (j.gol) return j.time !== t ? { x: c.L - 0.4, y: c.P / 2 } : { x: c.L - c.areaX, y: c.P / 2 + c.areaY / 2 + 3 };
    return { x: c.L / 2 + (j.time ? 4 : -4), y: c.P * 0.2 + (i % 11) * c.P * 0.06 };
  });
}
function passoDisputa(p: Partida) {
  const d = p.disputa!;
  d.t += H;
  if (d.sub === 'prepara') { esperarCobranca(p); return; }
  if (d.sub === 'chute') {
    const b = p.bola;
    if (d.t > 2.4 || b.vx < -0.5 || Math.hypot(b.vx, b.vy) < 1) registrar(p, false);
    return;
  }
  if (d.t < 1.7) return;
  const [a, b] = d.cob, fa = a.filter(Boolean).length, fb = b.filter(Boolean).length;
  const ra = Math.max(0, 5 - a.length), rb = Math.max(0, 5 - b.length);
  const acabou = a.length >= 5 && b.length >= 5 ? a.length === b.length && fa !== fb : fa > fb + rb || fb > fa + ra;
  if (acabou) { p.fase = 'fim'; p.tf = 0; p.cobrador = -1; p.lance('fim', -1); return; }
  d.vez = outro(d.vez);
  prepararPenal(p);
}
function registrar(p: Partida, fez: boolean) {
  const d = p.disputa!;
  if (d.sub !== 'chute') return;
  d.cob[d.vez].push(fez);
  d.sub = 'pronto'; d.t = 0;
  p.chute = null;
  p.lance(fez ? 'gol' : 'perdeu', p.ultimo >= 0 && p.j[p.ultimo]!.time === d.vez ? p.ultimo : p.semToque, -1, d.vez);
}
/** Quem ganhou, contando os pênaltis; null = empate. */
export function vencedor(p: Pick<Partida, 'placar' | 'disputa'>): Time | null {
  const [a, b] = p.placar;
  if (a !== b) return a > b ? 0 : 1;
  if (!p.disputa) return null;
  const x = p.disputa.cob[0].filter(Boolean).length, y = p.disputa.cob[1].filter(Boolean).length;
  return x === y ? null : x > y ? 0 : 1;
}
