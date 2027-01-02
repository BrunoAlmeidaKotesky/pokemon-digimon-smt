// Sons do futebol, sintetizados na hora (sem arquivo): apito, chute, quique, trave e torcida. Baixos e com mudo guardado
// no aparelho.
import { useSyncExternalStore } from 'react';
import type { TipoLance } from '../../futebol/tipos';

const CHAVE = 'pdx-futebol-som';
let mudo = (() => { try { return localStorage.getItem(CHAVE) === 'mudo'; } catch { return false; } })();
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export function silenciar(sim: boolean) {
  mudo = sim;
  try { localStorage.setItem(CHAVE, sim ? 'mudo' : 'som'); } catch { /* sem armazenamento */ }
  if (ctx) volume!.gain.setTargetAtTime(mudo ? 0 : VOLUME, ctx.currentTime, 0.02);
  ouvintes.forEach(f => f());
}
export const useMudo = () => useSyncExternalStore(assinar, () => mudo);

const VOLUME = 0.3;
let ctx: AudioContext | null = null, volume: GainNode | null = null, chiado: AudioBuffer | null = null;
/** O navegador só libera som depois de um toque ou tecla: chamar num gesto (repetir não custa). */
export function acordarSom() {
  if (typeof AudioContext === 'undefined') return;
  if (!ctx) {
    ctx = new AudioContext();
    volume = ctx.createGain();
    volume.gain.value = mudo ? 0 : VOLUME;
    volume.connect(ctx.destination);
    chiado = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = chiado.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
}

function envelope(g: GainNode, t: number, pico: number, ataque: number, dura: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(pico, t + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
}
function tom(tipo: OscillatorType, de: number, ate: number, pico: number, dura: number, atraso = 0) {
  if (!ctx || !volume) return;
  const t = ctx.currentTime + atraso, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(de, t);
  o.frequency.exponentialRampToValueAtTime(ate, t + dura);
  envelope(g, t, pico, 0.006, dura);
  o.connect(g).connect(volume);
  o.start(t); o.stop(t + dura + 0.02);
}
function ruido(freq: number, q: number, pico: number, ataque: number, dura: number, atraso = 0) {
  if (!ctx || !volume || !chiado) return;
  const t = ctx.currentTime + atraso, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = chiado; s.loop = true;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  envelope(g, t, pico, ataque, dura);
  s.connect(f).connect(g).connect(volume);
  s.start(t, Math.random()); s.stop(t + dura + 0.02);
}
/** apito de bolinha: dois tons próximos que batem */
function apito(dura: number, atraso = 0) {
  tom('square', 2350, 2300, 0.07, dura, atraso);
  tom('square', 2480, 2440, 0.07, dura, atraso);
  ruido(2600, 6, 0.1, 0.01, dura, atraso);
}
const torcida = (forca: number, dura: number) => { ruido(700, 0.7, 0.55 * forca, 0.18, dura); ruido(1500, 0.9, 0.3 * forca, 0.3, dura * 0.9); };

/** Toca o som de um lance. `forca`: 0 a 1 (velocidade da bola). */
export function tocarLance(t: TipoLance, forca = 0.6) {
  if (mudo || !ctx || ctx.state !== 'running') return;
  switch (t) {
    case 'chute': case 'voleio': case 'bicicleta': tom('sine', 190, 55, 0.5 + forca * 0.4, 0.13); ruido(1800, 0.8, 0.25 * forca, 0.003, 0.05); break;
    case 'passe': case 'cabeca': case 'chapeu': tom('sine', 210, 90, 0.3, 0.08); break;
    case 'quique': tom('sine', 150, 70, 0.1 + forca * 0.25, 0.08); break;
    case 'desarme': ruido(420, 0.8, 0.4, 0.01, 0.16); break;
    case 'trave': tom('triangle', 880, 840, 0.5, 0.5); tom('sine', 1420, 1380, 0.25, 0.4); torcida(0.35, 1.1); break;
    case 'defesa': tom('sine', 130, 60, 0.5, 0.12); torcida(0.35, 1.2); break;
    case 'gol': case 'golcontra': torcida(1, 3.4); apito(0.45, 0.25); break;
    case 'perdeu': torcida(0.5, 1.4); break;
    case 'falta': case 'impedimento': case 'penalti': case 'inicio': apito(0.32); break;
    case 'amarelo': case 'vermelho': torcida(0.25, 0.9); break;
    case 'escanteio': case 'lateral': case 'meta': apito(0.14); break;
    case 'intervalo': apito(0.2); apito(0.5, 0.3); break;
    case 'fim': apito(0.18); apito(0.18, 0.28); apito(0.7, 0.56); torcida(0.6, 2.4); break;
    default: break;
  }
}
