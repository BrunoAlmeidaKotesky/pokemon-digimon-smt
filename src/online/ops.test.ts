import { describe, expect, it } from 'vitest';
import { isDataImg, MAX_DESENHO } from './artes';
import { emLotes, lerOp, lerOps, MAX_IDS_DEL, MAX_OPS, MAX_OPS_BYTES, objetoSeguro, QuadroGuardado, type OpQuadro } from './ops';
import { parseClientMsg, parseHostMsg } from './protocol';

// ---------- fixtures: objetos como o quadro (Fabric) serializa ----------

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==';
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';

const traco = { type: 'path', path: [['M', 0, 0], ['Q', 5, 5, 10, 10]], stroke: '#123456', strokeWidth: 4, fill: null, strokeLineCap: 'round' };
const retangulo = { type: 'rect', left: 1, top: 2, width: 30, height: 20, fill: '#ff0000', stroke: null, angle: 15 };
const elipse = { type: 'ellipse', rx: 10, ry: 5, fill: 'transparent', stroke: '#000' };
const texto = { type: 'i-text', text: 'oi', fontFamily: 'sans-serif', fontSize: 24, fill: '#000', styles: [] };
const imagem = { type: 'image', src: PNG, left: 0, top: 0, scaleX: 0.5, scaleY: 0.5, filters: [] };
/** a borracha do Fabric: um clipPath (grupo de traços invertidos) no objeto apagado */
const apagado = {
  type: 'group',
  objects: [traco, retangulo],
  clipPath: { type: 'group', inverted: true, absolutePositioned: true, objects: [{ ...traco, globalCompositeOperation: 'destination-out' }] },
};
/** imagem de fora (o que nunca pode chegar no quadro de ninguém) */
const fora = { type: 'image', src: 'https://exemplo.com/x.png' };
const degrade = { type: 'rect', width: 5, height: 5, fill: { type: 'linear', coords: { x1: 0, y1: 0, x2: 5, y2: 0 }, colorStops: [{ offset: 0, color: '#fff' }] } };

/** grupo dentro de grupo, `niveis` objetos ao todo (o último é um traço) */
function aninhado(niveis: number): Record<string, unknown> {
  let o: Record<string, unknown> = { ...traco };
  for (let i = 1; i < niveis; i++) o = { type: 'group', objects: [o] };
  return o;
}

// ---------- objetoSeguro ----------

