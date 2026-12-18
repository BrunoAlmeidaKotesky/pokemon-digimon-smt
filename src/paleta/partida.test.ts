import { describe, expect, it } from 'vitest';
import type { Entry } from '../types';
import {
  configPadrao, encerrar, esconder, media, notas, novaPartida, novaRodada, proxima, responder, rodadaAtual, temProxima, total,
} from './partida';
import { chaveRecorde, lerSalvo, registrarPartida, vazio } from './placar';
import { regioesDe } from './regioes';

const alvo = (name: string): Entry => ({ name, img: `https://x/${name}.png`, fr: 'pokemon' });
const REAL = [{ hex: '#d6302a', w: 0.6 }, { hex: '#1f6fd1', w: 0.4 }];
/** figura de 2 pixels, um de cada região */
const MAPA = regioesDe({ w: 2, h: 1, cor: Uint8Array.from([0, 1]), luz: Uint8Array.from([128, 128]), alfa: Uint8Array.from([255, 255]) }, [0, 1], REAL);
const rodada = (name: string) => novaRodada(alvo(name), `https://x/${name}.png`, REAL, MAPA);
const cfg = { ...configPadrao(['pokemon']), rodadas: 2, cores: 3, olhar: 5 };

describe('partida', () => {
  it('olhando → montando → resultado → próxima → ... → fim, somando as notas', () => {
    let p = novaPartida(cfg, rodada('Pikachu'));
    expect(p.fase).toBe('olhando');
    // responder antes de a imagem sumir não vale
    expect(responder(p, ['#d6302a', '#1f6fd1'])).toBe(p);
    p = esconder(p);
    expect(p.fase).toBe('montando');
    // casa i = região i: as cores certas na ordem trocada valem pouco
    expect(rodadaAtual(responder(p, ['#1f6fd1', '#d6302a'])).nota).toBeLessThan(1);
    p = responder(p, ['#d6302a', '#1f6fd1']);
    expect(p.fase).toBe('resultado');
    expect(rodadaAtual(p).nota).toBe(10);
    expect(rodadaAtual(p).pares!.map(x => x.nota)).toEqual([10, 10]);
    expect(rodadaAtual(p).mapa).toBe(MAPA);
    expect(temProxima(p)).toBe(true);
    // encerrar só depois da última
    expect(encerrar(p)).toBe(p);
    p = proxima(p, rodada('Charmander'));
    expect(p.fase).toBe('olhando');
    expect(p.rodadas).toHaveLength(2);
    p = responder(esconder(p), ['#000000', '#ffffff']);
    expect(temProxima(p)).toBe(false);
    expect(proxima(p, rodada('Bulbasaur'))).toBe(p);
    p = encerrar(p);
    expect(p.fim).toBe(true);
    expect(notas(p)).toHaveLength(2);
    expect(total(p)).toBeCloseTo(10 + notas(p)[1]!, 12);
    expect(media(p)).toBeCloseTo(total(p) / 2, 12);
    expect(notas(p)[1]!).toBeLessThan(3);
  });

  it('a configuração é copiada (mexer na tela depois não muda a partida)', () => {
    const c = { ...cfg, frs: ['pokemon', 'digimon'] };
    const p = novaPartida(c, rodada('Pikachu'));
    c.frs.push('lol');
    expect(p.cfg.frs).toEqual(['pokemon', 'digimon']);
  });

});

describe('placar (pdx-paleta-v1)', () => {
  it('leitura tolerante: lixo vira vazio; campos estranhos são ignorados', () => {
    expect(lerSalvo(null)).toEqual(vazio());
    expect(lerSalvo('x')).toEqual(vazio());
    const s = lerSalvo({
      cfg: { frs: ['pokemon', 3, 'lol'], rodadas: 7, cores: 5, olhar: 3 },
      recordes: { '4c-5s': { media: 7.5, total: 37.5, rodadas: 5, data: '2026-12-17' }, lixo: { media: 9 }, '3c-3s': { media: 'x' } },
      partidas: 4.7,
    });
    expect(s.cfg).toEqual({ frs: ['pokemon', 'lol'], rodadas: 5, cores: 5, olhar: 3 });
    expect(Object.keys(s.recordes)).toEqual(['4c-5s']);
    expect(s.partidas).toBe(4);
  });

  it('recorde por dificuldade (cores e segundos), pela média; empate não troca', () => {
    const c = { ...cfg, cores: 4, olhar: 5 };
    let r = registrarPartida(vazio(), c, [6, 8], '2026-12-17');
    expect(r.recorde).toBe(true);
    expect(r.anterior).toBeNull();
    expect(r.salvo.recordes[chaveRecorde(4, 5)]).toEqual({ media: 7, total: 14, rodadas: 2, data: '2026-12-17' });
    expect(r.salvo.partidas).toBe(1);
    r = registrarPartida(r.salvo, c, [7, 7, 7], '2026-12-18');
    expect(r.recorde).toBe(false);
    expect(r.salvo.recordes['4c-5s']!.data).toBe('2026-12-17');
    r = registrarPartida(r.salvo, { ...c, olhar: 3 }, [5], '2026-12-18');
    expect(r.recorde).toBe(true);
    expect(Object.keys(r.salvo.recordes).sort()).toEqual(['4c-3s', '4c-5s']);
    r = registrarPartida(r.salvo, c, [9, 8], '2026-12-19');
    expect(r.recorde).toBe(true);
    expect(r.anterior!.media).toBe(7);
    expect(r.salvo.partidas).toBe(4);
    // o salvo passa pela leitura sem perder nada
    expect(lerSalvo(JSON.parse(JSON.stringify(r.salvo)))).toEqual(r.salvo);
  });
});
