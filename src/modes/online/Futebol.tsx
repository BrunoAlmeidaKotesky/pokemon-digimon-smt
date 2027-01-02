// Futebol na sala online: entrar num time, escolher os personagens, ver a escalação e jogar. A partida roda no host
// (src/online/futebol-mesa.ts) e a tela do jogo é a mesma da aba Futebol (src/modes/futebol).
import { useMemo, useRef, useState } from 'react';
import type { FutebolView } from '../../online/futebol';
import { FUT_LADO_MAX, futSettings } from '../../online/futebol';
import type { OnlineConfig, RoomView } from '../../online/types';
import { VERSAO_FUTEBOL } from '../../futebol/jogo';
import { AREA_BANDEIRA, canalBandeira, type Bandeiras } from '../../futebol/bandeira';
import { campoPara } from '../../futebol/campo';
import { limparPlacas } from '../../futebol/placas';
import { NOME_TIME, type Time } from '../../futebol/tipos';
import { montado, useArtes } from '../../online/artes';
import { futebolDaSala, host, player } from '../../online/runtime';
import { app } from '../../state/app';
import { FranchiseToggle, Switch } from '../../components/Controls';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { FiltroFranquias } from '../../components/FiltroFranquias';
import { AjudaControles } from '../futebol/AjudaControles';
import { CampoFutebol } from '../futebol/Campo';
import { corTime, EscolherBase, Escalacao, RegrasConfig, ResumoJogo, resumoFutebol, todosDe, useEscalados, useTorcida } from '../futebol/Partes';
import { AvisoVersao } from './Bolinhas';
import { JanelaEscolha } from './Escolha';
import { useAplicarTracos, useReenviarAoVoltar } from './quadroVivo';
import { useEstavel, useImagens } from './useImagens';

export const resumoFutebolSala = (c: OnlineConfig) => resumoFutebol(futSettings(c.futebol));

