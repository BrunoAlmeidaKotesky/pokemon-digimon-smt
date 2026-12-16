import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import {
  cadeiaDe, chaveTel, donoDaEtapa, ehChaveTel, limparTexto, MAX_TEL_TEXTO, PARTIDA_TEL, TEL_ENCERRAR_MS, TEL_GRACA_MS,
  TEL_PADRAO, telChaveDoEnvio, telImagensPara, telSettings, tipoDaEtapa,
} from './telefone';
import { arte, esquecerArtes, guardarArtes, limparArtes } from './artes';
import type { Action, Ctx, DesenhoGame, DesenhoView, OnlineConfig, RoomState, TelefoneGame, TelefoneView } from './types';
import { viewFor } from './view';

// ---------- fixtures ----------

/** Congela tudo (o redutor que tentar mudar o estado de entrada lança TypeError). */
function deepFreeze<T>(o: T, seen = new WeakSet<object>()): T {
  if (o && typeof o === 'object' && !seen.has(o)) {
    seen.add(o);
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v, seen);
  }
  return o;
}

const LISTS: Record<string, Item[] | null> = deepFreeze({
  pokemon: makeList('P', 12),
  digimon: makeList('D', 10),
});
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

let rand = mulberry32(5);
let now = 50_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
/** reduce com o estado de entrada congelado. */
const R = (s: RoomState, a: Action, c: Ctx = ctx()) => reduce(deepFreeze(s), a, c);

const HOST = { id: 'h', name: 'Host' };
/** Sala do Telefone com o host + estes jogadores (id = nome em minúsculas). */
function room(names: string[] = ['Ana', 'Bia'], tel: Partial<OnlineConfig['telefone']> = {}): RoomState {
  let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, mode: 'telefone', telefone: { ...TEL_PADRAO, ...tel } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names?: string[], tel?: Partial<OnlineConfig['telefone']>, c?: Ctx) => R(room(names, tel), { type: 'start' }, c);
const G = (s: RoomState) => s.game as TelefoneGame;
const V = (s: RoomState, id: string, t = now) => viewFor(s, id, t).game as TelefoneView;
/** "mandei o desenho" (a imagem vai pro runtime) */
const desenho = (s: RoomState, id: string, etapa = G(s).etapa) => R(s, { type: 'telefone', id, etapa, texto: '', desenho: true });
const texto = (s: RoomState, id: string, t: string, etapa = G(s).etapa) => R(s, { type: 'telefone', id, etapa, texto: t, desenho: false });
/** o jogador faz a parte dele na etapa da vez */
function fazer(s: RoomState, id: string): RoomState {
  const g = G(s);
  return tipoDaEtapa(g.etapa) === 'desenho' ? desenho(s, id) : texto(s, id, `texto ${cadeiaDe(g, id, g.etapa)}/${g.etapa}`);
}
/** todos estes (por padrão, todos os que jogam) fazem a etapa da vez */
function etapaToda(s: RoomState, ids: readonly string[] = G(s).jogadores): RoomState {
  for (const id of ids) s = fazer(s, id);
  return s;
}
/** a visão de todos da sala passa na conferência do protocolo */
function confere(s: RoomState, t = now) {
  for (const p of s.players) expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, t) }), p.id).not.toBeNull();
}

beforeEach(() => {
  rand = mulberry32(5);
  now = 50_000;
});

// ---------- testes ----------

describe('configuração', () => {
  it('padrão e limites', () => {
    expect(TEL_PADRAO).toEqual({ frs: ['pokemon', 'digimon'], tempoDesenho: 90, tempoTexto: 30 });
    expect(DEFAULT_CONFIG.telefone).toEqual(TEL_PADRAO);
    expect(telSettings({ frs: ['smt', 'smt', 1 as never], tempoDesenho: 7, tempoTexto: 0 })).toEqual({ frs: ['smt'], tempoDesenho: 90, tempoTexto: 0 });
    expect(telSettings({ tempoDesenho: 0, tempoTexto: 61 })).toEqual({ frs: ['pokemon', 'digimon'], tempoDesenho: 0, tempoTexto: 30 });
    expect(telSettings(null)).toEqual(TEL_PADRAO);
    expect(telSettings(undefined).frs).not.toBe(TEL_PADRAO.frs);
  });

  it('etapas pares são desenho, ímpares são texto; chave da imagem por corrente e etapa', () => {
    expect([0, 1, 2, 3, 4].map(tipoDaEtapa)).toEqual(['desenho', 'texto', 'desenho', 'texto', 'desenho']);
    expect(chaveTel(2, 3)).toBe('t2e3');
    expect(PARTIDA_TEL).toBe(0);
  });
});

