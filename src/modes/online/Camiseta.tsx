// Camiseta (online): desenhar, perguntar e responder à vontade, montar camisetas com a mistura dos outros e o desafio votado.
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { CamIdeia, CamisaView, CamisetaView, OnlineConfig, RoomView } from '../../online/types';
import type { Entry } from '../../types';
import { host, online, player } from '../../online/runtime';
import {
  CAM_CORES, CAM_DUAS_ATE, CAM_MAO, CAM_MAX_PERGUNTAS, CAM_MAX_RESPOSTAS, CAM_MIN_JOGADORES, CAM_PONTOS, CAM_RODADAS, CAM_TEMPOS_DESENHO,
  CAM_TEMPOS_MONTAR, CAM_TEMPOS_PERGUNTA, CAM_TEMPOS_RESPOSTA, CAM_TROCAS, MAX_FRASE, MAX_PERGUNTA, PARTIDA_CAM, camSettings,
  limparFrase, limparPergunta, repetida,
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
type Pts = { montou: number; desenho: number; frase: number; pergunta: number };
/** "+2 pra quem montou, +1 pra quem desenhou, +1 pra quem respondeu, +1 pra quem perguntou" */
const ptsTxt = (p: Pts) =>
  `+${p.montou} pra quem montou, +${p.desenho} pra quem desenhou, +${p.frase} pra quem respondeu${p.pergunta ? `, +${p.pergunta} pra quem perguntou` : ''}`;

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
          De onde saem os personagens das ideias pra desenhar e perguntar. As ideias são só pra inspirar: o desenho e a pergunta são livres.
        </p>
      </div>
    );
  }
  const tempo = (id: string, rotulo: string, lista: readonly number[], valor: number, campo: 'tempoDesenho' | 'tempoPergunta' | 'tempoResposta' | 'tempoMontar') => (
    <div className="row-label"><span>{rotulo}</span>
      <Segmented id={id} ariaLabel={rotulo} value={valor} disabled={!isHost}
        options={lista.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={n => mudar({ [campo]: n } as Partial<OnlineConfig['camiseta']>)} />
    </div>
  );
  return (
    <div className="stack" id="onCamRegras">
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onCamRodadas" ariaLabel="Rodadas" value={t.rodadas} min={CAM_RODADAS.min} max={CAM_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      {tempo('onCamTempoDesenho', 'Tempo pra desenhar', CAM_TEMPOS_DESENHO, t.tempoDesenho, 'tempoDesenho')}
      {tempo('onCamTempoPergunta', 'Tempo pra perguntar', CAM_TEMPOS_PERGUNTA, t.tempoPergunta, 'tempoPergunta')}
      {tempo('onCamTempoResposta', 'Tempo pra responder', CAM_TEMPOS_RESPOSTA, t.tempoResposta, 'tempoResposta')}
      {tempo('onCamTempoMontar', 'Tempo pra montar', CAM_TEMPOS_MONTAR, t.tempoMontar, 'tempoMontar')}
      <Switch id="onCamSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado de cada duelo mostra só a contagem, sem quem votou em quem.
      </Switch>
      <Switch id="onCamRoleta" title="Roleta nos duelos" checked={c.roulette} disabled={!isHost} onChange={on => set({ roulette: on })}>
        O host pode girar a roleta num duelo em vez de esperar os votos. Empate sempre vai pra roleta, ligado ou não.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Cada rodada: todo mundo desenha quantos desenhos quiser e escreve de 1 a {CAM_MAX_PERGUNTAS} perguntas. Depois cada um
        recebe até {CAM_MAX_RESPOSTAS} perguntas sorteadas dos outros (nunca as próprias) e responde quantas conseguir: as
        respostas viram as frases. Aí cada um recebe uma mistura de {CAM_MAO} desenhos e {CAM_MAO} respostas dos outros (dá pra
        pedir outra mistura {CAM_TROCAS} vezes) e estampa a camiseta, escolhendo a cor ({CAM_DUAS_ATE} jogadores ou menos: 2
        camisetas cada). No desafio, a camiseta que vence o duelo fica e enfrenta a próxima; todo mundo vota, sem saber quem fez
        o quê. Campeãs da rodada: a última de pé e a de mais vitórias seguidas. No fim, as campeãs fazem a final. Pontos: cada
        duelo vencido dá {CAM_PONTOS.duelo.montou} a quem montou, {CAM_PONTOS.duelo.desenho} a quem desenhou
        e {CAM_PONTOS.duelo.frase} a quem respondeu; cada campeã da rodada dá
        mais {CAM_PONTOS.rodada.montou}/{CAM_PONTOS.rodada.desenho}/{CAM_PONTOS.rodada.frase} e {CAM_PONTOS.rodada.pergunta} a
        quem fez a pergunta, e a campeã da final,
        mais {CAM_PONTOS.final.montou}/{CAM_PONTOS.final.desenho}/{CAM_PONTOS.final.frase} e {CAM_PONTOS.final.pergunta} a quem
        perguntou. Precisa de pelo menos {CAM_MIN_JOGADORES} jogadores.
      </p>
    </div>
  );
}

