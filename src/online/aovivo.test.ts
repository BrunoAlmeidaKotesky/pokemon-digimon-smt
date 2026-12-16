import { beforeEach, describe, expect, it } from 'vitest';
import { makeList, mulberry32 } from '../core/test-helpers';
import type { Item } from '../types';
import { AV_PADRAO, AV_REVELAR_MS, AV_RODADAS, avaliarChute, avLetrasAbertas, avPodeDesenhar, avSettings, canalAoVivo, normalNome } from './aovivo';
import { parseClientMsg, parseHostMsg } from './protocol';
import { createRoom, DEFAULT_CONFIG, reduce } from './room';
import type { Action, AoVivoGame, AoVivoView, Ctx, OnlineConfig, RoomState } from './types';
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
  // listas de um nome só: o sorteado é sempre ele
  um: [{ name: 'Charizard', img: 'img/charizard.png' }],
  mime: [{ name: 'Mr. Mime', img: 'img/mime.png' }],
  bomba: [{ name: 'Bomb (FF VII)', img: 'img/bomb.png' }],
  mew: [{ name: 'Mew', img: 'img/mew.png' }],
  // nome de 2 letras (como Vi, do LoL)
  vi: [{ name: 'Vi', img: 'img/vi.png' }],
  // um nome que é o começo do outro: o sorteado pode ser qualquer um
  porygon: [{ name: 'Porygon', img: 'img/p.png' }, { name: 'Porygon-Z', img: 'img/pz.png' }],
});
const ALVO = 'Charizard';

let rand = mulberry32(3);
let now = 10_000;
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ rand, now, lists: LISTS, ...over });
/** reduce com o estado de entrada congelado. */
const R = (s: RoomState, a: Action, c: Ctx = ctx()) => reduce(deepFreeze(s), a, c);

const HOST = { id: 'h', name: 'Host' };
/** Sala do Ao vivo com o host + estes jogadores (id = nome em minúsculas); por padrão o sorteado é sempre o Charizard. */
function room(names: string[] = ['Ana', 'Bia'], av: Partial<OnlineConfig['aovivo']> = {}): RoomState {
  let s = createRoom('ABCD', HOST, { ...DEFAULT_CONFIG, mode: 'aovivo', aovivo: { ...AV_PADRAO, frs: ['um'], ...av } });
  for (const n of names) s = R(s, { type: 'join', id: n.toLowerCase(), name: n });
  return s;
}
const started = (names?: string[], av?: Partial<OnlineConfig['aovivo']>, c?: Ctx) => R(room(names, av), { type: 'start' }, c);
const G = (s: RoomState) => s.game as AoVivoGame;
const V = (s: RoomState, id: string, t = now) => viewFor(s, id, t).game as AoVivoView;
const palpite = (s: RoomState, id: string, texto: string, c?: Ctx) => R(s, { type: 'palpite', id, turno: G(s).turno, texto }, c);
/** o host passa: revela (se está desenhando) e vai pra próxima vez */
const passar = (s: RoomState) => R(R(s, { type: 'next' }), { type: 'next' });
/** a visão de todos da sala passa na conferência do protocolo */
function confere(s: RoomState, t = now) {
  for (const p of s.players) expect(parseHostMsg({ t: 'state', view: viewFor(s, p.id, t) }), p.id).not.toBeNull();
}
/** um caractere do nome por posição (a dica separa cada um com espaço) */
const fichas = (dica: string) => Array.from(dica).filter((_, j) => j % 2 === 0);

beforeEach(() => {
  rand = mulberry32(3);
  now = 10_000;
});

// ---------- testes ----------

describe('configuração', () => {
  it('padrão e limites', () => {
    expect(AV_PADRAO).toEqual({ frs: ['pokemon', 'digimon'], rodadas: 2, tempo: 80, dicas: true });
    expect(DEFAULT_CONFIG.aovivo).toEqual(AV_PADRAO);
    expect(avSettings({ frs: ['smt', 'smt', 7 as never, 'jojo'], rodadas: 99, tempo: 7, dicas: 'sim' as never })).toEqual({
      frs: ['smt', 'jojo'], rodadas: AV_RODADAS.max, tempo: 80, dicas: true,
    });
    expect(avSettings({ rodadas: 0.4, tempo: 150, dicas: false })).toEqual({ frs: ['pokemon', 'digimon'], rodadas: 1, tempo: 150, dicas: false });
    expect(avSettings({ rodadas: 2.6 }).rodadas).toBe(3);
    expect(avSettings({ rodadas: NaN }).rodadas).toBe(AV_RODADAS.def);
    expect(avSettings({ rodadas: Infinity }).rodadas).toBe(AV_RODADAS.def);
    expect(avSettings(null)).toEqual(AV_PADRAO);
    expect(avSettings(undefined).frs).not.toBe(AV_PADRAO.frs);
  });
});

