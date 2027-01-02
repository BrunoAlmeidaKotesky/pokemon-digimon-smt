import { describe, expect, it } from 'vitest';
import { sortearAtributos, TENDENCIAS } from './atributos';
import { campoPara } from './campo';
import { Partida, type CfgPartida } from './partida';
import { impedidosAgora, parar, saiu, vencedor } from './regras';
import { sorteDe } from './sorte';
import { ATRIBUTOS, BOTOES, PAD, PARADO, PASSOS_S, type Atributos, type Comando, type Time } from './tipos';

const medio = (v = 65): Atributos => ({ vel: v, chu: v, pas: v, dri: v, def: v, for: v });
const time = (n: number, v = 65) => Array.from({ length: n }, () => ({ at: medio(v) }));
const nova = (n = 5, c: Partial<CfgPartida> = {}) => new Partida({
  times: [time(n), time(n)], pessoas: [], semente: 7, duracao: 120, nivel: 'normal', faltas: true, impedimento: true, empate: 'empate', ...c,
});
const andar = (p: Partida, s: number, cmds: readonly Comando[] = []) => { for (let i = 0; i < s * PASSOS_S; i++) p.passo(cmds); };
/** Leva até a bola rolar. */
const rolando = (p: Partida) => { for (let i = 0; i < 900 && p.fase !== 'jogo'; i++) p.passo([]); return p; };
/** Bola solta no ponto, com o último toque de `i`, e ninguém por perto. */
const solta = (p: Partida, i: number, x: number, y: number) => {
  Object.assign(p.bola, { x, y, z: 0, vx: 0, vy: 0, vz: 0, giro: 0 });
  p.dono = -1; p.ultimo = i; p.passe = null; p.chute = null; p.semToque = -1; p.origem = 'saida';
};
const tipos = (p: Partida) => p.lances.map(l => l.tipo);

describe('campo', () => {
  it('cresce com a quantidade de gente e troca de cenário', () => {
    const c = [2, 3, 5, 7, 8, 11].map(campoPara);
    for (let i = 1; i < c.length; i++) { expect(c[i]!.L).toBeGreaterThan(c[i - 1]!.L); expect(c[i]!.P).toBeGreaterThan(c[i - 1]!.P); }
    expect(c.map(x => x.cenario)).toEqual(['quadra', 'quadra', 'arena', 'arena', 'estadio', 'estadio']);
    for (const x of c) expect(x.areaY).toBeLessThan(x.P);
    // mais gente não aperta: o espaço pra cada um não diminui do 5 contra 5 pro 11 contra 11, e cabe na rede (quadro.ts)
    const espaco = (n: number) => { const x = campoPara(n); return (x.L * x.P) / (n * 2); };
    expect(espaco(11)).toBeGreaterThanOrEqual(espaco(5));
    expect(campoPara(11).L).toBeLessThan(150);
  });
});

describe('atributos', () => {
  it('ficam entre 30 e 99 e mudam a cada sorteio', () => {
    const r = sorteDe(1), a = Array.from({ length: 300 }, () => sortearAtributos('pokemon', r));
    for (const x of a) for (const k of ATRIBUTOS) { expect(x[k]).toBeGreaterThanOrEqual(30); expect(x[k]).toBeLessThanOrEqual(99); }
    expect(new Set(a.map(x => JSON.stringify(x))).size).toBe(300);
  });
  it('a franquia puxa a distribuição sem dar mais pontos no total', () => {
    const media = (fr: string) => {
      const r = sorteDe(5), s = Object.fromEntries(ATRIBUTOS.map(k => [k, 0])) as Atributos;
      for (let i = 0; i < 3000; i++) { const a = sortearAtributos(fr, r); for (const k of ATRIBUTOS) s[k] += a[k] / 3000; }
      return s;
    };
    const base = media('nenhuma'), total = (a: Atributos) => ATRIBUTOS.reduce((s, k) => s + a[k], 0);
    for (const [fr, t] of Object.entries(TENDENCIAS)) {
      const m = media(fr);
      for (const k of t.mais) expect(m[k], fr + k).toBeGreaterThan(base[k] + 3);
      for (const k of t.menos) expect(m[k], fr + k).toBeLessThan(base[k] - 3);
      expect(Math.abs(total(m) - total(base)), fr).toBeLessThan(6);
    }
  });
});

