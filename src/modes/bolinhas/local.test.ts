import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CorridaView, EmpurraView, PilotosView } from '../../online/types';
import { app } from '../../state/app';
import { comecarLocal, local, mesaLocal, mudarLocal, nomesDasPessoas, sairLocal } from './local';

const lista = (p: string) => Array.from({ length: 12 }, (_, i) => ({ name: `${p}${i}`, img: `${p}${i}.png` }));
const cor = () => local.view!.game as CorridaView;
const pil = () => local.view!.game as PilotosView;
const emp = () => local.view!.game as EmpurraView;
const { host, player } = mesaLocal;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  app.lists.pokemon = lista('p');
  app.lists.digimon = lista('d');
  const pista = { tamanho: 'curta', dificuldade: 'facil', corridas: 1 } as const;
  mudarLocal({ modo: 'corrida', pessoas: 1, nomes: [], rivais: 3, nivel: 'normal', corrida: { ...local.cfg.corrida, ...pista, frs: ['pokemon', 'digimon'], x: 2 }, pilotos: { ...local.cfg.pilotos, ...pista, frs: ['pokemon', 'digimon'] },
    empurra: { ...local.cfg.empurra, frs: ['pokemon', 'digimon'], rodadas: 2, cpus: 3, nivel: 'normal', ritmo: 'rapido' } });
});
afterEach(() => { sairLocal(); vi.useRealTimers(); });

it('nomes: sozinho é "Você"; em grupo, sem repetir', () => {
  expect(nomesDasPessoas(local.cfg)).toEqual(['Você']);
  expect(nomesDasPessoas({ ...local.cfg, pessoas: 4, nomes: ['Ana', ' ', 'Ana'] })).toEqual(['Ana', 'Jogador 2', 'Ana 2', 'Jogador 4']);
});

it('sem franquia não começa e diz por quê', () => {
  mudarLocal({ corrida: { ...local.cfg.corrida, frs: [] } });
  comecarLocal();
  expect(local.view).toBeNull();
  expect(local.aviso).toBe('Escolha pelo menos uma franquia.');
});

it('corrida sozinho: escolhe, palpita, corre e pontua', () => {
  comecarLocal();
  expect(local.view!.me).toBe(local.view!.hostId);
  player.corEscolher(cor().jogo, 'pokemon', 'p1', true);
  player.corPronto(cor().jogo, true);
  expect(cor().passo).toBe('palpite');
  expect(cor().relogio).toBe(false);
  expect(cor().bolinhas).toHaveLength(6);
  player.corPalpite(cor().jogo, 1, [0, 1, 2]);
  expect(cor().passo).toBe('correr');
  expect(mesaLocal.palpites()).toEqual([]);
  // o relógio daqui fecha a corrida quando a última chega
  vi.advanceTimersByTime(200_000);
  expect(cor().passo).toBe('resultado');
  expect(cor().palpites).toHaveLength(1);
  host.next();
  expect(cor().passo).toBe('fim');
});

it('corrida em grupo: a vez passa de um pro outro, na escolha e no palpite', () => {
  mudarLocal({ pessoas: 3, nomes: ['Ana', 'Beto', 'Caio'] });
  comecarLocal();
  const daVez = () => local.view!.players.find(p => p.id === local.view!.me)?.name;
  for (const [i, nome] of ['Ana', 'Beto', 'Caio'].entries()) {
    expect(daVez()).toBe(nome);
    // as escolhas de quem já foi não aparecem pro próximo
    expect(cor().minhas).toEqual([]);
    player.corEscolher(cor().jogo, 'digimon', `d${i}`, true);
    player.corPronto(cor().jogo, true);
  }
  for (const [i, nome] of ['Ana', 'Beto', 'Caio'].entries()) {
    expect(daVez()).toBe(nome);
    expect(cor().meuPalpite).toBeNull();
    player.corPalpite(cor().jogo, 1, [i, i + 1, i + 2]);
  }
  expect(cor().passo).toBe('correr');
  expect(daVez()).toBeUndefined();
  expect(mesaLocal.palpites()).toEqual([{ nome: 'Ana', palpite: [0, 1, 2] }, { nome: 'Beto', palpite: [1, 2, 3] }, { nome: 'Caio', palpite: [2, 3, 4] }]);
  host.skip();
  expect(cor().passo).toBe('resultado');
  expect(cor().palpites).toHaveLength(3);
  expect(local.view!.me).toBe(local.view!.hostId);
});

