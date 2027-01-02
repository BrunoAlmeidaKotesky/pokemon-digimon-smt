// A previsão do aparelho de quem não é o host, com uma rede de mentira no meio: a resposta é na hora, as correções são
// pequenas e o que aparece na tela bate com o que o host decide.
import { describe, expect, it } from 'vitest';
import { gerarArena, type ArenaCfg } from './arena';
import { Previsao } from './previsao';
import { Rodada, type Foto } from './rodada';

const cfg: ArenaCfg = { semente: 4242, tamanho: 'grande', ritmo: 'normal', n: 5 };
/** Joga `s` segundos com `atraso` ms de ida (e de volta) e um tremor; devolve o que mediu. */
function jogar(atraso: number, tremor: number, s: number, semente = 4242) {
  const c = { ...cfg, semente };
  const host = new Rodada(c, [false, true, true, true, true], 'normal', 9, 0);
  const p = new Previsao(gerarArena(c), 5, 0, host.m.k);
  let r = 7;
  const acaso = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const indo: { em: number; f: () => void }[] = [], vindo: { em: number; f: () => void }[] = [];
  const correcoes: number[] = [], saltos: number[] = [], erros: number[] = [];
  const historia = new Map<number, [number, number]>();
  let px = NaN, pz = NaN, foto = 0, hoje = 0;
  const por = (fila: typeof indo, t: number, f: () => void) => fila.push({ em: Math.max(t + atraso + acaso() * tremor, fila.at(-1)?.em ?? 0), f });
  for (let t = 0; t < (s + 4) * 1000; t += 1000 / 60) {
    hoje = t;
    while (indo[0] && indo[0].em <= t) indo.shift()!.f();
    host.avancar(t);
    historia.set(host.m.k, [host.m.px[0]!, host.m.pz[0]!]);
    if (t - foto >= 66) { foto = t; const f = JSON.parse(JSON.stringify(host.foto())) as Foto; por(vindo, t, () => { p.receber(f, hoje); if (f.k > 120) correcoes.push(p.correcao); }); }
    while (vindo[0] && vindo[0].em <= t) { const x = vindo.shift()!; x.f(); }
    // roda em volta do meio, mudando de ideia de vez em quando, com um impulso a cada 3 segundos
    const g = Math.floor(t / 400), a = g * 1.3, m = p.m, longe = Math.hypot(m.px[0]!, m.pz[0]!) > 3;
    const cx = longe ? -m.px[0]! / 6 : Math.sin(a), cz = longe ? -m.pz[0]! / 6 : Math.cos(a);
    const e = p.comandar(cx, cz, Math.floor(t / 3000) !== Math.floor((t - 17) / 3000), t);
    if (e) por(indo, t, () => host.comandar(0, e.n, e.x, e.z, e.impulso, hoje));
    p.quadro(t);
    if (host.m.fora[0]) break;
    if (host.m.k > 120) {
      if (!Number.isNaN(px)) saltos.push(Math.hypot(p.x[0]! - px, p.z[0]! - pz));
      // onde a tela me mostra agora contra onde o host me põe quando chegar nesse mesmo passo
      const alvo = Math.round(p.k), q = { x: p.x[0]!, z: p.z[0]! };
      erros.push(alvo); erros.push(q.x, q.z);
    }
    px = p.x[0]!; pz = p.z[0]!;
  }
  const dif: number[] = [];
  for (let i = 0; i < erros.length; i += 3) { const h = historia.get(erros[i]!) ?? historia.get(erros[i]! + 1); if (h) dif.push(Math.hypot(h[0] - erros[i + 1]!, h[1] - erros[i + 2]!)); }
  const q = (l: number[], x: number) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * x)] ?? NaN;
  return { volta: p.idaVolta, corrMed: q(correcoes, 0.5), corr95: q(correcoes, 0.95), salto99: q(saltos, 0.99), difMed: q(dif, 0.5), dif95: q(dif, 0.95), quadros: saltos.length, kTela: p.k, kHost: host.m.k };
}

describe('previsão', () => {
  it.each([[5, 2], [40, 15], [90, 30]])('ida de %i ms com tremor de %i: responde na hora e corrige pouco', (ida, tremor) => {
    for (const s of [4242, 77, 900]) {
      const r = jogar(ida, tremor, 20, s);
      expect(r.quadros).toBeGreaterThan(300);
      expect(Math.abs(r.volta - (2 * ida + tremor))).toBeLessThan(25);
      // a tela da bolinha anda até 15 cm por quadro: a correção fica nesse tamanho, e nunca vira um pulo
      expect(r.corrMed).toBeLessThan(0.12);
      expect(r.corr95).toBeLessThan(0.35);
      expect(r.salto99).toBeLessThan(0.25);
      // onde a tela me mostra é onde o host me põe nesse mesmo passo
      expect(r.difMed).toBeLessThan(0.2);
      expect(r.kTela).toBeGreaterThanOrEqual(r.kHost - 2);
    }
  });

  it('a tela de quem só assiste anda com as fotos; sem foto, para e avisa', () => {
    const r = new Rodada(cfg, [true, true, true, true, true], 'normal', 3, 0), p = new Previsao(gerarArena(cfg), 5, -1, r.m.k);
    expect(p.comandar(1, 0, true, 0)).toBeNull();
    for (let t = 0; t <= 6000; t += 50) { r.avancar(t); p.receber(r.foto(), t); p.quadro(t); }
    for (let i = 0; i < 5; i++) expect(Math.hypot(p.x[i]! - r.m.px[i]!, p.z[i]! - r.m.pz[i]!)).toBeLessThan(0.15);
    for (let t = 6000; t < 9000; t += 50) p.quadro(t);
    expect(p.silencio(9000)).toBe(3000);
    expect(p.m.k - r.m.k).toBeLessThan(60);
  });
  it('recarregar a página continua a contagem dos comandos, e foto velha ou de outro tamanho não vale', () => {
    const r = new Rodada(cfg, [false, true, true, true, true], 'normal', 3, 0);
    r.comandar(0, 40, 1, 0, false, 10);
    r.avancar(100);
    const p = new Previsao(gerarArena(cfg), 5, 0, r.m.k), f = r.foto();
    p.receber(f, 100);
    expect(p.comandar(0, 1, false, 200)).toMatchObject({ n: 41, x: 0, z: 1 });
    p.receber({ ...f, k: f.k - 5 }, 210);
    p.receber({ ...f, k: f.k + 5, b: f.b.slice(1) }, 210);
    expect(p.silencio(210)).toBe(110);
  });
});
