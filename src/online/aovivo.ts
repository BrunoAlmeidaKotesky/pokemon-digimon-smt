// Ao vivo (só online): na vez de cada um, o host sorteia um personagem; quem desenha vê o nome e a imagem, os outros
// veem os traços chegando ao vivo (pelo canal de operações do quadro, fora do estado da sala) e chutam o nome.
// Acertou: pontos (quanto antes, mais: 10, 8, 6... até 4) e o desenhista ganha 2 por acerto. O chute certo não
// aparece pra ninguém; chute errado aparece pra todos; "quase" (uma ou duas letras de diferença, ou o nome no meio do
// chute) só pra quem chutou.
// Quem já acertou (e o desenhista) conversa só entre si. A vez acaba quando todos acertam ou o tempo acaba; aí mostra
// quem era por alguns segundos e passa pro próximo sozinho. Enquanto ninguém acertou, quem desenha pode trocar o
// personagem (trocas.ts): quadro novo pra todos (outro canal), dica e tempo da vez do começo.
// Tudo puro: sorteio só com ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import type { Entry, FranchiseKey } from '../types';
import type { AoVivoGame, AoVivoMsg, AoVivoView, Ctx, OnlineConfig, RoomState } from './types';
import { sortearOutro, TROCAS_MAX, trocaSozinho, type TrocaIO } from './trocas';
import { limparLivre } from './texto';

export const AV_TEMPOS = [60, 80, 100, 120, 150] as const;
export const AV_RODADAS = { min: 1, max: 5, def: 2 } as const;
export const AV_MIN_JOGADORES = 2;
/** quanto tempo mostra quem era antes da próxima vez */
export const AV_REVELAR_MS = 5000;
const MAX_MSGS = 80;
const MAX_TEXTO = 120;
export const AV_PADRAO: OnlineConfig['aovivo'] = { frs: ['pokemon', 'digimon'], rodadas: AV_RODADAS.def, tempo: 80, dicas: true };

export interface AvIO extends TrocaIO {
  label: (k: FranchiseKey) => string;
}

/** segundos aceitos por vez (a tela oferece AV_TEMPOS; dentro do Desenho vale o tempo dele) */
const tempoValido = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 20 && x <= 600;
export function avSettings(c: Partial<OnlineConfig['aovivo']> | null | undefined): OnlineConfig['aovivo'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...AV_PADRAO.frs];
  const r = c?.rodadas;
  return {
    frs,
    rodadas: typeof r === 'number' && Number.isFinite(r) ? Math.min(AV_RODADAS.max, Math.max(AV_RODADAS.min, Math.round(r))) : AV_RODADAS.def,
    tempo: tempoValido(c?.tempo) ? c.tempo : AV_PADRAO.tempo,
    dicas: typeof c?.dicas === 'boolean' ? c.dicas : AV_PADRAO.dicas,
  };
}

/**
 * O canal (quadro ao vivo) do turno: o runtime repassa os traços por ele. `base` separa as partidas do Desenho e
 * `troca` (o personagem trocado) abre um quadro novo na mesma vez.
 */
export const canalAoVivo = (turno: number, base = '', troca = 0) => `${base}${troca > 0 ? `t${troca}-` : ''}av:${turno}`;

/** minúsculas, sem acento, só letras e números */
export const normalNome = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Formas aceitas do nome: inteiro, e sem o que vem entre parênteses ("Bomb (FF VII)" aceita "bomb"). */
function formasDoNome(nome: string): string[] {
  const inteiro = normalNome(nome);
  const sem = normalNome(nome.replace(/\([^)]*\)/g, ''));
  return [...new Set([inteiro, sem].filter(Boolean))];
}
/** Distância de edição, com duas letras vizinhas trocadas valendo uma ("pikahcu"), até um limite (pra não gastar à toa). */
function distancia(a: string, b: string, limite = 3): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  let antes: number[] = [];
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(ant[j]! + 1, atual[j - 1]! + 1, ant[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, antes[j - 2]! + 1);
      atual.push(v);
      menor = Math.min(menor, v);
    }
    if (menor > limite) return limite + 1;
    antes = ant;
    ant = atual;
  }
  return ant[b.length]!;
}
/** Pra comparar com outro nome exato: como normalNome, mas os símbolos ficam ("Nidoran♀" não é "Nidoran♂"). */
const chaveNome = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\p{S}]/gu, '');
/** Os nomes de uma lista da franquia, prontos pra comparar (a lista é grande e não muda: fica guardado). */
const nomesDasListas = new WeakMap<readonly { name: string }[], { normais: Set<string>; chaves: Set<string> }>();
function nomesDa(lista: readonly { name: string }[]) {
  let n = nomesDasListas.get(lista);
  if (!n) {
    n = { normais: new Set(lista.flatMap(x => formasDoNome(x.name))), chaves: new Set(lista.map(x => chaveNome(x.name))) };
    nomesDasListas.set(lista, n);
  }
  return n;
}
/** Quantas palavras vizinhas o chute junta no máximo, pra achar o nome numa frase. */
const MAX_JUNTAS = 6;