describe('começo', () => {
  it('avisos e continua no lobby: sem franquia, lista não carregada, menos de 2 no ar', () => {
    expect(R(room(['Ana'], { frs: [] }), { type: 'start' }).notice).toBe('Escolha pelo menos uma franquia.');
    const semLista = R(room(['Ana']), { type: 'start' }, ctx({ lists: { pokemon: makeList('P', 3) } }));
    expect(semLista).toMatchObject({ phase: 'lobby', game: null, notice: 'Lista de Digimon ainda não carregou.' });
    let s = room(['Ana']);
    s = R(s, { type: 'online', id: 'ana', online: false });
    expect(R(s, { type: 'start' })).toMatchObject({ phase: 'lobby', game: null, notice: 'O Telefone sem fio precisa de pelo menos 2 jogadores no ar.' });
  });

  it('uma corrente por jogador no ar (quem está fora do ar não joga), cada uma com um personagem diferente', () => {
    let s = room(['Ana', 'Bia', 'Cris']);
    s = R(s, { type: 'online', id: 'bia', online: false });
    s = R(s, { type: 'start' });
    const g = G(s);
    expect(s).toMatchObject({ phase: 'play', notice: '', vote: null });
    expect(g).toMatchObject({ jogadores: ['h', 'ana', 'cris'], passo: 'jogando', etapa: 0, prazo: now + 90_000, encerrando: false });
    expect(g.cadeias).toHaveLength(3);
    expect(new Set(g.cadeias.map(c => c.alvo.name)).size).toBe(3);
    for (const c of g.cadeias) expect(LISTS[c.alvo.fr]!.map(x => x.name)).toContain(c.alvo.name);
    // na etapa 0, cada um desenha a própria corrente
    expect(g.cadeias.map(c => c.itens[0])).toEqual(['h', 'ana', 'cris'].map(autor => ({ autor, tipo: 'desenho', texto: '', enviado: false })));
    confere(s);
    // a Bia volta, mas não joga
    s = R(s, { type: 'online', id: 'bia', online: true });
    expect(V(s, 'bia').tarefa).toBeNull();
    expect(desenho(s, 'bia')).toBe(s);
    expect(telChaveDoEnvio(s, 'bia', 0)).toBeNull();
    expect(V(s, 'bia')).toMatchObject({ jogadores: 3, etapas: 3 });
    confere(s);
  });
});

describe('correntes e etapas', () => {
  it('cadeiaDe e donoDaEtapa: cada um faz uma corrente diferente por etapa e cada corrente passa por todos', () => {
    for (const n of [2, 3, 4, 5]) {
      const g = G(started(['Ana', 'Bia', 'Cris', 'Duda'].slice(0, n - 1)));
      expect(g.jogadores).toHaveLength(n);
      for (let k = 0; k < n; k++) {
        const cs = g.jogadores.map(p => cadeiaDe(g, p, k));
        expect([...cs].sort((a, b) => a - b)).toEqual([...Array(n).keys()]);
        for (const p of g.jogadores) expect(donoDaEtapa(g, cadeiaDe(g, p, k), k)).toBe(p);
      }
      for (let c = 0; c < n; c++) {
        const donos = Array.from({ length: n }, (_, k) => donoDaEtapa(g, c, k));
        expect(new Set(donos).size).toBe(n);
        expect(donos[0]).toBe(g.jogadores[c]);
      }
      expect(cadeiaDe(g, 'ninguém', 0)).toBe(-1);
    }
  });

  it('etapas alternam desenho e texto; com n jogadores são n etapas e depois vem a apresentação', () => {
    for (const n of [2, 3, 4]) {
      let s = started(['Ana', 'Bia', 'Cris'].slice(0, n - 1), { tempoDesenho: 60, tempoTexto: 20 });
      const tipos: string[] = [];
      for (let i = 0; G(s).passo === 'jogando'; i++) {
        expect(i).toBeLessThan(10);
        const g = G(s);
        tipos.push(tipoDaEtapa(g.etapa));
        expect(g.cadeias.every(c => c.itens[g.etapa]!.tipo === tipoDaEtapa(g.etapa))).toBe(true);
        expect(g.prazo).toBe(now + (tipoDaEtapa(g.etapa) === 'desenho' ? 60_000 : 20_000));
        confere(s);
        s = etapaToda(s);
      }
      expect(tipos).toEqual(Array.from({ length: n }, (_, k) => (k % 2 ? 'texto' : 'desenho')));
      expect(G(s)).toMatchObject({ passo: 'mostrar', mostra: { cadeia: 0, item: 0 }, prazo: 0, encerrando: false });
      expect(G(s).cadeias.every(c => c.itens.length === n && c.itens.every(it => it.enviado))).toBe(true);
      confere(s);
    }
  });
});

