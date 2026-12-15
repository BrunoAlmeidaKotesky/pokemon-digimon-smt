// Quadro de desenho: folha branca quadrada com pincel (perfect-freehand), borracha, balde, conta-gotas, espessuras,
// cores (paleta, seletor do react-colorful e recentes), desfazer/refazer e limpar. A lógica sem React fica em pincel.ts.
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as EventoPonteiro,
  type ReactNode,
  type Ref,
} from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';
import { LADO, PAPEL, Pintura, desenharTraco, exportarImagem, normalizarCor, type Traco } from './pincel';
import './quadro.css';

export interface QuadroHandle {
  /** imagem do desenho atual: data URL image/webp (512×512, fundo branco), no máximo ~300 KB (baixa a qualidade até
   *  caber; se o navegador não fizer webp, image/png ou jpeg) */
  exportar(): string;
  /** true se nada foi desenhado ainda (ou foi tudo apagado/desfeito) */
  vazio(): boolean;
  /** apaga tudo e zera o histórico (nova rodada) */
  limpar(): void;
}

export interface QuadroProps {
  id?: string;
  /** travado: não desenha (tempo acabou, já votando...) mas continua mostrando o desenho */
  disabled?: boolean;
  /** avisado a cada mudança no desenho (pra quem quiser saber se está vazio) */
  onMudou?: () => void;
  ref?: Ref<QuadroHandle>;
}

type Ferramenta = 'pincel' | 'borracha' | 'balde' | 'contagotas';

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

/** valor = diâmetro em pixels internos da folha (768); ponto = diâmetro da bolinha de prévia no botão */
const TAMANHOS = [
  { valor: 4, nome: 'Bem fino', ponto: 4 },
  { valor: 8, nome: 'Fino', ponto: 7 },
  { valor: 16, nome: 'Médio', ponto: 11 },
  { valor: 30, nome: 'Grosso', ponto: 16 },
  { valor: 56, nome: 'Bem grosso', ponto: 22 },
] as const;

/** cores fora da paleta que ficam guardadas pra reusar */
const MAX_RECENTES = 6;
/** quanto tempo o botão Limpar espera o segundo toque */
const TEMPO_CONFIRMAR = 3000;

/** um dedo/mouse/caneta apertado na folha: um traço (pincel/borracha) ou o conta-gotas (traco null) */
interface Gesto {
  id: number;
  rect: DOMRect;
  traco: Traco | null;
}
/** círculo do tamanho do pincel que segue o mouse/caneta */
interface Mira {
  x: number;
  y: number;
  diametro: number;
  /** pixels internos por pixel de tela, pra linha da mira ter sempre a mesma grossura na tela */
  escala: number;
}

function posicao(e: { clientX: number; clientY: number }, r: DOMRect): [number, number] {
  return [((e.clientX - r.left) / r.width) * LADO, ((e.clientY - r.top) / r.height) * LADO];
}

function desenharMira(ctx: CanvasRenderingContext2D, m: Mira): void {
  ctx.beginPath();
  ctx.arc(m.x, m.y, Math.max(m.diametro / 2, 2 * m.escala), 0, Math.PI * 2);
  ctx.lineWidth = 3 * m.escala;
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.stroke();
  ctx.lineWidth = 1.25 * m.escala;
  ctx.strokeStyle = 'rgba(0,0,0,.7)';
  ctx.stroke();
}

