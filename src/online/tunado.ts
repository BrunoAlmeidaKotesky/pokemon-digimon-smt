// Tunado (só online): um tema, um texto, um personagem e um desenho por cima dele. Cada rodada tem um dono (todo mundo é
// dono `voltas` vezes, em ordem sorteada) e passa por cinco fases:
// - tema: o dono escreve o tema ("Eu casaria com..."), o que o pessoal deve escrever e se os personagens saem de uma
//   franquia só ou de qualquer uma das marcadas. Tempo acabou (ou o host seguiu): tema sorteado de TUN_TEMAS.
// - texto: todos escrevem um texto pro tema (o dono também).
// - escolher: os textos são embaralhados e cada um recebe o de outra pessoa, pra escolher o personagem que combina.
//   Quem não escolhe até a fase fechar ganha um sorteado (marcado).
// - desenhar: embaralha de novo; cada um recebe o texto e o personagem que outros fizeram e desenha por cima da imagem.
// - votar: todos os desenhos da rodada, anônimos (vale votar no próprio); empate vai pra roleta. O resultado mostra os
//   créditos: quem escreveu, quem escolheu e quem desenhou.
// Nada fica de fora: com mais gente que textos, um texto vai pra mais de uma pessoa (cada uma escolhe o seu
// personagem); com mais trabalhos que gente (alguém caiu), alguém faz dois, com o tempo dobrado; e trabalho sem desenho
// entra na votação do mesmo jeito. Cada fase é de quem está no ar quando ela abre: quem entra no meio pega a próxima.
// Com duas rodadas ou mais, os vencedores de cada uma disputam a votação final.
// As imagens não ficam aqui (o estado vai pra todos a cada ação): o runtime do host guarda à parte, pela chave anônima
// do trabalho, só os traços (a imagem do personagem fica embaixo, na tela de cada um). Tudo puro: sorteio só com
// ctx.rand, relógio só com ctx.now.
import { shuffle } from '../core/random';
import { planSpin } from '../core/spin';
import { limparFiltros } from '../filtros/facetas';
import type { Entry, FranchiseKey, Item } from '../types';
import { limparLivre } from './texto';
import type { Action, Ctx, OnlineConfig, RoomState, TunFicha, TunPeca, TunRodada, TunadoGame, TunadoView } from './types';