describe('envio', () => {
  it('desenho na etapa de desenho; texto na de texto; o resto é recusado', () => {
    let s = started(['Ana', 'Bia']);
    expect(texto(s, 'ana', 'um dragão')).toBe(s); // a etapa 0 é de desenho
    expect(R(s, { type: 'telefone', id: 'ana', etapa: 1, texto: '', desenho: true })).toBe(s); // etapa errada
    expect(desenho(s, 'zé')).toBe(s); // não joga
    s = desenho(s, 'ana');
    expect(G(s).cadeias[cadeiaDe(G(s), 'ana', 0)]!.itens[0]).toEqual({ autor: 'ana', tipo: 'desenho', texto: '', enviado: true });
    expect(V(s, 'ana').tarefa?.enviado).toBe(true);
    expect(V(s, 'h')).toMatchObject({ enviados: 1, tarefa: { enviado: false } });
    // dá pra mandar o desenho de novo (o novo substitui o antigo no runtime)
    expect(desenho(s, 'ana')).not.toBe(s);
    s = desenho(s, 'h');
    s = desenho(s, 'bia');
    expect(G(s).etapa).toBe(1);
    expect(desenho(s, 'ana')).toBe(s); // a etapa 1 é de texto
    expect(R(s, { type: 'telefone', id: 'ana', etapa: 1, texto: 'um dragão', desenho: true })).toBe(s);
    expect(texto(s, 'ana', '   ')).toBe(s);
    expect(texto(s, 'ana', 'um dragão', 0)).toBe(s); // etapa velha
    s = texto(s, 'ana', '  um   dragão\u0007 azul ');
    const c = cadeiaDe(G(s), 'ana', 1);
    expect(G(s).cadeias[c]!.itens[1]).toEqual({ autor: 'ana', tipo: 'texto', texto: 'um dragão azul', enviado: true });
    // a visão de quem mandou traz o texto que vale (a tela mostra que a troca chegou); de quem não mandou, não
    expect(V(s, 'ana').tarefa?.texto).toBe('um dragão azul');
    expect(V(s, 'h').tarefa).not.toHaveProperty('texto');
    expect(texto(s, 'ana', 'um dragão azul')).toBe(s); // o mesmo texto de novo: nada muda
    s = texto(s, 'ana', 'um lagarto');
    expect(G(s).cadeias[c]!.itens[1]!.texto).toBe('um lagarto');
    expect(V(s, 'ana').tarefa?.texto).toBe('um lagarto');
    s = texto(s, 'ana', 'x'.repeat(500));
    expect(G(s).cadeias[c]!.itens[1]!.texto).toBe('x'.repeat(MAX_TEL_TEXTO));
    expect(G(s).etapa).toBe(1);
    confere(s);
  });

  it('limparTexto (exportado pra tela comparar): espaço repetido vira um; o mesmo texto limpo não muda nada', () => {
    expect(limparTexto('  um  sapo\t de\n\ncartola ')).toBe('um sapo de cartola');
    let s = started(['Ana', 'Bia']);
    s = etapaToda(s);
    s = texto(s, 'ana', 'um  sapo');
    expect(V(s, 'ana').tarefa?.texto).toBe('um sapo');
    // a tela compara limparTexto(campo) com o que vale: "um  sapo" no campo já é o que vale (nada de "Trocar")
    expect(limparTexto('um  sapo')).toBe(V(s, 'ana').tarefa?.texto);
    expect(texto(s, 'ana', 'um  sapo')).toBe(s);
    expect(texto(s, 'ana', ' um sapo ')).toBe(s);
  });

  it('texto só com caracteres invisíveis (largura zero, Braille vazio, preenchimento do hangul) não vale', () => {
    const invisiveis = ['\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF', '\u2800', '\u3164', '\u115F', '\u1160', '\uFFA0', '\u00AD', '\uFE0F', '\u0301'];
    for (const x of invisiveis) expect(limparTexto(` ${x}${x} ${x} `), x.codePointAt(0)!.toString(16)).toBe('');
    expect(limparTexto(invisiveis.join(' '))).toBe('');
    // no meio de um texto de verdade, somem (o U+200D fica: junta os emojis compostos)
    expect(limparTexto('um\u200B ga\u2800to\u3164')).toBe('um gato');
    expect(limparTexto('👨\u200D👩\u200D👧')).toBe('👨\u200D👩\u200D👧');
    expect(limparTexto('🐸🎩')).toBe('🐸🎩');
    expect(limparTexto('é')).toBe('é');
    let s = started(['Ana', 'Bia']);
    s = etapaToda(s);
    for (const x of ['\u200B', '\u200B\u2800\u3164', '\u200D', ' \u115F\u1160\uFFA0 ']) expect(texto(s, 'ana', x)).toBe(s);
    s = texto(s, 'ana', '\u200Bum sapo\u2060');
    expect(G(s).cadeias[cadeiaDe(G(s), 'ana', 1)]!.itens[1]!.texto).toBe('um sapo');
  });

  it('fecha quando todos no ar mandaram; quem caiu não segura a etapa, e quem volta joga a próxima', () => {
    let s = started(['Ana', 'Bia']);
    s = desenho(s, 'h');
    s = desenho(s, 'ana');
    expect(G(s).etapa).toBe(0);
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s).etapa).toBe(1);
    // com a Bia fora do ar, a etapa de texto fecha com os outros dois
    s = texto(s, 'h', 'um gato');
    s = texto(s, 'ana', 'uma pedra');
    expect(G(s).etapa).toBe(2);
    // a Bia voltou: a etapa 2 espera por ela
    s = R(s, { type: 'online', id: 'bia', online: true });
    s = desenho(s, 'h');
    s = desenho(s, 'ana');
    expect(G(s).passo).toBe('jogando');
    s = desenho(s, 'bia');
    expect(G(s).passo).toBe('mostrar');
    confere(s);
  });

  it('"Mandaram X de N": N = quem faz a etapa e está no ar; X = desses, quem mandou (quem caiu ou saiu não conta)', () => {
    let s = started(['Ana', 'Bia', 'Cris']);
    const conta = (id = 'ana') => ({ enviados: V(s, id).enviados, autores: V(s, id).autores });
    expect(conta()).toEqual({ enviados: 0, autores: 4 });
    s = desenho(s, 'bia');
    s = R(s, { type: 'online', id: 'cris', online: false });
    expect(conta()).toEqual({ enviados: 1, autores: 3 });
    // quem mandou e caiu sai das duas contas
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(conta()).toEqual({ enviados: 0, autores: 2 });
    s = desenho(s, 'h');
    expect(conta()).toEqual({ enviados: 1, autores: 2 });
    expect(V(s, 'ana').jogadores).toBe(4); // as correntes continuam 4
    confere(s);
    s = desenho(s, 'ana');
    // a etapa fechou com os 2 no ar; a de texto começa do zero (o Cris volta e conta)
    expect(G(s).etapa).toBe(1);
    s = R(s, { type: 'online', id: 'cris', online: true });
    expect(conta('cris')).toEqual({ enviados: 0, autores: 3 });
    // quem saiu da sala também não conta
    s = R(s, { type: 'kick', id: 'cris' });
    expect(conta()).toEqual({ enviados: 0, autores: 2 });
    confere(s);
  });

  it('quem saiu no meio: a etapa anda sem ele, as partes dele ficam vazias e o apelido continua na apresentação', () => {
    let s = started(['Ana', 'Bia']);
    s = desenho(s, 'h');
    s = desenho(s, 'ana');
    s = R(s, { type: 'kick', id: 'bia' });
    expect(G(s).etapa).toBe(1);
    s = etapaToda(s, ['h', 'ana']);
    expect(G(s).etapa).toBe(2);
    s = etapaToda(s, ['h', 'ana']);
    expect(G(s).passo).toBe('mostrar');
    for (let i = 0; G(s).passo !== 'fim'; i++) {
      expect(i).toBeLessThan(20);
      s = R(s, { type: 'next' });
    }
    const v = V(s, 'ana');
    expect(v.cadeias.map(c => c.dono)).toEqual(['Host', 'Ana', 'Bia']);
    const daBia = v.cadeias.flatMap(c => c.itens.filter(it => it.autor === 'Bia'));
    expect(daBia).toHaveLength(3);
    expect(daBia.every(it => it.texto === '' && it.chave === '')).toBe(true);
    confere(s);
  });
});