/** Resumo do lobby: "Camiseta · ideias de Pokémon + Digimon · 2 rodadas · desenhar 120 s, perguntar 60 s, responder 90 s, montar 60 s". */
export function resumoCamiseta(c: OnlineConfig): string {
  const t = camSettings(c.camiseta);
  const frs = t.frs.length ? `ideias de ${t.frs.map(label).join(' + ')}` : 'marque uma franquia';
  const tp = (n: number) => (n > 0 ? `${n} s` : 'sem limite');
  return `Camiseta · ${frs} · ${rodadasTxt(t.rodadas)} · desenhar ${tp(t.tempoDesenho)}, perguntar ${tp(t.tempoPergunta)}, ` +
    `responder ${tp(t.tempoResposta)}, montar ${tp(t.tempoMontar)}${resumoDoFiltro(t.frs, t.filtros)}`;
}

const ETAPA: Record<CamisetaView['passo'], string> = {
  desenhar: 'Desenhe', perguntar: 'Faça perguntas', responder: 'Responda', montar: 'Monte as camisetas', duelo: '', resultado: 'Campeãs da rodada',
  final: '', fim: '',
};

/** Partida: as fases da rodada, o desafio, as campeãs e o placar. */
export function CamisetaPlay({ v }: { v: RoomView }) {
  useArtes();
  const g = v.game as CamisetaView;
  const isHost = v.me === v.hostId;
  const nome = (id: string) => v.players.find(p => p.id === id)?.name ?? '?';
  const etapa = g.duelo ? g.duelo.titulo : ETAPA[g.passo];
  const criando = g.passo === 'desenhar' || g.passo === 'perguntar' || g.passo === 'responder';
  return (
    <div className="stack" id="onCam" data-passo={g.passo} data-rodada={g.rodada}>
      <p className="draft-round" id="onCamRodada">
        {g.passo === 'fim' ? 'Fim de jogo' : g.passo === 'final' ? 'Final das campeãs' : <>Rodada {g.rodada} de {g.rodadas}</>}
        {etapa && <> · <span className="mute" id="onCamEtapa">{etapa}</span></>}
      </p>
      {criando && !g.participo && <Assiste g={g} isHost={isHost} />}
      {g.passo === 'desenhar' && g.participo && <Desenhar key={g.rodada} g={g} me={v.me} isHost={isHost} />}
      {g.passo === 'perguntar' && g.participo && <Perguntar key={g.rodada} g={g} me={v.me} isHost={isHost} />}
      {g.passo === 'responder' && g.participo && <Responder key={g.rodada} g={g} me={v.me} isHost={isHost} />}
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

const ENCERRAR: Partial<Record<CamisetaView['passo'], string>> = {
  desenhar: 'Encerrar os desenhos', perguntar: 'Encerrar as perguntas', responder: 'Encerrar as respostas', montar: 'Encerrar a montagem',
};

/** Faixa de cima das fases de criar: o que fazer, quantos terminaram, o relógio; e o "Encerrar" do host. */
function Faixa({ g, isHost, resta, children }: { g: CamisetaView; isHost: boolean; resta: number | null; children?: ReactNode }) {
  const seg = resta === null ? null : Math.ceil(resta / 1000);
  const feito = g.passo === 'montar' ? 'Montaram' : 'Terminaram';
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
            {g.encerrando ? 'Encerrando…' : ENCERRAR[g.passo]}
          </button>
        </div>
      )}
    </>
  );
}