/** Vezes que cada jogador é o dono do tema. */
export const TUN_VOLTAS = { min: 1, max: 3, def: 1 } as const;
/** Segundos de cada fase (0 = sem limite). */
export const TUN_TEMPOS_TEMA = [30, 60, 90, 0] as const;
export const TUN_TEMPOS_TEXTO = [30, 60, 90, 0] as const;
export const TUN_TEMPOS_ESCOLHER = [45, 60, 90, 120, 0] as const;
export const TUN_TEMPOS_DESENHO = [60, 90, 120, 180, 300, 0] as const;
export const TUN_MIN_JOGADORES = 2;
/** Tamanho máximo do tema, do pedido e do texto (em caracteres). */
export const MAX_TEMA = 60;
export const MAX_PEDIDO = 80;
export const MAX_TEXTO = 60;
/** Folga depois do prazo do desenho pros envios do último segundo; e o aviso quando o host encerra o desenho. */
export const TUN_GRACA_MS = 3000;
export const TUN_ENCERRAR_MS = 3000;
/** Pontos: por voto (de quem desenhou), do trabalho vencedor da rodada (desenho, texto, personagem) e da final. */
export const TUN_PONTOS = { voto: 1, desenho: 2, texto: 1, personagem: 1, final: 3 } as const;
export const TUN_PADRAO: OnlineConfig['tunado'] = {
  frs: ['pokemon', 'digimon', 'jojo'], voltas: TUN_VOLTAS.def, tempoTema: 60, tempoTexto: 60, tempoEscolher: 90, tempoDesenho: 120,
};
/** Temas prontos: o botão "Sugerir um tema" do dono, e o sorteio quando ele não escreve a tempo. */
export const TUN_TEMAS: readonly { tema: string; pedido: string }[] = [
  { tema: 'Eu casaria com...', pedido: 'Descreva o par perfeito' },
  { tema: 'O pior colega de quarto', pedido: 'O que ele tem de insuportável?' },
  { tema: 'Virou meu chefe', pedido: 'Como é esse chefe?' },
  { tema: 'Tirei do lixo e adotei', pedido: 'Como ele estava?' },
  { tema: 'Versão de Natal', pedido: 'O que ele ganhou de enfeite?' },
  { tema: 'Depois de três cafés', pedido: 'Como ele ficou?' },
  { tema: 'Segurança de balada', pedido: 'O que faz todo mundo respeitar?' },
  { tema: 'Se fosse um lanche', pedido: 'Qual lanche e com o quê?' },
  { tema: 'O novo vilão da novela', pedido: 'Qual é o visual dele?' },
  { tema: 'Foi pra academia', pedido: 'O que mudou no corpo?' },
  { tema: 'Aposentado na praia', pedido: 'O que ele está usando?' },
  { tema: 'Evolução que ninguém pediu', pedido: 'O que cresceu nele?' },
  { tema: 'Meu pesadelo de ontem', pedido: 'O que tinha de assustador?' },
  { tema: 'Vai abrir um boteco', pedido: 'Como é o dono desse boteco?' },
  { tema: 'Nasceu na roça', pedido: 'O que ele tem de caipira?' },
  { tema: 'Comprei na promoção', pedido: 'Qual é o defeito?' },
  { tema: 'Cantor sertanejo', pedido: 'Como é o visual do show?' },
  { tema: 'Motorista de aplicativo', pedido: 'O que tem de estranho nele?' },
  { tema: 'O bicho de estimação ideal', pedido: 'Como ele tem que ser?' },
  { tema: 'Super-herói do bairro', pedido: 'Qual é o poder e o uniforme?' },
  { tema: 'Acordou de ressaca', pedido: 'Em que estado ele está?' },
  { tema: 'Versão medieval', pedido: 'O que ele carrega ou veste?' },
  { tema: 'Veio do espaço', pedido: 'O que ele tem de alienígena?' },
  { tema: 'Mascote do meu time', pedido: 'Como é esse mascote?' },
  { tema: 'Primeiro encontro', pedido: 'Como ele apareceu arrumado?' },
  { tema: 'Montado com peças de carro', pedido: 'Que peças ele tem?' },
  { tema: 'Rei do carnaval', pedido: 'Como é a fantasia?' },
  { tema: 'Mutante do esgoto', pedido: 'O que nasceu a mais nele?' },
  { tema: 'Virou professor', pedido: 'De que matéria, e com que cara?' },
  { tema: 'Guarda-costas do presidente', pedido: 'O que ele tem de perigoso?' },
];

/** O que o Tunado usa da sala (room.ts): os rótulos das franquias. */
export interface TunIO {
  label: (k: FranchiseKey) => string;
}

/** Configuração dentro dos limites (o que não servir vira o padrão). O filtro por franquia fica (limpo; vazio sai). */
export function tunSettings(c: Partial<OnlineConfig['tunado']> | null | undefined): OnlineConfig['tunado'] {
  const frs = Array.isArray(c?.frs) ? [...new Set(c.frs.filter((k): k is string => typeof k === 'string'))] : [...TUN_PADRAO.frs];
  const de = (lista: readonly number[], x: unknown, padrao: number) => (lista.includes(x as number) ? (x as number) : padrao);
  const v = c?.voltas;
  const filtros = limparFiltros(c?.filtros);
  return {
    frs,
    voltas: typeof v === 'number' && Number.isFinite(v) ? Math.min(TUN_VOLTAS.max, Math.max(TUN_VOLTAS.min, Math.round(v))) : TUN_VOLTAS.def,
    tempoTema: de(TUN_TEMPOS_TEMA, c?.tempoTema, TUN_PADRAO.tempoTema),
    tempoTexto: de(TUN_TEMPOS_TEXTO, c?.tempoTexto, TUN_PADRAO.tempoTexto),
    tempoEscolher: de(TUN_TEMPOS_ESCOLHER, c?.tempoEscolher, TUN_PADRAO.tempoEscolher),
    tempoDesenho: de(TUN_TEMPOS_DESENHO, c?.tempoDesenho, TUN_PADRAO.tempoDesenho),
    ...(Object.keys(filtros).length ? { filtros } : {}),
  };
}

const jogo = (s: RoomState): TunadoGame | null => (s.phase === 'play' && s.game?.mode === 'tunado' ? s.game : null);
const noAr = (s: RoomState) => s.players.filter(p => p.online).map(p => p.id);
const naSala = (s: RoomState, id: string) => s.players.some(p => p.id === id);
const somar = (g: TunadoGame, id: string | null, n: number) => { if (id !== null) g.placar[id] = (g.placar[id] ?? 0) + n; };
const daRodada = (g: TunadoGame): TunRodada => g.rodadas[g.rodadas.length - 1] as TunRodada;
/** quem ganha os pontos do desenho: quem desenhou (trabalho sem desenho não dá ponto de desenho pra ninguém) */
const quemDesenhou = (p: TunPeca | null) => (p && p.desenhos > 0 ? p.desenhista : null);
/** todos os trabalhos do jogo, pela chave */
const pecaDe = (g: TunadoGame, k: string): TunPeca | null => {
  for (const r of g.rodadas) for (const p of r.pecas) if (p.chave === k) return p;
  return null;
};

