import { useEffect, useRef, useState } from 'react';
import type { AoVivoView, OnlineConfig, RoomView } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import { AV_RODADAS, AV_TEMPOS, avSettings, canalAoVivo } from '../../online/aovivo';
import { frColor, label } from '../../state/app';
import { resolveImg } from '../../customs/store';
import { FranchiseToggle, Segmented, Stepper, Switch } from '../../components/Controls';
import { Card } from '../../components/Card';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { useAgora } from '../adivinha/relogio';
import { useAplicarTracos, useReenviarAoVoltar } from './quadroVivo';
import { Mesa, Referencia } from './Referencia';
import { CampoNome } from './CampoNome';
import { Troca } from './Troca';
import './vivos.css';

const rodadasTxt = (n: number) => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;
const pontosTxt = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

/** Lobby do Ao vivo: franquias, rodadas (cada um desenha uma vez por rodada), tempo por desenho e dicas. */
export function AoVivoConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const a = avSettings(c.aovivo);
  const mudar = (p: Partial<OnlineConfig['aovivo']>) => set({ aovivo: { ...a, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onAvCfg">
        <div className="fr-toggles" id="onAvFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onAv_' + k} disabled={!isHost} checked={a.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || a.frs.includes(x)) : a.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>De onde saem os personagens a desenhar. Com várias, cada vez sorteia uma.</p>
      </div>
    );
  }
  return (
    <div className="stack" id="onAvRegras">
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onAvRodadas" ariaLabel="Rodadas" value={a.rodadas} min={AV_RODADAS.min} max={AV_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      <div className="row-label"><span>Tempo por desenho</span>
        <Segmented id="onAvTempo" ariaLabel="Tempo por desenho" value={a.tempo} disabled={!isHost} options={AV_TEMPOS.map(n => ({ value: n, label: `${n} s` }))} onChange={tempo => mudar({ tempo })} />
      </div>
      <Switch id="onAvDicas" title="Dicas" checked={a.dicas} disabled={!isHost} onChange={on => mudar({ dicas: on })}>
        Com o tempo passando, algumas letras do nome aparecem pra quem chuta.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Na sua vez, você desenha o personagem sorteado e os outros veem os traços chegando ao vivo e chutam o nome no chat.
        Quem acerta ganha pontos (quanto antes, mais: 10, 8, 6... até 4) e quem desenha ganha 2 por acerto. Em cada rodada, todo mundo desenha uma vez.
      </p>
    </div>
  );
}

export function resumoAoVivo(c: OnlineConfig): string {
  const a = avSettings(c.aovivo);
  const frs = a.frs.length ? a.frs.map(label).join(' + ') : 'marque uma franquia';
  return `Ao vivo · ${frs} · ${rodadasTxt(a.rodadas)} · ${a.tempo} s por desenho${a.dicas ? ' · com dicas' : ''}`;
}

function useResta(restante: number): number {
  const agora = useAgora();
  return Math.max(0, restante - Math.max(0, agora - online.recebido));
}

/** Dentro do Desenho: a partida da vez (o fim dela leva pra próxima partida do Desenho, não pro lobby). */
export type Dentro = { ultima: boolean } | undefined;

