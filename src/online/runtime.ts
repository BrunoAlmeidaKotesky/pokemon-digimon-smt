// Runtime do modo online: liga o transporte (PeerJS ou local) à lógica pura da sala.
// No host: guarda o RoomState, aplica as ações (reduce) e manda a visão de cada um. No jogador: mantém a conexão,
// reconecta quando cai e guarda a última visão recebida. A tela lê `online` e chama as funções daqui.
import { useSyncExternalStore } from 'react';
import type { ClientMsg, HostEndpoint, HostMsg, Link, OnlineConfig, PosicaoRede, RoomState, RoomView, Transport } from './types';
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
import { guardarArtes, guardarMontado, isDataImg, limparArtes } from './artes';
import { avLetrasAbertas, avPodeDesenhar, canalAoVivo } from './aovivo';
import { canalPartes, ptFiltrarOps, ptMostraTracos, ptPodeDesenhar, soMinhasOps } from './partes';
import { TEL_GRACA_MS, telChaveDoEnvio, telImagensPara } from './telefone';
import { PT_GRACA_MS } from './partes';
import { QuadroGuardado, emLotes, type OpQuadro } from './ops';
import { esquecerTracos, limparTracos, receberTracos } from './tracos';
import { filtroDaSala, limparFiltrosDaConfig } from './filtros';
import { CAM_GRACA_MS, PARTIDA_CAM, camCriando, camImagensPara, camSettings, camUltimoDesenho } from './camiseta';
import { timSettings } from './times';
import { FRK_GRACA_MS, frkChaveDe, frkImagensPara, frkSettings } from './frank';
import { tunImagensPara, tunSettings, tunVenceu } from './tunado';
import { corSettings, corVenceu } from './corrida';
import { pilSettings, pilVenceu } from './pilotos';
import { empDePe, empSettings, empVenceu } from './empurra';
import { MesaEmpurra, PrevisaoDaSala, type FonteEmpurra } from './empurra-mesa';
import { futCanais, futPodeDesenhar, futSettings } from './futebol';
import { AREA_BANDEIRA, canalBandeira } from '../futebol/bandeira';
import { MesaFutebol, RecepcaoFutebol, type FonteFutebol } from './futebol-mesa';
import type { ResumoFut } from '../futebol/jogo';
import type { Time } from '../futebol/tipos';
import { relogioFirme } from './relogio';
import { arredondar, chaveCorrida, limparPosicoes, receberPosicoes } from './posicoes';
import type { EstadoBolinha } from '../bolinhas/tipos';
import { catalogosProntos, pedirCatalogos } from '../filtros/catalogos';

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
/** Pilote a bolinha: repassa as posições umas 15 vezes por segundo, só durante a corrida */
let posTimer: ReturnType<typeof setInterval> | null = null;
const POSICOES_MS = 66;

const ctx = () => ({
  rand: Math.random, now: Date.now(), lists: app.lists, labels: Object.fromEntries(customs.getMine().map(f => [f.key, f.label])),
  adivinha: fontesCarregadas(),
  catalogos: catalogosProntos(),
  progressos: progressosPil(),
});
/**
 * Última configuração do host, mas o voto secreto e a roleta sempre começam desligados. Ao vivo, Telefone e Monstro
 * viraram tipos do Desenho: quem tinha salvo um deles volta pro Desenho com aquele tipo marcado. O filtro por franquia
 * de cada modo volta limpo (configuração antiga não tem). A Camiseta volta nos limites (a de antes das perguntas, com o
 * tempo de "escrever" como o de perguntar). O Time dos sonhos, o Frankenstein, o Tunado e os modos de
 * bolinhas voltam nos limites (configuração de antes deles: o padrão).
 */
function loadCfg(): OnlineConfig {
  let saved: Partial<OnlineConfig> = {};
  try { saved = (JSON.parse(ls.get(CFG_KEY) ?? 'null') as Partial<OnlineConfig> | null) ?? {}; } catch { /* configuração ilegível */ }
  const cfg: OnlineConfig = { ...DEFAULT_CONFIG, ...saved, secret: false, roulette: false, customEdit: false };
  if (cfg.mode === 'aovivo' || cfg.mode === 'telefone' || cfg.mode === 'partes') {
    cfg.desenho = { ...cfg.desenho, tipos: [cfg.mode] };
    cfg.mode = 'desenho';
  }
  cfg.camiseta = camSettings(cfg.camiseta);
  cfg.times = timSettings(cfg.times);
  cfg.frank = frkSettings(cfg.frank);
  cfg.tunado = tunSettings(cfg.tunado);
  cfg.corrida = corSettings(cfg.corrida);
  cfg.pilotos = pilSettings(cfg.pilotos);
  cfg.empurra = empSettings(cfg.empurra);
  cfg.futebol = futSettings(cfg.futebol);
  return limparFiltrosDaConfig(semRemovidas(cfg));
}
/** Franquias que saíram do site (Monster Hunter, 15/12/2026): somem da configuração salva. Nos modos de slots (Duelo,
 *  Trio, Quarteto) a escolha volta ao padrão; nos outros, a franquia sai da lista (lista vazia volta ao padrão). */