/** Começa o jogo (ou deixa um aviso e continua no lobby). */
export function startTunado(s: RoomState, ctx: Ctx, io: TunIO): boolean {
  const cfg = tunSettings(s.cfg.tunado);
  const aviso = (m: string) => { s.notice = m; return true; };
  if (!cfg.frs.length) return aviso('Escolha pelo menos uma franquia.');
  const falta = cfg.frs.find(k => !ctx.lists[k]?.length);
  if (falta !== undefined) return aviso(`Lista de ${io.label(falta)} ainda não carregou.`);
  if (noAr(s).length < TUN_MIN_JOGADORES) return aviso(`O Tunado precisa de pelo menos ${TUN_MIN_JOGADORES} jogadores no ar.`);
  const g: TunadoGame = {
    mode: 'tunado', jogo: s.nextSeq++, frs: cfg.frs, voltas: cfg.voltas,
    tempos: { tema: cfg.tempoTema, texto: cfg.tempoTexto, escolher: cfg.tempoEscolher, desenhar: cfg.tempoDesenho },
    passo: 'tema', prazo: 0, encerrando: false,
    ordem: shuffle(s.players.map(p => p.id), ctx.rand), vezes: {}, rodadas: [], textos: {}, recusas: {},
    final: false, seq: 0, urna: [], votos: {}, vencedor: null, como: null, giro: null, campea: null,
    placar: Object.fromEntries(s.players.map(p => [p.id, 0])),
    apelidos: Object.fromEntries(s.players.map(p => [p.id, p.name])),
  };
  s.game = g;
  s.phase = 'play';
  s.vote = null;
  s.notice = '';
  abrirRodada(s, g, ctx);
  return true;
}

function abrirFase(g: TunadoGame, passo: 'tema' | 'texto' | 'escolher' | 'desenhar', ctx: Ctx, vezes = 1) {
  g.passo = passo;
  g.encerrando = false;
  const t = g.tempos[passo];
  g.prazo = t > 0 ? ctx.now + t * vezes * 1000 : 0;
}

/** O próximo dono do tema: quem está no ar e foi dono menos vezes (empate: a ordem sorteada); null = acabou a vez de todos. */
function proximoDono(s: RoomState, g: TunadoGame): string | null {
  const ar = new Set(noAr(s));
  const podem = g.ordem.filter(id => ar.has(id) && (g.vezes[id] ?? 0) < g.voltas);
  const min = Math.min(...podem.map(id => g.vezes[id] ?? 0));
  return podem.find(id => (g.vezes[id] ?? 0) === min) ?? null;
}
/** Quantas rodadas ainda vêm (de quem está no ar). */
const rodadasQueFaltam = (s: RoomState, g: TunadoGame) => noAr(s).reduce((n, id) => n + Math.max(0, g.voltas - (g.vezes[id] ?? 0)), 0);

function abrirRodada(s: RoomState, g: TunadoGame, ctx: Ctx) {
  const dono = proximoDono(s, g);
  if (dono === null) {
    abrirFinal(s, g, ctx);
    return;
  }
  g.vezes[dono] = (g.vezes[dono] ?? 0) + 1;
  g.rodadas.push({ dono, tema: null, pecas: [], vencedor: null });
  g.textos = {};
  g.recusas = {};
  limparVotacao(g);
  abrirFase(g, 'tema', ctx);
}

function limparVotacao(g: TunadoGame) {
  g.urna = [];
  g.votos = {};
  g.vencedor = null;
  g.como = null;
  g.giro = null;
}

// ---------- tema ----------

/** O dono da vez define o tema, o que o pessoal escreve e a franquia (null = qualquer uma das marcadas). */
export function tunTema(s: RoomState, a: Extract<Action, { type: 'tunTema' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'tema' || a.jogo !== g.jogo || daRodada(g).dono !== a.id || !naSala(s, a.id)) return false;
  const titulo = typeof a.titulo === 'string' ? limparLivre(a.titulo, MAX_TEMA) : '';
  const pedido = typeof a.pedido === 'string' ? limparLivre(a.pedido, MAX_PEDIDO) : '';
  if (!titulo || !(a.fr === null || g.frs.includes(a.fr))) return false;
  daRodada(g).tema = { titulo, pedido, fr: g.frs.length === 1 ? (g.frs[0] as string) : a.fr, sorteado: false };
  abrirFase(g, 'texto', ctx);
  return true;
}

