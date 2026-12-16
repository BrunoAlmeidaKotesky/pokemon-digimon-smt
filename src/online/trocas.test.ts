// Troca de personagem nos modos de desenho da sala: quem troca sozinho (narrador, quem desenha no Ao vivo, o dono da
// corrente no Telefone), a votação (Tema, Memória, Monstro em partes), o limite de trocas, o tempo que recomeça, o
// personagem novo (nunca o atual, das mesmas franquias e do filtro) e as mensagens pela rede.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Catalogo, Info } from '../catalog/model';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Filtros } from '../filtros/facetas';
import type { Entry, Item } from '../types';
import { avPodeDesenhar } from './aovivo';
import { DES_PADRAO } from './desenho';
import { ptPodeDesenhar } from './partes';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import { cadeiaDe } from './telefone';
import { contarPedidos, marcarPedido, sortearOutro, TROCAS_MAX, type TrocaIO } from './trocas';
import type {
  Action, AoVivoGame, AoVivoView, Ctx, DesenhoGame, DesenhoView, OnlineConfig, PartesGame, PartesView, RoomState, TelefoneGame,
  TelefoneView, TrocaView,
} from './types';
import { viewFor } from './view';

// ---------- fixtures ----------

function deepFreeze<T>(o: T, seen = new WeakSet<object>()): T {
  if (o && typeof o === 'object' && !seen.has(o)) {
    seen.add(o);
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v, seen);
  }
  return o;
}

const LISTS: Record<string, Item[] | null> = deepFreeze({
  pokemon: makeList('Poke', 12),
  digimon: makeList('Digi', 10),
  tres: makeList('Tres', 3),
  um: makeList('Um', 1),
});

let rand = mulberry32(5);
let now = 50_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
const R = (s: RoomState, a: Action, c: Ctx = ctx()) => reduce(deepFreeze(s), a, c);

const HOST = { id: 'h', name: 'Host' };
function room(names: string[], des: Partial<OnlineConfig['desenho']> = {}): RoomState {
  let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, mode: 'desenho', desenho: { ...DES_PADRAO, ...des } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names: string[], des: Partial<OnlineConfig['desenho']>, c?: Ctx) => R(room(names, des), { type: 'start' }, c);
const G = (s: RoomState) => s.game as DesenhoGame;
const V = (s: RoomState, id: string) => viewFor(s, id, now).game as DesenhoView;
const AV = (s: RoomState) => G(s).sub as AoVivoGame;
const TEL = (s: RoomState) => G(s).sub as TelefoneGame;
const PT = (s: RoomState) => G(s).sub as PartesGame;
/** A troca que a tela do jogador mostra (do Desenho, ou da partida de dentro). */
const minha = (s: RoomState, id: string): TrocaView | null | undefined => {
  const v = V(s, id);
  return v.sub ? v.sub.troca : v.troca;
};
/** O jogador aperta o botão da troca, como a tela faz (pedir = inverte o pedido; sozinho = troca). */
function aperta(s: RoomState, id: string, c?: Ctx): RoomState {
  const t = minha(s, id);
  if (!t) throw new Error(`${id} não tem troca agora`);
  return R(s, { type: 'trocar', id, vez: t.vez, troca: t.feitas, pedir: t.como === 'sozinho' || !t.pedi }, c);
}
const trocar = (s: RoomState, id: string, vez: number, troca: number, pedir = true) => R(s, { type: 'trocar', id, vez, troca, pedir });
const mesmo = (a: Entry, b: Entry) => a.name === b.name && a.fr === b.fr;
/** A visão de cada jogador passa na validação do protocolo. */
function confere(s: RoomState) {
  for (const p of s.players) expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, now) }), `visão de ${p.id}`).not.toBeNull();
}
const ultimaMsg = (s: RoomState) => G(s).chat.at(-1);

beforeEach(() => {
  rand = mulberry32(5);
  now = 50_000;
});

// ---------- regras puras ----------

