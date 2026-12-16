// Texto livre que os jogadores escrevem nos modos de desenho (chat do Desenho, texto do Telefone sem fio): sai o que
// não aparece na tela, pra ninguém mandar um texto "vazio" que passa como válido.

/**
 * Some do texto: caracteres de controle, de direção do texto, de largura zero (U+200B, U+200C, U+2060 a U+2064,
 * U+FEFF, U+180E, hífen suave) e os que parecem um espaço, mas contam como letra ou símbolo (Braille vazio U+2800 e os
 * preenchimentos do hangul U+3164, U+115F, U+1160 e U+FFA0). O U+200D fica: ele junta os emojis compostos.
 */
const INVISIVEL = /[\p{Cc}\u00AD\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u2800\u3164\u115F\u1160\uFFA0]/gu;
/** algo que aparece: nem espaço, nem formatação (como o U+200D), nem marca solta (acento, seletor de variação) */
const VISIVEL = /[^\s\p{Cf}\p{M}]/u;

/**
 * Espaços viram um só, sem o que não aparece, sem sobra nas pontas, até `max` caracteres (contados por caractere: não
 * corta emoji no meio). Sem nada visível, devolve ''.
 */
export function limparLivre(s: string, max: number): string {
  const plano = s.replace(/\s/g, ' ').replace(INVISIVEL, '').replace(/ +/g, ' ').trim();
  const t = Array.from(plano).slice(0, max).join('').trim();
  return VISIVEL.test(t) ? t : '';
}