/** O dono não escreveu a tempo: um tema pronto que ainda não saiu no jogo, com qualquer franquia. */
function sortearTema(g: TunadoGame, ctx: Ctx) {
  const usados = new Set(g.rodadas.map(r => r.tema?.titulo));
  const livres = TUN_TEMAS.filter(t => !usados.has(t.tema));
  const lista = livres.length ? livres : TUN_TEMAS;
  const t = lista[Math.floor(ctx.rand() * lista.length)] as (typeof TUN_TEMAS)[number];
  daRodada(g).tema = { titulo: t.tema, pedido: t.pedido, fr: g.frs.length === 1 ? (g.frs[0] as string) : null, sorteado: true };
  abrirFase(g, 'texto', ctx);
}

// ---------- texto ----------

/** O meu texto pro tema (dá pra trocar até a fase fechar). */
export function tunTexto(s: RoomState, a: Extract<Action, { type: 'tunTexto' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'texto' || a.jogo !== g.jogo || a.rodada !== g.rodadas.length || !naSala(s, a.id)) return false;
  const texto = typeof a.texto === 'string' ? limparLivre(a.texto, MAX_TEXTO) : '';
  if (!texto || g.textos[a.id] === texto) return false;
  g.textos[a.id] = texto;
  conferir(s, g, ctx);
  return true;
}

/**
 * Distribui os trabalhos entre as pessoas, o mais parelho possível (a diferença entre quem tem mais e quem tem menos é
 * no máximo 1), com o menor custo que achar: começa de um sorteio, troca pares enquanto melhora, e tenta de novo de
 * outro sorteio se ainda sobrou custo. Devolve a pessoa de cada trabalho.
 */
export function distribuir(n: number, pessoas: readonly string[], custo: (trabalho: number, pessoa: string) => number, rand: () => number): string[] {
  if (!pessoas.length) return [];
  let melhor: string[] = [];
  let menor = Infinity;
  for (let tentativa = 0; tentativa < 40 && menor > 0; tentativa++) {
    const vagas: string[] = [];
    while (vagas.length < n) vagas.push(...shuffle([...pessoas], rand));
    const dono = shuffle(vagas.slice(0, n), rand);
    const c = (i: number, p: string) => custo(i, p);
    for (let mudou = true; mudou; ) {
      mudou = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = dono[i] as string, b = dono[j] as string;
          if (a !== b && c(i, b) + c(j, a) < c(i, a) + c(j, b)) {
            dono[i] = b;
            dono[j] = a;
            mudou = true;
          }
        }
      }
    }
    const total = dono.reduce((t, p, i) => t + c(i, p), 0);
    if (total < menor) {
      menor = total;
      melhor = dono;
    }
  }
  return melhor;
}

/** quantos trabalhos tem quem tem mais (o tempo da fase multiplica por isso) */
const maiorFila = (donos: readonly (string | null)[]) => {
  const n = new Map<string, number>();
  for (const id of donos) if (id !== null) n.set(id, (n.get(id) ?? 0) + 1);
  return Math.max(1, ...n.values());
};

/** Fecha os textos: vira um trabalho por texto (ou por pessoa, se tem mais gente que texto) e cada um pega o de outro. */
function fecharTextos(s: RoomState, g: TunadoGame, ctx: Ctx) {
  const autores = shuffle(Object.keys(g.textos).filter(id => naSala(s, id)), ctx.rand);
  if (!autores.length) {
    resultado(g, null, 'nenhum');
    return;
  }
  const gente = noAr(s);
  const n = Math.max(autores.length, gente.length);
  const r = daRodada(g);
  r.pecas = Array.from({ length: n }, (_, i): TunPeca => {
    const autor = autores[i % autores.length] as string;
    return {
      chave: `r${g.rodadas.length}p${i + 1}`, texto: g.textos[autor] as string, autorTexto: autor,
      personagem: null, escolheu: null, sorteado: false, desenhista: null, desenhos: 0,
    };
  });
  const donos = distribuir(n, gente, (i, id) => (r.pecas[i]?.autorTexto === id ? 1 : 0), ctx.rand);
  r.pecas.forEach((p, i) => { p.escolheu = donos[i] ?? null; });
  g.recusas = {};
  abrirFase(g, 'escolher', ctx, maiorFila(donos));
}