describe('avaliarChute', () => {
  it('certo: sem diferenciar maiúscula, acento, espaço ou pontuação', () => {
    for (const c of ['Charizard', 'charizard', 'CHARIZARD', '  char-izard! ', 'Chári zard']) expect(avaliarChute(c, 'Charizard'), c).toBe('certo');
    for (const c of ['Flabébé', 'flabebe', 'FLABÉBÉ', 'Flabebe!']) expect(avaliarChute(c, 'Flabébé'), c).toBe('certo');
    for (const c of ['Mr. Mime', 'mr mime', 'MrMime', 'mr.mime']) expect(avaliarChute(c, 'Mr. Mime'), c).toBe('certo');
    expect(normalNome('Mr. Mime (Galar)!')).toBe('mrmimegalar');
    expect(normalNome('Flabébé')).toBe('flabebe');
  });

  it('nome com parênteses: vale o nome inteiro e a parte de fora; só a de dentro, não', () => {
    for (const c of ['Bomb', 'bomb', 'Bomb (FF VII)', 'bomb ff vii', 'BombFFVII']) expect(avaliarChute(c, 'Bomb (FF VII)'), c).toBe('certo');
    expect(avaliarChute('FF VII', 'Bomb (FF VII)')).toBe('errado');
    expect(avaliarChute('bom', 'Bomb (FF VII)')).toBe('quase');
  });

  it('quase: uma letra de diferença; duas em nome com 8 letras ou mais', () => {
    expect(avaliarChute('Charizar', 'Charizard')).toBe('quase'); // falta uma
    expect(avaliarChute('Charisard', 'Charizard')).toBe('quase'); // troca uma
    expect(avaliarChute('Chrzard', 'Charizard')).toBe('quase'); // faltam duas (9 letras)
    expect(avaliarChute('Chrzrd', 'Charizard')).toBe('errado'); // três
    expect(avaliarChute('Sqirtl', 'Squirtle')).toBe('quase'); // 8 letras: duas ainda é quase
    expect(avaliarChute('Pikach', 'Pikachu')).toBe('quase'); // 7 letras: uma
    expect(avaliarChute('Pikac', 'Pikachu')).toBe('errado'); // 7 letras: duas já é errado
    expect(avaliarChute('flabeb', 'Flabébé')).toBe('quase');
    expect(avaliarChute('Abr', 'Abra')).toBe('quase'); // 4 letras ainda tem quase
    expect(avaliarChute('Pikahcu', 'Pikachu')).toBe('quase'); // duas vizinhas trocadas contam como uma
    expect(avaliarChute('Pkiahcu', 'Pikachu')).toBe('errado'); // duas trocas, 7 letras
  });

  it('nome com menos de 4 letras: quase só se o nome aparece inteiro no chute (letra trocada ou faltando é errado)', () => {
    expect(avaliarChute('Me', 'Mew')).toBe('errado');
    expect(avaliarChute('Muc', 'Muk')).toBe('errado');
    expect(avaliarChute('mew', 'Mew')).toBe('certo');
    expect(avaliarChute('Mewe', 'Mew')).toBe('quase');
    expect(avaliarChute('mewww', 'Mew')).toBe('quase');
    // nome de 2 letras não conta dentro de outra palavra ("vivo" não é quase do "Vi")
    expect(avaliarChute('vivo', 'Vi')).toBe('errado');
  });

  it('errou mas o nome aparece no chute (letras a mais, junto de outra palavra, numa frase): quase, nunca pra todos', () => {
    const casos: [string, string][] = [
      ['pikachuuu', 'Pikachu'],
      ['é o pikachuu', 'Pikachu'],
      ['acho q é charizar', 'Charizard'],
      ['megacharizard', 'Charizard'],
      ['MEGA CHARIZARDX', 'Charizard'],
      ['mewww', 'Mew'],
      ['agumonnn', 'Agumon'],
      ['será que é o pikahcu?', 'Pikachu'],
      ['mr mimee', 'Mr. Mime'],
    ];
    for (const [chute, nome] of casos) expect(avaliarChute(chute, nome), `${chute} / ${nome}`).toBe('quase');
    // longe do nome continua errado (e aparece pra todos)
    for (const chute of ['pikachu ou raichu', 'é um dragão laranja', 'charmander']) expect(avaliarChute(chute, 'Charizard'), chute).toBe('errado');
  });

  it('com a lista da franquia, outro personagem não conta como acerto (nem numa frase): vira quase', () => {
    const lista = [{ name: 'Porygon' }, { name: 'Porygon-Z' }, { name: 'Porygon2' }, { name: 'Mime Jr.' }, { name: 'Mr. Mime' }, { name: 'Mime' },
      { name: 'Star Platinum' }, { name: 'Star Platinum: The World' }, { name: 'Nidoran♀' }, { name: 'Nidoran♂' }];
    const casos: [string, string][] = [
      ['Porygon-Z', 'Porygon'],
      ['porygon z', 'Porygon'],
      ['é o porygon-z!', 'Porygon'],
      ['Porygon2', 'Porygon'],
      ['Mime Jr.', 'Mime'],
      ['acho que é o mr. mime', 'Mime'],
      ['Star Platinum: The World', 'Star Platinum'],
      ['Nidoran♂', 'Nidoran♀'],
    ];
    for (const [chute, nome] of casos) {
      // sem a lista, a regra da frase achava o nome dentro do outro
      expect(avaliarChute(chute, nome, lista), `${chute} / ${nome}`).toBe('quase');
    }
    expect(avaliarChute('Porygon-Z', 'Porygon')).toBe('certo');
    // o próprio nome (e frase com ele, e sem o símbolo) continua certo
    for (const [chute, nome] of [['porygon', 'Porygon'], ['acho que é porygon', 'Porygon'], ['Porygon-Z', 'Porygon-Z'], ['porygon z', 'Porygon-Z'],
      ['mime', 'Mime'], ['é o mime', 'Mime'], ['mr mime', 'Mr. Mime'], ['Nidoran♀', 'Nidoran♀'], ['nidoran', 'Nidoran♀'],
      ['star platinum!', 'Star Platinum']] as const) {
      expect(avaliarChute(chute, nome, lista), `${chute} / ${nome}`).toBe('certo');
    }
    // lista vazia ou sem o outro: como antes
    expect(avaliarChute('Porygon-Z', 'Porygon', [])).toBe('certo');
  });

  it('vazio ou só pontuação é errado', () => {
    for (const c of ['', '   ', '!!!', '()', '...']) expect(avaliarChute(c, 'Charizard'), JSON.stringify(c)).toBe('errado');
    expect(avaliarChute('Pikachu', 'Charizard')).toBe('errado');
  });
});

