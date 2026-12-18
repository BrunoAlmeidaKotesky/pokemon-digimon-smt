// Camiseta (online): desenhar e escrever à vontade, montar camisetas com a mistura dos outros e o desafio votado.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CamIdeia, CamisaView, CamisetaView, OnlineConfig, RoomView } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import {
  CAM_CORES, CAM_DUAS_ATE, CAM_MAO, CAM_MIN_JOGADORES, CAM_PONTOS, CAM_RODADAS, CAM_TEMPOS_DESENHO, CAM_TEMPOS_FRASE, CAM_TEMPOS_MONTAR,
  CAM_TROCAS, MAX_FRASE, PARTIDA_CAM, camSettings, limparFrase,
} from '../../online/camiseta';
import { arte, useArtes } from '../../online/artes';
import { frColor, label } from '../../state/app';
import { resolveImg } from '../../customs/store';
import { FranchiseToggle, Segmented, Stepper, Switch } from '../../components/Controls';
import { SpinButton } from '../../components/SpinButton';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { comFiltros } from '../../filtros/listas';
import { useAgora } from '../adivinha/relogio';
import { useSpinAnim } from './useSpinAnim';
import { Mesa, Referencia } from './Referencia';
import { Estampa } from './Estampa';
import './camiseta.css';
import './envio.css';