// ---------- personagem ----------

/** As franquias da rodada: a do tema, ou todas as marcadas. */
const franquiasDa = (g: TunadoGame, r: TunRodada): FranchiseKey[] => (r.tema?.fr ? [r.tema.fr] : g.frs);

/** O personagem que combina com o texto que recebi (dá pra trocar até a fase fechar). */
export function tunEscolher(s: RoomState, a: Extract<Action, { type: 'tunEscolher' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'escolher' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  const r = daRodada(g);
  const p = r.pecas.find(x => x.chave === a.chave);
  if (!p || p.escolheu !== a.id || !franquiasDa(g, r).includes(a.fr)) return false;
  if (p.personagem?.fr === a.fr && p.personagem.name === a.nome) return false;
  const it = ctx.lists[a.fr]?.find(x => x.name === a.nome);
  if (!it) {
    g.recusas[a.id] = { fr: a.fr, nome: a.nome };
    return true;
  }
  delete g.recusas[a.id];
  p.personagem = { ...it, fr: a.fr };
  conferir(s, g, ctx);
  return true;
}

/** Fecha a escolha: quem ficou sem personagem ganha um sorteado; embaralha de novo e cada um recebe um pra desenhar. */
function fecharEscolhas(s: RoomState, g: TunadoGame, ctx: Ctx) {
  const r = daRodada(g);
  const frs = franquiasDa(g, r).filter(k => ctx.lists[k]?.length);
  for (const p of r.pecas) {
    if (p.personagem) continue;
    const k = frs[Math.floor(ctx.rand() * frs.length)];
    const lista = (k !== undefined ? ctx.lists[k] : null) as Item[] | null;
    if (k === undefined || !lista?.length) continue;
    p.personagem = { ...(lista[Math.floor(ctx.rand() * lista.length)] as Item), fr: k };
    p.sorteado = true;
  }
  // sem lista nenhuma (não acontece: a sala só começa com as listas carregadas), o trabalho não tem o que desenhar
  r.pecas = r.pecas.filter(p => p.personagem);
  if (!r.pecas.length) {
    resultado(g, null, 'nenhum');
    return;
  }
  // quem escolheu o personagem já viu tudo: pesa mais que quem só escreveu o texto
  const donos = distribuir(r.pecas.length, noAr(s), (i, id) => {
    const p = r.pecas[i] as TunPeca;
    return (p.escolheu === id ? 3 : 0) + (p.autorTexto === id ? 2 : 0);
  }, ctx.rand);
  r.pecas.forEach((p, i) => { p.desenhista = donos[i] ?? null; });
  g.recusas = {};
  abrirFase(g, 'desenhar', ctx, maiorFila(donos));
}

// ---------- desenho ----------

/** Mandei (de novo) o desenho de um trabalho meu: a sala só conta (a imagem fica com o runtime do host). */
export function tunDesenho(s: RoomState, a: Extract<Action, { type: 'tunDesenho' }>, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'desenhar' || a.jogo !== g.jogo || !naSala(s, a.id)) return false;
  const p = daRodada(g).pecas.find(x => x.chave === a.chave);
  if (!p || p.desenhista !== a.id) return false;
  p.desenhos++;
  conferir(s, g, ctx);
  return true;
}

// ---------- votação ----------

/** Abre a votação com estes trabalhos, em ordem sorteada. Um só: ele vence direto; nenhum: fica sem vencedor. */
function abrirVotacao(s: RoomState, g: TunadoGame, chaves: string[], ctx: Ctx) {
  limparVotacao(g);
  g.prazo = 0;
  g.encerrando = false;
  g.urna = shuffle([...chaves], ctx.rand);
  g.seq = s.nextSeq++;
  if (g.urna.length < 2) {
    resultado(g, g.urna[0] ?? null, g.urna.length ? 'unico' : 'nenhum');
    return;
  }
  g.passo = 'votar';
}

/** Acabou a vez de todo mundo: os vencedores das rodadas disputam a final (com um só, ou nenhum, vai direto pro fim). */
function abrirFinal(s: RoomState, g: TunadoGame, ctx: Ctx) {
  const vencedores = g.rodadas.flatMap(r => (r.vencedor ? [r.vencedor] : []));
  g.final = true;
  if (vencedores.length < 2) {
    limparVotacao(g);
    g.campea = vencedores[0] ?? null;
    g.prazo = 0;
    g.passo = 'fim';
    return;
  }
  abrirVotacao(s, g, vencedores, ctx);
}

