// Quadro de desenho: editor em cima do Fabric.js (motor.ts, carregado sob demanda com import() pra não pesar o site).
// Aqui fica só a interface: ferramentas, pincéis com prévia, formas, ações da seleção, espessura, opacidade, cores
// (primária/secundária, paleta, seletor do react-colorful e recentes), zoom, atalhos de teclado e o handle que o resto
// do site usa (exportar, vazio, limpar, aplicar/serializar operações pra desenhar ao vivo).
import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';
import type { Motor } from './motor';
import { exportarImagem, normalizarCor, quaseBranca } from './pincel';
import { PINCEIS, desenharTraco, pontosDeAmostra, type TipoPincel } from './pinceis';
import { ESTADO_INICIAL, type AreaQuadro, type DivisaoQuadro, type EstadoMotor, type Ferramenta, type OpQuadro, type Preenchimento, type QuadroHandle, type TipoForma } from './tipos';
import { Icone, type NomeIcone } from './icones';
import './quadro.css';

export type { AreaQuadro, DivisaoQuadro, OpQuadro, QuadroHandle } from './tipos';

export interface QuadroProps {
  id?: string;
  /** travado: não desenha, mas continua mostrando (e aceita zoom pra olhar) */
  disabled?: boolean;
  /** só pra ver (espectador do desenho ao vivo): sem ferramentas, só zoom/arraste; recebe operações por aplicar() */
  somenteVer?: boolean;
  /** avisado a cada mudança local */
  onMudou?: () => void;
  /** cada operação local terminada (traço solto, forma criada, objeto movido, borracha, apagar, colar, limpar...) */
  onOperacao?: (op: OpQuadro) => void;
  /** prefixo dos ids dos objetos deste jogador (ex.: o id dele na sala) */
  autor?: string;
  /**
   * Área deste jogador (frações 0..1 da folha). Com ela: nada pinta fora (traços cortados na borda), seleção/Ctrl+A só
   * pegam os próprios objetos, 'limpar' só apaga os próprios, e a vista começa enquadrando a área.
   */
  area?: AreaQuadro | null;
  /** divisões a desenhar por cima (bordas e rótulos das áreas de todos) */
  divisoes?: DivisaoQuadro[];
  /**
   * Imagem embaixo do desenho (url), pra desenhar por cima dela. Com a prop, exportar() devolve só os traços, em fundo
   * transparente; o lugar da imagem na folha é FUNDO_ESCALA (tipos.ts). null = a imagem ainda não chegou (trocar não
   * mexe nos traços). Sem a prop, quadro comum.
   */
  fundo?: string | null;
  /** a imagem do fundo não carregou de jeito nenhum (o quadro segue só com o papel) */
  aoFalharFundo?: () => void;
  ref?: Ref<QuadroHandle>;
}

const PALETA = [
  { cor: '#000000', nome: 'Preto' },
  { cor: '#555555', nome: 'Cinza-escuro' },
  { cor: '#a8a8a8', nome: 'Cinza-claro' },
  { cor: '#ffffff', nome: 'Branco' },
  { cor: '#f9d7bd', nome: 'Pele clara' },
  { cor: '#dba57a', nome: 'Pele morena' },
  { cor: '#8d5524', nome: 'Pele escura' },
  { cor: '#5b3519', nome: 'Marrom' },
  { cor: '#e53935', nome: 'Vermelho' },
  { cor: '#fb8c00', nome: 'Laranja' },
  { cor: '#fdd835', nome: 'Amarelo' },
  { cor: '#43a047', nome: 'Verde' },
  { cor: '#29b6f6', nome: 'Azul-claro' },
  { cor: '#1e5bd6', nome: 'Azul' },
  { cor: '#8e24aa', nome: 'Roxo' },
  { cor: '#f06292', nome: 'Rosa' },
] as const;

const TAMANHO_MIN = 1;
const TAMANHO_MAX = 80;
/** valor = espessura em unidades da folha (768); ponto = diâmetro da bolinha no botão */
const TAMANHOS_RAPIDOS = [
  { valor: 3, nome: 'fino', ponto: 4 },
  { valor: 8, nome: 'médio', ponto: 7 },
  { valor: 16, nome: 'grosso', ponto: 11 },
  { valor: 32, nome: 'bem grosso', ponto: 16 },
] as const;
const MAX_RECENTES = 6;
/** quanto tempo o botão Limpar espera o segundo toque */
const TEMPO_CONFIRMAR = 3000;
/** quanto tempo o recado (balde ou conta-gotas que não deu) fica na folha */
const TEMPO_RECADO = 4000;

const FERRAMENTAS: readonly { id: Ferramenta; nome: string; tecla: string; icone: NomeIcone }[] = [
  { id: 'selecao', nome: 'Seleção', tecla: 'V', icone: 'selecao' },
  { id: 'pincel', nome: 'Pincel', tecla: 'B', icone: 'pincel' },
  { id: 'borracha', nome: 'Borracha', tecla: 'E', icone: 'borracha' },
  { id: 'balde', nome: 'Balde de tinta', tecla: 'G', icone: 'balde' },
  { id: 'contagotas', nome: 'Conta-gotas (pega uma cor do desenho)', tecla: 'I', icone: 'contagotas' },
  { id: 'texto', nome: 'Texto', tecla: 'T', icone: 'texto' },
  { id: 'forma', nome: 'Formas', tecla: 'R', icone: 'retangulo' },
  { id: 'mao', nome: 'Mover a vista', tecla: 'H', icone: 'mao' },
];

