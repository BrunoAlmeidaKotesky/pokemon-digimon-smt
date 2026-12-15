// Operações do quadro de desenho que viajam pela rede nos modos ao vivo (Ao vivo, Monstro em partes): cada traço,
// forma, mudança ou apagada vira uma operação com o objeto em JSON do Fabric. O host repassa sem guardar no estado
// da sala (que vai a cada ação): o runtime guarda a lista de cada quadro à parte, pra quem entra no meio.
// Aqui fica a conferência do que chega de outro aparelho: o JSON vira objetos desenhados no quadro de todo mundo,
// então só passam tipos de objeto de desenho conhecidos e imagens embutidas (data URL), nunca endereço de fora.

/** O mesmo formato do quadro (src/components/desenho/Quadro.tsx). */
export type OpQuadro =
  | { t: 'add'; id: string; obj: unknown }
  | { t: 'mod'; id: string; obj: unknown }
  | { t: 'del'; ids: string[] }
  | { t: 'limpar' };

/** Tamanho máximo de um lote de operações (JSON), por mensagem. */
export const MAX_OPS_BYTES = 600_000;
/** Operações por mensagem. */
export const MAX_OPS = 200;
/** Operações guardadas por quadro (quem entra no meio recebe todas). */
export const MAX_OPS_QUADRO = 4000;

/** Tipos de objeto do Fabric que um quadro pode mandar (o traço próprio do quadro e o recorte da borracha incluídos). */
const TIPOS = new Set([
  'path', 'rect', 'ellipse', 'circle', 'line', 'triangle', 'polyline', 'polygon',
  'i-text', 'itext', 'text', 'textbox', 'image', 'group', 'activeselection', 'tracoquadro', 'clipping',
]);
/** Nós (objetos e listas) no máximo num objeto: um traço comprido tem uns poucos milhares. */
const MAX_NOS = 50_000;
const DATA_IMG = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isId = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80;

/**
 * Objeto do Fabric seguro pra desenhar: de um tipo conhecido (em minúsculas ou PascalCase, conforme a versão) e, em
 * QUALQUER lugar dentro dele (o Fabric revive todo campo que tenha `type`):
 * - `src` só como imagem embutida (data URL de webp, png ou jpeg): é por ele que o Fabric busca imagem de fora;
 * - nada de padrão (pattern, o campo `source`) nem de filtros (podem trazer imagem de fora);
 * - `objects` (grupos) e `clipPath` (o recorte da borracha) só com objetos de tipo conhecido, conferidos igual.
 * Tamanho limitado: até 7 níveis de objeto dentro de objeto, 500 objetos por grupo e MAX_NOS nós ao todo.
 */
export function objetoSeguro(o: unknown): boolean {
  let nos = 0;
  /** `nivel`: quantos objetos há acima deste (o de cima é 0) */
  const objeto = (v: unknown, nivel: number): boolean => {
    if (!isRec(v) || nivel > 6) return false;
    const tipo = typeof v.type === 'string' ? v.type.toLowerCase() : '';
    return TIPOS.has(tipo) && varrer(v, nivel, 0);
  };
  /** `prof`: profundidade dentro do objeto (campos e listas), limitada à parte */
  const varrer = (v: unknown, nivel: number, prof: number): boolean => {
    if (v === null || typeof v !== 'object') return true;
    if (prof > 12 || ++nos > MAX_NOS) return false;
    if (Array.isArray(v)) return v.every(x => varrer(x, nivel, prof + 1));
    for (const [k, x] of Object.entries(v)) {
      if (k === 'src') {
        if (!(typeof x === 'string' && DATA_IMG.test(x))) return false;
      } else if (k === 'source') {
        return false;
      } else if (k === 'type') {
        if (typeof x === 'string' && x.toLowerCase() === 'pattern') return false;
      } else if (k === 'filters' || k === 'resizeFilter') {
        if (x !== null && x !== undefined && !(Array.isArray(x) && x.length === 0)) return false;
      } else if (k === 'objects') {
        if (!(Array.isArray(x) && x.length <= 500 && x.every(y => objeto(y, nivel + 1)))) return false;
      } else if (k === 'clipPath') {
        if (x !== null && x !== undefined && !objeto(x, nivel + 1)) return false;
      } else if (!varrer(x, nivel, prof + 1)) return false;
    }
    return true;
  };
  return objeto(o, 0);
}

/** Uma operação bem formada e segura (devolve uma cópia só com os campos conhecidos), ou null. */
export function lerOp(x: unknown): OpQuadro | null {
  if (!isRec(x)) return null;
  switch (x.t) {
    case 'add':
    case 'mod':
      return isId(x.id) && objetoSeguro(x.obj) ? { t: x.t, id: x.id, obj: x.obj } : null;
    case 'del':
      return Array.isArray(x.ids) && x.ids.length <= 500 && x.ids.every(isId) ? { t: 'del', ids: [...x.ids] } : null;
    case 'limpar':
      return { t: 'limpar' };
    default:
      return null;
  }
}

/** Um lote de operações vindo da rede: tamanho limitado e todas válidas; senão, null. */
export function lerOps(x: unknown): OpQuadro[] | null {
  if (!Array.isArray(x) || x.length === 0 || x.length > MAX_OPS) return null;
  try {
    if (JSON.stringify(x).length > MAX_OPS_BYTES) return null;
  } catch {
    return null;
  }
  const out: OpQuadro[] = [];
  for (const o of x) {
    const op = lerOp(o);
    if (!op) return null;
    out.push(op);
  }
  return out;
}