const ASSISTE: Partial<Record<CamisetaView['passo'], string>> = {
  desenhar: 'Todo mundo está desenhando.', perguntar: 'Todo mundo está escrevendo perguntas.',
  responder: 'Todo mundo está respondendo as perguntas dos outros.', montar: 'Todo mundo está montando camisetas.',
};
const ASSISTE_NOTA = 'Você entrou no meio desta rodada: assista e jogue a partir da próxima. Nos duelos, você já vota.';

/** Quem entrou no meio da rodada: assiste e joga a partir da próxima. */
function Assiste({ g, isHost }: { g: CamisetaView; isHost: boolean }) {
  const resta = useResta(g);
  return (
    <div className="stack">
      <Faixa g={g} isHost={isHost} resta={resta}><p className="cam-pedido">{ASSISTE[g.passo]}</p></Faixa>
      <p className="note" id="onCamAssiste">{ASSISTE_NOTA}</p>
    </div>
  );
}

/** A franquia do personagem, pequena e na cor dela. */
function Franquia({ fr }: { fr: string }) {
  return <span className="cam-fr" style={{ ['--c' as string]: frColor(fr) }}>{label(fr)}</span>;
}

/**
 * Uma ideia pra inspirar (o personagem sorteado e o texto). Quem mostra controla qual: guardar um desenho (ou uma
 * pergunta) passa pra próxima, e "Outra ideia" também.
 */
function Ideia({ ideias, tipo, indice, outra }: { ideias: CamIdeia[]; tipo: 'desenho' | 'pergunta'; indice: number; outra: () => void }) {
  const x = ideias[indice % Math.max(1, ideias.length)];
  if (!x) return null;
  const id = tipo === 'desenho' ? 'onCamIdeia' : 'onCamIdeiaPergunta';
  return (
    <div className={'cam-ideia ' + tipo} id={id}>
      {x.alvo && (
        <Referencia legenda={x.alvo.name}>
          <img className="ref-img" src={resolveImg(x.alvo.img)} alt="" draggable={false} />
        </Referencia>
      )}
      <div className="cam-ideia-txt">
        <p className="cam-ideia-p"><span className="mute">{tipo === 'desenho' ? 'Ideia:' : 'Inspiração:'}</span> <b id={id + 'Texto'}>{x.texto}</b>
          {x.alvo && <Franquia fr={x.alvo.fr} />}</p>
        <p className="mute cam-ideia-nota">
          {tipo === 'desenho'
            ? 'É só uma ideia: desenhe o que quiser. O personagem aparece junto do desenho na hora de estampar.'
            : 'Sem ideia? Pergunte algo que tenha a ver com o personagem. A pergunta é livre.'}
        </p>
        {ideias.length > 1 && <button type="button" className="btn" id={id + 'Outra'} onClick={outra}>Outra ideia</button>}
      </div>
    </div>
  );
}

