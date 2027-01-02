// O Empurra-empurra na tela: a cada quadro lê onde está cada bolinha (na rodada de verdade ou na previsão, pra cá tanto
// faz), manda o comando deste aparelho e leva a câmera. Jogando, ela vai atrás da bolinha e vira pra onde a pessoa manda
// (rumo.ts); o comando da tela vira eixos do mundo aqui, antes de ir pra física. Na contagem ela mostra a arena inteira e
// desce; pra quem caiu ou assiste, enquadra quem está de pé.
import { Vector3 } from 'three';
import { ladrilhoEm, gerarArena, type ArenaCfg } from '../../bolinhas/arena';
import { PASSOS_S, RAIO } from '../../bolinhas/fisica';
import { IMPULSO_PASSOS, RECARGA_PASSOS } from '../../bolinhas/ringue';
import type { Ceu, Corredor } from '../../bolinhas/tipos';
import type { FonteEmpurra } from '../../online/empurra-mesa';
import { Cena } from './cena';
import { Controles } from './controles';
import { Batidas } from './efeitos';
import { Mapinha, Setas } from './radar';
import { girar, mira, naVista, noMundo, rumoPara } from './rumo';
import type { MotorTela, Painel } from './motor-tela';

export interface EntradaEmpurra {
  caixa: HTMLElement;
  camada: HTMLElement;
  mapa: HTMLCanvasElement | null;
  arena: ArenaCfg;
  ceu: Ceu;
  corredores: readonly Corredor[];
  eu: string;
  /** ids das pessoas: o nome delas aparece sempre; o dos do computador, só na contagem (no bolo, taparia os personagens) */
  gente: readonly string[];
  jogo: number;
  rodada: number;
  fonte: FonteEmpurra;
  aoPainel: (p: Painel) => void;
}

const CONFETE = ['#ff5a5f', '#ffd34d', '#4fb3ff', '#6fd36b', '#ff9ccf'];
const suave = (dt: number, k: number) => 1 - Math.exp(-dt * k);
/** a inclinação da câmera geral: alta o bastante pra ver os buracos atrás das bolinhas */
const ALTURA = 0.95;
/** a câmera de quem joga: metros atrás e acima da bolinha (mais alta que a do Pilote, pra ver os buracos logo à frente) */
const ATRAS = 5.5, ACIMA = 3.9;
/** da arena inteira até atrás da bolinha, na contagem: quando começa e quando termina de descer (s até a largada) */
const DESCE = 2.3, CHEGA = 0.4;