describe('contarPedidos, marcarPedido e sortearOutro', () => {
  it('troca com mais da metade de quem pode pedir; pedido de quem não pode (caiu) não conta', () => {
    expect(TROCAS_MAX).toBe(2);
    expect(contarPedidos(['a'], ['a', 'b'])).toEqual({ n: 1, troca: false });
    expect(contarPedidos(['a', 'b'], ['a', 'b'])).toEqual({ n: 2, troca: true });
    expect(contarPedidos(['a', 'b'], ['a', 'b', 'c'])).toEqual({ n: 2, troca: true });
    expect(contarPedidos(['a', 'b'], ['a', 'b', 'c', 'd'])).toEqual({ n: 2, troca: false });
    expect(contarPedidos(['a', 'x', 'y'], ['a', 'b', 'c'])).toEqual({ n: 1, troca: false });
    expect(contarPedidos([], [])).toEqual({ n: 0, troca: false });
  });

  it('marcarPedido liga e desliga; o mesmo estado de novo não muda nada', () => {
    const p: string[] = [];
    expect(marcarPedido(p, 'a', true)).toBe(true);
    expect(marcarPedido(p, 'a', true)).toBe(false);
    expect(marcarPedido(p, 'b', true)).toBe(true);
    expect(p).toEqual(['a', 'b']);
    expect(marcarPedido(p, 'a', false)).toBe(true);
    expect(p).toEqual(['b']);
    expect(marcarPedido(p, 'a', false)).toBe(false);
  });

  it('nunca devolve o atual, só das franquias pedidas; sem outro personagem, null', () => {
    const s = createRoom('ABCD', HOST);
    // um saco "teimoso": devolve sempre o primeiro da lista, ignorando o que pediram pra evitar
    const teimoso: TrocaIO = { sortear: (_s, _c, k, list) => ({ ...(list[0] as Item), fr: k }) };
    const atual: Entry = { ...(LISTS.tres![0] as Item), fr: 'tres' };
    for (const seed of [1, 2, 3, 4, 5]) {
      rand = mulberry32(seed);
      const novo = sortearOutro(s, ctx(), teimoso, ['tres'], atual, []);
      expect(novo?.fr).toBe('tres');
      expect(mesmo(novo!, atual)).toBe(false);
    }
    // a lista só tem o atual: vai pra outra franquia; nenhuma tem outro: null
    const so: Entry = { ...(LISTS.um![0] as Item), fr: 'um' };
    expect(sortearOutro(s, ctx(), teimoso, ['um', 'tres'], so, [])?.fr).toBe('tres');
    expect(sortearOutro(s, ctx(), teimoso, ['um'], so, [])).toBeNull();
    expect(sortearOutro(s, ctx(), teimoso, ['um', 'nada'], so, [])).toBeNull();
  });

  it('pede ao saco pra evitar o atual e os já usados', () => {
    const s = createRoom('ABCD', HOST);
    let pedido: Entry[] = [];
    const io: TrocaIO = { sortear: (_s, _c, k, list, evitar = []) => { pedido = evitar; return { ...(list[2] as Item), fr: k }; } };
    const atual: Entry = { ...(LISTS.tres![0] as Item), fr: 'tres' };
    const usado: Entry = { ...(LISTS.tres![1] as Item), fr: 'tres' };
    expect(sortearOutro(s, ctx(), io, ['tres'], atual, [usado])?.name).toBe('Tres2');
    expect(pedido.map(e => e.name)).toEqual(['Tres0', 'Tres1']);
  });
});

// ---------- Tema e Memória: votação ----------