/** Qual ideia está na tela: anda com cada desenho ou pergunta guardada e com "Outra ideia"; volta a 0 na rodada nova. */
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
  const ideias = g.ideias?.desenho ?? [];
  const guardar = () => {
    const q = quadro.current;
    if (!q || q.vazio() || cheio) return;
    const data = q.exportar();
    // a ideia na tela vai junto: o personagem dela é o original deste desenho
    player.camDesenho(g.rodada, data, ideias.length ? ideia % ideias.length : null);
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

function Perguntar({ g, me, isHost }: { g: CamisetaView; me: string; isHost: boolean }) {
  const [txt, setTxt] = useState('');
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  const pronto = g.prontos.includes(me);
  // o campo limpo como o host guarda (espaço repetido vira um, sem invisíveis)
  const limpo = limparPergunta(txt);
  const ja = !!limpo && repetida(g.minhasPerguntas, limpo);
  const cheio = g.minhasPerguntas.length >= g.maxPerguntas;
  const vale = !!limpo && !ja && !cheio;
  /** manda a pergunta do campo (se vale); devolve se mandou */
  const mandar = () => {
    if (!vale) return false;
    player.camPergunta(g.rodada, limpo);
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
  const ideias = g.ideias?.pergunta ?? [];
  // pra terminar, pelo menos uma pergunta (guardada ou no campo, que vai junto)
  const podeTerminar = g.minhasPerguntas.length > 0 || vale;
  return (
    <div className="stack" id="onCamPerguntar">
      <Faixa g={g} isHost={isHost} resta={resta}>
        <p className="cam-pedido">
          Escreva <b>de 1 a {g.maxPerguntas} perguntas</b> pros outros responderem (até {MAX_PERGUNTA} letras cada). As respostas viram as frases das camisetas.
        </p>
      </Faixa>
      <div className="panel stack cam-escrever">
        {ideias.length > 0 && <Ideia ideias={ideias} tipo="pergunta" indice={ideia} outra={proxima} />}
        <form className="cam-campo" onSubmit={e => { e.preventDefault(); guardar(); }}>
          <input type="text" id="onCamPergunta" value={txt} maxLength={MAX_PERGUNTA} autoComplete="off" autoFocus disabled={acabou || pronto || cheio}
            placeholder="Sua pergunta (ex.: qual o pior presente?)" aria-label="Pergunta pros outros responderem" onChange={e => setTxt(e.target.value)} />
          <button type="submit" className="btn main" id="onCamGuardarPergunta" disabled={!vale || acabou || pronto}>Guardar pergunta</button>
        </form>
        <p className="mute cam-conta" role="status">
          {ja ? 'Essa você já perguntou.' : cheio ? `Chegou no máximo de ${g.maxPerguntas} perguntas.` : `${Array.from(txt).length}/${MAX_PERGUNTA}`}
        </p>
        {g.minhasPerguntas.length > 0 && (
          <ol className="cam-minhas-frases" id="onCamMinhasPerguntas" aria-label="Suas perguntas">
            {g.minhasPerguntas.map((f, i) => <li key={i}>{f}</li>)}
          </ol>
        )}
        <div className="bar">
          {pronto
            ? <button type="button" className="btn big envio-ok" id="onCamPronto" disabled={acabou} onClick={() => player.camPronto(g.rodada, 'perguntar', false)}>✓ Terminei · voltar a perguntar</button>
            : <button type="button" className="btn big" id="onCamPronto" disabled={acabou || !podeTerminar} title={podeTerminar ? undefined : 'Escreva pelo menos uma pergunta'}
                onClick={() => { guardar(); player.camPronto(g.rodada, 'perguntar', true); }}>Terminei</button>}
          <span className="mute" id="onCamMinhasConta">{g.minhasPerguntas.length} de {g.maxPerguntas} perguntas</span>
        </div>
      </div>
    </div>
  );
}

function Responder({ g, me, isHost }: { g: CamisetaView; me: string; isHost: boolean }) {
  const lista = g.responder ?? [];
  // o que está escrito em cada campo (pela pergunta)
  const [txt, setTxt] = useState<Record<string, string>>({});
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  const pronto = g.prontos.includes(me);
  const feitas = lista.filter(x => x.resposta !== null).length;
  const tudo = lista.length > 0 && feitas >= lista.length;
  /** manda a resposta do campo da pergunta `id` (se vale); devolve se mandou */
  const mandar = (id: string) => {
    const x = lista.find(y => y.id === id);
    const limpo = limparFrase(txt[id] ?? '');
    if (!x || x.resposta !== null || !limpo) return false;
    player.camResposta(g.rodada, id, limpo);
    return true;
  };
  const mandarTodas = () => { for (const x of lista) mandar(x.id); };
  // o tempo acabando: manda o que estiver escrito
  const acabando = resta !== null && resta <= 900;
  useEffect(() => {
    if (acabando) mandarTodas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acabando]);
  /** respondeu uma: o cursor vai pro campo seguinte que falta */
  const responder = (e: FormEvent<HTMLFormElement>, id: string) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!mandar(id)) return;
    const campos = [...document.querySelectorAll<HTMLInputElement>('#onCamRespostas input:not(:disabled)')].filter(el => !form.contains(el));
    (campos.find(el => form.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) ?? campos[0])?.focus();
  };
  return (
    <div className="stack" id="onCamResponder">
      <Faixa g={g} isHost={isHost} resta={resta}>
        <p className="cam-pedido">
          Responda <b>as perguntas dos outros</b>: cada resposta pode virar a frase de uma camiseta (até {MAX_FRASE} letras).
        </p>
      </Faixa>
      {!lista.length
        ? <p className="note" id="onCamSemPergunta">Não tem pergunta dos outros pra você responder nesta rodada. Espere todo mundo terminar.</p>
        : (
          <div className="cam-respostas" id="onCamRespostas">
            {lista.map((x, i) => {
              const limpo = limparFrase(txt[x.id] ?? '');
              return (
                <form key={x.id} className={'panel cam-resp' + (x.resposta !== null ? ' feita' : '')} data-pergunta={x.id} onSubmit={e => responder(e, x.id)}>
                  <p className="cam-resp-pergunta"><span className="cam-resp-n" aria-hidden="true">{i + 1}</span><span className="cam-resp-texto">{x.texto}</span></p>
                  {x.resposta !== null
                    ? <p className="cam-resp-feita">✓ {aspas(x.resposta)}</p>
                    : (
                      <div className="cam-campo">
                        <input type="text" value={txt[x.id] ?? ''} maxLength={MAX_FRASE} autoComplete="off" autoFocus={i === 0} disabled={acabou || pronto}
                          placeholder="Sua resposta" aria-label={`Resposta pra: ${x.texto}`} onChange={e => setTxt(t => ({ ...t, [x.id]: e.target.value }))} />
                        <button type="submit" className="btn main" disabled={!limpo || acabou || pronto}>Responder</button>
                      </div>
                    )}
                </form>
              );
            })}
          </div>
        )}
      {lista.length > 0 && (
        <div className="bar">
          {tudo
            ? <span className="envio-aviso" id="onCamRespondeuTudo">✓ Respondeu todas! Espere os outros.</span>
            : pronto
              ? <button type="button" className="btn big envio-ok" id="onCamPronto" disabled={acabou} onClick={() => player.camPronto(g.rodada, 'responder', false)}>✓ Terminei · voltar a responder</button>
              : <button type="button" className="btn big" id="onCamPronto" disabled={acabou} onClick={() => { mandarTodas(); player.camPronto(g.rodada, 'responder', true); }}>Terminei</button>}
          <span className="mute" id="onCamRespondidas">{feitas} de {lista.length} respondidas</span>
        </div>
      )}
    </div>
  );
}

