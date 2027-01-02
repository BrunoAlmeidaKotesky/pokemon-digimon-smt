// Sons do futebol: gravações de domínio público em public/futebol/sons (creditos.txt diz de onde veio cada uma), tocadas
// pelo Web Audio. Aqui fica o que toca em cada lance (receita, pura) e a torcida de fundo, que cresce com a bola perto do
// gol. Só baixa quando a partida abre e o som está ligado.
import { useSyncExternalStore } from 'react';
import type { Campo, Cenario, JogadorQ, Lance, QuadroFut, TipoLance } from '../../futebol/tipos';

/** quantas gravações há de cada som: `chute1.mp3`, `chute2.mp3`...; com uma só, o nome não leva número */
export const BANCO = {
  chute: 3, passe: 3, quique: 3, defesa: 3, trave: 2, rede: 1, carrinho: 1, apito: 1, 'apito-longo': 1,
  quase: 1, perdeu: 1, vaia: 1, ole: 3, palmas: 1, 'gol-quadra': 1, 'gol-arena': 1, 'gol-estadio': 1, torcida: 1, tensao: 1,
} as const;
export type Som = keyof typeof BANCO;
export const arquivosDe = (s: Som): string[] => (BANCO[s] === 1 ? [s] : Array.from({ length: BANCO[s] }, (_, i) => `${s}${i + 1}`));
/** O gol de outro cenário não precisa baixar. */
export const sonsDe = (c: Cenario) => (Object.keys(BANCO) as Som[]).filter(s => !s.startsWith('gol-') || s === `gol-${c}`);

// ---------- o que toca em cada lance ----------
export interface Toque { som: Som; vol: number; /** segundos de espera */ em?: number; /** velocidade: abaixo de 1, mais grave */ taxa?: number }
/** `forca`: 0 a 1, a velocidade da bola. */
export function receita(t: TipoLance, forca: number, cenario: Cenario): Toque[] {
  const gol: Som = `gol-${cenario}`;
  switch (t) {
    // cabeceio, voleio e bicicleta vêm junto de um 'chute' ou 'passe'
    case 'chute': return [{ som: 'chute', vol: 0.45 + 0.5 * forca }];
    case 'passe': return [{ som: 'passe', vol: 0.3 + 0.3 * forca }];
    case 'quique': return [{ som: 'quique', vol: 0.12 + 0.35 * forca }];
    case 'desarme': return [{ som: 'passe', vol: 0.5, taxa: 0.8 }];
    case 'chapeu': return [{ som: 'passe', vol: 0.35 }, { som: 'ole', vol: 0.75, em: 0.15 }];
    case 'caneta': return [{ som: 'passe', vol: 0.35 }, { som: 'ole', vol: 0.7, em: 0.1 }];
    case 'corte': case 'giro': return [{ som: 'ole', vol: 0.4, em: 0.1 }];
    case 'bicicleta': return [{ som: 'quase', vol: 0.4, em: 0.1 }];
    case 'trave': return [{ som: 'trave', vol: 0.9 }, { som: 'quase', vol: 0.8, em: 0.12 }];
    case 'defesa': return [{ som: 'defesa', vol: 0.5 + 0.4 * forca }, { som: 'quase', vol: 0.45 + 0.3 * forca, em: 0.1 }, { som: 'palmas', vol: 0.35, em: 1.2 }];
    case 'gol': case 'golcontra': return [{ som: 'rede', vol: 0.8, em: 0.05 }, { som: gol, vol: 1, em: 0.08 }, { som: 'apito-longo', vol: 0.3, em: 0.45 }];
    case 'perdeu': return [{ som: 'perdeu', vol: 0.8, em: 0.1 }];
    case 'falta': return [{ som: 'apito', vol: 0.45 }, { som: 'vaia', vol: 0.35, em: 0.35 }];
    case 'penalti': return [{ som: 'apito-longo', vol: 0.5 }, { som: 'quase', vol: 0.5, em: 0.5 }];
    case 'impedimento': return [{ som: 'apito', vol: 0.45 }, { som: 'perdeu', vol: 0.3, em: 0.3 }];
    case 'amarelo': return [{ som: 'vaia', vol: 0.5, em: 0.2 }];
    case 'vermelho': return [{ som: 'apito', vol: 0.45 }, { som: 'vaia', vol: 0.9, em: 0.3 }];
    case 'escanteio': return [{ som: 'palmas', vol: 0.4, em: 0.3 }];
    case 'inicio': return [{ som: 'apito', vol: 0.45 }];
    case 'intervalo': return [{ som: 'apito', vol: 0.45 }, { som: 'apito-longo', vol: 0.5, em: 0.65 }, { som: 'palmas', vol: 0.5, em: 1.4 }];
    case 'fim': return [{ som: 'apito', vol: 0.45 }, { som: 'apito', vol: 0.45, em: 0.6 }, { som: 'apito-longo', vol: 0.5, em: 1.2 }, { som: gol, vol: 0.6, em: 1.6 }];
    // lateral e tiro de meta não param o jogo: sem apito, como no campo
    default: return [];
  }
}
/** Carrinho e tombo não são lances: aparecem quando o jogador muda de ação. */
export function daAcao(antes: readonly JogadorQ[] | undefined, agora: readonly JogadorQ[]): { som: Toque; j: number }[] {
  const out: { som: Toque; j: number }[] = [];
  agora.forEach((j, i) => {
    const a = antes?.[i]?.acao;
    if (!a || a === j.acao) return;
    if (j.acao === 'carrinho') out.push({ som: { som: 'carrinho', vol: 0.5 }, j: i });
    else if (j.acao === 'caido') out.push({ som: { som: 'defesa', vol: 0.4, taxa: 0.7 }, j: i });
  });
  return out;
}
/** 0 a 1: o quanto o momento pede da torcida. */
export function tensaoDe(q: QuadroFut, c: Campo): number {
  if (q.fase === 'disputa' || q.fase === 'penalti') return 0.9;
  if (q.fase === 'gol') return 1;
  const d = Math.min(Math.hypot(q.bola.x, q.bola.y - c.P / 2), Math.hypot(c.L - q.bola.x, q.bola.y - c.P / 2)) / c.L;
  const perto = Math.max(0, Math.min(1, (0.36 - d) / 0.24));
  return q.fase === 'jogo' ? perto : q.fase === 'escanteio' || q.fase === 'falta' ? perto * 0.7 : 0;
}