/**
 * O chute: 'certo', 'quase' (só quem chutou vê) ou 'errado' (aparece pra todos).
 * - Certo: o nome, ou uma frase com o nome inteiro ("acho que é charizard", "é o mr mime"): uma palavra do chute, ou
 *   uma sequência delas, é o nome. Com a lista da franquia (`lista`), outro personagem não conta: o chute que é
 *   exatamente outro nome dela ("Porygon-Z" quando é o Porygon), ou a frase em que o nome faz parte de outro nome
 *   ("é o porygon z", "mr mime" quando é o Mime).
 * - Quase: não acertou, mas o nome aparece no chute ("pikachuuu", "é o pikachuu", "megacharizard"), ou o chute (ou
 *   uma palavra dele, ou palavras vizinhas juntas) fica a uma letra do nome (duas, em nome comprido): mostrar pra
 *   todos entregaria a resposta.
 */
export function avaliarChute(chute: string, nome: string, lista?: readonly { name: string }[] | null): 'certo' | 'quase' | 'errado' {
  const c = normalNome(chute);
  if (!c) return 'errado';
  const formas = formasDoNome(nome);
  const outros = lista?.length ? nomesDa(lista) : null;
  const k = chaveNome(chute);
  const outroExato = !!outros && outros.chaves.has(k) && k !== chaveNome(nome) && k !== chaveNome(nome.replace(/\([^)]*\)/g, ''));
  const ehOutro = (x: string) => !!outros && outros.normais.has(x) && !formas.includes(x);
  const palavras = chute.split(/[^\p{L}\p{N}]+/u).map(normalNome).filter(Boolean);
  const junto = (i: number, j: number) => palavras.slice(i, j + 1).join('');
  /** o trecho i..j faz parte de um trecho maior (até 3 palavras pra cada lado) que é outro personagem */
  const dentroDeOutro = (i: number, j: number) => {
    if (!outros) return false;
    for (let a = Math.max(0, i - 3); a <= i; a++) {
      for (let b = j; b < Math.min(palavras.length, j + 4); b++) if ((a !== i || b !== j) && ehOutro(junto(a, b))) return true;
    }
    return false;
  };
  if (!outroExato) {
    if (formas.includes(c)) return 'certo';
    for (let i = 0; i < palavras.length; i++) {
      for (let j = i; j < palavras.length && j - i < MAX_JUNTAS; j++) if (formas.includes(junto(i, j)) && !dentroDeOutro(i, j)) return 'certo';
    }
  }
  // errou: se o nome aparece no chute, ou quase (letra a mais, a menos ou trocada), só quem chutou vê
  if (formas.some(f => f.length >= 3 && c.includes(f))) return 'quase';
  const perto = (x: string) => formas.some(f => f.length >= 4 && distancia(x, f, 2) <= (f.length >= 8 ? 2 : 1));
  if (perto(c)) return 'quase';
  for (let i = 0; i < palavras.length; i++) {
    for (let j = i; j < palavras.length && j - i < MAX_JUNTAS; j++) if (perto(junto(i, j))) return 'quase';
  }
  return 'errado';
}

/** o chute ou a conversa: a mesma limpeza dos outros textos livres (sem nada visível, vira vazio e é ignorado) */
const limparTexto = (s: string) => limparLivre(s, MAX_TEXTO);