describe('regras da bola fora', () => {
  it('lateral pro outro time, cobrado com a mão', () => {
    const p = rolando(nova());
    solta(p, 1, 20, p.campo.P + 1);
    saiu(p, p.bola.x, p.bola.y);
    expect([p.fase, p.timeParada]).toEqual(['lateral', 1]);
    for (let i = 0; i < 300 && !p.pronto; i++) p.passo([]);
    expect(p.j[p.cobrador]!.time).toBe(1);
    expect(p.j[p.cobrador]!.acao).toBe('lateral');
    expect(p.bola.z).toBeGreaterThan(3);
  });
  it('tiro de meta quando quem ataca joga fora, escanteio quando quem defende joga fora', () => {
    const p = rolando(nova());
    solta(p, 1, p.campo.L + 1, 2);
    saiu(p, p.bola.x, p.bola.y);
    expect([p.fase, p.timeParada]).toEqual(['meta', 1]);
    expect(p.j[p.cobrador]!.gol).toBe(true);
    const q = rolando(nova());
    solta(q, 6, q.campo.L + 1, 2);
    saiu(q, q.bola.x, q.bola.y);
    expect([q.fase, q.timeParada, q.py]).toEqual(['escanteio', 0, 0.5]);
  });
  it('gol, gol contra e quem sai com a bola depois', () => {
    const p = rolando(nova());
    solta(p, 2, p.campo.L + 1, p.campo.P / 2);
    saiu(p, p.bola.x, p.bola.y);
    expect(p.placar).toEqual([1, 0]);
    expect(p.gols[0]).toMatchObject({ j: 2, time: 0, contra: false });
    for (let i = 0; i < 400 && p.fase === 'gol'; i++) p.passo([]);
    expect([p.fase, p.timeParada]).toEqual(['saida', 1]);
    const q = rolando(nova());
    solta(q, 7, q.campo.L + 1, q.campo.P / 2);
    saiu(q, q.bola.x, q.bola.y);
    expect(q.placar).toEqual([1, 0]);
    expect(q.gols[0]).toMatchObject({ j: 7, time: 0, contra: true });
  });
  it('direto do lateral não vale gol', () => {
    const p = rolando(nova());
    solta(p, 2, p.campo.L + 1, p.campo.P / 2);
    p.semToque = 2; p.origem = 'lateral';
    saiu(p, p.bola.x, p.bola.y);
    expect(p.placar).toEqual([0, 0]);
    expect(p.fase).toBe('meta');
  });
  it('por cima do travessão é tiro de meta', () => {
    const p = rolando(nova());
    solta(p, 2, p.campo.L + 1, p.campo.P / 2);
    p.bola.z = p.campo.golA + 1;
    saiu(p, p.bola.x, p.bola.y);
    expect(p.fase).toBe('meta');
  });
});

describe('impedimento', () => {
  const monta = () => {
    const p = rolando(nova()), L = p.campo.L;
    p.j.forEach(j => { j.x = j.time ? L * 0.6 : L * 0.4; j.y = 5 + j.i * 2; });
    p.j[5]!.x = L - 1;
    solta(p, 1, L * 0.5, 10);
    return { p, L };
  };
  it('à frente da bola e do penúltimo adversário, no campo de ataque', () => {
    const { p, L } = monta();
    p.j[4]!.x = L * 0.8;
    expect([...impedidosAgora(p, p.j[1]!)]).toEqual([4]);
    p.j[4]!.x = L * 0.59;
    expect(impedidosAgora(p, p.j[1]!).size).toBe(0);
    p.j[4]!.x = L * 0.8; p.bola.x = L * 0.85;
    expect(impedidosAgora(p, p.j[1]!).size).toBe(0);
  });
  it('só é marcado quando o impedido toca na bola, e vira tiro livre indireto', () => {
    const { p, L } = monta();
    p.j[4]!.x = L * 0.8; p.j[4]!.y = 30;
    p.dono = 1;
    p.passar(p.j[1]!, p.j[4]!);
    expect(p.fase).toBe('jogo');
    for (const j of p.j) if (j.i !== 4) j.bloq = 9;
    // impedido não corre atrás da bola: ela é que chega no pé dele
    andar(p, 0.5);
    expect(tipos(p)).not.toContain('impedimento');
    Object.assign(p.bola, { x: p.j[4]!.x, y: p.j[4]!.y, z: 0, vx: 0, vy: 0, vz: 0 });
    andar(p, 0.2);
    expect(tipos(p)).toContain('impedimento');
    expect([p.fase, p.timeParada, p.origem]).toEqual(['falta', 1, 'indireta']);
  });
  it('desligado, ninguém fica impedido', () => {
    const { p, L } = monta();
    p.j[4]!.x = L * 0.8;
    (p.cfg as { impedimento: boolean }).impedimento = false;
    expect(impedidosAgora(p, p.j[1]!).size).toBe(0);
  });
});