// ---------- mudo, guardado no aparelho ----------
const CHAVE = 'pdx-futebol-som';
let mudo = (() => { try { return localStorage.getItem(CHAVE) === 'mudo'; } catch { return false; } })();
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export function silenciar(sim: boolean) {
  mudo = sim;
  try { localStorage.setItem(CHAVE, sim ? 'mudo' : 'som'); } catch { /* sem armazenamento */ }
  if (mesa) mesa.saida.gain.setTargetAtTime(mudo ? 0 : VOLUME, mesa.ctx.currentTime, 0.02);
  if (!mudo && cena) carregar(cena.campo.cenario);
  ouvintes.forEach(f => f());
}
export const useMudo = () => useSyncExternalStore(assinar, () => mudo);

// ---------- tocar ----------
const VOLUME = 0.8;
/** torcida de fundo: quadra pequena tem menos gente */
const PUBLICO: Record<Cenario, number> = { quadra: 0.22, arena: 0.34, estadio: 0.45 };
/** o arquivo de laço tem uma sobra repetida nas pontas, porque o MP3 põe silêncio nelas; a volta fica no meio */
const LACO = { torcida: 30, tensao: 22 } as const, SOBRA = 0.25;
/** segundos sem repetir: a torcida não vaia duas vezes ao mesmo tempo */
const DESCANSO: Partial<Record<Som, number>> = { ole: 3.5, quase: 2, vaia: 3, palmas: 4, perdeu: 3 };

let mesa: { ctx: AudioContext; saida: GainNode } | null = null;
const prontos = new Map<string, AudioBuffer>(), pedidos = new Map<string, Promise<void>>();
const ultimaVez = new Map<Som, number>(), ultimoArquivo = new Map<Som, string>();
let cena: { campo: Campo; fundo: Partial<Record<keyof typeof LACO, GainNode>>; fontes: AudioBufferSourceNode[]; antes: readonly JogadorQ[] | undefined; k: number; em: number; festa: number } | null = null;