/** A pergunta que a resposta (a frase da camiseta) responde, pequena, como contexto. */
function Pergunta({ texto, className }: { texto: string; className?: string }) {
  if (!texto) return null;
  return <span className={'cam-pergunta' + (className ? ' ' + className : '')}><span className="cam-pergunta-rot">pergunta:</span> {texto}</span>;
}

/** O personagem que inspirou um desenho, na montagem: a miniatura (o clique amplia), o nome e a franquia. */
function Original({ alvo }: { alvo: Entry }) {
  const url = resolveImg(alvo.img);
  return (
    <div className="cam-original">
      {url && (
        <Referencia legenda={`${alvo.name} · ${label(alvo.fr)}`}>
          <img className="ref-img" src={url} alt={alvo.name} draggable={false} />
        </Referencia>
      )}
      <span className="cam-original-nome">{alvo.name}</span>
      <Franquia fr={alvo.fr} />
    </div>
  );
}

/**
 * "inspirado em: Pikachu", pequeno, junto da camiseta. Com `ampliar`, a miniatura amplia no clique (nos duelos não:
 * a camiseta inteira é o botão do voto).
 */
function Inspirado({ alvo, ampliar = false, id }: { alvo: Entry | null; ampliar?: boolean; id?: string }) {
  if (!alvo) return null;
  const url = resolveImg(alvo.img);
  const img = <img src={url} alt="" draggable={false} />;
  return (
    <span className="cam-inspirado" id={id}>
      {!url ? null : ampliar
        ? <Referencia legenda={`${alvo.name} · ${label(alvo.fr)}`} className="cam-inspirado-img">{img}</Referencia>
        : <span className="cam-inspirado-img">{img}</span>}
      <span>inspirado em: <b>{alvo.name}</b></span>
    </span>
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
  const dx = (m && m.desenhos.find(x => x.id === desenho)) ?? m?.desenhos[0] ?? null;
  const fx = (m && m.frases.find(x => x.id === frase)) ?? m?.frases[0] ?? null;
  const d = dx?.id ?? null, f = fx?.id ?? null;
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
        ? <p className="note" id="onCamAssiste">{ASSISTE_NOTA}</p>
        : !m
          ? <p className="note" id="onCamPronta">{g.minhas.length >= g.porJogador
              ? 'Pronto! Espere os outros terminarem de montar.'
              : 'Acabaram os desenhos ou as respostas pra montar outra camiseta. Espere os outros terminarem.'}</p>
          : (
            <div className="cam-montar">
              <div className="panel stack cam-previa-col">
                <p className="cam-qual">Camiseta {numero} de {g.porJogador}</p>
                <Pergunta texto={fx?.pergunta ?? ''} />
                <Estampa id="onCamPrevia" cor={cor} frase={fx?.texto ?? ''} pos={pos} src={d ? arte(PARTIDA_CAM, d) : ''} />
                <Inspirado alvo={dx?.original ?? null} ampliar id="onCamPreviaOriginal" />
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
                <h4>Desenhos <span className="cam-h4-nota">e o personagem de cada um</span></h4>
                {m.desenhos.length
                  ? <div className="cam-desenhos" id="onCamDesenhos" role="radiogroup" aria-label="Desenhos">
                      {m.desenhos.map(x => {
                        const s = arte(PARTIDA_CAM, x.id);
                        return (
                          <div key={x.id} className={'cam-op-des' + (x.original ? ' com-original' : '')}>
                            <button type="button" role="radio" aria-checked={x.id === d} data-chave={x.id} className={'cam-opcao' + (x.id === d ? ' on' : '')}
                              aria-label={x.original ? `Desenho inspirado em ${x.original.name}` : 'Desenho'} onClick={() => setDesenho(x.id)}>
                              {s ? <img src={s} alt="" draggable={false} /> : <span className="cam-carregando-txt">carregando…</span>}
                            </button>
                            {x.original && <Original alvo={x.original} />}
                          </div>
                        );
                      })}
                    </div>
                  : <p className="mute">Não sobrou desenho.</p>}
                <h4>Respostas <span className="cam-h4-nota">com a pergunta de cada uma</span></h4>
                {m.frases.length
                  ? <div className="cam-frases" id="onCamFrases" role="radiogroup" aria-label="Respostas">
                      {m.frases.map(x => (
                        <button key={x.id} type="button" role="radio" aria-checked={x.id === f} data-frase={x.id} className={'cam-opcao txt' + (x.id === f ? ' on' : '')} onClick={() => setFrase(x.id)}>
                          {x.pergunta && <span className="cam-op-pergunta">{x.pergunta}</span>}
                          <span className="cam-op-resposta">{aspas(x.texto)}</span>
                        </button>
                      ))}
                    </div>
                  : <p className="mute">Não sobrou resposta.</p>}
                <div className="bar">
                  <button type="button" className="btn" id="onCamMistura" disabled={m.trocas >= m.maxTrocas || !m.outra || acabou}
                    title={!m.outra ? 'Não tem outros desenhos nem respostas pra misturar' : undefined} onClick={() => player.camMistura(g.rodada, m.trocas)}>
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
            {g.minhas.map(c => <NaGaleria key={c.id} c={c} />)}
          </div>
        </div>
      )}
    </div>
  );
}