describe('objetoSeguro: só objetos de desenho conhecidos', () => {
  it('aceita traço, formas, texto, imagem embutida, grupo e o recorte da borracha', () => {
    for (const o of [traco, retangulo, elipse, texto, imagem, apagado, degrade]) expect(objetoSeguro(o), JSON.stringify(o).slice(0, 60)).toBe(true);
    for (const type of ['circle', 'line', 'triangle', 'polyline', 'polygon', 'itext', 'text', 'textbox', 'activeselection']) {
      expect(objetoSeguro({ type }), type).toBe(true);
    }
    for (const src of [PNG, JPEG, WEBP]) expect(objetoSeguro({ type: 'image', src })).toBe(true);
    expect(objetoSeguro({ ...retangulo, clipPath: null })).toBe(true);
  });

  it('o tipo pode vir em PascalCase (versão nova do Fabric)', () => {
    for (const type of ['Path', 'Rect', 'IText', 'Textbox', 'Image', 'Group', 'ActiveSelection', 'Ellipse']) {
      expect(objetoSeguro({ type }), type).toBe(true);
    }
    expect(objetoSeguro({ type: 'Group', objects: [{ type: 'Path' }], clipPath: { type: 'Rect' } })).toBe(true);
  });

  it('recusa o que não é objeto e tipo desconhecido ou ausente', () => {
    for (const x of [null, undefined, 0, 'path', [], [traco], true]) expect(objetoSeguro(x)).toBe(false);
    for (const type of ['script', 'iframe', 'svg', 'video', 'html', 'canvas', 'pattern', '', 7, null, undefined]) {
      expect(objetoSeguro({ type }), String(type)).toBe(false);
    }
    expect(objetoSeguro({ left: 0 })).toBe(false);
  });

  it('imagem só embutida (data URL de png, jpeg ou webp): nada de http, blob, svg ou outro formato', () => {
    const ruins: unknown[] = [
      'https://exemplo.com/x.png', 'http://exemplo.com/x.png', '//exemplo.com/x.png', 'x.png', '',
      'blob:https://exemplo.com/123', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/svg+xml,<svg onload=alert(1)>',
      'data:image/gif;base64,R0lGODlh', 'data:text/html;base64,PGgxPg==', 'data:image/png,naoebase64', `${PNG} `, `${PNG}\n`,
      'javascript:alert(1)', 42, null, { url: PNG },
    ];
    for (const src of ruins) {
      expect(objetoSeguro({ type: 'image', src }), String(src).slice(0, 40)).toBe(false);
      // `source` (padrão do Fabric) também só aceita data URL
      expect(objetoSeguro({ type: 'image', source: src }), String(src).slice(0, 40)).toBe(false);
    }
    // qualquer objeto, não só imagem: o campo src não passa com endereço de fora
    expect(objetoSeguro({ type: 'rect', src: 'https://exemplo.com/x.png' })).toBe(false);
  });

  it('recusa padrão (pattern) no preenchimento ou no contorno, e filtros', () => {
    const padrao = { type: 'pattern', source: 'https://exemplo.com/x.png', repeat: 'repeat' };
    expect(objetoSeguro({ ...retangulo, fill: padrao })).toBe(false);
    expect(objetoSeguro({ ...traco, stroke: padrao })).toBe(false);
    // padrão com a imagem embutida também não (qualquer objeto com `source` no preenchimento)
    expect(objetoSeguro({ ...retangulo, fill: { type: 'pattern', source: PNG } })).toBe(false);
    expect(objetoSeguro({ ...retangulo, fill: { source: PNG } })).toBe(false);
    expect(objetoSeguro({ ...retangulo, fill: { type: 'pattern' } })).toBe(false);
    // filtros de imagem podem carregar imagem de fora (BlendImage)
    expect(objetoSeguro({ ...imagem, filters: [{ type: 'Grayscale' }] })).toBe(false);
    expect(objetoSeguro({ ...imagem, filters: [{ type: 'BlendImage', image: { type: 'image', src: 'https://x/y.png' } }] })).toBe(false);
  });

  it('confere grupos e o recorte por dentro', () => {
    expect(objetoSeguro({ type: 'group', objects: [traco, fora] })).toBe(false);
    expect(objetoSeguro({ type: 'group', objects: [traco, { type: 'script' }] })).toBe(false);
    expect(objetoSeguro({ ...retangulo, clipPath: fora })).toBe(false);
    expect(objetoSeguro({ ...retangulo, clipPath: { type: 'foreignObject' } })).toBe(false);
    expect(objetoSeguro({ ...retangulo, clipPath: 'url(#x)' })).toBe(false);
    expect(objetoSeguro({ type: 'group', objects: [{ type: 'group', objects: [{ ...retangulo, fill: { type: 'pattern', source: PNG } }] }] })).toBe(false);
    // objects precisa ser lista
    expect(objetoSeguro({ type: 'group', objects: traco })).toBe(false);
    expect(objetoSeguro({ type: 'group', objects: null })).toBe(false);
  });

  // BUG: objetoSeguro só olha src/source no primeiro nível e só desce em clipPath e objects. O Fabric (7.4,
  // util.enlivenObjects -> enlivenObjectEnlivables) revive QUALQUER campo cujo valor tenha um `type` registrado
  // ('image', 'pattern', filtros...), então uma imagem de fora escondida em outro campo passa pela conferência e é
  // baixada no aparelho de todo mundo. Hoje o motor do quadro (src/components/desenho/motor.ts, `seguro`) confere
  // src/source em toda a árvore e barra; mas o comentário de ops.ts promete "nunca endereço de fora" sozinho.
  it('recusa imagem de fora como preenchimento (fill: { type: "image", src: http })', () => {
    expect(objetoSeguro({ ...retangulo, fill: fora })).toBe(false);
  });
  it('recusa imagem de fora num campo qualquer (o Fabric revive todo campo com `type`)', () => {
    expect(objetoSeguro({ ...retangulo, qualquer: fora })).toBe(false);
    expect(objetoSeguro({ ...retangulo, sombra: { type: 'pattern', source: 'https://exemplo.com/x.png' } })).toBe(false);
  });
  it('recusa filtro de redimensionar (resizeFilter) que traz imagem de fora', () => {
    expect(objetoSeguro({ ...imagem, resizeFilter: { type: 'BlendImage', image: fora } })).toBe(false);
  });

  it('limites: no máximo 500 objetos por grupo e 7 níveis de profundidade', () => {
    expect(objetoSeguro({ type: 'group', objects: Array.from({ length: 500 }, () => traco) })).toBe(true);
    expect(objetoSeguro({ type: 'group', objects: Array.from({ length: 501 }, () => traco) })).toBe(false);
    expect(objetoSeguro(aninhado(7))).toBe(true);
    expect(objetoSeguro(aninhado(8))).toBe(false);
    expect(objetoSeguro(aninhado(1000))).toBe(false);
    // o recorte também conta como um nível
    expect(objetoSeguro({ type: 'rect', clipPath: aninhado(6) })).toBe(true);
    expect(objetoSeguro({ type: 'rect', clipPath: aninhado(7) })).toBe(false);
  });
});

