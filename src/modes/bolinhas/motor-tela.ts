// Liga a física à cena, a cada quadro: a prévia (câmera passeando), a corrida automática (câmera geral) e a pilotada
// (câmera atrás). O React só recebe um resumo poucas vezes por segundo (Painel).
import { Vector3 } from 'three';
import { comandar, Corrida, pilotar, Rastro, vaga, VOLTA_S } from '../../bolinhas/corrida';
import { H, montarMalha, Mundo, PASSOS_S } from '../../bolinhas/fisica';
import { gerarPista, noDe, type No, type Pista } from '../../bolinhas/pista';
import type { Ceu, Corredor, EstadoBolinha, PistaCfg } from '../../bolinhas/tipos';
import { Cena } from './cena';
import { Controles } from './controles';
import { Batidas, rampa } from './efeitos';

export type Camera = 'geral' | 'pista' | 'seguir';
export interface Painel {
  /** ms desde a largada (negativo na contagem) */
  t: number;
  /** índices dos corredores na colocação de agora */
  ordem: number[];
  /** quantos já chegaram (os primeiros de `ordem`) */
  chegaram: number;
  /** pilotada: a minha colocação (0 = primeiro), a velocidade (km/h), quanto falta (m) e um aviso curto */
  eu?: { lugar: number; vel: number; falta: number; aviso: string; assistindo: string };
  /** Empurra-empurra: quantos de pé, se eu sou um deles, a recarga do impulso (0 a 1) e o que avisar */
  empurra?: { vivos: number; jogo: boolean; carga: number; perigo: boolean; caiAgora: boolean; acabou: boolean; venci: boolean; parado: boolean };
}
export interface Entrada {
  tipo: 'previa' | 'auto' | 'pilotada';
  caixa: HTMLElement;
  camada: HTMLElement;
  mapa: HTMLCanvasElement | null;
  pista: PistaCfg;
  ceu: Ceu;
  corredores: readonly Corredor[];
  inicio: number;
  aoPainel: (p: Painel) => void;
  auto?: { semente: number; destaques: readonly string[] };
  pilotada?: {
    eu: string; batem: boolean; cheguei: boolean;
    aoMover: (e: EstadoBolinha) => void; aoChegar: (ms: number) => void;
    lerOutros: () => ReadonlyMap<string, { e: EstadoBolinha; em: number }>;
  };
}
export interface MotorTela {
  camera(c: Camera, seguir?: number): void;
  ceu(c: Ceu, imagem: HTMLImageElement | null): void;
  /** arrasto do dedo, pra desenhar o manche */
  controles: Controles | null;
  encerrar(): void;
}

const CONFETE = ['#ff5a5f', '#ffd34d', '#4fb3ff', '#6fd36b', '#ff9ccf'];
/** quanto a câmera chega perto do alvo por segundo (independe dos quadros por segundo) */
const suave = (dt: number, k: number) => 1 - Math.exp(-dt * k);

