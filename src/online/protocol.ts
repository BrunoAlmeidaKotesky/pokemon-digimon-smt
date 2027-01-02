// Validação das mensagens que chegam pela rede. Nada aqui lança: o que não tiver o formato esperado vira null.
import type { ClientMsg, HostMsg, PosicaoRede, RoomView } from './types';
import type { EstadoBolinha } from '../bolinhas/tipos';
import { RITMOS, TAMANHOS_ARENA } from '../bolinhas/arena';
import { NIVEIS_BRIGA } from '../bolinhas/brigoes';
import { CAMPOS } from '../bolinhas/ringue';
import type { QuadroRede } from '../futebol/quadro';
import { LIMITE_BOTOES, POR_TIME, type Time } from '../futebol/tipos';
import type { CustomOp } from '../customs/types';
import { CUSTOM_LIMITS } from '../customs/types';
import { validateCustoms, isCustomKey } from '../customs/model';
import { isDataImg } from './artes';
import { lerOps } from './ops';
import { limparFiltrosDaConfig } from './filtros';

/** tamanho máximo do nome de um jogador depois de cleanName */
export const MAX_NAME = 16;
/** limites do que aceitamos pela rede (folgados de propósito: o host limpa o nome depois) */
export const MAX_ID = 64;
export const MAX_WIRE_NAME = 40;
export const MAX_REASON = 200;
/** nome de personagem chutado no Adivinha; nome dado ao bicho no Batizado (o host corta em 40 depois) */
export const MAX_CHUTE = 120;

/** posição e velocidade de uma bolinha: folgado, só pra barrar número absurdo */
const MAX_POS = 1e5;

type Rec = Record<string, unknown>;

const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
/** inteiro finito >= 0 */
const isNat = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
/** o estado de uma bolinha: sempre 7 números finitos */
const isEstado = (x: unknown): x is EstadoBolinha =>
  Array.isArray(x) && x.length === 7 && x.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MAX_POS);

/** um eixo do comando (Empurra-empurra e Futebol): de -1 a 1 */
const isUnidade = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1.01;
const isTime = (x: unknown): x is Time => x === 0 || x === 1;
/** o estado de uma bolinha do Empurra-empurra na foto do host: só inteiros */
const isBolaEmp = (x: unknown): x is number[] => Array.isArray(x) && x.length === CAMPOS + 2 && x.every(n => Number.isSafeInteger(n) && Math.abs(n as number) <= 1e9);

/** Roda o validador; se algo lançar (objeto com getter estranho, Proxy...), devolve null. */
function safe<T>(fn: () => T | null): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