/** Partida: o quadro (de quem desenha, ou só de ver), a dica, o chat de chutes e o placar. */
export function AoVivoPlay({ v, dentro }: { v: RoomView; dentro?: Dentro }) {
  const g = v.game as AoVivoView;
  const isHost = v.me === v.hostId;
  const canal = g.canal ?? canalAoVivo(g.turno);
  const quadro = useRef<QuadroHandle>(null);
  useAplicarTracos(canal, quadro);
  const desenhando = g.passo === 'desenhar' && g.souDesenhista;
  // a conexão caiu e voltou: o que eu desenhei nesse tempo vai de novo
  useReenviarAoVoltar(canal, quadro, desenhando, v.me);
  const resta = useResta(g.restante);
  const seg = Math.ceil(resta / 1000);
  const nome = (id: string) => v.players.find(p => p.id === id)?.name ?? '?';
  if (g.passo === 'fim') return <Fim g={g} isHost={isHost} dentro={dentro} />;
  return (
    <div className="stack" id="onAv" data-passo={g.passo} data-turno={g.turno}>
      <p className="draft-round" id="onAvRodada">{!dentro && <>Rodada {g.rodada} de {g.rodadas} · </>}<span className="mute">vez de {nome(g.desenhista)}</span></p>
      <div className="vv-grade">
        <div className="stack">
          <div className="panel vv-faixa">
            {g.passo === 'revelar' && g.alvo
              ? <p className="vv-pedido" id="onAvEra">Era <b>{g.alvo.name}</b> <span className="vv-fr" style={{ ['--c' as string]: frColor(g.alvo.fr) }}>{label(g.alvo.fr)}</span>
                  <span className="mute"> · {g.acertos.length} de {g.chutadores} {g.chutadores === 1 ? 'acertou' : 'acertaram'}</span></p>
              : desenhando && g.alvo
                ? <p className="vv-pedido" id="onAvPedido">Desenhe: <b>{g.alvo.name}</b> <span className="vv-fr" style={{ ['--c' as string]: frColor(g.alvo.fr) }}>{label(g.alvo.fr)}</span></p>
                : <p className="vv-pedido" id="onAvDica"><span className="vv-dica">{g.acertei && g.alvo ? g.alvo.name : g.dica}</span>
                    <span className="vv-fr" style={{ ['--c' as string]: frColor(g.franquia) }}>{label(g.franquia)}</span></p>}
            {/* quem desenha troca o personagem enquanto ninguém acertou (quadro e dica recomeçam pra todos) */}
            {desenhando && g.troca && <Troca t={g.troca} id="onAvTroca" acabou="Sem trocas nesta vez" />}
            <span className="grow" />
            {g.passo === 'desenhar' && <span className={'vv-seg' + (seg <= 10 ? ' pouco' : '')} id="onAvTempoResta">{seg} s</span>}
          </div>
          {/* quem desenha (e todos, na revelação) vê o personagem do lado; o clique amplia */}
          <Mesa lado={g.alvo && (desenhando || g.passo === 'revelar')
            ? <Referencia legenda={g.alvo.name}><img className="ref-img" id="onAvRef" src={resolveImg(g.alvo.img)} alt="" draggable={false} /></Referencia>
            : undefined}>
            {/* um quadro por canal: a vez nova, ou o personagem trocado, começa limpo */}
            <Quadro key={canal} id="onAvQuadro" ref={quadro} autor={v.me} somenteVer={!desenhando} disabled={!desenhando}
              onOperacao={desenhando ? op => player.ops(canal, [op]) : undefined} />
          </Mesa>
          {isHost && (
            <div className="bar host-ctl">
              <button className="btn" id="onAvPular" onClick={host.skip}>{g.passo === 'desenhar' ? 'Revelar agora' : 'Próxima vez'}</button>
            </div>
          )}
        </div>
        <Chute g={g} me={v.me} />
      </div>
      <Placar placar={g.placar} me={v.me} acertos={g.acertos.map(a => a.id)} desenhista={g.desenhista} />
    </div>
  );
}