/** Voto num trabalho (dá pra trocar até a votação fechar). Vale votar no próprio. */
export function tunVoto(s: RoomState, a: { id: string; seq: number; idx: number }, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'votar' || a.seq !== g.seq || !noAr(s).includes(a.id)) return false;
  const k = g.urna[a.idx];
  if (k === undefined || g.votos[a.id] === k) return false;
  g.votos[a.id] = k;
  conferir(s, g, ctx);
  return true;
}

/** O host fecha a votação com os votos que já tem. */
export function tunFechar(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'votar') return false;
  apurar(s, g, ctx);
  return true;
}

/** Conta os votos (cada um é ponto de quem desenhou); o mais votado vence; empate (ou ninguém votou) vai pra roleta. */
function apurar(s: RoomState, g: TunadoGame, ctx: Ctx) {
  const conta = (k: string) => Object.values(g.votos).filter(v => v === k).length;
  for (const k of g.urna) somar(g, quemDesenhou(pecaDe(g, k)), conta(k) * TUN_PONTOS.voto);
  const max = Math.max(...g.urna.map(conta));
  const top = g.urna.filter(k => conta(k) === max);
  if (top.length === 1) {
    resultado(g, top[0] as string, 'votos');
    return;
  }
  const among = top.map(k => g.urna.indexOf(k));
  const { start, total } = planSpin(among.length, ctx.rand);
  g.giro = { id: s.nextSeq++, among, start, total, at: ctx.now };
  resultado(g, g.urna[among[(start + total) % among.length] as number] as string, 'empate');
}

/** O vencedor (null = nenhum): na rodada, pontos pra quem desenhou, escreveu e escolheu; na final, o bônus da campeã. */
function resultado(g: TunadoGame, chave: string | null, como: NonNullable<TunadoGame['como']>) {
  const p = chave ? pecaDe(g, chave) : null;
  g.vencedor = chave;
  g.como = como;
  g.prazo = 0;
  g.passo = 'resultado';
  if (g.final) {
    g.campea = chave;
    somar(g, quemDesenhou(p), TUN_PONTOS.final);
    return;
  }
  daRodada(g).vencedor = chave;
  if (!p) return;
  somar(g, quemDesenhou(p), TUN_PONTOS.desenho);
  somar(g, p.autorTexto, TUN_PONTOS.texto);
  if (!p.sorteado) somar(g, p.escolheu, TUN_PONTOS.personagem);
}

/** O host segue: próxima rodada, a final ou o fim. */
export function tunNext(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || g.passo !== 'resultado') return false;
  if (g.final) g.passo = 'fim';
  else abrirRodada(s, g, ctx);
  return true;
}

// ---------- fechar as fases ----------

/** Fecha a fase de agora com o que tem. */
function fecharFase(s: RoomState, g: TunadoGame, ctx: Ctx): boolean {
  if (g.passo === 'tema') sortearTema(g, ctx);
  else if (g.passo === 'texto') fecharTextos(s, g, ctx);
  else if (g.passo === 'escolher') fecharEscolhas(s, g, ctx);
  else if (g.passo === 'desenhar') abrirVotacao(s, g, daRodada(g).pecas.map(p => p.chave), ctx);
  else return false;
  return true;
}

/** Relógio do host: acabou o tempo da fase (o do desenho tem uma folga pros envios do último segundo). */
export function tunTempo(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g || !tunVenceu(g, ctx.now)) return false;
  return fecharFase(s, g, ctx);
}
/** O tempo da fase acabou, com a folga (o relógio do runtime pergunta). */
export const tunVenceu = (g: TunadoGame, now: number) => g.prazo > 0 && now >= g.prazo + (g.passo === 'desenhar' ? TUN_GRACA_MS : 0);

/** O host encerra a fase: na hora; desenhando, todo mundo tem uns segundos pra mandar o que fez. */
export function tunPular(s: RoomState, ctx: Ctx): boolean {
  const g = jogo(s);
  if (!g) return false;
  if (g.passo !== 'desenhar') return fecharFase(s, g, ctx);
  if (g.encerrando) return false;
  if (g.prazo > 0 && ctx.now >= g.prazo) return false; // o tempo já acabou: a folga já está correndo
  g.encerrando = true;
  g.prazo = g.prazo > 0 ? Math.min(g.prazo, ctx.now + TUN_ENCERRAR_MS) : ctx.now + TUN_ENCERRAR_MS;
  return true;
}