// ---------- lerOp ----------

describe('lerOp: uma operação do quadro', () => {
  it('add e mod: id e objeto seguro; devolve uma cópia só com os campos conhecidos', () => {
    expect(lerOp({ t: 'add', id: 'a1', obj: traco })).toEqual({ t: 'add', id: 'a1', obj: traco });
    expect(lerOp({ t: 'mod', id: 'a1', obj: apagado, extra: 'x', de: 'outro' })).toEqual({ t: 'mod', id: 'a1', obj: apagado });
    const op = { t: 'add', id: 'img', obj: imagem };
    expect(lerOp(op)).not.toBe(op);
    expect(lerOp({ t: 'add', id: 'x'.repeat(80), obj: traco })).not.toBeNull();
  });

  it('add e mod: recusa id vazio, comprido demais ou que não é texto, e objeto inseguro ou faltando', () => {
    for (const id of ['', 'x'.repeat(81), 7, null, undefined, ['a']]) expect(lerOp({ t: 'add', id, obj: traco }), String(id)).toBeNull();
    expect(lerOp({ t: 'add', id: 'a' })).toBeNull();
    expect(lerOp({ t: 'mod', id: 'a', obj: { type: 'image', src: 'https://exemplo.com/x.png' } })).toBeNull();
    expect(lerOp({ t: 'add', id: 'a', obj: { type: 'script' } })).toBeNull();
  });

  it('del: lista de ids (copiada), até 500', () => {
    const ids = ['a', 'b'];
    const op = lerOp({ t: 'del', ids, extra: 1 });
    expect(op).toEqual({ t: 'del', ids: ['a', 'b'] });
    expect((op as Extract<OpQuadro, { t: 'del' }>).ids).not.toBe(ids);
    expect(lerOp({ t: 'del', ids: [] })).toEqual({ t: 'del', ids: [] });
    expect(lerOp({ t: 'del', ids: Array.from({ length: 500 }, (_, i) => `i${i}`) })).not.toBeNull();
    expect(lerOp({ t: 'del', ids: Array.from({ length: 501 }, (_, i) => `i${i}`) })).toBeNull();
    expect(lerOp({ t: 'del', ids: ['a', ''] })).toBeNull();
    expect(lerOp({ t: 'del', ids: ['a', 3] })).toBeNull();
    expect(lerOp({ t: 'del', ids: 'a' })).toBeNull();
    expect(lerOp({ t: 'del' })).toBeNull();
  });

  it('limpar; e recusa tipo desconhecido ou o que não é objeto', () => {
    expect(lerOp({ t: 'limpar', ids: ['x'] })).toEqual({ t: 'limpar' });
    for (const x of [null, undefined, 'limpar', 1, [], [{ t: 'limpar' }], { t: 'apagar' }, { t: 'ADD', id: 'a', obj: traco }, {}]) {
      expect(lerOp(x)).toBeNull();
    }
  });
});

// ---------- lerOps ----------