function Icone({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const FERRAMENTAS: readonly { id: Ferramenta; nome: string; icone: ReactNode }[] = [
  {
    id: 'pincel',
    nome: 'Pincel',
    icone: (
      <Icone>
        <path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08" />
        <path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z" fill="var(--qd-cor)" />
      </Icone>
    ),
  },
  {
    id: 'borracha',
    nome: 'Borracha',
    icone: (
      <Icone>
        <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
        <path d="M22 21H7" />
        <path d="m5 11 9 9" />
      </Icone>
    ),
  },
  {
    id: 'balde',
    nome: 'Balde de tinta',
    icone: (
      <Icone>
        <path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" />
        <path d="m5 2 5 5" />
        <path d="M2 13h15" />
        <path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z" fill="var(--qd-cor)" />
      </Icone>
    ),
  },
  {
    id: 'contagotas',
    nome: 'Conta-gotas (pega uma cor do desenho)',
    icone: (
      <Icone>
        <path d="m2 22 1-1h3l9-9" />
        <path d="M3 21v-3l9-9" />
        <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
      </Icone>
    ),
  },
];

/** Área de desenho: canvas quadrado 768×768 escalado por CSS, com ferramentas em cima e cores embaixo. */
export function Quadro({ id, disabled = false, onMudou, ref }: QuadroProps) {
  const [ferramenta, setFerramenta] = useState<Ferramenta>('pincel');
  // como veio do seletor (pode ser '#abc' enquanto digita no campo hex); corUsada é a normalizada
  const [cor, setCor] = useState('#000000');
  const [tamanho, setTamanho] = useState<number>(TAMANHOS[1].valor);
  const [recentes, setRecentes] = useState<string[]>([]);
  const [estado, setEstado] = useState({ desfazer: false, refazer: false, limpar: false });
  const [confirmando, setConfirmando] = useState(false);
  const [seletorAberto, setSeletorAberto] = useState(false);

  const baseRef = useRef<HTMLCanvasElement>(null);
  const vivoRef = useRef<HTMLCanvasElement>(null);
  const corRef = useRef<HTMLSpanElement>(null);
  const botaoCorRef = useRef<HTMLButtonElement>(null);
  const pinturaRef = useRef<Pintura | null>(null);
  const gestoRef = useRef<Gesto | null>(null);
  const miraRef = useRef<Mira | null>(null);
  const quadroRef = useRef(0);
  /** ferramenta de pintar pra onde volta depois do conta-gotas ou de escolher uma cor com a borracha */
  const voltarPara = useRef<'pincel' | 'balde'>('pincel');
  const onMudouRef = useRef(onMudou);
  useEffect(() => {
    onMudouRef.current = onMudou;
  });

  const corUsada = normalizarCor(cor) ?? '#000000';

  const pintura = useCallback((): Pintura | null => {
    if (!pinturaRef.current) {
      const ctx = baseRef.current?.getContext('2d', { alpha: false, willReadFrequently: true });
      if (ctx) pinturaRef.current = new Pintura(ctx);
    }
    return pinturaRef.current;
  }, []);
  // pinta o papel antes do primeiro quadro (sem alpha o canvas começa preto)
  useLayoutEffect(() => {
    pintura();
  }, [pintura]);

  const sincronizar = useCallback(() => {
    const p = pinturaRef.current;
    if (p) setEstado({ desfazer: p.podeDesfazer, refazer: p.podeRefazer, limpar: p.temAlgo });
    onMudouRef.current?.();
  }, []);

  // camada de cima: o traço em andamento e a mira, redesenhados no máximo uma vez por quadro
  const desenharVivo = useCallback(() => {
    quadroRef.current = 0;
    const ctx = vivoRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, LADO, LADO);
    const traco = gestoRef.current?.traco;
    if (traco) desenharTraco(ctx, traco, false);
    if (miraRef.current) desenharMira(ctx, miraRef.current);
  }, []);
  const agendar = useCallback(() => {
    if (!quadroRef.current) quadroRef.current = requestAnimationFrame(desenharVivo);
  }, [desenharVivo]);
  useEffect(() => {
    const quadro = quadroRef;
    return () => {
      cancelAnimationFrame(quadro.current);
      quadro.current = 0;
    };
  }, []);

  const lembrarCor = useCallback((c: string) => {
    if (PALETA.some(p => p.cor === c)) return;
    setRecentes(r => [c, ...r.filter(x => x !== c)].slice(0, MAX_RECENTES));
  }, []);

  /** Termina o gesto em andamento: o traço vai pra folha (entra no histórico); o conta-gotas volta pra ferramenta. */
  const finalizarGesto = useCallback(() => {
    const g = gestoRef.current;
    if (!g) return;
    gestoRef.current = null;
    if (g.traco) {
      if (pintura()?.executar(g.traco)) {
        if (!g.traco.borracha) lembrarCor(g.traco.cor);
        sincronizar();
      }
    } else setFerramenta(voltarPara.current);
    agendar();
  }, [pintura, lembrarCor, sincronizar, agendar]);

  const desfazer = useCallback(() => {
    if (!gestoRef.current && pinturaRef.current?.desfazer()) sincronizar();
  }, [sincronizar]);
  const refazer = useCallback(() => {
    if (!gestoRef.current && pinturaRef.current?.refazer()) sincronizar();
  }, [sincronizar]);

  useImperativeHandle(
    ref,
    () => ({
      exportar() {
        finalizarGesto();
        pintura();
        return exportarImagem(baseRef.current);
      },
      vazio() {
        const t = gestoRef.current?.traco;
        if (t && !t.borracha && t.cor !== PAPEL) return false;
        return pintura()?.vazio() ?? true;
      },
      limpar() {
        gestoRef.current = null;
        pintura()?.zerar();
        setConfirmando(false);
        setSeletorAberto(false);
        agendar();
        sincronizar();
      },
    }),
    [finalizarGesto, pintura, agendar, sincronizar],
  );

  // travou: o seletor de cor e o "Limpar?" fecham (ajuste no render, como a doc do React recomenda)
  const [travadoAntes, setTravadoAntes] = useState(disabled);
  if (travadoAntes !== disabled) {
    setTravadoAntes(disabled);
    if (disabled) {
      setSeletorAberto(false);
      setConfirmando(false);
    }
  }
  // travou no meio de um traço: o que já foi riscado fica
  useEffect(() => {
    if (!disabled) return;
    finalizarGesto();
    miraRef.current = null;
    agendar();
  }, [disabled, finalizarGesto, agendar]);

  // Ctrl+Z desfaz; Ctrl+Y e Ctrl+Shift+Z refazem (Cmd no Mac). Não rouba o atalho de quem está digitando num campo.
  useEffect(() => {
    if (disabled) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey)) return;
      const alvo = e.target;
      if (alvo instanceof HTMLElement && (alvo.isContentEditable || alvo.closest('input, textarea, select'))) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) desfazer();
      else if (k === 'y' || (k === 'z' && e.shiftKey)) refazer();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [disabled, desfazer, refazer]);

  // o "Limpar?" desarma sozinho se não vier o segundo toque
  useEffect(() => {
    if (!confirmando) return;
    const t = setTimeout(() => setConfirmando(false), TEMPO_CONFIRMAR);
    return () => clearTimeout(t);
  }, [confirmando]);

  // seletor de cor: fecha ao tocar fora ou com Esc
  useEffect(() => {
    if (!seletorAberto) return;
    const fora = (e: PointerEvent) => {
      if (e.target instanceof Node && corRef.current?.contains(e.target)) return;
      setSeletorAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSeletorAberto(false);
      botaoCorRef.current?.focus();
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [seletorAberto]);

  const escolherFerramenta = (f: Ferramenta) => {
    if (f === 'pincel' || f === 'balde') voltarPara.current = f;
    setFerramenta(f);
    setConfirmando(false);
  };
  const escolherCor = (c: string) => {
    if (!normalizarCor(c)) return;
    setCor(c);
    if (ferramenta === 'borracha' || ferramenta === 'contagotas') setFerramenta(voltarPara.current);
  };
  const pegarCor = (x: number, y: number) => {
    const c = pinturaRef.current?.corEm(x, y);
    if (c) setCor(c);
  };

  const aoApertar = (e: EventoPonteiro<HTMLCanvasElement>) => {
    if (disabled || gestoRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    setConfirmando(false);
    const tela = e.currentTarget;
    const rect = tela.getBoundingClientRect();
    const [x, y] = posicao(e, rect);
    const caneta = e.pointerType === 'pen';
    // a ponta de borracha da caneta apaga com qualquer ferramenta
    const apagar = ferramenta === 'borracha' || (caneta && (e.button === 5 || (e.buttons & 32) !== 0));
    if (ferramenta === 'balde' && !apagar) {
      if (pintura()?.executar({ tipo: 'balde', cor: corUsada, x: Math.floor(x), y: Math.floor(y) })) {
        lembrarCor(corUsada);
        sincronizar();
      }
      return;
    }
    try {
      tela.setPointerCapture(e.pointerId);
    } catch {
      // o ponteiro já foi solto: segue sem captura
    }
    if (ferramenta === 'contagotas' && !apagar) {
      gestoRef.current = { id: e.pointerId, rect, traco: null };
      pegarCor(x, y);
      return;
    }
    gestoRef.current = {
      id: e.pointerId,
      rect,
      traco: {
        tipo: 'traco',
        cor: apagar ? PAPEL : corUsada,
        tamanho,
        borracha: apagar,
        pressao: caneta,
        pontos: [[x, y, caneta ? e.pressure || 0.5 : 0.5]],
      },
    };
    agendar();
  };

  const aoMover = (e: EventoPonteiro<HTMLCanvasElement>) => {
    const g = gestoRef.current;
    if (g && e.pointerId === g.id) {
      const nativo = e.nativeEvent;
      // eventos agrupados pelo navegador entre dois quadros: o traço fica bem mais liso com eles
      const juntos = typeof nativo.getCoalescedEvents === 'function' ? nativo.getCoalescedEvents() : [];
      for (const ev of juntos.length ? juntos : [nativo]) {
        const [x, y] = posicao(ev, g.rect);
        if (!g.traco) {
          pegarCor(x, y);
          continue;
        }
        const u = g.traco.pontos[g.traco.pontos.length - 1];
        if (u && Math.abs(u[0] - x) < 0.5 && Math.abs(u[1] - y) < 0.5) continue;
        g.traco.pontos.push([x, y, g.traco.pressao ? ev.pressure || 0.5 : 0.5]);
      }
    }
    if (!disabled && e.pointerType !== 'touch' && (ferramenta === 'pincel' || ferramenta === 'borracha')) {
      const rect = g?.rect ?? e.currentTarget.getBoundingClientRect();
      const [x, y] = posicao(e, rect);
      miraRef.current = { x, y, diametro: tamanho, escala: LADO / rect.width };
    } else miraRef.current = null;
    agendar();
  };

  const aoSoltar = (e: EventoPonteiro<HTMLCanvasElement>) => {
    if (gestoRef.current?.id === e.pointerId) finalizarGesto();
  };
  const aoSair = () => {
    if (gestoRef.current) return;
    miraRef.current = null;
    agendar();
  };

  const aoLimpar = () => {
    if (!confirmando) {
      setConfirmando(true);
      return;
    }
    setConfirmando(false);
    if (pintura()?.executar({ tipo: 'limpar' })) sincronizar();
  };

  const confirmar = confirmando && estado.limpar && !disabled;
  const seletorVisivel = seletorAberto && !disabled;
  const amostra = (c: string, nome: string, rotulo: string) => (
    <button
      key={c}
      type="button"
      className="qd-amostra"
      style={{ '--a': c } as CSSProperties}
      title={nome}
      aria-label={rotulo}
      aria-pressed={corUsada === c}
      disabled={disabled}
      onClick={() => escolherCor(c)}
    />
  );

  return (
    <div className="quadro" id={id} data-travado={disabled || undefined} style={{ '--qd-cor': corUsada } as CSSProperties}>
      <div className="qd-corpo">
        <div className="qd-grupo qd-ferr" role="toolbar" aria-label="Ferramentas">
          {FERRAMENTAS.map(f => (
            <button
              key={f.id}
              type="button"
              className="qd-bt"
              title={f.nome}
              aria-label={f.nome}
              aria-pressed={ferramenta === f.id}
              disabled={disabled}
              onClick={() => escolherFerramenta(f.id)}
            >
              {f.icone}
            </button>
          ))}
        </div>

        <div className="qd-grupo qd-tam" role="toolbar" aria-label="Espessura e cor">
          {TAMANHOS.map(t => (
            <button
              key={t.valor}
              type="button"
              className="qd-bt"
              title={`Espessura: ${t.nome.toLowerCase()}`}
              aria-label={`Espessura ${t.nome.toLowerCase()}`}
              aria-pressed={tamanho === t.valor}
              disabled={disabled}
              onClick={() => setTamanho(t.valor)}
            >
              <span className="qd-ponto" style={{ width: t.ponto, height: t.ponto }} />
            </button>
          ))}
          <span className="qd-sep" aria-hidden="true" />
          <span className="qd-cor" ref={corRef}>
            <button
              ref={botaoCorRef}
              type="button"
              className="qd-atual"
              title="Cor atual: toque pra escolher qualquer cor"
              aria-label={`Cor atual ${corUsada.toUpperCase()}: escolher outra cor`}
              aria-haspopup="dialog"
              aria-expanded={seletorVisivel}
              disabled={disabled}
              onClick={() => setSeletorAberto(a => !a)}
            >
              <span style={{ background: corUsada }} />
            </button>
            {seletorVisivel && (
              <div className="qd-pop" role="dialog" aria-label="Escolher cor">
                <HexColorPicker color={cor} onChange={escolherCor} />
                <div className="qd-pop-linha">
                  <span className="qd-pop-amostra" style={{ background: corUsada }} aria-hidden="true" />
                  <HexColorInput className="qd-hex" color={cor} onChange={escolherCor} prefixed aria-label="Cor em hexadecimal" />
                  <button type="button" className="btn mini" onClick={() => setSeletorAberto(false)}>
                    Pronto
                  </button>
                </div>
              </div>
            )}
          </span>
        </div>

        <div className="qd-grupo qd-acoes" role="toolbar" aria-label="Desfazer e limpar">
          <button type="button" className="qd-bt" title="Desfazer (Ctrl+Z)" aria-label="Desfazer" disabled={disabled || !estado.desfazer} onClick={desfazer}>
            <Icone>
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </Icone>
          </button>
          <button type="button" className="qd-bt" title="Refazer (Ctrl+Y)" aria-label="Refazer" disabled={disabled || !estado.refazer} onClick={refazer}>
            <Icone>
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </Icone>
          </button>
          <button
            type="button"
            className={'qd-bt qd-limpar' + (confirmar ? ' armado' : '')}
            title={confirmar ? 'Toque de novo pra apagar o desenho todo' : 'Limpar tudo'}
            aria-label={confirmar ? 'Confirmar: apagar o desenho todo' : 'Limpar tudo'}
            disabled={disabled || !estado.limpar}
            onClick={aoLimpar}
          >
            <Icone>
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
            </Icone>
            {confirmar && (
              <span className="qd-dica" aria-hidden="true">
                Aperte de novo pra limpar
              </span>
            )}
          </button>
        </div>

        <div className="qd-folha">
          <canvas ref={baseRef} className="qd-base" width={LADO} height={LADO} aria-hidden="true" />
          <canvas
            ref={vivoRef}
            className="qd-vivo"
            width={LADO}
            height={LADO}
            role="img"
            aria-label={disabled ? 'Desenho (travado)' : 'Folha de desenho'}
            data-ferramenta={ferramenta}
            onPointerDown={aoApertar}
            onPointerMove={aoMover}
            onPointerUp={aoSoltar}
            onPointerCancel={aoSoltar}
            onLostPointerCapture={aoSoltar}
            onPointerLeave={aoSair}
            onContextMenu={e => e.preventDefault()}
          />
        </div>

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
      </div>
    </div>
  );
}
