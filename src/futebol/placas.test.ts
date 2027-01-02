import { describe, expect, it } from 'vitest';
import { validarRegras } from './jogo';
import { LIMITES_PLACAS, limparPlacas, placasPadrao } from './placas';

describe('placas em volta do campo', () => {
  it('limpa espaços, tira vazias e repetidas e corta o que passa do tamanho', () => {
    expect(limparPlacas(['  Padaria   do Zé ', '', 'PADARIA DO ZE', 7, 'x'.repeat(60)])).toEqual(['Padaria do Zé', 'x'.repeat(LIMITES_PLACAS.maxTexto)]);
  });
  it('emoji e acento passam', () => { expect(limparPlacas(['Pastel da Dona Lurdes 🥟', 'PROMOÇÃO'])).toEqual(['Pastel da Dona Lurdes 🥟', 'PROMOÇÃO']); });
  it('sem nada que preste, as padrão; placas demais, só as primeiras', () => {
    for (const x of [undefined, null, 'oi', [], ['', '  ']]) expect(placasPadrao(limparPlacas(x))).toBe(true);
    expect(limparPlacas(Array.from({ length: 40 }, (_, i) => `Placa ${i}`))).toHaveLength(LIMITES_PLACAS.max);
  });
  it('configuração antiga, sem placas, ganha as padrão', () => {
    const antiga = { n: 7, minutos: 3 };
    expect(placasPadrao(validarRegras(antiga).placas)).toBe(true);
    expect(validarRegras({ ...antiga, placas: [' Oi '] }).placas).toEqual(['Oi']);
  });
});