describe('começo', () => {
  it('avisos e continua no lobby: sem franquia, lista não carregada, um jogador só', () => {
    expect(R(room(['Ana'], { frs: [] }), { type: 'start' })).toMatchObject({ phase: 'lobby', game: null, notice: 'Escolha pelo menos uma franquia.' });
    expect(R(room(['Ana'], { frs: ['pokemon'] }), { type: 'start' }, ctx({ lists: {} })).notice).toBe('Lista de Pokémon ainda não carregou.');
    const sozinho = R(room([]), { type: 'start' });
    expect(sozinho).toMatchObject({ phase: 'lobby', game: null, notice: 'O Ao vivo precisa de pelo menos 2 jogadores no ar.' });
  });

  it('o primeiro da sala desenha o sorteado, no turno 1 da rodada 1, com o tempo configurado', () => {
    const s = started(['Ana', 'Bia'], { tempo: 60 });
    const g = G(s);
    expect(s).toMatchObject({ phase: 'play', notice: '', vote: null });
    expect(g).toMatchObject({
      rodada: 1, turno: 1, ordem: ['h', 'ana', 'bia'], vez: 0, desenhista: 'h', passo: 'desenhar',
      inicio: now, prazo: now + 60_000, acertos: [], placar: { h: 0, ana: 0, bia: 0 },
    });
    expect(g.alvo).toEqual({ name: ALVO, img: 'img/charizard.png', fr: 'um' });
    // a dica vai abrindo as letras (todas as posições do nome, em ordem sorteada)
    expect([...g.letras].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(g.msgs).toEqual([{ n: 1, de: '', nome: '', texto: 'Host está desenhando.', tipo: 'chat' }]);
    confere(s);
  });

  it('sorteia entre as franquias escolhidas', () => {
    const s = started(['Ana'], { frs: ['pokemon', 'digimon'] });
    const a = G(s).alvo;
    expect(['pokemon', 'digimon']).toContain(a.fr);
    expect(LISTS[a.fr]!.map(x => x.name)).toContain(a.name);
  });
});

describe('vez de cada um', () => {
  it('cada um desenha uma vez por rodada, na ordem da sala; depois da última rodada, fim', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 2 });
    const vezes: [string, number, number][] = [];
    for (let i = 0; G(s).passo !== 'fim'; i++) {
      expect(i).toBeLessThan(10);
      vezes.push([G(s).desenhista, G(s).turno, V(s, 'h').rodada]);
      confere(s);
      s = passar(s);
    }
    expect(vezes).toEqual([['h', 1, 1], ['ana', 2, 1], ['bia', 3, 1], ['h', 4, 2], ['ana', 5, 2], ['bia', 6, 2]]);
    expect(V(s, 'ana')).toMatchObject({ passo: 'fim', rodada: 2, restante: 0 });
    expect(G(s).historico.map(h => [h.turno, h.desenhista])).toEqual([[1, 'h'], [2, 'ana'], [3, 'bia'], [4, 'h'], [5, 'ana'], [6, 'bia']]);
    confere(s);
    // acabou: nada mais muda
    expect(R(s, { type: 'next' })).toBe(s);
    expect(R(s, { type: 'skip' })).toBe(s);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 1e9 }))).toBe(s);
    expect(palpite(s, 'ana', 'oi')).toBe(s);
  });

  it('quem caiu é pulado; quem volta entra de novo na roda; quem entra no meio vai pro fim da ordem', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 2 });
    s = R(s, { type: 'online', id: 'ana', online: false });
    expect(G(s).passo).toBe('desenhar'); // o desenhista (Host) continua no ar
    s = passar(s);
    expect([G(s).desenhista, G(s).turno]).toEqual(['bia', 2]);
    s = R(s, { type: 'join', id: 'cris', name: 'Cris' });
    expect(G(s).ordem).toEqual(['h', 'ana', 'bia', 'cris']);
    expect(G(s).placar.cris).toBe(0);
    s = passar(s);
    expect([G(s).desenhista, G(s).rodada]).toEqual(['cris', 1]);
    s = R(s, { type: 'online', id: 'ana', online: true });
    s = passar(s);
    expect([G(s).desenhista, G(s).rodada]).toEqual(['h', 2]);
    s = passar(s);
    expect(G(s).desenhista).toBe('ana');
    confere(s);
  });

  it('as últimas da ordem fora do ar: a rodada fecha nelas e o jogo acaba', () => {
    let s = started(['Ana', 'Bia'], { rodadas: 1 });
    s = R(s, { type: 'online', id: 'bia', online: false });
    s = passar(s);
    expect(G(s).desenhista).toBe('ana');
    s = passar(s);
    expect(G(s).passo).toBe('fim');
  });
});