const FORMAS: readonly { id: TipoForma; nome: string; tecla?: string }[] = [
  { id: 'linha', nome: 'Linha', tecla: 'L' },
  { id: 'seta', nome: 'Seta', tecla: 'A' },
  { id: 'retangulo', nome: 'Retângulo', tecla: 'R' },
  { id: 'elipse', nome: 'Elipse', tecla: 'O' },
  { id: 'triangulo', nome: 'Triângulo' },
];

const PREENCHIMENTOS: readonly { id: Preenchimento; nome: string }[] = [
  { id: 'contorno', nome: 'Só o contorno' },
  { id: 'cheia', nome: 'Cheia' },
  { id: 'ambas', nome: 'Contorno na cor 1 e miolo na cor 2' },
];

const ATALHOS: readonly { titulo: string; itens: readonly [string, string][] }[] = [
  {
    titulo: 'Ferramentas',
    itens: [
      ['V', 'Seleção'],
      ['B', 'Pincel (B de novo troca o pincel; 1–9 escolhe)'],
      ['E', 'Borracha'],
      ['G', 'Balde de tinta'],
      ['I', 'Conta-gotas'],
      ['T', 'Texto'],
      ['L · A · R · O', 'Linha, seta, retângulo, elipse'],
      ['F', 'Formas: contorno, cheia ou as duas cores'],
      ['H', 'Mover a vista'],
    ],
  },
  {
    titulo: 'Traço e cor',
    itens: [
      ['[  ]', 'Espessura menor / maior'],
      ['{  }', 'Opacidade menor / maior (Shift+[ ])'],
      ['X', 'Troca a cor 1 com a cor 2'],
      ['Shift', 'Formas: proporção certa; linhas: de 45 em 45°'],
      ['Alt', 'Formas: desenha a partir do centro'],
      ['Clique direito na paleta', 'Escolhe a cor 2'],
    ],
  },
  {
    titulo: 'Seleção',
    itens: [
      ['Ctrl+A', 'Seleciona tudo'],
      ['Shift+clique', 'Soma à seleção'],
      ['Ctrl+C · X · V', 'Copiar, recortar, colar (só dentro do quadro)'],
      ['Ctrl+D', 'Duplicar'],
      ['Delete', 'Apagar'],
      ['Setas', 'Mover 1 ponto (Shift: 10)'],
      ['Shift+H · Shift+V', 'Espelhar na horizontal / vertical'],
      ['Ctrl+]  Ctrl+[', 'Trazer pra frente / mandar pra trás'],
      ['Esc', 'Soltar a seleção'],
    ],
  },
  {
    titulo: 'Vista e histórico',
    itens: [
      ['+  −  0', 'Aproximar, afastar, ajustar'],
      ['Ctrl+roda', 'Zoom no ponteiro (roda sozinha passeia quando ampliado)'],
      ['Espaço+arrastar', 'Mover a vista (ou botão do meio, ou dois dedos)'],
      ['Ctrl+Z', 'Desfazer'],
      ['Ctrl+Y · Ctrl+Shift+Z', 'Refazer'],
      ['?', 'Esta lista'],
    ],
  },
];

type Popover = 'cor' | 'cor2' | 'pinceis' | 'atalhos' | null;

/** Quadro com o ponteiro em cima (os atalhos valem pra ele; sem nenhum, vale o que tem o foco). */
let quadroSobPonteiro: object | null = null;

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const passoTamanho = (t: number, dir: 1 | -1) => limitar(dir > 0 ? Math.max(t + 1, Math.round(t * 1.25)) : Math.min(t - 1, Math.round(t / 1.25)), TAMANHO_MIN, TAMANHO_MAX);

function campoDeTexto(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo.isContentEditable) return true;
  return !!alvo.closest('textarea, select, input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])');
}

/** Junta as operações que chegaram antes do quadro carregar num desenho só, como 'add' (pro serializar). */
function resumirPendentes(ops: OpQuadro[], autor: string): OpQuadro[] {
  const mapa = new Map<string, OpQuadro>();
  for (const op of ops) {
    if (!op) continue;
    if (op.t === 'add' || op.t === 'mod') mapa.set(op.id, { t: 'add', id: op.id, obj: op.obj });
    else if (op.t === 'del') for (const id of op.ids ?? []) mapa.delete(id);
    else if (op.t === 'limpar') for (const id of [...mapa.keys()]) if (!id.startsWith(autor + ':')) mapa.delete(id);
  }
  return [...mapa.values()];
}

