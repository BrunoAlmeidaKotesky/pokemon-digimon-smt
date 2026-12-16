import { useEffect, useRef } from 'react';
import type { OnlineConfig, PartesView, RoomView } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import { PT_RODADAS, PT_TEMPOS, baseDoCanal, canalPartes, chaveMontado, ptSettings } from '../../online/partes';
import { label } from '../../state/app';
import { montado, useArtes } from '../../online/artes';
import { resolveImg } from '../../customs/store';
import { FranchiseToggle, Segmented, Stepper, Switch } from '../../components/Controls';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { useAgora } from '../adivinha/relogio';
import { useAplicarTracos, useReenviarAoVoltar } from './quadroVivo';
import type { Dentro } from './AoVivo';
import { Mesa, Referencia } from './Referencia';
import { Troca } from './Troca';
import './vivos.css';

const rodadasTxt = (n: number) => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;
const tempoTxt = (n: number) => (n > 0 ? `${n} s` : 'Sem limite');

/** Lobby do Monstro em partes: franquias, rodadas, tempo e se vê os outros ao vivo. */
export function PartesConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const p = ptSettings(c.partes);
  const mudar = (x: Partial<OnlineConfig['partes']>) => set({ partes: { ...p, ...x } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onPtCfg">
        <div className="fr-toggles" id="onPtFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onPt_' + k} disabled={!isHost} checked={p.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || p.frs.includes(x)) : p.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>De onde sai o personagem a dividir. Com várias, cada rodada sorteia uma.</p>
      </div>
    );
  }
  return (
    <div className="stack" id="onPtRegras">
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onPtRodadas" ariaLabel="Rodadas" value={p.rodadas} min={PT_RODADAS.min} max={PT_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      <div className="row-label"><span>Tempo</span>
        <Segmented id="onPtTempo" ariaLabel="Tempo" value={p.tempo} disabled={!isHost} options={PT_TEMPOS.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempo => mudar({ tempo })} />
      </div>
      <Switch id="onPtAoVivo" title="Ver os outros desenhando" checked={p.aoVivo} disabled={!isHost} onChange={on => mudar({ aoVivo: on })}>
        Ligado, cada um vê as partes dos outros aparecendo ao vivo (dá pra emendar as bordas). Desligado, o monstro só aparece inteiro no fim.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        A imagem do personagem é dividida em tantas partes quanto jogadores (2: metades; 3: faixas; 4: 2×2...). Cada um vê só o pedaço dele e
        desenha na sua área do quadro compartilhado. No fim, o desenho montado aparece ao lado do original.
      </p>
    </div>
  );
}

export function resumoPartes(c: OnlineConfig): string {
  const p = ptSettings(c.partes);
  const frs = p.frs.length ? p.frs.map(label).join(' + ') : 'marque uma franquia';
  return `Monstro em partes · ${frs} · ${rodadasTxt(p.rodadas)} · ${p.tempo > 0 ? `${p.tempo} s` : 'sem limite de tempo'} · ${p.aoVivo ? 'ao vivo' : 'surpresa no fim'}`;
}