/** Mensagem do jogador pro host. Devolve um objeto novo só com os campos conhecidos. */
export function parseClientMsg(x: unknown): ClientMsg | null {
  return safe((): ClientMsg | null => {
    if (!isRec(x)) return null;
    switch (x.t) {
      case 'hello':
        return isStr(x.id, MAX_ID) && isStr(x.name, MAX_WIRE_NAME) ? { t: 'hello', id: x.id, name: x.name } : null;
      case 'vote':
        return isNat(x.seq) && isNat(x.idx) ? { t: 'vote', seq: x.seq, idx: x.idx } : null;
      case 'pick':
        return isNat(x.round) && isNat(x.att) && isNat(x.idx) ? { t: 'pick', round: x.round, att: x.att, idx: x.idx } : null;
      case 'chute':
        return isNat(x.rodada) && isStr(x.nome, MAX_CHUTE) && x.nome.trim() ? { t: 'chute', rodada: x.rodada, nome: x.nome } : null;
      case 'nome':
        return isNat(x.rodada) && isStr(x.nome, MAX_CHUTE) && x.nome.trim() ? { t: 'nome', rodada: x.rodada, nome: x.nome } : null;
      case 'desenho':
        if (!isNat(x.partida) || !isDataImg(x.data) || !(x.troca === undefined || isNat(x.troca))) return null;
        return { t: 'desenho', partida: x.partida, data: x.data, ...(x.troca !== undefined ? { troca: x.troca } : {}) };
      case 'votoDesenho':
        return isNat(x.partida) && isStr(x.chave, 8) ? { t: 'votoDesenho', partida: x.partida, chave: x.chave } : null;
      case 'chat':
        return isStr(x.texto, 600) && x.texto.trim() ? { t: 'chat', texto: x.texto } : null;
      case 'ops': {
        // `tudo`: o quadro inteiro de quem mandou (voltou depois de cair); pode vir vazio
        const tudo = x.tudo === true;
        const ops = isStr(x.canal, 40) ? lerOps(x.ops, tudo) : null;
        return ops ? { t: 'ops', canal: x.canal as string, ops, ...(tudo ? { tudo: true } : {}) } : null;
      }
      case 'palpite':
        return isNat(x.turno) && isStr(x.texto, 400) && x.texto.trim() ? { t: 'palpite', turno: x.turno, texto: x.texto } : null;
      case 'telefone':
        if (!isNat(x.etapa)) return null;
        if (x.data !== undefined) {
          if (!isDataImg(x.data) || !(x.troca === undefined || isNat(x.troca))) return null;
          return { t: 'telefone', etapa: x.etapa, data: x.data, ...(x.troca !== undefined ? { troca: x.troca } : {}) };
        }
        return isStr(x.texto, 400) && x.texto.trim() ? { t: 'telefone', etapa: x.etapa, texto: x.texto } : null;
      case 'pronto':
        return isNat(x.rodada) && isBool(x.pronto) ? { t: 'pronto', rodada: x.rodada, pronto: x.pronto } : null;
      case 'trocar':
        return isNat(x.vez) && isNat(x.troca) && isBool(x.pedir) ? { t: 'trocar', vez: x.vez, troca: x.troca, pedir: x.pedir } : null;
      // Camiseta (o host ainda confere tudo de novo: rodada, fase, mistura, cor)
      case 'camDesenho':
        if (!isNat(x.rodada) || !isDataImg(x.data) || !(x.ideia === undefined || isNat(x.ideia))) return null;
        return { t: 'camDesenho', rodada: x.rodada, data: x.data, ...(x.ideia !== undefined ? { ideia: x.ideia } : {}) };
      case 'camPergunta':
        return isNat(x.rodada) && isStr(x.texto, 400) && x.texto.trim() ? { t: 'camPergunta', rodada: x.rodada, texto: x.texto } : null;
      case 'camResposta':
        return isNat(x.rodada) && isStr(x.pergunta, 12) && isStr(x.texto, 400) && x.texto.trim()
          ? { t: 'camResposta', rodada: x.rodada, pergunta: x.pergunta, texto: x.texto } : null;
      case 'camPronto':
        return isNat(x.rodada) && (x.passo === 'desenhar' || x.passo === 'perguntar' || x.passo === 'responder') && isBool(x.pronto)
          ? { t: 'camPronto', rodada: x.rodada, passo: x.passo, pronto: x.pronto } : null;
      case 'camMistura':
        return isNat(x.rodada) && isNat(x.troca) ? { t: 'camMistura', rodada: x.rodada, troca: x.troca } : null;
      case 'camMontar':
        return isNat(x.rodada) && isStr(x.desenho, 12) && isStr(x.frase, 12) && isStr(x.cor, 16) && (x.pos === 'cima' || x.pos === 'baixo')
          ? { t: 'camMontar', rodada: x.rodada, desenho: x.desenho, frase: x.frase, cor: x.cor, pos: x.pos } : null;
      // Top da galera (o host confere de novo: jogo, fase, franquia, limite e se o personagem existe na lista dele)
      case 'galEscolher':
        return isNat(x.jogo) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE) && x.nome && isBool(x.on)
          ? { t: 'galEscolher', jogo: x.jogo, fr: x.fr, nome: x.nome, on: x.on } : null;
      case 'galPronto':
        return isNat(x.jogo) && isBool(x.pronto) ? { t: 'galPronto', jogo: x.jogo, pronto: x.pronto } : null;
      // Time dos sonhos (o host confere de novo: jogo, fase, papel, franquia e se o personagem existe na lista dele)
      case 'timEscolher':
        return isNat(x.jogo) && isNat(x.papel) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE)
          ? { t: 'timEscolher', jogo: x.jogo, papel: x.papel, fr: x.fr, nome: x.nome } : null;
      case 'timNome':
        return isNat(x.jogo) && isStr(x.nome, MAX_CHUTE) ? { t: 'timNome', jogo: x.jogo, nome: x.nome } : null;
      case 'timPronto':
        return isNat(x.jogo) && isBool(x.pronto) ? { t: 'timPronto', jogo: x.jogo, pronto: x.pronto } : null;
      // Frankenstein (o host confere de novo: jogo, fase, atributo, se a opção é dele e se o personagem já está na criatura)
      case 'frkEscolher':
        return isNat(x.jogo) && isNat(x.atributo) && isNat(x.opcao) ? { t: 'frkEscolher', jogo: x.jogo, atributo: x.atributo, opcao: x.opcao } : null;
      case 'frkNome':
        return isNat(x.jogo) && isStr(x.nome, MAX_CHUTE) ? { t: 'frkNome', jogo: x.jogo, nome: x.nome } : null;
      case 'frkPronto':
        return isNat(x.jogo) && isBool(x.pronto) ? { t: 'frkPronto', jogo: x.jogo, pronto: x.pronto } : null;
      case 'frkDesenho':
        return isNat(x.jogo) && isDataImg(x.data) ? { t: 'frkDesenho', jogo: x.jogo, data: x.data } : null;
      // Tunado (o host confere de novo: jogo, fase, de quem é o trabalho, a franquia e se o personagem existe na lista dele)
      case 'tunTema':
        return isNat(x.jogo) && isStr(x.titulo, MAX_CHUTE * 2) && isStr(x.pedido, MAX_CHUTE * 2) && (x.fr === null || isStr(x.fr, MAX_ID))
          ? { t: 'tunTema', jogo: x.jogo, titulo: x.titulo, pedido: x.pedido, fr: x.fr } : null;
      case 'tunTexto':
        return isNat(x.jogo) && isNat(x.rodada) && isStr(x.texto, MAX_CHUTE * 2) ? { t: 'tunTexto', jogo: x.jogo, rodada: x.rodada, texto: x.texto } : null;
      case 'tunEscolher':
        return isNat(x.jogo) && isStr(x.chave, 8) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE)
          ? { t: 'tunEscolher', jogo: x.jogo, chave: x.chave, fr: x.fr, nome: x.nome } : null;
      case 'tunDesenho':
        return isNat(x.jogo) && isStr(x.chave, 8) && isDataImg(x.data) ? { t: 'tunDesenho', jogo: x.jogo, chave: x.chave, data: x.data } : null;
      // Bolinhas (o host confere de novo: jogo, fase, corrida, quem corre, se o personagem existe na lista dele e o tempo)
      case 'corEscolher':
        return isNat(x.jogo) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE) && x.nome && isBool(x.on)
          ? { t: 'corEscolher', jogo: x.jogo, fr: x.fr, nome: x.nome, on: x.on } : null;
      case 'corPalpite':
        return isNat(x.jogo) && isNat(x.corrida) && Array.isArray(x.palpite) && x.palpite.length === 3 && x.palpite.every(isNat)
          ? { t: 'corPalpite', jogo: x.jogo, corrida: x.corrida, palpite: [...(x.palpite as number[])] } : null;
      case 'corPronto': case 'pilPronto': case 'empPronto': case 'futPronto':
        return isNat(x.jogo) && isBool(x.pronto) ? { t: x.t, jogo: x.jogo, pronto: x.pronto } : null;
      case 'pilEscolher':
        return isNat(x.jogo) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE) ? { t: 'pilEscolher', jogo: x.jogo, fr: x.fr, nome: x.nome } : null;
      case 'empEscolher':
        return isNat(x.jogo) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE) ? { t: 'empEscolher', jogo: x.jogo, fr: x.fr, nome: x.nome } : null;
      // o tamanho do comando quem corta é a física: aqui, só não pode ser absurdo
      case 'empCmd':
        return isNat(x.jogo) && isNat(x.rodada) && isNat(x.n) && isUnidade(x.x) && isUnidade(x.z) && isBool(x.impulso)
          ? { t: 'empCmd', jogo: x.jogo, rodada: x.rodada, n: x.n, x: x.x, z: x.z, impulso: x.impulso } : null;
      // Futebol (o host confere de novo: passo, time, cota e se o personagem existe na lista dele)
      case 'futLado':
        return isNat(x.jogo) && isTime(x.time) ? { t: 'futLado', jogo: x.jogo, time: x.time } : null;
      case 'futBase':
        return isNat(x.jogo) && isTime(x.time) && isStr(x.base, MAX_ID) ? { t: 'futBase', jogo: x.jogo, time: x.time, base: x.base } : null;
      case 'futEscolher':
        return isNat(x.jogo) && isStr(x.fr, MAX_ID) && isStr(x.nome, MAX_CHUTE) && x.nome && isBool(x.on)
          ? { t: 'futEscolher', jogo: x.jogo, fr: x.fr, nome: x.nome, on: x.on } : null;
      case 'futBandeira':
        return isNat(x.jogo) && isNat(x.partida) && isBool(x.pronto) ? { t: 'futBandeira', jogo: x.jogo, partida: x.partida, pronto: x.pronto } : null;
      case 'futTrocar':
        return isNat(x.jogo) && isTime(x.time) && isNat(x.a) && isNat(x.b) ? { t: 'futTrocar', jogo: x.jogo, time: x.time, a: x.a, b: x.b } : null;
      case 'futCmd':
        return isNat(x.jogo) && isNat(x.partida) && isUnidade(x.x) && isUnidade(x.y) && isNat(x.b) && x.b < LIMITE_BOTOES
          ? { t: 'futCmd', jogo: x.jogo, partida: x.partida, x: x.x, y: x.y, b: x.b } : null;
      case 'pilPos':
        return isNat(x.jogo) && isNat(x.corrida) && isEstado(x.e) ? { t: 'pilPos', jogo: x.jogo, corrida: x.corrida, e: [...x.e] as unknown as EstadoBolinha } : null;
      case 'pilChegou':
        return isNat(x.jogo) && isNat(x.corrida) && isNat(x.ms) ? { t: 'pilChegou', jogo: x.jogo, corrida: x.corrida, ms: x.ms } : null;
      case 'custom': {
        const op = parseCustomOp(x.op);
        return op ? { t: 'custom', op } : null;
      }
      case 'leave':
        return { t: 'leave' };
      case 'ping':
        return { t: 'ping' };
      default:
        return null;
    }
  });
}

function isPlayerView(p: unknown): boolean {
  return (
    isRec(p) &&
    isStr(p.id, MAX_ID) &&
    isStr(p.name, MAX_WIRE_NAME) &&
    isBool(p.host) &&
    isBool(p.online) &&
    isBool(p.voted)
  );
}

