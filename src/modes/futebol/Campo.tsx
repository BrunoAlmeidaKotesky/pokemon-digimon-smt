// A partida na tela: liga o desenho (cena.ts), os controles (controles.ts) e o som (som.ts) num laço só. Não sabe de onde
// vem o quadro: da simulação deste aparelho ou da sala.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import './campo.css';
import type { Botao, Campo, Comando, Escalado, QuadroFut } from '../../futebol/tipos';
import { SEM_BANDEIRA, type Bandeiras } from '../../futebol/bandeira';
import { AjudaControles, NOME_COMANDO } from './AjudaControles';
import { CenaFutebol, type ConfigCena } from './cena';
import { ALCANCE, Controles, type Fonte } from './controles';
import { textoDoLance } from './hud';
import { acompanhar, acordarSom, entrarEmCampo, silenciar, tocarLance, useMudo } from './som';

export interface CampoFutebolProps {
  /** campo, times e bola: trocar o objeto recomeça a cena (guarde com useMemo) */
  campo: Campo;
  times: readonly [readonly Escalado[], readonly Escalado[]];
  bola: ConfigCena['bola'];
  semente: number;
  /** mensagens das placas do fundo */
  placas: readonly string[];
  /** a bandeira que cada time desenhou (pode chegar depois de a partida começar) */
  bandeiras?: Bandeiras;
  /** imagens de personagens pra arquibancada, em ordem de preferência */
  torcida?: readonly string[];
  /** de onde vem o comando de cada pessoa deste aparelho, na ordem de `meu` (vazio: só assiste) */
  fontes: readonly Fonte[];
  /** índice, na partida, de cada pessoa deste aparelho */
  meu: readonly number[];
  /** nome de cada pessoa da partida */
  nomes: readonly string[];
  /** o quadro de agora (performance.now()); chamado uma vez por quadro desenhado */
  lerQuadro: (agora: number) => QuadroFut | null;
  /** chamado a cada quadro, pra cada pessoa deste aparelho, antes de ler o quadro */
  aoComandar: (pessoa: number, c: Comando) => void;
  /** pausa pedida (botão, P, Start ou controle desligado); sem isto, não há botão de pausa */
  aoPausar?: () => void;
  /** por cima do campo (jogo pausado) */
  children?: ReactNode;
}
const NINGUEM: readonly string[] = [];
const BOTOES_TELA: Botao[] = ['chute', 'passe', 'lancar', 'enfiada', 'drible', 'chapeu', 'correr', 'trocar'];
const TREME = { gol: 'gol', golcontra: 'gol', falta: 'falta', penalti: 'falta', trave: 'trave' } as const;
const telaDeToque = () => typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;