it('pilotada: escolheu, larga; os adversários correm e chegam sozinhos', () => {
  mudarLocal({ modo: 'pilotos' });
  comecarLocal();
  player.pilEscolher(pil().jogo, 'pokemon', 'p1');
  player.pilPronto(pil().jogo, true);
  expect(pil().passo).toBe('correr');
  expect(pil().pilotos.map(p => p.nome === p.e.name)).toEqual([false, true, true, true]);
  vi.advanceTimersByTime(10_000);
  const pos = mesaLocal.lerOutros();
  expect([...pos.keys()]).toEqual(['cpu1', 'cpu2', 'cpu3']);
  expect(pos.get('cpu1')!.e[6]).toBeGreaterThan(10);
  // os três chegam, e a corrida continua esperando quem joga (sem os 30 segundos da sala)
  vi.advanceTimersByTime(65_000);
  expect(pil().pilotos.filter(p => p.ms !== null)).toHaveLength(3);
  expect(pil().passo).toBe('correr');
  expect(pil().fechando).toBe(false);
  player.pilChegou(pil().jogo, 1, 70_000);
  expect(pil().passo).toBe('resultado');
  expect(pil().resultado!.map(r => r.pontos)).toEqual([10, 8, 6, 5]);
  expect(pil().resultado![3]!.id).toBe('p1');
});

it('pilotada: ver o resultado antes de todos chegarem dá aos adversários o tempo que fariam', () => {
  mudarLocal({ modo: 'pilotos' });
  comecarLocal();
  player.pilPronto(pil().jogo, true);
  // sem escolher: "Correr com um sorteado"
  if (pil().passo === 'escolher') host.skip();
  vi.advanceTimersByTime(12_000);
  player.pilPos(pil().jogo, 1, [0, 0, 0, 0, 0, 0, 25]);
  host.skip();
  const r = pil().resultado!;
  expect(r.map(x => x.ms !== null)).toEqual([true, true, true, false]);
  expect(r[3]).toMatchObject({ id: 'p1', pontos: 0, progresso: 25 });
});

it('Empurra-empurra: escolheu, começa; parado a rodada acaba sozinha, e a próxima tem outra arena', () => {
  mudarLocal({ modo: 'empurra' });
  comecarLocal();
  player.empEscolher(emp().jogo, 'pokemon', 'p1');
  player.empPronto(emp().jogo, true);
  expect(emp()).toMatchObject({ passo: 'jogar', rodada: 1, rodadas: 2 });
  expect(emp().participantes.filter(p => p.cpu)).toHaveLength(3);
  expect(emp().participantes.find(p => !p.cpu)).toMatchObject({ id: 'p1', nome: 'Você', e: { name: 'p1' } });
  const { semente } = emp().arena!;
  vi.advanceTimersByTime(3000);
  expect(mesaLocal.empurra.quadro()!.x).toHaveLength(4);
  vi.advanceTimersByTime(80_000);
  expect(emp().passo).toBe('resultado');
  const r = emp().resultado!;
  expect(r.map(p => p.lugar)).toContain(1);
  expect(r.reduce((t, p) => t + p.pontos, 0)).toBeGreaterThanOrEqual(6);
  host.next();
  expect(emp()).toMatchObject({ passo: 'jogar', rodada: 2 });
  expect(emp().arena!.semente).not.toBe(semente);
  // desistir: cai agora, e o computador termina a briga na hora
  vi.advanceTimersByTime(5000);
  host.skip();
  expect(emp().passo).toBe('resultado');
  expect(emp().resultado!.find(p => p.id === 'p1')!.ms).not.toBeNull();
  expect(emp().resultado!.filter(p => p.ms === null).length).toBeLessThanOrEqual(1);
  host.next();
  expect(emp().passo).toBe('fim');
});

it('Empurra-empurra: o comando move a minha bolinha', () => {
  mudarLocal({ modo: 'empurra', empurra: { ...local.cfg.empurra, cpus: 1, nivel: 'calmo' } });
  comecarLocal();
  host.skip();
  const i = emp().participantes.findIndex(p => p.id === 'p1'), q = () => mesaLocal.empurra.quadro()!;
  while (q().k < 0) vi.advanceTimersByTime(50);
  const x0 = q().x[i]!, z0 = q().z[i]!, para = x0 > 0 ? -1 : 1;
  for (let t = 0; t < 15; t++) { vi.advanceTimersByTime(33); mesaLocal.empurra.comandar(emp().jogo, 1, para, 0, false); q(); }
  expect((q().x[i]! - x0) * para).toBeGreaterThan(0.4);
  expect(Math.abs(q().z[i]! - z0)).toBeLessThan(1);
});