describe('pontos', () => {
  it('quanto antes acerta, mais pontos (10, 8, 6, 4, 4); o desenhista ganha 2 por acerto', () => {
    let s = started(['Ana', 'Bia', 'Cris', 'Duda', 'Eva']);
    for (const id of ['ana', 'bia', 'cris', 'duda']) s = palpite(s, id, 'charizard');
    expect(G(s).passo).toBe('desenhar');
    s = palpite(s, 'eva', ALVO);
    expect(G(s).acertos).toEqual([
      { id: 'ana', pontos: 10 }, { id: 'bia', pontos: 8 }, { id: 'cris', pontos: 6 }, { id: 'duda', pontos: 4 }, { id: 'eva', pontos: 4 },
    ]);
    expect(G(s).placar).toEqual({ h: 10, ana: 10, bia: 8, cris: 6, duda: 4, eva: 4 });
    expect(G(s).passo).toBe('revelar');
    expect(G(s).msgs.filter(m => m.tipo === 'acerto').map(m => m.texto)).toEqual([
      'Ana acertou! (+10)', 'Bia acertou! (+8)', 'Cris acertou! (+6)', 'Duda acertou! (+4)', 'Eva acertou! (+4)',
    ]);
    // mais pontos primeiro; empate fica na ordem da sala
    expect(V(s, 'bia').placar.map(p => [p.nome, p.pontos])).toEqual([['Host', 10], ['Ana', 10], ['Bia', 8], ['Cris', 6], ['Duda', 4], ['Eva', 4]]);
    confere(s);
  });

  it('quem já acertou não pontua de novo: o que escreve vira conversa de quem sabe', () => {
    let s = started();
    s = palpite(s, 'ana', ALVO);
    s = palpite(s, 'ana', ALVO);
    expect(G(s).placar).toEqual({ h: 2, ana: 10, bia: 0 });
    expect(G(s).acertos).toHaveLength(1);
    expect(G(s).msgs.at(-1)).toMatchObject({ de: 'ana', texto: ALVO, tipo: 'sabe' });
    expect(JSON.stringify(viewFor(s, 'bia', now))).not.toContain(ALVO);
  });

  it('o desenhista não chuta: dizer o nome não dá ponto e só quem sabe vê', () => {
    let s = started();
    s = palpite(s, 'h', 'é o Charizard');
    expect(G(s).placar).toEqual({ h: 0, ana: 0, bia: 0 });
    expect(G(s).msgs.at(-1)).toMatchObject({ de: 'h', tipo: 'sabe' });
    for (const id of ['ana', 'bia']) expect(JSON.stringify(viewFor(s, id, now))).not.toContain(ALVO);
  });

  it('chute fora da vez valendo (na revelação ou com turno velho) não pontua', () => {
    let s = started();
    s = R(s, { type: 'skip' }); // revela
    s = palpite(s, 'bia', ALVO);
    expect(G(s).placar.bia).toBe(0);
    s = R(s, { type: 'next' }); // turno 2: Ana desenha (o sorteado é de novo o Charizard)
    s = R(s, { type: 'palpite', id: 'bia', turno: 1, texto: ALVO });
    expect(G(s).acertos).toEqual([]);
    expect(G(s).placar.bia).toBe(0);
  });
});

