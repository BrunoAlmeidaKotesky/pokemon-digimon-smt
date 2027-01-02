import { describe, expect, it } from 'vitest';
import { BOTOES, PAD } from '../../futebol/tipos';
import { botaoApertado, dobrarCorrida, lerPad, MAPA_PADRAO, marcaDe, remapear, resolverDuplo, rotuloBotao, validarMapa, zonaMorta, type EstadoPad } from './gamepad';

const pad = (axes: number[], apertados: Record<number, number> = {}): EstadoPad => ({
  id: 'x', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: apertados[i] === 1, value: apertados[i] ?? 0 })),
});

describe('controle de videogame', () => {
  it('folga do analógico não anda; empurrão inteiro vale 1 em qualquer direção', () => {
    expect(zonaMorta(0.1, -0.12)).toEqual([0, 0]);
    expect(zonaMorta(NaN, 0)).toEqual([0, 0]);
    for (const a of [0, 0.7, 2, 4]) expect(Math.hypot(...zonaMorta(Math.cos(a), Math.sin(a)))).toBeCloseTo(1);
    const [x, y] = zonaMorta(0.5, 0.5);
    expect(x).toBeCloseTo(y);
    expect(Math.hypot(x, y)).toBeGreaterThan(0.5);
  });
  it('pra cima no analógico é pro fundo do campo, e o direcional também move', () => {
    expect(lerPad(pad([0, -1, 0, 0]), MAPA_PADRAO)).toMatchObject({ x: 0, y: 1, b: 0, direito: null, pausa: false });
    expect(lerPad(pad([0, 0], { 12: 1, 15: 1 }), MAPA_PADRAO).x).toBeCloseTo(Math.SQRT1_2);
  });
  it('botões do mapeamento padrão, gatilho pela metade e pausa', () => {
    expect(lerPad(pad([0, 0], { 4: 1, 7: 0.5 }), MAPA_PADRAO).b).toBe(BOTOES.correr | PAD.chutar);
    expect(lerPad(pad([0, 0], { 5: 1, 2: 1 }), MAPA_PADRAO).b).toBe(PAD.alto | PAD.tocar);
    expect(lerPad(pad([0, 0], { 7: 0.1 }), MAPA_PADRAO).b).toBe(0);
    expect(lerPad(pad([0, 0], { 9: 1 }), MAPA_PADRAO)).toMatchObject({ b: 0, pausa: true });
  });
  it('analógico direito devolve a direção do drible', () => {
    expect(lerPad(pad([0, 0, 0, -0.9]), MAPA_PADRAO).direito).toEqual([0, 1]);
    expect(lerPad(pad([0, 0, 0.3, 0]), MAPA_PADRAO).direito).toBeNull();
  });
  it('controle sem botões nem eixos não quebra', () => {
    expect(lerPad({ id: '', axes: [], buttons: [] }, MAPA_PADRAO)).toEqual({ x: 0, y: 0, b: 0, direito: null, pausa: false });
  });

  it('trocar um botão ocupado troca os dois de lugar; pausa e direcional não entram', () => {
    const m = remapear(MAPA_PADRAO, 'chutar', 2);
    expect(m).toMatchObject({ chutar: 2, tocar: 7 });
    expect(validarMapa(m)).toEqual(m);
    expect(remapear(MAPA_PADRAO, 'chutar', 9)).toBe(MAPA_PADRAO);
    expect(remapear(MAPA_PADRAO, 'chutar', 13)).toBe(MAPA_PADRAO);
    expect(botaoApertado(pad([], { 9: 1, 12: 1, 5: 1 }))).toBe(5);
  });
  it('mapa guardado estranho volta pro padrão', () => {
    // o último é o formato de antes de o controle ter os botões combinados
    const velho = { passe: 0, chute: 1, lancar: 2, enfiada: 3, trocar: 4, drible: 5, chapeu: 6, correr: 7, efeito: 10 };
    for (const m of [null, 'x', {}, { ...MAPA_PADRAO, tocar: 1 }, { ...MAPA_PADRAO, tocar: 99 }, { ...MAPA_PADRAO, tocar: '2' }, velho]) expect(validarMapa(m)).toEqual(MAPA_PADRAO);
  });

  it('correr duas vezes seguidas vira arranque até soltar; devagar, não', () => {
    const t = { on: false, desde: -1e9, dobro: false }, C = BOTOES.correr;
    expect([dobrarCorrida(C, t, 0), dobrarCorrida(C, t, 100), dobrarCorrida(0, t, 150)]).toEqual([C, C, 0]);
    expect([dobrarCorrida(C, t, 250), dobrarCorrida(C, t, 900), dobrarCorrida(0, t, 950)]).toEqual([C | PAD.arrancar, C | PAD.arrancar, 0]);
    expect(dobrarCorrida(C, t, 1000)).toBe(C);
    dobrarCorrida(0, t, 1100);
    expect(dobrarCorrida(C, t, 1500)).toBe(C);
  });

  it('trocar com a bola vira efeito, e continua efeito até soltar', () => {
    let r = resolverDuplo(BOTOES.trocar, { on: false, efeito: false }, true);
    expect(r.b).toBe(BOTOES.efeito);
    // passou a bola sem soltar o botão: não pode virar troca
    r = resolverDuplo(BOTOES.trocar | BOTOES.passe, r.duplo, false);
    expect(r.b).toBe(BOTOES.efeito | BOTOES.passe);
    r = resolverDuplo(0, r.duplo, false);
    r = resolverDuplo(BOTOES.trocar, r.duplo, false);
    expect(r.b).toBe(BOTOES.trocar);
  });

  it('nome dos botões pela marca', () => {
    expect(marcaDe('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect(marcaDe('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
    expect(marcaDe('Wireless Controller')).toBe('playstation');
    expect(marcaDe('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(marcaDe('USB Gamepad')).toBe('generico');
    expect([rotuloBotao('xbox', 0), rotuloBotao('playstation', 0), rotuloBotao('nintendo', 0), rotuloBotao('generico', 20)]).toEqual(['A', '✕', 'B', 'Botão 21']);
  });
});
