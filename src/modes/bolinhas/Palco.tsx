// Telas 3D dos modos de bolinhas. O Three.js só carrega quando uma delas aparece (import() dinâmico em cada uma).
// Por cima da cena: contagem, colocação, botões da câmera, o céu e a tela cheia.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import './palco.css';
import { CEUS, NOME_CEU, type Ceu, type Corredor, type EstadoBolinha, type PistaCfg } from '../../bolinhas/tipos';
import { useMesa } from './mesa';
import { escolherCeu, usarImagem, useMeuCeu, type MeuCeu } from './escolha-ceu';
import type { ArenaCfg } from '../../bolinhas/arena';
import type { EntradaEmpurra } from './motor-empurra';
import type { Camera, Entrada, MotorTela, Painel } from './motor-tela';

/** Tempo de corrida: 1:07,4 */
export function tempoTexto(ms: number): string {
  const d = Math.floor(ms / 100), s = Math.floor(d / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')},${d % 10}`;
}

type Extra = Pick<Entrada, 'auto' | 'pilotada'> & {
  tipo: Entrada['tipo'] | 'empurra';
  empurra?: Pick<EntradaEmpurra, 'eu' | 'gente' | 'jogo' | 'rodada' | 'fonte'>;
};
interface PalcoProps {
  /** a pista da corrida ou a arena do Empurra-empurra */
  pista: PistaCfg | ArenaCfg;
  ceu: Ceu;
  corredores: readonly Corredor[];
  inicio: number;
  extra: Extra;
  rotulo: string;
  children?: (p: Painel | null, motor: MotorTela | null) => ReactNode;
  mapa?: boolean;
}
const VAZIO: readonly Corredor[] = [];

export function Palco({ pista: deFora, ceu, corredores, inicio, extra, rotulo, children, mapa = true }: PalcoProps) {
  const caixa = useRef<HTMLDivElement>(null), camada = useRef<HTMLDivElement>(null), mini = useRef<HTMLCanvasElement>(null);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [motor, setMotor] = useState<MotorTela | null>(null);
  const [erro, setErro] = useState('');
  const [cheia, setCheia] = useState(false);
  const meu = useMeuCeu();
  const daTela: Ceu = meu.atual === 'sala' || meu.atual === 'imagem' ? ceu : meu.atual;
  const panorama = meu.atual === 'imagem' ? meu.imagem : '';
  // o que muda sem recomeçar a cena
  const vivo = useRef({ extra, daTela });
  useEffect(() => { vivo.current = { extra, daTela }; });

  // a cena só recomeça quando a pista (ou a arena) muda de verdade, e não a cada visão que chega
  const chave = JSON.stringify(deFora), pista = useMemo(() => JSON.parse(chave) as PistaCfg | ArenaCfg, [chave]);
  const { tipo } = extra, sementeCorrida = extra.auto?.semente;
  useEffect(() => {
    let vale = true, m: MotorTela | null = null;
    const montar = tipo === 'empurra'
      ? import('./motor-empurra').then(({ ligarEmpurra }) => () => {
        const e = vivo.current.extra.empurra!;
        return ligarEmpurra({ caixa: caixa.current!, camada: camada.current!, mapa: mini.current, arena: pista as ArenaCfg, ceu: vivo.current.daTela, corredores, aoPainel: setPainel, ...e });
      })
      : import('./motor-tela').then(({ ligar }) => () => {
        const x = vivo.current.extra, p = x.pilotada;
        return ligar({
          tipo, caixa: caixa.current!, camada: camada.current!, mapa: mini.current, pista: pista as PistaCfg, ceu: vivo.current.daTela, corredores, inicio, aoPainel: setPainel,
          ...(x.auto ? { auto: x.auto } : {}),
          // as funções podem trocar entre uma visão e outra: chama sempre a de agora
          ...(p ? { pilotada: { eu: p.eu, batem: p.batem, cheguei: p.cheguei,
            aoMover: e => vivo.current.extra.pilotada?.aoMover(e), aoChegar: ms => vivo.current.extra.pilotada?.aoChegar(ms),
            lerOutros: () => vivo.current.extra.pilotada?.lerOutros() ?? new Map() } } : {}),
        });
      });
    montar.then(criar => {
      if (!vale || !caixa.current || !camada.current) return;
      m = criar();
      setMotor(m);
    }).catch((e: unknown) => {
      console.error(e);
      if (vale) setErro('Não consegui abrir a cena 3D. Este navegador pode estar sem WebGL (aceleração de vídeo desligada). Recarregue a página ou tente outro navegador.');
    });
    return () => { vale = false; m?.encerrar(); setMotor(null); setPainel(null); };
  }, [pista, tipo, sementeCorrida, corredores, inicio]);

  useEffect(() => {
    if (!motor) return;
    if (!panorama) { motor.ceu(daTela, null); return; }
    let vale = true;
    const im = new Image();
    im.onload = () => { if (vale) motor.ceu(daTela, im); };
    im.src = panorama;
    return () => { vale = false; };
  }, [motor, daTela, panorama]);

  useEffect(() => {
    if (!cheia) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setCheia(false); };
    addEventListener('keydown', f);
    document.documentElement.classList.add('bol-sem-rolar');
    return () => { removeEventListener('keydown', f); document.documentElement.classList.remove('bol-sem-rolar'); };
  }, [cheia]);

  const falta = painel ? Math.ceil(-painel.t / 1000) : 0;
  return (
    <div ref={caixa} className={'bol-palco' + (cheia ? ' cheia' : '')} data-palco={tipo} data-pronto={motor ? '' : undefined} role="group" aria-label={rotulo}>
      <div ref={camada} className="bol-camada" aria-hidden="true" />
      {erro ? <p className="bol-erro" role="alert">{erro}</p> : !motor && <p className="bol-carrega" role="status">{tipo === 'empurra' ? 'Montando a arena…' : 'Montando a pista…'}</p>}
      {motor && tipo !== 'previa' && painel && painel.t < 900 && painel.t > -10000 && (
        <p className="bol-contagem" key={falta} aria-live="assertive">{falta > 3 ? 'Preparar…' : falta > 0 ? falta : 'Vai!'}</p>
      )}
      {children?.(painel, motor)}
      <canvas ref={mini} className="bol-mapa" hidden={!mapa} aria-label={tipo === 'empurra' ? 'Mapa da arena' : 'Mapa da pista'} />
      <div className="bol-canto">
        <MenuCeu daqui={tipo === 'empurra' ? 'O da arena' : 'O da corrida'} />
        <button type="button" className="bol-b" data-acao="tela" onClick={() => setCheia(!cheia)} aria-label={cheia ? 'Sair da tela cheia' : 'Tela cheia'} title={cheia ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={cheia ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
        </button>
      </div>
    </div>
  );
}

/** O céu deste aparelho: o da sala, um pronto ou uma imagem minha. */
function MenuCeu({ daqui }: { daqui: string }) {
  const { atual, imagem } = useMeuCeu(), { local } = useMesa();
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');
  const op = (c: MeuCeu, texto: string) => (
    <button key={c} type="button" aria-pressed={atual === c} className={atual === c ? 'on' : ''} data-ceu={c} onClick={() => { escolherCeu(c); setAberto(false); }}>{texto}</button>
  );
  return (
    <div className="bol-ceu">
      <button type="button" className="bol-b" data-acao="ceu" aria-expanded={aberto} onClick={() => setAberto(!aberto)} title={local ? 'Trocar o céu' : 'Trocar o céu só na sua tela'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1-.5 8.5z" /></svg>Céu
      </button>
      {aberto && (
        <div className="bol-menu">
          {!local && <p>Só muda na sua tela.</p>}
          {op('sala', local ? daqui : 'O da sala')}
          {CEUS.map(c => op(c, NOME_CEU[c]))}
          {imagem && op('imagem', 'Minha imagem')}
          <label className="bol-arquivo">{imagem ? 'Trocar a imagem…' : 'Usar uma imagem…'}
            <input type="file" accept="image/*" onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void usarImagem(f).then(x => { setErro(x); if (!x) setAberto(false); });
            }} />
          </label>
          {erro && <p className="erro" role="alert">{erro}</p>}
        </div>
      )}
    </div>
  );
}

const PREVIA: Extra = { tipo: 'previa' };
/** A pista sozinha, com a câmera passeando por ela (na hora de palpitar e na espera). */
export function PistaPrevia({ pista, ceu }: { pista: PistaCfg; ceu: Ceu }) {
  return <Palco pista={pista} ceu={ceu} corredores={VAZIO} inicio={0} extra={PREVIA} rotulo="Prévia da pista" />;
}

/** A corrida automática, com câmera geral. `inicio`: Date.now() deste aparelho na largada (pode estar no futuro: contagem). */
export function CorridaAuto({ pista, ceu, semente, corredores, inicio, destaques }: {
  pista: PistaCfg;
  /** céu da sala (cada um pode trocar na própria tela, dentro da cena) */
  ceu: Ceu;
  semente: number;
  /** na ordem dos índices da corrida */
  corredores: Corredor[];
  inicio: number;
  /** ids com o nome sempre à vista (os meus personagens e os meus palpites) */
  destaques: readonly string[];
}) {
  const [cam, setCam] = useState<{ modo: Camera; quem: number }>({ modo: 'geral', quem: -1 });
  return (
    <Palco pista={pista} ceu={ceu} corredores={corredores} inicio={inicio} extra={{ tipo: 'auto', auto: { semente, destaques } }} rotulo="Corrida de bolinhas">
      {(p, motor) => {
        const mirar = (modo: Camera, quem = -1) => { setCam({ modo, quem }); motor?.camera(modo, quem); };
        return motor && (
          <>
            <div className="bol-cams" role="group" aria-label="Câmera">
              <button type="button" className={'bol-b' + (cam.modo === 'geral' ? ' on' : '')} aria-pressed={cam.modo === 'geral'} onClick={() => mirar('geral')}>Geral</button>
              <button type="button" className={'bol-b' + (cam.modo === 'pista' ? ' on' : '')} aria-pressed={cam.modo === 'pista'} onClick={() => mirar('pista')}>Pista toda</button>
            </div>
            {p && (
              <ol className="bol-ordem" aria-label="Colocação agora (toque num nome pra seguir)">
                {p.ordem.map((i, k) => {
                  const c = corredores[i];
                  if (!c || (k >= 8 && !destaques.includes(c.id))) return null;
                  const on = cam.modo === 'seguir' && cam.quem === i;
                  return (
                    <li key={c.id} className={destaques.includes(c.id) ? 'meu' : ''}>
                      <button type="button" aria-pressed={on} title={`Seguir ${c.nome}`} onClick={() => (on ? mirar('geral') : mirar('seguir', i))}>
                        <b>{k + 1}º</b><i style={{ background: c.cor }} /><span>{c.nome}</span>{k < p.chegaram && <em aria-label="chegou">✓</em>}
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        );
      }}
    </Palco>
  );
}

/** A corrida pilotada, com a câmera atrás da minha bolinha (sem `eu` na lista de corredores: assiste, seguindo o líder). */
export function CorridaPilotada({ pista, ceu, corredores, eu, inicio, batem, cheguei, aoMover, aoChegar, lerOutros }: {
  pista: PistaCfg;
  /** céu da sala (cada um pode trocar na própria tela, dentro da cena) */
  ceu: Ceu;
  corredores: Corredor[];
  /** id de quem joga neste aparelho */
  eu: string;
  inicio: number;
  /** as bolinhas batem umas nas outras */
  batem: boolean;
  /** já cheguei (voltei pra sala depois de chegar): só assisto */
  cheguei: boolean;
  /** chamado umas 15 vezes por segundo com o estado da minha bolinha */
  aoMover: (e: EstadoBolinha) => void;
  /** a minha bolinha passou da chegada: ms desde a largada */
  aoChegar: (ms: number) => void;
  /** posições dos outros, lidas a cada quadro: `em` = Date.now() de quando chegou */
  lerOutros: () => ReadonlyMap<string, { e: EstadoBolinha; em: number }>;
}) {
  return (
    <Palco pista={pista} ceu={ceu} corredores={corredores} inicio={inicio} rotulo="Pilote a bolinha"
      extra={{ tipo: 'pilotada', pilotada: { eu, batem, cheguei, aoMover, aoChegar, lerOutros } }}>
      {(p, motor) => motor && p?.eu && (
        <>
          <div className="bol-placar">
            {p.eu.lugar >= 0 && corredores.length > 1 && <span className="lugar"><b>{p.eu.lugar + 1}º</b> de {corredores.length}</span>}
            <span className="tempo">{tempoTexto(Math.max(0, p.t))}</span>
            {p.eu.lugar >= 0 && p.eu.falta > 0 && <span className="falta">{p.eu.falta} m · {p.eu.vel} km/h</span>}
          </div>
          {p.eu.aviso && <p className="bol-aviso" role="status">{p.eu.aviso}</p>}
          {p.eu.assistindo && <p className="bol-assiste">Assistindo {p.eu.assistindo}</p>}
          {motor.controles && p.t < 6000 && (
            <p className="bol-ajuda"><span className="tecla">Setas ou WASD inclinam a pista</span><span className="dedo">Arraste o dedo pra inclinar a pista</span></p>
          )}
          {motor.controles && <Manche motor={motor} />}
        </>
      )}
    </Palco>
  );
}

/** O manche na tela, onde o dedo encostou. */
export function Manche({ motor }: { motor: MotorTela }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0;
    const f = () => {
      id = requestAnimationFrame(f);
      const m = motor.controles?.manche, d = ref.current;
      if (!d) return;
      d.hidden = !m?.ativo;
      if (m?.ativo) { d.style.transform = `translate(${m.x0}px,${m.y0}px)`; (d.firstElementChild as HTMLElement).style.transform = `translate(${m.x * 42}px,${-m.y * 42}px)`; }
    };
    f();
    return () => cancelAnimationFrame(id);
  }, [motor]);
  return <div ref={ref} className="bol-manche" hidden aria-hidden="true"><i /></div>;
}
