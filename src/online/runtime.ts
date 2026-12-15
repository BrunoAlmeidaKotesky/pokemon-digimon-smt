// Runtime do modo online: liga o transporte (PeerJS ou local) à lógica pura da sala.
// No host: guarda o RoomState, aplica as ações (reduce) e manda a visão de cada um. No jogador: mantém a conexão,
// reconecta quando cai e guarda a última visão recebida. A tela lê `online` e chama as funções daqui.
import { useSyncExternalStore } from 'react';
import type { ClientMsg, HostEndpoint, HostMsg, Link, OnlineConfig, RoomState, RoomView, Transport } from './types';
import { TransportError } from './types';
import { createRoom, canJoin, reduce, DEFAULT_CONFIG } from './room';
import { viewFor } from './view';
import { parseClientMsg, parseHostMsg, cleanName } from './protocol';
import { pickTransport } from './transport';
import { app, setOnlineKey } from '../state/app';
import * as customs from '../customs/store';
import { applyOp } from '../customs/model';
import type { CustomOp } from '../customs/types';
import { fontesCarregadas, pedirGrupo } from '../adivinha/dados';
import { grupoDe } from '../adivinha/grupos';
import { DES_GRACA_MS } from './desenho';
import { guardarArtes, limparArtes } from './artes';

// ---------- parâmetros da página ----------
const params = new URLSearchParams(location.search);
const LOCAL = params.get('transporte') === 'local';
/** `?jogador=N` separa a identidade de várias abas no mesmo navegador (só pra testes com o transporte local). */
const SUFIXO = LOCAL && params.get('jogador') ? '-' + params.get('jogador') : '';
const T = LOCAL
  ? { ping: 400, timeout: 2500, retry: 400, tries: 8 }
  : { ping: 4000, timeout: 12000, retry: 2000, tries: 25 };

const ID_KEY = 'pdx-online-id' + SUFIXO, NAME_KEY = 'pdx-online-nome' + SUFIXO, CFG_KEY = 'pdx-online-cfg';
const ls = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } },
};
/** Senha deste aparelho (só fica aqui; o host a troca por um id público do jogador, que todos veem). */
function myId() {
  let id = ls.get(ID_KEY);
  if (!id) { id = crypto.randomUUID().slice(0, 18); ls.set(ID_KEY, id); }
  return id;
}