/** Quem fez a camiseta: "desenho de Ana · resposta de Beto (pergunta de Caio) · montada por Duda". */
function Creditos({ c, id, className = 'cam-creditos', inicio = 'desenho' }: { c: CamisaView; id?: string; className?: string; inicio?: string }) {
  const k = c.creditos;
  if (!k) return null;
  return (
    <span className={className} id={id}>
      {inicio} de <b>{k.desenho}</b> · resposta de <b>{k.frase}</b>{k.pergunta && <> (pergunta de <b>{k.pergunta}</b>)</>} · montada por <b>{k.montou}</b>
    </span>
  );
}

/** Uma camiseta na galeria: a pergunta em cima, a camiseta, o original e o que vier (créditos, vitórias). */
function NaGaleria({ c, className, children }: { c: CamisaView; className?: string; children?: ReactNode }) {
  return (
    <figure className={'cam-item' + (className ? ' ' + className : '')} data-camisa={c.id}>
      <Pergunta texto={c.pergunta} />
      <Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} />
      <Inspirado alvo={c.original} ampliar />
      {children}
    </figure>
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
                <Pergunta texto={c.pergunta} />
                <Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} />
                {/* no celular a estampa fica pequena: a frase também embaixo, em letra de ler */}
                <span className="cam-legenda">{aspas(c.frase)}</span>
                <Inspirado alvo={c.original} />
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