const rodadasTxt = (n: number) => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;
const pontosTxt = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;
const votosTxt = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`;
const tempoTxt = (n: number) => (n > 0 ? `${n} s` : 'Sem limite');
const aspas = (s: string) => `“${s}”`;
const src = (c: { desenho: string }) => arte(PARTIDA_CAM, c.desenho);

/** Lobby da Camiseta: franquias das ideias (com o filtro), rodadas, tempo de cada fase, voto secreto e roleta. */
export function CamisetaConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const t = camSettings(c.camiseta);
  const mudar = (p: Partial<OnlineConfig['camiseta']>) => set({ camiseta: { ...t, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onCamCfg">
        <div className="fr-toggles" id="onCamFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onCam_' + k} disabled={!isHost} checked={t.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || t.frs.includes(x)) : t.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <FiltroFranquias id="onCamFiltro" frs={t.frs} filtros={t.filtros} disabled={!isHost} onMudar={f => set({ camiseta: comFiltros(t, f) })} />
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>
          De onde saem os personagens das ideias pra desenhar e escrever. As ideias são só pra inspirar: o desenho e a frase são livres.
        </p>
      </div>
    );
  }
  return (
    <div className="stack" id="onCamRegras">
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onCamRodadas" ariaLabel="Rodadas" value={t.rodadas} min={CAM_RODADAS.min} max={CAM_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      <div className="row-label"><span>Tempo pra desenhar</span>
        <Segmented id="onCamTempoDesenho" ariaLabel="Tempo pra desenhar" value={t.tempoDesenho} disabled={!isHost}
          options={CAM_TEMPOS_DESENHO.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoDesenho => mudar({ tempoDesenho })} />
      </div>
      <div className="row-label"><span>Tempo pra escrever</span>
        <Segmented id="onCamTempoFrase" ariaLabel="Tempo pra escrever" value={t.tempoFrase} disabled={!isHost}
          options={CAM_TEMPOS_FRASE.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoFrase => mudar({ tempoFrase })} />
      </div>
      <div className="row-label"><span>Tempo pra montar</span>
        <Segmented id="onCamTempoMontar" ariaLabel="Tempo pra montar" value={t.tempoMontar} disabled={!isHost}
          options={CAM_TEMPOS_MONTAR.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoMontar => mudar({ tempoMontar })} />
      </div>
      <Switch id="onCamSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado de cada duelo mostra só a contagem, sem quem votou em quem.
      </Switch>
      <Switch id="onCamRoleta" title="Roleta nos duelos" checked={c.roulette} disabled={!isHost} onChange={on => set({ roulette: on })}>
        O host pode girar a roleta num duelo em vez de esperar os votos. Empate sempre vai pra roleta, ligado ou não.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Cada rodada: todo mundo desenha quantos desenhos quiser e escreve quantas frases quiser. Depois cada um recebe uma mistura
        de {CAM_MAO} desenhos e {CAM_MAO} frases dos outros (dá pra pedir outra mistura {CAM_TROCAS} vezes) e estampa a camiseta,
        escolhendo a cor ({CAM_DUAS_ATE} jogadores ou menos: 2 camisetas cada). Aí vem o desafio: a camiseta que vence o duelo
        fica e enfrenta a próxima; todo mundo vota, sem saber quem fez o quê. Campeãs da rodada: a última de pé e a de mais
        vitórias seguidas. No fim, as campeãs fazem a final. Pontos: cada duelo vencido dá {CAM_PONTOS.duelo.montou} a quem
        montou, {CAM_PONTOS.duelo.desenho} a quem desenhou e {CAM_PONTOS.duelo.frase} a quem escreveu; cada campeã da rodada dá
        mais {CAM_PONTOS.rodada.montou}/{CAM_PONTOS.rodada.desenho}/{CAM_PONTOS.rodada.frase}, e a campeã da final,
        mais {CAM_PONTOS.final.montou}/{CAM_PONTOS.final.desenho}/{CAM_PONTOS.final.frase}. Precisa de pelo menos {CAM_MIN_JOGADORES} jogadores.
      </p>
    </div>
  );
}

/** Resumo do lobby: "Camiseta · ideias de Pokémon + Digimon · 2 rodadas · desenhar 120 s, escrever 60 s, montar 60 s". */
export function resumoCamiseta(c: OnlineConfig): string {
  const t = camSettings(c.camiseta);
  const frs = t.frs.length ? `ideias de ${t.frs.map(label).join(' + ')}` : 'marque uma franquia';
  const tp = (n: number) => (n > 0 ? `${n} s` : 'sem limite');
  return `Camiseta · ${frs} · ${rodadasTxt(t.rodadas)} · desenhar ${tp(t.tempoDesenho)}, escrever ${tp(t.tempoFrase)}, montar ${tp(t.tempoMontar)}${resumoDoFiltro(t.frs, t.filtros)}`;
}

const ETAPA: Record<CamisetaView['passo'], string> = {
  desenhar: 'Desenhe', escrever: 'Escreva frases', montar: 'Monte as camisetas', duelo: '', resultado: 'Campeãs da rodada', final: '', fim: '',
};

/** Partida: as fases da rodada, o desafio, as campeãs e o placar. */
export function CamisetaPlay({ v }: { v: RoomView }) {
  useArtes();
  const g = v.game as CamisetaView;
  const isHost = v.me === v.hostId;
  const nome = (id: string) => v.players.find(p => p.id === id)?.name ?? '?';
  const etapa = g.duelo ? g.duelo.titulo : ETAPA[g.passo];
  return (
    <div className="stack" id="onCam" data-passo={g.passo} data-rodada={g.rodada}>
      <p className="draft-round" id="onCamRodada">
        {g.passo === 'fim' ? 'Fim de jogo' : g.passo === 'final' ? 'Final das campeãs' : <>Rodada {g.rodada} de {g.rodadas}</>}
        {etapa && <> · <span className="mute" id="onCamEtapa">{etapa}</span></>}
      </p>
      {g.passo === 'desenhar' && (g.participo ? <Desenhar key={g.rodada} g={g} me={v.me} isHost={isHost} /> : <Assiste g={g} isHost={isHost} />)}
      {g.passo === 'escrever' && (g.participo ? <Escrever key={g.rodada} g={g} me={v.me} isHost={isHost} /> : <Assiste g={g} isHost={isHost} />)}
      {g.passo === 'montar' && <Montar key={g.rodada} g={g} isHost={isHost} />}
      {(g.passo === 'duelo' || g.passo === 'final') && g.duelo && <Duelo key={g.duelo.seq} v={v} g={g} d={g.duelo} isHost={isHost} host={nome(v.hostId)} />}
      {g.passo === 'resultado' && <Resultado g={g} isHost={isHost} host={nome(v.hostId)} />}
      {g.passo === 'fim' && <Fim g={g} isHost={isHost} />}
      <Placar g={g} me={v.me} />
    </div>
  );
}

/** Quanto falta (ms) no relógio da fase, a partir da última visão do host; null = sem limite. */
function useResta(g: CamisetaView): number | null {
  const agora = useAgora();
  return g.relogio ? Math.max(0, g.restante - Math.max(0, agora - online.recebido)) : null;
}

/** Faixa de cima das fases de criar: o que fazer, quantos terminaram, o relógio; e o "Encerrar" do host. */
function Faixa({ g, isHost, resta, children }: { g: CamisetaView; isHost: boolean; resta: number | null; children?: ReactNode }) {
  const seg = resta === null ? null : Math.ceil(resta / 1000);
  const feito = g.passo === 'montar' ? 'Montaram' : 'Terminaram';
  const encerrar = g.passo === 'desenhar' ? 'Encerrar os desenhos' : g.passo === 'escrever' ? 'Encerrar as frases' : 'Encerrar a montagem';
  return (
    <>
      <div className="panel cam-faixa">
        {children}
        <span className="grow" />
        {g.encerrando && <span className="cam-aviso">O host encerrou: mande o que fez!</span>}
        <span className="mute" id="onCamStatus">{feito} {g.feitos} de {g.total}</span>
        {seg !== null && <span className={'cam-seg' + (seg <= 10 ? ' pouco' : '')} id="onCamTempoResta">{seg} s</span>}
      </div>
      {isHost && (
        <div className="bar host-ctl">
          <button className="btn" id="onCamEncerrar" disabled={g.encerrando || (resta !== null && resta <= 0)} title="Todo mundo tem 3 segundos pra mandar o que fez" onClick={host.skip}>
            {g.encerrando ? 'Encerrando…' : encerrar}
          </button>
        </div>
      )}
    </>
  );
}

/** Quem entrou no meio da rodada: assiste e joga a partir da próxima. */
function Assiste({ g, isHost }: { g: CamisetaView; isHost: boolean }) {
  const resta = useResta(g);
  return (
    <div className="stack">
      <Faixa g={g} isHost={isHost} resta={resta}><p className="cam-pedido">{g.passo === 'desenhar' ? 'Todo mundo está desenhando.' : g.passo === 'escrever' ? 'Todo mundo está escrevendo frases.' : 'Todo mundo está montando camisetas.'}</p></Faixa>
      <p className="note" id="onCamAssiste">Você entrou no meio desta rodada: assista e jogue a partir da próxima. Nos duelos, você já vota.</p>
    </div>
  );
}

/**
 * Uma ideia pra inspirar (o personagem sorteado e o texto). Quem mostra controla qual: guardar um desenho (ou uma frase)
 * passa pra próxima, e "Outra ideia" também.
 */
function Ideia({ ideias, tipo, indice, outra }: { ideias: CamIdeia[]; tipo: 'desenho' | 'frase'; indice: number; outra: () => void }) {
  const x = ideias[indice % Math.max(1, ideias.length)];
  if (!x) return null;
  const id = tipo === 'desenho' ? 'onCamIdeia' : 'onCamIdeiaFrase';
  return (
    <div className={'cam-ideia ' + tipo} id={id}>
      {x.alvo && (
        <Referencia legenda={x.alvo.name}>
          <img className="ref-img" src={resolveImg(x.alvo.img)} alt="" draggable={false} />
        </Referencia>
      )}
      <div className="cam-ideia-txt">
        <p className="cam-ideia-p"><span className="mute">Ideia:</span> <b id={id + 'Texto'}>{x.texto}</b>
          {x.alvo && <span className="cam-fr" style={{ ['--c' as string]: frColor(x.alvo.fr) }}>{label(x.alvo.fr)}</span>}</p>
        <p className="mute cam-ideia-nota">{tipo === 'desenho' ? 'É só uma ideia: desenhe o que quiser.' : 'É só uma ideia: escreva o que quiser.'}</p>
        {ideias.length > 1 && <button type="button" className="btn" id={id + 'Outra'} onClick={outra}>Outra ideia</button>}
      </div>
    </div>
  );
}

/** Qual ideia está na tela: anda com cada desenho ou frase guardada e com "Outra ideia"; volta a 0 na rodada nova. */
function useIndiceDaRodada(rodada: number): [number, () => void] {
  const [estado, setEstado] = useState({ rodada, i: 0 });
  const i = estado.rodada === rodada ? estado.i : 0;
  return [i, () => setEstado({ rodada, i: i + 1 })];
}

function Desenhar({ g, me, isHost }: { g: CamisetaView; me: string; isHost: boolean }) {
  const quadro = useRef<QuadroHandle>(null);
  const [vazio, setVazio] = useState(true);
  // os desenhos que eu guardei nesta rodada (só neste aparelho, pras miniaturas)
  const [feitos, setFeitos] = useState<string[]>([]);
  const [ideia, proxima] = useIndiceDaRodada(g.rodada);
  const auto = useRef(false);
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  const pronto = g.prontos.includes(me);
  const cheio = g.meusDesenhos >= g.maxDesenhos;
  const guardar = () => {
    const q = quadro.current;
    if (!q || q.vazio() || cheio) return;
    const data = q.exportar();
    player.camDesenho(g.rodada, data);
    setFeitos(f => [...f, data]);
    q.limpar();
    setVazio(true);
    proxima();
  };
  // o tempo acabando: guarda o que estiver no quadro
  useEffect(() => {
    if (resta === null || resta > 900 || auto.current) return;
    auto.current = true;
    guardar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta]);
  const terminar = () => {
    guardar();
    player.camPronto(g.rodada, 'desenhar', true);
  };
  const ideias = g.ideias?.desenho ?? [];
  return (
    <div className="stack" id="onCamDesenhar">
      <Faixa g={g} isHost={isHost} resta={resta}>
        <p className="cam-pedido">Desenhe <b>quantos quiser</b>: cada desenho guardado pode ir pra camiseta de alguém.</p>
      </Faixa>
      <Mesa lado={ideias.length ? <Ideia ideias={ideias} tipo="desenho" indice={ideia} outra={proxima} /> : undefined}>
        <Quadro id="onCamQuadro" ref={quadro} disabled={acabou || pronto} onMudou={() => setVazio(!!quadro.current?.vazio())} />
        <div className="bar cam-acoes">
          <button type="button" className="btn main big" id="onCamGuardar" disabled={vazio || acabou || cheio || pronto} onClick={guardar}>
            Guardar e desenhar outro
          </button>
          {pronto
            ? <button type="button" className="btn big envio-ok" id="onCamPronto" disabled={acabou} onClick={() => player.camPronto(g.rodada, 'desenhar', false)}>✓ Terminei · voltar a desenhar</button>
            : <button type="button" className="btn big" id="onCamPronto" disabled={acabou} onClick={terminar}>Terminei</button>}
          <span className="mute" id="onCamMeus">{g.meusDesenhos} de {g.maxDesenhos} desenhos guardados</span>
        </div>
        {feitos.length > 0 && (
          <ul className="cam-miniaturas" id="onCamMiniaturas" aria-label="Desenhos guardados">
            {feitos.map((d, i) => <li key={i}><img src={d} alt="" draggable={false} /></li>)}
          </ul>
        )}
      </Mesa>
    </div>
  );
}

function Escrever({ g, me, isHost }: { g: CamisetaView; me: string; isHost: boolean }) {
  const [txt, setTxt] = useState('');
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  const pronto = g.prontos.includes(me);
  // o campo limpo como o host guarda (espaço repetido vira um, sem invisíveis)
  const limpo = limparFrase(txt);
  const repetida = !!limpo && g.minhasFrases.includes(limpo);
  const cheio = g.minhasFrases.length >= g.maxFrases;
  /** manda a frase do campo (se vale); devolve se mandou */
  const mandar = () => {
    if (!limpo || repetida || cheio) return false;
    player.camFrase(g.rodada, limpo);
    return true;
  };
  const [ideia, proxima] = useIndiceDaRodada(g.rodada);
  const guardar = () => { if (mandar()) { setTxt(''); proxima(); } };
  // o tempo acabando: guarda o que estiver escrito
  const acabando = resta !== null && resta <= 900;
  useEffect(() => {
    if (acabando) mandar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acabando]);
  const ideias = g.ideias?.frase ?? [];
  return (
    <div className="stack" id="onCamEscrever">
      <Faixa g={g} isHost={isHost} resta={resta}>
        <p className="cam-pedido">Escreva <b>quantas frases quiser</b> pra estampar (até {MAX_FRASE} letras cada).</p>
      </Faixa>
      <div className="panel stack cam-escrever">
        {ideias.length > 0 && <Ideia ideias={ideias} tipo="frase" indice={ideia} outra={proxima} />}
        <form className="cam-campo" onSubmit={e => { e.preventDefault(); guardar(); }}>
          <input type="text" id="onCamFrase" value={txt} maxLength={MAX_FRASE} autoComplete="off" autoFocus disabled={acabou || pronto || cheio}
            placeholder="Uma frase pra camiseta" aria-label="Frase pra camiseta" onChange={e => setTxt(e.target.value)} />
          <button type="submit" className="btn main" id="onCamGuardarFrase" disabled={!limpo || repetida || cheio || acabou || pronto}>Guardar frase</button>
        </form>
        <p className="mute cam-conta" role="status">
          {repetida ? 'Essa você já escreveu.' : cheio ? `Chegou no máximo de ${g.maxFrases} frases.` : `${Array.from(txt).length}/${MAX_FRASE}`}
        </p>
        {g.minhasFrases.length > 0 && (
          <ol className="cam-minhas-frases" id="onCamMinhasFrases" aria-label="Suas frases">
            {g.minhasFrases.map((f, i) => <li key={i}>{aspas(f)}</li>)}
          </ol>
        )}
        <div className="bar">
          {pronto
            ? <button type="button" className="btn big envio-ok" id="onCamPronto" disabled={acabou} onClick={() => player.camPronto(g.rodada, 'escrever', false)}>✓ Terminei · voltar a escrever</button>
            : <button type="button" className="btn big" id="onCamPronto" disabled={acabou} onClick={() => { guardar(); player.camPronto(g.rodada, 'escrever', true); }}>Terminei</button>}
          <span className="mute" id="onCamMinhasConta">{g.minhasFrases.length} de {g.maxFrases} frases</span>
        </div>
      </div>
    </div>
  );
}

function Montar({ g, isHost }: { g: CamisetaView; isHost: boolean }) {
  const m = g.mao;
  const [desenho, setDesenho] = useState<string | null>(null);
  const [frase, setFrase] = useState<string | null>(null);
  const [cor, setCor] = useState<string>(CAM_CORES[0].id);
  const [pos, setPos] = useState<'cima' | 'baixo'>('baixo');
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  // a escolha que saiu da mistura (outra mistura, ou alguém estampou) volta pra primeira
  const d = m && desenho && m.desenhos.includes(desenho) ? desenho : (m?.desenhos[0] ?? null);
  const f = m && frase && m.frases.some(x => x.id === frase) ? frase : (m?.frases[0]?.id ?? null);
  const fraseTxt = m?.frases.find(x => x.id === f)?.texto ?? '';
  const estampar = () => { if (d && f) player.camMontar(g.rodada, { desenho: d, frase: f, cor, pos }); };
  // o tempo acabando: estampa o que estiver escolhido (uma vez por camiseta)
  const auto = useRef(-1);
  useEffect(() => {
    if (resta === null || resta > 900 || auto.current === g.minhas.length || !m) return;
    auto.current = g.minhas.length;
    estampar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta, g.minhas.length, !!m]);
  const numero = Math.min(g.minhas.length + 1, g.porJogador);
  return (
    <div className="stack" id="onCamMontar">
      <Faixa g={g} isHost={isHost} resta={resta}>
        <p className="cam-pedido">{g.porJogador > 1 ? <>Monte <b>{g.porJogador} camisetas</b> com a mistura dos outros.</> : <>Monte <b>uma camiseta</b> com a mistura dos outros.</>}</p>
      </Faixa>
      {!g.participo
        ? <p className="note" id="onCamAssiste">Você entrou no meio desta rodada: assista e jogue a partir da próxima. Nos duelos, você já vota.</p>
        : !m
          ? <p className="note" id="onCamPronta">{g.minhas.length >= g.porJogador
              ? 'Pronto! Espere os outros terminarem de montar.'
              : 'Acabaram os desenhos ou as frases pra montar outra camiseta. Espere os outros terminarem.'}</p>
          : (
            <div className="cam-montar">
              <div className="panel stack cam-previa-col">
                <p className="cam-qual">Camiseta {numero} de {g.porJogador}</p>
                <Estampa id="onCamPrevia" cor={cor} frase={fraseTxt} pos={pos} src={d ? arte(PARTIDA_CAM, d) : ''} />
                <div className="cam-cores" id="onCamCores" role="radiogroup" aria-label="Cor da camiseta">
                  {CAM_CORES.map(c => (
                    <button key={c.id} type="button" role="radio" aria-checked={c.id === cor} data-cor={c.id} title={c.nome} aria-label={c.nome}
                      className={'cam-cor' + (c.id === cor ? ' on' : '')} style={{ ['--c' as string]: c.hex }} onClick={() => setCor(c.id)} />
                  ))}
                </div>
                <Segmented id="onCamPos" ariaLabel="Onde vai a frase" value={pos}
                  options={[{ value: 'cima' as const, label: 'Frase em cima' }, { value: 'baixo' as const, label: 'Frase embaixo' }]} onChange={setPos} />
                <button type="button" className="btn main big" id="onCamEstampar" disabled={!d || !f || acabou} onClick={estampar}>Estampar</button>
              </div>
              <div className="panel stack cam-mao">
                <h4>Desenhos</h4>
                {m.desenhos.length
                  ? <div className="cam-desenhos" id="onCamDesenhos" role="radiogroup" aria-label="Desenhos">
                      {m.desenhos.map(k => {
                        const s = arte(PARTIDA_CAM, k);
                        return (
                          <button key={k} type="button" role="radio" aria-checked={k === d} data-chave={k} className={'cam-opcao' + (k === d ? ' on' : '')} onClick={() => setDesenho(k)}>
                            {s ? <img src={s} alt="" draggable={false} /> : <span className="cam-carregando-txt">carregando…</span>}
                          </button>
                        );
                      })}
                    </div>
                  : <p className="mute">Não sobrou desenho.</p>}
                <h4>Frases</h4>
                {m.frases.length
                  ? <div className="cam-frases" id="onCamFrases" role="radiogroup" aria-label="Frases">
                      {m.frases.map(x => (
                        <button key={x.id} type="button" role="radio" aria-checked={x.id === f} data-frase={x.id} className={'cam-opcao txt' + (x.id === f ? ' on' : '')} onClick={() => setFrase(x.id)}>
                          {aspas(x.texto)}
                        </button>
                      ))}
                    </div>
                  : <p className="mute">Não sobrou frase.</p>}
                <div className="bar">
                  <button type="button" className="btn" id="onCamMistura" disabled={m.trocas >= m.maxTrocas || !m.outra || acabou}
                    title={!m.outra ? 'Não tem outros desenhos nem frases pra misturar' : undefined} onClick={() => player.camMistura(g.rodada, m.trocas)}>
                    Outra mistura
                  </button>
                  <span className="mute" id="onCamMisturaConta">{m.maxTrocas - m.trocas === 1 ? 'Resta' : 'Restam'} {m.maxTrocas - m.trocas} de {m.maxTrocas}</span>
                </div>
              </div>
            </div>
          )}
      {g.minhas.length > 0 && (
        <div className="panel stack" id="onCamMinhas">
          <h4 style={{ margin: 0 }}>Suas camisetas desta rodada</h4>
          <div className="cam-galeria">
            {g.minhas.map(c => <Estampa key={c.id} cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} />)}
          </div>
        </div>
      )}
    </div>
  );
}

/** Quem fez a camiseta: "desenho de Ana · frase de Beto · montada por Caio". */
function Creditos({ c, id }: { c: CamisaView; id?: string }) {
  if (!c.creditos) return null;
  return (
    <span className="cam-creditos" id={id}>
      desenho de <b>{c.creditos.desenho}</b> · frase de <b>{c.creditos.frase}</b> · montada por <b>{c.creditos.montou}</b>
    </span>
  );
}

function Duelo({ v, g, d, isHost, host: hostNome }: { v: RoomView; g: CamisetaView; d: NonNullable<CamisetaView['duelo']>; isHost: boolean; host: string }) {
  const anim = useSpinAnim(d.resultado?.giro ?? null, v.code);
  const r = d.resultado;
  // com roleta (empate, ninguém pra votar ou a do host), o resultado só aparece quando ela para
  const show = !!r && anim.done;
  const ultimo = d.faltam === 0;
  return (
    <div className="stack" id="onCamDuelo" data-seq={d.seq}>
      <div className="cam-arena">
        {d.camisas.map((c, i) => {
          const lado = i as 0 | 1;
          const cls = ['cam-lado', d.mine === lado && 'mine', anim.lit === lado && 'lit', anim.picked === lado && 'picked', show && (r!.w === lado ? 'win' : 'lose')].filter(Boolean).join(' ');
          return (
            <Fragment key={c.id}>
              {i > 0 && <span className="vs">VS</span>}
              <button type="button" className={cls} data-lado={lado} disabled={!!r || !d.possoVotar} onClick={() => player.vote(d.seq, lado)}>
                <span className="cam-selo">{lado === 0 ? (d.seguidas > 0 ? `♛ ${d.seguidas} ${d.seguidas === 1 ? 'vitória' : 'vitórias'} seguida${d.seguidas === 1 ? '' : 's'}` : 'defende') : 'desafia'}</span>
                <Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} />
                {/* no celular a estampa fica pequena: a frase também embaixo, em letra de ler */}
                <span className="cam-legenda">{aspas(c.frase)}</span>
                {c.creditos && <Creditos c={c} />}
                {c.minha && <span className="tag">você montou</span>}
                {d.mine === lado && !r && <span className="tag voto">seu voto</span>}
                {show && <span className="info">
                  <b>{votosTxt(r!.votos[lado])}</b>
                  {r!.quem && r!.quem[lado].length > 0 && <span className="who">{r!.quem[lado].join(', ')}</span>}
                </span>}
              </button>
            </Fragment>
          );
        })}
      </div>
      <div className="vote-info" id="onCamVoto" role="status">
        {!r && <p style={{ margin: 0 }}>
          {!d.possoVotar ? 'Você está fora do ar.' : d.mine === null ? 'Vote na melhor camiseta (1 ou 2 no teclado).' : 'Voto registrado (dá pra trocar até todos votarem).'}{' '}
          <span className="mute">Votaram {d.votaram} de {d.podem}.{d.faltam > 0 && ` Depois deste, ${d.faltam === 1 ? 'falta 1 desafiante' : `faltam ${d.faltam} desafiantes`}.`}</span>
        </p>}
        {r && !show && <p style={{ margin: 0 }} id="onCamGirando"><b>
          {r.como === 'roleta' ? 'O host girou a roleta…' : r.como === 'empate' ? 'Empate! A roleta decide…' : 'Ninguém pode votar neste duelo: a roleta decide…'}
        </b></p>}
        {show && <p style={{ margin: 0 }} id="onCamResultadoDuelo">
          <b>A camiseta {r!.w === 0 ? 'que defendia' : 'desafiante'}</b>{' '}
          {r!.como === 'votos' && `venceu com ${votosTxt(r!.votos[r!.w])}`}
          {r!.como === 'empate' && 'venceu na roleta, depois de um empate'}
          {r!.como === 'sorteio' && 'venceu na roleta (ninguém podia votar)'}
          {r!.como === 'roleta' && 'foi escolhida pela roleta do host'}
          {ultimo ? ' e é a última de pé.' : ' e fica pro próximo duelo.'}
        </p>}
      </div>
      {isHost
        ? <div className="bar host-ctl">
            {!r && d.podem > 0 && <button className="btn" id="onCamFechar" title="Fecha a votação com os votos que já tem" onClick={host.close}>Encerrar votação</button>}
            {!r && v.cfg.roulette && <SpinButton onSpin={host.spin} disabled={false} />}
            {r && !show && <span className="mute">girando…</span>}
            {show && <button className="btn main" id="onCamProximo" onClick={host.next}>{!ultimo ? 'Próximo duelo' : g.passo === 'final' ? 'Ver a campeã' : 'Ver as campeãs da rodada'}</button>}
          </div>
        : show && <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
    </div>
  );
}

/** Uma campeã com o título, os créditos e os pontos que ela deu. */
function Campea({ c, titulo, id, pts }: { c: CamisaView; titulo: string; id: string; pts: { montou: number; desenho: number; frase: number } }) {
  return (
    <figure className="cam-campea" id={id}>
      <figcaption><span className="crown">♛</span> {titulo}</figcaption>
      <Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} />
      <Creditos c={c} />
      <span className="mute cam-pts">+{pts.montou} pra quem montou, +{pts.desenho} pra quem desenhou, +{pts.frase} pra quem escreveu</span>
    </figure>
  );
}

function Resultado({ g, isHost, host: hostNome }: { g: CamisetaView; isHost: boolean; host: string }) {
  const c = g.campeas[g.campeas.length - 1];
  const ultima = g.rodada >= g.rodadas;
  const naFinal = new Set(g.campeas.flatMap(x => [x.desafio?.id, x.sequencia?.id]).filter(Boolean)).size;
  return (
    <div className="stack" id="onCamResultado">
      <div className="panel stack" id="onCamCampeas">
        {c?.desafio
          ? <div className="cam-podio">
              <Campea c={c.desafio} id="onCamDesafio" pts={CAM_PONTOS.rodada}
                titulo={c.sequencia ? 'A última de pé' : `A última de pé${c.seguidas > 1 ? `, com ${c.seguidas} vitórias seguidas` : ''}`} />
              {c.sequencia && <Campea c={c.sequencia} id="onCamSequencia" pts={CAM_PONTOS.rodada} titulo={`Mais vitórias seguidas (${c.seguidas})`} />}
            </div>
          : <p className="cam-pedido">Ninguém montou camiseta nesta rodada.</p>}
      </div>
      {g.galeria.length > 0 && (
        <div className="panel stack" id="onCamGaleria">
          <h3 style={{ margin: 0 }}>As camisetas da rodada</h3>
          <div className="cam-galeria">
            {g.galeria.map(x => (
              <figure key={x.id} className="cam-item">
                <Estampa cor={x.cor} frase={x.frase} pos={x.pos} src={src(x)} />
                <Creditos c={x} />
                {x.vitorias !== undefined && <span className="mute">{x.vitorias === 1 ? '1 vitória' : `${x.vitorias} vitórias`}</span>}
              </figure>
            ))}
          </div>
        </div>
      )}
      {isHost
        ? <div className="bar host-ctl"><button className="btn main big" id="onCamProxima" onClick={host.next}>
            {!ultima ? 'Próxima rodada' : naFinal >= 2 ? 'Ir pra final das campeãs' : 'Ver a campeã'}
          </button></div>
        : <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
    </div>
  );
}

function Fim({ g, isHost }: { g: CamisetaView; isHost: boolean }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  const lideres = g.placar.filter(p => p.pontos === max && max > 0).map(p => p.nome);
  const c = g.campea;
  const comFinal = new Set(g.campeas.flatMap(x => [x.desafio?.id, x.sequencia?.id]).filter(Boolean)).size >= 2;
  return (
    <div className="stack">
      {c
        ? <div className="panel stack cam-grande" id="onCamCampea">
            <h3 style={{ margin: 0 }}><span className="crown">♛</span> A camiseta campeã</h3>
            <div className="cam-grande-arte"><Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} /></div>
            <p className="cam-grande-creditos" id="onCamCreditos">
              Desenho de <b>{c.creditos?.desenho}</b> · frase de <b>{c.creditos?.frase}</b> · montada por <b>{c.creditos?.montou}</b>
            </p>
            {comFinal && <span className="mute">+{CAM_PONTOS.final.montou} pra quem montou, +{CAM_PONTOS.final.desenho} pra quem desenhou, +{CAM_PONTOS.final.frase} pra quem escreveu</span>}
          </div>
        : <p className="note" id="onCamCampea">Ninguém montou camiseta neste jogo.</p>}
      <div className="panel stack" id="onCamFinal">
        <h3 style={{ margin: 0 }}>
          {lideres.length === 0 ? 'Ninguém fez ponto.' : lideres.length === 1 ? `${lideres[0]} venceu com ${pontosTxt(max)}!` : `Empate entre ${lideres.join(' e ')}, com ${pontosTxt(max)}!`}
        </h3>
        {isHost && <p className="mute" style={{ margin: 0, fontSize: 13 }}>Volte ao lobby pra jogar de novo.</p>}
      </div>
      {g.campeas.some(x => x.desafio) && (
        <div className="panel stack" id="onCamCampeasRodadas">
          <h3 style={{ margin: 0 }}>As campeãs de cada rodada</h3>
          <div className="cam-galeria">
            {g.campeas.flatMap(x => [x.desafio, x.sequencia].filter((y): y is CamisaView => !!y).map(y => (
              <figure key={y.id} className={'cam-item' + (c?.id === y.id ? ' win' : '')}>
                <Estampa cor={y.cor} frase={y.frase} pos={y.pos} src={src(y)} />
                <span className="mute">Rodada {x.rodada}</span>
                <Creditos c={y} />
              </figure>
            )))}
          </div>
        </div>
      )}
      {g.galeria.length > 0 && (
        <details className="panel" id="onCamTodas">
          <summary><b>Todas as camisetas ({g.galeria.length})</b></summary>
          <div className="cam-galeria" style={{ marginTop: 10 }}>
            {g.galeria.map(x => (
              <figure key={x.id} className="cam-item">
                <Estampa cor={x.cor} frase={x.frase} pos={x.pos} src={src(x)} />
                <Creditos c={x} />
              </figure>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function Placar({ g, me }: { g: CamisetaView; me: string }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  return (
    <div className="panel stack" id="onCamPlacar">
      <h3 style={{ margin: 0 }}>Placar</h3>
      <ol className="cam-placar">
        {g.placar.map((p, i) => (
          <li key={p.id} data-nome={p.nome} data-pontos={p.pontos} className={max > 0 && p.pontos === max ? 'lider' : undefined}>
            <span className="pos">{i + 1}º</span><span className="nm">{p.nome}{p.id === me && <span className="mute"> (você)</span>}</span><b>{p.pontos}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}