// ---------- estado da tela ----------
export type Stage = 'fora' | 'conectando' | 'host' | 'jogador';
export const online = {
  stage: 'fora' as Stage,
  /** erro na tela de entrada */
  error: '',
  /** aviso de conexão dentro da sala (reconectando, sem servidor de convites) */
  banner: '',
  /** motivo de a sala ter acabado pra este jogador (host saiu, removido...) */
  ended: '',
  view: null as RoomView | null,
  /** quando a última visão chegou (Date.now deste aparelho): o relógio da vez do Adivinha conta a partir daqui */
  recebido: 0,
  code: params.get('sala')?.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) ?? '',
  name: ls.get(NAME_KEY) ?? '',
  transport: (LOCAL ? 'local' : 'peerjs') as Transport['name'],
};
let version = 0;
const listeners = new Set<() => void>();
function emit() { version++; listeners.forEach(l => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useOnline() { useSyncExternalStore(subscribe, () => version); return online; }

const transport = pickTransport();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const roomLink = (code: string) => {
  const u = new URL(location.href);
  u.search = '';
  if (LOCAL) u.searchParams.set('transporte', 'local');
  u.searchParams.set('sala', code);
  return u.toString();
};
function setUrlRoom(code: string | null) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('sala', code); else u.searchParams.delete('sala');
  history.replaceState(null, '', u.toString());
}

/** Texto de erro de transporte pra quem está tentando entrar. */
export function errorText(e: unknown, code: string): string {
  const kind = e instanceof TransportError ? e.kind : null;
  switch (kind) {
    case 'sala-nao-existe': return `Não achei a sala ${code}. Confira o código. Se a sala existia, o host fechou a página e ela acabou.`;
    case 'p2p-bloqueado': return 'Achei a sala, mas não consegui conectar ao aparelho do host (tentei 3 vezes). Algumas redes (Wi-Fi de empresa ou escola, alguns 4G) bloqueiam conexão direta entre aparelhos. Tente outra rede (por exemplo, trocar o Wi-Fi pelo 4G) ou configure um servidor TURN em "Problemas de conexão?".';
    case 'rede': return 'Não consegui falar com o servidor de convites (PeerJS). Confira a internet e tente de novo.';
    case 'navegador': return 'Este navegador não tem suporte a conexão direta (WebRTC). Tente o Chrome, o Firefox ou o Safari atualizados.';
    case 'codigo-em-uso': return 'Não consegui criar a sala (código em uso). Tente de novo.';
    default: return 'Não consegui conectar: ' + (e instanceof Error ? e.message : String(e));
  }
}

// ---------- host ----------
let room: RoomState | null = null;
let endpoint: HostEndpoint | null = null;
const links = new Map<string, Link>();       // id do jogador -> conexão
const lastSeen = new Map<string, number>();  // id do jogador -> última mensagem
const tokens = new Map<string, string>();    // senha do aparelho -> id público do jogador
const publicId = () => crypto.randomUUID().slice(0, 12);
let hostTimer: ReturnType<typeof setInterval> | null = null;
/** Adivinha e Batizado: confere várias vezes por segundo se o tempo (da vez, de escrever) acabou */
let advTimer: ReturnType<typeof setInterval> | null = null;

const ctx = () => ({
  rand: Math.random, now: Date.now(), lists: app.lists, labels: Object.fromEntries(customs.getMine().map(f => [f.key, f.label])),
  adivinha: fontesCarregadas(),
});
/** Última configuração do host, mas o voto secreto e a roleta sempre começam desligados. */
function loadCfg(): OnlineConfig {
  let saved: Partial<OnlineConfig> = {};
  try { saved = (JSON.parse(ls.get(CFG_KEY) ?? 'null') as Partial<OnlineConfig> | null) ?? {}; } catch { /* configuração ilegível */ }
  return { ...DEFAULT_CONFIG, ...saved, secret: false, roulette: false, customEdit: false };
}
function send(link: Link, msg: HostMsg) { try { link.send(msg); } catch { /* conexão já caiu */ } }
// ---------- Desenho: as imagens ficam aqui (fora do estado da sala) e vão uma vez por partida ----------
/** imagem de cada desenho recebido: "partida:id do autor" -> data URL */
const artesHost = new Map<string, string>();
/** pacotes já mandados (partida -> imagens pela chave anônima), pra quem entrar ou voltar depois */
const pacotes = new Map<number, { chave: string; data: string }[]>();
/** Recebe o desenho de um jogador: a sala só conta; a imagem fica aqui se a sala aceitou. */
function receberDesenho(pid: string, partida: number, data: string) {
  if (!room) return;
  const antes = room;
  room = reduce(room, { type: 'desenho', id: pid, partida }, ctx());
  if (room === antes) return;
  artesHost.set(`${partida}:${pid}`, data);
  broadcast();
}
/** Quando a votação (ou o resultado direto) de uma partida abre, as imagens vão pra todos, uma vez. */
function mandarDesenhos() {
  const g = room?.game;
  if (g?.mode !== 'desenho' || (g.passo !== 'votar' && g.passo !== 'resultado') || pacotes.has(g.partida)) return;
  const lista = Object.entries(g.chaves).flatMap(([id, chave]) => {
    const data = artesHost.get(`${g.partida}:${id}`);
    return data ? [{ chave, data }] : [];
  });
  pacotes.set(g.partida, lista);
  guardarArtes(g.partida, lista);
  for (const link of links.values()) send(link, { t: 'desenhos', partida: g.partida, lista });
}

function broadcast() {
  if (!room) return;
  mandarDesenhos();
  const now = Date.now();
  for (const [pid, link] of links) send(link, { t: 'state', view: viewFor(room, pid, now) });
  online.view = viewFor(room, room.hostId, now);
  online.recebido = now;
  emit();
}
function dispatch(a: Parameters<typeof reduce>[1]) {
  if (!room) return;
  room = reduce(room, a, ctx());
  broadcast();
}

function acceptLink(link: Link) {
  let pid: string | null = null;
  link.onMessage(raw => {
    const msg = parseClientMsg(raw);
    if (!msg || !room) return;
    if (pid) lastSeen.set(pid, Date.now());
    if (msg.t === 'hello') {
      const name = cleanName(msg.name);
      // mesmo aparelho (senha conhecida) volta pro mesmo lugar; senão, id novo (ou o de quem caiu com o mesmo apelido)
      const known = tokens.get(msg.id);
      const check = canJoin(room, known && room.players.some(p => p.id === known) ? known : publicId(), name);
      if (!check.ok) { send(link, { t: 'reject', reason: check.reason }); setTimeout(() => link.close(), 300); return; }
      if (check.id === room.hostId) { send(link, { t: 'reject', reason: 'Esse aparelho já é o host desta sala.' }); setTimeout(() => link.close(), 300); return; }
      pid = check.id;
      tokens.set(msg.id, pid);
      const old = links.get(pid);
      // a mesma pessoa entrou de novo (outra aba ou aparelho): a conexão antiga sai sem tentar voltar
      if (old && old !== link) { send(old, { t: 'replaced' }); setTimeout(() => old.close(), 300); }
      links.set(pid, link);
      lastSeen.set(pid, Date.now());
      send(link, { t: 'welcome', id: pid });
      send(link, { t: 'customs', list: customs.getMine() });
      // Desenho: quem entra ou volta recebe as imagens das partidas que já foram pra votação
      for (const [partida, lista] of pacotes) send(link, { t: 'desenhos', partida, lista });
      dispatch({ type: 'join', id: pid, name });
      return;
    }
    if (!pid) return;
    if (msg.t === 'vote') dispatch({ type: 'vote', id: pid, seq: msg.seq, idx: msg.idx });
    else if (msg.t === 'pick') dispatch({ type: 'pick', id: pid, round: msg.round, att: msg.att, idx: msg.idx });
    else if (msg.t === 'chute') dispatch({ type: 'chute', id: pid, rodada: msg.rodada, nome: msg.nome });
    else if (msg.t === 'nome') dispatch({ type: 'nome', id: pid, rodada: msg.rodada, nome: msg.nome });
    else if (msg.t === 'desenho') receberDesenho(pid, msg.partida, msg.data);
    else if (msg.t === 'votoDesenho') dispatch({ type: 'votoDesenho', id: pid, partida: msg.partida, chave: msg.chave });
    else if (msg.t === 'chat') dispatch({ type: 'chat', id: pid, texto: msg.texto });
    else if (msg.t === 'custom') { if (room.cfg.customEdit) customs.setMine(applyOp(customs.getMine(), msg.op)); }
    else if (msg.t === 'leave') { links.delete(pid); dispatch({ type: 'leave', id: pid }); link.close(); }
  });
  link.onClose(() => {
    if (pid && links.get(pid) === link) { links.delete(pid); dispatch({ type: 'online', id: pid, online: false }); }
  });
}

// franquias customizadas do host: mudou, manda pra todos (juntando mudanças seguidas) e atualiza a visão
let customsTimer: ReturnType<typeof setTimeout> | null = null;
let customsSent = customs.getMine();
customs.subscribe(() => {
  if (!room || customs.getMine() === customsSent) return;
  if (customsTimer) clearTimeout(customsTimer);
  customsTimer = setTimeout(() => {
    customsTimer = null;
    customsSent = customs.getMine();
    for (const link of links.values()) send(link, { t: 'customs', list: customsSent });
    broadcast();
  }, 250);
});

export async function hostRoom(name: string) {
  const nome = cleanName(name);
  if (!nome) { online.error = 'Escolha um apelido.'; emit(); return; }
  online.name = nome; ls.set(NAME_KEY, nome);
  online.stage = 'conectando'; online.error = ''; online.ended = ''; emit();
  let lastErr: unknown = null;
  for (let tentativa = 0; tentativa < 5 && !endpoint; tentativa++) {
    try { endpoint = await transport.host(newCode()); } catch (e) {
      lastErr = e;
      if (!(e instanceof TransportError && e.kind === 'codigo-em-uso')) break;
    }
  }
  if (!endpoint) { online.stage = 'fora'; online.error = errorText(lastErr, ''); emit(); return; }
  room = createRoom(endpoint.code, { id: publicId(), name: nome }, loadCfg());
  online.code = endpoint.code; online.stage = 'host'; online.banner = '';
  endpoint.onLink(acceptLink);
  endpoint.onTrouble(ok => {
    online.banner = ok ? '' : 'Sem conexão com o servidor de convites. Quem já está na sala continua jogando, mas ninguém novo consegue entrar até a conexão voltar.';
    emit();
  });
  hostTimer = setInterval(() => {
    const now = Date.now();
    for (const [pid, link] of links) {
      send(link, { t: 'ping' });
      if (now - (lastSeen.get(pid) ?? now) > T.timeout) link.close();
    }
  }, T.ping);
  advTimer = setInterval(() => {
    const g = room?.game;
    if (g?.mode === 'adivinha' && g.passo === 'chute' && g.vez && g.tempo > 0 && Date.now() >= g.prazo) dispatch({ type: 'tempo' });
    if (g?.mode === 'batizado' && g.passo === 'nomear' && g.tempo > 0 && Date.now() >= g.prazo) dispatch({ type: 'tempo' });
    if (g?.mode === 'desenho') {
      const agora = Date.now();
      if ((g.passo === 'olhar' && agora >= g.prazo) ||
        (g.passo === 'desenhar' && (g.tempo > 0 || g.encerrando) && agora >= g.prazo + DES_GRACA_MS)) dispatch({ type: 'tempo' });
    }
  }, 250);
  broadcast();
}

/** Ações do host (a tela só mostra os botões pro host). */
export const host = {
  config: (patch: Partial<OnlineConfig>) => {
    dispatch({ type: 'config', patch });
    if (room) ls.set(CFG_KEY, JSON.stringify(room.cfg));
  },
  /** Adivinha: antes, garante o catálogo (e os emojis) da franquia escolhida */
  start: async () => {
    const g = room?.cfg.mode === 'adivinha' ? grupoDe(room.cfg.adivinha?.grupo ?? '') : undefined;
    if (g) await pedirGrupo(g);
    // Desenho: as imagens do jogo anterior não valem mais
    if (room?.cfg.mode === 'desenho') { artesHost.clear(); pacotes.clear(); limparArtes(); }
    dispatch({ type: 'start' });
  },
  lobby: () => dispatch({ type: 'lobby' }),
  close: () => dispatch({ type: 'close' }),
  spin: () => dispatch({ type: 'spin' }),
  next: () => dispatch({ type: 'next' }),
  /** Draft: segue sem quem ainda não terminou de escolher; Adivinha: revela o secreto e fecha a rodada */
  skip: () => dispatch({ type: 'skip' }),
  kick: (pid: string) => {
    const link = links.get(pid);
    if (link) { send(link, { t: 'kicked' }); links.delete(pid); setTimeout(() => link.close(), 300); }
    dispatch({ type: 'kick', id: pid });
  },
};

function endHost() {
  for (const link of links.values()) send(link, { t: 'closed' });
  const ep = endpoint;
  setTimeout(() => { ep?.close(); }, 150);
  links.clear(); lastSeen.clear(); tokens.clear();
  artesHost.clear(); pacotes.clear(); limparArtes();
  if (hostTimer) clearInterval(hostTimer);
  if (advTimer) clearInterval(advTimer);
  hostTimer = null; advTimer = null; endpoint = null; room = null;
}

// ---------- jogador ----------
let link: Link | null = null;
let clientTimer: ReturnType<typeof setInterval> | null = null;
let lastHostMsg = 0;
let retrying = false;
let leaving = false;

function clientSend(msg: ClientMsg) { if (link) { try { link.send(msg); } catch { /* caiu */ } } }

async function connect(code: string): Promise<void> {
  const l = await transport.join(code);
  link = l;
  lastHostMsg = Date.now();
  l.onMessage(raw => {
    const msg = parseHostMsg(raw);
    if (!msg || link !== l) return;
    lastHostMsg = Date.now();
    switch (msg.t) {
      case 'welcome': break;
      case 'customs': customs.setRoom(msg.list); break;
      case 'desenhos': guardarArtes(msg.partida, msg.lista); break;
      case 'state': online.view = msg.view; online.recebido = Date.now(); online.stage = 'jogador'; online.banner = ''; emit(); break;
      case 'reject': finish('', msg.reason); break;
      case 'kicked': finish('O host removeu você da sala.'); break;
      case 'closed': finish('A sala acabou: o host encerrou a sala ou fechou a página.'); break;
      case 'replaced': finish('Você entrou nesta sala por outra aba ou aparelho, então esta aba saiu da sala.'); break;
      case 'ping': break;
    }
  });
  l.onClose(() => { if (link === l) { link = null; if (!leaving && online.stage === 'jogador') lost(); } });
  clientSend({ t: 'hello', id: myId(), name: online.name });
}

/** Sai da sala do lado do jogador. `ended` = aviso na tela da sala; `error` = erro na tela de entrada. */
function finish(ended: string, error = '') {
  leaving = true;
  const l = link; link = null;
  l?.close();
  if (clientTimer) clearInterval(clientTimer);
  clientTimer = null;
  online.ended = ended; online.error = error; online.banner = '';
  if (!ended) { online.stage = 'fora'; online.view = null; }
  customs.setRoom(null);
  limparArtes();
  setUrlRoom(null);
  emit();
}

async function lost() {
  if (retrying) return;
  retrying = true;
  online.banner = 'A conexão com o host caiu. Tentando reconectar…'; emit();
  let ultimo: unknown = null;
  for (let i = 0; i < T.tries && !leaving && !link; i++) {
    await new Promise(r => setTimeout(r, i ? T.retry : 100));
    if (leaving || link) break;
    try { await connect(online.code); break; } catch (e) {
      if (e instanceof TransportError && e.kind === 'sala-nao-existe') { retrying = false; finish('A sala acabou: o host saiu ou fechou a página.'); return; }
      ultimo = e;
    }
  }
  retrying = false;
  if (!link && !leaving) {
    online.banner = '';
    const p2p = ultimo instanceof TransportError && (ultimo.kind === 'p2p-bloqueado' || ultimo.kind === 'rede');
    finish('Não consegui reconectar. ' + (p2p ? errorText(ultimo, online.code) : 'O host pode ter saído ou a internet caiu.'));
  }
}

export async function joinRoom(code: string, name: string) {
  const c = code.toUpperCase().replace(/[^A-Z]/g, '');
  const nome = cleanName(name);
  if (c.length !== 4) { online.error = 'O código da sala tem 4 letras.'; emit(); return; }
  if (!nome) { online.error = 'Escolha um apelido.'; emit(); return; }
  online.code = c; online.name = nome; ls.set(NAME_KEY, nome);
  online.stage = 'conectando'; online.error = ''; online.ended = ''; online.banner = ''; leaving = false; emit();
  try { await connect(c); } catch (e) {
    online.stage = 'fora'; online.error = errorText(e, c); emit(); return;
  }
  setUrlRoom(c);
  clientTimer = setInterval(() => {
    if (!link) return;
    clientSend({ t: 'ping' });
    if (Date.now() - lastHostMsg > T.timeout) { const l = link; link = null; l.close(); lost(); }
  }, T.ping);
}

export const player = {
  vote: (seq: number, idx: number) => {
    if (online.stage === 'host' && room) dispatch({ type: 'vote', id: room.hostId, seq, idx });
    else clientSend({ t: 'vote', seq, idx });
  },
  /** franquias customizadas do host: pedido de mudança (só vale se o host deixar) */
  custom: (op: CustomOp) => {
    if (online.stage === 'host') customs.setMine(applyOp(customs.getMine(), op));
    else clientSend({ t: 'custom', op });
  },
  /** Draft: escolha secreta */
  pick: (round: number, att: number, idx: number) => {
    if (online.stage === 'host' && room) dispatch({ type: 'pick', id: room.hostId, round, att, idx });
    else clientSend({ t: 'pick', round, att, idx });
  },
  /** Adivinha: chute na minha vez */
  chute: (rodada: number, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'chute', id: room.hostId, rodada, nome });
    else clientSend({ t: 'chute', rodada, nome });
  },
  /** Desenho: o meu desenho da partida (imagem em data URL) */
  desenho: (partida: number, data: string) => {
    if (online.stage === 'host' && room) receberDesenho(room.hostId, partida, data);
    else clientSend({ t: 'desenho', partida, data });
  },
  /** Desenho: voto num desenho, pela chave anônima */
  votoDesenho: (partida: number, chave: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'votoDesenho', id: room.hostId, partida, chave });
    else clientSend({ t: 'votoDesenho', partida, chave });
  },
  /** Desenho: mensagem no chat */
  chat: (texto: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'chat', id: room.hostId, texto });
    else clientSend({ t: 'chat', texto });
  },
  /** Batizado: o nome que dei pro bicho */
  nome: (rodada: number, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'nome', id: room.hostId, rodada, nome });
    else clientSend({ t: 'nome', rodada, nome });
  },
};