const jogo = (s: RoomState): AoVivoGame | null => (s.game?.mode === 'aovivo' ? s.game : null);
const online = (s: RoomState) => s.players.filter(p => p.online);
const somar = (g: AoVivoGame, id: string, n: number) => { g.placar[id] = (g.placar[id] ?? 0) + n; };
/** joga a vez: estava na sala quando ela começou (quem entra no meio assiste e chuta a partir da próxima) */
const joga = (g: AoVivoGame, id: string) => !g.participantes || g.participantes.includes(id);
/** quem chuta agora: quem joga a vez e está no ar, menos o desenhista */
const chutadores = (s: RoomState, g: AoVivoGame) => online(s).filter(p => p.id !== g.desenhista && joga(g, p.id));
const acertou = (g: AoVivoGame, id: string) => g.acertos.some(a => a.id === id);

export function startAoVivo(s: RoomState, ctx: Ctx, io: AvIO): boolean {
  const cfg = avSettings(s.cfg.aovivo);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (online(s).length < AV_MIN_JOGADORES) return aviso(`O Ao vivo precisa de pelo menos ${AV_MIN_JOGADORES} jogadores no ar.`);
  const g: AoVivoGame = {
    mode: 'aovivo', frs: cfg.frs, rodadas: cfg.rodadas, tempo: cfg.tempo, dicas: cfg.dicas,
    rodada: 1, turno: 0, base: '', ordem: s.players.map(p => p.id), vez: -1, desenhista: '', alvo: null as unknown as Entry,
    passo: 'desenhar', inicio: 0, prazo: 0, letras: [], acertos: [], msgs: [], nMsg: 1,
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
    historico: [], trocas: 0,
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  if (!proximaVez(s, g, ctx, io)) g.passo = 'fim';
  return true;
}

/** Passa pro próximo desenhista no ar (as voltas contam pela ordem da sala); false = acabaram as rodadas. */
function proximaVez(s: RoomState, g: AoVivoGame, ctx: Ctx, io: AvIO): boolean {
  const on = new Set(online(s).map(p => p.id));
  for (let tentativas = 0; tentativas <= g.ordem.length; tentativas++) {
    g.vez++;
    if (g.vez >= g.ordem.length) {
      g.vez = 0;
      g.rodada++;
    }
    if (g.rodada > g.rodadas) return false;
    const id = g.ordem[g.vez] as string;
    if (on.has(id)) {
      abrirVez(s, g, id, ctx, io);
      return true;
    }
  }
  return false;
}

function abrirVez(s: RoomState, g: AoVivoGame, desenhista: string, ctx: Ctx, io: AvIO) {
  const frs = g.frs.filter(k => ctx.lists[k]?.length);
  const k = frs[Math.floor(ctx.rand() * frs.length)] ?? (g.frs[0] as string);
  const list = ctx.lists[k] ?? [];
  if (list.length) g.alvo = io.sortear(s, ctx, k, list);
  g.turno++;
  g.trocas = 0;
  g.desenhista = desenhista;
  g.participantes = s.players.map(p => p.id);
  g.acertos = [];
  comecarVez(g, ctx);
  msg(g, { de: '', nome: '', texto: `${g.apelidos[desenhista] ?? '?'} está desenhando.`, tipo: 'chat' });
}

/** O relógio e a dica da vez, do começo (vez nova, ou o personagem trocado). */
function comecarVez(g: AoVivoGame, ctx: Ctx) {
  g.passo = 'desenhar';
  g.inicio = ctx.now;
  g.prazo = ctx.now + g.tempo * 1000;
  // a dica revela letras (não espaços nem pontuação) nesta ordem
  g.letras = shuffle([...g.alvo.name].flatMap((c, i) => (/[\p{L}\p{N}]/u.test(c) ? [i] : [])), ctx.rand);
}

/**
 * Quem desenha troca o personagem, na vez dele e enquanto ninguém acertou (até TROCAS_MAX por vez): quadro novo
 * (o canal muda), dica e tempo do começo. Evita os já desenhados e `usados` (das partidas anteriores do Desenho).
 */
export function avTrocar(s: RoomState, a: { id: string; vez: number; troca: number }, ctx: Ctx, io: AvIO, usados: readonly Entry[] = []): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.id !== g.desenhista || a.vez !== g.turno || a.troca !== g.trocas) return false;
  if (g.trocas >= TROCAS_MAX || g.acertos.length > 0) return false;
  const novo = sortearOutro(s, ctx, io, g.frs, g.alvo, [...g.historico.map(h => h.alvo), ...usados]);
  if (!novo) return false;
  g.alvo = novo;
  g.trocas++;
  comecarVez(g, ctx);
  msg(g, { de: '', nome: '', texto: `${g.apelidos[g.desenhista] ?? '?'} trocou o personagem: quadro e dica do começo.`, tipo: 'chat' });
  return true;
}