describe('Tema: a sala vota', () => {
  it('cada um pede; com mais da metade troca: outro nome, desenhos zerados, pedidos zerados, tempo do começo', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['tema'] });
    const antes = G(s).alvo;
    expect(G(s)).toMatchObject({ trocas: 0, pedidos: [] });
    for (const id of ['h', 'ana', 'bia']) {
      expect(V(s, id).troca).toEqual({ como: 'votacao', feitas: 0, max: 2, pedidos: 0, podem: 3, pedi: false, vez: 1 });
      expect(V(s, id).trocas).toBe(0);
    }
    s = R(s, { type: 'desenho', id: 'bia', partida: 1 });
    s = aperta(s, 'ana');
    expect(G(s).pedidos).toEqual(['ana']);
    expect(V(s, 'ana').troca).toMatchObject({ pedidos: 1, podem: 3, pedi: true });
    expect(V(s, 'h').troca).toMatchObject({ pedidos: 1, podem: 3, pedi: false });
    // 1 de 3: ainda não troca
    expect(G(s).alvo).toEqual(antes);
    expect(G(s).trocas).toBe(0);
    confere(s);

    // 2 de 3: troca, 30 s depois
    now += 30_000;
    s = aperta(s, 'bia');
    const g = G(s);
    expect(g.trocas).toBe(1);
    expect(mesmo(g.alvo, antes)).toBe(false);
    expect(g.pedidos).toEqual([]);
    expect(g.enviados).toEqual({});
    expect(g.passo).toBe('desenhar');
    expect(g.prazo).toBe(now + 90_000);
    expect(ultimaMsg(s)).toMatchObject({ de: '', texto: '2 de 3 pediram outro: personagem trocado (1 de 2).' });
    for (const id of ['h', 'ana', 'bia']) {
      expect(V(s, id).tema).toEqual({ name: g.alvo.name, fr: g.alvo.fr });
      // a imagem continua escondida no Tema
      expect(V(s, id).alvo).toBeNull();
      expect(V(s, id).troca).toMatchObject({ feitas: 1, pedidos: 0, pedi: false });
      expect(V(s, id).trocas).toBe(1);
    }
    confere(s);
  });

  it('dá pra desistir do pedido; pedido repetido, de outra partida ou de antes da troca não vale', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['tema'] });
    s = trocar(s, 'ana', 1, 0, true);
    expect(G(s).pedidos).toEqual(['ana']);
    expect(trocar(s, 'ana', 1, 0, true)).toBe(s);
    s = trocar(s, 'ana', 1, 0, false);
    expect(G(s).pedidos).toEqual([]);
    expect(trocar(s, 'ana', 1, 0, false)).toBe(s);
    expect(trocar(s, 'ana', 2, 0, true)).toBe(s);
    expect(trocar(s, 'ana', 1, 1, true)).toBe(s);
    expect(trocar(s, 'zeca', 1, 0, true)).toBe(s);
  });

  it('no máximo 2 trocas por partida; a próxima partida volta a ter 2', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['tema'], rodadas: 2 });
    const vistos = [G(s).alvo];
    for (let k = 1; k <= 2; k++) {
      s = aperta(s, 'ana');
      s = aperta(s, 'h');
      expect(G(s).trocas).toBe(k);
      // o novo nunca é o de antes
      expect(mesmo(G(s).alvo, vistos.at(-1)!)).toBe(false);
      vistos.push(G(s).alvo);
    }
    expect(V(s, 'ana').troca).toMatchObject({ feitas: 2, max: 2 });
    expect(trocar(s, 'ana', 1, 2, true)).toBe(s);
    // termina a partida e vai pra próxima
    for (const id of ['h', 'ana', 'bia']) s = R(s, { type: 'desenho', id, partida: 1 });
    s = R(s, { type: 'close' });
    expect(G(s).passo).toBe('resultado');
    // o histórico guarda o personagem que valeu (o último)
    expect(G(s).historico[0]!.alvo).toEqual(vistos[2]);
    expect(V(s, 'ana').troca).toBeNull();
    s = R(s, { type: 'next' });
    expect(G(s)).toMatchObject({ partida: 2, trocas: 0, pedidos: [] });
    expect(V(s, 'ana').troca).toMatchObject({ feitas: 0, vez: 2 });
  });

  it('só quem está no ar conta: quem caiu sai da conta, e cair pode completar a maioria', () => {
    let s = started(['Ana', 'Bia', 'Cris'], { tipos: ['tema'] });
    s = aperta(s, 'ana');
    s = R(s, { type: 'online', id: 'ana', online: false });
    expect(V(s, 'h').troca).toMatchObject({ pedidos: 0, podem: 3 });
    s = R(s, { type: 'online', id: 'ana', online: true });
    expect(V(s, 'h').troca).toMatchObject({ pedidos: 1, podem: 4 });
    s = aperta(s, 'bia');
    // 2 de 4: ainda não
    expect(G(s).trocas).toBe(0);
    // Cris cai: 2 de 3, troca
    s = R(s, { type: 'online', id: 'cris', online: false });
    expect(G(s).trocas).toBe(1);
    expect(G(s).pedidos).toEqual([]);
    // quem está fora do ar não pede
    expect(trocar(s, 'cris', 1, 1, true)).toBe(s);
  });

  it('desenho mandado antes da troca não vale; o de depois vale (sem a conta, vale como sempre)', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['tema'] });
    s = aperta(s, 'ana');
    s = aperta(s, 'bia');
    expect(G(s).trocas).toBe(1);
    expect(R(s, { type: 'desenho', id: 'ana', partida: 1, troca: 0 })).toBe(s);
    s = R(s, { type: 'desenho', id: 'ana', partida: 1, troca: 1 });
    s = R(s, { type: 'desenho', id: 'bia', partida: 1 });
    expect(G(s).enviados).toEqual({ ana: 1, bia: 1 });
  });

  it('o host encerrando o desenho: ninguém pede mais', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['tema'] });
    s = R(s, { type: 'skip' });
    expect(G(s).encerrando).toBe(true);
    expect(V(s, 'ana').troca).toBeNull();
    expect(trocar(s, 'ana', 1, 0, true)).toBe(s);
  });

  it('evita os personagens já usados no jogo', () => {
    // 3 personagens: a partida 1 usa um, a 2 outro; trocar na 2 só pode dar o terceiro
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      rand = mulberry32(seed);
      let s = started(['Ana'], { frs: ['tres'], tipos: ['tema'], rodadas: 2 });
      const a1 = G(s).alvo;
      s = R(s, { type: 'desenho', id: 'h', partida: 1 });
      s = R(s, { type: 'desenho', id: 'ana', partida: 1 });
      s = R(s, { type: 'close' });
      s = R(s, { type: 'next' });
      const a2 = G(s).alvo;
      expect(a2.name).not.toBe(a1.name);
      s = aperta(s, 'ana');
      s = aperta(s, 'h');
      expect(G(s).trocas).toBe(1);
      expect([a1.name, a2.name]).not.toContain(G(s).alvo.name);
    }
  });
});