export function CampoFutebol({ campo, times, bola, semente, placas, bandeiras = SEM_BANDEIRA, torcida = NINGUEM, fontes, meu, nomes, lerQuadro, aoComandar, aoPausar, children }: CampoFutebolProps) {
  const caixa = useRef<HTMLDivElement>(null), tela = useRef<HTMLCanvasElement>(null), manche = useRef<HTMLDivElement>(null);
  const controles = useRef<Controles | null>(null), cenaViva = useRef<CenaFutebol | null>(null);
  const doToque = fontes.findIndex(f => f === 'toque' || f === 'tudo');
  const [tocou, setTocou] = useState(telaDeToque);
  const toque = doToque >= 0 && (tocou || fontes[doToque] === 'toque');
  const [comBola, setComBola] = useState(false);
  const [aviso, setAviso] = useState('');
  const [narra, setNarra] = useState('');
  const [cheia, setCheia] = useState(false);
  const [ajuda, setAjuda] = useState(false);
  const mudo = useMudo();
  // o que muda sem recomeçar a cena
  const vivo = useRef({ meu, nomes, bandeiras, torcida, lerQuadro, aoComandar, aoPausar, toque });
  useEffect(() => { vivo.current = { meu, nomes, bandeiras, torcida, lerQuadro, aoComandar, aoPausar, toque }; });

  const chaveFontes = fontes.join();
  useEffect(() => {
    if (!caixa.current) return;
    let some: ReturnType<typeof setTimeout> | undefined;
    const c = new Controles(caixa.current, chaveFontes ? chaveFontes.split(',') as Fonte[] : [], {
      aoPausar: () => vivo.current.aoPausar?.(),
      aoAvisar: t => { setAviso(t); clearTimeout(some); some = setTimeout(() => setAviso(''), 2600); },
    });
    controles.current = c;
    return () => { clearTimeout(some); controles.current = null; c.encerrar(); };
  }, [chaveFontes]);

  useEffect(() => {
    if (!tela.current) return;
    const cena = cenaViva.current = new CenaFutebol(tela.current, { campo, times, bola, semente, placas });
    cena.bandeiras(vivo.current.bandeiras);
    void cena.torcida(vivo.current.torcida);
    const fs = chaveFontes ? chaveFontes.split(',') as Fonte[] : [], iToque = fs.findIndex(f => f === 'toque' || f === 'tudo');
    let id = 0, antes = performance.now(), ultimo = -1, bolaMinha = false, anterior: QuadroFut | null = null;
    const quadro = (agora: number) => {
      id = requestAnimationFrame(quadro);
      const v = vivo.current, c = controles.current, dt = (agora - antes) / 1000;
      antes = agora;
      v.meu.forEach((pessoa, i) => {
        const q = anterior, s = q?.sel[pessoa] ?? -1, tem = !!q && s >= 0 && (s === q.dono || s === q.cobrador);
        if (i === iToque && tem !== bolaMinha) setComBola(bolaMinha = tem);
        if (c && fs[i]) v.aoComandar(pessoa, c.ler(fs[i], tem, agora));
      });
      const q = anterior = v.lerQuadro(agora);
      if (!q) return;
      if (ultimo < 0) ultimo = q.k > 120 ? q.lances.at(-1)?.n ?? 0 : 0;
      for (const l of q.lances) {
        if (l.n <= ultimo) continue;
        ultimo = l.n;
        tocarLance(l, Math.min(1, Math.hypot(q.bola.vx, q.bola.vy, q.bola.vz) / 38));
        const t = TREME[l.tipo as keyof typeof TREME], texto = textoDoLance(l.tipo);
        if (t) c?.vibrar(t);
        if (texto) setNarra(texto + (l.tipo === 'gol' ? ` ${q.placar[0]} a ${q.placar[1]}` : ''));
      }
      acompanhar(q, dt);
      cena.desenhar(q, { meu: v.meu, nomes: v.nomes, dt, toque: v.toque });
      const m = c?.manche, d = manche.current;
      if (m && d) {
        d.classList.toggle('ativo', m.ativo);
        d.classList.toggle('correndo', m.correndo);
        d.style.transform = m.ativo ? `translate(${m.x0}px,${m.y0}px)` : '';
        (d.firstElementChild as HTMLElement).style.transform = `translate(${m.x * ALCANCE}px,${-m.y * ALCANCE}px)`;
      }
    };
    id = requestAnimationFrame(quadro);
    const obs = new ResizeObserver(() => cena.redimensionar());
    obs.observe(tela.current);
    // a letra do site pode chegar depois do primeiro desenho
    void document.fonts?.ready.then(() => cena.redimensionar());
    return () => { cancelAnimationFrame(id); obs.disconnect(); cenaViva.current = null; cena.encerrar(); };
  }, [campo, times, bola, semente, placas, chaveFontes]);

  const [b0, b1] = bandeiras;
  useEffect(() => cenaViva.current?.bandeiras([b0, b1]), [b0, b1]);

  useEffect(() => entrarEmCampo(campo), [campo]);
  useEffect(() => {
    const gesto = (e: Event) => { acordarSom(); if (e instanceof PointerEvent && e.pointerType === 'touch') setTocou(true); };
    addEventListener('pointerdown', gesto);
    addEventListener('keydown', gesto);
    return () => { removeEventListener('pointerdown', gesto); removeEventListener('keydown', gesto); };
  }, []);

  useEffect(() => {
    if (!cheia) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setCheia(false); };
    const saiu = () => { if (!document.fullscreenElement) setCheia(false); };
    addEventListener('keydown', esc);
    document.addEventListener('fullscreenchange', saiu);
    document.documentElement.classList.add('fut-sem-rolar');
    return () => {
      removeEventListener('keydown', esc);
      document.removeEventListener('fullscreenchange', saiu);
      document.documentElement.classList.remove('fut-sem-rolar');
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [cheia]);
  const trocarTela = () => {
    setCheia(!cheia);
    // no celular, tela cheia de verdade e deitada, onde o navegador deixar
    if (!cheia && telaDeToque()) {
      void document.documentElement.requestFullscreen?.()
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => undefined);
    }
  };

  const ic = (d: string) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
  return (
    <div ref={caixa} className={'fut-palco' + (cheia ? ' cheia' : '') + (toque ? ' com-toque' : '')} role="group" aria-label="Partida de futebol" onContextMenu={e => { if (toque) e.preventDefault(); }}>
      <canvas ref={tela} className="fut-tela" aria-hidden="true" />
      <p className="so-leitor" role="status" aria-live="polite">{narra}</p>
      {aviso && <p className="fut-aviso" role="status">{aviso}</p>}
      {toque && (
        <>
          <div ref={manche} className="fut-manche" aria-hidden="true"><i /></div>
          <div className="fut-botoes">
            {BOTOES_TELA.map(b => {
              // com a bola não há quem trocar: o botão vira efeito (gamepad.ts)
              const nome = NOME_COMANDO[b === 'trocar' && comBola ? 'efeito' : b];
              return (
                <button key={b} type="button" data-botao={b} tabIndex={-1}
                  onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); controles.current?.apertar(e.pointerId, b); }}
                  onPointerUp={e => controles.current?.soltar(e.pointerId)} onPointerCancel={e => controles.current?.soltar(e.pointerId)} onLostPointerCapture={e => controles.current?.soltar(e.pointerId)}>
                  {comBola ? nome.curtoCom : nome.curtoSem}
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="fut-canto">
        <button type="button" className="fut-b" data-acao="ajuda" aria-expanded={ajuda} onClick={() => setAjuda(!ajuda)} aria-label="Comandos" title="Comandos">{ic('M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.1-1.5 2.4M12 17.5v.5')}</button>
        <button type="button" className="fut-b" data-acao="som" aria-pressed={!mudo} onClick={() => silenciar(!mudo)} aria-label={mudo ? 'Ligar o som' : 'Desligar o som'} title={mudo ? 'Ligar o som' : 'Desligar o som'}>{ic('M4 9v6h4l5 4V5L8 9z' + (mudo ? 'M17 9l5 6M22 9l-5 6' : 'M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11'))}</button>
        {aoPausar && <button type="button" className="fut-b" data-acao="pausa" onClick={aoPausar} aria-label="Pausar" title="Pausar (P ou Start)">{ic('M8 5v14M16 5v14')}</button>}
        <button type="button" className="fut-b" data-acao="tela" onClick={trocarTela} aria-label={cheia ? 'Sair da tela cheia' : 'Tela cheia'} title={cheia ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}>{ic(cheia ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button>
      </div>
      {ajuda && (
        <div className="fut-ajuda" role="dialog" aria-label="Comandos do futebol">
          <button type="button" className="btn main" autoFocus onClick={() => setAjuda(false)}>Voltar pro jogo</button>
          <AjudaControles />
        </div>
      )}
      {children}
    </div>
  );
}