export function PartesPlay({ v, dentro }: { v: RoomView; dentro?: Dentro }) {
  const g = v.game as PartesView;
  const isHost = v.me === v.hostId;
  const canal = g.canal ?? canalPartes(g.rodada);
  const quadro = useRef<QuadroHandle>(null);
  useAplicarTracos(canal, quadro);
  const agora = useAgora();
  // com relógio, `restante` 0 é o tempo que acabou (a folga pros últimos traços chegarem), não "sem limite"
  const comRelogio = g.passo === 'desenhar' && (g.relogio ?? (g.restante > 0 || g.encerrando));
  const resta = comRelogio ? Math.max(0, g.restante - Math.max(0, agora - online.recebido)) : null;
  const seg = resta === null ? null : Math.ceil(resta / 1000);
  /** o tempo acabou: o quadro trava (o traço que estava no meio termina e vai) até a revelação */
  const acabou = resta !== null && resta <= 0;
  const area = g.minhaArea;
  const desenhando = g.passo === 'desenhar' && !!area;
  const pronto = !!g.areas.find(a => a.id === v.me)?.pronto;
  // a conexão caiu e voltou: o que eu desenhei nesse tempo vai de novo
  useReenviarAoVoltar(canal, quadro, desenhando, v.me);
  useArtes(); // a galeria redesenha quando um monstro montado é guardado
  // na galeria, cada rodada pela chave dela (o canal sem a troca de personagem)
  const base = baseDoCanal(canal);
  const chave = chaveMontado(g.rodada, base);
  // na revelação, guarda a imagem do monstro montado (pra galeria do fim); a do host vai pra todos e pra quem entrar
  useEffect(() => {
    if (g.passo !== 'revelar' || montado(chave)) return;
    const t = setTimeout(() => {
      const q = quadro.current;
      if (q && !q.vazio()) player.montado(chave, q.exportar());
    }, 600);
    return () => clearTimeout(t);
  }, [g.passo, chave]);
  if (g.passo === 'fim') return <Fim g={g} isHost={isHost} dentro={dentro} base={base} />;
  return (
    <div className="stack" id="onPt" data-passo={g.passo} data-rodada={g.rodada}>
      <p className="draft-round" id="onPtRodada">{!dentro && <>Rodada {g.rodada} de {g.rodadas} · </>}<span className="mute">{g.passo === 'revelar' ? 'o monstro montado' : `${g.areas.length} partes`}</span></p>
      <div className="panel vv-faixa">
        {g.passo === 'revelar'
          ? <p className="vv-pedido">Era <b>{g.alvo.name}</b> <span className="mute">({label(g.alvo.fr)})</span></p>
          : area ? <p className="vv-pedido">Desenhe a sua parte (o recorte à esquerda; clique pra ampliar) dentro da área marcada.</p> : <p className="vv-pedido">Você entrou depois: assista o monstro sendo montado.</p>}
        {/* pedir outro personagem: com mais da metade pedindo, quadro novo e um recorte novo pra cada um */}
        {g.troca && <Troca t={g.troca} id="onPtTroca" />}
        <span className="grow" />
        {g.encerrando && <span className="vv-aviso">O host encerrou: termine o traço!</span>}
        {seg !== null && g.passo === 'desenhar' && <span className={'vv-seg' + (seg <= 10 ? ' pouco' : '')} id="onPtTempoResta">{seg} s</span>}
      </div>
      {/* do lado esquerdo: o meu pedaço do original (ou, na revelação, o original inteiro); o clique amplia */}
      <Mesa lado={<>
        {g.passo === 'desenhar' && area && <Referencia legenda="A sua parte" grande={<Recorte img={g.alvo.img} area={area} />}><Recorte img={g.alvo.img} area={area} id="onPtRecorte" /></Referencia>}
        {g.passo === 'revelar' && <Referencia legenda={g.alvo.name}><img className="ref-img" id="onPtOriginal" src={resolveImg(g.alvo.img)} alt="" draggable={false} /></Referencia>}
        <ul className="vv-prontos" id="onPtProntos">
          {g.areas.map(a => <li key={a.id} className={a.pronto ? 'ok' : ''}>{a.pronto ? '✓' : '…'} {a.nome}{a.id === v.me && ' (você)'}</li>)}
        </ul>
      </>}>
        <Quadro key={canal} id="onPtQuadro" ref={quadro} autor={v.me} area={desenhando ? area : null}
          divisoes={g.areas.map(a => ({ x: a.x, y: a.y, w: a.w, h: a.h, rotulo: a.nome }))}
          somenteVer={!desenhando} disabled={!desenhando || pronto || acabou} onOperacao={desenhando ? op => player.ops(canal, [op]) : undefined} />
      </Mesa>
      <div className="bar">
        {desenhando && <button className={'btn big' + (pronto ? '' : ' main')} id="onPtPronto" disabled={acabou} onClick={() => player.pronto(g.rodada, !pronto)}>{pronto ? 'Voltar a mexer' : 'Terminei a minha parte'}</button>}
        {isHost && g.passo === 'desenhar' && <button className="btn" id="onPtEncerrar" disabled={g.encerrando} onClick={host.skip}>{g.encerrando ? 'Encerrando…' : 'Encerrar'}</button>}
        {isHost && g.passo === 'revelar' && <button className="btn main big" id="onPtProxima" onClick={host.next}>{g.rodada >= g.rodadas ? 'Ver todos os monstros' : 'Próxima rodada'}</button>}
      </div>
    </div>
  );
}

/**
 * O pedaço do original que é deste jogador. A imagem é encaixada num quadrado (como a folha) e cortada na área:
 * a moldura tem a proporção da área e, por dentro, um quadrado ampliado e deslocado até o pedaço certo.
 */
function Recorte({ img, area, id }: { img: string; area: { x: number; y: number; w: number; h: number }; id?: string }) {
  return (
    <figure className="vv-recorte" id={id} style={{ aspectRatio: `${area.w} / ${area.h}` }}>
      <div style={{ width: `${100 / area.w}%`, height: `${100 / area.h}%`, left: `${(-area.x / area.w) * 100}%`, top: `${(-area.y / area.h) * 100}%` }}>
        <img src={resolveImg(img)} alt="" draggable={false} />
      </div>
      <figcaption>a sua parte</figcaption>
    </figure>
  );
}

function Fim({ g, isHost, dentro, base }: { g: PartesView; isHost: boolean; dentro?: Dentro; base: string }) {
  return (
    <div className="stack" id="onPt" data-passo="fim">
      <div className="panel stack">
        <h3 style={{ margin: 0 }}>Os monstros</h3>
        <div className="vv-galeria">
          {g.historico.map(h => (
            <figure key={h.rodada} className="vv-par">
              {montado(chaveMontado(h.rodada, base))
                ? <Referencia legenda={`Rodada ${h.rodada}: o monstro`}><img src={montado(chaveMontado(h.rodada, base))} alt="" /></Referencia>
                : <span className="vv-carregando">sem imagem</span>}
              <Referencia legenda={h.alvo.name}><img src={resolveImg(h.alvo.img)} alt="" /></Referencia>
              <figcaption>Rodada {h.rodada}: <b>{h.alvo.name}</b></figcaption>
            </figure>
          ))}
        </div>
        {isHost && !dentro && <p className="mute" style={{ margin: 0, fontSize: 13 }}>Volte ao lobby pra jogar de novo.</p>}
        {dentro && (isHost
          ? <div className="bar host-ctl"><button className="btn main big" id="onPtProximaPartida" onClick={host.next}>{dentro.ultima ? 'Ver o placar final' : 'Próxima partida'}</button></div>
          : <p className="mute" style={{ margin: 0 }}>Esperando o host seguir pra próxima partida…</p>)}
      </div>
    </div>
  );
}