describe('Memória: a sala vota olhando ou desenhando', () => {
  it('olhando: troca a imagem e o tempo de olhar recomeça', () => {
    let s = started(['Ana'], { tipos: ['memoria'], olhar: 5 });
    expect(G(s).passo).toBe('olhar');
    const antes = G(s).alvo;
    s = aperta(s, 'ana');
    expect(G(s).trocas).toBe(0);
    now += 3000;
    s = aperta(s, 'h');
    expect(G(s)).toMatchObject({ passo: 'olhar', trocas: 1, prazo: now + 5000 });
    expect(mesmo(G(s).alvo, antes)).toBe(false);
    // todos veem a imagem nova enquanto olham
    expect(V(s, 'ana').alvo).toEqual(G(s).alvo);
    confere(s);
  });

  it('desenhando: troca volta pra fase de olhar, com a imagem nova; os desenhos mandados não valem', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['memoria'], olhar: 8 });
    s = R(s, { type: 'skip' });
    expect(G(s).passo).toBe('desenhar');
    expect(V(s, 'ana').alvo).toBeNull();
    s = R(s, { type: 'desenho', id: 'bia', partida: 1 });
    s = aperta(s, 'bia');
    now += 10_000;
    s = aperta(s, 'ana');
    expect(G(s)).toMatchObject({ passo: 'olhar', trocas: 1, enviados: {}, prazo: now + 8000 });
    expect(V(s, 'bia').alvo).toEqual(G(s).alvo);
    // o tempo de olhar acaba: desenha de novo, com o tempo todo
    s = R(s, { type: 'tempo' }, ctx({ now: now + 8000 }));
    expect(G(s)).toMatchObject({ passo: 'desenhar', prazo: now + 8000 + 90_000 });
  });
});

// ---------- Narração: o narrador troca ----------

