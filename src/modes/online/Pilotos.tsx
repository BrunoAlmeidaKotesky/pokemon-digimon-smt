// Pilote a bolinha (online): cada um escolhe um personagem e controla a própria bolinha até a chegada. A cena 3D (e a
// simulação da minha bolinha) fica em src/modes/bolinhas; as posições dos outros chegam por posicoes.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { OnlineConfig, PilotosView, RoomView } from '../../online/types';
import { PIL_FECHAR_MS, PIL_PONTOS, pilSettings } from '../../online/pilotos';
import { ceuDa, type Corredor, type EstadoBolinha } from '../../bolinhas/tipos';
import { label } from '../../state/app';
import { comFiltros } from '../../filtros/listas';
import { resumoDoFiltro } from '../../components/FiltroFranquias';
import { Switch } from '../../components/Controls';
import { CorridaPilotada } from '../bolinhas/Palco';
import { useMesa } from '../bolinhas/mesa';
import { AvisoVersao, Bola, FimBolinhas, FranquiasBolinhas, NOME_DIFICULDADE, NOME_TAMANHO, PistaBolinhas, Podio, Quem, corridasTxt, outraVersao, pontosTxt, tempoTxt } from './Bolinhas';
import { EscolherFase, JanelaEscolha } from './Escolha';
import { Relogio, useResta } from './Fase';
import { useEstavel, useImagens } from './useImagens';

/** Se a chegada se perdeu (a conexão caiu bem na hora), manda de novo depois deste tempo. */
const REENVIO_MS = 1500;

// ---------- configuração no lobby ----------

/** "Pilote a bolinha · 3 corridas · pista média, dificuldade fácil · Pokémon, Digimon" */
export function resumoPilotos(c: OnlineConfig): string {
  const k = pilSettings(c.pilotos);
  if (!k.frs.length) return 'Pilote a bolinha · marque uma franquia';
  return `Pilote a bolinha · ${corridasTxt(k.corridas)} · pista ${NOME_TAMANHO[k.tamanho].toLowerCase()}, dificuldade ${NOME_DIFICULDADE[k.dificuldade].toLowerCase()} · ${k.frs.map(label).join(', ')}${resumoDoFiltro(k.frs, k.filtros)}`;
}

export function PilotosConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const { local } = useMesa();
  const k = pilSettings(c.pilotos);
  const mudar = (p: Partial<OnlineConfig['pilotos']>) => set({ pilotos: { ...k, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onPilCfg">
        <FranquiasBolinhas pre="onPil" c={k} frs={frs} isHost={isHost} mudar={mudar} onFiltro={f => set({ pilotos: comFiltros(k, f) })} />
      </div>
    );
  }
  return (
    <div className="stack" id="onPilRegras">
      <PistaBolinhas pre="onPil" c={k} isHost={isHost} mudar={mudar} />
      <Switch id="onPilBatem" title="Bolinhas batem umas nas outras" checked={k.batem} disabled={!isHost} onChange={batem => mudar({ batem })}>
        Desligado, uma passa por dentro da outra.
      </Switch>
      <p className="mute bol-nota">
        {local ? 'Você escolhe um personagem e controla a bolinha dele' : 'Cada um escolhe um personagem e controla a própria bolinha'}, com a câmera atrás dela: setas
        ou WASD, dedo na tela ou controle. Caiu da pista, volta do último ponto seguro. {!local && `Depois que o primeiro chega, os outros têm ${PIL_FECHAR_MS / 1000} segundos. `}Pontos por lugar: {PIL_PONTOS.join(', ')} (do 9º em diante, 1); quem não chega não
        pontua.{!local && ' Dá pra treinar sozinho.'}
      </p>
    </div>
  );
}

// ---------- partida ----------