describe('lerOps: um lote vindo da rede', () => {
  const lote = [
    { t: 'add', id: 'a', obj: traco },
    { t: 'mod', id: 'a', obj: { ...traco, stroke: '#fff' } },
    { t: 'del', ids: ['a'] },
    { t: 'limpar' },
  ];

  it('lote válido volta como cópia das operações', () => {
    const r = lerOps(lote);
    expect(r).toEqual(lote);
    expect(r).not.toBe(lote);
  });

  it('lote vazio, que não é lista, ou com uma operação ruim: tudo recusado', () => {
    expect(lerOps([])).toBeNull();
    // a lista inteira de um quadro (`tudo`) pode vir vazia: o quadro está em branco
    expect(lerOps([], true)).toEqual([]);
    for (const x of [null, undefined, 'x', 3, { t: 'limpar' }]) expect(lerOps(x)).toBeNull();
    expect(lerOps([...lote, { t: 'add', id: 'b', obj: { type: 'image', src: 'blob:x' } }])).toBeNull();
    expect(lerOps([{ t: 'limpar' }, null])).toBeNull();
  });

  it(`no máximo ${MAX_OPS} operações por mensagem`, () => {
    const de = (n: number) => Array.from({ length: n }, (_, i) => ({ t: 'add', id: `o${i}`, obj: traco }));
    expect(lerOps(de(MAX_OPS))).toHaveLength(MAX_OPS);
    expect(lerOps(de(MAX_OPS + 1))).toBeNull();
  });

  it(`no máximo ${MAX_OPS_BYTES} caracteres de JSON por mensagem`, () => {
    const comImagem = (n: number) => [{ t: 'add', id: 'img', obj: { type: 'image', src: `data:image/png;base64,${'A'.repeat(n)}` } }];
    const folga = JSON.stringify(comImagem(0)).length;
    expect(lerOps(comImagem(MAX_OPS_BYTES - folga))).not.toBeNull();
    expect(lerOps(comImagem(MAX_OPS_BYTES - folga + 1))).toBeNull();
  });

  it('não lança com o que não vira JSON (ciclo, BigInt): recusa', () => {
    const ciclo: Record<string, unknown> = { type: 'rect' };
    ciclo.eu = ciclo;
    expect(() => lerOps([{ t: 'add', id: 'a', obj: ciclo }])).not.toThrow();
    expect(lerOps([{ t: 'add', id: 'a', obj: ciclo }])).toBeNull();
    expect(lerOps([{ t: 'add', id: 'a', obj: { type: 'rect', left: 10n } }])).toBeNull();
  });
});

// ---------- imagens dos desenhos (artes.ts) ----------

describe('isDataImg: desenho mandado pela rede', () => {
  it('aceita png, jpeg e webp em base64', () => {
    for (const d of [PNG, JPEG, WEBP, 'data:image/png;base64,AAAA', 'data:image/png;base64,AA==', 'data:image/png;base64,A+/9']) expect(isDataImg(d), d).toBe(true);
  });

  it('recusa outro formato, svg, endereço, base64 torto e o que não é texto', () => {
    const ruins: unknown[] = [
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/gif;base64,R0lGODlh', 'data:image/jpg;base64,AAAA',
      'data:image/bmp;base64,AAAA', 'data:image/PNG;base64,AAAA', 'DATA:image/png;base64,AAAA', 'data:image/png,AAAA',
      'data:image/png;base64,', 'data:image/png;base64,AA AA', 'data:image/png;base64,AA-_', 'data:image/png;base64,AA===',
      `${PNG}\n`, ` ${PNG}`, 'https://exemplo.com/x.png', 'blob:https://exemplo.com/1', '', null, undefined, 42, { data: PNG }, [PNG],
    ];
    for (const d of ruins) expect(isDataImg(d), String(d).slice(0, 40)).toBe(false);
  });

  it(`até ${MAX_DESENHO} caracteres`, () => {
    const prefixo = 'data:image/webp;base64,';
    expect(isDataImg(prefixo + 'A'.repeat(MAX_DESENHO - prefixo.length))).toBe(true);
    expect(isDataImg(prefixo + 'A'.repeat(MAX_DESENHO - prefixo.length + 1))).toBe(false);
  });
});