describe('Narração: o narrador troca sozinho', () => {
  it('troca na hora: os outros desenham de novo, com o tempo do começo; só o narrador vê o botão', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'] });
    expect(G(s).narrador).toBe('h');
    const antes = G(s).alvo;
    expect(V(s, 'h').troca).toEqual({ como: 'sozinho', feitas: 0, max: 2, pedidos: 0, podem: 0, pedi: false, vez: 1 });
    expect(V(s, 'ana').troca).toBeNull();
    // quem desenha não troca
    expect(trocar(s, 'ana', 1, 0)).toBe(s);
    s = R(s, { type: 'desenho', id: 'ana', partida: 1 });
    now += 40_000;
    s = aperta(s, 'h');
    expect(G(s)).toMatchObject({ trocas: 1, enviados: {}, passo: 'desenhar', prazo: now + 90_000 });
    expect(mesmo(G(s).alvo, antes)).toBe(false);
    expect(ultimaMsg(s)).toMatchObject({ de: '', narrador: false, texto: 'O narrador trocou o personagem (1 de 2).' });
    // o narrador vê o novo; os outros continuam sem ver, mas sabem que trocou (pra limpar o quadro)
    expect(V(s, 'h').alvo).toEqual(G(s).alvo);
    expect(V(s, 'ana').alvo).toBeNull();
    expect(V(s, 'ana').trocas).toBe(1);
    // o mesmo clique de novo (a tela ainda não atualizou) não troca duas vezes
    expect(trocar(s, 'h', 1, 0)).toBe(s);
    s = aperta(s, 'h');
    expect(G(s).trocas).toBe(2);
    expect(V(s, 'h').troca).toMatchObject({ feitas: 2 });
    expect(trocar(s, 'h', 1, 2)).toBe(s);
    confere(s);
  });

  it('o nome novo é o que some do chat do narrador', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['narracao'] });
    s = aperta(s, 'h');
    const nome = G(s).alvo.name;
    s = R(s, { type: 'chat', id: 'h', texto: `é o ${nome}` });
    expect(ultimaMsg(s)?.texto).toBe('é o •••');
  });
});

// ---------- Ao vivo, Telefone e Monstro dentro do Desenho ----------

describe('Ao vivo: quem desenha troca, enquanto ninguém acertou', () => {
  it('quadro novo (outro canal), dica e tempo da vez do começo; só pra quem desenha', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['aovivo'], rodadas: 1, tempo: 60 });
    expect(AV(s).desenhista).toBe('h');
    const antes = AV(s).alvo;
    expect(minha(s, 'h')).toEqual({ como: 'sozinho', feitas: 0, max: 2, pedidos: 0, podem: 0, pedi: false, vez: 1 });
    expect(minha(s, 'ana')).toBeNull();
    expect(trocar(s, 'ana', 1, 0)).toBe(s);
    expect((V(s, 'ana').sub as AoVivoView).canal).toBe('d1-av:1');
    now += 20_000;
    s = aperta(s, 'h');
    const g = AV(s);
    expect(g).toMatchObject({ trocas: 1, passo: 'desenhar', inicio: now, prazo: now + 60_000 });
    expect(mesmo(g.alvo, antes)).toBe(false);
    expect(g.letras).toHaveLength([...g.alvo.name].filter(c => /[\p{L}\p{N}]/u.test(c)).length);
    expect(g.msgs.at(-1)).toMatchObject({ de: '', tipo: 'chat', texto: 'Host trocou o personagem: quadro e dica do começo.' });
    // canal novo: o quadro de todos recomeça; traço pro canal antigo não vale
    for (const id of ['h', 'ana', 'bia']) expect((V(s, id).sub as AoVivoView).canal).toBe('d1-t1-av:1');
    const sub = { ...s, game: g };
    expect(avPodeDesenhar(sub, 'h', 'd1-av:1')).toBe(false);
    expect(avPodeDesenhar(sub, 'h', 'd1-t1-av:1')).toBe(true);
    // a dica (do nome novo) recomeça sem letras; quem chuta não vê o nome
    const va = V(s, 'ana').sub as AoVivoView;
    expect(va.dica).toBe([...g.alvo.name].map(c => (/[\p{L}\p{N}]/u.test(c) ? '_' : c)).join(' '));
    expect(va.alvo).toBeNull();
    expect((V(s, 'h').sub as AoVivoView).alvo).toEqual(g.alvo);
    confere(s);
  });

  it('alguém acertou: não troca mais; no máximo 2 por vez, e a vez seguinte volta a ter 2', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['aovivo'], rodadas: 1 });
    s = aperta(s, 'h');
    s = aperta(s, 'h');
    expect(AV(s).trocas).toBe(2);
    expect(minha(s, 'h')).toMatchObject({ feitas: 2 });
    expect(trocar(s, 'h', 1, 2)).toBe(s);
    s = R(s, { type: 'skip' });
    s = R(s, { type: 'skip' });
    expect(AV(s)).toMatchObject({ turno: 2, desenhista: 'ana', trocas: 0 });
    expect((V(s, 'ana').sub as AoVivoView).canal).toBe('d1-av:2');
    expect(minha(s, 'ana')).toMatchObject({ feitas: 0, vez: 2 });
    // turno errado não vale
    expect(trocar(s, 'ana', 1, 0)).toBe(s);
    s = R(s, { type: 'palpite', id: 'bia', turno: 2, texto: AV(s).alvo.name });
    expect(AV(s).acertos).toHaveLength(1);
    expect(minha(s, 'ana')).toBeNull();
    expect(trocar(s, 'ana', 2, 0)).toBe(s);
  });
});