export function ligar(en: Entrada): MotorTela {
  const pista = gerarPista(en.pista);
  const cena = new Cena(en.caixa, en.camada, pista, en.corredores, en.ceu);
  const cam = cena.camera, alvo = new Vector3(), olho = new Vector3(), a = new Vector3(), b = new Vector3();
  const minimapa = en.mapa ? new Minimapa(en.mapa, pista) : null;
  let modo: Camera = 'geral', seguido = -1, primeira = true;
  let parar = false, ultimo = performance.now(), painelEm = 0;
  const contagem = () => Date.now() - en.inicio;

  /** Põe a câmera atrás de quem está em `p`, olhando pra frente da pista (`rumo`). */
  function atras(p: Vector3, fx: number, fz: number, dist: number, alto: number, dt: number, rapido: number) {
    a.set(p.x - fx * dist, p.y + alto, p.z - fz * dist);
    b.set(p.x + fx * 3, p.y + 0.6, p.z + fz * 3);
    chegar(dt, rapido, p);
  }
  function chegar(dt: number, rapido: number, foco?: Vector3) {
    if (foco) cena.livrar(foco, a);
    const k = primeira ? 1 : suave(dt, rapido);
    olho.lerp(a, k); alvo.lerp(b, k);
    primeira = false;
    cam.up.set(0, 1, 0);
    cam.position.copy(olho); cam.lookAt(alvo);
  }

  // a pista inteira: olhada de lado (cruzando o lado mais comprido), na menor distância em que cabe tudo
  const meio = new Vector3(), rumoLado = (() => {
    const xs = pista.nos.map(n => n.x), ys = pista.nos.map(n => n.y), zs = pista.nos.map(n => n.z);
    const c = (l: number[]) => (Math.min(...l) + Math.max(...l)) / 2;
    meio.set(c(xs), c(ys), c(zs));
    let xx = 0, zz = 0, xz = 0;
    for (const n of pista.nos) { const x = n.x - meio.x, z = n.z - meio.z; xx += x * x; zz += z * z; xz += x * z; }
    // em pé (celular), o lado comprido fica na vertical da tela
    return Math.atan2(2 * xz, zz - xx) / 2 + (cam.aspect < 1 ? 0 : Math.PI / 2);
  })();
  function pistaToda(t: number, dt: number) {
    const g = rumoLado + 0.14 * Math.sin(t * 0.25), alto = cam.aspect < 1 ? 1.1 : 0.85;
    const olha = new Vector3(Math.sin(g) * Math.cos(alto), Math.sin(alto), Math.cos(g) * Math.cos(alto));
    const dir = new Vector3(0, 1, 0).cross(olha).normalize(), cima = new Vector3().crossVectors(olha, dir);
    const tv = Math.tan((cam.fov * Math.PI) / 360) * 0.86, th = tv * cam.aspect;
    let d = 20;
    for (const n of pista.nos) {
      a.set(n.x, n.y, n.z).sub(meio);
      const p = a.dot(olha);
      d = Math.max(d, p + (Math.abs(a.dot(dir)) + n.meia) / th, p + (Math.abs(a.dot(cima)) + n.meia) / tv);
    }
    a.copy(meio).addScaledVector(olha, d);
    b.copy(meio);
    chegar(dt, 3);
    cena.puxar(0);
  }

  // ---------- prévia ----------
  function previa(): (dt: number, agora: number) => void {
    let s = -12;
    let t = 0;
    return dt => {
      t += dt;
      s += dt * 15;
      if (s > pista.chegada + 14) s = -12;
      const i = pista.nos.findIndex(n => n.s >= s), n = noDe(pista, i < 0 ? pista.nos.length - 1 : i), f = noDe(pista, (i < 0 ? pista.nos.length : i) + 9);
      a.set(n.x - n.fx * 8, n.y + 9, n.z - n.fz * 8);
      b.set(f.x, f.y, f.z);
      if (s < -11) primeira = true;
      if (modo === 'pista') pistaToda(t, dt); else chegar(dt, 2.6);
      cena.moverObstaculos(t);
      cena.desenhar(dt, a.set(f.x, f.y, f.z), 45);
      minimapa?.desenhar([], []);
    };
  }

  // ---------- automática ----------
  function auto(): (dt: number, agora: number) => void {
    const d = en.auto!;
    const c = new Corrida(pista, d.semente, en.corredores.length), m = c.mundo;
    const fixos = new Set(d.destaques.map(id => en.corredores.findIndex(k => k.id === id)));
    const ant = { x: Float64Array.from(m.px), y: Float64Array.from(m.py), z: Float64Array.from(m.pz) };
    const centro = new Vector3(m.px[0], m.py[0], m.pz[0]), rumo = new Vector3(0, 0, 1);
    let dist = 18, resto = 0;
    const batidas = new Batidas(c.n);
    return dt => {
      const t = contagem() / 1000;
      const quer = Math.min(Math.max(0, t) * PASSOS_S, 260 * PASSOS_S);
      const teto = performance.now() + 14;
      // quem entrou no meio (ou ficou com a aba escondida) alcança aos poucos, sem travar a tela
      while (m.k < Math.floor(quer) && (m.k % 8 || performance.now() < teto)) {
        ant.x.set(m.px); ant.y.set(m.py); ant.z.set(m.pz);
        const ja = c.chegada.length;
        c.passo();
        for (let i = ja; i < c.chegada.length; i++) if (i < 3 && quer - m.k < 60) festa(c.chegada[i] as number);
      }
      resto = Math.min(1, Math.max(0, quer - m.k));
      const ordem = c.colocacao();
      for (let i = 0; i < c.n; i++) {
        const salto = Math.abs((m.px[i] as number) - (ant.x[i] as number)) > 1;
        const f = salto ? 1 : resto || 1;
        cena.por(i, mix(ant.x[i], m.px[i], f), mix(ant.y[i], m.py[i], f), mix(ant.z[i], m.pz[i], f), !m.parada[i]);
        const bateu = batidas.ler(i, m.vx[i] as number, m.vy[i] as number, m.vz[i] as number, salto || !!m.parada[i]);
        if (bateu) { cena.amassar(i, bateu, batidas.nx, batidas.ny, batidas.nz); if (i === seguido && modo === 'seguir') cena.tremer(bateu * 0.5); }
        if ((m.batida[i] as number) > 7) { cena.soltar(m.px[i] as number, m.py[i] as number, m.pz[i] as number, 5, ['#fff', '#ffe9a0'], 2.5); m.batida[i] = 0; }
      }
      const nomes = new Map<number, string>();
      ordem.slice(0, 3).forEach((i, k) => nomes.set(i, `${k + 1}º ${en.corredores[i]!.nome}`));
      for (const i of fixos) if (i >= 0 && !nomes.has(i)) nomes.set(i, en.corredores[i]!.nome);
      if (seguido >= 0 && modo === 'seguir' && !nomes.has(seguido)) nomes.set(seguido, en.corredores[seguido]!.nome);
      cena.nomear(nomes);
      // a fita vai em quem está na frente e nas bolinhas que as pessoas escolheram
      cena.rastrear(t > 0 ? [...new Set([ordem.find(i => !c.chegada.includes(i)) ?? -1, ...(modo === 'seguir' ? [seguido] : []), ...fixos])].filter(i => i >= 0).slice(0, 3) : []);

      let foco: number;
      if (modo === 'pista') { pistaToda(Math.max(0, t), dt); centro.copy(b); foco = 70; }
      else if (modo === 'seguir' && seguido >= 0) {
        const n = noDe(pista, c.rastros[seguido]!.no + 2);
        atras(cena.bolas[seguido]!.pos, n.fx, n.fz, 7, 3.6, dt, 4);
        centro.copy(alvo); foco = 22;
        cena.puxar(0.6 * rampa(Math.hypot(m.vx[seguido] as number, m.vz[seguido] as number), 11, 24));
      } else {
        // geral: enquadra o pelotão da frente (os que ainda correm; no fim, a chegada), de cima e de trás
        const correndo = ordem.slice(c.chegada.length);
        const grupo = (correndo.length ? correndo : ordem).slice(0, Math.max(3, Math.ceil(c.n * 0.5)));
        b.set(0, 0, 0);
        for (const i of grupo) b.add(cena.bolas[i]!.pos);
        b.divideScalar(grupo.length);
        // puxa pro líder, que é quem se quer ver
        b.lerp(cena.bolas[grupo[0] as number]!.pos, 0.35);
        let r = 0;
        for (const i of grupo) r = Math.max(r, Math.min(18, cena.bolas[i]!.pos.distanceTo(b)));
        dist += (Math.min(34, 11 + r * 1.25) - dist) * suave(dt, 0.8);
        centro.lerp(b, primeira ? 1 : suave(dt, 3));
        const n = noDe(pista, c.rastros[grupo[0] as number]!.no + 3);
        rumo.lerp(a.set(n.fx, 0, n.fz), primeira ? 1 : suave(dt, 0.7));
        const q = Math.hypot(rumo.x, rumo.z) || 1, k = cam.aspect < 1 ? 1.35 : 1;
        a.set(centro.x - rumo.x / q * dist * 0.78 * k, centro.y + dist * 0.66 * k, centro.z - rumo.z / q * dist * 0.78 * k);
        b.set(centro.x + rumo.x / q * 3, centro.y, centro.z + rumo.z / q * 3);
        chegar(dt, 5, centro);
        cena.puxar(0);
        foco = dist * 1.05;
      }
      cena.moverObstaculos(m.t + resto * H);
      cena.desenhar(dt, centro, foco);
      minimapa?.desenhar(ordem.map(i => ({ x: m.px[i] as number, z: m.pz[i] as number, cor: en.corredores[i]!.cor })), [...fixos].map(i => ordem.indexOf(i)));
      painel({ t: t * 1000, ordem, chegaram: c.chegada.length });
    };
  }

  function festa(i: number) {
    const p = cena.bolas[i]?.pos;
    if (p) cena.soltar(p.x, p.y + 1, p.z, 60, CONFETE, 6);
  }

  // ---------- pilotada ----------
  let controles: Controles | null = null;
  function pilotada(): (dt: number, agora: number) => void {
    const d = en.pilotada!;
    const meu = en.corredores.findIndex(c => c.id === d.eu);
    const m = new Mundo(pista, 1, montarMalha(pista)), r = new Rastro(pista);
    const ax = new Float64Array(1), az = new Float64Array(1);
    const v0 = vaga(pista, Math.max(0, meu));
    m.px[0] = v0.x; m.py[0] = v0.y; m.pz[0] = v0.z; r.no = 8;
    let chegou = meu < 0 || d.cheguei, aviso = '', avisoAte = 0, mandou = 0, salvou = 0;
    let rx = 0, rz = 1, ix = 0, iy = 0;
    // recarregou a página no meio: continua de onde estava (só nesta aba)
    const chave = `pdx-bol-${en.pista.semente}-${en.corredores[Math.max(0, meu)]?.id ?? ''}`;
    if (meu >= 0 && contagem() > 1500) {
      try {
        const g = JSON.parse(sessionStorage.getItem(chave) ?? 'null') as { no: number } | null;
        const n = g && Number.isInteger(g.no) ? pista.nos[g.no] : undefined;
        if (n) { m.px[0] = n.x; m.py[0] = n.y + 1; m.pz[0] = n.z; r.no = r.pista.nos.indexOf(n); r.max = r.s = n.s; rx = n.fx; rz = n.fz; }
      } catch { /* começa da largada */ }
    }
    if (d.cheguei) { const n = noDe(pista, pista.nos.length - 5); m.px[0] = n.x; m.py[0] = n.y + 1; m.pz[0] = n.z; r.no = pista.nos.length - 5; r.chegou = 0; }
    if (!chegou) controles = new Controles(en.caixa);
    const ant = new Vector3(m.px[0], m.py[0], m.pz[0]), minha = new Vector3().copy(ant);
    const outros = en.corredores.map(() => ({ p: new Vector3(NaN), e: null as EstadoBolinha | null }));
    m.k = Math.max(0, Math.floor(contagem() / 1000 * PASSOS_S));
    let fimEm = 0, assisto = -1;
    const batidas = new Batidas(en.corredores.length);
    return (dt, agora) => {
      const ms = contagem(), t = ms / 1000;
      const quer = Math.max(0, t) * PASSOS_S;
      // aba escondida ou aparelho travado: o tempo da corrida anda, a bolinha espera
      if (quer - m.k > PASSOS_S * 0.25) { if (r.voltaEm) r.voltaEm += Math.floor(quer) - m.k - 30; m.k = Math.floor(quer) - 30; }
      // os outros: a última posição, levada pra frente pela velocidade, e suavizada
      const lidos = d.lerOutros(), hoje = Date.now();
      en.corredores.forEach((c, i) => {
        if (i === meu) return;
        const o = outros[i]!, x = lidos.get(c.id);
        if (!x) { const v = vaga(pista, i); if (!o.e) o.p.set(v.x, v.y, v.z); }
        else {
          const k = Math.min(0.3, Math.max(0, hoje - x.em) / 1000 + 0.05);
          a.set(x.e[0] + x.e[3] * k, x.e[1] + x.e[4] * k * 0.5, x.e[2] + x.e[5] * k);
          if (!o.e || o.p.distanceTo(a) > 6) o.p.copy(a); else o.p.lerp(a, suave(dt, 14));
          o.e = x.e;
        }
        cena.por(i, o.p.x, o.p.y, o.p.z);
        const bateu = o.e ? batidas.ler(i, o.e[3], o.e[4], o.e[5]) : 0;
        if (bateu) cena.amassar(i, bateu, batidas.nx, batidas.ny, batidas.nz);
      });
      const c = controles?.ler() ?? { x: 0, y: 0 };
      ix += (c.x - ix) * suave(dt, 9); iy += (c.y - iy) * suave(dt, 9);
      while (t > 0 && m.k < Math.floor(quer)) {
        ant.set(m.px[0] as number, m.py[0] as number, m.pz[0] as number);
        if (r.chegou >= 0) pilotar(m, 0, r, 1, 0, ax, az);
        else {
          // a câmera olha pra (rx, rz); a direita dela é (-rz, rx)
          comandar(m, 0, rx * iy - rz * ix, rz * iy + rx * ix, ax, az);
        }
        m.passo(ax, az);
        if (d.batem && r.chegou < 0) for (const o of outros) if (o.e) m.baterEm(0, o.p.x, o.p.y, o.p.z, o.e[3], o.e[4], o.e[5]);
        const pulos = r.pulos, ev = r.seguir(m, 0);
        if (ev === 'caiu') { aviso = r.pulos > pulos ? 'Trecho pulado!' : 'Caiu!'; avisoAte = agora + VOLTA_S * 1000 + 300; const n = noDe(pista, r.no); rx = n.fx; rz = n.fz; ix = iy = 0; }
        if (ev === 'chegou') {
          const fim = Math.round(m.t * 1000);
          chegou = true; fimEm = agora;
          controles?.encerrar(); controles = null;
          festa(meu);
          d.aoChegar(fim);
        }
        if ((m.batida[0] as number) > 6) { cena.soltar(m.px[0] as number, m.py[0] as number, m.pz[0] as number, 6, ['#fff', '#ffe9a0'], 2.5); m.batida[0] = 0; }
      }
      const f = Math.min(1, Math.max(0, quer - m.k)) || 1;
      minha.set(m.px[0] as number, m.py[0] as number, m.pz[0] as number);
      if (ant.distanceTo(minha) < 1) minha.lerpVectors(ant, minha, f);
      if (meu >= 0) cena.por(meu, minha.x, minha.y, minha.z, !m.parada[0] || Math.floor(agora / 110) % 2 === 0);
      if (meu >= 0) {
        const bateu = batidas.ler(meu, m.vx[0] as number, m.vy[0] as number, m.vz[0] as number, !!m.parada[0]);
        if (bateu) { cena.amassar(meu, bateu, batidas.nx, batidas.ny, batidas.nz); cena.tremer(bateu); }
      }

      const estado: EstadoBolinha = [minha.x, minha.y, minha.z, m.parada[0] ? 0 : m.vx[0] as number, m.parada[0] ? 0 : m.vy[0] as number, m.parada[0] ? 0 : m.vz[0] as number, r.s];
      if (meu >= 0 && agora - mandou > 66) { mandou = agora; d.aoMover(estado); }
      if (meu >= 0 && t > 0 && agora - salvou > 1000) { salvou = agora; try { sessionStorage.setItem(chave, JSON.stringify({ no: noSeguro(pista, r.no) })); } catch { /* sem armazenamento */ } }

      // colocação pelo progresso de cada um
      const prog = en.corredores.map((_, i) => (i === meu ? r.s : outros[i]!.e?.[6] ?? 0));
      const ordem = en.corredores.map((_, i) => i).sort((x, y) => (prog[y] as number) - (prog[x] as number) || x - y);
      const nomes = new Map<number, string>();
      en.corredores.forEach((k, i) => { if (i !== meu) nomes.set(i, k.nome); });
      cena.nomear(nomes);
      const lider = ordem.find(i => (prog[i] as number) < pista.chegada && (i === meu || outros[i]!.e)) ?? -1;
      cena.rastrear(t > 0 ? [meu, lider].filter((i, k, l) => i >= 0 && l.indexOf(i) === k) : []);

      // quem chegou (ou só assiste) segue o melhor que ainda corre
      const livre = ordem.find(i => i !== meu && outros[i]!.e && (prog[i] as number) < pista.chegada);
      assisto = chegou && (meu < 0 || agora - fimEm > 3500) ? (livre ?? -1) : -1;
      if (assisto >= 0) {
        const o = outros[assisto]!, n = noDe(pista, Math.max(0, pista.nos.findIndex(k => k.s >= (o.e?.[6] ?? 0))) + 2);
        atras(o.p, n.fx, n.fz, 7, 3.4, dt, 4);
        cena.moverObstaculos(m.t);
        cena.puxar(0);
        cena.desenhar(dt, o.p, 24);
      } else {
        const vx = m.vx[0] as number, vz = m.vz[0] as number, v = Math.hypot(vx, vz);
        if (chegou) { const g = agora / 2600; atras(minha, Math.sin(g), Math.cos(g), 7, 3, dt, 3); }
        else {
          // a câmera vira pra onde a bolinha vai; devagar, pra onde a pista vai
          const n = noDe(pista, r.no + 2);
          const k = suave(dt, v > 1.5 ? Math.min(3.4, 0.6 + v * 0.35) : 1.4);
          const dx = v > 1.5 ? vx / v : n.fx, dz = v > 1.5 ? vz / v : n.fz;
          // andando de ré, a câmera não dá meia-volta de uma vez
          const frente = dx * rx + dz * rz;
          if (frente > -0.75 || v < 1.5) { rx += (dx - rx) * k; rz += (dz - rz) * k; const q = Math.hypot(rx, rz) || 1; rx /= q; rz /= q; }
          const pe = cam.aspect < 1 ? 1.2 : 1;
          a.set(minha.x - rx * 5.4 * pe, minha.y + 2.7 * pe, minha.z - rz * 5.4 * pe);
          b.set(minha.x + rx * 2.6, minha.y + 0.7, minha.z + rz * 2.6);
          cena.livrar(minha, a);
          const l = primeira ? 1 : suave(dt, 13);
          olho.lerp(a, l); alvo.lerp(b, l); primeira = false;
          cam.position.copy(olho);
          // o cenário inclina com o comando, como se a mesa é que virasse
          cam.up.set(-rz * -ix * 0.16, 1, rx * -ix * 0.16).normalize();
          cam.position.y += iy * 0.35;
          cam.lookAt(alvo);
        }
        cena.moverObstaculos(m.t);
        cena.puxar(chegou || m.parada[0] ? 0 : rampa(v, 11, 23));
        cena.desenhar(dt, minha, 26);
      }
      minimapa?.desenhar(ordem.map(i => ({ x: i === meu ? minha.x : outros[i]!.p.x, z: i === meu ? minha.z : outros[i]!.p.z, cor: en.corredores[i]!.cor })), [ordem.indexOf(meu)]);
      painel({
        t: ms, ordem, chegaram: prog.filter(x => x >= pista.chegada).length,
        ...(meu >= 0 || assisto >= 0 ? { eu: {
          lugar: ordem.indexOf(meu), vel: Math.round(Math.hypot(m.vx[0] as number, m.vz[0] as number) * 3.6), falta: Math.max(0, Math.round(pista.chegada - r.s)),
          aviso: agora < avisoAte ? aviso : chegou && meu >= 0 && assisto < 0 ? 'Chegou!' : '', assistindo: assisto >= 0 ? en.corredores[assisto]!.nome : '',
        } } : {}),
      });
    };
  }

  function painel(p: Painel) {
    const agora = performance.now();
    if (agora - painelEm < 110) return;
    painelEm = agora;
    en.aoPainel(p);
  }

  const passo = en.tipo === 'previa' ? previa() : en.tipo === 'auto' ? auto() : pilotada();
  let pedido = 0;
  const quadro = (agora: number) => {
    if (parar) return;
    pedido = requestAnimationFrame(quadro);
    const dt = Math.min(0.1, Math.max(0.001, (agora - ultimo) / 1000));
    ultimo = agora;
    passo(dt, agora);
  };
  pedido = requestAnimationFrame(quadro);

  return {
    camera(c, i = -1) { modo = c; seguido = i; cena.escalaMax = c === 'pista' ? 5 : 1.65; cena.deLonge(c === 'pista'); },
    ceu: (c, im) => cena.trocarCeu(c, im),
    get controles() { return controles; },
    encerrar() { parar = true; cancelAnimationFrame(pedido); controles?.encerrar(); cena.encerrar(); },
  };
}