const isArr = (x: unknown, ok: (y: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok);
const isText = (x: unknown): x is string => typeof x === 'string';
/** personagem: o que a carta usa (nome, imagem, franquia) */
const isEntry = (e: unknown): boolean => isRec(e) && isText(e.name) && isText(e.img) && isText(e.fr);
const isEntryOrNull = (e: unknown): boolean => e === null || isEntry(e);
const isMatch = (m: unknown): boolean => isRec(m) && isEntryOrNull(m.a) && isEntryOrNull(m.b) && isEntryOrNull(m.w);
const isCup = (c: unknown): boolean =>
  isRec(c) && isArr(c.round, isEntry) && isArr(c.next, isEntry) && isNat(c.i) &&
  isArr(c.rounds, r => isArr(r, isMatch)) && (c.rounds as unknown[]).length > 0 && isRec(c.losers) && isEntryOrNull(c.champ);

/**
 * Filtro por franquia de um modo: objeto ou ausente (host de versão anterior não manda). O conteúdo quem limpa é
 * limparFiltros, no parseHostMsg: franquia ou faceta que esta versão não conhece só some, sem derrubar a visão.
 */
const filtrosOk = (m: Rec): boolean => m.filtros === undefined || isRec(m.filtros);
/** campo que host de outra versão pode não mandar: ausente ou inteiro >= 0 */
const natOuNada = (x: unknown): boolean => x === undefined || isNat(x);

function isCfg(c: unknown): boolean {
  return isRec(c) && isText(c.mode) && isBool(c.secret) && isBool(c.roulette) &&
    isArr(c.duel, isText) && isArr(c.trio, isText) && isArr(c.quartet, isText) &&
    isRec(c.cup) && isArr(c.cup.frs, isText) && isNat(c.cup.size) && filtrosOk(c.cup) &&
    isRec(c.draft) && isArr(c.draft.frs, isText) && isNat(c.draft.x) && isNat(c.draft.rounds) && filtrosOk(c.draft) &&
    (c.customEdit === undefined || isBool(c.customEdit)) &&
    // host de versão anterior ao Ranking não manda `rank` (nem, antes do Adivinha, `adivinha`)
    (c.rank === undefined || (isRec(c.rank) && isArr(c.rank.frs, isText) && isNat(c.rank.size) && isBool(c.rank.mix) && filtrosOk(c.rank))) &&
    (c.adivinha === undefined || (isRec(c.adivinha) && isText(c.adivinha.grupo) && isText(c.adivinha.submodo) &&
      isNat(c.adivinha.rodadas) && isNat(c.adivinha.tempo) && (c.adivinha.recorte === undefined || isArr(c.adivinha.recorte, isText)) &&
      // várias franquias e vários modos: host de versão anterior não manda
      (c.adivinha.grupos === undefined || isArr(c.adivinha.grupos, isText)) &&
      (c.adivinha.submodos === undefined || isArr(c.adivinha.submodos, isText)) &&
      (c.adivinha.recortes === undefined || (isRec(c.adivinha.recortes) && Object.values(c.adivinha.recortes).every(r => isArr(r, isText)))))) &&
    // host de versão anterior ao Batizado não manda `batizado`
    (c.batizado === undefined || (isRec(c.batizado) && isArr(c.batizado.frs, isText) && isNat(c.batizado.rodadas) && isNat(c.batizado.tempo))) &&
    // host de versão anterior ao Desenho não manda `desenho`
    (c.desenho === undefined || (isRec(c.desenho) && isArr(c.desenho.frs, isText) && isArr(c.desenho.tipos, isText) &&
      isNat(c.desenho.rodadas) && isNat(c.desenho.tempo) && isNat(c.desenho.olhar) && filtrosOk(c.desenho))) &&
    // host de versão anterior não manda os modos de desenho ao vivo
    (c.aovivo === undefined || (isRec(c.aovivo) && isArr(c.aovivo.frs, isText) && isNat(c.aovivo.rodadas) && isNat(c.aovivo.tempo) && isBool(c.aovivo.dicas))) &&
    (c.telefone === undefined || (isRec(c.telefone) && isArr(c.telefone.frs, isText) && isNat(c.telefone.tempoDesenho) && isNat(c.telefone.tempoTexto))) &&
    (c.partes === undefined || (isRec(c.partes) && isArr(c.partes.frs, isText) && isNat(c.partes.rodadas) && isNat(c.partes.tempo) && isBool(c.partes.aoVivo))) &&
    // host de versão anterior à Camiseta não manda `camiseta`; o de antes das perguntas manda `tempoFrase` no lugar de
    // `tempoPergunta` e `tempoResposta` (a configuração salva de antes também: até o host mexer, vai assim)
    (c.camiseta === undefined || (isRec(c.camiseta) && isArr(c.camiseta.frs, isText) && isNat(c.camiseta.rodadas) && isNat(c.camiseta.tempoDesenho) &&
      natOuNada(c.camiseta.tempoPergunta) && natOuNada(c.camiseta.tempoResposta) && natOuNada(c.camiseta.tempoFrase) &&
      isNat(c.camiseta.tempoMontar) && filtrosOk(c.camiseta))) &&
    // host de versão anterior ao Top da galera não manda `galera`
    (c.galera === undefined || (isRec(c.galera) && isArr(c.galera.frs, isText) && isNat(c.galera.x) && filtrosOk(c.galera))) &&
    // host de versão anterior ao Time dos sonhos não manda `times`
    (c.times === undefined || (isRec(c.times) && isArr(c.times.frs, isText) && isArr(c.times.papeis, isText) && isNat(c.times.tempo) && filtrosOk(c.times))) &&
    // host de versão anterior ao Frankenstein não manda `frank`
    (c.frank === undefined || (isRec(c.frank) && isArr(c.frank.frs, isText) && isArr(c.frank.atributos, isText) && isNat(c.frank.x) &&
      isNat(c.frank.tempo) && isNat(c.frank.tempoDesenho) && filtrosOk(c.frank))) &&
    // host de versão anterior ao Tunado não manda `tunado`
    (c.tunado === undefined || (isRec(c.tunado) && isArr(c.tunado.frs, isText) && isNat(c.tunado.voltas) && isNat(c.tunado.tempoTema) &&
      isNat(c.tunado.tempoTexto) && isNat(c.tunado.tempoEscolher) && isNat(c.tunado.tempoDesenho) && filtrosOk(c.tunado))) &&
    // host de versão anterior aos modos de bolinhas não manda `corrida` nem `pilotos`
    (c.corrida === undefined || (isRec(c.corrida) && pistaCfgOk(c.corrida) && isNat(c.corrida.x) && isNat(c.corrida.tempoPalpite))) &&
    (c.pilotos === undefined || (isRec(c.pilotos) && pistaCfgOk(c.pilotos) && isBool(c.pilotos.batem))) &&
    // host de versão anterior ao Empurra-empurra não manda `empurra`
    (c.empurra === undefined || (isRec(c.empurra) && isArr(c.empurra.frs, isText) && isNat(c.empurra.rodadas) && isNat(c.empurra.cpus) &&
      (TAMANHOS_ARENA as readonly unknown[]).includes(c.empurra.tamanho) && (RITMOS as readonly unknown[]).includes(c.empurra.ritmo) &&
      (NIVEIS_BRIGA as readonly unknown[]).includes(c.empurra.nivel) && isText(c.empurra.ceu) && filtrosOk(c.empurra))) &&
    // host de versão anterior ao Futebol não manda `futebol`
    (c.futebol === undefined || (isRec(c.futebol) && isArr(c.futebol.frs, isText) && regrasFutOk(c.futebol) && (c.futebol.bandeira === undefined || isBool(c.futebol.bandeira)) && filtrosOk(c.futebol)));
}
const TAMANHOS = ['curta', 'media', 'longa'], DIFICULDADES = ['facil', 'media', 'dificil'];
/** o que os dois modos de bolinhas têm em comum na configuração */
const pistaCfgOk = (m: Rec): boolean => isArr(m.frs, isText) && isNat(m.corridas) && TAMANHOS.includes(m.tamanho as string) &&
  DIFICULDADES.includes(m.dificuldade as string) &&
  // céu que esta versão não conhece (ou host sem o campo) vira 'sorteado' na tela (baseSettings)
  (m.ceu === undefined || isText(m.ceu)) && filtrosOk(m);
const isPistaOuNada = (p: unknown): boolean => p === null || (isRec(p) && isNat(p.semente) && TAMANHOS.includes(p.tamanho as string) && DIFICULDADES.includes(p.dificuldade as string));
const isRecusa = (r: unknown): boolean => r === null || (isRec(r) && isText(r.fr) && isText(r.nome));
const isPlacar = (p: unknown): boolean => isArr(p, x => isRec(x) && isText(x.id) && isText(x.nome) && isNat(x.pontos));
const regrasFutOk = (r: Rec): boolean => isNat(r.n) && isNat(r.minutos) && isText(r.nivel) && isBool(r.faltas) && isBool(r.impedimento) && isBool(r.penaltis) && (r.placas === undefined || isArr(r.placas, isText));
/** um valor pra cada time */
const isPar = (p: unknown, f: (x: unknown) => boolean): boolean => Array.isArray(p) && p.length === 2 && p.every(f);
const isResumoFut = (r: unknown): boolean => isRec(r) && isPar(r.placar, isNat) && (r.vence === null || isTime(r.vence)) && (r.disputa === null || isPar(r.disputa, c => isArr(c, isBool))) &&
  isArr(r.gols, x => isRec(x) && isNat(x.j) && isTime(x.time) && isNum(x.minuto) && isBool(x.contra) && isNum(x.passe)) &&
  isRec(r.numeros) && NUMEROS_FUT.every(k => isPar((r.numeros as Rec)[k], isNum));
const NUMEROS_FUT = ['posse', 'chutes', 'noGol', 'passes', 'certos', 'faltas', 'escanteios', 'impedimentos', 'amarelos', 'vermelhos', 'desarmes', 'defesas'];
/** a ordem de chegada: cada bolinha (0 a n-1) uma vez */
const isOrdem = (o: unknown, n: number): boolean => isArr(o, i => isNat(i) && i < n) && (o as unknown[]).length === n && new Set(o as number[]).size === n;

/** Pedido de mudança nas franquias customizadas (o host ainda confere tudo de novo ao aplicar). */
function parseCustomOp(o: unknown): CustomOp | null {
  if (!isRec(o) || !isCustomKey(o.key)) return null;
  const txt = (s: unknown): s is string => isStr(s, CUSTOM_LIMITS.label * 4);
  if (o.op === 'label') return isStr(o.id, 32) && txt(o.name) ? { op: 'label', key: o.key, id: o.id, name: o.name } : null;
  if (o.op === 'add' && Array.isArray(o.items) && o.items.length > 0 && o.items.length <= 50 &&
    o.items.every(i => isRec(i) && txt(i.name) && isStr(i.data, CUSTOM_LIMITS.dataChars)))
    return { op: 'add', key: o.key, items: (o.items as { name: string; data: string }[]).map(i => ({ name: i.name, data: i.data })) };
  return null;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isPista = (p: unknown): boolean => isRec(p) && isText(p.t) && ['certo', 'parcial', 'errado'].includes(p.c as string) &&
  (p.s === undefined || p.s === 'cima' || p.s === 'baixo');
/** chute do Adivinha: quem, o personagem (null = tempo esgotado) e as pistas do Clássico */
const isChute = (c: unknown): boolean => isRec(c) && isText(c.por) && isText(c.porNome) && (c.alvo === null || isEntry(c.alvo)) &&
  (c.pistas === null || isArr(c.pistas, isPista)) && isBool(c.certo);
/** a troca de personagem de quem pode trocar ou pedir (host antigo não manda: undefined) */
const trocaOk = (t: unknown): boolean => t === undefined || t === null ||
  (isRec(t) && (t.como === 'sozinho' || t.como === 'votacao') && isNat(t.feitas) && isNat(t.max) && isNat(t.pedidos) &&
    isNat(t.podem) && isBool(t.pedi) && isNat(t.vez));

/** Camiseta: uma camiseta na tela, com a pergunta e o original (créditos só depois da rodada). */
const isCamisa = (c: unknown): boolean => isRec(c) && isText(c.id) && isText(c.desenho) && isText(c.frase) && isText(c.pergunta) &&
  isEntryOrNull(c.original) && isText(c.cor) &&
  (c.pos === 'cima' || c.pos === 'baixo') && isBool(c.minha) && (c.vitorias === undefined || isNat(c.vitorias)) &&
  (c.creditos === null || (isRec(c.creditos) && isText(c.creditos.desenho) && isText(c.creditos.frase) && isText(c.creditos.pergunta) &&
    isText(c.creditos.montou)));
const isIdeia = (x: unknown): boolean => isRec(x) && (x.alvo === null || isEntry(x.alvo)) && isText(x.texto);

const parDe = (x: unknown, ok: (y: unknown) => boolean) => Array.isArray(x) && x.length === 2 && x.every(ok);
const ladoOk = (x: unknown) => x === 0 || x === 1;
/** Uma ficha do mata-mata (chave.ts) na tela: nome, um personagem (ou vazio) por item, sorteados e, no fim, o dono. */
const isFicha = (f: unknown): boolean => isRec(f) && isText(f.nome) && isArr(f.itens, isEntryOrNull) && isArr(f.sorteados, isNat) &&
  isBool(f.meu) && (f.dono === null || isText(f.dono)) && isNat(f.vitorias);
/** O duelo da vez do mata-mata (chave.ts), com as fichas conferidas por `ficha`. */
export const isDueloVisto = (d: unknown, ficha: (f: unknown) => boolean = isFicha): boolean => {
  if (d === null) return true;
  if (!isRec(d)) return false;
  const r = d.resultado;
  return isNat(d.seq) && isText(d.titulo) && parDe(d.fichas, ficha) && isBool(d.possoVotar) && (d.mine === null || ladoOk(d.mine)) &&
    isNat(d.podem) && isNat(d.votaram) &&
    (r === null || (isRec(r) && ladoOk(r.w) && parDe(r.votos, isNat) && ['votos', 'empate', 'sorteio', 'roleta', 'wo'].includes(r.como as string) &&
      (r.giro === null || (isRec(r.giro) && isNat(r.giro.id) && parDe(r.giro.among, ladoOk) && isNat(r.giro.start) && isNat(r.giro.total) && isNum(r.giro.age))) &&
      (r.quem === null || parDe(r.quem, q => isArr(q, isText)))));
};
/** Uma criatura do Frankenstein na tela: a ficha e a chave do desenho (null = sem desenho). */
const isFrkFicha = (f: unknown): boolean => isFicha(f) && isRec(f) && (f.desenho === null || isStr(f.desenho, 8));
/** Tunado: um trabalho na tela (texto, personagem, a chave do desenho e, depois da votação, os créditos) e o tema. */
const isTunFicha = (f: unknown): boolean => isRec(f) && isStr(f.chave, 8) && isText(f.texto) && isEntry(f.personagem) &&
  (f.desenho === null || isStr(f.desenho, 8)) && isBool(f.meu) &&
  (f.creditos === null || (isRec(f.creditos) && isText(f.creditos.texto) && textoOuNada(f.creditos.personagem) && textoOuNada(f.creditos.desenho)));
const textoOuNada = (x: unknown): boolean => x === null || isText(x);
const isTunTema = (t: unknown): boolean => t === null || (isRec(t) && isText(t.titulo) && isText(t.pedido) && textoOuNada(t.fr) && isBool(t.sorteado));
/** Tunado: a votação e o resultado (os índices apontam pros itens). */
function isTunVotacao(x: unknown): boolean {
  if (!isRec(x) || !isNat(x.seq) || !isArr(x.itens, isTunFicha) || !isNat(x.podem) || !isNat(x.votaram)) return false;
  const n = (x.itens as unknown[]).length;
  const idx = (i: unknown) => isNat(i) && i < n;
  const r = x.resultado;
  return (x.mine === null || idx(x.mine)) &&
    (r === null || (isRec(r) && (r.w === null || idx(r.w)) && ['votos', 'empate', 'unico', 'nenhum'].includes(r.como as string) &&
      isArr(r.votos, isNat) && (r.votos as unknown[]).length === n &&
      (r.quem === null || (isArr(r.quem, q => isArr(q, isText)) && (r.quem as unknown[]).length === n)) &&
      (r.giro === null || (isRec(r.giro) && isNat(r.giro.id) && isArr(r.giro.among, idx) && (r.giro.among as unknown[]).length > 0 &&
        isNat(r.giro.start) && isNat(r.giro.total) && isNum(r.giro.age)))));
}
/** A chave do mata-mata na tela (só os nomes). */
const isChaveVista = (c: unknown): boolean => isArr(c, e => isRec(e) && isText(e.titulo) && (e.folga === null || isText(e.folga)) &&
  isArr(e.duelos, x => isRec(x) && isText(x.a) && isText(x.b) && (x.w === null || ladoOk(x.w)) && isBool(x.wo)));

/** O jogo, conferido pelo modo (o que a tela de cada modo usa direto). */
function isGame(g: unknown): boolean {
  if (!isRec(g)) return false;
  switch (g.mode) {
    case 'duel': case 'trio': case 'quartet':
      return isArr(g.frs, isText) && isArr(g.streak, isNat);
    case 'cup':
      return isCup(g.cup) && isText(g.title) && isText(g.count);
    case 'draft': {
      const me = g.me;
      const meOk = me === null || (isRec(me) && (me.fi === null || isNat(me.fi)) && isArr(me.opts, isEntry) &&
        isArr(me.picks, isEntryOrNull) && isNat(me.att) && isBool(me.skipped));
      return isArr(g.frs, isText) && isNat(g.x) && isNat(g.rounds) && isNat(g.round) && isNat(g.reveal) &&
        ['pick', 'reveal', 'final', 'end'].includes(g.step as string) && meOk &&
        isArr(g.progress, p => isRec(p) && isText(p.id) && isText(p.name) && isText(p.state)) &&
        (g.redo === null || isArr(g.redo, isText)) && isArr(g.qualified, isEntry) &&
        (g.final === null || isCup(g.final)) && isText(g.title) && isText(g.count) && isEntryOrNull(g.champion) &&
        (g.history === null || isArr(g.history, h => isRec(h) && isNat(h.round) &&
          isArr(h.teams, t => isRec(t) && isText(t.id) && isText(t.name) && isArr(t.picks, isEntry))));
    }
    case 'rank':
      return isNat(g.size) && isBool(g.mix) && isNat(g.cur) &&
        isArr(g.tops, t => isRec(t) && (t.fr === null || isText(t.fr)) && isArr(t.slots, isEntryOrNull) && isNat(t.left));
    case 'galera': {
      const top = (t: unknown) => isRec(t) && (t.fr === null || isText(t.fr)) && isArr(t.slots, isEntryOrNull) && isNat(t.left);
      return isNat(g.jogo) && isArr(g.frs, isText) && isNat(g.x) &&
        ['escolher', 'ranking', 'previa', 'final', 'fim'].includes(g.passo as string) && isArr(g.prontos, isText) &&
        isArr(g.contagem, c => isRec(c) && isText(c.id) && isNat(c.n)) &&
        isRec(g.minhas) && Object.values(g.minhas).every(l => isArr(l, isText)) &&
        (g.recusa === null || (isRec(g.recusa) && isText(g.recusa.fr) && isText(g.recusa.nome))) &&
        isArr(g.tops, top) && isNat(g.cur) && (g.final === null || top(g.final)) && isArr(g.autores, isText) &&
        // a tela usa o top da vez e o da final direto
        (g.passo !== 'ranking' || g.cur < (g.tops as unknown[]).length) && (g.passo !== 'final' || g.final !== null);
    }
    case 'times': {
      const m = g.meu;
      return isNat(g.jogo) && isArr(g.frs, isText) && isArr(g.papeis, isText) && isNat(g.tempo) &&
        ['montar', 'duelo', 'fim'].includes(g.passo as string) && isNum(g.restante) && isArr(g.jogam, isText) && isArr(g.prontos, isText) &&
        isArr(g.contagem, c => isRec(c) && isText(c.id) && isNat(c.n)) &&
        (m === null || (isRec(m) && isArr(m.slots, isEntryOrNull) && isText(m.nome) && isText(m.padrao))) &&
        (g.recusa === null || (isRec(g.recusa) && isText(g.recusa.fr) && isText(g.recusa.nome))) &&
        isDueloVisto(g.duelo) && isNat(g.atual) && isChaveVista(g.chave) && isArr(g.semTime, isText) &&
        (g.campeao === null || isFicha(g.campeao)) && (g.galeria === null || isArr(g.galeria, isFicha)) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos)) &&
        // a tela usa o duelo direto nos duelos
        (g.passo !== 'duelo' || g.duelo !== null);
    }
    case 'frank': {
      const m = g.meu;
      const ofertasOk = (o: unknown) => isArr(o, l => isArr(l, isEntry));
      return isNat(g.jogo) && isArr(g.frs, isText) && isArr(g.atributos, isText) && isNat(g.x) &&
        ['montar', 'desenhar', 'duelo', 'fim'].includes(g.passo as string) && isNum(g.restante) && isBool(g.relogio) && isBool(g.encerrando) &&
        isArr(g.jogam, isText) && isArr(g.prontos, isText) && isArr(g.contagem, c => isRec(c) && isText(c.id) && isNat(c.n)) &&
        (m === null || (isRec(m) && ofertasOk(m.ofertas) && isArr(m.escolhas, e => e === null || isNat(e)) && isText(m.nome) && isText(m.padrao) &&
          isArr(m.sorteados, isNat) && (m.desenho === null || isStr(m.desenho, 8)) && isBool(m.desenha) &&
          // a tela usa as ofertas de cada atributo direto
          (m.ofertas as unknown[]).length === (g.atributos as unknown[]).length && (m.escolhas as unknown[]).length === (g.atributos as unknown[]).length)) &&
        isDueloVisto(g.duelo, isFrkFicha) && isNat(g.atual) && isChaveVista(g.chave) && isArr(g.semCriatura, isText) &&
        (g.campeao === null || isFrkFicha(g.campeao)) && (g.galeria === null || isArr(g.galeria, isFrkFicha)) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos)) &&
        (g.passo !== 'duelo' || g.duelo !== null);
    }
    case 'tunado':
      return isNat(g.jogo) && isArr(g.frs, isText) &&
        ['tema', 'texto', 'escolher', 'desenhar', 'votar', 'resultado', 'fim'].includes(g.passo as string) && isBool(g.final) &&
        isNat(g.rodada) && isNat(g.total) && isNum(g.restante) && isBool(g.relogio) && isBool(g.encerrando) &&
        isRec(g.dono) && isText(g.dono.id) && isText(g.dono.nome) && isTunTema(g.tema) && isArr(g.jogam, isText) && isArr(g.prontos, isText) &&
        textoOuNada(g.meuTexto) &&
        isArr(g.minhas, m => isRec(m) && isStr(m.chave, 8) && isText(m.texto) && isEntryOrNull(m.personagem) && (m.desenho === null || isStr(m.desenho, 8)) &&
          // desenhando, a tela usa o personagem direto
          (g.passo !== 'desenhar' || m.personagem !== null)) &&
        (g.recusa === null || (isRec(g.recusa) && isText(g.recusa.fr) && isText(g.recusa.nome))) &&
        (g.votacao === null ? g.passo !== 'votar' && g.passo !== 'resultado' : isTunVotacao(g.votacao)) &&
        (g.campea === null || isTunFicha(g.campea)) &&
        (g.galeria === null || isArr(g.galeria, r => isRec(r) && isText(r.dono) && isTunTema(r.tema) && textoOuNada(r.vencedor) && isArr(r.pecas, isTunFicha))) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos));
    case 'adivinha':
      return isText(g.grupo) && ['classico', 'imagem', 'blur', 'emoji'].includes(g.submodo as string) && isNat(g.rodadas) &&
        isNat(g.tempo) && isNat(g.rodada) && ['chute', 'resultado', 'fim'].includes(g.passo as string) &&
        isArr(g.ordem, isText) && (g.vez === null || isText(g.vez)) && isNum(g.restante) && isArr(g.chutes, isChute) &&
        isNat(g.erros) && isArr(g.emoji, isText) && isNat(g.totalEmoji) && isText(g.imagem) && isNum(g.foco) &&
        (g.recorte === undefined || g.recorte === null || isArr(g.recorte, isText)) &&
        (g.grupos === undefined || isArr(g.grupos, isText)) && (g.submodos === undefined || isArr(g.submodos, isText)) &&
        (g.skin === undefined || isText(g.skin)) && (g.partidas === undefined || isNat(g.partidas)) &&
        isEntryOrNull(g.secreto) && (g.vencedor === null || isText(g.vencedor)) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos)) &&
        isArr(g.historico, h => isRec(h) && isNat(h.rodada) && isEntry(h.secreto) && (h.vencedor === null || isText(h.vencedor)) &&
          isNat(h.chutes) && isText(h.vencedorNome));
    case 'batizado': {
      const d = g.duelo;
      const par = (x: unknown, ok: (y: unknown) => boolean) => Array.isArray(x) && x.length === 2 && x.every(ok);
      const lado = (x: unknown) => x === 0 || x === 1;
      const dOk = d === null || (isRec(d) && isNat(d.seq) && isText(d.titulo) && par(d.nomes, isText) &&
        (d.autores === null || par(d.autores, isText)) && isBool(d.souAutor) && (d.possoVotar === undefined || isBool(d.possoVotar)) &&
        (d.bichos === undefined || par(d.bichos, isEntry)) && (d.mine === null || lado(d.mine)) &&
        isNat(d.podem) && isNat(d.votaram) &&
        (d.resultado === null || (isRec(d.resultado) && lado(d.resultado.w) && par(d.resultado.votos, isNat) &&
          ['votos', 'empate', 'sorteio', 'roleta'].includes(d.resultado.como as string) &&
          // host de antes da roleta não manda `giro`
          (d.resultado.giro === undefined || d.resultado.giro === null || (isRec(d.resultado.giro) && isNat(d.resultado.giro.id) &&
            par(d.resultado.giro.among, lado) && isNat(d.resultado.giro.start) && isNat(d.resultado.giro.total) && isNum(d.resultado.giro.age))) &&
          (d.resultado.quem === null || par(d.resultado.quem, q => isArr(q, isText))))));
      const nomeAutor = (x: unknown) => isRec(x) && isText(x.nome) && isText(x.autor);
      return dOk && isArr(g.frs, isText) && isNat(g.rodadas) && isNat(g.tempo) && isNat(g.rodada) &&
        ['nomear', 'duelo', 'resultado', 'final', 'fim'].includes(g.passo as string) && isText(g.img) && isText(g.fr) &&
        isNum(g.restante) && isNat(g.prontos) && isNat(g.total) && isArr(g.quemMandou, isText) && (g.meu === null || isText(g.meu)) &&
        (g.atual === undefined || isNat(g.atual)) &&
        isArr(g.chave, e => isRec(e) && isText(e.titulo) && (e.folga === null || isText(e.folga)) &&
          isArr(e.duelos, x => isRec(x) && isText(x.a) && isText(x.b) && (x.w === null || lado(x.w)))) &&
        isEntryOrNull(g.real) && (g.campeao === null || nomeAutor(g.campeao)) && (g.todos === null || isArr(g.todos, nomeAutor)) &&
        (g.campeaoFinal === undefined || g.campeaoFinal === null ||
          (nomeAutor(g.campeaoFinal) && isRec(g.campeaoFinal) && isNat(g.campeaoFinal.rodada) && isEntry(g.campeaoFinal.bicho))) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos)) &&
        isArr(g.historico, h => isRec(h) && isNat(h.rodada) && isEntry(h.bicho) && isText(h.nome) && isText(h.autor));
    }
    case 'desenho': {
      const giroOk = (x: unknown) => x === null || (isRec(x) && isNat(x.id) && isArr(x.among, isNat) && (x.among as unknown[]).length > 0 &&
        isNat(x.start) && isNat(x.total) && isNum(x.age));
      const r = g.resultado;
      return isArr(g.tipos, isText) && ['tema', 'narracao', 'memoria', 'aovivo', 'telefone', 'partes'].includes(g.tipo as string) &&
        ['olhar', 'desenhar', 'votar', 'resultado', 'sub', 'fim'].includes(g.passo as string) &&
        // a partida de Ao vivo, Telefone ou Monstro dentro do Desenho (host antigo não manda)
        (g.sub === undefined || g.sub === null || (isRec(g.sub) && ['aovivo', 'telefone', 'partes'].includes(g.sub.mode as string) && isGame(g.sub))) &&
        isNat(g.rodadas) && isNat(g.partidas) && isNat(g.partida) && isNat(g.tempo) && isNat(g.olhar) && isNum(g.restante) &&
        isBool(g.encerrando) && isEntryOrNull(g.alvo) && (g.tema === null || (isRec(g.tema) && isText(g.tema.name) && isText(g.tema.fr))) &&
        (g.narrador === null || isText(g.narrador)) && isText(g.narradorNome) && isBool(g.narradorNoAr) && isBool(g.souNarrador) && isBool(g.desenho) && isArr(g.enviados, isText) &&
        isNat(g.desenhistas) && isBool(g.enviei) &&
        isArr(g.quadros, q => isRec(q) && isText(q.chave) && isBool(q.meu) && (q.autor === null || isText(q.autor)) &&
          (q.votos === null || isNat(q.votos)) && (q.quem === null || isArr(q.quem, isText))) &&
        (g.meuVoto === null || isText(g.meuVoto)) && isBool(g.possoVotar) && isNat(g.podem) && isNat(g.votaram) &&
        (r === null || (isRec(r) && (r.vencedor === null || isText(r.vencedor)) && ['votos', 'empate', 'unico', 'nenhum'].includes(r.como as string) && giroOk(r.giro))) &&
        isArr(g.chat, m => isRec(m) && isNat(m.n) && isText(m.de) && isText(m.nome) && isText(m.texto) && isBool(m.narrador)) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos)) &&
        isArr(g.historico, h => isRec(h) && isNat(h.partida) && isText(h.tipo) && isEntry(h.alvo) && isText(h.autor) && (h.chave === null || isText(h.chave))) &&
        (g.trocas === undefined || isNat(g.trocas)) && trocaOk(g.troca);
    }
    case 'aovivo':
      return (g.canal === undefined || isText(g.canal)) && isNat(g.rodadas) && isNat(g.rodada) && isNat(g.turno) && isNat(g.tempo) && ['desenhar', 'revelar', 'fim'].includes(g.passo as string) &&
        isNum(g.restante) && isText(g.desenhista) && isBool(g.souDesenhista) && isEntryOrNull(g.alvo) && isText(g.dica) && isText(g.franquia) &&
        isBool(g.acertei) && isBool(g.assisto) && isNat(g.chutadores) &&
        isArr(g.acertos, a => isRec(a) && isText(a.id) && isText(a.nome) && isNat(a.pontos)) &&
        isArr(g.msgs, m => isRec(m) && isNat(m.n) && isText(m.de) && isText(m.nome) && isText(m.texto) && ['chute', 'acerto', 'quase', 'sabe', 'chat'].includes(m.tipo as string)) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos)) &&
        isArr(g.historico, h => isRec(h) && isNat(h.turno) && isText(h.desenhista) && isEntry(h.alvo) && isNat(h.acertos)) && trocaOk(g.troca);
    case 'telefone': {
      const tf = g.tarefa;
      const baseOk = (b: unknown) => isRec(b) && ((b.de === 'alvo' && isEntry(b.alvo)) || (b.de === 'texto' && isText(b.texto)) || (b.de === 'desenho' && isText(b.chave)));
      return (g.lote === undefined || isNat(g.lote)) && ['jogando', 'mostrar', 'fim'].includes(g.passo as string) && isNat(g.etapa) && isNat(g.etapas) && isNum(g.restante) && isBool(g.encerrando) &&
        // o relógio da etapa e quantos fazem a etapa no ar (host antigo não manda)
        (g.relogio === undefined || isBool(g.relogio)) && (g.autores === undefined || isNat(g.autores)) &&
        (tf === null || (isRec(tf) && isNat(tf.cadeia) && (tf.tipo === 'desenho' || tf.tipo === 'texto') && baseOk(tf.base) && isBool(tf.enviado) &&
          (tf.texto === undefined || isText(tf.texto)) && (tf.trocas === undefined || isNat(tf.trocas)))) && trocaOk(g.troca) &&
        isNat(g.enviados) && isNat(g.jogadores) &&
        isArr(g.cadeias, c => isRec(c) && isText(c.dono) && isEntry(c.alvo) &&
          isArr(c.itens, it => isRec(it) && isText(it.autor) && (it.tipo === 'desenho' || it.tipo === 'texto') && isText(it.texto) && isText(it.chave))) &&
        isRec(g.mostra) && isNat(g.mostra.cadeia) && isNat(g.mostra.item);
    }
    case 'camiseta': {
      const d = g.duelo;
      const par = (x: unknown, ok: (y: unknown) => boolean) => Array.isArray(x) && x.length === 2 && x.every(ok);
      const lado = (x: unknown) => x === 0 || x === 1;
      const r = isRec(d) ? d.resultado : null;
      const dOk = d === null || (isRec(d) && isNat(d.seq) && isText(d.titulo) && par(d.camisas, isCamisa) && isNat(d.seguidas) && isNat(d.faltam) &&
        isBool(d.possoVotar) && (d.mine === null || lado(d.mine)) && isNat(d.podem) && isNat(d.votaram) &&
        (r === null || (isRec(r) && lado(r.w) && par(r.votos, isNat) && ['votos', 'empate', 'sorteio', 'roleta'].includes(r.como as string) &&
          (r.giro === null || (isRec(r.giro) && isNat(r.giro.id) && par(r.giro.among, lado) && isNat(r.giro.start) && isNat(r.giro.total) && isNum(r.giro.age))) &&
          (r.quem === null || par(r.quem, q => isArr(q, isText))))));
      const m = g.mao;
      const maoOk = m === null || (isRec(m) && isArr(m.desenhos, x => isRec(x) && isText(x.id) && isEntryOrNull(x.original)) &&
        isArr(m.frases, f => isRec(f) && isText(f.id) && isText(f.texto) && isText(f.pergunta)) &&
        isNat(m.trocas) && isNat(m.maxTrocas) && isBool(m.outra));
      const id = g.ideias;
      const ideiasOk = id === null || (isRec(id) && isArr(id.desenho, isIdeia) && isArr(id.pergunta, isIdeia));
      const rs = g.responder;
      const responderOk = rs === null || isArr(rs, x => isRec(x) && isText(x.id) && isText(x.texto) && (x.resposta === null || isText(x.resposta)));
      return dOk && maoOk && ideiasOk && responderOk && isNat(g.rodadas) && isNat(g.rodada) &&
        ['desenhar', 'perguntar', 'responder', 'montar', 'duelo', 'resultado', 'final', 'fim'].includes(g.passo as string) &&
        isNat(g.tempo) && isNum(g.restante) && isBool(g.relogio) && isBool(g.encerrando) && isBool(g.participo) &&
        isArr(g.jogam, isText) && isArr(g.prontos, isText) && isNat(g.total) && isNat(g.feitos) &&
        isNat(g.meusDesenhos) && isNat(g.maxDesenhos) && isArr(g.minhasPerguntas, isText) && isNat(g.maxPerguntas) && isNat(g.porJogador) &&
        isArr(g.minhas, isCamisa) &&
        isArr(g.campeas, c => isRec(c) && isNat(c.rodada) && (c.desafio === null || isCamisa(c.desafio)) &&
          (c.sequencia === null || isCamisa(c.sequencia)) && isNat(c.seguidas)) &&
        isArr(g.galeria, isCamisa) && (g.campea === null || isCamisa(g.campea)) &&
        isArr(g.placar, p => isRec(p) && isText(p.id) && isText(p.nome) && isNat(p.pontos));
    }
    case 'corrida': {
      if (!isArr(g.bolinhas, b => isRec(b) && isEntry(b.e) && isArr(b.donos, isText) && isBool(b.minha))) return false;
      const n = (g.bolinhas as unknown[]).length;
      const palpite = (p: unknown) => isArr(p, i => isNat(i) && i < n) && (p as unknown[]).length === 3;
      const r = g.resultado;
      const saiu = g.passo === 'resultado' || g.passo === 'fim';
      return isNat(g.versao) && isNat(g.jogo) && isArr(g.frs, isText) && isNat(g.x) && isBool(g.reduzido) && isNat(g.corridas) && isNat(g.corrida) &&
        ['escolher', 'palpite', 'correr', 'resultado', 'fim'].includes(g.passo as string) && isArr(g.prontos, isText) &&
        isArr(g.contagem, c => isRec(c) && isText(c.id) && isNat(c.n)) && isArr(g.minhas, m => isRec(m) && isText(m.fr) && isText(m.nome)) &&
        isRecusa(g.recusa) && isPistaOuNada(g.pista) && (g.semente === null || isNat(g.semente)) && isNum(g.decorrido) && isNum(g.restante) &&
        isBool(g.relogio) && isArr(g.palpitaram, isText) && (g.meuPalpite === null || palpite(g.meuPalpite)) &&
        (r === null || (isRec(r) && isOrdem(r.ordem, n) && isArr(r.tempos, isNum) && (r.tempos as unknown[]).length === n && isNum(r.duracao))) &&
        (g.palpites === null || isArr(g.palpites, p => isRec(p) && isText(p.id) && isText(p.nome) && palpite(p.palpite) && isNat(p.pontos))) &&
        isArr(g.historico, h => isRec(h) && isNat(h.corrida) && isArr(h.podio, isEntry)) && isPlacar(g.placar) &&
        // a tela usa a pista, a semente e o resultado direto
        (g.passo === 'escolher' || g.pista !== null) && (g.passo !== 'correr' || g.semente !== null) && (!saiu || (r !== null && g.palpites !== null));
    }
    case 'pilotos': {
      const piloto = (p: unknown) => isRec(p) && isText(p.id) && isText(p.nome) && isEntry(p.e) && isText(p.cor) && (p.ms === null || isNum(p.ms));
      const saiu = g.passo === 'resultado' || g.passo === 'fim';
      return isNat(g.versao) && isNat(g.jogo) && isArr(g.frs, isText) && isNat(g.corridas) && isNat(g.corrida) &&
        ['escolher', 'correr', 'resultado', 'fim'].includes(g.passo as string) && isBool(g.batem) && isArr(g.prontos, isText) &&
        isEntryOrNull(g.meu) && isBool(g.sorteado) && isRecusa(g.recusa) && isArr(g.pilotos, piloto) && isPistaOuNada(g.pista) &&
        isNum(g.comprimento) && isNum(g.decorrido) && isNum(g.restante) && isBool(g.fechando) &&
        (g.resultado === null || isArr(g.resultado, p => piloto(p) && isRec(p) && isNum(p.progresso) && isNat(p.pontos))) &&
        isArr(g.historico, h => isRec(h) && isNat(h.corrida) && isArr(h.podio, p => isRec(p) && isText(p.nome) && isEntry(p.e) && isNum(p.ms))) &&
        isPlacar(g.placar) && (g.passo !== 'correr' || g.pista !== null) && (!saiu || g.resultado !== null);
    }
    case 'empurra': {
      const quem = (p: unknown) => isRec(p) && isText(p.id) && isText(p.nome) && isEntry(p.e) && isText(p.cor) && isBool(p.cpu) && (p.ms === null || isNum(p.ms));
      const a = g.arena, saiu = g.passo === 'resultado' || g.passo === 'fim';
      // a arena é gerada na hora a partir disto: `n` grande demais travaria o aparelho
      const arenaOk = a === null || (isRec(a) && isNat(a.semente) && isNat(a.n) && a.n >= 1 && a.n <= 16 &&
        (TAMANHOS_ARENA as readonly unknown[]).includes(a.tamanho) && (RITMOS as readonly unknown[]).includes(a.ritmo));
      return arenaOk && isNat(g.versao) && isNat(g.jogo) && isArr(g.frs, isText) && isNat(g.rodadas) && isNat(g.rodada) &&
        ['escolher', 'jogar', 'resultado', 'fim'].includes(g.passo as string) && isArr(g.prontos, isText) && isEntryOrNull(g.meu) && isBool(g.sorteado) &&
        isRecusa(g.recusa) && isArr(g.participantes, p => quem(p) && isRec(p) && (p.por === null || isText(p.por))) && (g.participantes as unknown[]).length <= 16 && isNum(g.decorrido) &&
        (g.resultado === null || isArr(g.resultado, p => quem(p) && isRec(p) && isNat(p.lugar) && isNat(p.pontos) && isNat(p.derrubou))) &&
        isArr(g.historico, h => isRec(h) && isNat(h.rodada) && isArr(h.vencedores, p => isRec(p) && isText(p.nome) && isEntry(p.e))) && isPlacar(g.placar) &&
        (g.passo !== 'jogar' || (isRec(a) && a.n === (g.participantes as unknown[]).length)) && (!saiu || g.resultado !== null);
    }
    case 'futebol': {
      const elenco = (t: unknown) => isArr(t, x => isRec(x) && isEntry(x.e) && isRec(x.at) && Object.values(x.at).every(isNum)) && (t as unknown[]).length <= POR_TIME.max;
      const tam = (i: number) => (g.elencos as unknown[][])[i]!.length;
      return isNat(g.versao) && isNat(g.jogo) && isRec(g.regras) && regrasFutOk(g.regras) && ['times', 'bandeira', 'escala', 'jogar', 'fim'].includes(g.passo as string) && isNat(g.n) &&
        isRec(g.lados) && Object.values(g.lados).every(isTime) && isPar(g.bases, isText) && isNat(g.cota) && isArr(g.minhas, m => isRec(m) && isText(m.fr) && isText(m.nome)) &&
        isArr(g.doTime, p => isRec(p) && isText(p.id) && isArr(p.nomes, isText)) && isNat(g.outros) && isRecusa(g.recusa) && isArr(g.prontos, isText) && isNat(g.partida) &&
        isPar(g.elencos, elenco) && isEntryOrNull(g.bola) && isNat(g.semente) && isArr(g.jogadores, p => isRec(p) && isText(p.id) && isText(p.nome) && isTime(p.time)) &&
        (g.resumo === null || isResumoFut(g.resumo)) && isPlacar(g.placar) &&
        // a tela monta o campo e os times direto daqui
        (g.passo === 'times' || (tam(0) >= POR_TIME.min && tam(0) === tam(1))) && (g.passo !== 'fim' || g.resumo !== null);
    }
    case 'partes': {
      const area = (a: unknown) => isRec(a) && isNum(a.x) && isNum(a.y) && isNum(a.w) && isNum(a.h);
      return (g.canal === undefined || isText(g.canal)) && isNat(g.rodadas) && isNat(g.rodada) && ['desenhar', 'revelar', 'fim'].includes(g.passo as string) && isNat(g.tempo) &&
        isNum(g.restante) && (g.relogio === undefined || isBool(g.relogio)) &&
        isBool(g.encerrando) && isBool(g.aoVivo) && isEntry(g.alvo) && (g.minhaArea === null || area(g.minhaArea)) &&
        isArr(g.areas, a => area(a) && isRec(a) && isText(a.id) && isText(a.nome) && isBool(a.pronto)) &&
        isArr(g.historico, h => isRec(h) && isNat(h.rodada) && isEntry(h.alvo)) && trocaOk(g.troca);
    }
    default:
      return false;
  }
}