describe('Telefone: cada um troca o personagem da própria corrente, na etapa 0', () => {
  it('antes de mandar o desenho; o novo não repete o de outra corrente', () => {
    for (const seed of [1, 2, 3]) {
      rand = mulberry32(seed);
      let s = started(['Ana', 'Bia'], { tipos: ['telefone'], rodadas: 1 });
      const c = cadeiaDe(TEL(s), 'ana', 0);
      const outras = TEL(s).cadeias.filter((_, i) => i !== c).map(x => x.alvo);
      const antes = TEL(s).cadeias[c]!.alvo;
      expect(minha(s, 'ana')).toEqual({ como: 'sozinho', feitas: 0, max: 2, pedidos: 0, podem: 0, pedi: false, vez: 0 });
      s = aperta(s, 'ana');
      const cad = TEL(s).cadeias[c]!;
      expect(cad.trocas).toBe(1);
      expect(mesmo(cad.alvo, antes)).toBe(false);
      for (const o of outras) expect(mesmo(cad.alvo, o)).toBe(false);
      // só a corrente dela mudou
      expect(TEL(s).cadeias.filter((_, i) => i !== c).map(x => x.alvo)).toEqual(outras);
      const v = V(s, 'ana').sub as TelefoneView;
      expect(v.tarefa).toMatchObject({ cadeia: c, base: { de: 'alvo', alvo: cad.alvo }, trocas: 1 });
      expect(v.troca).toMatchObject({ feitas: 1 });
      confere(s);
    }
  });

  it('desenho de antes da troca não vale; depois de mandar, não troca mais; no máximo 2', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['telefone'], rodadas: 1 });
    s = aperta(s, 'ana');
    expect(R(s, { type: 'telefone', id: 'ana', etapa: 0, texto: '', desenho: true, troca: 0 })).toBe(s);
    s = aperta(s, 'ana');
    expect(minha(s, 'ana')).toMatchObject({ feitas: 2 });
    expect(trocar(s, 'ana', 0, 2)).toBe(s);
    s = R(s, { type: 'telefone', id: 'ana', etapa: 0, texto: '', desenho: true, troca: 2 });
    expect(TEL(s).cadeias[cadeiaDe(TEL(s), 'ana', 0)]!.itens[0]!.enviado).toBe(true);
    expect(minha(s, 'ana')).toBeNull();
    // Bia manda sem trocar (sem a conta, vale como sempre) e não troca mais
    s = R(s, { type: 'telefone', id: 'bia', etapa: 0, texto: '', desenho: true });
    expect(trocar(s, 'bia', 0, 0)).toBe(s);
    // na etapa de texto ninguém troca
    s = R(s, { type: 'telefone', id: 'h', etapa: 0, texto: '', desenho: true });
    expect(TEL(s).etapa).toBe(1);
    expect(minha(s, 'h')).toBeNull();
    expect(trocar(s, 'h', 1, 0)).toBe(s);
  });
});