const mix = (x: number | undefined, y: number | undefined, f: number) => (x as number) + ((y as number) - (x as number)) * f;
/** O nó com piso mais perto antes deste (pra voltar depois de recarregar). */
function noSeguro(p: Pista, i: number): number {
  let k = i;
  while (k > 0 && !(p.nos[k] as No).piso) k--;
  return k;
}

/** Mapa da pista visto de cima, com as bolinhas. */
class Minimapa {
  private readonly g: CanvasRenderingContext2D;
  private readonly k: number;
  private readonly ox: number; private readonly oz: number;
  private readonly fundo: HTMLCanvasElement;
  private readonly tons: Map<string, string>;
  constructor(private readonly c: HTMLCanvasElement, pista: Pista) {
    const L = 260;
    c.width = c.height = L;
    this.g = c.getContext('2d') as CanvasRenderingContext2D;
    const xs = pista.nos.map(n => n.x), zs = pista.nos.map(n => n.z);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    this.k = (L - 36) / Math.max(x1 - x0, z1 - z0);
    this.ox = L / 2 + ((x0 + x1) / 2) * this.k; this.oz = L / 2 + ((z0 + z1) / 2) * this.k;
    this.tons = new Map();
    this.fundo = document.createElement('canvas');
    this.fundo.width = this.fundo.height = L;
    const g = this.fundo.getContext('2d') as CanvasRenderingContext2D;
    g.lineJoin = g.lineCap = 'round';
    for (const [l, cor] of [[13, '#00000088'], [8, '#ffffffe0']] as const) {
      g.lineWidth = l; g.strokeStyle = cor; g.beginPath();
      pista.nos.forEach((n, i) => { const [x, y] = this.em(n.x, n.z); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
    const f = pista.nos.find(n => n.s >= pista.chegada) as No, [fx, fy] = this.em(f.x, f.z);
    g.fillStyle = '#e0243a'; g.fillRect(fx - 8, fy - 8, 16, 16);
  }
  /** x cresce pra esquerda de quem anda pra +z: espelha, pra o mapa bater com a câmera */
  private em(x: number, z: number): [number, number] { return [this.ox - x * this.k, this.oz - z * this.k]; }
  /** var(--franquia) na cor de verdade (o canvas não entende a variável) */
  private tom(cor: string): string {
    let t = this.tons.get(cor);
    if (t === undefined) {
      const v = /^var\((--[\w-]+)\)$/.exec(cor);
      t = v ? getComputedStyle(this.c).getPropertyValue(v[1] as string).trim() || '#888' : cor;
      this.tons.set(cor, t);
    }
    return t;
  }
  desenhar(bolas: { x: number; z: number; cor: string }[], destaque: number[]) {
    const g = this.g;
    g.clearRect(0, 0, this.c.width, this.c.height);
    g.drawImage(this.fundo, 0, 0);
    for (let i = bolas.length - 1; i >= 0; i--) {
      const b = bolas[i]!, [x, y] = this.em(b.x, b.z), d = destaque.includes(i);
      g.beginPath(); g.arc(x, y, d ? 10 : 6, 0, 7); g.fillStyle = this.tom(b.cor); g.fill();
      g.lineWidth = d ? 4 : 2; g.strokeStyle = d ? '#15171c' : '#fff'; g.stroke();
    }
  }
}