function msg(g: AoVivoGame, m: Omit<AoVivoMsg, 'n'>) {
  g.msgs.push({ n: g.nMsg++, ...m });
  if (g.msgs.length > MAX_MSGS) g.msgs.splice(0, g.msgs.length - MAX_MSGS);
}

function revelar(g: AoVivoGame, ctx: Ctx) {
  g.passo = 'revelar';
  g.prazo = ctx.now + AV_REVELAR_MS;
  g.historico.push({ turno: g.turno, desenhista: g.desenhista, alvo: { ...g.alvo }, acertos: g.acertos.length });
  msg(g, { de: '', nome: '', texto: `Era ${g.alvo.name}.`, tipo: 'chat' });
}

/**
 * Chute ou conversa. Quem ainda não acertou chuta; quem já sabe (e o desenhista) conversa entre si. `listas`: as da
 * franquia inteira (sem o filtro da sala), pra outro personagem não contar como acerto.
 */
export function avPalpite(s: RoomState, a: { id: string; turno: number; texto: string }, ctx: Ctx, listas: Ctx['lists'] = ctx.lists): boolean {
  const g = jogo(s);
  const p = s.players.find(x => x.id === a.id);
  const texto = typeof a.texto === 'string' ? limparTexto(a.texto) : '';
  if (!g || !p || !texto || g.passo === 'fim') return false;
  if (g.passo !== 'desenhar' || a.turno !== g.turno) {
    msg(g, { de: p.id, nome: p.name, texto, tipo: 'chat' });
    return true;
  }
  if (p.id === g.desenhista || acertou(g, p.id)) {
    msg(g, { de: p.id, nome: p.name, texto, tipo: 'sabe' });
    return true;
  }
  const lista = listas[g.alvo.fr] ?? null;
  // quem entrou no meio da vez só assiste: a mensagem vai como conversa (e, se tiver o nome ou quase, ele some)
  if (!joga(g, p.id)) {
    msg(g, { de: p.id, nome: p.name, texto: avaliarChute(texto, g.alvo.name, lista) !== 'errado' ? '•••' : texto, tipo: 'chat' });
    return true;
  }
  const r = avaliarChute(texto, g.alvo.name, lista);
  if (r === 'certo') {
    const pontos = Math.max(4, 10 - 2 * g.acertos.length);
    g.acertos.push({ id: p.id, pontos });
    somar(g, p.id, pontos);
    somar(g, g.desenhista, 2);
    msg(g, { de: p.id, nome: p.name, texto: `${p.name} acertou! (+${pontos})`, tipo: 'acerto' });
    if (chutadores(s, g).every(x => acertou(g, x.id))) revelar(g, ctx);
    return true;
  }
  msg(g, { de: p.id, nome: p.name, texto, tipo: r === 'quase' ? 'quase' : 'chute' });
  return true;
}

/** Relógio do host: acabou o tempo de desenhar (revela), ou acabou a revelação (próxima vez). */
export function avTempo(s: RoomState, ctx: Ctx, io: AvIO): boolean {
  const g = jogo(s);
  if (!g || ctx.now < g.prazo) return false;
  if (g.passo === 'desenhar') {
    revelar(g, ctx);
    return true;
  }
  if (g.passo === 'revelar') {
    if (!proximaVez(s, g, ctx, io)) g.passo = 'fim';
    return true;
  }
  return false;
}

/** O host pula: revela agora (desenhando) ou vai pra próxima vez (revelando). */
export function avPular(s: RoomState, ctx: Ctx, io: AvIO): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo === 'desenhar') {
    revelar(g, ctx);
    return true;
  }
  if (g.passo === 'revelar') {
    if (!proximaVez(s, g, ctx, io)) g.passo = 'fim';
    return true;
  }
  return false;
}