export function PilotosPlay({ v }: { v: RoomView }) {
  const g = v.game as PilotosView;
  const { player, local } = useMesa();
  const isHost = v.me === v.hostId;
  const correndo = g.passo === 'correr';
  return (
    <div className={'stack' + (correndo ? ' bol-correndo' : '')} id="onPil" data-passo={g.passo} data-corrida={g.corrida}>
      {g.passo === 'escolher' && (
        <EscolherFase key={g.jogo} v={v} pre="onPil" frs={g.frs} x={1} minhas={g.meu ? [{ fr: g.meu.fr, nome: g.meu.name }] : []} recusa={g.recusa}
          filtros={v.cfg.pilotos?.filtros} prontos={g.prontos} titulo="Escolha o seu personagem" chamada="Quem vai na sua bolinha?"
          nota="Dá pra trocar entre uma corrida e outra." seguir={local ? 'Correr com um sorteado' : 'Largar com quem já escolheu'} dica="Quem não escolheu corre com um personagem sorteado"
          onEscolher={(fr, nome, on) => player.pilEscolher(g.jogo, fr, on ? nome : '')} onPronto={p => player.pilPronto(g.jogo, p)} />
      )}
      {correndo && <Correr key={`${g.jogo}:${g.corrida}`} v={v} g={g} isHost={isHost} />}
      {g.passo === 'resultado' && <Resultado v={v} g={g} isHost={isHost} />}
      {g.passo === 'fim' && <Fim v={v} g={g} isHost={isHost} />}
    </div>
  );
}

function Correr({ v, g, isHost }: { v: RoomView; g: PilotosView; isHost: boolean }) {
  const { host, player, recebido, lerOutros, local } = useMesa();
  const { jogo, corrida } = g;
  // uma vez por corrida: recalcular a cada visão faria o relógio pular conforme a demora da rede
  const [inicio] = useState(() => recebido() - g.decorrido);
  const resta = useResta(g.fechando, g.restante);
  const pilotos = useEstavel(g.pilotos.map(({ id, nome, e, cor }) => ({ id, nome, e, cor })));
  const imgs = useImagens(pilotos.map(p => p.e), true);
  const corredores = useMemo(() => pilotos.map((p, i): Corredor => ({ id: p.id, nome: p.nome, img: imgs[i] ?? '', cor: p.cor })), [pilotos, imgs]);
  const pista = useEstavel(g.pista!);
  const eu = g.pilotos.find(p => p.id === v.me);
  const cheguei = !!eu && eu.ms !== null;

  const minhaChegada = useRef<{ ms: number; em: number } | null>(null);
  const aoMover = useCallback((e: EstadoBolinha) => player.pilPos(jogo, corrida, e), [player, jogo, corrida]);
  const aoChegar = useCallback((ms: number) => {
    minhaChegada.current ??= { ms, em: Date.now() };
    player.pilChegou(jogo, corrida, ms);
  }, [player, jogo, corrida]);
  // a chegada pode se perder se a conexão cair bem na hora: enquanto o host não confirma, manda de novo
  useEffect(() => {
    if (cheguei) return;
    const t = setInterval(() => {
      const m = minhaChegada.current;
      if (m && Date.now() - m.em >= REENVIO_MS) player.pilChegou(jogo, corrida, m.ms);
    }, REENVIO_MS);
    return () => clearInterval(t);
  }, [player, cheguei, jogo, corrida]);

  const chegaram = g.pilotos.filter(p => p.ms !== null).sort((a, b) => a.ms! - b.ms!);
  return (
    <>
      {outraVersao(g.versao) ? <AvisoVersao />
        : <CorridaPilotada pista={pista} ceu={ceuDa(pilSettings(v.cfg.pilotos).ceu, pista.semente)} corredores={corredores} eu={v.me} inicio={inicio} batem={g.batem}
          cheguei={cheguei} aoMover={aoMover} aoChegar={aoChegar} lerOutros={lerOutros} />}
      <div className="bol-rodape">
        <span className="mute">Corrida {corrida} de {g.corridas}</span>
        <span id="onPilChegadas" className="bol-meu" role="status">
          {!eu && <span id="onPilPlateia">Você entrou no meio: corre na próxima.</span>}
          {chegaram.map((p, i) => <span key={p.id}><b>{i + 1}º</b> {p.nome} {tempoTxt(p.ms!)}</span>)}
        </span>
        {resta !== null && <span className="bol-fecha">Fecha em <Relogio ms={resta} id="onPilSegundos" /></span>}
        {isHost && <button type="button" className="btn mini" id="onPilEncerrar" title={local ? undefined : 'Quem não chegou fica sem pontos'} onClick={host.skip}>{!local ? 'Encerrar corrida' : cheguei ? 'Ver o resultado' : 'Desistir da corrida'}</button>}
      </div>
    </>
  );
}