// ---------- mensagens pela rede ----------

describe("mensagens 'ops' e 'desenhos' no protocolo", () => {
  const ops = [{ t: 'add', id: 'a', obj: traco }, { t: 'del', ids: ['a'] }];

  it("'ops' do jogador: canal de até 40 caracteres e lote válido; só os campos conhecidos", () => {
    expect(parseClientMsg({ t: 'ops', canal: 'av:3', ops })).toEqual({ t: 'ops', canal: 'av:3', ops });
    expect(parseClientMsg({ t: 'ops', canal: 'pt:1', ops, id: 'outro' })).toEqual({ t: 'ops', canal: 'pt:1', ops });
    // `tudo` (o quadro inteiro de quem voltou) só quando é true, e aí pode vir vazio
    expect(parseClientMsg({ t: 'ops', canal: 'pt:1', ops, tudo: true })).toEqual({ t: 'ops', canal: 'pt:1', ops, tudo: true });
    expect(parseClientMsg({ t: 'ops', canal: 'pt:1', ops, tudo: 1 })).toEqual({ t: 'ops', canal: 'pt:1', ops });
    expect(parseClientMsg({ t: 'ops', canal: 'pt:1', ops: [], tudo: true })).toEqual({ t: 'ops', canal: 'pt:1', ops: [], tudo: true });
    expect(parseClientMsg({ t: 'ops', canal: 'x'.repeat(40), ops })).not.toBeNull();
    expect(parseClientMsg({ t: 'ops', canal: 'x'.repeat(41), ops })).toBeNull();
    expect(parseClientMsg({ t: 'ops', canal: 3, ops })).toBeNull();
    expect(parseClientMsg({ t: 'ops', ops })).toBeNull();
    expect(parseClientMsg({ t: 'ops', canal: 'av:3', ops: [] })).toBeNull();
    expect(parseClientMsg({ t: 'ops', canal: 'av:3' })).toBeNull();
    expect(parseClientMsg({ t: 'ops', canal: 'av:3', ops: [{ t: 'add', id: 'a', obj: { type: 'image', src: 'https://x/y.png' } }] })).toBeNull();
  });

  it("'ops' do host: igual, com `tudo` só quando é true", () => {
    expect(parseHostMsg({ t: 'ops', canal: 'av:3', ops })).toEqual({ t: 'ops', canal: 'av:3', ops });
    expect(parseHostMsg({ t: 'ops', canal: 'av:3', ops, tudo: true })).toEqual({ t: 'ops', canal: 'av:3', ops, tudo: true });
    const semTudo = parseHostMsg({ t: 'ops', canal: 'av:3', ops, tudo: 'sim' });
    expect(semTudo).toEqual({ t: 'ops', canal: 'av:3', ops });
    expect(semTudo && 'tudo' in semTudo).toBe(false);
    expect(parseHostMsg({ t: 'ops', canal: 'av:3', ops: [{ t: 'add', id: 'a', obj: { ...retangulo, fill: { type: 'pattern', source: PNG } } }] })).toBeNull();
    expect(parseHostMsg({ t: 'ops', canal: 'x'.repeat(41), ops })).toBeNull();
    // a lista inteira vazia (o quadro em branco) passa; lote vazio sem `tudo`, não
    expect(parseHostMsg({ t: 'ops', canal: 'av:3', ops: [], tudo: true })).toEqual({ t: 'ops', canal: 'av:3', ops: [], tudo: true });
    expect(parseHostMsg({ t: 'ops', canal: 'av:3', ops: [] })).toBeNull();
  });

  it("'montado' do host: chave de até 40 e só imagem embutida", () => {
    expect(parseHostMsg({ t: 'montado', chave: 'd1-pt:2', data: WEBP, x: 1 })).toEqual({ t: 'montado', chave: 'd1-pt:2', data: WEBP });
    expect(parseHostMsg({ t: 'montado', chave: 'x'.repeat(41), data: PNG })).toBeNull();
    expect(parseHostMsg({ t: 'montado', chave: 3, data: PNG })).toBeNull();
    for (const data of ['https://x/y.png', 'data:image/svg+xml;base64,PHN2Zz4=', '', null]) expect(parseHostMsg({ t: 'montado', chave: 'pt:1', data })).toBeNull();
    // só o host manda
    expect(parseClientMsg({ t: 'montado', chave: 'pt:1', data: PNG })).toBeNull();
  });

  it("'desenhos' do host: partida, até 32 desenhos com chave de até 8 e imagem embutida", () => {
    const lista = [{ chave: 'q1', data: PNG }, { chave: 't0e2', data: WEBP }];
    expect(parseHostMsg({ t: 'desenhos', partida: 2, lista })).toEqual({ t: 'desenhos', partida: 2, lista });
    expect(parseHostMsg({ t: 'desenhos', partida: 0, lista: [{ chave: 'q1', data: JPEG, autor: 'ana' }] }))
      .toEqual({ t: 'desenhos', partida: 0, lista: [{ chave: 'q1', data: JPEG }] });
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: [] })).toEqual({ t: 'desenhos', partida: 1, lista: [] });
    const muitos = (n: number) => Array.from({ length: n }, (_, i) => ({ chave: `q${i}`, data: PNG }));
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: muitos(32) })).not.toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: muitos(33) })).toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: [{ chave: 'x'.repeat(9), data: PNG }] })).toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: [{ chave: 'q1', data: 'data:image/svg+xml;base64,PHN2Zz4=' }] })).toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: [{ chave: 'q1', data: 'https://x/y.png' }] })).toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: [{ chave: 1, data: PNG }] })).toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: [null] })).toBeNull();
    for (const partida of [-1, 1.5, '1', null, undefined]) expect(parseHostMsg({ t: 'desenhos', partida, lista })).toBeNull();
    expect(parseHostMsg({ t: 'desenhos', partida: 1, lista: { 0: lista[0] } })).toBeNull();
  });
});