/** A votação aberta (ou com resultado). No Ranking (`pos`), os índices são posições de 0 a pos.n - 1. */
function isVote(v: unknown): boolean {
  if (!isRec(v)) return false;
  const p = v.pos;
  if (!(p === undefined || (isRec(p) && isNat(p.n) && isArr(p.free, i => isNat(i) && i < (p.n as number))))) return false;
  const n = isRec(p) ? (p.n as number) : Array.isArray(v.items) ? v.items.length : -1;
  const idx = (i: unknown) => isNat(i) && i < n;
  if (!isNat(v.seq) || !isArr(v.items, isEntry) || !isArr(v.extras, isText) || !(v.mine === null || idx(v.mine))) return false;
  const r = v.result;
  if (r === null) return true;
  if (!isRec(r) || !isArr(r.counts, isNat) || (r.counts as unknown[]).length !== n || !idx(r.win)) return false;
  if (!(r.voters === null || isArr(r.voters, x => isArr(x, isText)))) return false;
  if (!(r.tie === null || isArr(r.tie, idx)) || !['votos', 'empate', 'roleta'].includes(r.how as string)) return false;
  const s = r.spin;
  return s === null || (isRec(s) && isNat(s.id) && isArr(s.among, idx) && (s.among as unknown[]).length > 0 &&
    isNat(s.start) && isNat(s.total) && typeof s.age === 'number');
}