function Resultado({ v, g, isHost }: { v: RoomView; g: PilotosView; isHost: boolean }) {
  const { host, player } = useMesa();
  const r = g.resultado!;
  const imgs = useImagens(r.map(p => p.e));
  const [trocando, setTrocando] = useState(false);
  const hostNome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  const temMais = g.corrida < g.corridas;
  const chegaram = r.flatMap((p, i) => (p.ms === null ? [] : [{ e: p.e, img: imgs[i] ?? '', cor: p.cor, nome: p.nome, sub: <>{p.nome !== p.e.name && `${p.e.name} · `}{tempoTxt(p.ms)}</> }]));
  return (
    <div className="stack" id="onPilResultado">
      <p className="draft-round">Corrida {g.corrida} de {g.corridas}</p>
      <div className="panel stack">
        {chegaram.length ? <Podio id="onPilPodio" itens={chegaram} /> : <p className="bol-vencedor" id="onPilNinguem">Ninguém chegou desta vez.</p>}
        {isHost
          ? <div className="bar host-ctl" style={{ margin: 0 }}><button type="button" className="btn main big" id="onPilSeguir" onClick={host.next}>{temMais ? 'Próxima corrida' : 'Ver o placar final'}</button></div>
          : <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
        {temMais && (
          <div className="bar" style={{ margin: 0 }} id="onPilProxima">
            <span>{g.meu ? <>Você corre a próxima com <Quem e={g.meu} />.</> : 'Escolha com quem você corre a próxima.'}</span>
            <button type="button" className="btn" id="onPilTrocar" onClick={() => setTrocando(true)}>{g.meu ? 'Trocar de personagem' : 'Escolher personagem'}</button>
          </div>
        )}
      </div>
      <div className="panel stack">
        <h3 style={{ margin: 0 }}>Classificação</h3>
        <ol className="bol-chegada" id="onPilOrdem">
          {r.map((p, i) => (
            <li key={p.id} data-nome={p.nome} className={p.id === v.me ? 'meu' : undefined}>
              <span className="pos">{p.ms === null ? '–' : `${i + 1}º`}</span><Bola e={p.e} img={imgs[i] ?? ''} cor={p.cor} />
              <span className="nm">{p.nome} {p.nome !== p.e.name && <small className="mute">{p.e.name}</small>}</span>
              <span className="tempo">{p.ms === null ? `parou em ${g.comprimento > 0 ? Math.floor((100 * p.progresso) / g.comprimento) : 0}%` : tempoTxt(p.ms)}</span>
              <b>{pontosTxt(p.pontos)}</b>
            </li>
          ))}
        </ol>
      </div>
      {trocando && temMais && (
        <JanelaEscolha pre="onPil" titulo="Escolha o seu personagem" frs={g.frs} x={1} minhas={g.meu ? [{ fr: g.meu.fr, nome: g.meu.name }] : []} recusa={g.recusa}
          filtros={v.cfg.pilotos?.filtros} onEscolher={(fr, nome, on) => { if (on) player.pilEscolher(g.jogo, fr, nome); }}
          rotulo="Correr com este" onConfirmar={() => setTrocando(false)} onFechar={() => setTrocando(false)} />
      )}
    </div>
  );
}

function Fim({ v, g, isHost }: { v: RoomView; g: PilotosView; isHost: boolean }) {
  return (
    <div className="stack" id="onPilFim">
      <FimBolinhas placar={g.placar} me={v.me} isHost={isHost} />
      <div className="panel stack">
        <h3 style={{ margin: 0 }}>Pódios</h3>
        <ul className="bol-palpites">
          {g.historico.map(h => (
            <li key={h.corrida}><span className="quem"><b>Corrida {h.corrida}</b></span>
              <span className="itens">{h.podio.length ? h.podio.map((p, l) => <span key={l}><b>{l + 1}º</b> {p.nome} <span className="mute">({p.nome !== p.e.name && `${p.e.name}, `}{tempoTxt(p.ms)})</span></span>) : <span className="mute">ninguém chegou</span>}</span></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