// ---------- lotes e o quadro guardado no host ----------

const add = (id: string, extra: Record<string, unknown> = {}): OpQuadro => ({ t: 'add', id, obj: { ...traco, ...extra } });

describe('emLotes: o que vai numa mensagem passa no lerOps do outro lado', () => {
  it(`lista grande vai em lotes de até ${MAX_OPS}, na ordem`, () => {
    const ops = Array.from({ length: 2 * MAX_OPS + 5 }, (_, i) => add(`a:${i}`));
    const lotes = emLotes(ops);
    expect(lotes.map(l => l.length)).toEqual([MAX_OPS, MAX_OPS, 5]);
    expect(lotes.flat()).toEqual(ops);
    for (const l of lotes) expect(lerOps(l)).toEqual(l);
    // lista que cabe: um lote só; vazia: nenhum
    expect(emLotes(ops.slice(0, 3))).toEqual([ops.slice(0, 3)]);
    expect(emLotes([])).toEqual([]);
  });

  it(`e de até ${MAX_OPS_BYTES} caracteres; operação que sozinha não cabe fica de fora`, () => {
    const img = (id: string, n: number): OpQuadro => ({ t: 'add', id, obj: { type: 'image', src: `data:image/png;base64,${'A'.repeat(n)}` } });
    const ops = [img('a', 250_000), img('b', 250_000), img('c', 250_000), img('grande', MAX_OPS_BYTES)];
    const lotes = emLotes(ops);
    expect(lotes.map(l => l.map(o => (o as { id: string }).id))).toEqual([['a', 'b'], ['c']]);
    for (const l of lotes) {
      expect(JSON.stringify(l).length).toBeLessThanOrEqual(MAX_OPS_BYTES);
      expect(lerOps(l)).not.toBeNull();
    }
  });

  it(`'del' com mais de ${MAX_IDS_DEL} ids (Ctrl+A + Delete) vai em pedaços`, () => {
    const ids = Array.from({ length: 1234 }, (_, i) => `a:${i}`);
    expect(lerOps([{ t: 'del', ids }])).toBeNull();
    const lotes = emLotes([{ t: 'del', ids }]);
    expect(lotes.flat().map(o => (o as { ids: string[] }).ids.length)).toEqual([500, 500, 234]);
    expect(lotes.flat().flatMap(o => (o as { ids: string[] }).ids)).toEqual(ids);
    for (const l of lotes) expect(lerOps(l)).not.toBeNull();
  });
});