/** Fecha sozinho quando dá: todos no ar escreveram, escolheram, mandaram o desenho ou votaram. */
function conferir(s: RoomState, g: TunadoGame, ctx: Ctx) {
  const ar = noAr(s);
  if (!ar.length) return;
  const r = daRodada(g);
  if (g.passo === 'texto') {
    if (ar.every(id => Object.hasOwn(g.textos, id))) fecharTextos(s, g, ctx);
  } else if (g.passo === 'escolher') {
    if (r.pecas.every(p => p.personagem || p.escolheu === null || !ar.includes(p.escolheu))) fecharEscolhas(s, g, ctx);
  } else if (g.passo === 'desenhar') {
    if (r.pecas.every(p => p.desenhos > 0 || p.desenhista === null || !ar.includes(p.desenhista))) fecharFase(s, g, ctx);
  } else if (g.passo === 'votar') {
    if (ar.every(id => Object.hasOwn(g.votos, id))) apurar(s, g, ctx);
  }
}

/**
 * Alguém entrou, voltou, caiu ou saiu. Quem cai não segura a fase (o que ele fez fica, e ele volta pro trabalho dele).
 * O dono do tema caiu antes de escrever: a vez passa pro próximo, e a dele fica pra depois. Quem o host removeu leva o
 * texto (antes de ser distribuído), o desenho (o trabalho fica, sem desenho) e o voto.
 */
export function tunMudou(s: RoomState, ctx: Ctx): void {
  const g = jogo(s);
  if (!g) return;
  for (const p of s.players) {
    g.placar[p.id] ??= 0;
    g.apelidos[p.id] = p.name;
    if (!g.ordem.includes(p.id)) g.ordem.push(p.id);
  }
  for (const m of [g.textos, g.recusas, g.votos]) for (const id of Object.keys(m)) if (!naSala(s, id)) delete m[id];
  if (g.passo === 'fim' || g.passo === 'resultado') return;
  const r = daRodada(g);
  if (g.passo === 'tema') {
    if (noAr(s).includes(r.dono)) return;
    g.vezes[r.dono] = (g.vezes[r.dono] ?? 1) - 1;
    const outro = proximoDono(s, g);
    // ninguém mais pra ser dono: a rodada fica com ele (o tempo ou o host sorteiam o tema)
    const dono = outro ?? r.dono;
    g.vezes[dono] = (g.vezes[dono] ?? 0) + 1;
    if (dono === r.dono) return;
    r.dono = dono;
    abrirFase(g, 'tema', ctx);
    return;
  }
  if (g.passo === 'desenhar' || (g.passo === 'votar' && !g.final)) {
    for (const p of r.pecas) {
      if (p.desenhista !== null && !naSala(s, p.desenhista)) {
        p.desenhista = null;
        p.desenhos = 0;
      }
    }
  }
  conferir(s, g, ctx);
}

// ---------- imagens (o runtime do host manda) ----------

/**
 * Os desenhos (chaves) que este jogador precisa ver agora: desenhando, os próprios (quem volta recupera); na votação e
 * no resultado, os que concorrem; no fim, todos.
 */
export function tunImagensPara(s: RoomState, pid: string): string[] {
  const g = s.game?.mode === 'tunado' ? s.game : null;
  if (!g) return [];
  const com = (p: TunPeca | null) => (p && p.desenhos > 0 ? [p.chave] : []);
  if (g.passo === 'desenhar') return daRodada(g).pecas.filter(p => p.desenhista === pid).flatMap(com);
  if (g.passo === 'votar' || g.passo === 'resultado') return g.urna.flatMap(k => com(pecaDe(g, k)));
  if (g.passo === 'fim') return g.rodadas.flatMap(r => r.pecas.flatMap(com));
  return [];
}

// ---------- visão ----------