/** Conferência da visão: tudo o que a tela usa direto tem o tipo certo; visão torta é ignorada. */
function isRoomView(v: unknown): v is RoomView {
  return (
    isRec(v) &&
    isStr(v.code, MAX_ID) &&
    isStr(v.me, MAX_ID) &&
    isStr(v.hostId, MAX_ID) &&
    (v.phase === 'lobby' || v.phase === 'play') &&
    typeof v.notice === 'string' &&
    Array.isArray(v.players) &&
    v.players.every(isPlayerView) &&
    isCfg(v.cfg) &&
    (v.game === null || isGame(v.game)) &&
    (v.vote === null || isVote(v.vote))
  );
}

/**
 * Mensagem do host pro jogador. Em 'state', a visão volta como veio (já conferida); só o filtro por franquia de cada
 * modo, quando vem, volta limpo (limparFiltros) numa cópia da configuração.
 */
export function parseHostMsg(x: unknown): HostMsg | null {
  return safe((): HostMsg | null => {
    if (!isRec(x)) return null;
    switch (x.t) {
      case 'welcome':
        return isStr(x.id, MAX_ID) ? { t: 'welcome', id: x.id } : null;
      case 'state': {
        if (!isRoomView(x.view)) return null;
        const cfg = limparFiltrosDaConfig(x.view.cfg);
        return { t: 'state', view: cfg === x.view.cfg ? x.view : { ...x.view, cfg } };
      }
      case 'reject':
        return isStr(x.reason, MAX_REASON) ? { t: 'reject', reason: x.reason } : null;
      case 'kicked':
        return { t: 'kicked' };
      case 'closed':
        return { t: 'closed' };
      case 'replaced':
        return { t: 'replaced' };
      case 'customs': {
        const list = validateCustoms(x.list);
        return list ? { t: 'customs', list } : null;
      }
      case 'ops': {
        const tudo = x.tudo === true;
        const ops = isStr(x.canal, 40) ? lerOps(x.ops, tudo) : null;
        return ops ? { t: 'ops', canal: x.canal as string, ops, ...(tudo ? { tudo: true } : {}) } : null;
      }
      case 'montado':
        return isStr(x.chave, 40) && isDataImg(x.data) ? { t: 'montado', chave: x.chave, data: x.data } : null;
      case 'pilPosicoes':
        return isNat(x.jogo) && isNat(x.corrida) && Array.isArray(x.lista) && x.lista.length <= 32 &&
          x.lista.every(p => Array.isArray(p) && isStr(p[0], MAX_ID) && isEstado(p.slice(1)))
          ? { t: 'pilPosicoes', jogo: x.jogo, corrida: x.corrida, lista: x.lista as PosicaoRede[] } : null;
      case 'empFoto':
        return isNat(x.jogo) && isNat(x.rodada) && Number.isSafeInteger(x.k) && Number.isSafeInteger(x.fim) && Math.abs(x.k as number) < 1e6 && Math.abs(x.fim as number) < 1e6 &&
          Array.isArray(x.b) && x.b.length <= 16 && x.b.every(isBolaEmp)
          ? { t: 'empFoto', jogo: x.jogo, rodada: x.rodada, k: x.k as number, fim: x.fim as number, b: x.b as number[][] } : null;
      // o resto do quadro quem confere é desempacotar (futebol/quadro.ts)
      case 'futQuadro':
        return isNat(x.jogo) && isNat(x.partida) && isRec(x.q) && isStr(x.q.b, 600) && Array.isArray(x.q.n) && x.q.n.length <= 80 && Array.isArray(x.q.l) && x.q.l.length <= 32
          ? { t: 'futQuadro', jogo: x.jogo, partida: x.partida, q: { b: x.q.b, n: x.q.n as number[], l: x.q.l as QuadroRede['l'] } } : null;
      case 'futPano':
        return isNat(x.jogo) && isTime(x.time) && (x.img === '' || isDataImg(x.img)) ? { t: 'futPano', jogo: x.jogo, time: x.time, img: x.img } : null;
      case 'desenhos':
        return isNat(x.partida) && Array.isArray(x.lista) && x.lista.length <= 32 &&
          x.lista.every(d => isRec(d) && isStr(d.chave, 8) && isDataImg(d.data))
          ? { t: 'desenhos', partida: x.partida, lista: (x.lista as { chave: string; data: string }[]).map(d => ({ chave: d.chave, data: d.data })) }
          : null;
      case 'ping':
        return { t: 'ping' };
      default:
        return null;
    }
  });
}

/** caracteres de controle e de direção de texto (que bagunçam a exibição do nome) */
const INVISIBLE = /[\p{Cc}‎‏‪-‮⁦-⁩]/gu;

/** Nome de jogador: espaços viram um só, sem controle, sem sobra nas pontas, até MAX_NAME caracteres. */
export function cleanName(s: string): string {
  const flat = s.replace(/\s/g, ' ').replace(INVISIBLE, '').replace(/ +/g, ' ').trim();
  // Array.from conta por caractere (não corta emoji no meio)
  return Array.from(flat).slice(0, MAX_NAME).join('').trim();
}