describe('QuadroGuardado: o quadro no host, só o último estado de cada objeto', () => {
  it("'mod' substitui o 'add'; 'del' e 'limpar' tiram (a lista não cresce com cada mudança)", () => {
    const q = new QuadroGuardado();
    q.aplicar([add('a:1'), add('a:2'), add('a:3')]);
    for (let i = 0; i < 50; i++) q.aplicar([{ t: 'mod', id: 'a:1', obj: { ...traco, left: i } }]);
    q.aplicar([{ t: 'del', ids: ['a:2'] }]);
    expect(q.tamanho).toBe(2);
    expect(q.lista()).toEqual([{ t: 'limpar' }, { t: 'add', id: 'a:1', obj: { ...traco, left: 49 } }, add('a:3')]);
    q.aplicar([{ t: 'limpar' }, add('a:4')]);
    expect(q.lista()).toEqual([{ t: 'limpar' }, add('a:4')]);
  });

  it('a lista inteira começa com limpar (o aparelho tira o que era dos outros e foi apagado) e filtra pelo autor', () => {
    const q = new QuadroGuardado();
    q.aplicar([add('ana:x:1'), add('bia:y:1'), add('ana:x:2')]);
    expect(q.lista('ana:')).toEqual([{ t: 'limpar' }, add('ana:x:1'), add('ana:x:2')]);
    expect(q.lista('caio:')).toEqual([{ t: 'limpar' }]);
    expect(new QuadroGuardado().lista()).toEqual([{ t: 'limpar' }]);
  });

  it('limite de objetos: o novo além dele fica de fora, mas mudar ou apagar um que existe vale', () => {
    const q = new QuadroGuardado(3);
    expect(q.aplicar([add('a:1'), add('a:2'), add('a:3'), add('a:4')])).toEqual([add('a:1'), add('a:2'), add('a:3')]);
    expect(q.aplicar([{ t: 'mod', id: 'a:1', obj: { ...traco, left: 5 } }])).toHaveLength(1);
    q.aplicar([{ t: 'del', ids: ['a:2'] }]);
    expect(q.aplicar([add('a:4')])).toEqual([add('a:4')]);
    expect(q.tamanho).toBe(3);
  });

  it('muitas operações num quadro de poucos objetos não esbarram no limite (antes eram contadas as operações)', () => {
    const q = new QuadroGuardado(10);
    for (let i = 0; i < 1000; i++) q.aplicar([{ t: 'mod', id: `a:${i % 5}`, obj: { ...traco, left: i } }]);
    expect(q.aplicar([add('a:novo')])).toHaveLength(1);
    expect(q.tamanho).toBe(6);
  });

  it('substituir: os objetos do autor passam a ser os mandados; volta só a diferença (apagados e mudados)', () => {
    const q = new QuadroGuardado();
    q.aplicar([add('ana:x:1'), add('ana:x:2'), add('ana:x:3'), add('bia:y:1')]);
    // a Ana voltou: apagou o 2, mudou o 3 e fez o 4 com a conexão fora (o 1 ficou igual)
    const dif = q.substituir('ana:', [add('ana:x:1'), add('ana:x:3', { left: 9 }), add('ana:x:4'), add('bia:y:1', { left: 7 })]);
    expect(dif).toEqual([{ t: 'del', ids: ['ana:x:2'] }, add('ana:x:3', { left: 9 }), add('ana:x:4')]);
    // o da Bia não muda (só os do autor contam)
    expect(q.lista()).toEqual([{ t: 'limpar' }, add('ana:x:1'), add('ana:x:3', { left: 9 }), add('bia:y:1'), add('ana:x:4')]);
    // nada mudou: nada volta; quadro dele vazio: apaga tudo que era dele
    expect(q.substituir('ana:', [add('ana:x:1'), add('ana:x:3', { left: 9 }), add('ana:x:4')])).toEqual([]);
    expect(q.substituir('ana:', [])).toEqual([{ t: 'del', ids: ['ana:x:1', 'ana:x:3', 'ana:x:4'] }]);
    expect(q.lista()).toEqual([{ t: 'limpar' }, add('bia:y:1')]);
  });
});