describe('mensagens', () => {
  it('chute certo não aparece pra ninguém: só o aviso de acerto, sem o texto chutado', () => {
    let s = started();
    s = palpite(s, 'ana', 'chArIzArD!!');
    for (const id of ['h', 'ana', 'bia']) {
      expect(JSON.stringify(viewFor(s, id, now))).not.toContain('chArIzArD!!');
      expect(V(s, id).msgs.at(-1)).toEqual({ n: 2, de: 'ana', nome: 'Ana', texto: 'Ana acertou! (+10)', tipo: 'acerto' });
    }
    // e quem ainda não acertou continua sem saber quem é
    expect(JSON.stringify(viewFor(s, 'bia', now))).not.toContain(ALVO);
    confere(s);
  });

  it('chute errado aparece pra todos; "quase" só pra quem chutou (inclusive depois da revelação)', () => {
    let s = started();
    s = palpite(s, 'ana', 'Pikachu');
    for (const id of ['h', 'ana', 'bia']) expect(V(s, id).msgs.at(-1)).toMatchObject({ de: 'ana', nome: 'Ana', texto: 'Pikachu', tipo: 'chute' });
    s = palpite(s, 'bia', 'Charizar');
    expect(V(s, 'bia').msgs.at(-1)).toMatchObject({ de: 'bia', texto: 'Charizar', tipo: 'quase' });
    for (const id of ['h', 'ana']) expect(V(s, id).msgs.some(m => m.tipo === 'quase')).toBe(false);
    expect(G(s).placar).toEqual({ h: 0, ana: 0, bia: 0 });
    confere(s);
    s = R(s, { type: 'skip' });
    expect(V(s, 'ana').msgs.some(m => m.tipo === 'quase')).toBe(false);
    expect(V(s, 'bia').msgs.some(m => m.tipo === 'quase')).toBe(true);
  });

  it('conversa de quem sabe (desenhista e quem acertou) só pra quem sabe; na revelação, pra todos', () => {
    let s = started(['Ana', 'Bia', 'Cris']);
    s = palpite(s, 'ana', ALVO);
    s = palpite(s, 'h', 'boa, Ana!');
    s = palpite(s, 'ana', 'valeu');
    const sabe = (id: string) => V(s, id).msgs.filter(m => m.tipo === 'sabe').map(m => m.texto);
    expect(sabe('h')).toEqual(['boa, Ana!', 'valeu']);
    expect(sabe('ana')).toEqual(['boa, Ana!', 'valeu']);
    expect(sabe('bia')).toEqual([]);
    expect(sabe('cris')).toEqual([]);
    confere(s);
    s = R(s, { type: 'skip' });
    expect(sabe('bia')).toEqual(['boa, Ana!', 'valeu']);
  });

  it('fora da vez valendo (revelação ou turno velho) vira conversa pra todos', () => {
    let s = started();
    s = R(s, { type: 'skip' });
    s = palpite(s, 'bia', 'era fácil');
    expect(V(s, 'ana').msgs.at(-1)).toMatchObject({ de: 'bia', texto: 'era fácil', tipo: 'chat' });
    s = R(s, { type: 'next' });
    s = R(s, { type: 'palpite', id: 'bia', turno: 1, texto: 'atrasado' });
    expect(V(s, 'h').msgs.at(-1)).toMatchObject({ de: 'bia', texto: 'atrasado', tipo: 'chat' });
  });

  it('texto limpo (espaços, controle) e até 120 caracteres; vazio ou de quem não está na sala: ignorado', () => {
    let s = started();
    s = palpite(s, 'ana', '  Pika\u0000chu   do\tmal  ');
    expect(G(s).msgs.at(-1)).toMatchObject({ texto: 'Pikachu do mal', tipo: 'chute' });
    s = palpite(s, 'ana', 'x'.repeat(300));
    expect(G(s).msgs.at(-1)!.texto).toBe('x'.repeat(120));
    expect(palpite(s, 'ana', '   ')).toBe(s);
    expect(palpite(s, 'ana', '\u0000\u0007')).toBe(s);
    expect(palpite(s, 'zé', 'oi')).toBe(s);
  });

  it('guarda só as últimas 80 mensagens', () => {
    let s = started();
    for (let i = 0; i < 100; i++) s = palpite(s, 'ana', `chute ${i}`);
    expect(G(s).msgs).toHaveLength(80);
    expect(G(s).msgs.at(-1)).toMatchObject({ n: 101, texto: 'chute 99' });
    expect(G(s).msgs[0]!.n).toBe(22);
  });
});