describe('relógio', () => {
  it('tempo da etapa (com folga pros envios do último segundo); 0 = sem limite', () => {
    let s = started(['Ana'], { tempoDesenho: 60, tempoTexto: 20 });
    expect(V(s, 'ana').restante).toBe(60_000);
    expect(V(s, 'ana', now + 45_000).restante).toBe(15_000);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 60_000 + TEL_GRACA_MS - 1 }))).toBe(s);
    now += 60_000 + TEL_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ etapa: 1, prazo: now + 20_000 });
    confere(s);
    const semLimite = started(['Ana'], { tempoDesenho: 0 });
    expect(G(semLimite).prazo).toBe(0);
    expect(V(semLimite, 'ana').restante).toBe(0);
    expect(R(semLimite, { type: 'tempo' }, ctx({ now: now + 1e9 }))).toBe(semLimite);
  });

  it('na folga depois do prazo, a visão diz que a etapa tem relógio (0 s, quadro travado), e não "sem limite"', () => {
    let s = started(['Ana', 'Bia'], { tempoDesenho: 60, tempoTexto: 20 });
    expect(V(s, 'bia')).toMatchObject({ relogio: true, restante: 60_000 });
    const prazo = G(s).prazo;
    // 1 s depois do prazo, dentro da folga: alguém manda no último segundo e o host manda a visão de novo
    now = prazo + 1000;
    s = desenho(s, 'ana');
    expect(G(s)).toMatchObject({ passo: 'jogando', etapa: 0 });
    expect(V(s, 'bia')).toMatchObject({ relogio: true, restante: 0, encerrando: false });
    confere(s);
    // sem limite: sem relógio
    const sem = started(['Ana', 'Bia'], { tempoDesenho: 0, tempoTexto: 0 });
    expect(V(sem, 'bia')).toMatchObject({ relogio: false, restante: 0, encerrando: false });
    // sem limite, o host encerra: o relógio aparece
    expect(V(R(sem, { type: 'skip' }), 'bia')).toMatchObject({ relogio: true, restante: TEL_ENCERRAR_MS, encerrando: true });
    // na apresentação, não tem relógio
    now = prazo + TEL_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(V(s, 'bia')).toMatchObject({ etapa: 1, relogio: true, restante: 20_000 });
    s = etapaToda(s);
    s = etapaToda(s);
    expect(G(s).passo).toBe('mostrar');
    expect(V(s, 'bia')).toMatchObject({ relogio: false, restante: 0 });
  });

  it("o host encerra ('skip'): uns segundos pra todos mandarem, depois fecha pelo relógio (mesmo sem limite)", () => {
    let s = started(['Ana'], { tempoDesenho: 0 });
    expect(R(s, { type: 'next' })).toBe(s); // 'next' é só da apresentação
    s = R(s, { type: 'skip' });
    expect(G(s)).toMatchObject({ encerrando: true, prazo: now + TEL_ENCERRAR_MS });
    expect(V(s, 'ana')).toMatchObject({ encerrando: true, restante: TEL_ENCERRAR_MS });
    confere(s);
    expect(R(s, { type: 'skip' })).toBe(s);
    s = desenho(s, 'ana'); // ainda dá pra mandar
    expect(R(s, { type: 'tempo' }, ctx({ now: now + TEL_ENCERRAR_MS + TEL_GRACA_MS - 1 }))).toBe(s);
    now += TEL_ENCERRAR_MS + TEL_GRACA_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ etapa: 1, encerrando: false });
    confere(s);
  });
});