/** Sair (jogador) ou encerrar a sala (host). */
export function leave() {
  if (online.stage === 'host') endHost();
  else { clientSend({ t: 'leave' }); finish(''); }
  online.stage = 'fora'; online.view = null; online.ended = ''; online.banner = '';
  setUrlRoom(null);
  emit();
}
/** Depois de a sala acabar: volta pra tela de entrada. */
export function dismiss() { online.stage = 'fora'; online.view = null; online.ended = ''; emit(); }

// fechar a página: o host avisa todo mundo que a sala acabou; o jogador avisa que saiu do ar
addEventListener('pagehide', () => {
  if (online.stage === 'host') endHost();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && online.stage === 'jogador' && !link && !leaving) lost();
});

/** Entrar automático quando a página abre com ?sala= e já tem apelido salvo. */
export function autoJoin() {
  if (online.code && online.name && online.stage === 'fora') joinRoom(online.code, online.name);
}
export const IS_LOCAL = LOCAL;

// teclado na aba Online: 1-9 votam; R gira a roleta (host, com a roleta nas rodadas ligada)
setOnlineKey(e => {
  const v = online.view;
  const g = v?.game;
  // Adivinha e Desenho: o teclado é do campo de chute, do quadro e do chat
  if (g?.mode === 'adivinha' || g?.mode === 'desenho') return;
  // Batizado: 1 e 2 votam no duelo; R gira a roleta (host, com a roleta ligada). Fora do duelo, o teclado é do campo do nome
  if (g?.mode === 'batizado') {
    const d = g.duelo;
    if (d && !d.resultado && (d.possoVotar ?? !d.souAutor) && (e.key === '1' || e.key === '2')) player.vote(d.seq, +e.key - 1);
    if (d && !d.resultado && (e.key === 'r' || e.key === 'R') && online.stage === 'host' && v?.cfg.roulette) host.spin();
    return;
  }
  if (g?.mode === 'draft' && g.step === 'pick') {
    const n = +e.key;
    if (g.me && !g.me.skipped && g.me.fi != null && n >= 1 && n <= g.me.opts.length) player.pick(g.round, g.me.att, n - 1);
    return;
  }
  if (!v?.vote || v.vote.result) return;
  const n = +e.key;
  if (v.vote.pos) {
    // Ranking: 1-9 votam nas posições 1 a 9 e o 0 na 10ª (só as livres)
    const pos = e.key === '0' ? 9 : n - 1;
    if (/^[0-9]$/.test(e.key) && v.vote.pos.free.includes(pos)) player.vote(v.vote.seq, pos);
  } else if (n >= 1 && n <= v.vote.items.length) player.vote(v.vote.seq, n - 1);
  if ((e.key === 'r' || e.key === 'R') && online.stage === 'host' && v.cfg.roulette) host.spin();
});