describe('revelar', () => {
  it('quando todos acertam: mostra quem era a todos, por AV_REVELAR_MS, e passa sozinho pra próxima vez', () => {
    let s = started();
    now += 20_000;
    s = palpite(s, 'ana', ALVO);
    expect(G(s).passo).toBe('desenhar');
    s = palpite(s, 'bia', ALVO);
    const alvo = { name: ALVO, img: 'img/charizard.png', fr: 'um' };
    expect(G(s)).toMatchObject({ passo: 'revelar', prazo: now + AV_REVELAR_MS });
    expect(G(s).historico).toEqual([{ turno: 1, desenhista: 'h', alvo, acertos: 2 }]);
    expect(G(s).msgs.at(-1)).toMatchObject({ de: '', texto: 'Era Charizard.', tipo: 'chat' });
    for (const id of ['h', 'ana', 'bia']) {
      expect(V(s, id)).toMatchObject({ passo: 'revelar', alvo, dica: '', restante: AV_REVELAR_MS });
    }
    expect(V(s, 'ana').historico).toEqual([{ turno: 1, desenhista: 'Host', alvo, acertos: 2 }]);
    confere(s);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + AV_REVELAR_MS - 1 }))).toBe(s);
    now += AV_REVELAR_MS;
    s = R(s, { type: 'tempo' });
    expect(G(s)).toMatchObject({ passo: 'desenhar', turno: 2, desenhista: 'ana', inicio: now, acertos: [] });
    expect(G(s).msgs.at(-1)!.texto).toBe('Ana está desenhando.');
    confere(s);
  });

  it('quando o tempo acaba (relógio do host), com quem acertou até ali', () => {
    let s = started(['Ana', 'Bia'], { tempo: 60 });
    s = palpite(s, 'ana', ALVO);
    expect(R(s, { type: 'tempo' }, ctx({ now: now + 59_999 }))).toBe(s);
    now += 60_000;
    s = R(s, { type: 'tempo' });
    expect(G(s).passo).toBe('revelar');
    expect(G(s).historico[0]!.acertos).toBe(1);
    expect(V(s, 'bia').alvo?.name).toBe(ALVO);
    confere(s);
  });

  it("o host revela antes ('skip' ou 'next') e, na revelação, passa pra próxima vez", () => {
    for (const tipo of ['skip', 'next'] as const) {
      let s = started();
      s = R(s, { type: tipo });
      expect(G(s).passo).toBe('revelar');
      s = R(s, { type: tipo });
      expect(G(s)).toMatchObject({ passo: 'desenhar', desenhista: 'ana', turno: 2 });
    }
  });

  it('o desenhista caiu ou saiu: revela na hora', () => {
    const caiu = R(started(), { type: 'online', id: 'h', online: false });
    expect(G(caiu).passo).toBe('revelar');
    let saiu = passar(started()); // a Ana desenha
    expect(G(saiu).desenhista).toBe('ana');
    saiu = R(saiu, { type: 'kick', id: 'ana' });
    expect(G(saiu).passo).toBe('revelar');
    saiu = R(saiu, { type: 'next' });
    expect(G(saiu).desenhista).toBe('bia');
  });

  it('quem faltava acertar caiu ou saiu: se todos os que sobraram já acertaram, revela', () => {
    let s = started(['Ana', 'Bia', 'Cris']);
    s = palpite(s, 'ana', ALVO);
    s = R(s, { type: 'online', id: 'bia', online: false });
    expect(G(s).passo).toBe('desenhar'); // a Cris ainda não acertou
    s = R(s, { type: 'kick', id: 'cris' });
    expect(G(s).passo).toBe('revelar');
  });

  it('quem entra no meio da vez assiste: não chuta nem segura a revelação, e o nome que escrever some', () => {
    let s = started(['Ana']);
    s = R(s, { type: 'join', id: 'bia', name: 'Bia' });
    expect(V(s, 'h').chutadores).toBe(1);
    expect(V(s, 'bia').assisto).toBe(true);
    s = palpite(s, 'bia', ALVO);
    expect(G(s).acertos).toEqual([]);
    expect(G(s).msgs.at(-1)).toMatchObject({ de: 'bia', texto: '•••', tipo: 'chat' });
    // o "quase" dele também sumiria do chute, mas vai pra todos como conversa: some
    s = palpite(s, 'bia', 'charizarddd');
    expect(G(s).msgs.at(-1)).toMatchObject({ de: 'bia', texto: '•••', tipo: 'chat' });
    s = palpite(s, 'ana', ALVO);
    expect(G(s).passo).toBe('revelar');
  });
});