export function ligarEmpurra(en: EntradaEmpurra): MotorTela {
  const arena = gerarArena(en.arena), cena = new Cena(en.caixa, en.camada, arena, en.corredores, en.ceu), cam = cena.camera;
  cena.escalaMax = 1.3;
  const n = en.corredores.length, meu = en.corredores.findIndex(c => c.id === en.eu);
  let controles = meu >= 0 ? new Controles(en.caixa, true) : null;
  const a = new Vector3(), b = new Vector3(), perto = new Vector3(), frente = new Vector3(), minha = new Vector3(NaN);
  const meio = new Vector3(), alvo = new Vector3(), olho = new Vector3();
  const cores = en.corredores.map(c => cena.hex(c.cor)), setas = new Setas(en.camada, cores), mapa = en.mapa ? new Mapinha(en.mapa, arena, cores) : null;
  // começa virado pro centro da arena
  const vaga = arena.vagas[meu] ?? { x: 0, z: -1 };
  let rumo = rumoPara(-vaga.x, -vaga.z), ix = 0, iy = 0;
  let dist = arena.raio * 2, primeira = true, parar = false, ultimo = performance.now(), painelEm = 0, festaEm = 0;
  const faisca = new Float64Array(n), impulso = new Uint8Array(n), caiu = new Uint8Array(n);
  const impulsa = new Uint8Array(n), batidas = new Batidas(n), amassou = new Float64Array(n);
  let caiEm = 0, joguei = false;

  const quadro = (agora: number) => {
    if (parar) return;
    pedido = requestAnimationFrame(quadro);
    const dt = Math.min(0.1, Math.max(0.001, (agora - ultimo) / 1000));
    ultimo = agora;
    const q = en.fonte.quadro();
    const c = controles?.ler() ?? { x: 0, y: 0 };
    ix += (c.x - ix) * suave(dt, 9); iy += (c.y - iy) * suave(dt, 9);
    if (controles) {
      const quer = controles.lerImpulso(), d = quer ? mira(rumo, c) : noMundo(rumo, c);
      en.fonte.comandar(en.jogo, en.rodada, d.x, d.z, quer);
    }
    const k = q?.k ?? -4 * PASSOS_S, chao = q?.kChao ?? k, m = q?.m;
    let vivos = 0;
    meio.set(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const v = arena.vagas[i] as { x: number; z: number };
      const x = q ? (q.x[i] as number) : v.x, y = q ? (q.y[i] as number) : RAIO, z = q ? (q.z[i] as number) : v.z;
      cena.por(i, x, y, z, y > -22);
      const cor = en.corredores[i]!.cor;
      if (!m) { vivos++; continue; }
      if (!m.fora[i]) { vivos++; meio.x += x; meio.z += z; }
      // faíscas: batida forte, rastro do impulso e a queda. A previsão repete passos: no máximo uma a cada pouco
      if ((m.batida[i] as number) > 4.5 && agora - (faisca[i] as number) > 220) { faisca[i] = agora; cena.soltar(x, y, z, 10, ['#ffffff', '#ffe9a0', cor], 3.2); }
      const vx = m.vx[i] as number, vy = m.vy[i] as number, vz = m.vz[i] as number, bateu = batidas.ler(i, vx, vy, vz, !!m.fora[i]);
      // saiu no impulso: estica pra onde vai; o resto é batida
      const saiu = (m.imp[i] as number) > 0 && !impulsa[i];
      impulsa[i] = (m.imp[i] as number) > 0 ? 1 : 0;
      if (saiu) { cena.amassar(i, -0.55, vx, vy, vz); amassou[i] = agora; }
      else if (bateu && agora - (amassou[i] as number) > 140) { amassou[i] = agora; cena.amassar(i, bateu, batidas.nx, batidas.ny, batidas.nz); if (i === meu) cena.tremer(bateu * 1.3); }
      if ((m.imp[i] as number) > IMPULSO_PASSOS * 0.35) { if (++impulso[i]! % 2) cena.soltar(x, y - 0.2, z, 2, ['#ffffff', cor], 1.1); } else impulso[i] = 0;
      if (m.fora[i] && !caiu[i]) {
        caiu[i] = 1;
        cena.soltar(x, Math.max(-2, y), z, 26, [cor, '#ffffff'], 4);
        if (i === meu) { if (joguei) caiEm = agora; controles?.encerrar(); controles = null; }
      }
    }
    if (vivos) meio.divideScalar(vivos);
    cena.ladrilhos?.mover(chao, k);

    // sobrou um: confete em cima dele
    const acabou = !!m && m.fim >= 0;
    if (acabou && agora - festaEm > 420) {
      festaEm = agora;
      for (let i = 0; i < n; i++) if (!m.fora[i]) cena.soltar(q!.x[i] as number, (q!.y[i] as number) + 1.2, q!.z[i] as number, 34, CONFETE, 5);
    }

    const jogo = meu >= 0 && !!m && !m.fora[meu], emPe = cam.aspect < 1;
    const nomes = new Map<number, string>(), contagem = k < 0 && !emPe;
    en.corredores.forEach((c, i) => { if (i === meu) { if (k < 0 || !jogo) nomes.set(i, 'Você'); } else if (contagem || en.gente.includes(c.id)) nomes.set(i, c.nome); });
    cena.nomear(nomes);

    // ---------- câmera ----------
    // o meio e o tamanho do chão que sobrou
    let sx = 0, sz = 0, s = 0, raio = 0;
    for (const l of arena.ladrilhos) if (l.cai > chao) { sx += l.x; sz += l.z; s++; }
    if (s) { sx /= s; sz /= s; }
    for (const l of arena.ladrilhos) if (l.cai > chao) raio = Math.max(raio, Math.hypot(l.x - sx, l.z - sz));
    if (jogo && q) {
      joguei = true;
      const p = cena.bolas[meu]!.pos;
      // a primeira posição, ou a de verdade depois de recarregar no meio: virado pro centro
      if (!(minha.distanceTo(p) <= 3)) { rumo = rumoPara(-p.x, -p.z); primeira = true; }
      minha.copy(p);
      if (k > 0) rumo = girar(rumo, c, m.vx[meu] as number, m.vz[meu] as number, dt);
    }
    const dePe = (i: number) => !m || !m.fora[i];
    /** a câmera geral: `d` metros do ponto (x, z), pelo lado de quem joga */
    const deCima = (x: number, z: number, d: number) => {
      a.set(x - rumo.x * d * Math.cos(ALTURA), d * Math.sin(ALTURA), z - rumo.z * d * Math.cos(ALTURA));
      b.set(x, 0, z);
    };
    let segue = 2.2;
    const desce = jogo ? Math.min(1, Math.max(0, (k / PASSOS_S + DESCE) / (DESCE - CHEGA))) : 0;
    if (k < 0 || jogo) {
      // na contagem, a arena inteira (em pé, quem manda é a largura dela)
      deCima(sx, sz, Math.min(emPe ? 29 : 23, 7 + raio * (emPe ? 1.9 : 1.3)));
      if (desce > 0) {
        const pe = emPe ? 1.15 : 1, f = desce * desce * (3 - 2 * desce);
        perto.set(minha.x - rumo.x * ATRAS * pe, RAIO + ACIMA * pe, minha.z - rumo.z * ATRAS * pe);
        frente.set(minha.x + rumo.x * 2.6, RAIO - 0.1 + (minha.y - RAIO) * 0.6, minha.z + rumo.z * 2.6);
        a.lerp(perto, f); b.lerp(frente, f);
        segue = 13;
      }
      dist = a.distanceTo(b);
    } else {
      // assistindo: fecha em quem está de pé (os personagens têm que aparecer grandes)
      let espalha = 0;
      if (q) for (let i = 0; i < n; i++) if (dePe(i)) {
        const v = naVista(rumo, (q.x[i] as number) - meio.x, (q.z[i] as number) - meio.z);
        espalha = Math.max(espalha, Math.abs(v.lado) * (emPe ? 1.9 : 0.8), Math.abs(v.frente));
      }
      const d = Math.min(emPe ? 21 : 17, 7.5 + espalha * 1.25);
      dist += (d - dist) * (primeira ? 1 : suave(dt, 1.8));
      deCima(meio.x + (sx - meio.x) * 0.1, meio.z + (sz - meio.z) * 0.1, dist);
    }
    const l = primeira ? 1 : suave(dt, segue);
    olho.lerp(a, l); alvo.lerp(b, l);
    primeira = false;
    cam.position.copy(olho);
    // a mesa inclina com o comando, como no Pilote a bolinha
    const inclina = desce >= 1 ? 1 : 0;
    cam.up.set(rumo.z * ix * 0.13 * inclina, 1, -rumo.x * ix * 0.13 * inclina).normalize();
    cam.position.y += iy * 0.3 * inclina;
    cam.lookAt(alvo);
    if (meu >= 0) cena.marcar(meu, !jogo || !m ? 0 : (m.rec[meu] as number) > 0 ? 0.35 : 0.95);
    const outro = (i: number) => i !== meu && dePe(i);
    if (jogo && k > -CHEGA * PASSOS_S && !acabou) setas.mostrar(cam, rumo, minha, cena.bolas, outro); else setas.esconder();
    mapa?.desenhar(agora, rumo, chao, cena.bolas, dePe, jogo ? meu : -1);
    // fita em mim e em quem está no impulso; no meu, a vista também é puxada
    const quais = m && k > 0 ? [jogo ? meu : -1, ...impulsa.keys()].filter((i, p, l) => i >= 0 && (i === meu || impulsa[i]) && dePe(i) && l.indexOf(i) === p) : [];
    cena.rastrear(quais.slice(0, 4));
    cena.puxar(jogo && m.imp[meu]! > 0 ? 1 : 0);
    cena.desenhar(dt, alvo, desce >= 1 ? 24 : dist * 1.15);

    if (agora - painelEm > 90) {
      painelEm = agora;
      const l = jogo ? ladrilhoEm(arena, minha.x, minha.z) : -1;
      en.aoPainel({
        t: (k / PASSOS_S) * 1000, ordem: [], chegaram: 0,
        empurra: {
          vivos, jogo, carga: jogo ? 1 - Math.min(1, (m.rec[meu] as number) / RECARGA_PASSOS) : 0,
          perigo: l >= 0 && chao >= arena.ladrilhos[l]!.avisa, caiAgora: meu >= 0 && caiEm > 0 && agora - caiEm < 2200,
          acabou, venci: acabou && jogo, parado: !!q?.parado,
        },
      });
    }
  };
  let pedido = requestAnimationFrame(quadro);

  return {
    camera() { /* uma só */ },
    ceu: (c, im) => cena.trocarCeu(c, im),
    get controles() { return controles; },
    encerrar() { parar = true; cancelAnimationFrame(pedido); controles?.encerrar(); setas.encerrar(); cena.encerrar(); },
  };
}