const REMOVIDAS: readonly string[] = ['monsterhunter'];
function semRemovidas(cfg: OnlineConfig): OnlineConfig {
  const fora = (k: unknown) => typeof k === 'string' && REMOVIDAS.includes(k);
  const out = { ...cfg } as unknown as Record<string, unknown>;
  const padrao = DEFAULT_CONFIG as unknown as Record<string, unknown>;
  for (const [m, v] of Object.entries(out)) {
    if (Array.isArray(v)) {
      if (v.some(fora)) out[m] = padrao[m];
    } else if (v && typeof v === 'object' && Array.isArray((v as { frs?: unknown }).frs)) {
      const frs = (v as { frs: unknown[] }).frs;
      if (!frs.some(fora)) continue;
      const resto = frs.filter(k => !fora(k));
      out[m] = { ...v, frs: resto.length ? resto : (padrao[m] as { frs?: unknown[] } | undefined)?.frs ?? resto };
    }
  }
  return out as unknown as OnlineConfig;
}
function send(link: Link, msg: HostMsg) { try { link.send(msg); } catch { /* conexão já caiu */ } }
// ---------- Desenho: as imagens ficam aqui (fora do estado da sala) e vão uma vez por partida ----------
/** imagem de cada desenho recebido: "partida:id do autor" -> data URL */
const artesHost = new Map<string, string>();
/** pacotes já mandados (partida -> imagens pela chave anônima), pra quem entrar ou voltar depois */
const pacotes = new Map<number, { chave: string; data: string }[]>();
/** Recebe o desenho de um jogador: a sala só conta; a imagem fica aqui se a sala aceitou (não aceita o de antes de uma troca). */
function receberDesenho(pid: string, partida: number, data: string, troca?: number) {
  if (!room) return;
  const antes = room;
  room = reduce(room, { type: 'desenho', id: pid, partida, ...(troca !== undefined ? { troca } : {}) }, ctx());
  if (room === antes) return;
  artesHost.set(`${partida}:${pid}`, data);
  broadcast();
}
/** Pra quem entra ou volta: as imagens da partida atual inteiras e, das anteriores, só a do vencedor (galeria). */
function pacotesPraQuemEntra(): [number, { chave: string; data: string }[]][] {
  const g = room?.game?.mode === 'desenho' ? room.game : null;
  const vencedores = new Map((g?.historico ?? []).filter(h => h.chave).map(h => [h.partida, h.chave as string]));
  return [...pacotes].flatMap(([partida, lista]): [number, { chave: string; data: string }[]][] => {
    if (partida === g?.partida) return [[partida, lista]];
    const k = vencedores.get(partida);
    const so = lista.filter(x => x.chave === k);
    return so.length ? [[partida, so]] : [];
  });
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

// ---------- Ao vivo e Monstro em partes: traços dos quadros compartilhados ----------
/** cada quadro (canal) como está agora, pra quem entra no meio ou volta e pra revelação do Monstro sem "ao vivo" */
const tracosHost = new Map<string, QuadroGuardado>();
/** canais cujos traços já foram mandados inteiros a todos (Monstro sem "ao vivo", na revelação) */
const tracosRevelados = new Set<string>();
/** quando cada quadro foi revelado (Date.now): o traço que estava no meio chega logo depois e ainda vale */
const revelacoes = new Map<string, number>();
/** margem pro traço que estava no meio na hora da revelação (fechado pelo quadro de quem desenhava) */
const TRACO_ATRASADO_MS = 3000;
/** Monstro em partes: a imagem do monstro montado de cada rodada (exportada pelo quadro do host), pela chave da rodada */
const montadosHost = new Map<string, string>();
/** Ao vivo: a dica que o relógio já mandou (vez, troca e letras abertas), pra mandar o estado de novo quando muda */
let dicaMandada = '';
/** Manda operações em lotes que cabem numa mensagem ('del' grande em pedaços). */
function mandarOps(link: Link, canal: string, ops: readonly OpQuadro[]) {
  for (const lote of emLotes(ops)) send(link, { t: 'ops', canal, ops: lote });
}
/** Manda a lista inteira de um quadro: o primeiro lote substitui a do aparelho (`tudo`), os outros juntam. */
function mandarTudo(link: Link, canal: string, ops: readonly OpQuadro[]) {
  const lotes = emLotes(ops);
  if (!lotes.length) lotes.push([]);
  lotes.forEach((lote, i) => send(link, { t: 'ops', canal, ops: lote, ...(i === 0 ? { tudo: true } : {}) }));
}
/** O quadro guardado de um canal (cria vazio). */
function quadroHost(canal: string): QuadroGuardado {
  let q = tracosHost.get(canal);
  if (!q) {
    q = new QuadroGuardado();
    tracosHost.set(canal, q);
  }
  return q;
}
/** O jogo de Ao vivo, Telefone ou Monstro em andamento: sozinho, ou como a partida da vez do Desenho. */
function jogoAtual() {
  const g = room?.game;
  return g?.mode === 'desenho' && g.sub ? g.sub : g;
}
/** A sala com esse jogo no lugar (as regras dos modos leem s.game e s.players). */
function salaAtual(): RoomState | null {
  return room ? { ...room, game: jogoAtual() ?? null } : null;
}
/** Os traços deste canal vão agora pra esta pessoa? Ao vivo: pra todos; Monstro escondido: pra ninguém até revelar; bandeira do Futebol: só pra quem é do time. */
function tracosVisiveis(canal: string, pid: string): boolean {
  const g = jogoAtual();
  if (g?.mode === 'aovivo') return true;
  if (g?.mode === 'partes') return ptMostraTracos(g);
  return !!room && g?.mode === 'futebol' && futCanais(room, g, pid).includes(canal);
}
/**
 * Traços de um jogador (ou do host): só se ele pode desenhar nesse canal agora (ou acabou de ser revelado: o traço
 * que estava no meio); guarda e repassa. No Monstro, só os objetos dele, na área dele. `tudo`: os objetos inteiros
 * dele (voltou depois de cair): substituem os que o host tinha, e a diferença vai pra todos, ele inclusive (o
 * aparelho dele recebeu ao voltar a lista do host, que podia estar velha).
 */
function receberOps(pid: string, canal: string, ops: OpQuadro[], tudo = false) {
  const sala = salaAtual();
  if (!room || !sala) return;
  const revelou = revelacoes.get(canal);
  const atrasado = revelou !== undefined && Date.now() - revelou <= TRACO_ATRASADO_MS;
  if (!avPodeDesenhar(sala, pid, canal, atrasado) && !ptPodeDesenhar(sala, pid, canal, atrasado) && !futPodeDesenhar(sala, pid, canal, atrasado)) return;
  const g = jogoAtual();
  const validas = g?.mode === 'partes' ? ptFiltrarOps(g, pid, ops) : g?.mode === 'futebol' ? soMinhasOps(AREA_BANDEIRA, pid, ops) : ops;
  const quadro = quadroHost(canal);
  const repassar = tudo ? quadro.substituir(`${pid}:`, validas) : quadro.aplicar(validas);
  if (!repassar.length) return;
  // o host desenha no próprio quadro: o que é dele já está lá
  if (pid !== room.hostId && tracosVisiveis(canal, room.hostId)) receberTracos(canal, repassar);
  for (const [id, link] of links) if (id === pid ? tudo : tracosVisiveis(canal, id)) mandarOps(link, canal, repassar);
  if (g?.mode === 'futebol') { panosVelhos.add(canal); pintarPanos(); }
}
/** Monstro sem "ao vivo": na revelação, todos recebem o quadro inteiro, uma vez. */
function revelarTracos() {
  const g = jogoAtual();
  if (g?.mode !== 'partes' || g.aoVivo || g.passo === 'desenhar') return;
  const canal = canalPartes(g.rodada, g.base, g.trocas);
  if (tracosRevelados.has(canal)) return;
  tracosRevelados.add(canal);
  const ops = quadroHost(canal).lista();
  receberTracos(canal, ops, true);
  for (const link of links.values()) mandarTudo(link, canal, ops);
}
/** Anota quando o quadro da vez (rodada) foi revelado. */
function marcarRevelacao() {
  if (!room) return;
  const g = jogoDe(room), q = quadroDe(room);
  if (q && (g?.mode === 'aovivo' || g?.mode === 'partes') && g.passo === 'revelar' && !revelacoes.has(q.canal)) revelacoes.set(q.canal, Date.now());
}
/**
 * Quem entra ou volta: o quadro da vez como está agora, se já pode ver; no Monstro escondido, só os traços dele (ele
 * recarregou a página e o quadro voltou em branco). E as imagens dos monstros montados deste Monstro.
 */
function mandarQuadrosPraQuemEntra(link: Link, pid: string) {
  if (!room) return;
  const q = quadroDe(room), jg = jogoDe(room);
  // no fim do Ao vivo ou do Monstro não tem quadro na tela
  if (q && (jg?.mode === 'aovivo' || jg?.mode === 'partes') && jg.passo !== 'fim') {
    const quadro = tracosHost.get(q.canal);
    if (tracosVisiveis(q.canal, pid) || tracosRevelados.has(q.canal)) mandarTudo(link, q.canal, quadro?.lista() ?? [{ t: 'limpar' }]);
    else {
      const meus = quadro?.lista(`${pid}:`) ?? [];
      if (meus.length > 1) mandarTudo(link, q.canal, meus);
    }
  }
  const g = jogoAtual();
  if (g?.mode !== 'partes') return;
  for (const [chave, data] of montadosHost) if (chave.startsWith(`${g.base}pt:`)) send(link, { t: 'montado', chave, data });
}

// ---------- Telefone: cada desenho vai só pra quem precisa (e pra todos na apresentação) ----------
/** imagens pelo lote (a partida do Desenho, ou 0) e pela chave: "lote:t2e0" */
const imagensTel = new Map<string, string>();
const loteTel = () => { const g = jogoAtual(); return g?.mode === 'telefone' ? g.lote : 0; };
/** imagens já mandadas a cada jogador (pra não repetir) */
const telMandadas = new Map<string, Set<string>>();
function receberTelefone(pid: string, etapa: number, texto: string | undefined, data: string | undefined, troca?: number) {
  const sala = salaAtual();
  if (!room || !sala) return;
  if (data !== undefined) {
    const chave = telChaveDoEnvio(sala, pid, etapa);
    if (!chave) return;
    const lote = loteTel();
    const antes = room;
    room = reduce(room, { type: 'telefone', id: pid, etapa, texto: '', desenho: true, ...(troca !== undefined ? { troca } : {}) }, ctx());
    if (room === antes) return;
    imagensTel.set(`${lote}:${chave}`, data);
    broadcast();
    return;
  }
  dispatch({ type: 'telefone', id: pid, etapa, texto: texto ?? '', desenho: false });
}
/** Só as imagens da partida do Telefone em andamento (`lote`; null = nenhuma) ficam: as das que acabaram saem. */
function esquecerTelMenos(lote: number | null) {
  const fica = (k: string) => lote !== null && k.startsWith(`${lote}:`);
  for (const k of [...imagensTel.keys()]) if (!fica(k)) imagensTel.delete(k);
  for (const ja of telMandadas.values()) for (const k of [...ja]) if (!fica(k)) ja.delete(k);
}
function mandarImagensTel() {
  const sala = salaAtual();
  // a partida do Telefone acabou (o Desenho seguiu): as imagens dela não servem mais
  esquecerTelMenos(sala?.game?.mode === 'telefone' ? sala.game.lote : null);
  if (!room || !sala || sala.game?.mode !== 'telefone') return;
  const lote = loteTel();
  const para = (pid: string) => telImagensPara(sala, pid).filter(k => imagensTel.has(`${lote}:${k}`));
  const mandar = (pid: string, entregar: (lista: { chave: string; data: string }[]) => void) => {
    const ja = telMandadas.get(pid) ?? new Set<string>();
    const novas = para(pid).filter(k => !ja.has(`${lote}:${k}`));
    if (!novas.length) return;
    novas.forEach(k => ja.add(`${lote}:${k}`));
    telMandadas.set(pid, ja);
    const lista = novas.map(k => ({ chave: k, data: imagensTel.get(`${lote}:${k}`) as string }));
    // a mensagem 'desenhos' leva no máximo 32 imagens: com muita gente, vai em lotes
    for (let i = 0; i < lista.length; i += 30) entregar(lista.slice(i, i + 30));
  };
  for (const [pid, link] of links) mandar(pid, lista => send(link, { t: 'desenhos', partida: lote, lista }));
  mandar(room.hostId, lista => guardarArtes(lote, lista));
}

// ---------- Camiseta: cada um recebe só as imagens que precisa ver (a mistura dele, o duelo, a galeria) ----------
/** imagem de cada desenho guardado, pela chave ("d1", "d2"...) */
const imagensCam = new Map<string, string>();
/** imagens já mandadas a cada jogador (pra não repetir; quem volta recebe de novo) */
const camMandadas = new Map<string, Set<string>>();
/** Um desenho guardado (com a ideia que estava na tela): a sala conta (e dá a chave); a imagem fica aqui se a sala aceitou. */
function receberCamDesenho(pid: string, rodada: number, data: string, ideia: number | null) {
  if (!room) return;
  const antes = room;
  room = reduce(room, { type: 'camDesenho', id: pid, rodada, ideia }, ctx());
  if (room === antes) return;
  const chave = camUltimoDesenho(room, pid);
  if (chave) imagensCam.set(chave, data);
  broadcast();
}
function mandarImagensCam() {
  if (!room || room.game?.mode !== 'camiseta') return;
  const sala = room;
  const mandar = (pid: string, entregar: (lista: { chave: string; data: string }[]) => void) => {
    const ja = camMandadas.get(pid) ?? new Set<string>();
    const novas = camImagensPara(sala, pid).filter(k => imagensCam.has(k) && !ja.has(k));
    if (!novas.length) return;
    novas.forEach(k => ja.add(k));
    camMandadas.set(pid, ja);
    const lista = novas.map(k => ({ chave: k, data: imagensCam.get(k) as string }));
    // a mensagem 'desenhos' leva no máximo 32 imagens: na galeria do fim, vai em lotes
    for (let i = 0; i < lista.length; i += 30) entregar(lista.slice(i, i + 30));
  };
  for (const [pid, link] of links) mandar(pid, lista => send(link, { t: 'desenhos', partida: PARTIDA_CAM, lista }));
  mandar(room.hostId, lista => guardarArtes(PARTIDA_CAM, lista));
}
function limparCamiseta() {
  imagensCam.clear();
  camMandadas.clear();
}

// ---------- Frankenstein: o desenho de cada criatura, pela chave anônima dela ("c1"...), a quem precisa ver ----------
/** imagem de cada criatura, pela chave */
const imagensFrk = new Map<string, string>();
/** a imagem de cada chave já mandada a cada jogador (outra versão do desenho vai de novo; quem volta recebe de novo) */
const frkMandadas = new Map<string, Map<string, string>>();
/** O desenho de um jogador: a sala conta; a imagem fica aqui se a sala aceitou (a fase de desenhar ainda está aberta). */
function receberFrkDesenho(pid: string, jogo: number, data: string) {
  if (!room) return;
  const antes = room;
  room = reduce(room, { type: 'frkDesenho', id: pid, jogo }, ctx());
  if (room === antes) return;
  const chave = frkChaveDe(room, pid);
  if (chave) imagensFrk.set(chave, data);
  broadcast();
}
function mandarImagensFrk() {
  if (!room || room.game?.mode !== 'frank') return;
  const sala = room, jogo = room.game.jogo;
  const mandar = (pid: string, entregar: (lista: { chave: string; data: string }[]) => void) => {
    const ja = frkMandadas.get(pid) ?? new Map<string, string>();
    const novas = frkImagensPara(sala, pid).filter(k => imagensFrk.has(k) && ja.get(k) !== imagensFrk.get(k));
    if (!novas.length) return;
    for (const k of novas) ja.set(k, imagensFrk.get(k) as string);
    frkMandadas.set(pid, ja);
    const lista = novas.map(k => ({ chave: k, data: imagensFrk.get(k) as string }));
    // a mensagem 'desenhos' leva no máximo 32 imagens: com muita gente, vai em lotes
    for (let i = 0; i < lista.length; i += 30) entregar(lista.slice(i, i + 30));
  };
  for (const [pid, link] of links) mandar(pid, lista => send(link, { t: 'desenhos', partida: jogo, lista }));
  mandar(room.hostId, lista => guardarArtes(jogo, lista));
}
function limparFrank() {
  imagensFrk.clear();
  frkMandadas.clear();
}

// ---------- Tunado: os traços de cada trabalho, pela chave anônima dele ("r1p1"...), a quem precisa ver ----------
const imagensTun = new Map<string, string>();
/** a imagem de cada chave já mandada a cada jogador (outra versão do desenho vai de novo; quem volta recebe de novo) */
const tunMandadas = new Map<string, Map<string, string>>();
/** O desenho de um jogador: a sala conta; a imagem fica aqui se a sala aceitou (o trabalho é dele e a fase está aberta). */
function receberTunDesenho(pid: string, jogo: number, chave: string, data: string) {
  if (!room) return;
  const antes = room;
  room = reduce(room, { type: 'tunDesenho', id: pid, jogo, chave }, ctx());
  if (room === antes) return;
  imagensTun.set(chave, data);
  broadcast();
}
function mandarImagensTun() {
  if (!room || room.game?.mode !== 'tunado') return;
  const sala = room, jogo = room.game.jogo;
  const mandar = (pid: string, entregar: (lista: { chave: string; data: string }[]) => void) => {
    const ja = tunMandadas.get(pid) ?? new Map<string, string>();
    const novas = tunImagensPara(sala, pid).filter(k => imagensTun.has(k) && ja.get(k) !== imagensTun.get(k));
    if (!novas.length) return;
    for (const k of novas) ja.set(k, imagensTun.get(k) as string);
    tunMandadas.set(pid, ja);
    const lista = novas.map(k => ({ chave: k, data: imagensTun.get(k) as string }));
    // a mensagem 'desenhos' leva no máximo 32 imagens: com muita gente, vai em lotes
    for (let i = 0; i < lista.length; i += 30) entregar(lista.slice(i, i + 30));
  };
  for (const [pid, link] of links) mandar(pid, lista => send(link, { t: 'desenhos', partida: jogo, lista }));
  mandar(room.hostId, lista => guardarArtes(jogo, lista));
}
function limparTunado() {
  imagensTun.clear();
  tunMandadas.clear();
}

// ---------- Pilote a bolinha: as posições passam por aqui (fora do estado) e vão pra todos ----------
/** id -> último estado da bolinha, só da corrida `posDe` */
const posHost = new Map<string, EstadoBolinha>();
let posDe = '';
let posMudou = false;
const corridaPil = () => (room?.game?.mode === 'pilotos' && room.game.passo === 'correr' ? room.game : null);
function receberPos(pid: string, jogo: number, corrida: number, e: EstadoBolinha) {
  const g = corridaPil();
  if (!g || g.jogo !== jogo || g.corrida !== corrida || !g.pilotos.includes(pid)) return;
  const chave = chaveCorrida(jogo, corrida);
  if (chave !== posDe) { posHost.clear(); posDe = chave; }
  posHost.set(pid, e);
  posMudou = true;
}
function repassarPosicoes() {
  const g = corridaPil();
  if (!g || !room || !posMudou || posDe !== chaveCorrida(g.jogo, g.corrida)) return;
  posMudou = false;
  const lista = [...posHost].map(([id, e]): PosicaoRede => [id, ...e]);
  for (const link of links.values()) send(link, { t: 'pilPosicoes', jogo: g.jogo, corrida: g.corrida, lista });
  receberPosicoes(posDe, lista, room.hostId);
}
/** Até onde cada um andou na corrida da vez (pra classificar quem não chegou). */
function progressosPil(): Record<string, number> {
  const g = corridaPil();
  return g && posDe === chaveCorrida(g.jogo, g.corrida) ? Object.fromEntries([...posHost].map(([id, e]) => [id, e[6]])) : {};
}
function limparPil() {
  posHost.clear();
  posDe = '';
  posMudou = false;
  limparPosicoes();
}

// ---------- Empurra-empurra: a física da rodada roda aqui, e a foto dela vai pra todos ----------
const mesaEmp = new MesaEmpurra();
/** o relógio da rodada: existe só enquanto ela está aberta, e continua com a aba do host escondida */
let pararEmp: (() => void) | null = null;
let fotoEm = 0;
const rodadaEmp = () => (room?.game?.mode === 'empurra' && room.game.passo === 'jogar' ? room.game : null);
/** Leva a rodada até agora; quem caiu entra no estado. */
function andarEmp() {
  const quedas = mesaEmp.avancar(rodadaEmp(), Date.now());
  if (quedas) dispatch(quedas);
}
function tocarEmp() {
  andarEmp();
  const g = rodadaEmp(), agora = Date.now(), f = g && agora - fotoEm >= POSICOES_MS - 8 ? mesaEmp.foto() : null;
  if (!g || !f) return;
  fotoEm = agora;
  for (const link of links.values()) send(link, { t: 'empFoto', jogo: g.jogo, rodada: g.rodada, ...f });
}
/** O estado mudou: abre, acerta ou fecha a rodada. */
function acompanharEmp() {
  mesaEmp.acompanhar(room, Date.now());
  if (mesaEmp.viva) pararEmp ??= relogioFirme(33, tocarEmp);
  else { pararEmp?.(); pararEmp = null; }
}

// ---------- Futebol: a partida roda aqui, e um quadro dela vai pra todos de 20 a 30 vezes por segundo ----------
const mesaFut = new MesaFutebol();
let pararFut: (() => void) | null = null;
let quadroEm = 0, lanceMandado = 0;
/** com pouca gente, mais quadros por segundo; com a sala cheia, menos, pra não pesar no envio do host */
const quadroMs = () => (links.size <= 5 ? 32 : 49);
const partidaFut = () => (room?.game?.mode === 'futebol' && room.game.passo === 'jogar' ? room.game : null);
function acabarFut(resumo: ResumoFut | null) {
  const g = partidaFut();
  if (g && resumo) dispatch({ type: 'futFim', jogo: g.jogo, partida: g.partida, resumo });
}
function tocarFut() {
  const agora = performance.now();
  acabarFut(mesaFut.avancar(agora));
  const g = partidaFut();
  if (!g || agora - quadroEm < quadroMs()) return;
  const f = mesaFut.foto(lanceMandado);
  if (!f) return;
  quadroEm = agora; lanceMandado = f.ultimo;
  for (const link of links.values()) send(link, { t: 'futQuadro', jogo: g.jogo, partida: g.partida, q: f.q });
}
/** O estado mudou: abre, acerta ou fecha a partida. */
function acompanharFut() {
  mesaFut.acompanhar(room, performance.now());
  if (mesaFut.viva) pararFut ??= relogioFirme(17, tocarFut);
  else { pararFut?.(); pararFut = null; lanceMandado = 0; }
}

// ---------- Futebol: a bandeira que cada time desenha ----------
/** a imagem de cada bandeira, pelo canal do quadro dela; `panosVersao` muda quando uma delas muda */
const panosHost = new Map<string, string>();
let panosVersao = 0, panosDe = -1;
/** quadros que mudaram depois da última imagem */
const panosVelhos = new Set<string>();
let panosTimer: ReturnType<typeof setTimeout> | null = null;
/** o que cada aparelho já recebeu: os quadros abertos pra ele e a versão das imagens */
const bandeirasMandadas = new Map<string, { quadros: string; panos: number }>();
function esquecerBandeiras() {
  for (const t of [0, 1] as const) { const c = canalBandeira(panosDe, t); tracosHost.delete(c); revelacoes.delete(c); esquecerTracos(c); }
  panosHost.clear(); panosVelhos.clear(); bandeirasMandadas.clear();
  if (panosTimer) clearTimeout(panosTimer);
  panosTimer = null; panosVersao = 0; panosDe = -1;
}
/** Com o desenho fechado, os quadros viram imagem neste aparelho, e ela vai pra todos. */
function pintarPanos() {
  const g = room?.game;
  if (panosTimer || !panosVelhos.size || g?.mode !== 'futebol' || g.passo === 'times' || g.passo === 'bandeira') return;
  panosTimer = setTimeout(() => {
    const canais = [...panosVelhos], de = panosDe;
    panosVelhos.clear();
    void (async () => {
      const { retratar } = await import('../components/desenho/motor');
      for (const c of canais) {
        const img = await retratar(tracosHost.get(c)?.lista() ?? [], AREA_BANDEIRA, 384);
        if (panosDe !== de) return;
        panosHost.set(c, isDataImg(img) ? img : '');
      }
      panosVersao++;
      mandarBandeiras();
    })().catch(() => undefined).finally(() => { if (panosDe === de) { panosTimer = null; pintarPanos(); } });
  }, 200);
}
/** Cada um recebe o quadro do time quando o desenho abre e, com ele fechado, as duas bandeiras. */
function mandarBandeiras() {
  const g = room?.game;
  if (!room || g?.mode !== 'futebol') { if (panosDe >= 0) esquecerBandeiras(); return; }
  if (panosDe !== g.jogo) { if (panosDe >= 0) esquecerBandeiras(); panosDe = g.jogo; }
  const canais = ([0, 1] as const).map(t => canalBandeira(g.jogo, t)), fechado = g.passo !== 'times' && g.passo !== 'bandeira';
  for (const c of canais) {
    if (!fechado) revelacoes.delete(c);
    else if (!revelacoes.has(c)) revelacoes.set(c, Date.now());
  }
  for (const p of room.players) {
    const link = links.get(p.id), host = p.id === room.hostId;
    if (!link && !host) { bandeirasMandadas.delete(p.id); continue; }
    const foi = bandeirasMandadas.get(p.id) ?? { quadros: '', panos: 0 }, abertos = futCanais(room, g, p.id);
    if (foi.quadros !== abertos.join()) for (const c of abertos) {
      const ops = tracosHost.get(c)?.lista() ?? [{ t: 'limpar' as const }];
      if (link) mandarTudo(link, c, ops); else receberTracos(c, ops, true);
    }
    const novos = fechado && foi.panos !== panosVersao;
    if (novos) canais.forEach((c, t) => { const img = panosHost.get(c) ?? ''; if (link) send(link, { t: 'futPano', jogo: g.jogo, time: t as Time, img }); else guardarMontado(c, img); });
    bandeirasMandadas.set(p.id, { quadros: abertos.join(), panos: novos ? panosVersao : foi.panos });
  }
  pintarPanos();
}

function broadcast() {
  if (!room) return;
  mandarBandeiras();
  acompanharEmp();
  acompanharFut();
  marcarRevelacao();
  mandarDesenhos();
  revelarTracos();
  mandarImagensTel();
  mandarImagensCam();
  mandarImagensFrk();
  mandarImagensTun();
  const now = Date.now();
  for (const [pid, link] of links) send(link, { t: 'state', view: viewFor(room, pid, now) });
  online.view = viewFor(room, room.hostId, now);
  online.recebido = now;
  emit();
}
function dispatch(a: Parameters<typeof reduce>[1]) {
  if (!room) return;
  const antes = room;
  room = reduce(room, a, ctx());
  esquecerTrocados(antes, room);
  broadcast();
}

/** O jogo de Ao vivo, Telefone ou Monstro deste estado (sozinho, ou a partida da vez do Desenho). */
const jogoDe = (s: RoomState) => (s.game?.mode === 'desenho' && s.game.sub ? s.game.sub : s.game);
/** O quadro compartilhado (Ao vivo, Monstro) do estado: a vez ou rodada e o canal, que muda quando o personagem é trocado. */
function quadroDe(s: RoomState): { vez: string; canal: string } | null {
  const g = jogoDe(s);
  if (g?.mode === 'aovivo') return { vez: `av${g.base}${g.turno}`, canal: canalAoVivo(g.turno, g.base, g.trocas) };
  if (g?.mode === 'partes') return { vez: `pt${g.base}${g.rodada}`, canal: canalPartes(g.rodada, g.base, g.trocas) };
  return null;
}
/**
 * Trocaram o personagem (troca de personagem dos modos de desenho): o que foi feito pro de antes sai do host. Ao vivo e
 * Monstro: os traços do quadro antigo (o canal mudou na mesma vez ou rodada). Tema, Narração e Memória: os desenhos
 * já mandados na partida (os autores mandam de novo).
 */
function esquecerTrocados(antes: RoomState, depois: RoomState) {
  if (antes === depois) return;
  const qa = quadroDe(antes), qd = quadroDe(depois);
  // o quadro passou pra outro canal (personagem trocado, vez ou rodada nova, a partida acabou): o antigo sai do host
  if (qa && qa.canal !== qd?.canal) {
    tracosHost.delete(qa.canal);
    tracosRevelados.delete(qa.canal);
    revelacoes.delete(qa.canal);
    if (qd && qa.vez === qd.vez) esquecerTracos(qa.canal);
  }
  const a = antes.game, d = depois.game;
  if (a?.mode === 'desenho' && d?.mode === 'desenho' && a.partida === d.partida && d.trocas > a.trocas) {
    for (const k of [...artesHost.keys()]) if (k.startsWith(`${d.partida}:`)) artesHost.delete(k);
  }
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
      for (const [partida, lista] of pacotesPraQuemEntra()) send(link, { t: 'desenhos', partida, lista });
      // Ao vivo e Monstro: o quadro da vez e os monstros montados; Telefone: as imagens de novo
      mandarQuadrosPraQuemEntra(link, pid);
      telMandadas.delete(pid);
      // Camiseta, Frankenstein e Tunado: o aparelho esquece as imagens no 'welcome'; as que ele precisa vão de novo
      camMandadas.delete(pid);
      frkMandadas.delete(pid);
      tunMandadas.delete(pid);
      // Futebol: o quadro da bandeira do time dele, ou as bandeiras prontas
      bandeirasMandadas.delete(pid);
      dispatch({ type: 'join', id: pid, name });
      return;
    }
    if (!pid) return;
    if (msg.t === 'vote') dispatch({ type: 'vote', id: pid, seq: msg.seq, idx: msg.idx });
    else if (msg.t === 'pick') dispatch({ type: 'pick', id: pid, round: msg.round, att: msg.att, idx: msg.idx });
    else if (msg.t === 'chute') dispatch({ type: 'chute', id: pid, rodada: msg.rodada, nome: msg.nome });
    else if (msg.t === 'nome') dispatch({ type: 'nome', id: pid, rodada: msg.rodada, nome: msg.nome });
    else if (msg.t === 'desenho') receberDesenho(pid, msg.partida, msg.data, msg.troca);
    else if (msg.t === 'votoDesenho') dispatch({ type: 'votoDesenho', id: pid, partida: msg.partida, chave: msg.chave });
    else if (msg.t === 'chat') dispatch({ type: 'chat', id: pid, texto: msg.texto });
    else if (msg.t === 'ops') receberOps(pid, msg.canal, msg.ops, msg.tudo === true);
    else if (msg.t === 'palpite') dispatch({ type: 'palpite', id: pid, turno: msg.turno, texto: msg.texto });
    else if (msg.t === 'telefone') receberTelefone(pid, msg.etapa, msg.texto, msg.data, msg.troca);
    else if (msg.t === 'pronto') dispatch({ type: 'pronto', id: pid, rodada: msg.rodada, pronto: msg.pronto });
    else if (msg.t === 'trocar') dispatch({ type: 'trocar', id: pid, vez: msg.vez, troca: msg.troca, pedir: msg.pedir });
    else if (msg.t === 'camDesenho') receberCamDesenho(pid, msg.rodada, msg.data, msg.ideia ?? null);
    else if (msg.t === 'camPergunta') dispatch({ type: 'camPergunta', id: pid, rodada: msg.rodada, texto: msg.texto });
    else if (msg.t === 'camResposta') dispatch({ type: 'camResposta', id: pid, rodada: msg.rodada, pergunta: msg.pergunta, texto: msg.texto });
    else if (msg.t === 'camPronto') dispatch({ type: 'camPronto', id: pid, rodada: msg.rodada, passo: msg.passo, pronto: msg.pronto });
    else if (msg.t === 'camMistura') dispatch({ type: 'camMistura', id: pid, rodada: msg.rodada, troca: msg.troca });
    else if (msg.t === 'camMontar') dispatch({ type: 'camMontar', id: pid, rodada: msg.rodada, desenho: msg.desenho, frase: msg.frase, cor: msg.cor, pos: msg.pos });
    else if (msg.t === 'galEscolher') dispatch({ type: 'galEscolher', id: pid, jogo: msg.jogo, fr: msg.fr, nome: msg.nome, on: msg.on });
    else if (msg.t === 'galPronto') dispatch({ type: 'galPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'timEscolher') dispatch({ type: 'timEscolher', id: pid, jogo: msg.jogo, papel: msg.papel, fr: msg.fr, nome: msg.nome });
    else if (msg.t === 'timNome') dispatch({ type: 'timNome', id: pid, jogo: msg.jogo, nome: msg.nome });
    else if (msg.t === 'timPronto') dispatch({ type: 'timPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'frkEscolher') dispatch({ type: 'frkEscolher', id: pid, jogo: msg.jogo, atributo: msg.atributo, opcao: msg.opcao });
    else if (msg.t === 'frkNome') dispatch({ type: 'frkNome', id: pid, jogo: msg.jogo, nome: msg.nome });
    else if (msg.t === 'frkPronto') dispatch({ type: 'frkPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'frkDesenho') receberFrkDesenho(pid, msg.jogo, msg.data);
    else if (msg.t === 'tunTema') dispatch({ type: 'tunTema', id: pid, jogo: msg.jogo, titulo: msg.titulo, pedido: msg.pedido, fr: msg.fr });
    else if (msg.t === 'tunTexto') dispatch({ type: 'tunTexto', id: pid, jogo: msg.jogo, rodada: msg.rodada, texto: msg.texto });
    else if (msg.t === 'tunEscolher') dispatch({ type: 'tunEscolher', id: pid, jogo: msg.jogo, chave: msg.chave, fr: msg.fr, nome: msg.nome });
    else if (msg.t === 'tunDesenho') receberTunDesenho(pid, msg.jogo, msg.chave, msg.data);
    else if (msg.t === 'pilPos') receberPos(pid, msg.jogo, msg.corrida, msg.e);
    else if (msg.t === 'pilChegou') dispatch({ type: 'pilChegou', id: pid, jogo: msg.jogo, corrida: msg.corrida, ms: msg.ms });
    else if (msg.t === 'pilEscolher') dispatch({ type: 'pilEscolher', id: pid, jogo: msg.jogo, fr: msg.fr, nome: msg.nome });
    else if (msg.t === 'pilPronto') dispatch({ type: 'pilPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'empCmd') mesaEmp.receber(pid, msg.jogo, msg.rodada, msg.n, msg.x, msg.z, msg.impulso, Date.now());
    else if (msg.t === 'empEscolher') dispatch({ type: 'empEscolher', id: pid, jogo: msg.jogo, fr: msg.fr, nome: msg.nome });
    else if (msg.t === 'empPronto') dispatch({ type: 'empPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'futCmd') mesaFut.comandar(pid, msg.jogo, msg.partida, { x: msg.x, y: msg.y, b: msg.b });
    else if (msg.t === 'futLado') dispatch({ type: 'futLado', id: pid, jogo: msg.jogo, time: msg.time });
    else if (msg.t === 'futBase') dispatch({ type: 'futBase', id: pid, jogo: msg.jogo, time: msg.time, base: msg.base });
    else if (msg.t === 'futEscolher') dispatch({ type: 'futEscolher', id: pid, jogo: msg.jogo, fr: msg.fr, nome: msg.nome, on: msg.on });
    else if (msg.t === 'futPronto') dispatch({ type: 'futPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'futBandeira') dispatch({ type: 'futBandeira', id: pid, jogo: msg.jogo, partida: msg.partida, pronto: msg.pronto });
    else if (msg.t === 'futTrocar') dispatch({ type: 'futTrocar', id: pid, jogo: msg.jogo, time: msg.time, a: msg.a, b: msg.b });
    else if (msg.t === 'corEscolher') dispatch({ type: 'corEscolher', id: pid, jogo: msg.jogo, fr: msg.fr, nome: msg.nome, on: msg.on });
    else if (msg.t === 'corPronto') dispatch({ type: 'corPronto', id: pid, jogo: msg.jogo, pronto: msg.pronto });
    else if (msg.t === 'corPalpite') dispatch({ type: 'corPalpite', id: pid, jogo: msg.jogo, corrida: msg.corrida, palpite: msg.palpite });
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
    if (g?.mode === 'camiseta' && camCriando(g.passo) && g.prazo > 0 && Date.now() >= g.prazo + CAM_GRACA_MS) dispatch({ type: 'tempo' });
    if (g?.mode === 'times' && g.passo === 'montar' && g.prazo > 0 && Date.now() >= g.prazo) dispatch({ type: 'tempo' });
    if (g?.mode === 'frank' && g.prazo > 0 && ((g.passo === 'montar' && Date.now() >= g.prazo) || (g.passo === 'desenhar' && Date.now() >= g.prazo + FRK_GRACA_MS))) dispatch({ type: 'tempo' });
    if (g?.mode === 'tunado' && tunVenceu(g, Date.now())) dispatch({ type: 'tempo' });
    if ((g?.mode === 'corrida' && corVenceu(g, Date.now())) || (g?.mode === 'pilotos' && pilVenceu(g, Date.now())) || (g?.mode === 'empurra' && empVenceu(g, Date.now()))) dispatch({ type: 'tempo' });
    // Ao vivo, Telefone e Monstro: sozinhos ou dentro do Desenho
    const sub = jogoAtual();
    if (sub?.mode === 'aovivo' && sub.passo !== 'fim' && Date.now() >= sub.prazo) dispatch({ type: 'tempo' });
    if (sub?.mode === 'telefone' && sub.passo === 'jogando' && sub.prazo > 0 && Date.now() >= sub.prazo + TEL_GRACA_MS) dispatch({ type: 'tempo' });
    if (sub?.mode === 'partes' && sub.passo === 'desenhar' && sub.prazo > 0 && Date.now() >= sub.prazo + PT_GRACA_MS) dispatch({ type: 'tempo' });
    // Ao vivo: a dica é calculada na visão; quando uma letra nova aparece, todos recebem o estado de novo
    const av = jogoAtual();
    if (av?.mode === 'aovivo' && av.passo === 'desenhar') {
      const n = avLetrasAbertas(av, Date.now());
      const k = `${av.base}${av.turno}:${av.trocas}:${n}`;
      if (k !== dicaMandada) {
        dicaMandada = k;
        if (n > 0) broadcast();
      }
    }
    if (g?.mode === 'desenho') {
      const agora = Date.now();
      if ((g.passo === 'olhar' && agora >= g.prazo) ||
        (g.passo === 'desenhar' && (g.tempo > 0 || g.encerrando) && agora >= g.prazo + DES_GRACA_MS)) dispatch({ type: 'tempo' });
    }
  }, 250);
  posTimer = setInterval(repassarPosicoes, POSICOES_MS);
  broadcast();
}

function limparDesenhosAoVivo() {
  esquecerBandeiras();
  tracosHost.clear(); tracosRevelados.clear(); revelacoes.clear(); montadosHost.clear(); imagensTel.clear(); telMandadas.clear();
  dicaMandada = '';
  limparTracos(); limparArtes();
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
    // filtro por franquia: o host só sorteia depois que os catálogos das franquias filtradas chegam
    if (room) await pedirCatalogos(Object.keys(filtroDaSala(room.cfg).filtros));
    // Desenho: as imagens do jogo anterior não valem mais
    if (room?.cfg.mode === 'desenho') { artesHost.clear(); pacotes.clear(); limparArtes(); limparDesenhosAoVivo(); }
    if (room?.cfg.mode === 'camiseta') { limparCamiseta(); limparArtes(); }
    if (room?.cfg.mode === 'frank') { limparFrank(); limparArtes(); }
    if (room?.cfg.mode === 'tunado') { limparTunado(); limparArtes(); }
    if (room && ['aovivo', 'telefone', 'partes'].includes(room.cfg.mode)) limparDesenhosAoVivo();
    dispatch({ type: 'start' });
  },
  lobby: () => {
    dispatch({ type: 'lobby' });
    // o host também: o que ficou do jogo que acabou não vale no próximo
    artesHost.clear(); pacotes.clear(); limparDesenhosAoVivo(); limparCamiseta(); limparFrank(); limparTunado(); limparPil();
  },
  close: () => dispatch({ type: 'close' }),
  spin: () => dispatch({ type: 'spin' }),
  next: () => dispatch({ type: 'next' }),
  /**
   * Draft, Top da galera, Time dos sonhos e Frankenstein: segue sem quem ainda não terminou de escolher (no desenho do
   * Frankenstein e do Tunado, com uns segundos pra mandar); Tunado e bolinhas: fecha a fase com o que tem (na corrida e na rodada, vai pro resultado); Adivinha: revela o secreto e fecha a rodada
   */
  skip: () => {
    // Futebol: encerrar a partida vale o placar de agora
    if (partidaFut()) { acabarFut(mesaFut.encerrar()); return; }
    // Empurra-empurra: sem ninguém da sala de pé, o computador termina a briga dele antes; com gente, quem está de pé divide
    const g = rodadaEmp();
    if (g && !empDePe(g).some(id => room?.players.some(p => p.id === id && p.online))) {
      const quedas = mesaEmp.terminar(g, () => false);
      if (quedas) dispatch(quedas);
    }
    dispatch({ type: 'skip' });
  },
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
  limparDesenhosAoVivo(); limparCamiseta(); limparFrank(); limparTunado(); limparPil();
  if (hostTimer) clearInterval(hostTimer);
  if (advTimer) clearInterval(advTimer);
  if (posTimer) clearInterval(posTimer);
  hostTimer = null; advTimer = null; posTimer = null; endpoint = null; room = null;
  acompanharEmp();
  acompanharFut();
}

// ---------- jogador ----------
let link: Link | null = null;
let clientTimer: ReturnType<typeof setInterval> | null = null;
let lastHostMsg = 0;
/** Empurra-empurra: o que este aparelho prevê entre uma foto do host e outra */
const previsao = new PrevisaoDaSala();
const preverEmp = (v: RoomView | null) => previsao.acompanhar(v?.game?.mode === 'empurra' ? v.game : null, v?.me ?? '', Date.now(), Date.now());
/** Futebol: os quadros que chegam do host e os comandos que saem daqui */
const recepcaoFut = new RecepcaoFutebol();
const receberFut = (v: RoomView | null) => recepcaoFut.acompanhar(v?.game?.mode === 'futebol' ? v.game : null);
let retrying = false;
let leaving = false;
/** a conexão caiu e está voltando: o próximo 'welcome' é de uma volta (a tela manda o quadro de novo) */
let voltando = false;
const aoVoltarSubs = new Set<() => void>();
/**
 * Avisa quando o jogador volta depois de a conexão cair, na hora do 'welcome': antes de chegar qualquer coisa do host
 * (a tela tira dali o retrato do próprio quadro e manda pro host).
 */
export function aoVoltar(fn: () => void): () => void {
  aoVoltarSubs.add(fn);
  return () => { aoVoltarSubs.delete(fn); };
}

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
      case 'welcome':
        // o host manda de novo o que vale agora (imagens, quadros): o que ficou de antes sai, inclusive de um jogo que
        // acabou enquanto a conexão estava fora
        limparArtes(); limparTracos(); limparPosicoes();
        if (voltando) {
          voltando = false;
          for (const fn of Array.from(aoVoltarSubs)) fn();
        }
        break;
      case 'customs': customs.setRoom(msg.list); break;
      case 'desenhos': guardarArtes(msg.partida, msg.lista); break;
      case 'ops': receberTracos(msg.canal, msg.ops, msg.tudo === true); break;
      case 'montado': guardarMontado(msg.chave, msg.data); break;
      case 'pilPosicoes': if (online.view) receberPosicoes(chaveCorrida(msg.jogo, msg.corrida), msg.lista, online.view.me); break;
      case 'empFoto': previsao.receber(msg.jogo, msg.rodada, { k: msg.k, fim: msg.fim, b: msg.b }, performance.now()); break;
      case 'futPano': guardarMontado(canalBandeira(msg.jogo, msg.time), msg.img); break;
      case 'futQuadro': recepcaoFut.receber(msg.jogo, msg.partida, msg.q, performance.now()); break;
      case 'state':
        preverEmp(msg.view);
        receberFut(msg.view);
        // de volta ao lobby: traços e imagens do jogo que acabou saem (o próximo recomeça o nº da partida e os canais)
        if (!msg.view.game) { limparArtes(); limparTracos(); limparPosicoes(); }
        online.view = msg.view; online.recebido = Date.now(); online.stage = 'jogador'; online.banner = ''; emit(); break;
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
  limparTracos();
  limparPosicoes();
  preverEmp(null);
  receberFut(null);
  setUrlRoom(null);
  emit();
}

async function lost() {
  if (retrying) return;
  retrying = true;
  voltando = true;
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
  online.stage = 'conectando'; online.error = ''; online.ended = ''; online.banner = ''; leaving = false; voltando = false; emit();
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
  /** Desenho: o meu desenho da partida (imagem em data URL), feito depois de `troca` trocas de personagem */
  desenho: (partida: number, data: string, troca?: number) => {
    if (online.stage === 'host' && room) receberDesenho(room.hostId, partida, data, troca);
    else clientSend({ t: 'desenho', partida, data, ...(troca !== undefined ? { troca } : {}) });
  },
  /** Desenho: voto num desenho, pela chave anônima */
  votoDesenho: (partida: number, chave: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'votoDesenho', id: room.hostId, partida, chave });
    else clientSend({ t: 'votoDesenho', partida, chave });
  },
  /** Ao vivo e Monstro em partes: traços do meu quadro (já aparecem no meu; o host repassa aos outros) */
  ops: (canal: string, ops: OpQuadro[]) => {
    if (!ops.length) return;
    if (online.stage === 'host' && room) receberOps(room.hostId, canal, ops);
    else for (const lote of emLotes(ops)) clientSend({ t: 'ops', canal, ops: lote });
  },
  /**
   * Ao vivo e Monstro em partes: voltei depois de a conexão cair; os meus objetos inteiros deste quadro (o que eu fiz
   * ou apaguei com a conexão fora não chegou). O host troca os meus objetos por estes. O primeiro lote leva `tudo`.
   */
  quadroInteiro: (canal: string, ops: OpQuadro[]) => {
    if (online.stage === 'host') return;
    const lotes = emLotes(ops);
    if (!lotes.length) lotes.push([]);
    lotes.forEach((lote, i) => clientSend({ t: 'ops', canal, ops: lote, ...(i === 0 ? { tudo: true } : {}) }));
  },
  /**
   * Monstro em partes: a imagem do monstro montado de uma rodada, exportada do meu quadro na revelação. Cada aparelho
   * guarda a sua; a do host vai pra todos e pra quem entrar depois (galeria do fim).
   */
  montado: (chave: string, data: string) => {
    guardarMontado(chave, data);
    if (online.stage !== 'host' || !room || !isDataImg(data)) return;
    montadosHost.set(chave, data);
    for (const link of links.values()) send(link, { t: 'montado', chave, data });
  },
  /** Ao vivo: chute ou conversa */
  palpite: (turno: number, texto: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'palpite', id: room.hostId, turno, texto });
    else clientSend({ t: 'palpite', turno, texto });
  },
  /** Telefone: o meu passo (texto, ou o desenho em data URL, feito depois de `troca` trocas de personagem) */
  telefone: (etapa: number, envio: { texto: string } | { data: string }, troca?: number) => {
    const texto = 'texto' in envio ? envio.texto : undefined, data = 'data' in envio ? envio.data : undefined;
    if (online.stage === 'host' && room) receberTelefone(room.hostId, etapa, texto, data, troca);
    else clientSend(data !== undefined ? { t: 'telefone', etapa, data, ...(troca !== undefined ? { troca } : {}) } : { t: 'telefone', etapa, texto });
  },
  /**
   * Desenho e os tipos dele: trocar o personagem (quem troca sozinho) ou pedir outro / desistir (`pedir`, na votação).
   * `vez` e `troca` vêm da visão (TrocaView: `vez` e `feitas`): pedido de antes de outra troca não vale.
   */
  trocar: (vez: number, troca: number, pedir = true) => {
    if (online.stage === 'host' && room) dispatch({ type: 'trocar', id: room.hostId, vez, troca, pedir });
    else clientSend({ t: 'trocar', vez, troca, pedir });
  },
  /** Monstro em partes: terminei (ou voltei a mexer) */
  pronto: (rodada: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'pronto', id: room.hostId, rodada, pronto });
    else clientSend({ t: 'pronto', rodada, pronto });
  },
  /** Desenho: mensagem no chat */
  chat: (texto: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'chat', id: room.hostId, texto });
    else clientSend({ t: 'chat', texto });
  },
  /** Camiseta: guardei um desenho (data URL), feito com a ideia `ideia` na tela (null = sem ideia) */
  camDesenho: (rodada: number, data: string, ideia: number | null) => {
    if (online.stage === 'host' && room) receberCamDesenho(room.hostId, rodada, data, ideia);
    else clientSend({ t: 'camDesenho', rodada, data, ...(ideia !== null ? { ideia } : {}) });
  },
  /** Camiseta: escrevi uma pergunta */
  camPergunta: (rodada: number, texto: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'camPergunta', id: room.hostId, rodada, texto });
    else clientSend({ t: 'camPergunta', rodada, texto });
  },
  /** Camiseta: respondi uma das perguntas que recebi */
  camResposta: (rodada: number, pergunta: string, texto: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'camResposta', id: room.hostId, rodada, pergunta, texto });
    else clientSend({ t: 'camResposta', rodada, pergunta, texto });
  },
  /** Camiseta: terminei (ou voltei a mexer) na fase de desenhar, de perguntar ou de responder */
  camPronto: (rodada: number, passo: 'desenhar' | 'perguntar' | 'responder', pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'camPronto', id: room.hostId, rodada, passo, pronto });
    else clientSend({ t: 'camPronto', rodada, passo, pronto });
  },
  /** Camiseta: outra mistura (`troca` = quantas eu já tinha pedido, da visão) */
  camMistura: (rodada: number, troca: number) => {
    if (online.stage === 'host' && room) dispatch({ type: 'camMistura', id: room.hostId, rodada, troca });
    else clientSend({ t: 'camMistura', rodada, troca });
  },
  /** Camiseta: estampei uma camiseta */
  camMontar: (rodada: number, c: { desenho: string; frase: string; cor: string; pos: 'cima' | 'baixo' }) => {
    if (online.stage === 'host' && room) dispatch({ type: 'camMontar', id: room.hostId, rodada, ...c });
    else clientSend({ t: 'camMontar', rodada, ...c });
  },
  /** Top da galera: marco (ou desmarco) um personagem */
  galEscolher: (jogo: number, fr: string, nome: string, on: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'galEscolher', id: room.hostId, jogo, fr, nome, on });
    else clientSend({ t: 'galEscolher', jogo, fr, nome, on });
  },
  /** Top da galera: terminei de escolher (ou voltei a mexer) */
  galPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'galPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'galPronto', jogo, pronto });
  },
  /** Time dos sonhos: ponho um personagem num papel do meu time (`nome` '' esvazia o papel) */
  timEscolher: (jogo: number, papel: number, fr: string, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'timEscolher', id: room.hostId, jogo, papel, fr, nome });
    else clientSend({ t: 'timEscolher', jogo, papel, fr, nome });
  },
  /** Time dos sonhos: o nome do meu time ('' = o padrão) */
  timNome: (jogo: number, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'timNome', id: room.hostId, jogo, nome });
    else clientSend({ t: 'timNome', jogo, nome });
  },
  /** Time dos sonhos: confirmei o time (ou voltei a mexer) */
  timPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'timPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'timPronto', jogo, pronto });
  },
  /** Frankenstein: escolhi uma das minhas opções de um atributo */
  frkEscolher: (jogo: number, atributo: number, opcao: number) => {
    if (online.stage === 'host' && room) dispatch({ type: 'frkEscolher', id: room.hostId, jogo, atributo, opcao });
    else clientSend({ t: 'frkEscolher', jogo, atributo, opcao });
  },
  /** Frankenstein: o nome da minha criatura ('' = o padrão) */
  frkNome: (jogo: number, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'frkNome', id: room.hostId, jogo, nome });
    else clientSend({ t: 'frkNome', jogo, nome });
  },
  /** Frankenstein: confirmei a criatura (ou voltei a mexer) */
  frkPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'frkPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'frkPronto', jogo, pronto });
  },
  /** Frankenstein: o desenho da minha criatura (data URL); o host devolve a imagem que valeu */
  frkDesenho: (jogo: number, data: string) => {
    if (online.stage === 'host' && room) receberFrkDesenho(room.hostId, jogo, data);
    else clientSend({ t: 'frkDesenho', jogo, data });
  },
  /** Tunado: sou o dono da vez e defini o tema (`fr` null = qualquer franquia marcada) */
  tunTema: (jogo: number, titulo: string, pedido: string, fr: string | null) => {
    if (online.stage === 'host' && room) dispatch({ type: 'tunTema', id: room.hostId, jogo, titulo, pedido, fr });
    else clientSend({ t: 'tunTema', jogo, titulo, pedido, fr });
  },
  /** Tunado: o meu texto pro tema */
  tunTexto: (jogo: number, rodada: number, texto: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'tunTexto', id: room.hostId, jogo, rodada, texto });
    else clientSend({ t: 'tunTexto', jogo, rodada, texto });
  },
  /** Tunado: o personagem que combina com o texto que recebi */
  tunEscolher: (jogo: number, chave: string, fr: string, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'tunEscolher', id: room.hostId, jogo, chave, fr, nome });
    else clientSend({ t: 'tunEscolher', jogo, chave, fr, nome });
  },
  /** Tunado: os traços que fiz por cima do personagem (data URL transparente) */
  tunDesenho: (jogo: number, chave: string, data: string) => {
    if (online.stage === 'host' && room) receberTunDesenho(room.hostId, jogo, chave, data);
    else clientSend({ t: 'tunDesenho', jogo, chave, data });
  },
  /** Corrida de bolinhas: marco (ou desmarco) um personagem */
  corEscolher: (jogo: number, fr: string, nome: string, on: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'corEscolher', id: room.hostId, jogo, fr, nome, on });
    else clientSend({ t: 'corEscolher', jogo, fr, nome, on });
  },
  /** Corrida de bolinhas: terminei de escolher (ou voltei a mexer) */
  corPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'corPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'corPronto', jogo, pronto });
  },
  /** Corrida de bolinhas: quem eu acho que chega em 1º, 2º e 3º (índices das bolinhas) */
  corPalpite: (jogo: number, corrida: number, palpite: number[]) => {
    if (online.stage === 'host' && room) dispatch({ type: 'corPalpite', id: room.hostId, jogo, corrida, palpite });
    else clientSend({ t: 'corPalpite', jogo, corrida, palpite });
  },
  /** Pilote a bolinha: o meu personagem ('' = nenhum) */
  pilEscolher: (jogo: number, fr: string, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'pilEscolher', id: room.hostId, jogo, fr, nome });
    else clientSend({ t: 'pilEscolher', jogo, fr, nome });
  },
  /** Pilote a bolinha: terminei de escolher (ou voltei a mexer) */
  pilPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'pilPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'pilPronto', jogo, pronto });
  },
  /** Pilote a bolinha: onde a minha bolinha está (o host repassa pra todos) */
  pilPos: (jogo: number, corrida: number, e: EstadoBolinha) => {
    if (!e.every(Number.isFinite)) return;
    const curto = arredondar(e);
    if (online.stage === 'host' && room) receberPos(room.hostId, jogo, corrida, curto);
    else clientSend({ t: 'pilPos', jogo, corrida, e: curto });
  },
  /** Pilote a bolinha: passei da chegada (ms desde a largada) */
  pilChegou: (jogo: number, corrida: number, ms: number) => {
    const inteiro = Math.round(ms);
    if (online.stage === 'host' && room) dispatch({ type: 'pilChegou', id: room.hostId, jogo, corrida, ms: inteiro });
    else clientSend({ t: 'pilChegou', jogo, corrida, ms: inteiro });
  },
  /** Empurra-empurra: o meu personagem ('' = nenhum) */
  empEscolher: (jogo: number, fr: string, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'empEscolher', id: room.hostId, jogo, fr, nome });
    else clientSend({ t: 'empEscolher', jogo, fr, nome });
  },
  /** Empurra-empurra: terminei de escolher (ou voltei a mexer) */
  empPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'empPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'empPronto', jogo, pronto });
  },
  /** Futebol: em que time eu jogo */
  futLado: (jogo: number, time: Time) => {
    if (online.stage === 'host' && room) dispatch({ type: 'futLado', id: room.hostId, jogo, time });
    else clientSend({ t: 'futLado', jogo, time });
  },
  /** Futebol: de onde vêm as vagas do time que ninguém escolher (time pronto ou sorteio) */
  futBase: (jogo: number, time: Time, base: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'futBase', id: room.hostId, jogo, time, base });
    else clientSend({ t: 'futBase', jogo, time, base });
  },
  /** Futebol: marquei (ou desmarquei) um personagem */
  futEscolher: (jogo: number, fr: string, nome: string, on: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'futEscolher', id: room.hostId, jogo, fr, nome, on });
    else clientSend({ t: 'futEscolher', jogo, fr, nome, on });
  },
  /** Futebol: terminei de escolher (ou voltei a mexer) */
  futPronto: (jogo: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'futPronto', id: room.hostId, jogo, pronto });
    else clientSend({ t: 'futPronto', jogo, pronto });
  },
  /** Futebol: terminei a minha parte da bandeira (ou voltei a desenhar) */
  futBandeira: (jogo: number, partida: number, pronto: boolean) => {
    if (online.stage === 'host' && room) dispatch({ type: 'futBandeira', id: room.hostId, jogo, partida, pronto });
    else clientSend({ t: 'futBandeira', jogo, partida, pronto });
  },
  /** Futebol: troca dois do meu time de posição */
  futTrocar: (jogo: number, time: Time, a: number, b: number) => {
    if (online.stage === 'host' && room) dispatch({ type: 'futTrocar', id: room.hostId, jogo, time, a, b });
    else clientSend({ t: 'futTrocar', jogo, time, a, b });
  },
  /** Batizado: o nome que dei pro bicho */
  nome: (rodada: number, nome: string) => {
    if (online.stage === 'host' && room) dispatch({ type: 'nome', id: room.hostId, rodada, nome });
    else clientSend({ t: 'nome', rodada, nome });
  },
};

