// Controle de videogame, parte pura: do estado que o navegador informa (mapeamento padrão) pro comando do futebol, com
// zona morta, botões trocáveis e o nome de cada botão conforme a marca do controle. Sem DOM: controles.ts liga isto ao
// navegador.
import { BOTOES, PAD, type Comando } from '../../futebol/tipos';

/** O pedaço de `Gamepad` que interessa. */
export interface EstadoPad {
  id: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}
/** O que cada botão do controle faz; o sentido muda com a bola, sem ela e em combinação (src/futebol/pessoas.ts). */
const BIT = {
  chutar: PAD.chutar, tocar: PAD.tocar, adiantar: PAD.adiantar, alto: PAD.alto, postura: PAD.postura, correr: BOTOES.correr,
  roubar: PAD.roubar, mergulhar: PAD.mergulhar, trocar: BOTOES.trocar,
} as const;
export type Funcao = keyof typeof BIT;
/** número do botão no controle pra cada função */
export type Mapa = Record<Funcao, number>;

export const MAPA_PADRAO: Mapa = { chutar: 7, tocar: 2, adiantar: 0, alto: 5, postura: 6, correr: 4, roubar: 1, mergulhar: 3, trocar: 11 };
export const FUNCOES = Object.keys(BIT) as Funcao[];
/** pausa (Start, Options, +): não dá pra trocar */
export const BOTAO_PAUSA = 9;
const DIRECIONAL = [12, 13, 14, 15];
/** botões que podem receber um comando */
export const trocavel = (n: number) => Number.isInteger(n) && n >= 0 && n <= 11 && n !== BOTAO_PAUSA;

/** O mapa guardado; qualquer coisa estranha (botão repetido, fora da faixa) volta pro padrão. */
export function validarMapa(m: unknown): Mapa {
  if (!m || typeof m !== 'object') return { ...MAPA_PADRAO };
  const o = m as Record<string, unknown>, out = {} as Mapa, usados = new Set<number>();
  for (const b of FUNCOES) {
    const n = o[b];
    if (typeof n !== 'number' || !trocavel(n) || usados.has(n)) return { ...MAPA_PADRAO };
    usados.add(n);
    out[b] = n;
  }
  return out;
}
/** Põe a função `b` no botão `n`; se outra já usava `n`, as duas trocam de lugar. */
export function remapear(m: Mapa, b: Funcao, n: number): Mapa {
  if (!trocavel(n)) return m;
  const out = { ...m, [b]: n }, outro = FUNCOES.find(x => x !== b && m[x] === n);
  if (outro) out[outro] = m[b];
  return out;
}

const ZONA_MORTA = 0.2, ZONA_CHEIA = 0.92;
/** Tira a folga do analógico pelo tamanho do empurrão (e não por eixo, que prenderia a direção nos quatro lados). */
export function zonaMorta(x: number, y: number): [number, number] {
  const q = Math.hypot(x, y);
  if (!(q > ZONA_MORTA)) return [0, 0];
  const t = Math.min(1, (q - ZONA_MORTA) / (ZONA_CHEIA - ZONA_MORTA));
  return [(x / q) * t, (y / q) * t];
}
/** botão apertado; os gatilhos são analógicos e nem todo navegador marca `pressed` no meio do curso */
const apertado = (p: EstadoPad, n: number) => { const b = p.buttons[n]; return !!b && (b.pressed || b.value > 0.35); };

export interface LeituraPad extends Comando {
  /** empurrão do analógico direito (drible na direção), ou null */
  direito: [number, number] | null;
  pausa: boolean;
}
/** y cresce pro fundo do campo, ao contrário do analógico (pra baixo = positivo). */
export function lerPad(p: EstadoPad, m: Mapa): LeituraPad {
  let [x, y] = zonaMorta(p.axes[0] ?? 0, -(p.axes[1] ?? 0));
  if (apertado(p, 12)) y += 1;
  if (apertado(p, 13)) y -= 1;
  if (apertado(p, 14)) x -= 1;
  if (apertado(p, 15)) x += 1;
  const q = Math.hypot(x, y);
  if (q > 1) { x /= q; y /= q; }
  let b = 0;
  for (const f of FUNCOES) if (apertado(p, m[f])) b |= BIT[f];
  const dx = p.axes[2] ?? 0, dy = -(p.axes[3] ?? 0), d = Math.hypot(dx, dy);
  return { x: x || 0, y: y || 0, b, direito: d > 0.6 ? [dx / d, dy / d] : null, pausa: apertado(p, BOTAO_PAUSA) };
}
/** Primeiro botão trocável apertado (-1 = nenhum): serve pra tela de trocar botões. */
export function botaoApertado(p: EstadoPad): number {
  return p.buttons.findIndex((_, n) => trocavel(n) && apertado(p, n));
}
/** Qualquer botão ou direção (pra saber quem está com o controle na mão). */
export const mexeu = (p: EstadoPad) => p.buttons.some((_, n) => apertado(p, n));

/** Correr apertado de novo logo depois de soltar: arranque, enquanto segurar. */
export interface Toques { on: boolean; desde: number; dobro: boolean }
export const TOQUE_DUPLO_MS = 320;
export function dobrarCorrida(b: number, t: Toques, agora: number): number {
  const on = (b & BOTOES.correr) !== 0;
  if (on && !t.on) { t.dobro = agora - t.desde < TOQUE_DUPLO_MS; t.desde = t.dobro ? -1e9 : agora; }
  t.on = on;
  return on && t.dobro ? b | PAD.arrancar : b;
}

/**
 * Trocar e efeito dividem o mesmo botão: com a bola não há quem trocar, então ele vira efeito. O sentido é decidido na
 * hora em que aperta e vale até soltar; senão, tocar a bola com ele apertado trocaria de jogador sem querer.
 */
export interface Duplo { on: boolean; efeito: boolean }
export function resolverDuplo(b: number, antes: Duplo, comBola: boolean): { b: number; duplo: Duplo } {
  const on = (b & BOTOES.trocar) !== 0;
  const duplo = { on, efeito: on && (antes.on ? antes.efeito : comBola) };
  return { b: duplo.efeito ? (b & ~BOTOES.trocar) | BOTOES.efeito : b, duplo };
}

// ---------- nomes dos botões ----------
export type Marca = 'xbox' | 'playstation' | 'nintendo' | 'generico';
export const NOME_MARCA: Record<Marca, string> = { xbox: 'Xbox', playstation: 'PlayStation', nintendo: 'Nintendo', generico: 'Controle' };
export function marcaDe(id: string): Marca {
  const s = id.toLowerCase();
  if (/054c|playstation|dualshock|dualsense|sony/.test(s) || s.startsWith('wireless controller')) return 'playstation';
  if (/057e|nintendo|switch|joy-?con/.test(s)) return 'nintendo';
  if (/045e|xbox|xinput|microsoft/.test(s)) return 'xbox';
  return 'generico';
}
// posição no mapeamento padrão: baixo, direita, esquerda, cima, ombros, gatilhos, centro, analógicos
const ROTULOS: Record<Marca, readonly string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'L3', 'R3'],
  generico: ['Baixo', 'Direita', 'Esquerda', 'Cima', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'L3', 'R3'],
};
export const rotuloBotao = (marca: Marca, n: number): string => (DIRECIONAL.includes(n) ? 'Direcional' : ROTULOS[marca][n] ?? `Botão ${n + 1}`);