describe('visão', () => {
  it('o nome e a imagem só pra quem sabe: o desenhista, quem acertou e, na revelação, todos', () => {
    let s = started();
    expect(V(s, 'h')).toMatchObject({ souDesenhista: true, acertei: false, alvo: { name: ALVO, img: 'img/charizard.png' } });
    for (const id of ['ana', 'bia']) {
      expect(V(s, id)).toMatchObject({ souDesenhista: false, alvo: null, franquia: 'um', desenhista: 'h', chutadores: 2 });
      const txt = JSON.stringify(viewFor(s, id, now));
      expect(txt).not.toContain(ALVO);
      expect(txt).not.toContain('img/charizard.png');
    }
    s = palpite(s, 'ana', ALVO);
    expect(V(s, 'ana')).toMatchObject({ acertei: true, alvo: { name: ALVO } });
    expect(V(s, 'bia').acertos).toEqual([{ id: 'ana', nome: 'Ana', pontos: 10 }]);
    expect(V(s, 'bia').alvo).toBeNull();
    expect(JSON.stringify(viewFor(s, 'bia', now))).not.toContain(ALVO);
  });

  it('relógio: quanto falta da vez', () => {
    const s = started(['Ana'], { tempo: 100 });
    expect(V(s, 'ana').restante).toBe(100_000);
    expect(V(s, 'ana', now + 30_000).restante).toBe(70_000);
    expect(V(s, 'ana', now + 200_000).restante).toBe(0);
  });

  it('dica: nenhuma letra antes da metade do tempo; 1 na metade; 2 em 70%; 3 em 85%; sempre letras do nome', () => {
    const s = started(['Ana'], { tempo: 80 });
    const g = G(s);
    const nome = [...ALVO];
    const casos: [number, number][] = [
      [0, 0], [39_999, 0], [40_000, 1], [55_999, 1], [56_000, 2], [67_999, 2], [68_000, 3], [79_999, 3], [80_000, 3],
    ];
    for (const [dt, n] of casos) {
      const f = fichas(V(s, 'ana', now + dt).dica);
      expect(f).toHaveLength(nome.length);
      const abertas = f.flatMap((c, i) => (c === '_' ? [] : [i]));
      expect(abertas, `${dt} ms`).toEqual(g.letras.slice(0, n).sort((a, b) => a - b));
      for (const i of abertas) expect(f[i]).toBe(nome[i]);
    }
    // a dica é igual pra todos
    expect(V(s, 'h', now + 60_000).dica).toBe(V(s, 'ana', now + 60_000).dica);
  });

  it('dica: espaços e pontuação sempre à mostra; nome curto nunca abre tudo; sem dicas, nenhuma letra', () => {
    expect(V(started(['Ana'], { frs: ['mime'] }), 'ana').dica).toBe('_ _ .   _ _ _ _');
    expect(V(started(['Ana'], { frs: ['bomba'] }), 'ana').dica).toBe('_ _ _ _   ( _ _   _ _ _ )');
    const mew = started(['Ana'], { frs: ['mew'], tempo: 80 });
    expect(fichas(V(mew, 'ana', now + 79_000).dica).filter(c => c !== '_')).toHaveLength(1);
    const semDica = started(['Ana'], { frs: ['mime'], dicas: false, tempo: 80 });
    expect(V(semDica, 'ana', now + 79_000).dica).toBe('_ _ .   _ _ _ _');
  });

  // BUG: com nome de 2 letras (ex.: "Vi", do LoL), a dica abre 1 letra na metade do tempo (Math.min(1, total - 1))
  // e fecha de novo em 70% e 85% (Math.min(2 ou 3, Math.floor(total / 3)) = 0). O comentário de `dica` fala das
  // "letras que já apareceram": a letra que apareceu não devia sumir.
  it('dica nunca diminui com o tempo, nem em nome de 2 letras', () => {
    const vi = started(['Ana'], { frs: ['vi'], tempo: 80 });
    const abertas = (dt: number) => fichas(V(vi, 'ana', now + dt).dica).filter(c => c !== '_').length;
    expect(abertas(40_000)).toBe(1);
    expect(abertas(56_000)).toBeGreaterThanOrEqual(abertas(40_000));
    expect(abertas(68_000)).toBeGreaterThanOrEqual(abertas(56_000));
  });
});

describe('chute com outro personagem da franquia', () => {
  it('"Porygon-Z" pro Porygon (ou o contrário) não pontua: é quase, só quem chutou vê', () => {
    const s0 = started(['Ana'], { frs: ['porygon'] });
    const alvo = G(s0).alvo.name;
    const outro = alvo === 'Porygon' ? 'Porygon-Z' : 'Porygon';
    const s = palpite(s0, 'ana', outro);
    expect(G(s).acertos).toEqual([]);
    expect(G(s).msgs.at(-1)).toMatchObject({ de: 'ana', texto: outro, tipo: 'quase' });
    expect(V(s, 'h').msgs.some(m => m.texto === outro)).toBe(false);
    expect(G(palpite(s, 'ana', alvo)).acertos).toHaveLength(1);
  });
});