export function FutebolConfig({ c, isHost, set, frs, parte }: { c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras' }) {
  const k = futSettings(c.futebol), mudar = (p: Partial<OnlineConfig['futebol']>) => set({ futebol: futSettings({ ...k, ...p }) });
  if (parte === 'regras') {
    return (
      <div className="stack" id="onFutRegras">
        <RegrasConfig pre="onFut" r={k} mudar={mudar} desligado={!isHost} />
        <Switch id="onFutBandeira" checked={k.bandeira} disabled={!isHost} onChange={bandeira => mudar({ bandeira })} title="Bandeira dos times">Antes da partida, cada time desenha a sua, todo mundo ao mesmo tempo. Ela tremula na torcida e aparece no gol.</Switch>
        <p className="mute bol-nota">Cada um entra num time e controla um jogador por vez, trocando quando quiser; o computador joga com os outros. Com gente ímpar, um time joga com menos pessoas. Vale teclado, toque e controle de videogame.</p>
      </div>
    );
  }
  return (
    <div className="stack" id="onFutCfg">
      <p className="mute bol-nota">Pro sorteio das vagas que ninguém escolher. Na hora de montar o time, cada um escolhe de qualquer franquia.</p>
      <div className="fr-toggles" id="onFutFr">
        {frs.map(f => <FranchiseToggle key={f} k={f} id={`onFut_${f}`} disabled={!isHost} checked={k.frs.includes(f)} onChange={on => mudar({ frs: on ? frs.filter(x => x === f || k.frs.includes(x)) : k.frs.filter(x => x !== f) })} />)}
      </div>
      <FiltroFranquias id="onFutFiltro" frs={k.frs} filtros={k.filtros} disabled={!isHost} onMudar={filtros => mudar({ filtros })} />
    </div>
  );
}

export function FutebolPlay({ v }: { v: RoomView }) {
  const g = v.game as FutebolView;
  // na escalação, o quadro fica montado e escondido: o traço que estava no meio quando o desenho fechou ainda vai
  const [abriu, setAbriu] = useState(false), quadro = g.passo === 'bandeira' || (abriu && g.passo === 'escala');
  if (abriu !== quadro) setAbriu(quadro);
  return (
    <div className={'stack' + (g.passo === 'jogar' ? ' bol-correndo' : '')} id="onFut" data-passo={g.passo} data-partida={g.partida}>
      {quadro && <Bandeira key={`b${g.partida}`} v={v} g={g} />}
      {g.passo === 'times' ? <Times v={v} g={g} /> : g.passo !== 'bandeira' && <Montado key={`${g.jogo}:${g.partida}`} v={v} g={g} />}
    </div>
  );
}

// ---------- times ----------
function Times({ v, g }: { v: RoomView; g: FutebolView }) {
  const [aberta, setAberta] = useState(false), [ajuda, setAjuda] = useState(false);
  const meu = g.lados[v.me] ?? 0, pronto = g.prontos.includes(v.me), isHost = v.me === v.hostId;
  const faltam = v.players.filter(p => !g.prontos.includes(p.id));
  return (
    <>
      <div className="fut-lados" id="onFutTimes">
        {([0, 1] as const).map(t => {
          const gente = v.players.filter(p => g.lados[p.id] === t), sou = meu === t, manda = sou || (isHost && !gente.length);
          return (
            <section key={t} className="panel fut-lado" style={corTime(t)} data-time={t} aria-label={`Time ${NOME_TIME[t]}`}>
              <h4><i aria-hidden="true" />{NOME_TIME[t]} <small className="mute">{gente.length ? `${gente.length} ${gente.length === 1 ? 'pessoa' : 'pessoas'}` : 'computador'}</small></h4>
              <ul className="fut-gente">
                {gente.map(p => {
                  const nomes = sou ? g.doTime.find(x => x.id === p.id)?.nomes ?? [] : [];
                  return <li key={p.id}><b>{p.name}</b>{g.prontos.includes(p.id) && <span className="tag">✓ pronto</span>}{nomes.length > 0 && <small>{nomes.join(', ')}</small>}</li>;
                })}
              </ul>
              {!sou && g.outros > 0 && <p className="mute fut-nota">{g.outros === 1 ? 'Já escolheram 1 personagem.' : `Já escolheram ${g.outros} personagens.`}</p>}
              <EscolherBase pre="onFut" time={t} base={g.bases[t]} desligado={!manda} mudar={b => player.futBase(g.jogo, t, b)} />
              {!sou && <button type="button" className="btn" id={`onFutEntrar${t}`} disabled={pronto || gente.length >= FUT_LADO_MAX} onClick={() => player.futLado(g.jogo, t)}>Ir pro {NOME_TIME[t]}</button>}
            </section>
          );
        })}
      </div>
      <div className="panel stack">
        <h2 style={{ margin: 0 }}>{pronto ? 'Você está pronto!' : 'Monte o seu time'}</h2>
        <p style={{ margin: 0 }}>{g.n} contra {g.n}. Você pode escolher até <b>{g.cota}</b>; as vagas que sobrarem vêm do time pronto ou do sorteio. Os atributos são sorteados depois.</p>
        {g.recusa && <p className="fut-erro" role="alert" style={{ margin: 0 }}>{g.recusa.nome} já foi escolhido ou não está na lista do host.</p>}
        <div className="bar" style={{ margin: 0 }}>
          <button type="button" className="btn" id="onFutEscolher" disabled={pronto || !g.cota} onClick={() => setAberta(true)}>{g.minhas.length ? `Seus personagens: ${g.minhas.length} de ${g.cota}` : 'Escolher personagens'}</button>
          <button type="button" className={'btn big' + (pronto ? '' : ' main')} id="onFutPronto" onClick={() => player.futPronto(g.jogo, !pronto)}>{pronto ? 'Mudar algo' : 'Pronto'}</button>
          {isHost && faltam.length > 0 && v.players.length > 1 && <button type="button" className="btn" id="onFutSeguir" onClick={host.skip}>Fechar os times assim</button>}
          <button type="button" className="btn mini" aria-expanded={ajuda} onClick={() => setAjuda(!ajuda)}>{ajuda ? 'Esconder os comandos' : 'Ver os comandos'}</button>
        </div>
        {v.players.length > 1 && <p className="mute" role="status" style={{ margin: 0 }} id="onFutFaltam">{g.prontos.length} de {v.players.length} prontos.{faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}</p>}
        {ajuda && <AjudaControles />}
      </div>
      {aberta && (
        <JanelaEscolha pre="onFutEsc" titulo={`Time ${NOME_TIME[meu]}: até ${g.cota}`} frs={app.avail} x={g.cota} minhas={g.minhas} recusa={g.recusa} filtros={undefined} rotulo={`Pronto (${g.minhas.length} de ${g.cota})`}
          onEscolher={(fr, nome, on) => player.futEscolher(g.jogo, fr, nome, on)} onConfirmar={() => setAberta(false)} onFechar={() => setAberta(false)} />
      )}
    </>
  );
}

// ---------- bandeira ----------
/** O quadro da bandeira de um time: quem é dele desenha junto, e cada um só mexe no que fez. */
function QuadroBandeira({ v, g, time, travado, hidden }: { v: RoomView; g: FutebolView; time: Time; travado: boolean; hidden: boolean }) {
  const canal = canalBandeira(g.jogo, time), quadro = useRef<QuadroHandle>(null);
  useAplicarTracos(canal, quadro);
  useReenviarAoVoltar(canal, quadro, g.passo === 'bandeira', v.me);
  return <div hidden={hidden}><Quadro id={`onFutQuadro${time}`} ref={quadro} autor={v.me} area={AREA_BANDEIRA} disabled={travado} onOperacao={op => player.ops(canal, [op])} /></div>;
}
function Bandeira({ v, g }: { v: RoomView; g: FutebolView }) {
  const meu = g.lados[v.me] ?? 0, outro: Time = meu ? 0 : 1, isHost = v.me === v.hostId;
  // no time sem ninguém, quem desenha é o host
  const meus: Time[] = isHost && !v.players.some(p => g.lados[p.id] === outro) ? [meu, outro] : [meu];
  const [aba, setAba] = useState<Time>(meu), t = meus.includes(aba) ? aba : meu;
  const pronto = g.prontos.includes(v.me), gente = v.players.filter(p => g.lados[p.id] === meu), faltam = v.players.filter(p => !g.prontos.includes(p.id));
  return (
    <section className="panel stack fut-desenhar" id="onFutDesenhar" style={corTime(t)} hidden={g.passo !== 'bandeira'} aria-label={`Bandeira do ${NOME_TIME[t]}`}>
      <h3>{gente.length > 1 && t === meu ? 'Desenhem' : 'Desenhe'} a bandeira do {NOME_TIME[t]}</h3>
      <p className="mute fut-nota">A bandeira é a faixa do meio. Ela tremula na torcida e aparece quando o time faz gol. De longe ela fica pequena: capriche no balde e no traço grosso.{gente.length > 1 && ' Todos do time desenham ao mesmo tempo; cada um só apaga o que fez.'} O outro time só vê na escalação.</p>
      {meus.length > 1 && <div className="seg" role="radiogroup" aria-label="De que time">{meus.map(x => <button key={x} type="button" role="radio" aria-checked={x === t} className={x === t ? 'on' : ''} onClick={() => setAba(x)}>{NOME_TIME[x]}{x !== meu && ' (computador)'}</button>)}</div>}
      {meus.map(x => <QuadroBandeira key={x} v={v} g={g} time={x} travado={pronto || g.passo !== 'bandeira'} hidden={x !== t} />)}
      <div className="bar">
        <button type="button" className={'btn big' + (pronto ? '' : ' main')} id="onFutBandeiraPronta" onClick={() => player.futBandeira(g.jogo, g.partida, !pronto)}>{pronto ? 'Voltar a desenhar' : 'Pronta'}</button>
        {isHost && faltam.length > 0 && v.players.length > 1 && <button type="button" className="btn" id="onFutBandeiraSeguir" onClick={host.skip}>Seguir sem esperar</button>}
      </div>
      {v.players.length > 1 && <p className="mute" role="status" style={{ margin: 0 }} id="onFutBandeiraFaltam">{g.prontos.length} de {v.players.length} prontos.{faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}</p>}
    </section>
  );
}

// ---------- escalação, partida e fim ----------
function Montado({ v, g }: { v: RoomView; g: FutebolView }) {
  const isHost = v.me === v.hostId, hostNome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  const elencos = useEstavel(g.elencos), bolaE = useEstavel(g.bola);
  useArtes(); // as bandeiras chegam depois do estado
  const bandeiras = useEstavel<Bandeiras>([montado(canalBandeira(g.jogo, 0)), montado(canalBandeira(g.jogo, 1))]);
  const todos = useMemo(() => todosDe(elencos, bolaE), [elencos, bolaE]);
  const chegaram = useImagens(todos), torcida = useTorcida(todos, g.semente);
  // começou: as imagens param de mudar (trocar recomeçaria a cena)
  const [presas, setPresas] = useState<string[] | null>(null);
  if (g.passo === 'jogar' && !presas) setPresas(chegaram);
  const imgs = presas ?? chegaram, times = useEscalados(elencos, imgs), nomes = useMemo(() => times.flat().map(x => x.nome), [times]);
  if (g.passo === 'escala') {
    const pode = (t: Time) => g.lados[v.me] === t || (isHost && !v.players.some(p => g.lados[p.id] === t));
    return (
      <div className="stack" id="onFutEscala">
        <p className="mute fut-nota">Atributos sorteados pra esta partida. Toque em dois do seu time pra trocar de posição; o primeiro é o goleiro.</p>
        <div className="fut-dois">
          {([0, 1] as const).map(t => <Escalacao key={t} time={t} elenco={elencos[t]} imgs={t ? imgs.slice(elencos[0].length) : imgs} bandeira={bandeiras[t]} aoTrocar={pode(t) ? (a, b) => player.futTrocar(g.jogo, t, a, b) : undefined} />)}
        </div>
        {isHost
          ? <div className="bar host-ctl"><button type="button" className="btn main big" id="onFutJogar" onClick={host.next}>Apitar o começo</button><button type="button" className="btn" id="onFutRefazer" onClick={host.skip}>Voltar pros times</button></div>
          : <p className="mute">Esperando {hostNome} (host) apitar…</p>}
      </div>
    );
  }
  if (g.passo === 'fim' && g.resumo) {
    return (
      <div className="stack" id="onFutFim">
        <ResumoJogo f={g.resumo} nomes={nomes} />
        {g.placar.length > 1 && (
          <div className="panel stack"><h3 style={{ margin: 0 }}>Vitórias</h3>
            <ol className="fut-vitorias" id="onFutPlacar">{g.placar.map(p => <li key={p.id}><b>{p.nome}</b> <span>{p.pontos}</span></li>)}</ol>
          </div>
        )}
        {isHost ? <div className="bar host-ctl"><button type="button" className="btn main big" id="onFutDeNovo" onClick={host.next}>Jogar de novo</button></div> : <p className="mute">Esperando {hostNome} (host) continuar…</p>}
      </div>
    );
  }
  return <Partida v={v} g={g} times={times} bolaImg={bolaE ? imgs.at(-1) ?? '' : ''} bandeiras={bandeiras} torcida={torcida} isHost={isHost} />;
}

function Partida({ v, g, times, bolaImg, bandeiras, torcida, isHost }: { v: RoomView; g: FutebolView; times: ReturnType<typeof useEscalados>; bolaImg: string; bandeiras: Bandeiras; torcida: string[]; isHost: boolean }) {
  const n = times[0].length, campo = useMemo(() => campoPara(n), [n]);
  const eu = g.jogadores.findIndex(p => p.id === v.me);
  const meu = useMemo(() => (eu < 0 ? [] : [eu]), [eu]);
  const nomes = useEstavel(g.jogadores.map(p => p.nome)), placas = useEstavel(limparPlacas(g.regras.placas));
  const bolaNome = g.bola?.name ?? 'Bola', bola = useMemo(() => ({ nome: bolaNome, img: bolaImg }), [bolaNome, bolaImg]);
  const fontes = useMemo(() => (eu < 0 ? [] : ['tudo' as const]), [eu]);
  if (g.versao !== VERSAO_FUTEBOL) return <AvisoVersao />;
  return (
    <div className="fut-jogando" id="onFutJogo">
      <CampoFutebol campo={campo} times={times} bola={bola} semente={g.semente} placas={placas} bandeiras={bandeiras} torcida={torcida} fontes={fontes} meu={meu} nomes={nomes} aoComandar={(_, c) => futebolDaSala.comandar(c)} lerQuadro={futebolDaSala.quadro} />
      <div className="bol-rodape">
        <span className="mute">{eu < 0 ? 'Você está assistindo; entra na próxima.' : <>Você joga no <b>{NOME_TIME[g.jogadores[eu]!.time]}</b>.</>}</span>
        {isHost && <button type="button" className="btn mini" id="onFutEncerrar" onClick={host.skip}>Encerrar a partida</button>}
      </div>
    </div>
  );
}