/** Uma campeã com o título, a pergunta, o original, os créditos e os pontos que ela deu. */
function Campea({ c, titulo, id, pts }: { c: CamisaView; titulo: string; id: string; pts: Pts }) {
  return (
    <figure className="cam-campea" id={id}>
      <figcaption><span className="crown">♛</span> {titulo}</figcaption>
      <Pergunta texto={c.pergunta} />
      <Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} />
      <Inspirado alvo={c.original} ampliar />
      <Creditos c={c} />
      <span className="mute cam-pts">{ptsTxt(pts)}</span>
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
              <NaGaleria key={x.id} c={x}>
                <Creditos c={x} />
                {x.vitorias !== undefined && <span className="mute">{x.vitorias === 1 ? '1 vitória' : `${x.vitorias} vitórias`}</span>}
              </NaGaleria>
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
            <Pergunta texto={c.pergunta} className="grande" />
            <div className="cam-grande-arte"><Estampa cor={c.cor} frase={c.frase} pos={c.pos} src={src(c)} /></div>
            <Inspirado alvo={c.original} ampliar id="onCamCampeaOriginal" />
            <Creditos c={c} id="onCamCreditos" className="cam-grande-creditos" inicio="Desenho" />
            {comFinal && <span className="mute">{ptsTxt(CAM_PONTOS.final)}</span>}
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
              <NaGaleria key={y.id} c={y} className={c?.id === y.id ? 'win' : undefined}>
                <span className="mute">Rodada {x.rodada}</span>
                <Creditos c={y} />
              </NaGaleria>
            )))}
          </div>
        </div>
      )}
      {g.galeria.length > 0 && (
        <details className="panel" id="onCamTodas">
          <summary><b>Todas as camisetas ({g.galeria.length})</b></summary>
          <div className="cam-galeria" style={{ marginTop: 10 }}>
            {g.galeria.map(x => <NaGaleria key={x.id} c={x}><Creditos c={x} /></NaGaleria>)}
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