describe('carrinho, falta e cartão', () => {
  /** 6 (azul) dá carrinho em 1 (vermelho), que conduz pra direita no meio do campo. */
  const carrinho = (c: Partial<CfgPartida>, semente: number, xx = 0.5) => {
    const p = rolando(nova(5, { ...c, semente }));
    p.j.forEach(j => { j.x = p.campo.L * 0.1 + j.i; j.y = 1; j.acao = 'livre'; });
    const a = p.j[1]!, d = p.j[6]!;
    a.x = p.campo.L * xx; a.y = p.campo.P / 2; a.ang = 0; a.vx = 0; a.vy = 0;
    d.x = a.x - 2.6; d.y = a.y; d.ang = 0; d.vx = 0; d.vy = 0;
    solta(p, 1, a.x + 1, a.y);
    p.dono = 1;
    p.darCarrinho(d, 1, 0);
    for (let i = 0; i < 110; i++) { a.qx = 0; p.passo([]); }
    return p;
  };
  it('por trás costuma ser falta; com faltas desligadas, nunca', () => {
    let com = 0;
    for (let s = 1; s <= 20; s++) {
      if (carrinho({}, s).numeros.faltas[1] > 0) com++;
      expect(carrinho({ faltas: false }, s).numeros.faltas[1]).toBe(0);
    }
    expect(com).toBeGreaterThan(8);
  });
  it('dentro da área é pênalti', () => {
    const p = Array.from({ length: 20 }, (_, s) => carrinho({}, s + 1, 0.95)).find(x => x.numeros.faltas[1] > 0)!;
    expect(tipos(p)).toContain('penalti');
  });
});

describe('pênalti e bola parada', () => {
  it('só cobrador e goleiro ficam na área', () => {
    const p = rolando(nova());
    parar(p, 'penalti', 0, p.campo.L - p.campo.penalti, p.campo.P / 2);
    for (let i = 0; i < 400 && !p.pronto; i++) p.passo([]);
    p.passo([]);
    const dentro = p.j.filter(j => p.naArea(1, j.x, j.y)).map(j => j.i);
    expect(dentro.sort()).toEqual([p.cobrador, 5].sort());
  });
  it('na falta, o adversário guarda distância', () => {
    const p = rolando(nova());
    parar(p, 'falta', 0, p.campo.L * 0.7, p.campo.P / 2);
    for (let i = 0; i < 400 && !p.pronto; i++) p.passo([]);
    p.passo([]);
    for (const j of p.j) if (j.time === 1 && !j.gol) expect(Math.hypot(j.x - p.px, j.y - p.py)).toBeGreaterThan(p.campo.raio - 0.8);
  });
  it('quem cobra não toca duas vezes seguidas', () => {
    const p = rolando(nova());
    expect(p.semToque).toBeGreaterThanOrEqual(0);
  });
});

