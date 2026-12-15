import { useState } from 'react';
import type { BatizadoView, OnlineConfig, RoomView } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import { BAT_BONUS, BAT_BONUS_FINAL, BAT_MIN_JOGADORES, BAT_RODADAS, BAT_TEMPOS, MAX_BATIZADO, batSettings } from '../../online/batizado';
import { frColor, label } from '../../state/app';
import { resolveImg } from '../../customs/store';
import { FranchiseToggle, Segmented, Stepper, Switch } from '../../components/Controls';
import { Card } from '../../components/Card';
import { SpinButton } from '../../components/SpinButton';
import { useAgora } from '../adivinha/relogio';
import { useSpinAnim } from './useSpinAnim';
import './batizado.css';
import './envio.css';

const rodadasTxt = (n: number) => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;
const pontosTxt = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;
const votosTxt = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`;
const tempoTxt = (n: number) => (n > 0 ? `${n} s` : 'Sem limite');
const aspas = (s: string) => `“${s}”`;

/** Lobby do Batizado: franquias (dá pra misturar), rodadas, tempo pra escrever e voto secreto (só o host muda). */
export function BatizadoConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const b = batSettings(c.batizado);
  const mudar = (p: Partial<OnlineConfig['batizado']>) => set({ batizado: { ...b, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onBatCfg">
        <div className="fr-toggles" id="onBatFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onBat_' + k} disabled={!isHost} checked={b.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || b.frs.includes(x)) : b.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>
          Marque uma ou mais. Com várias, cada rodada sorteia de qual delas vem o bicho. O nome de verdade só aparece no fim da rodada.
        </p>
      </div>
    );
  }
  return (
    <div className="stack" id="onBatRegras">
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onBatRodadas" ariaLabel="Rodadas" value={b.rodadas} min={BAT_RODADAS.min} max={BAT_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      <div className="row-label"><span>Tempo pra escrever</span>
        <Segmented id="onBatTempo" ariaLabel="Tempo pra escrever" value={b.tempo} disabled={!isHost} options={BAT_TEMPOS.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempo => mudar({ tempo })} />
      </div>
      <Switch id="onBatSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado de cada duelo mostra só a contagem, sem quem votou em quem.
      </Switch>
      <Switch id="onBatRoleta" title="Roleta nos duelos" checked={c.roulette} disabled={!isHost} onChange={on => set({ roulette: on })}>
        O host pode girar a roleta num duelo em vez de esperar os votos. Empate, ou duelo sem ninguém pra votar, sempre vai pra roleta, ligado ou não.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Todo mundo vê o mesmo bicho e escreve um nome pra ele. Depois os nomes se enfrentam no mata-mata, sem dizer de quem é cada um:
        todo mundo vota em cada duelo, inclusive no próprio nome. Empate vai pra roleta. Cada voto vale 1 ponto e o nome campeão da rodada ganha mais {BAT_BONUS}.
        No fim, os campeões de cada rodada se enfrentam na final dos campeões, e o vencedor ganha mais {BAT_BONUS_FINAL}.
        Precisa de pelo menos {BAT_MIN_JOGADORES} jogadores.
      </p>
    </div>
  );
}

/** Resumo do lobby: "Batizado · Pokémon + Digimon · 3 rodadas · 60 s pra escrever". */
export function resumoBatizado(c: OnlineConfig): string {
  const b = batSettings(c.batizado);
  const frs = b.frs.length ? b.frs.map(label).join(' + ') : 'marque uma franquia';
  return `Batizado · ${frs} · ${rodadasTxt(b.rodadas)} · ${b.tempo > 0 ? `${b.tempo} s pra escrever` : 'sem limite de tempo'}`;
}

/** Partida: o bicho, o campo do nome, os duelos, o campeão da rodada e o placar. */
export function BatizadoPlay({ v }: { v: RoomView }) {
  const g = v.game as BatizadoView;
  // a roleta do duelo anima igual em todos os aparelhos; até ela parar, nem o duelo nem a chave dizem quem venceu
  const anim = useSpinAnim(g.duelo?.resultado?.giro ?? null, v.code);
  const girando = !!g.duelo?.resultado && !anim.done;
  const isHost = v.me === v.hostId;
  const nome = (id: string) => v.players.find(p => p.id === id)?.name ?? '?';
  const etapa = g.passo === 'nomear' ? 'Dê um nome pro bicho' : g.passo === 'duelo' || g.passo === 'final' ? (g.duelo?.titulo ?? 'Duelos') : g.passo === 'resultado' ? 'Campeão da rodada' : '';
  return (
    <div className="stack" id="onBat" data-passo={g.passo} data-rodada={g.rodada}>
      <p className="draft-round" id="onBatRodada">
        {g.passo === 'fim' ? 'Placar final' : g.passo === 'final' ? 'Final dos campeões' : <>Rodada {g.rodada} de {g.rodadas}</>}
        {etapa && <> · <span className="mute" id="onBatEtapa">{etapa}</span></>}
      </p>
      {g.passo !== 'fim' && g.passo !== 'final' && <Bicho g={g} />}
      {g.passo === 'nomear' && <Nomear key={g.rodada} g={g} isHost={isHost} />}
      {(g.passo === 'duelo' || g.passo === 'final') && g.duelo && <Duelo v={v} g={g} d={g.duelo} anim={anim} isHost={isHost} host={nome(v.hostId)} />}
      {g.passo === 'resultado' && <Resultado g={g} isHost={isHost} host={nome(v.hostId)} />}
      {g.passo === 'fim' && <Final g={g} isHost={isHost} />}
      {g.passo !== 'nomear' && g.chave.length > 0 && <Chave g={g} girando={girando} />}
      <Placar g={g} me={v.me} />
    </div>
  );
}

/** A imagem do bicho; no resultado, quem ele é de verdade. */
function Bicho({ g }: { g: BatizadoView }) {
  return (
    <figure className="bat-bicho" id="onBatBicho" style={{ ['--c' as string]: frColor(g.fr) }}>
      <img src={resolveImg(g.img)} alt="" draggable={false} />
      <figcaption>
        <span className="fr">{label(g.fr)}</span>
        {g.real && <span id="onBatReal">Na verdade é <b>{g.real.name}</b></span>}
      </figcaption>
    </figure>
  );
}

/** Contagem do tempo pra escrever (a partir da última visão que chegou do host). */
function Relogio({ g }: { g: BatizadoView }) {
  const agora = useAgora();
  const resta = Math.max(0, g.restante - Math.max(0, agora - online.recebido));
  const seg = Math.ceil(resta / 1000);
  return <span className={'bat-seg' + (seg <= 10 ? ' pouco' : '')} id="onBatTempoResta">{seg} s</span>;
}

function Nomear({ g, isHost }: { g: BatizadoView; isHost: boolean }) {
  const [txt, setTxt] = useState(g.meu ?? '');
  const enviar = () => { if (txt.trim()) player.nome(g.rodada, txt); };
  return (
    <div className="panel stack bat-nomear" id="onBatNomear">
      <form className="bat-campo" onSubmit={e => { e.preventDefault(); enviar(); }}>
        <input type="text" id="onBatNome" value={txt} maxLength={MAX_BATIZADO} autoComplete="off" autoFocus
          placeholder="Que nome você daria pra ele?" aria-label="Nome pro bicho" onChange={e => setTxt(e.target.value)} />
        <button type="submit" className={'btn' + (g.meu && txt.trim() === g.meu ? ' envio-ok' : ' main')} id="onBatEnviar" disabled={!txt.trim() || txt.trim() === g.meu}>
          {!g.meu ? 'Batizar' : txt.trim() === g.meu ? '✓ Batizado' : 'Trocar'}
        </button>
      </form>
      <p className="bat-status" role="status">
        {g.meu ? <span id="onBatMeu" key={g.meu} className="envio-aviso">✓ Valendo: <b>{aspas(g.meu)}</b>
            <span className="mute">{txt.trim() && txt.trim() !== g.meu ? ' · aperte Trocar pra valer o novo' : ' (dá pra trocar até a fase fechar)'}</span></span> : <span>Ninguém vê o seu nome até os duelos, e mesmo lá ele aparece sem o autor.</span>}
        <span className="grow" />
        <span className="mute" id="onBatProntos">Mandaram {g.prontos} de {g.total}</span>
        {g.tempo > 0 && <Relogio g={g} />}
      </p>
      {isHost && (
        <div className="bar host-ctl">
          <button className="btn" id="onBatEncerrar" title="Os duelos começam com os nomes que já chegaram" onClick={host.skip}>Encerrar e ir pros duelos</button>
        </div>
      )}
    </div>
  );
}

function Duelo({ v, g, d, anim, isHost, host: hostNome }: {
  v: RoomView; g: BatizadoView; d: NonNullable<BatizadoView['duelo']>; anim: ReturnType<typeof useSpinAnim>; isHost: boolean; host: string;
}) {
  const r = d.resultado;
  // com roleta (empate, ninguém pra votar ou a do host), o resultado só aparece quando ela para
  const show = !!r && anim.done;
  const posso = d.possoVotar ?? !d.souAutor;
  // último duelo da rodada: a fase atual é um duelo só, sem ninguém de folga
  const ultima = g.chave[g.chave.length - 1];
  const final = !!ultima && ultima.duelos.length === 1 && !ultima.folga;
  return (
    <div className="stack" id="onBatDuelo" data-seq={d.seq}>
      <div className="bat-arena">
        {d.nomes.map((n, i) => {
          const lado = i as 0 | 1;
          const cls = ['bat-nome', d.mine === lado && 'mine', anim.lit === lado && 'lit', anim.picked === lado && 'picked', show && (r!.w === lado ? 'win' : 'lose')].filter(Boolean).join(' ');
          return (
            <div key={i} className="bat-lado">
              {i > 0 && <span className="vs">VS</span>}
              <button type="button" className={cls + (d.bichos ? ' com-bicho' : '')} data-lado={lado} disabled={!!r || !posso} onClick={() => player.vote(d.seq, lado)}>
                {d.bichos && <img className="bat-mini" src={resolveImg(d.bichos[lado].img)} alt="" draggable={false} />}
                <span className="n">{aspas(n)}</span>
                {d.bichos && <span className="real">{d.bichos[lado].name} <span className="fr" style={{ ['--c' as string]: frColor(d.bichos[lado].fr) }}>{label(d.bichos[lado].fr)}</span></span>}
                {d.autores && (d.bichos || show) && <span className="autor">de {d.autores[lado]}</span>}
                {d.mine === lado && !r && <span className="tag">seu voto</span>}
                {show && <span className="info">
                  <b>{votosTxt(r!.votos[lado])}</b>
                  {r!.quem && r!.quem[lado].length > 0 && <span className="who">{r!.quem[lado].join(', ')}</span>}
                </span>}
              </button>
            </div>
          );
        })}
      </div>
      <div className="vote-info" id="onBatVoto" role="status">
        {!r && <p style={{ margin: 0 }}>
          {!posso ? 'Você entrou no meio do duelo: vota no próximo.' : d.mine === null ? 'Vote no melhor nome (1 ou 2 no teclado).' : 'Voto registrado (dá pra trocar até todos votarem).'}{' '}
          <span className="mute">Votaram {d.votaram} de {d.podem}.</span>
        </p>}
        {r && !show && <p style={{ margin: 0 }} id="onBatGirando"><b>
          {r.como === 'roleta' ? 'O host girou a roleta…' : r.como === 'empate' ? 'Empate! A roleta decide…' : 'Ninguém pode votar neste duelo: a roleta decide…'}
        </b></p>}
        {show && <p style={{ margin: 0 }} id="onBatResultado">
          <b>{aspas(d.nomes[r!.w])}</b>{d.autores && <>, de {d.autores[r!.w]},</>}{' '}
          {r!.como === 'votos' && `venceu com ${votosTxt(r!.votos[r!.w])}.`}
          {r!.como === 'empate' && 'venceu na roleta, depois de um empate.'}
          {r!.como === 'sorteio' && 'venceu na roleta (ninguém podia votar neste duelo).'}
          {r!.como === 'roleta' && 'foi escolhido pela roleta do host.'}
        </p>}
      </div>
      {isHost
        ? <div className="bar host-ctl">
            {!r && d.podem > 0 && <button className="btn" id="onBatFechar" title="Fecha a votação com os votos que já tem" onClick={host.close}>Encerrar votação</button>}
            {!r && v.cfg.roulette && <SpinButton onSpin={host.spin} disabled={false} />}
            {r && !show && <span className="mute">girando…</span>}
            {show && <button className="btn main" id="onBatProximo" onClick={host.next}>{!final ? 'Próximo duelo' : g.passo === 'final' ? 'Ver o campeão dos campeões' : 'Ver o campeão'}</button>}
          </div>
        : show && <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
    </div>
  );
}

function Resultado({ g, isHost, host: hostNome }: { g: BatizadoView; isHost: boolean; host: string }) {
  const ultima = g.rodada >= g.rodadas;
  const campeoes = g.historico.filter(h => h.nome).length;
  return (
    <div className="panel stack bat-resultado" id="onBatCampeao">
      {g.campeao
        ? <p className="bat-campeao"><span className="crown">♛</span> <b id="onBatCampeaoNome">{aspas(g.campeao.nome)}</b> <span className="mute">de {g.campeao.autor} · +{BAT_BONUS} pontos</span></p>
        : <p className="bat-campeao mute">Ninguém deu nome nesta rodada.</p>}
      {g.todos && g.todos.length > 0 && (
        <ul className="bat-todos" id="onBatTodos" aria-label="Todos os nomes">
          {g.todos.map((t, i) => <li key={i}><b>{aspas(t.nome)}</b> <span className="mute">de {t.autor}</span></li>)}
        </ul>
      )}
      {isHost
        ? <div className="bar host-ctl"><button className="btn main big" id="onBatProxima" onClick={host.next}>{!ultima ? 'Próxima rodada' : campeoes >= 2 ? 'Ir pra final dos campeões' : 'Ver o placar final'}</button></div>
        : <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
    </div>
  );
}

/** A chave da rodada: as fases, com o vencedor de cada duelo em destaque. */
function Chave({ g, girando }: { g: BatizadoView; girando: boolean }) {
  const ultima = g.chave.length - 1;
  return (
    <details className="panel" id="onBatChave" open>
      <summary><b>{g.passo === 'final' || g.passo === 'fim' ? 'Chave da final dos campeões' : 'Chave da rodada'}</b></summary>
      <div className="bat-chave">
        {g.chave.map((e, i) => (
          <div key={i} className="bat-fase">
            <h4>{e.titulo}</h4>
            <ul>
              {e.duelos.map((y, j) => {
                // o duelo da vez, com a roleta girando: ainda sem vencedor
                const x = girando && i === ultima && j === (g.atual ?? -1) ? { ...y, w: null } : y;
                return (
                <li key={j}>
                  <span className={x.w === 0 ? 'w' : x.w === 1 ? 'l' : ''}>{aspas(x.a)}</span>
                  <span className="mute"> × </span>
                  <span className={x.w === 1 ? 'w' : x.w === 0 ? 'l' : ''}>{aspas(x.b)}</span>
                </li>
                );
              })}
              {e.folga && <li className="mute">{aspas(e.folga)} passou direto</li>}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

function Placar({ g, me }: { g: BatizadoView; me: string }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  return (
    <div className="panel stack" id="onBatPlacar">
      <h3 style={{ margin: 0 }}>Placar</h3>
      <ol className="bat-placar">
        {g.placar.map((p, i) => (
          <li key={p.id} data-nome={p.nome} className={max > 0 && p.pontos === max ? 'lider' : undefined}>
            <span className="pos">{i + 1}º</span><span className="nm">{p.nome}{p.id === me && <span className="mute"> (você)</span>}</span><b>{p.pontos}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Final({ g, isHost }: { g: BatizadoView; isHost: boolean }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  const lideres = g.placar.filter(p => p.pontos === max && max > 0).map(p => p.nome);
  const cf = g.campeaoFinal ?? null;
  return (
    <div className="stack">
      {cf && (
        <div className="panel stack bat-grande" id="onBatCampeaoFinal">
          <h3 style={{ margin: 0 }}><span className="crown">♛</span> Campeão dos campeões</h3>
          <div className="bat-grande-carta">
            <Card it={cf.bicho} index={0} isStatic hideKey extra={<span className="crown">{aspas(cf.nome)}</span>} />
          </div>
          <p style={{ margin: 0 }}><b>{aspas(cf.nome)}</b>, de {cf.autor}, da rodada {cf.rodada} · +{BAT_BONUS_FINAL} pontos</p>
        </div>
      )}
      <div className="panel stack" id="onBatFinal">
        <h3 style={{ margin: 0 }}>
          {lideres.length === 0 ? 'Ninguém fez ponto.' : lideres.length === 1 ? `${lideres[0]} venceu com ${pontosTxt(max)}!` : `Empate entre ${lideres.join(' e ')}, com ${pontosTxt(max)}!`}
        </h3>
        {isHost && <p className="mute" style={{ margin: 0, fontSize: 13 }}>Volte ao lobby pra jogar de novo.</p>}
      </div>
      {g.historico.length > 0 && (
        <div className="panel stack" id="onBatHistorico">
          <h3 style={{ margin: 0 }}>Os campeões de cada rodada</h3>
          <div className="bat-hist">
            {g.historico.map(h => (
              <Card key={h.rodada} it={h.bicho} index={0} isStatic hideKey cls={cf && cf.rodada === h.rodada ? 'win' : undefined}
                extra={<span className="crown">{h.nome ? aspas(h.nome) : 'sem nome'}</span>}>
                <span className="bat-hist-autor mute">{h.nome ? `de ${h.autor}` : 'ninguém deu nome'}</span>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