/** O que cada jogador vê: o tema, os trabalhos dele na fase e o progresso dos outros; os créditos, só no resultado. */
export function tunView(s: RoomState, g: TunadoGame, pid: string, now: number): TunadoView {
  const r = daRodada(g);
  const apelido = (id: string) => s.players.find(p => p.id === id)?.name ?? g.apelidos[id] ?? '?';
  const ficha = (p: TunPeca, creditos: boolean): TunFicha => ({
    chave: p.chave, texto: p.texto, personagem: { ...(p.personagem as Entry) }, desenho: p.desenhos > 0 ? p.chave : null,
    meu: p.desenhista === pid,
    creditos: creditos
      ? { texto: apelido(p.autorTexto), personagem: p.sorteado || p.escolheu === null ? null : apelido(p.escolheu), desenho: p.desenhos > 0 && p.desenhista !== null ? apelido(p.desenhista) : null }
      : null,
  });
  const fichaDe = (k: string, creditos: boolean) => ficha(pecaDe(g, k) as TunPeca, creditos);
  const ar = noAr(s);
  const unicos = (ids: (string | null)[]) => [...new Set(ids.filter((id): id is string => id !== null && naSala(s, id)))];
  const feitas = (de: (p: TunPeca) => string | null, ok: (p: TunPeca) => boolean) =>
    unicos(r.pecas.map(de)).filter(id => r.pecas.every(p => de(p) !== id || ok(p)));
  let jogam: string[] = [], prontos: string[] = [];
  if (g.passo === 'tema') jogam = [r.dono];
  else if (g.passo === 'texto') {
    jogam = s.players.map(p => p.id);
    prontos = jogam.filter(id => Object.hasOwn(g.textos, id));
  } else if (g.passo === 'escolher') {
    jogam = unicos(r.pecas.map(p => p.escolheu));
    prontos = feitas(p => p.escolheu, p => !!p.personagem);
  } else if (g.passo === 'desenhar') {
    jogam = unicos(r.pecas.map(p => p.desenhista));
    prontos = feitas(p => p.desenhista, p => p.desenhos > 0);
  } else if (g.passo === 'votar') {
    jogam = ar;
    prontos = ar.filter(id => Object.hasOwn(g.votos, id));
  }
  const minhas = g.passo === 'escolher' || g.passo === 'desenhar'
    ? r.pecas.filter(p => (g.passo === 'escolher' ? p.escolheu : p.desenhista) === pid)
    : [];
  const votando = g.passo === 'votar';
  const saiu = g.passo === 'resultado';
  const quem = (k: string) => Object.keys(g.votos).filter(id => g.votos[id] === k);
  const naSalaIds = new Set(s.players.map(p => p.id));
  const fim = g.passo === 'fim';
  return {
    mode: 'tunado',
    jogo: g.jogo,
    frs: [...g.frs],
    passo: g.passo,
    final: g.final,
    rodada: g.rodadas.length,
    total: g.rodadas.length + (g.final ? 0 : rodadasQueFaltam(s, g)),
    restante: g.prazo > 0 ? Math.max(0, g.prazo - now) : 0,
    relogio: g.prazo > 0,
    encerrando: g.encerrando,
    dono: { id: r.dono, nome: apelido(r.dono) },
    tema: r.tema ? { ...r.tema } : null,
    jogam,
    prontos,
    meuTexto: g.passo === 'texto' ? (g.textos[pid] ?? null) : null,
    minhas: minhas.map(p => ({ chave: p.chave, texto: p.texto, personagem: p.personagem ? { ...p.personagem } : null, desenho: p.desenhos > 0 ? p.chave : null })),
    recusa: g.passo === 'escolher' && g.recusas[pid] ? { ...g.recusas[pid] } : null,
    votacao: votando || saiu
      ? {
          seq: g.seq,
          itens: g.urna.map(k => ficha(pecaDe(g, k) as TunPeca, saiu)),
          mine: Object.hasOwn(g.votos, pid) ? g.urna.indexOf(g.votos[pid] as string) : null,
          podem: ar.length,
          votaram: ar.filter(id => Object.hasOwn(g.votos, id)).length,
          resultado: saiu && g.como
            ? {
                w: g.vencedor === null ? null : g.urna.indexOf(g.vencedor),
                como: g.como,
                votos: g.urna.map(k => quem(k).length),
                quem: s.cfg.secret ? null : g.urna.map(k => quem(k).map(apelido)),
                giro: g.giro ? { ...g.giro, among: [...g.giro.among], age: Math.max(0, now - g.giro.at) } : null,
              }
            : null,
        }
      : null,
    campea: fim && g.campea ? fichaDe(g.campea, true) : null,
    galeria: fim
      ? g.rodadas.map(x => ({ dono: apelido(x.dono), tema: x.tema ? { ...x.tema } : null, vencedor: x.vencedor, pecas: x.pecas.filter(p => p.personagem).map(p => ficha(p, true)) }))
      : null,
    // quem está na sala, mais quem saiu com ponto; mais pontos primeiro (empate: ordem da sala)
    placar: Object.keys(g.placar)
      .filter(id => naSalaIds.has(id) || (g.placar[id] ?? 0) > 0)
      .map(id => ({ id, nome: apelido(id), pontos: g.placar[id] ?? 0 }))
      .sort((x, y) => y.pontos - x.pontos),
  };
}