describe('visão', () => {
  it('a tarefa de cada um: o personagem na etapa 0, o desenho anterior (pela chave) e o texto anterior', () => {
    let s = started(['Ana', 'Bia']);
    const g0 = G(s);
    for (const id of g0.jogadores) {
      const c = cadeiaDe(g0, id, 0);
      expect(V(s, id).tarefa).toEqual({ cadeia: c, tipo: 'desenho', base: { de: 'alvo', alvo: g0.cadeias[c]!.alvo }, enviado: false });
      expect(V(s, id).cadeias).toEqual([]);
      // só o próprio personagem: o das outras correntes não vai
      const txt = JSON.stringify(viewFor(s, id, now));
      g0.cadeias.forEach((x, ci) => {
        if (ci !== c) expect(txt).not.toContain(x.alvo.img);
      });
    }
    s = etapaToda(s);
    const g1 = G(s);
    for (const id of g1.jogadores) {
      const c = cadeiaDe(g1, id, 1);
      expect(V(s, id).tarefa).toEqual({ cadeia: c, tipo: 'texto', base: { de: 'desenho', chave: chaveTel(c, 0) }, enviado: false });
    }
    // a Bia não escreve: a etapa fecha pelo tempo
    s = texto(s, 'h', 'um gato de fogo');
    s = texto(s, 'ana', 'uma pedra');
    now += 30_000 + TEL_GRACA_MS;
    s = R(s, { type: 'tempo' });
    const g2 = G(s);
    expect(g2.etapa).toBe(2);
    const bases = g2.jogadores.map(id => {
      const c = cadeiaDe(g2, id, 2);
      const t = V(s, id).tarefa;
      expect(t).toMatchObject({ cadeia: c, tipo: 'desenho', enviado: false });
      return t?.base;
    });
    expect(bases).toEqual(expect.arrayContaining([
      { de: 'texto', texto: 'um gato de fogo' }, { de: 'texto', texto: 'uma pedra' }, { de: 'texto', texto: '(não escreveram nada)' },
    ]));
    confere(s);
  });

  it("apresentação passo a passo com 'next': a visão só mostra até onde o host mostrou; no fim, tudo", () => {
    let s = started(['Ana']); // 2 jogadores: desenho e texto
    s = desenho(s, 'h');
    s = desenho(s, 'ana');
    s = texto(s, 'ana', 'um sapo'); // a Ana descreve a corrente do Host
    s = texto(s, 'h', 'um dragão');
    expect(G(s).passo).toBe('mostrar');
    const g = G(s);
    const visto = () => V(s, 'ana').cadeias.map(c => [c.dono, c.itens.map(it => `${it.autor}:${it.tipo === 'texto' ? it.texto : it.chave}`)]);
    expect(visto()).toEqual([['Host', ['Host:t0e0']]]);
    expect(V(s, 'ana')).toMatchObject({ passo: 'mostrar', tarefa: null, mostra: { cadeia: 0, item: 0 } });
    expect(V(s, 'ana').cadeias[0]!.alvo).toEqual(g.cadeias[0]!.alvo);
    expect(JSON.stringify(viewFor(s, 'ana', now))).not.toContain(g.cadeias[1]!.alvo.img);
    expect(R(s, { type: 'skip' })).toBe(s);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 1e9 }))).toBe(s);
    confere(s);
    s = R(s, { type: 'next' });
    expect(visto()).toEqual([['Host', ['Host:t0e0', 'Ana:um sapo']]]);
    s = R(s, { type: 'next' });
    expect(visto()).toEqual([['Host', ['Host:t0e0', 'Ana:um sapo']], ['Ana', ['Ana:t1e0']]]);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('mostrar');
    const tudo = [['Host', ['Host:t0e0', 'Ana:um sapo']], ['Ana', ['Ana:t1e0', 'Host:um dragão']]];
    expect(visto()).toEqual(tudo);
    s = R(s, { type: 'next' });
    expect(G(s).passo).toBe('fim');
    expect(visto()).toEqual(tudo);
    expect(R(s, { type: 'next' })).toBe(s);
    confere(s);
  });
});

