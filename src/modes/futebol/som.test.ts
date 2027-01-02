import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { campoPara } from '../../futebol/campo';
import { Partida } from '../../futebol/partida';
import type { Atributos, Cenario, QuadroFut, TipoLance } from '../../futebol/tipos';
import { arquivosDe, BANCO, daAcao, receita, sonsDe, tensaoDe, type Som } from './som';

const PASTA = 'public/futebol/sons', SONS = Object.keys(BANCO) as Som[];
const at: Atributos = { vel: 60, chu: 60, pas: 60, dri: 60, def: 60, for: 60 }, time = Array.from({ length: 5 }, () => ({ at }));
const quadro = (m: Partial<QuadroFut> = {}): QuadroFut => ({
  ...new Partida({ times: [time, time], pessoas: [], semente: 1, duracao: 60, nivel: 'normal', faltas: true, impedimento: true, empate: 'empate' }).quadro(), fase: 'jogo', ...m,
});

describe('sons do futebol', () => {
  it('todo som tem arquivo, todo arquivo é usado e tem a origem anotada', () => {
    const arquivos = readdirSync(PASTA).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)).sort();
    expect(SONS.flatMap(arquivosDe).sort()).toEqual(arquivos);
    const creditos = readFileSync(`${PASTA}/creditos.txt`, 'utf8');
    for (const a of arquivos) expect(creditos, a).toContain(a);
  });
  it('a partida baixa pouco, e só o gol do cenário dela', () => {
    for (const c of ['quadra', 'arena', 'estadio'] as Cenario[]) {
      const s = sonsDe(c);
      expect(s.filter(x => x.startsWith('gol-'))).toEqual([`gol-${c}`]);
      expect(s.flatMap(arquivosDe).reduce((t, a) => t + statSync(`${PASTA}/${a}.mp3`).size, 0)).toBeLessThan(750_000);
    }
  });
  it('receita só usa som que existe, e bola forte soa mais alto', () => {
    const tipos: TipoLance[] = ['gol', 'golcontra', 'falta', 'amarelo', 'vermelho', 'impedimento', 'penalti', 'escanteio', 'trave', 'defesa', 'chapeu', 'caneta', 'corte', 'giro', 'bicicleta', 'desarme', 'inicio', 'intervalo', 'fim', 'chute', 'passe', 'quique', 'perdeu'];
    for (const c of ['quadra', 'arena', 'estadio'] as Cenario[]) for (const t of tipos) {
      const r = receita(t, 0.5, c);
      expect(r.length, t).toBeGreaterThan(0);
      for (const x of r) { expect(sonsDe(c), t).toContain(x.som); expect(x.vol).toBeLessThanOrEqual(1); }
    }
    expect(receita('chute', 1, 'arena')[0]!.vol).toBeGreaterThan(receita('chute', 0.1, 'arena')[0]!.vol);
    expect(receita('lateral', 1, 'arena')).toEqual([]);
  });
  it('a torcida sobe com a bola perto do gol e no pênalti', () => {
    const c = campoPara(5), bola = (x: number) => ({ ...quadro().bola, x, y: c.P / 2 });
    expect(tensaoDe(quadro({ bola: bola(c.L / 2) }), c)).toBe(0);
    expect(tensaoDe(quadro({ bola: bola(c.L * 0.95) }), c)).toBe(1);
    expect(tensaoDe(quadro({ bola: bola(c.L * 0.25) }), c)).toBeGreaterThan(0.2);
    expect(tensaoDe(quadro({ fase: 'penalti', bola: bola(c.L / 2) }), c)).toBeGreaterThan(0.8);
    expect(tensaoDe(quadro({ fase: 'meta', bola: bola(2) }), c)).toBe(0);
  });
  it('carrinho e tombo tocam uma vez, quando começam', () => {
    const a = quadro().j, b = a.map((j, i) => (i === 3 ? { ...j, acao: 'carrinho' as const } : i === 6 ? { ...j, acao: 'caido' as const } : j));
    expect(daAcao(a, b).map(x => [x.j, x.som.som])).toEqual([[3, 'carrinho'], [6, 'defesa']]);
    expect(daAcao(b, b)).toEqual([]);
    expect(daAcao(undefined, b)).toEqual([]);
  });
});