/** O chat de chutes: chute errado aparece pra todos, acerto aparece sem o nome, "quase" só pra quem chutou. */
function Chute({ g, me }: { g: AoVivoView; me: string }) {
  const [txt, setTxt] = useState('');
  const lista = useRef<HTMLOListElement>(null);
  const ultimo = g.msgs[g.msgs.length - 1]?.n ?? 0;
  useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ultimo]);
  const sabe = g.souDesenhista || g.acertei || g.passo !== 'desenhar';
  const mandar = () => {
    const t = txt.trim();
    if (!t) return;
    player.palpite(g.turno, t);
    setTxt('');
  };
  return (
    <aside className="panel vv-chat" id="onAvChat" aria-label="Chutes">
      <h3 style={{ margin: 0 }}>Chutes</h3>
      <ol ref={lista} className="vv-msgs" aria-live="polite">
        {g.msgs.map(m => (
          <li key={m.n} className={m.tipo + (m.de === me ? ' eu' : '')}>
            {m.tipo === 'acerto' || (m.tipo === 'chat' && !m.de)
              ? <span>{m.texto}</span>
              : <><b>{m.nome}</b> <span>{m.texto}</span>{m.tipo === 'quase' && <span className="tag">quase!</span>}{m.tipo === 'sabe' && <span className="tag">só quem sabe vê</span>}</>}
          </li>
        ))}
      </ol>
      <form className="vv-chat-campo" onSubmit={e => { e.preventDefault(); mandar(); }}>
        {/* chutando: os nomes da franquia da vez como sugestão (a sugestão escolhida já vai como chute) */}
        <CampoNome id="onAvChute" frs={g.franquia ? [g.franquia] : []} ligado={g.passo === 'desenhar' && !sabe && !g.assisto && !!g.franquia} acima
          valor={txt} mudar={setTxt} escolher={nome => { player.palpite(g.turno, nome); setTxt(''); }} max={120} autoFocus={!g.souDesenhista}
          placeholder={g.passo !== 'desenhar' ? 'Mensagem' : sabe ? 'Conversa (só quem já sabe vê)' : g.assisto ? 'Você entrou no meio: assista esta vez' : 'Chute o nome…'} rotulo="Chute" />
        <button type="submit" className="btn" id="onAvEnviar" disabled={!txt.trim()}>Enviar</button>
      </form>
    </aside>
  );
}

export function Placar({ placar, me, acertos = [], desenhista }: { placar: { id: string; nome: string; pontos: number }[]; me: string; acertos?: string[]; desenhista?: string }) {
  const max = Math.max(0, ...placar.map(p => p.pontos));
  return (
    <div className="panel stack" id="onVvPlacar">
      <h3 style={{ margin: 0 }}>Placar</h3>
      <ol className="vv-placar">
        {placar.map((p, i) => (
          <li key={p.id} data-nome={p.nome} className={(max > 0 && p.pontos === max ? 'lider' : '') + (acertos.includes(p.id) ? ' acertou' : '')}>
            <span className="pos">{i + 1}º</span>
            <span className="nm">{p.nome}{p.id === me && <span className="mute"> (você)</span>}{p.id === desenhista && <span className="tag">desenhando</span>}{acertos.includes(p.id) && <span className="tag ok">✓ acertou</span>}</span>
            <b>{p.pontos}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Fim({ g, isHost, dentro }: { g: AoVivoView; isHost: boolean; dentro?: Dentro }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  const lideres = g.placar.filter(p => p.pontos === max && max > 0).map(p => p.nome);
  return (
    <div className="stack" id="onAv" data-passo="fim">
      <div className="panel stack" id="onAvFinal">
        <h3 style={{ margin: 0 }}>
          {dentro ? 'Todo mundo desenhou: fim do Ao vivo nesta partida.'
            : lideres.length === 0 ? 'Ninguém fez ponto.' : lideres.length === 1 ? `${lideres[0]} venceu com ${pontosTxt(max)}!` : `Empate entre ${lideres.join(' e ')}, com ${pontosTxt(max)}!`}
        </h3>
        {isHost && !dentro && <p className="mute" style={{ margin: 0, fontSize: 13 }}>Volte ao lobby pra jogar de novo.</p>}
        {dentro && (isHost
          ? <div className="bar host-ctl"><button className="btn main big" id="onAvProxima" onClick={host.next}>{dentro.ultima ? 'Ver o placar final' : 'Próxima partida'}</button></div>
          : <p className="mute" style={{ margin: 0 }}>Esperando o host seguir pra próxima partida…</p>)}
      </div>
      <Placar placar={g.placar} me="" />
      {g.historico.length > 0 && (
        <div className="panel stack">
          <h3 style={{ margin: 0 }}>O que foi desenhado</h3>
          <div className="vv-hist">
            {g.historico.map(h => (
              <Card key={h.turno} it={h.alvo} index={0} isStatic hideKey extra={<span className="crown">{h.desenhista}</span>}>
                <span className="mute" style={{ fontSize: 12 }}>{h.acertos} {h.acertos === 1 ? 'acerto' : 'acertos'}</span>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