describe('imagens (runtime)', () => {
  it('telImagensPara: cada um só recebe o desenho que vai descrever (se foi mandado); na apresentação, todos', () => {
    let s = started(['Ana', 'Bia']);
    for (const id of ['h', 'ana', 'bia']) expect(telImagensPara(s, id)).toEqual([]);
    s = desenho(s, 'h');
    s = desenho(s, 'ana');
    // a Bia não desenha: o tempo acaba
    now += 90_000 + TEL_GRACA_MS;
    s = R(s, { type: 'tempo' });
    const g = G(s);
    expect(g.etapa).toBe(1);
    for (const id of g.jogadores) {
      const c = cadeiaDe(g, id, 1);
      expect(telImagensPara(s, id)).toEqual(g.cadeias[c]!.itens[0]!.enviado ? [chaveTel(c, 0)] : []);
    }
    expect(telImagensPara(s, donoDaEtapa(g, 0, 1))).toEqual(['t0e0']);
    expect(telImagensPara(s, donoDaEtapa(g, 2, 1))).toEqual([]); // o da Bia não veio
    expect(telImagensPara(s, 'zé')).toEqual([]);
    s = etapaToda(s);
    expect(G(s).etapa).toBe(2);
    for (const id of G(s).jogadores) expect(telImagensPara(s, id)).toEqual([]); // etapa de desenho
    s = etapaToda(s);
    expect(G(s).passo).toBe('mostrar');
    const todos = ['t0e0', 't0e2', 't1e0', 't1e2', 't2e2'];
    for (const id of ['h', 'ana', 'bia']) expect(telImagensPara(s, id)).toEqual(todos);
    for (let i = 0; G(s).passo !== 'fim'; i++) {
      expect(i).toBeLessThan(20);
      s = R(s, { type: 'next' });
    }
    expect(telImagensPara(s, 'ana')).toEqual(todos);
    expect(telImagensPara(room(), 'h')).toEqual([]);
  });

  it('telChaveDoEnvio: só na etapa de desenho da vez, pra quem joga', () => {
    let s = started(['Ana', 'Bia']);
    expect(telChaveDoEnvio(s, 'h', 0)).toBe('t0e0');
    expect(telChaveDoEnvio(s, 'ana', 0)).toBe('t1e0');
    expect(telChaveDoEnvio(s, 'bia', 0)).toBe('t2e0');
    expect(telChaveDoEnvio(s, 'ana', 1)).toBeNull(); // etapa errada
    expect(telChaveDoEnvio(s, 'zé', 0)).toBeNull();
    s = etapaToda(s);
    expect(telChaveDoEnvio(s, 'ana', 1)).toBeNull(); // etapa de texto
    s = etapaToda(s);
    expect(G(s).etapa).toBe(2);
    expect(telChaveDoEnvio(s, 'ana', 2)).toBe(chaveTel(cadeiaDe(G(s), 'ana', 2), 2));
    expect(telChaveDoEnvio(s, 'ana', 2)).toBe('t2e2');
    s = etapaToda(s);
    expect(G(s).passo).toBe('mostrar');
    expect(telChaveDoEnvio(s, 'ana', 2)).toBeNull(); // apresentação
    expect(telChaveDoEnvio(room(), 'h', 0)).toBeNull();
  });

  it('dentro do Desenho, as imagens do Telefone só valem enquanto a partida dele está na tela', () => {
    // o Desenho com 2 rodadas de Telefone: o lote é o nº da partida
    let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, mode: 'desenho', desenho: { ...DEFAULT_CONFIG.desenho, tipos: ['telefone'], rodadas: 2, tempo: 60 } });
    s = R(s, { type: 'join', id: 'ana', name: 'Ana' });
    s = R(s, { type: 'start' });
    const D = () => s.game as DesenhoGame;
    const sub = () => (viewFor(s, 'ana', now).game as DesenhoView).sub;
    const jogarTelefone = () => {
      for (let k = 0; k < 2; k++) for (const id of ['h', 'ana']) s = R(s, { type: 'telefone', id, etapa: k, texto: k ? 'um bicho' : '', desenho: !k });
      for (let i = 0; i < 10 && D().sub?.passo !== 'fim'; i++) s = R(s, { type: 'next' });
    };
    expect(D()).toMatchObject({ partida: 1, passo: 'sub', sub: { mode: 'telefone', lote: 1 } });
    jogarTelefone();
    expect(sub()).toMatchObject({ mode: 'telefone', lote: 1, passo: 'fim' });
    // o host segue: a partida 1 sai de cena (a galeria do Desenho não tem desenho dela) e a 2 tem outro lote
    s = R(s, { type: 'next' });
    expect(D()).toMatchObject({ partida: 2, passo: 'sub', sub: { mode: 'telefone', lote: 2 } });
    expect(D().historico).toEqual([expect.objectContaining({ partida: 1, tipo: 'telefone', chave: null })]);
    expect(sub()).toMatchObject({ mode: 'telefone', lote: 2, passo: 'jogando' });
    jogarTelefone();
    s = R(s, { type: 'next' });
    expect(D()).toMatchObject({ passo: 'fim', sub: null });
    expect(sub()).toBeNull();

    // o que a tela do Desenho faz com a loja de imagens do aparelho: só fica o lote do Telefone em andamento
    expect(['t0e0', 't12e3'].every(ehChaveTel)).toBe(true);
    expect(['q1', 'tt', 't1', 'xt0e0'].some(ehChaveTel)).toBe(false);
    limparArtes();
    guardarArtes(1, [{ chave: 't0e0', data: PNG }, { chave: 't1e0', data: PNG }]);
    guardarArtes(2, [{ chave: 'q1', data: PNG }, { chave: 't0e0', data: PNG }]);
    const ficaSo = (lote: number | null) => esquecerArtes((partida, chave) => !ehChaveTel(chave) || partida === lote);
    ficaSo(2);
    expect([arte(1, 't0e0'), arte(1, 't1e0'), arte(2, 't0e0'), arte(2, 'q1')]).toEqual(['', '', PNG, PNG]);
    ficaSo(null);
    expect([arte(2, 't0e0'), arte(2, 'q1')]).toEqual(['', PNG]);
    limparArtes();
  });
});