describe('dica pelo relógio do host', () => {
  it('avLetrasAbertas: 0 antes da metade; muda na metade, em 70% e em 85% (o host manda o estado de novo nessas horas)', () => {
    const s = started(['Ana'], { tempo: 100 });
    const g = G(s);
    const n = (seg: number) => avLetrasAbertas(g, now + seg * 1000);
    expect([0, 49.9, 50, 69.9, 70, 84.9, 85, 100].map(n)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    // é o que a visão mostra
    expect(fichas(V(s, 'ana', now + 70_000).dica).filter(c => c !== '_')).toHaveLength(2);
    expect(avLetrasAbertas(G(started(['Ana'], { tempo: 100, dicas: false })), now + 99_000)).toBe(0);
  });
});

describe('avPodeDesenhar', () => {
  it('logo depois da revelação (atrasado), o traço que estava no meio ainda vale; na próxima vez, não', () => {
    let s = started();
    s = R(s, { type: 'skip' });
    expect(G(s).passo).toBe('revelar');
    expect(avPodeDesenhar(s, 'h', canalAoVivo(1))).toBe(false);
    expect(avPodeDesenhar(s, 'h', canalAoVivo(1), true)).toBe(true);
    expect(avPodeDesenhar(s, 'ana', canalAoVivo(1), true)).toBe(false);
    s = R(s, { type: 'next' });
    expect(avPodeDesenhar(s, 'h', canalAoVivo(1), true)).toBe(false);
  });

  it('só o desenhista da vez, só no canal do turno e só enquanto desenha', () => {
    expect(canalAoVivo(3)).toBe('av:3');
    let s = started();
    expect(avPodeDesenhar(s, 'h', canalAoVivo(1))).toBe(true);
    expect(avPodeDesenhar(s, 'ana', canalAoVivo(1))).toBe(false);
    expect(avPodeDesenhar(s, 'h', canalAoVivo(2))).toBe(false);
    expect(avPodeDesenhar(s, 'h', 'pt:1')).toBe(false);
    s = R(s, { type: 'skip' });
    expect(avPodeDesenhar(s, 'h', canalAoVivo(1))).toBe(false);
    s = R(s, { type: 'next' });
    expect(avPodeDesenhar(s, 'ana', canalAoVivo(2))).toBe(true);
    expect(avPodeDesenhar(s, 'h', canalAoVivo(2))).toBe(false);
    expect(avPodeDesenhar(room(), 'h', canalAoVivo(0))).toBe(false);
  });
});

describe('protocolo', () => {
  it("parseClientMsg: 'palpite' com turno inteiro >= 0 e texto não vazio de até 400 caracteres", () => {
    expect(parseClientMsg({ t: 'palpite', turno: 3, texto: 'Pikachu', extra: 1 })).toEqual({ t: 'palpite', turno: 3, texto: 'Pikachu' });
    expect(parseClientMsg({ t: 'palpite', turno: 0, texto: 'x'.repeat(400) })).not.toBeNull();
    const ruins: Record<string, unknown>[] = [
      { turno: -1, texto: 'a' }, { turno: 1.5, texto: 'a' }, { turno: '3', texto: 'a' }, { turno: 1, texto: '   ' },
      { turno: 1, texto: 'x'.repeat(401) }, { turno: 1 }, { turno: 1, texto: 7 }, { texto: 'a' },
    ];
    for (const m of ruins) expect(parseClientMsg({ t: 'palpite', ...m }), JSON.stringify(m).slice(0, 60)).toBeNull();
  });

  it('a visão de todos passa na conferência em cada passo de uma partida com todo tipo de mensagem', () => {
    let s = started(['Ana', 'Bia', 'Cris'], { rodadas: 1 });
    s = palpite(s, 'ana', 'Pikachu');
    s = palpite(s, 'bia', 'Charizar');
    s = palpite(s, 'cris', ALVO);
    s = palpite(s, 'cris', 'fácil');
    confere(s, now + 50_000);
    for (let i = 0; G(s).passo !== 'fim'; i++) {
      expect(i).toBeLessThan(10);
      s = R(s, { type: 'next' });
      confere(s);
    }
    confere(s);
  });
});

describe('texto só com caracteres invisíveis', () => {
  it('chute ou conversa sem nada visível é ignorado (não vira mensagem vazia)', () => {
    const s = started(['Ana']);
    expect(palpite(s, 'ana', '​⠀ㅤ')).toBe(s);
    expect(palpite(s, 'ana', '   ')).toBe(s);
  });
});