/** Amostra do pincel desenhada com a mesma função dos traços de verdade. */
function PreviaPincel({ tipo, cor, largura, altura }: { tipo: TipoPincel; cor: string; largura: number; altura: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const d = window.devicePixelRatio || 1;
    c.width = Math.round(largura * d);
    c.height = Math.round(altura * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, largura, altura);
    const tamanho = Math.max(2.5, altura * (tipo === 'spray' ? 0.13 : tipo === 'marcatexto' || tipo === 'marcador' ? 0.2 : 0.17));
    desenharTraco(ctx, { pincel: tipo, cor: quaseBranca(cor) ? '#000000' : cor, tamanho, semente: 7, pressao: false, pontos: pontosDeAmostra(largura, altura) });
  }, [tipo, cor, largura, altura]);
  return <canvas ref={ref} className="qd-previa" style={{ width: largura, height: altura }} aria-hidden="true" />;
}

interface PropsBotao {
  nome: string;
  icone: NomeIcone;
  onClick: () => void;
  desligado?: boolean;
  pressionado?: boolean;
  classe?: string;
  tecla?: string;
}

/** Botão só de ícone (o nome vai no aria-label e, com o atalho, no title). */
function Botao({ nome, icone, onClick, desligado, pressionado, classe, tecla }: PropsBotao) {
  return (
    <button
      type="button"
      className={'qd-bt' + (classe ? ' ' + classe : '')}
      title={tecla ? `${nome} (${tecla})` : nome}
      aria-label={nome}
      aria-pressed={pressionado}
      disabled={desligado}
      onClick={onClick}
    >
      <Icone nome={icone} />
    </button>
  );
}