/** Empurra-empurra: o que a cena desenha e pra onde vai o comando (no host, a rodada de verdade; nos outros, a previsão). */
export const empurraDaSala: FonteEmpurra = {
  quadro: () => {
    if (online.stage !== 'host') return previsao.quadro(performance.now());
    andarEmp();
    return mesaEmp.quadro();
  },
  comandar: (jogo, rodada, x, z, impulso) => {
    if (online.stage === 'host') { if (room) mesaEmp.comandar(room.hostId, jogo, rodada, x, z, impulso, Date.now()); return; }
    const e = previsao.comandar(jogo, rodada, x, z, impulso, performance.now());
    if (e) clientSend({ t: 'empCmd', jogo, rodada, ...e });
  },
};

/** Futebol: o que a cena desenha e pra onde vai o comando (no host, a partida de verdade; nos outros, os quadros que chegam). */
export const futebolDaSala: FonteFutebol = {
  quadro: () => {
    const agora = performance.now();
    if (online.stage !== 'host') return recepcaoFut.quadro(agora);
    acabarFut(mesaFut.avancar(agora));
    return mesaFut.quadro(agora);
  },
  comandar: c => {
    if (online.stage === 'host') { const g = partidaFut(); if (room && g) mesaFut.comandar(room.hostId, g.jogo, g.partida, c); return; }
    const e = recepcaoFut.comandar(c, performance.now());
    if (e) clientSend({ t: 'futCmd', ...e });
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
  // Adivinha e os modos de desenho: o teclado é do campo de chute, do quadro e do chat
  if (g?.mode === 'adivinha' || g?.mode === 'desenho' || g?.mode === 'aovivo' || g?.mode === 'telefone' || g?.mode === 'partes') return;
  // Camiseta: 1 e 2 votam no duelo; R gira a roleta (host, com a roleta ligada). Fora do duelo, o teclado é do quadro e
  // dos campos
  if (g?.mode === 'camiseta') {
    const d = g.duelo;
    if (d && !d.resultado && d.possoVotar && (e.key === '1' || e.key === '2')) player.vote(d.seq, +e.key - 1);
    if (d && !d.resultado && (e.key === 'r' || e.key === 'R') && online.stage === 'host' && v?.cfg.roulette) host.spin();
    return;
  }
  // Time dos sonhos e Frankenstein: 1 e 2 votam no duelo; R gira a roleta (host, com a roleta ligada). Montando, o
  // teclado é da busca e do nome; desenhando, do quadro
  if (g?.mode === 'times' || g?.mode === 'frank') {
    const d = g.duelo;
    if (d && !d.resultado && d.possoVotar && (e.key === '1' || e.key === '2')) player.vote(d.seq, +e.key - 1);
    if (d && !d.resultado && (e.key === 'r' || e.key === 'R') && online.stage === 'host' && v?.cfg.roulette) host.spin();
    return;
  }
  // Tunado: 1 a 9 votam na votação; no resto, o teclado é dos campos, da busca e do quadro
  if (g?.mode === 'tunado') {
    const n = +e.key;
    if (g.passo === 'votar' && g.votacao && n >= 1 && n <= g.votacao.itens.length) player.vote(g.votacao.seq, n - 1);
    return;
  }
  // Bolinhas e Futebol: o teclado é da busca e da cena (setas e WASD)
  if (g?.mode === 'corrida' || g?.mode === 'pilotos' || g?.mode === 'empurra' || g?.mode === 'futebol') return;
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