describe('Monstro em partes: quem desenha vota', () => {
  it('mais da metade pediu: quadro novo (outro canal), áreas de novo, ninguém pronto e o tempo do começo', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['partes'], rodadas: 1, tempo: 120 });
    const antes = PT(s).alvo;
    expect((V(s, 'ana').sub as PartesView).canal).toBe('d1-pt:1');
    expect(minha(s, 'ana')).toEqual({ como: 'votacao', feitas: 0, max: 2, pedidos: 0, podem: 3, pedi: false, vez: 1 });
    s = R(s, { type: 'pronto', id: 'h', rodada: 1, pronto: true });
    s = aperta(s, 'ana');
    expect(PT(s).pedidos).toEqual(['ana']);
    expect(minha(s, 'bia')).toMatchObject({ pedidos: 1, podem: 3 });
    now += 50_000;
    s = aperta(s, 'bia');
    const g = PT(s);
    expect(g).toMatchObject({ trocas: 1, pedidos: [], prontos: {}, passo: 'desenhar', prazo: now + 120_000 });
    expect(mesmo(g.alvo, antes)).toBe(false);
    expect(Object.keys(g.areas).sort()).toEqual(['ana', 'bia', 'h']);
    for (const id of ['h', 'ana', 'bia']) expect((V(s, id).sub as PartesView).canal).toBe('d1-t1-pt:1');
    const sub = { ...s, game: g };
    expect(ptPodeDesenhar(sub, 'ana', 'd1-pt:1')).toBe(false);
    expect(ptPodeDesenhar(sub, 'ana', 'd1-t1-pt:1')).toBe(true);
    confere(s);
  });

  it('quem não tem área (entrou depois) não pede; quem caiu não conta; no máximo 2', () => {
    let s = started(['Ana', 'Bia'], { tipos: ['partes'], rodadas: 1 });
    s = R(s, { type: 'join', id: 'zeca', name: 'Zeca' });
    expect(minha(s, 'zeca')).toBeNull();
    expect(trocar(s, 'zeca', 1, 0)).toBe(s);
    s = aperta(s, 'ana');
    // Bia e Host caem: só a Ana (com área) no ar, que já pediu: 1 de 1, troca
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(PT(s).trocas).toBe(0);
    s = R(s, { type: 'online', id: 'h', online: false });
    expect(PT(s).trocas).toBe(1);
    // a troca repartiu entre quem está no ar (Ana e Zeca)
    expect(Object.keys(PT(s).areas).sort()).toEqual(['ana', 'zeca']);
    s = aperta(s, 'ana');
    s = aperta(s, 'zeca');
    expect(PT(s).trocas).toBe(2);
    expect(minha(s, 'ana')).toMatchObject({ feitas: 2 });
    expect(trocar(s, 'ana', 1, 2)).toBe(s);
  });
});

describe('filtro por franquia', () => {
  const cat = (chave: string, itens: Record<string, Info>): Catalogo =>
    ({ chave, fonte: 'teste', geradoEm: '2026-12-16', campos: [], itens: new Map(Object.entries(itens)), imagens: new Map() });
  const POKEMON = makeList('P', 20);
  // P0..P5 da geração I; o resto, da II
  const CAT_P = cat('pokemon', Object.fromEntries(POKEMON.map((it, i) => [it.name, { geracao: i < 6 ? 'I' : 'II' }])));
  const GEN_I = new Set(POKEMON.slice(0, 6).map(x => x.name));
  const SO_I: Filtros = { pokemon: { geracao: ['I'] } };
  const fctx = () => ctx({ lists: { ...LISTS, pokemon: POKEMON }, catalogos: { pokemon: CAT_P } });

  it('o personagem trocado sai do mesmo filtro, em todos os tipos', () => {
    for (const seed of [1, 2, 3, 4]) {
      for (const tipo of ['tema', 'narracao', 'aovivo', 'telefone', 'partes'] as const) {
        rand = mulberry32(seed);
        let s = R(room(['Ana', 'Bia'], { frs: ['pokemon'], tipos: [tipo], filtros: SO_I }), { type: 'start' }, fctx());
        const quem = tipo === 'narracao' ? ['h'] : tipo === 'aovivo' ? [AV(s).desenhista] : tipo === 'telefone' ? ['ana'] : ['ana', 'bia'];
        for (let k = 0; k < 2; k++) for (const id of quem) s = aperta(s, id, fctx());
        const alvos = !G(s).sub ? [G(s).alvo] : G(s).sub!.mode === 'telefone' ? TEL(s).cadeias.map(c => c.alvo) : [(G(s).sub as AoVivoGame | PartesGame).alvo];
        const trocas = !G(s).sub ? G(s).trocas : G(s).sub!.mode === 'telefone' ? TEL(s).cadeias[cadeiaDe(TEL(s), 'ana', 0)]!.trocas : (G(s).sub as AoVivoGame | PartesGame).trocas;
        expect(trocas, tipo).toBe(2);
        for (const a of alvos) expect(GEN_I.has(a.name), `${tipo}: ${a.name}`).toBe(true);
      }
    }
  });
});

