// Operações do quadro de desenho que viajam pela rede nos modos ao vivo (Ao vivo, Monstro em partes): cada traço,
// forma, mudança ou apagada vira uma operação com o objeto em JSON do Fabric. O host repassa sem guardar no estado
// da sala (que vai a cada ação): o runtime guarda cada quadro à parte (QuadroGuardado: o último estado de cada objeto),
// pra quem entra no meio, e manda a lista em lotes que cabem numa mensagem (emLotes).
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
/** Objetos guardados por quadro (quem entra no meio recebe todos); mudar ou apagar um que já existe sempre vale. */
export const MAX_OPS_QUADRO = 4000;
/** Ids por operação 'del' (o Ctrl+A + Delete de muitos objetos vai em pedaços). */
export const MAX_IDS_DEL = 500;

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
      return Array.isArray(x.ids) && x.ids.length <= MAX_IDS_DEL && x.ids.every(isId) ? { t: 'del', ids: [...x.ids] } : null;
    case 'limpar':
      return { t: 'limpar' };
    default:
      return null;
  }
}

/**
 * Um lote de operações vindo da rede: tamanho limitado e todas válidas; senão, null. `vazioOk`: a lista inteira de
 * um quadro (`tudo`) pode vir vazia (o quadro está em branco).
 */
export function lerOps(x: unknown, vazioOk = false): OpQuadro[] | null {
  if (!Array.isArray(x) || (x.length === 0 && !vazioOk) || x.length > MAX_OPS) return null;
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

/**
 * Divide operações em lotes que passam no lerOps do outro lado: 'del' com muitos ids vira vários (MAX_IDS_DEL cada),
 * e cada lote tem até MAX_OPS operações e MAX_OPS_BYTES de JSON. Uma operação que sozinha passa do limite fica de
 * fora (o outro lado recusaria o lote inteiro).
 */
export function emLotes(ops: readonly OpQuadro[]): OpQuadro[][] {
  const lotes: OpQuadro[][] = [];
  let lote: OpQuadro[] = [];
  let tam = 2; // "[" e "]"
  const por = (op: OpQuadro) => {
    let n: number;
    try {
      n = JSON.stringify(op).length;
    } catch {
      return;
    }
    if (n + 2 > MAX_OPS_BYTES) return;
    // a vírgula entre as operações também conta
    if (lote.length && (lote.length >= MAX_OPS || tam + 1 + n > MAX_OPS_BYTES)) {
      lotes.push(lote);
      lote = [];
      tam = 2;
    }
    tam += (lote.length ? 1 : 0) + n;
    lote.push(op);
  };
  for (const op of ops) {
    if (op.t === 'del' && op.ids.length > MAX_IDS_DEL) {
      for (let i = 0; i < op.ids.length; i += MAX_IDS_DEL) por({ t: 'del', ids: op.ids.slice(i, i + MAX_IDS_DEL) });
    } else por(op);
  }
  if (lote.length) lotes.push(lote);
  return lotes;
}

/**
 * Um quadro compartilhado guardado no host: só o último estado de cada objeto (um 'mod' substitui o 'add', 'del' e
 * 'limpar' tiram), pra quem entra no meio ou volta receber o quadro como está, sem o histórico inteiro. A ordem na
 * pilha vem do próprio objeto (`ordem`), então a ordem da lista não importa.
 */
export class QuadroGuardado {
  private readonly objs = new Map<string, unknown>();
  constructor(private readonly max = MAX_OPS_QUADRO) {}

  /** objetos no quadro */
  get tamanho(): number {
    return this.objs.size;
  }

  /** Aplica as operações e devolve as que valeram (objeto novo além do limite fica de fora). */
  aplicar(ops: readonly OpQuadro[]): OpQuadro[] {
    const ok: OpQuadro[] = [];
    for (const op of ops) {
      if (op.t === 'add' || op.t === 'mod') {
        if (!this.objs.has(op.id) && this.objs.size >= this.max) continue;
        this.objs.set(op.id, op.obj);
      } else if (op.t === 'del') {
        for (const id of op.ids) this.objs.delete(id);
      } else this.objs.clear();
      ok.push(op);
    }
    return ok;
  }

  /**
   * O autor (ids com `prefixo`) mandou o quadro dele inteiro (voltou depois de cair): os objetos dele passam a ser só
   * estes. Devolve o que leva os outros quadros ao mesmo estado: 'del' dos que ele apagou e 'add' dos que mudaram ou
   * são novos (os iguais não vão de novo).
   */
  substituir(prefixo: string, adds: readonly OpQuadro[]): OpQuadro[] {
    const novos = new Map<string, unknown>();
    for (const op of adds) if ((op.t === 'add' || op.t === 'mod') && op.id.startsWith(prefixo)) novos.set(op.id, op.obj);
    const del = [...this.objs.keys()].filter(id => id.startsWith(prefixo) && !novos.has(id));
    for (const id of del) this.objs.delete(id);
    const mudou: OpQuadro[] = [];
    for (const [id, obj] of novos) {
      const velho = this.objs.get(id);
      if (velho !== undefined && iguais(velho, obj)) continue;
      if (velho === undefined && this.objs.size >= this.max) continue;
      this.objs.set(id, obj);
      mudou.push({ t: 'add', id, obj });
    }
    return [...(del.length ? [{ t: 'del' as const, ids: del }] : []), ...mudou];
  }

  /**
   * O quadro inteiro pra quem entra ou volta: um 'limpar' (o aparelho tira o que tinha dos outros, que pode ter sido
   * apagado enquanto ele estava fora) e um 'add' por objeto. Com `prefixo`, só os objetos desse autor.
   */
  lista(prefixo?: string): OpQuadro[] {
    const out: OpQuadro[] = [{ t: 'limpar' }];
    for (const [id, obj] of this.objs) if (prefixo === undefined || id.startsWith(prefixo)) out.push({ t: 'add', id, obj });
    return out;
  }
}

function iguais(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