describe('protocolo', () => {
  /**
   * O que o runtime do host faz (mandarImagensTel, a cada mudança): manda a cada jogador, numa mensagem 'desenhos', só
   * as imagens de telImagensPara que ele ainda não recebeu. Devolve a maior lista mandada e quantas o jogador recusaria.
   */
  function mensagensDesenhos(nomes: string[]): { maior: number; recusadas: number } {
    let s = started(nomes);
    const recebidas = new Map<string, Set<string>>();
    let maior = 0, recusadas = 0;
    const mandar = () => {
      for (const p of s.players) {
        const ja = recebidas.get(p.id) ?? new Set<string>();
        const novas = telImagensPara(s, p.id).filter(k => !ja.has(k));
        if (!novas.length) continue;
        novas.forEach(k => ja.add(k));
        recebidas.set(p.id, ja);
        // como o runtime (mandarImagensTel): em lotes de 30, porque a mensagem 'desenhos' leva no máximo 32
        for (let i = 0; i < novas.length; i += 30) {
          const lote = novas.slice(i, i + 30);
          maior = Math.max(maior, lote.length);
          if (!parseHostMsg({ t: 'desenhos', partida: PARTIDA_TEL, lista: lote.map(chave => ({ chave, data: PNG })) })) recusadas++;
        }
      }
    };
    while (G(s).passo === 'jogando') {
      s = etapaToda(s);
      mandar();
    }
    return { maior, recusadas };
  }
  const SETE = ['Ana', 'Bia', 'Caio', 'Duda', 'Edu', 'Fê', 'Gil'];

  it("com 8 jogadores, os desenhos da apresentação cabem numa mensagem 'desenhos'", () => {
    // 8 correntes x 4 etapas de desenho = 32; cada um já recebeu os 4 que descreveu
    expect(mensagensDesenhos(SETE)).toEqual({ maior: 28, recusadas: 0 });
  });

  // na apresentação cada um recebe todos os desenhos (n correntes x ceil(n/2) etapas): com muita gente passa de 32, o
  // limite da mensagem 'desenhos', e o runtime manda em lotes de 30
  it("com 9 e com 16 jogadores, os desenhos da apresentação chegam em lotes que o protocolo aceita", () => {
    expect(mensagensDesenhos([...SETE, 'Hugo'])).toEqual({ maior: 30, recusadas: 0 });
    const dezesseis = Array.from({ length: 15 }, (_, i) => `J${i}`);
    expect(mensagensDesenhos(dezesseis).recusadas).toBe(0);
  });

  it("parseClientMsg: 'telefone' com texto ou com desenho (data URL de imagem)", () => {
    expect(parseClientMsg({ t: 'telefone', etapa: 1, texto: 'um dragão', x: 1 })).toEqual({ t: 'telefone', etapa: 1, texto: 'um dragão' });
    expect(parseClientMsg({ t: 'telefone', etapa: 0, data: PNG })).toEqual({ t: 'telefone', etapa: 0, data: PNG });
    // com a imagem, o texto que vier junto é descartado
    expect(parseClientMsg({ t: 'telefone', etapa: 0, data: PNG, texto: 'oi' })).toEqual({ t: 'telefone', etapa: 0, data: PNG });
    expect(parseClientMsg({ t: 'telefone', etapa: 1, texto: 'x'.repeat(400) })).not.toBeNull();
    const ruins: Record<string, unknown>[] = [
      { etapa: 0, data: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { etapa: 0, data: 'https://x.test/a.png' },
      { etapa: 0, data: 'data:image/gif;base64,R0lGOD' },
      { etapa: 0, data: null, texto: 'oi' },
      { etapa: -1, texto: 'oi' },
      { etapa: 1.5, texto: 'oi' },
      { etapa: '1', texto: 'oi' },
      { etapa: 1, texto: '   ' },
      { etapa: 1, texto: 'x'.repeat(401) },
      { etapa: 1 },
      { texto: 'oi' },
    ];
    for (const m of ruins) expect(parseClientMsg({ t: 'telefone', ...m }), JSON.stringify(m)).toBeNull();
  });

  it('visão: `relogio` e `autores` conferidos; host antigo (sem eles) continua aceito', () => {
    const s = started(['Ana']);
    const view = viewFor(s, 'ana', now);
    const msg = (game: unknown) => parseHostMsg({ t: 'state', view: { ...view, game } });
    const g = view.game as TelefoneView;
    expect(msg(g)).not.toBeNull();
    const { relogio: _r, autores: _a, ...antigo } = g;
    expect(msg(antigo)).not.toBeNull();
    expect(msg({ ...g, relogio: 'sim' })).toBeNull();
    expect(msg({ ...g, autores: -1 })).toBeNull();
    expect(msg({ ...g, autores: 1.5 })).toBeNull();
  });
});