function carregar(c: Cenario) {
  const { ctx } = mesa ?? {};
  if (!ctx) return;
  for (const a of sonsDe(c).flatMap(arquivosDe)) {
    if (pedidos.has(a)) continue;
    pedidos.set(a, fetch(`futebol/sons/${a}.mp3`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then(b => ctx.decodeAudioData(b)).then(b => { prontos.set(a, b); })
      // sem rede ou sem o formato: a partida segue sem este som, e a próxima tenta de novo
      .catch(() => { pedidos.delete(a); }));
  }
}
/** O navegador só libera som depois de um toque ou tecla: chamar num gesto (repetir não custa). */
export function acordarSom() {
  if (typeof AudioContext === 'undefined' || navigator.userActivation?.hasBeenActive === false) return;
  if (!mesa) {
    const ctx = new AudioContext(), saida = ctx.createGain(), teto = ctx.createDynamicsCompressor();
    saida.gain.value = mudo ? 0 : VOLUME;
    // gol, apito e torcida juntos não estouram
    teto.threshold.value = -8; teto.knee.value = 6; teto.ratio.value = 12; teto.attack.value = 0.003; teto.release.value = 0.2;
    saida.connect(teto).connect(ctx.destination);
    mesa = { ctx, saida };
  }
  if (mesa.ctx.state === 'suspended' && !document.hidden) void mesa.ctx.resume().catch(() => undefined);
  if (cena && !mudo) carregar(cena.campo.cenario);
}
/** A partida abriu: torcida no fundo até chamar o que isto devolve. */
export function entrarEmCampo(campo: Campo): () => void {
  const minha = cena = { campo, fundo: {}, fontes: [], antes: undefined, k: -1, em: 0, festa: 0 };
  acordarSom();
  // aba escondida: o desenho para, e a torcida também
  const visivel = () => { if (mesa) void (document.hidden ? mesa.ctx.suspend() : mesa.ctx.resume()).catch(() => undefined); };
  document.addEventListener('visibilitychange', visivel);
  return () => {
    document.removeEventListener('visibilitychange', visivel);
    const fontes: AudioBufferSourceNode[] = minha.fontes, fundo: GainNode[] = Object.values(minha.fundo);
    if (mesa) {
      const t = mesa.ctx.currentTime;
      fundo.forEach(g => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.15); });
      fontes.forEach(s => s.stop(t + 1));
    }
    if (cena === minha) cena = null;
  };
}
const lado = (x: number, c: Campo) => Math.max(-0.6, Math.min(0.6, (x / c.L - 0.5) * 1.2));

function tocar(t: Toque, pan = 0) {
  if (!mesa || mudo || mesa.ctx.state !== 'running') return;
  const { ctx, saida } = mesa, agora = ctx.currentTime, espera = DESCANSO[t.som];
  if (espera && agora - (ultimaVez.get(t.som) ?? -99) < espera) return;
  // nunca a mesma gravação duas vezes seguidas
  const todas = arquivosDe(t.som).filter(a => prontos.has(a)), novas = todas.filter(a => a !== ultimoArquivo.get(t.som));
  const lista = novas.length ? novas : todas, nome = lista[Math.floor(Math.random() * lista.length)];
  if (!nome) return;
  ultimaVez.set(t.som, agora); ultimoArquivo.set(t.som, nome);
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = prontos.get(nome)!;
  s.playbackRate.value = (t.taxa ?? 1) * (t.som.startsWith('apito') ? 1 : 0.94 + Math.random() * 0.12);
  g.gain.value = t.vol;
  s.connect(g);
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(saida); } else g.connect(saida);
  s.start(agora + (t.em ?? 0));
}
/** Toca o som de um lance. `forca`: 0 a 1 (velocidade da bola). */
export function tocarLance(l: Lance, forca = 0.6) {
  if (!cena) return;
  const c = cena.campo;
  if (l.tipo === 'gol' || l.tipo === 'golcontra') cena.festa = 1;
  for (const t of receita(l.tipo, forca, c.cenario)) tocar(t, lado(l.x, c));
}
/** A torcida de fundo e os sons do corpo: chamar a cada quadro. */
export function acompanhar(q: QuadroFut, dt: number) {
  if (!cena || !mesa) return;
  const c = cena.campo;
  for (const { som, j } of daAcao(cena.antes, q.j)) tocar(som, lado(q.j[j]!.x, c));
  cena.antes = q.j;
  cena.festa = Math.max(0, cena.festa - dt / 9);
  const agora = mesa.ctx.currentTime;
  if (agora - cena.em < 0.12 && agora >= cena.em) return;
  const pausado = q.k === cena.k;
  cena.em = agora; cena.k = q.k;
  for (const nome of Object.keys(LACO) as (keyof typeof LACO)[]) {
    const b = prontos.get(nome);
    if (!b || cena.fundo[nome]) continue;
    const s = mesa.ctx.createBufferSource(), g = mesa.ctx.createGain();
    s.buffer = b; s.loop = true; s.loopStart = SOBRA; s.loopEnd = SOBRA + LACO[nome];
    g.gain.value = 0;
    s.connect(g).connect(mesa.saida);
    s.start(0, SOBRA + Math.random() * LACO[nome]);
    cena.fundo[nome] = g; cena.fontes.push(s);
  }
  const p = PUBLICO[c.cenario] * (pausado ? 0.4 : 1), t = Math.max(tensaoDe(q, c), cena.festa);
  cena.fundo.torcida?.gain.setTargetAtTime(p * (1 + 0.4 * t), agora, 0.5);
  // sobe depressa e desce devagar
  cena.fundo.tensao?.gain.setTargetAtTime(p * 1.5 * t * t, agora, t > 0.5 ? 0.35 : 0.9);
}