describe('modos sozinhos e protocolo', () => {
  it("'trocar' também vale no Ao vivo sozinho (configuração antiga)", () => {
    let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, mode: 'aovivo' });
    s = R(s, { type: 'join', id: 'ana', name: 'Ana' });
    s = R(s, { type: 'start' });
    const g = s.game as AoVivoGame;
    s = R(s, { type: 'trocar', id: g.desenhista, vez: g.turno, troca: 0, pedir: true });
    expect((s.game as AoVivoGame).trocas).toBe(1);
    expect((viewFor(s, 'ana', now).game as AoVivoView).canal).toBe('t1-av:1');
  });

  it("mensagem 'trocar': vez e troca inteiras, pedir booleano; só os campos conhecidos", () => {
    expect(parseClientMsg({ t: 'trocar', vez: 3, troca: 1, pedir: true, id: 'outro' })).toEqual({ t: 'trocar', vez: 3, troca: 1, pedir: true });
    expect(parseClientMsg({ t: 'trocar', vez: 0, troca: 0, pedir: false })).toEqual({ t: 'trocar', vez: 0, troca: 0, pedir: false });
    for (const ruim of [
      { t: 'trocar', vez: -1, troca: 0, pedir: true }, { t: 'trocar', vez: 1.5, troca: 0, pedir: true },
      { t: 'trocar', vez: 1, troca: '0', pedir: true }, { t: 'trocar', vez: 1, troca: 0, pedir: 'sim' }, { t: 'trocar', vez: 1, troca: 0 },
    ]) expect(parseClientMsg(ruim)).toBeNull();
  });

  it("'desenho' e 'telefone' levam a conta das trocas (opcional; inteira)", () => {
    const PNG = 'data:image/png;base64,iVBORw0KGgo=';
    expect(parseClientMsg({ t: 'desenho', partida: 2, data: PNG, troca: 1 })).toEqual({ t: 'desenho', partida: 2, data: PNG, troca: 1 });
    expect(parseClientMsg({ t: 'desenho', partida: 2, data: PNG })).toEqual({ t: 'desenho', partida: 2, data: PNG });
    expect(parseClientMsg({ t: 'desenho', partida: 2, data: PNG, troca: -1 })).toBeNull();
    expect(parseClientMsg({ t: 'telefone', etapa: 0, data: PNG, troca: 2 })).toEqual({ t: 'telefone', etapa: 0, data: PNG, troca: 2 });
    expect(parseClientMsg({ t: 'telefone', etapa: 0, data: PNG, troca: 'x' })).toBeNull();
  });

  it('visão com troca torta é recusada; sem o campo (host antigo), aceita', () => {
    const s = started(['Ana'], { tipos: ['tema'] });
    const v = viewFor(s, 'ana', now);
    const com = (troca: unknown) => parseHostMsg({ t: 'state', view: { ...v, game: { ...v.game, troca } } });
    expect(com(undefined)).not.toBeNull();
    expect(com(null)).not.toBeNull();
    expect(com({ como: 'votacao', feitas: 0, max: 2, pedidos: 0, podem: 2, pedi: false, vez: 1 })).not.toBeNull();
    expect(com({ como: 'outro', feitas: 0, max: 2, pedidos: 0, podem: 2, pedi: false, vez: 1 })).toBeNull();
    expect(com({ como: 'sozinho', feitas: -1, max: 2, pedidos: 0, podem: 2, pedi: false, vez: 1 })).toBeNull();
    expect(com({ como: 'sozinho', feitas: 0, max: 2, pedidos: 0, podem: 2, pedi: 1, vez: 1 })).toBeNull();
  });
});