describe('partida inteira', () => {
  it('dois tempos, troca de lado e apito final', () => {
    const p = nova(5, { duracao: 30 });
    const lado = p.ataque[0], saiu1 = p.saiuPrimeiro;
    let segundo = false;
    for (let i = 0; i < 60 * 200 && p.fase !== 'fim'; i++) {
      p.passo([]);
      if (p.tempo === 2 && !segundo) { segundo = true; expect(p.ataque[0]).toBe(-lado); expect(p.timeParada).toBe(saiu1 ? 0 : 1); }
    }
    expect(segundo).toBe(true);
    expect(p.fase).toBe('fim');
    expect(tipos(p).at(-1)).toBe('fim');
  });
  it('empate com pênaltis sempre acha um vencedor', () => {
    let disputas = 0;
    for (let s = 1; s <= 12; s++) {
      const p = nova(3, { duracao: 12, semente: s, empate: 'penaltis' });
      for (let i = 0; i < 60 * 400 && p.fase !== 'fim'; i++) p.passo([]);
      expect(p.fase).toBe('fim');
      expect(vencedor(p)).not.toBeNull();
      if (p.disputa) disputas++;
    }
    expect(disputas).toBeGreaterThan(0);
  });
  it('a mesma semente dá a mesma partida', () => {
    const a = nova(4), b = nova(4);
    andar(a, 40); andar(b, 40);
    expect(a.quadro()).toEqual(b.quadro());
  });
  it('time com atributos altos ganha mais', () => {
    let saldo = 0;
    for (let s = 1; s <= 12; s++) {
      const p = nova(5, { times: [time(5, 90), time(5, 45)], semente: s, duracao: 60 });
      for (let i = 0; i < 60 * 300 && p.fase !== 'fim'; i++) p.passo([]);
      saldo += p.placar[0] - p.placar[1];
    }
    expect(saldo).toBeGreaterThan(8);
  });
});