/** Alguém entrou, voltou, caiu ou saiu: entra no placar e na ordem; o desenhista sumiu ou todos já acertaram: revela. */
export function avMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    if (!g.ordem.includes(p.id)) g.ordem.push(p.id);
  }
  if (g.passo !== 'desenhar') return;
  const desenhistaNoAr = online(s).some(p => p.id === g.desenhista);
  const cs = chutadores(s, g);
  if (!desenhistaNoAr || (cs.length > 0 && cs.every(x => acertou(g, x.id)))) revelar(g, ctx);
}

/**
 * O runtime pergunta: este jogador pode mandar traços pra este canal agora? `atrasado`: a vez acabou de ser revelada
 * e o traço que estava no meio ainda chega (o runtime decide a margem de tempo).
 */
export function avPodeDesenhar(s: RoomState, pid: string, canal: string, atrasado = false): boolean {
  const g = jogo(s);
  return !!g && (g.passo === 'desenhar' || (atrasado && g.passo === 'revelar')) && g.desenhista === pid &&
    canal === canalAoVivo(g.turno, g.base, g.trocas);
}

/**
 * Quantas letras da dica já apareceram: metade do tempo, 1 (se o nome tiver mais de uma); 70%, até 2; 85%, até 3, sem
 * passar de um terço do nome e sem nunca diminuir. O relógio do host manda o estado de novo quando isto muda.
 */
export function avLetrasAbertas(g: AoVivoGame, now: number): number {
  if (!g.dicas || !g.alvo) return 0;
  const frac = g.passo === 'desenhar' ? Math.min(1, Math.max(0, (now - g.inicio) / (g.prazo - g.inicio || 1))) : 1;
  const total = g.letras.length;
  const n1 = frac >= 0.5 ? Math.min(1, total - 1) : 0;
  const n2 = frac >= 0.7 ? Math.max(n1, Math.min(2, Math.floor(total / 3))) : n1;
  return Math.max(0, frac >= 0.85 ? Math.max(n2, Math.min(3, Math.floor(total / 3))) : n2);
}

/** Dica: "_ _ a _ _" com as letras que já apareceram (avLetrasAbertas), espaços visíveis. */
function dica(g: AoVivoGame, now: number): string {
  const nome = [...g.alvo.name];
  const abertas = new Set(g.letras.slice(0, avLetrasAbertas(g, now)));
  return nome.map((c, i) => (/[\p{L}\p{N}]/u.test(c) ? (abertas.has(i) ? c : '_') : c)).join(' ');
}

export function avView(s: RoomState, g: AoVivoGame, pid: string, now: number): AoVivoView {
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const naSala = new Set(s.players.map(p => p.id));
  const sabe = pid === g.desenhista || acertou(g, pid) || g.passo !== 'desenhar';
  return {
    mode: 'aovivo',
    canal: canalAoVivo(g.turno, g.base, g.trocas),
    rodadas: g.rodadas,
    rodada: Math.min(g.rodada, g.rodadas),
    turno: g.turno,
    tempo: g.tempo,
    passo: g.passo,
    restante: g.passo === 'fim' ? 0 : Math.max(0, g.prazo - now),
    desenhista: g.desenhista,
    souDesenhista: pid === g.desenhista,
    alvo: sabe && g.alvo ? { ...g.alvo } : null,
    dica: g.alvo && g.passo === 'desenhar' ? dica(g, now) : '',
    franquia: g.alvo?.fr ?? '',
    acertei: acertou(g, pid),
    assisto: g.passo === 'desenhar' && pid !== g.desenhista && !joga(g, pid),
    acertos: g.acertos.map(a => ({ id: a.id, nome: apelido(a.id), pontos: a.pontos })),
    chutadores: chutadores(s, g).length,
    // conversa de quem já sabe só pra quem sabe; "quase" só pra quem chutou
    msgs: g.msgs.filter(m => (m.tipo === 'sabe' ? sabe : m.tipo === 'quase' ? m.de === pid : true)).map(m => ({ ...m })),
    placar: Object.keys(g.placar)
      .filter(id => naSala.has(id) || (g.placar[id] ?? 0) > 0)
      .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
      .sort((x, y) => y.pontos - x.pontos),
    historico: g.historico.map(h => ({ ...h, desenhista: apelido(h.desenhista), alvo: { ...h.alvo } })),
    // quem desenha troca o personagem enquanto ninguém acertou
    troca: pid === g.desenhista && g.passo === 'desenhar' && !g.acertos.length ? trocaSozinho(g.trocas, g.turno) : null,
  };
}