export function Quadro({ id, disabled = false, somenteVer = false, onMudou, onOperacao, autor, area = null, divisoes, fundo, aoFalharFundo, ref }: QuadroProps) {
  const raizRef = useRef<HTMLDivElement>(null);
  const folhaRef = useRef<HTMLDivElement>(null);
  const telaRef = useRef<HTMLDivElement>(null);
  const motorRef = useRef<Motor | null>(null);
  const pendentes = useRef<OpQuadro[]>([]);
  const [motor, setMotor] = useState<Motor | null>(null);
  const [erro, setErro] = useState(false);
  const [token] = useState(() => ({}));
  const [autorLocal] = useState(() => 'q' + Math.random().toString(36).slice(2, 8));

  const [ferramenta, setFerramenta] = useState<Ferramenta>('pincel');
  const [pincel, setPincel] = useState<TipoPincel>('caneta');
  const [forma, setForma] = useState<TipoForma>('retangulo');
  const [preench, setPreench] = useState<Preenchimento>('contorno');
  // como veio do seletor (pode ser '#abc' enquanto digita no campo hex); corUsada é a normalizada
  const [cor, setCor] = useState('#000000');
  const [cor2, setCor2] = useState('#ffffff');
  const [tamanho, setTamanho] = useState(8);
  const [opacidade, setOpacidade] = useState(1);
  const [recentes, setRecentes] = useState<string[]>([]);
  const [estado, setEstado] = useState<EstadoMotor>(ESTADO_INICIAL);
  const [confirmando, setConfirmando] = useState(false);
  const [popover, setPopover] = useState<Popover>(null);
  const [recado, setRecado] = useState<{ texto: string } | null>(null);
  /** ferramenta de pintar pra onde volta depois do conta-gotas ou de escolher uma cor com a borracha */
  const voltarPara = useRef<Ferramenta>('pincel');

  const corUsada = normalizarCor(cor) ?? '#000000';
  const cor2Usada = normalizarCor(cor2) ?? '#ffffff';
  const autorEfetivo = autor || autorLocal;

  // o que os callbacks do motor (criados uma vez) precisam ler sempre atualizado (atualizado depois de travar: ver abaixo)
  const vivo = useRef({ onMudou, onOperacao, ferramenta, corUsada, autor: autorEfetivo, area, divisoes, somenteVer, fundo, aoFalharFundo });

  const lembrarCor = (c: string) => {
    if (PALETA.some(p => p.cor === c)) return;
    setRecentes(r => [c, ...r.filter(x => x !== c)].slice(0, MAX_RECENTES));
  };
  const lembrarRef = useRef(lembrarCor);
  useEffect(() => {
    lembrarRef.current = lembrarCor;
  });

  // carrega o motor (e o Fabric) uma vez; o canvas do Fabric vive dentro de .qd-tela, fora do controle do React
  useEffect(() => {
    const host = telaRef.current, folha = folhaRef.current;
    if (!host || !folha) return;
    let ativo = true;
    let m: Motor | null = null;
    let obs: ResizeObserver | null = null;
    import('./motor').then(
      ({ Motor: ClasseMotor }) => {
        if (!ativo) return;
        const v = vivo.current;
        m = new ClasseMotor(host, folha.clientWidth || 300, {
          autor: v.autor,
          area: v.area ?? null,
          divisoes: v.divisoes ?? [],
          somenteVer: v.somenteVer,
          fundo: v.fundo,
          aoMudar: () => {
            const f = vivo.current.ferramenta;
            if (f === 'pincel' || f === 'balde' || f === 'forma' || f === 'texto') lembrarRef.current(vivo.current.corUsada);
            vivo.current.onMudou?.();
          },
          aoOperar: op => vivo.current.onOperacao?.(op),
          aoEstado: setEstado,
          aoPegarCor: (c, fim) => {
            if (c) setCor(c);
            if (c && fim) lembrarRef.current(c);
            if (fim) setFerramenta(voltarPara.current);
          },
          aoFerramenta: setFerramenta,
          aoFalharFundo: () => vivo.current.aoFalharFundo?.(),
          aoAvisar: texto => setRecado({ texto }),
        });
        motorRef.current = m;
        obs = new ResizeObserver(() => m?.redimensionar(folha.clientWidth));
        obs.observe(folha);
        if (pendentes.current.length) {
          m.aplicar(pendentes.current);
          pendentes.current = [];
        }
        setMotor(m);
      },
      () => {
        if (ativo) setErro(true);
      },
    );
    return () => {
      ativo = false;
      obs?.disconnect();
      m?.destruir();
      motorRef.current = null;
    };
  }, []);

  useEffect(() => {
    motor?.definirAutor(autorEfetivo);
  }, [motor, autorEfetivo]);
  useEffect(() => {
    motor?.travar(disabled);
  }, [motor, disabled]);
  useEffect(() => {
    motor?.definirSomenteVer(somenteVer);
  }, [motor, somenteVer]);
  // depois de travar: o traço que estava no meio (o tempo acabou, a vez foi revelada) termina ao travar e sai pelo
  // onOperacao de antes, que a tela tira junto com a trava
  useEffect(() => {
    vivo.current = { onMudou, onOperacao, ferramenta, corUsada, autor: autorEfetivo, area, divisoes, somenteVer, fundo, aoFalharFundo };
  });
  useEffect(() => {
    motor?.definirFerramenta(ferramenta);
  }, [motor, ferramenta]);
  useEffect(() => {
    motor?.definirPincel(pincel);
  }, [motor, pincel]);
  useEffect(() => {
    motor?.definirForma(forma);
  }, [motor, forma]);
  useEffect(() => {
    motor?.definirPreenchimento(preench);
  }, [motor, preench]);
  useEffect(() => {
    motor?.definirCores(corUsada, cor2Usada);
  }, [motor, corUsada, cor2Usada]);
  useEffect(() => {
    motor?.definirTamanho(tamanho);
  }, [motor, tamanho]);
  useEffect(() => {
    motor?.definirOpacidade(opacidade);
  }, [motor, opacidade]);
  const areaChave = JSON.stringify(area ?? null);
  useEffect(() => {
    motor?.definirArea(JSON.parse(areaChave) as AreaQuadro | null);
  }, [motor, areaChave]);
  useEffect(() => {
    motor?.definirFundo(fundo);
  }, [motor, fundo]);
  const divisoesChave = JSON.stringify(divisoes ?? []);
  useEffect(() => {
    motor?.definirDivisoes(JSON.parse(divisoesChave) as DivisaoQuadro[]);
  }, [motor, divisoesChave]);

  useImperativeHandle(
    ref,
    () => ({
      exportar: () => motorRef.current?.exportar() ?? exportarImagem(null, vivo.current.fundo !== undefined),
      vazio: () => motorRef.current?.vazio() ?? true,
      limpar: () => {
        const m = motorRef.current;
        if (m) m.limpar();
        else pendentes.current = [];
        setConfirmando(false);
        setPopover(null);
      },
      aplicar: ops => {
        if (!Array.isArray(ops) || !ops.length) return;
        const m = motorRef.current;
        if (m) m.aplicar(ops);
        else pendentes.current.push(...ops);
      },
      serializar: () => motorRef.current?.serializar() ?? resumirPendentes(pendentes.current, vivo.current.autor),
    }),
    [],
  );

  // travou: o seletor de cor, os menus e o "Limpar?" fecham (ajuste no render, como a doc do React recomenda)
  const [travadoAntes, setTravadoAntes] = useState(disabled || somenteVer);
  if (travadoAntes !== (disabled || somenteVer)) {
    setTravadoAntes(disabled || somenteVer);
    if (disabled || somenteVer) {
      setPopover(p => (p === 'atalhos' ? p : null));
      setConfirmando(false);
    }
  }

  // o "Limpar?" desarma sozinho se não vier o segundo toque
  useEffect(() => {
    if (!confirmando) return;
    const t = setTimeout(() => setConfirmando(false), TEMPO_CONFIRMAR);
    return () => clearTimeout(t);
  }, [confirmando]);

  useEffect(() => {
    if (!recado) return;
    const t = setTimeout(() => setRecado(null), TEMPO_RECADO);
    return () => clearTimeout(t);
  }, [recado]);

  // menus: fecham ao tocar fora ou com Esc
  useEffect(() => {
    if (!popover) return;
    const fora = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('.qd-ancora') && raizRef.current?.contains(e.target)) return;
      setPopover(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPopover(null);
      e.stopPropagation();
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc, true);
    };
  }, [popover]);

  const escolherFerramenta = (f: Ferramenta) => {
    if (f === 'pincel' || f === 'balde' || f === 'forma' || f === 'texto') voltarPara.current = f;
    setFerramenta(f);
    setConfirmando(false);
  };
  const escolherForma = (f: TipoForma) => {
    setForma(f);
    escolherFerramenta('forma');
  };
  const escolherCor = (c: string, qual: 1 | 2 = 1) => {
    if (!normalizarCor(c)) return;
    if (qual === 2) {
      setCor2(c);
      return;
    }
    setCor(c);
    if (ferramenta === 'borracha' || ferramenta === 'contagotas' || ferramenta === 'mao') setFerramenta(voltarPara.current);
  };
  const trocarCores = () => {
    setCor(cor2Usada);
    setCor2(corUsada);
  };

  // atalhos de teclado: só com o quadro ativo (ponteiro em cima ou foco dentro) e nunca digitando num campo
  const aoTeclar = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    aoTeclar.current = (e: KeyboardEvent) => {
      const raiz = raizRef.current;
      if (!raiz || e.defaultPrevented) return;
      const ativo = quadroSobPonteiro === token || (quadroSobPonteiro === null && raiz.contains(document.activeElement));
      if (!ativo || campoDeTexto(e.target)) return;
      const m = motorRef.current;
      const k = e.key;
      const mod = e.ctrlKey || e.metaKey;
      const pode = !!m && !disabled && !somenteVer;
      const naBarra = e.target instanceof HTMLInputElement && e.target.type === 'range';
      if (naBarra && /^(Arrow|Page|Home|End)/.test(k)) return;
      const feito = () => e.preventDefault();
      if (k === 'Escape') {
        if (pode && estado.selecao) {
          m.soltarSelecao();
          feito();
        }
        return;
      }
      if (k === ' ') {
        if (!e.repeat) m?.definirEspaco(true);
        feito();
        return;
      }
      if (mod && !e.altKey) {
        if (!pode) return;
        const c = k.toLowerCase();
        if (c === 'z' && !e.shiftKey) m.desfazer();
        else if (c === 'y' || (c === 'z' && e.shiftKey)) m.refazer();
        else if (c === 'c') {
          if (!m.copiar()) return;
        } else if (c === 'x') {
          if (!m.recortar()) return;
        } else if (c === 'v') m.colar();
        else if (c === 'd') m.duplicar();
        else if (c === 'a') m.selecionarTudo();
        else if (k === ']' || e.code === 'BracketRight') m.ordenar('frente');
        else if (k === '[' || e.code === 'BracketLeft') m.ordenar('tras');
        else return;
        feito();
        return;
      }
      if (e.altKey) return;
      if (k === '+' || k === '=') {
        m?.zoomPasso(1);
        feito();
        return;
      }
      if (k === '-' || k === '_') {
        m?.zoomPasso(-1);
        feito();
        return;
      }
      if (k === '0') {
        m?.ajustar();
        feito();
        return;
      }
      if (k === '?') {
        setPopover(p => (p === 'atalhos' ? null : 'atalhos'));
        feito();
        return;
      }
      if (!pode) return;
      const passo = e.shiftKey ? 10 : 1;
      const setas: Record<string, [number, number]> = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] };
      const seta = setas[k];
      if (seta) {
        if (m.mover(seta[0], seta[1])) feito();
        return;
      }
      if (k === 'Delete' || k === 'Backspace') {
        if (estado.selecao) {
          m.apagarSelecao();
          feito();
        }
        return;
      }
      if (k === '[' || k === ']') {
        setTamanho(t => passoTamanho(t, k === ']' ? 1 : -1));
        feito();
        return;
      }
      if (k === '{' || k === '}') {
        setOpacidade(o => Math.round(limitar(o + (k === '}' ? 0.1 : -0.1), 0.05, 1) * 100) / 100);
        feito();
        return;
      }
      if (/^[1-9]$/.test(k) && ferramenta === 'pincel') {
        const p = PINCEIS[Number(k) - 1];
        if (p) setPincel(p.id);
        feito();
        return;
      }
      const letra = k.toLowerCase();
      if (e.shiftKey && (letra === 'h' || letra === 'v') && estado.selecao) {
        m.espelhar(letra);
        feito();
        return;
      }
      const formaDaLetra = FORMAS.find(f => f.tecla?.toLowerCase() === letra);
      if (formaDaLetra) {
        escolherForma(formaDaLetra.id);
        feito();
        return;
      }
      const porLetra: Record<string, Ferramenta> = { v: 'selecao', e: 'borracha', g: 'balde', i: 'contagotas', t: 'texto', h: 'mao' };
      if (letra === 'b') {
        if (ferramenta === 'pincel') {
          const i = PINCEIS.findIndex(p => p.id === pincel);
          setPincel(PINCEIS[(i + (e.shiftKey ? PINCEIS.length - 1 : 1)) % PINCEIS.length]!.id);
        } else escolherFerramenta('pincel');
      } else if (letra === 'x') trocarCores();
      else if (letra === 'f') setPreench(p => PREENCHIMENTOS[(PREENCHIMENTOS.findIndex(x => x.id === p) + 1) % PREENCHIMENTOS.length]!.id);
      else if (porLetra[letra]) escolherFerramenta(porLetra[letra]);
      else return;
      feito();
    };
  });
  useEffect(() => {
    const baixo = (e: KeyboardEvent) => aoTeclar.current(e);
    const cima = (e: KeyboardEvent) => {
      if (e.key === ' ') motorRef.current?.definirEspaco(false);
    };
    const saiu = () => motorRef.current?.definirEspaco(false);
    window.addEventListener('keydown', baixo);
    window.addEventListener('keyup', cima);
    window.addEventListener('blur', saiu);
    return () => {
      window.removeEventListener('keydown', baixo);
      window.removeEventListener('keyup', cima);
      window.removeEventListener('blur', saiu);
      if (quadroSobPonteiro === token) quadroSobPonteiro = null;
    };
  }, [token]);

  const aoLimpar = () => {
    if (!confirmando) {
      setConfirmando(true);
      return;
    }
    setConfirmando(false);
    motor?.limparTudo();
  };

  const travado = disabled || !motor;
  const confirmar = confirmando && estado.temAlgo && !travado;
  const usaEspessura = ferramenta === 'pincel' || ferramenta === 'borracha' || ferramenta === 'forma' || ferramenta === 'texto';
  const usaOpacidade = ferramenta === 'pincel' || ferramenta === 'balde' || ferramenta === 'forma' || ferramenta === 'texto' || ferramenta === 'selecao';
  const formaLivre = forma === 'linha' || forma === 'seta';
  const infoPincel = PINCEIS.find(p => p.id === pincel) ?? PINCEIS[0]!;
  const infoPreench = PREENCHIMENTOS.find(p => p.id === preench) ?? PREENCHIMENTOS[0]!;
  const temSel = estado.selecao > 0 && !travado;
  const iconeForma: NomeIcone = forma;
  const zoomPct = Math.round(estado.zoom * 100);

  const amostra = (c: string, nome: string, rotulo: string) => (
    <button
      key={c}
      type="button"
      className="qd-amostra"
      style={{ '--a': c } as CSSProperties}
      title={`${nome} (clique direito: cor 2)`}
      aria-label={rotulo}
      aria-pressed={corUsada === c}
      disabled={travado}
      onClick={() => escolherCor(c)}
      onContextMenu={e => {
        e.preventDefault();
        if (!travado) escolherCor(c, 2);
      }}
    />
  );

  const seletorDeCor = (qual: 1 | 2) => {
    const valor = qual === 1 ? cor : cor2;
    const usada = qual === 1 ? corUsada : cor2Usada;
    return (
      <div className="qd-pop qd-pop-cor" role="dialog" aria-label={qual === 1 ? 'Escolher a cor 1' : 'Escolher a cor 2'}>
        <HexColorPicker color={valor} onChange={c => escolherCor(c, qual)} />
        <div className="qd-pop-linha">
          <span className="qd-pop-amostra" style={{ background: usada }} aria-hidden="true" />
          <HexColorInput className="qd-hex" color={valor} onChange={c => escolherCor(c, qual)} prefixed aria-label="Cor em hexadecimal" />
          <button
            type="button"
            className="btn mini"
            onClick={() => {
              lembrarCor(usada);
              setPopover(null);
            }}
          >
            Pronto
          </button>
        </div>
      </div>
    );
  };

  const folha = (
    <div className="qd-folha" ref={folhaRef}>
      <div className="qd-tela" ref={telaRef} role="img" aria-label={somenteVer ? 'Desenho (só olhando)' : disabled ? 'Desenho (travado)' : 'Folha de desenho'} />
      {!motor && <div className="qd-carregando" role="status">{erro ? 'Não deu pra carregar o quadro. Recarregue a página.' : 'carregando o quadro…'}</div>}
      {recado && <div className="qd-recado" role="status">{recado.texto}</div>}
      <div className="qd-vista" role="toolbar" aria-label="Zoom">
        <Botao nome="Afastar" icone="menos" onClick={() => motor?.zoomPasso(-1)} desligado={!motor || estado.zoom <= 0.2501} tecla="−" />
        <button type="button" className="qd-bt qd-zoom" title="Ajustar à tela (0)" aria-label={`Zoom ${zoomPct}%: ajustar à tela`} disabled={!motor} onClick={() => motor?.ajustar()}>
          {zoomPct}%
        </button>
        <Botao nome="Aproximar" icone="mais" onClick={() => motor?.zoomPasso(1)} desligado={!motor || estado.zoom >= 7.999} tecla="+" />
        {!somenteVer && <Botao nome="Atalhos do teclado" icone="atalhos" onClick={() => setPopover(p => (p === 'atalhos' ? null : 'atalhos'))} pressionado={popover === 'atalhos'} tecla="?" classe="qd-ancora qd-so-largo" />}
      </div>
      {popover === 'atalhos' && (
        <div className="qd-atalhos qd-ancora" role="dialog" aria-label="Atalhos do teclado">
          <div className="qd-atalhos-topo">
            <b>Atalhos</b>
            <span className="mute">valem com o ponteiro em cima do quadro</span>
            <Botao nome="Fechar" icone="fechar" onClick={() => setPopover(null)} />
          </div>
          <div className="qd-atalhos-grade">
            {ATALHOS.map(g => (
              <section key={g.titulo}>
                <h4>{g.titulo}</h4>
                <dl>
                  {g.itens.map(([t, d]) => (
                    <div key={t}>
                      <dt>
                        <kbd>{t}</kbd>
                      </dt>
                      <dd>{d}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const aoEntrar = () => {
    quadroSobPonteiro = token;
  };
  const aoSair = () => {
    if (quadroSobPonteiro === token) quadroSobPonteiro = null;
  };
  // um return só, com a folha sempre na mesma posição: se `somenteVer` mudar no meio do jogo, o React não pode trocar
  // o <div> da folha (o canvas do Fabric mora dentro dele) por outra coisa
  return (
    <div
      className={'quadro' + (somenteVer ? ' so-ver' : '')}
      id={id}
      ref={raizRef}
      data-travado={disabled || undefined}
      data-pronto={motor ? '' : undefined}
      data-ferramenta={somenteVer ? undefined : ferramenta}
      style={{ '--qd-cor': corUsada, '--qd-cor2': cor2Usada } as CSSProperties}
      onPointerEnter={aoEntrar}
      onPointerLeave={aoSair}
    >
      {!somenteVer && (
        <div className="qd-barras">
          <div className="qd-grupo qd-ferr" role="toolbar" aria-label="Ferramentas">
            {FERRAMENTAS.map(f =>
              <Botao key={f.id} nome={f.nome} icone={f.id === 'forma' ? iconeForma : f.icone} onClick={() => escolherFerramenta(f.id)} pressionado={ferramenta === f.id} desligado={travado} tecla={f.tecla} />,
            )}
          </div>
          <div className="qd-cores-atual">
            <span className="qd-ancora">
              <button
                type="button"
                className="qd-atual qd-atual-2"
                title="Cor 2 (contorno+miolo das formas; X troca)"
                aria-label={`Cor 2 ${cor2Usada.toUpperCase()}: escolher outra cor`}
                aria-haspopup="dialog"
                aria-expanded={popover === 'cor2'}
                disabled={travado}
                onClick={() => setPopover(p => (p === 'cor2' ? null : 'cor2'))}
              >
                <span style={{ background: cor2Usada }} />
              </button>
              {popover === 'cor2' && !travado && seletorDeCor(2)}
            </span>
            <span className="qd-ancora">
              <button
                type="button"
                className="qd-atual"
                title="Cor atual: toque pra escolher qualquer cor"
                aria-label={`Cor atual ${corUsada.toUpperCase()}: escolher outra cor`}
                aria-haspopup="dialog"
                aria-expanded={popover === 'cor'}
                disabled={travado}
                onClick={() => setPopover(p => (p === 'cor' ? null : 'cor'))}
              >
                <span style={{ background: corUsada }} />
              </button>
              {popover === 'cor' && !travado && seletorDeCor(1)}
            </span>
            <Botao nome="Trocar a cor 1 com a cor 2" icone="trocar" onClick={trocarCores} desligado={travado} tecla="X" classe="qd-bt-p" />
          </div>
          <div className="qd-grupo qd-hist" role="toolbar" aria-label="Desfazer e limpar">
            <Botao nome="Desfazer" icone="desfazer" onClick={() => motor?.desfazer()} desligado={travado || !estado.desfazer} tecla="Ctrl+Z" />
            <Botao nome="Refazer" icone="refazer" onClick={() => motor?.refazer()} desligado={travado || !estado.refazer} tecla="Ctrl+Y" />
            <button
              type="button"
              className={'qd-bt qd-limpar' + (confirmar ? ' armado' : '')}
              title={confirmar ? 'Toque de novo pra apagar o desenho todo' : 'Limpar tudo'}
              aria-label={confirmar ? 'Confirmar: apagar o desenho todo' : 'Limpar tudo'}
              disabled={travado || !estado.temAlgo}
              onClick={aoLimpar}
            >
              <Icone nome="limpar" />
              {confirmar && (
                <span className="qd-dica" aria-hidden="true">
                  Aperte de novo pra limpar
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {!somenteVer && (
        <div className="qd-opcoes">
          {ferramenta === 'pincel' && (
            <span className="qd-ancora">
              <button
                type="button"
                className="qd-chip"
                title={`${infoPincel.nome}: ${infoPincel.dica}. Trocar de pincel (B)`}
                aria-label={`Pincel: ${infoPincel.nome}. Trocar de pincel`}
                aria-haspopup="dialog"
                aria-expanded={popover === 'pinceis'}
                disabled={travado}
                onClick={() => setPopover(p => (p === 'pinceis' ? null : 'pinceis'))}
              >
                <PreviaPincel tipo={pincel} cor={corUsada} largura={46} altura={24} />
                <span className="qd-chip-nome">{infoPincel.nome}</span>
                <Icone nome="seta_baixo" />
              </button>
              {popover === 'pinceis' && !travado && (
                <div className="qd-pop qd-pop-pinceis" role="dialog" aria-label="Pincéis">
                  {PINCEIS.map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      className="qd-pincel"
                      title={`${p.dica} (${i + 1})`}
                      aria-label={p.nome}
                      aria-pressed={pincel === p.id}
                      onClick={() => {
                        setPincel(p.id);
                        setPopover(null);
                      }}
                    >
                      <PreviaPincel tipo={p.id} cor={corUsada} largura={88} altura={30} />
                      <span>{p.nome}</span>
                    </button>
                  ))}
                </div>
              )}
            </span>
          )}

          {ferramenta === 'forma' && (
            <div className="qd-grupo" role="toolbar" aria-label="Formas">
              {FORMAS.map(f => <Botao key={f.id} nome={f.nome} icone={f.id} onClick={() => setForma(f.id)} pressionado={forma === f.id} desligado={travado} tecla={f.tecla} />)}
              <span className="qd-sep" aria-hidden="true" />
              <Botao
                nome={`Preenchimento: ${infoPreench.nome.toLowerCase()} (toque pra trocar)`}
                icone={preench}
                onClick={() => setPreench(PREENCHIMENTOS[(PREENCHIMENTOS.indexOf(infoPreench) + 1) % PREENCHIMENTOS.length]!.id)}
                desligado={travado || formaLivre}
                tecla="F"
              />
            </div>
          )}

          {ferramenta === 'selecao' && (
            <div className="qd-grupo qd-sel" role="toolbar" aria-label="Seleção">
              <Botao nome="Copiar" icone="copiar" onClick={() => motor?.copiar()} desligado={!temSel} tecla="Ctrl+C" />
              <Botao nome="Recortar" icone="recortar" onClick={() => motor?.recortar()} desligado={!temSel} tecla="Ctrl+X" />
              <Botao nome="Colar" icone="colar" onClick={() => motor?.colar()} desligado={travado || !estado.copia} tecla="Ctrl+V" />
              <Botao nome="Duplicar" icone="duplicar" onClick={() => motor?.duplicar()} desligado={!temSel} tecla="Ctrl+D" />
              <span className="qd-sep" aria-hidden="true" />
              <Botao nome="Espelhar na horizontal" icone="espelharH" onClick={() => motor?.espelhar('h')} desligado={!temSel} tecla="Shift+H" />
              <Botao nome="Espelhar na vertical" icone="espelharV" onClick={() => motor?.espelhar('v')} desligado={!temSel} tecla="Shift+V" />
              <Botao nome="Trazer pra frente" icone="frente" onClick={() => motor?.ordenar('frente')} desligado={!temSel} tecla="Ctrl+]" />
              <Botao nome="Mandar pra trás" icone="tras" onClick={() => motor?.ordenar('tras')} desligado={!temSel} tecla="Ctrl+[" />
              <Botao nome="Apagar a seleção" icone="apagar" onClick={() => motor?.apagarSelecao()} desligado={!temSel} tecla="Delete" />
            </div>
          )}

          {ferramenta === 'mao' && <span className="qd-aviso mute">Arraste pra mover a vista. Ctrl+roda ou dois dedos dão zoom.</span>}
          {ferramenta === 'contagotas' && <span className="qd-aviso mute">Toque no desenho pra pegar a cor.</span>}

          {usaEspessura && (
            <div className="qd-grupo qd-espessura" role="group" aria-label={ferramenta === 'texto' ? 'Tamanho do texto' : 'Espessura'}>
              <span className="qd-ic" title={ferramenta === 'texto' ? 'Tamanho do texto ([ e ])' : 'Espessura ([ e ])'}>
                <Icone nome={ferramenta === 'texto' ? 'texto' : 'espessura'} />
              </span>
              <input
                type="range"
                className="qd-faixa"
                min={TAMANHO_MIN}
                max={TAMANHO_MAX}
                value={tamanho}
                disabled={travado}
                aria-label={ferramenta === 'texto' ? 'Tamanho do texto' : 'Espessura'}
                onChange={e => setTamanho(Number(e.target.value))}
              />
              <span className="qd-valor" aria-hidden="true">
                {tamanho}
              </span>
              <span className="qd-rapidos" hidden={ferramenta === 'forma'}>
                {TAMANHOS_RAPIDOS.map(t => (
                  <button
                    key={t.valor}
                    type="button"
                    className="qd-bt qd-bt-p"
                    title={`Espessura: ${t.nome} (${t.valor})`}
                    aria-label={`Espessura ${t.nome}`}
                    aria-pressed={tamanho === t.valor}
                    disabled={travado}
                    onClick={() => setTamanho(t.valor)}
                  >
                    <span className="qd-ponto" style={{ width: t.ponto, height: t.ponto }} />
                  </button>
                ))}
              </span>
            </div>
          )}

          {usaOpacidade && (
            <div className="qd-grupo qd-opac" role="group" aria-label="Opacidade">
              <span className="qd-ic" title="Opacidade (Shift+[ e Shift+])">
                <Icone nome="opacidade" />
              </span>
              <input
                type="range"
                className="qd-faixa"
                min={5}
                max={100}
                step={5}
                value={Math.round(opacidade * 100)}
                disabled={travado}
                aria-label="Opacidade"
                aria-valuetext={`${Math.round(opacidade * 100)}%`}
                onChange={e => setOpacidade(Number(e.target.value) / 100)}
              />
              <span className="qd-valor" aria-hidden="true">
                {Math.round(opacidade * 100)}%
              </span>
            </div>
          )}

        </div>
      )}

      {folha}

      {!somenteVer && (
        <div className="qd-cores">
          <div className="qd-paleta" role="group" aria-label="Paleta de cores">
            {PALETA.map(p => amostra(p.cor, p.nome, `Cor ${p.nome.toLowerCase()}`))}
          </div>
          {recentes.length > 0 && (
            <div className="qd-paleta qd-recentes" role="group" aria-label="Cores recentes">
              <span className="qd-rot">Recentes</span>
              {recentes.map(c => amostra(c, c.toUpperCase(), `Cor recente ${c.toUpperCase()}`))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