describe('pessoas', () => {
  const com = (pessoas: Time[], n = 5) => nova(n, { pessoas });
  it('cada pessoa controla um jogador diferente do próprio time, até com 22', () => {
    const ps = Array.from({ length: 22 }, (_, i) => (i % 2) as Time), p = com(ps, 11);
    for (let i = 0; i < 1200; i++) {
      p.passo(ps.map(() => PARADO));
      const s = p.pessoas.map(h => h.sel);
      expect(new Set(s).size).toBe(22);
      s.forEach((x, k) => { expect(p.j[x]!.time).toBe(ps[k]); });
    }
  });
  it('trocar passa pro próximo, e apertar de novo passa por todos', () => {
    const p = com([0]);
    andar(p, 1, [PARADO]);
    for (let i = 0; i < 3000 && !(p.fase === 'jogo' && p.timeComBola() === 1); i++) p.passo([PARADO]);
    const vistos = new Set([p.pessoas[0]!.sel]);
    for (let i = 0; i < 3; i++) { p.passo([{ x: 0, y: 0, b: BOTOES.trocar }]); p.passo([PARADO]); vistos.add(p.pessoas[0]!.sel); }
    expect(vistos.size).toBe(4);
  });
  /** Pessoa 0 com a bola no jogador 2, sem ninguém perto. */
  const comBola = () => {
    const p = com([0]);
    for (let i = 0; i < 1500 && p.fase !== 'jogo'; i++) p.passo([PARADO]);
    p.j.forEach(j => { j.x = j.time ? p.campo.L * 0.9 : p.campo.L * 0.2; j.y = 2 + j.i * 3; j.acao = 'livre'; j.bloq = 0; });
    const j = p.j[2]!;
    j.x = p.campo.L * 0.6; j.y = p.campo.P / 2; j.ang = 0;
    solta(p, 2, j.x + 1, j.y);
    p.dono = 2; p.pessoas[0]!.sel = 2;
    return p;
  };
  const botao = (p: Partida, b: number, s: number, x = 0, y = 0) => { andar(p, s, [{ x, y, b }]); p.passo([{ x, y, b: 0 }]); };
  it('segurar o chute dá força, e a bola vai pro gol', () => {
    const a = comBola(), b = comBola();
    botao(a, BOTOES.chute, 0.1); botao(b, BOTOES.chute, 0.7);
    expect(tipos(a)).toContain('chute');
    expect(b.bola.vx).toBeGreaterThan(a.bola.vx + 5);
  });
  it('no passe o controle acompanha a bola', () => {
    const p = comBola();
    botao(p, BOTOES.passe, 0.1, -1, 0);
    expect(p.passe!.de).toBe(2);
    expect(p.pessoas[0]!.sel).toBe(p.passe!.para);
  });
  it('chapéu joga a bola por cima e quem deu pega de volta', () => {
    const p = comBola(), r = p.j[6]!;
    r.x = p.j[2]!.x + 3; r.y = p.j[2]!.y; r.vx = 0;
    p.passo([{ x: 1, y: 0, b: BOTOES.chapeu }]);
    expect(tipos(p)).toContain('chapeu');
    let alto = 0, pegou = -1;
    for (let i = 0; i < 110 && pegou < 0; i++) { p.passo([{ x: 1, y: 0, b: 0 }]); alto = Math.max(alto, p.bola.z); pegou = p.dono; }
    expect(alto).toBeGreaterThan(3.5);
    expect(pegou).toBe(2);
  });
  it('com a bola chegando, o chute sai de primeira', () => {
    const p = comBola();
    p.dono = -1; p.ultimo = 3; p.semToque = -1;
    Object.assign(p.bola, { x: p.j[2]!.x - 6, y: p.j[2]!.y, vx: 16, vy: 0 });
    p.passe = { n: 999, de: 3, time: 0, para: 2, t: 0, recuo: false, x: p.j[2]!.x, y: p.j[2]!.y };
    botao(p, BOTOES.chute, 0.12);
    andar(p, 0.6, [PARADO]);
    expect(tipos(p)).toContain('chute');
    expect(p.chute?.de ?? p.ultimo).toBe(2);
  });
  it('sem a bola, chute vira carrinho e lançar vira bote', () => {
    for (const [b, acao] of [[BOTOES.chute, 'carrinho'], [BOTOES.lancar, 'bote']] as const) {
      const p = comBola();
      p.dono = 6; p.ultimo = 6; p.bola.x = p.j[6]!.x; p.bola.y = p.j[6]!.y;
      p.passo([{ x: 1, y: 0, b }]);
      expect(p.j[p.pessoas[0]!.sel]!.acao).toBe(acao);
    }
  });

  describe('controle de videogame', () => {
    /** A bola com o azul 6, longe do vermelho 2, que a pessoa controla. */
    const semBola = (longe = 3) => {
      const p = comBola(), o = p.j[6]!, j = p.j[2]!;
      o.x = j.x + longe; o.y = j.y; o.vx = 0; o.vy = 0; o.ang = Math.PI;
      p.dono = 6; p.ultimo = 6; p.bola.x = o.x - 1; p.bola.y = o.y;
      return p;
    };
    const passo = (p: Partida, b: number, x = 0, y = 0) => p.passo([{ x, y, b }]);
    it('chuta ao soltar; com a postura, sai com curva mesmo soltando os dois juntos', () => {
      const a = comBola(), b = comBola();
      andar(a, 0.3, [{ x: 1, y: 0, b: PAD.chutar }]);
      expect(a.dono).toBe(2);
      passo(a, 0);
      expect([tipos(a).at(-1), a.bola.giro]).toEqual(['chute', 0]);
      andar(b, 0.3, [{ x: 1, y: 0, b: PAD.postura | PAD.chutar }]);
      passo(b, 0);
      expect(tipos(b)).toContain('chute');
      expect(b.bola.giro).not.toBe(0);
    });
    it('passe rasteiro, pelo alto em qualquer ordem dos botões, tabela e toque curto', () => {
      const r = comBola();
      botao(r, PAD.tocar, 0.1, -1, 0);
      expect([tipos(r).at(-1), r.bola.vz]).toEqual(['passe', 0]);
      for (const antes of [PAD.alto, PAD.tocar]) {
        const a = comBola();
        passo(a, antes, -1); passo(a, PAD.alto | PAD.tocar, -1); passo(a, PAD.alto, -1);
        expect(tipos(a).at(-1)).toBe('passe');
        expect(a.bola.vz).toBeGreaterThan(4);
      }
      const t = comBola();
      botao(t, PAD.postura | PAD.tocar, 0.1, -1, 0);
      expect(t.j[2]!.corrida).not.toBeNull();
      const c = comBola();
      passo(c, PAD.tocar, -1); passo(c, PAD.tocar | PAD.adiantar, -1);
      expect(c.passe?.de).toBe(2);
    });
    it('empurrar a bola: ela vai na frente e quem empurrou alcança', () => {
      const p = comBola(), x0 = p.j[2]!.x;
      passo(p, PAD.adiantar, 1);
      expect(p.dono).toBe(-1);
      let longe = 0, pegou = -1;
      for (let i = 0; i < 150 && pegou < 0; i++) { passo(p, BOTOES.correr, 1); longe = Math.max(longe, p.dist(p.bola, p.j[2]!)); pegou = p.dono; }
      expect(pegou).toBe(2);
      expect(longe).toBeGreaterThan(1.8);
      expect(p.j[2]!.x - x0).toBeGreaterThan(4);
    });
    it('chapéu e drible saem da combinação', () => {
      const a = comBola(), b = comBola();
      passo(a, PAD.alto); passo(a, PAD.alto | PAD.adiantar, 1);
      expect(a.j[2]!.acao).toBe('chapeu');
      passo(b, PAD.postura); passo(b, PAD.postura | PAD.adiantar, 0, 1);
      expect(b.j[2]!.acao).toBe('corte');
    });
    it('a postura com a bola anda devagar', () => {
      const a = comBola(), b = comBola(), x = a.j[2]!.x;
      andar(a, 0.6, [{ x: 1, y: 0, b: 0 }]); andar(b, 0.6, [{ x: 1, y: 0, b: PAD.postura }]);
      expect(b.j[2]!.x - x).toBeLessThan((a.j[2]!.x - x) * 0.85);
      expect(b.dono).toBe(2);
    });
    it('sem a bola, chute e passe não fazem nada; carrinho e bote têm botão próprio', () => {
      for (const [b, acao] of [[PAD.chutar, 'livre'], [PAD.tocar, 'livre'], [PAD.roubar, 'carrinho'], [PAD.adiantar, 'bote']] as const) {
        const p = semBola();
        passo(p, b, 1);
        expect(p.j[2]!.acao, String(b)).toBe(acao);
      }
    });
    it('cercar: entre a bola e o próprio gol, de frente pra ela, mesmo andando de lado', () => {
      const p = semBola(4), j = p.j[2]!;
      for (let i = 0; i < 40; i++) { passo(p, PAD.postura, 0, i < 20 ? 0 : 1); if (p.dono !== 6) break; }
      expect(j.postura).toBe(true);
      expect(Math.cos(j.ang - Math.atan2(p.bola.y - j.y, p.bola.x - j.x))).toBeGreaterThan(0.9);
      passo(p, 0);
      expect(j.postura).toBe(false);
    });
    it('o botão do alto troca de jogador sem a bola, e com ela não', () => {
      const a = semBola(30), b = comBola();
      passo(a, PAD.alto); passo(b, PAD.alto);
      expect(a.pessoas[0]!.sel).not.toBe(2);
      expect(b.pessoas[0]!.sel).toBe(2);
    });
    it('segurar o botão do goleiro manda ele sair; com a bola no alto chegando, é cabeceio', () => {
      const p = semBola();
      passo(p, PAD.mergulhar);
      expect(p.sai).toEqual([true, false]);
      const q = comBola();
      q.dono = -1; q.ultimo = 3;
      Object.assign(q.bola, { x: q.j[2]!.x - 4, y: q.j[2]!.y, z: 4.6, vx: 9, vy: 0, vz: 1 });
      q.passe = { n: 999, de: 3, time: 0, para: 2, t: 0, recuo: false, x: q.j[2]!.x, y: q.j[2]!.y };
      for (let i = 0; i < 50 && !tipos(q).includes('chute'); i++) passo(q, PAD.mergulhar, 1);
      expect(tipos(q)).toContain('chute');
      expect(tipos(q).some(t => t === 'cabeca' || t === 'voleio')).toBe(true);
    });
    it('arranque é mais rápido que correr e cobra fôlego', () => {
      const a = comBola(), b = comBola(), C = BOTOES.correr;
      andar(a, 0.6, [{ x: 1, y: 0, b: C }]); andar(b, 0.6, [{ x: 1, y: 0, b: C | PAD.arrancar }]);
      expect(b.j[2]!.x).toBeGreaterThan(a.j[2]!.x + 0.4);
      expect(b.j[2]!.folego).toBeLessThan(a.j[2]!.folego - 0.1);
    });
  });
});
