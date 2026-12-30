// Corrida de bolinhas (online): cada um escolhe personagens, que viram bolinhas; antes de cada corrida, todos dão o
// palpite de quem chega em 1º, 2º e 3º; e a corrida acontece sozinha, igual na tela de todos (a cena 3D fica em
// src/modes/bolinhas).
import { useMemo, useState, type CSSProperties } from 'react';
import type { CorridaView, OnlineConfig, RoomView } from '../../online/types';
import { COR_PONTOS, COR_TEMPOS, COR_X, MIN_BOLINHAS, corSettings, corX } from '../../online/corrida';
import { ceuDa, type Corredor } from '../../bolinhas/tipos';
import { frColor, label } from '../../state/app';
import { comFiltros } from '../../filtros/listas';
import { resumoDoFiltro } from '../../components/FiltroFranquias';
import { Segmented, Stepper } from '../../components/Controls';
import { CorridaAuto, PistaPrevia } from '../bolinhas/Palco';
import { useMesa } from '../bolinhas/mesa';
import { AvisoVersao, Bola, FimBolinhas, FranquiasBolinhas, NOME_DIFICULDADE, NOME_TAMANHO, PistaBolinhas, Podio, corReal, corridasTxt, outraVersao, pontosTxt, tempoTxt } from './Bolinhas';
import { EscolherFase } from './Escolha';
import { Relogio, useNoFim, useResta } from './Fase';
import { nomeLista } from './Play';
import { useEstavel, useImagens } from './useImagens';

const LUGARES = ['1º', '2º', '3º'] as const;
const pers = (n: number) => `${n} ${n === 1 ? 'personagem' : 'personagens'}`;
const idDe = (e: { fr: string; name: string }) => `${e.fr}|${e.name}`;

// ---------- configuração no lobby ----------

/** "Corrida de bolinhas · 3 corridas · 2 personagens por pessoa · pista média, dificuldade média · Pokémon, Digimon" */
export function resumoCorrida(c: OnlineConfig): string {
  const k = corSettings(c.corrida);
  if (!k.frs.length) return 'Corrida de bolinhas · marque uma franquia';
  return `Corrida de bolinhas · ${corridasTxt(k.corridas)} · ${pers(k.x)} por pessoa · pista ${NOME_TAMANHO[k.tamanho].toLowerCase()}, dificuldade ${NOME_DIFICULDADE[k.dificuldade].toLowerCase()} · ${k.frs.map(label).join(', ')}${resumoDoFiltro(k.frs, k.filtros)}`;
}

export function CorridaConfig({ c, isHost, set, frs, jogadores, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; jogadores: number; parte: 'franquia' | 'regras';
}) {
  const { local } = useMesa();
  const k = corSettings(c.corrida);
  const mudar = (p: Partial<OnlineConfig['corrida']>) => set({ corrida: { ...k, ...p } });
  if (parte === 'franquia') {
    const cabe = corX(k.x, jogadores);
    return (
      <div className="stack" id="onCorCfg">
        <div className="row-label"><span>Personagens por pessoa</span>
          <Stepper id="onCorX" ariaLabel="Personagens por pessoa" value={k.x} min={COR_X.min} max={COR_X.max} disabled={!isHost} onChange={x => mudar({ x })} />
        </div>
        {cabe < k.x && <p className="note" id="onCorCabe" style={{ margin: 0 }}>Com {jogadores} jogadores, {cabe === 1 ? 'cabe 1 personagem' : `cabem ${cabe} personagens`} por pessoa na pista.</p>}
        <FranquiasBolinhas pre="onCor" c={k} frs={frs} isHost={isHost} mudar={mudar} onFiltro={f => set({ corrida: comFiltros(k, f) })} />
      </div>
    );
  }
  return (
    <div className="stack" id="onCorRegras">
      <PistaBolinhas pre="onCor" c={k} isHost={isHost} mudar={mudar} />
      {!local && <div className="row-label"><span>Tempo pro palpite</span>
        <Segmented id="onCorTempo" ariaLabel="Tempo pro palpite" value={k.tempoPalpite} disabled={!isHost} options={COR_TEMPOS.map(n => ({ value: n, label: n ? `${n} s` : 'Sem limite' }))} onChange={tempoPalpite => mudar({ tempoPalpite })} />
      </div>}
      <p className="mute bol-nota">
        {local ? 'Uma pessoa de cada vez escolhe seus personagens nesta tela' : 'Cada um escolhe seus personagens em segredo'}; com menos de {MIN_BOLINHAS} na pista, entram convidados sorteados. Antes de cada corrida, todos
        dizem quem chega em 1º, 2º e 3º. As bolinhas correm sozinhas, numa pista nova a cada vez. Personagem no lugar certo
        vale {COR_PONTOS.exato} pontos; no pódio, mas em outro lugar, {COR_PONTOS.podio}. Acertar os três dá mais {COR_PONTOS.tres}.
      </p>
    </div>
  );
}

// ---------- partida ----------

export function CorridaPlay({ v }: { v: RoomView }) {
  const g = v.game as CorridaView;
  const { local, sozinho, player } = useMesa();
  const eu = local && !sozinho ? v.players.find(p => p.id === v.me)?.name : undefined;
  const isHost = v.me === v.hostId;
  const k = `${g.jogo}:${g.corrida}`;
  const correndo = g.passo === 'correr';
  return (
    <div className={'stack' + (correndo ? ' bol-correndo' : '')} id="onCor" data-passo={g.passo} data-corrida={g.corrida}>
      {g.passo !== 'escolher' && g.passo !== 'fim' && !correndo && <p className="draft-round" id="onCorEtapa">Corrida {g.corrida} de {g.corridas}</p>}
      {g.passo === 'escolher' && (
        <EscolherFase key={`${g.jogo}:${v.me}`} v={v} pre="onCor" frs={g.frs} x={g.x} minhas={g.minhas} recusa={g.recusa} filtros={v.cfg.corrida?.filtros} prontos={g.prontos}
          titulo={(eu ? `${eu}: escolha ` : 'Escolha ') + (g.x === 1 ? '1 personagem' : `até ${g.x} personagens`)} chamada={eu ? `${eu}, quem vai correr por você?` : 'Quem vai correr por você?'}
          nota={<>Eles viram bolinhas e correm sozinhos em todas as corridas. {g.reduzido && <b id="onCorReduzido">Com tanta gente, só {g.x === 1 ? 'cabe 1' : `cabem ${g.x}`} por pessoa.</b>}</>}
          seguir={sozinho && !g.minhas.length ? 'Só com convidados sorteados' : 'Começar com o que já foi escolhido'} dica="Com poucas bolinhas, entram convidados sorteados"
          onEscolher={(fr, nome, on) => player.corEscolher(g.jogo, fr, nome, on)} onPronto={p => player.corPronto(g.jogo, p)} />
      )}
      {g.passo === 'palpite' && <Palpite key={k} v={v} g={g} isHost={isHost} />}
      {correndo && <Correr key={k} v={v} g={g} isHost={isHost} />}
      {g.passo === 'resultado' && <Resultado v={v} g={g} isHost={isHost} />}
      {g.passo === 'fim' && <Fim v={v} g={g} isHost={isHost} />}
    </div>
  );
}

/** De quem é a bolinha; `sozinho`: só uma pessoa joga (sem sala). */
const donosTxt = (b: CorridaView['bolinhas'][number], sozinho: boolean) => (!b.donos.length ? 'convidado' : sozinho ? 'sua escolha' : `de ${nomeLista(b.donos)}`);

function Palpite({ v, g, isHost }: { v: RoomView; g: CorridaView; isHost: boolean }) {
  return (
    <div className="bol-palpitar" id="onCorPalpitar">
      <div className="bol-previa">
        {outraVersao(g.versao) ? <AvisoVersao /> : <PistaPrevia pista={g.pista!} ceu={ceuDa(corSettings(v.cfg.corrida).ceu, g.pista!.semente)} />}
      </div>
      {/* várias pessoas na mesma tela: a vez passa, a prévia da pista continua */}
      <MeuPalpite key={v.me} v={v} g={g} isHost={isHost} />
    </div>
  );
}

function MeuPalpite({ v, g, isHost }: { v: RoomView; g: CorridaView; isHost: boolean }) {
  const { host, player, local, sozinho } = useMesa();
  const eu = local && !sozinho ? v.players.find(p => p.id === v.me)?.name : undefined;
  const resta = useResta(g.relogio, g.restante);
  const imgs = useImagens(g.bolinhas.map(b => b.e));
  const [sel, setSel] = useState<(number | null)[]>(() => g.meuPalpite ?? [null, null, null]);
  // por franquia e nome: mais fácil de achar que na ordem da largada
  const ordem = useMemo(() => g.bolinhas.map((_, i) => i).sort((a, b) => {
    const x = g.bolinhas[a]!.e, y = g.bolinhas[b]!.e;
    return g.frs.indexOf(x.fr) - g.frs.indexOf(y.fr) || x.name.localeCompare(y.name);
  }), [g.bolinhas, g.frs]);
  const completo = sel.every(i => i !== null);
  const mudou = !g.meuPalpite || sel.some((i, l) => i !== g.meuPalpite![l]);
  const mandar = () => { if (completo && mudou) player.corPalpite(g.jogo, g.corrida, sel as number[]); };
  useNoFim(resta, mandar);
  const tocar = (i: number) => setSel(s => {
    if (s.includes(i)) return s.map(x => (x === i ? null : x));
    const vaga = s.indexOf(null);
    return vaga < 0 ? s : s.map((x, l) => (l === vaga ? i : x));
  });
  const faltam = v.players.filter(p => !g.palpitaram.includes(p.id));
  return (
      <div className="panel stack">
        <div className="bol-cab">
          <h2>{eu ? `${eu}, quem chega no pódio?` : 'Quem chega no pódio?'}</h2>
          {resta !== null && <Relogio ms={resta} id="onCorSegundos" />}
        </div>
        <ol className="bol-lugares" id="onCorLugares">
          {sel.map((i, l) => (
            <li key={l} data-lugar={l + 1}>
              <button type="button" disabled={i === null} aria-label={i === null ? `${LUGARES[l]}: ninguém` : `Tirar ${g.bolinhas[i]!.e.name} do ${LUGARES[l]}`} onClick={() => { if (i !== null) tocar(i); }}>
                <span className="lugar">{LUGARES[l]}</span>
                <span className="nm">{i === null ? <span className="mute">toque numa bolinha</span> : g.bolinhas[i]!.e.name}</span>
                {i !== null && <span aria-hidden="true">✕</span>}
              </button>
            </li>
          ))}
        </ol>
        <div className="bar" style={{ margin: 0 }}>
          <button type="button" className={'btn big' + (completo && !mudou ? ' envio-ok' : ' main')} id="onCorConfirmar" disabled={!completo || !mudou} onClick={mandar}>
            {completo && !mudou ? '✓ Palpite enviado' : g.meuPalpite ? 'Trocar o palpite' : 'Confirmar palpite'}
          </button>
          {isHost && <button type="button" className="btn" id="onCorLargar" title="Quem não deu palpite só não pontua nesta corrida" onClick={host.skip}>Largar agora</button>}
        </div>
        {!sozinho && (
          <p className="mute" style={{ margin: 0 }} role="status" id="onCorFaltam">
            Palpitaram {g.palpitaram.length} de {v.players.length}.{faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}
          </p>
        )}
        <ul className="bol-lista" id="onCorBolinhas">
          {ordem.map(i => {
            const b = g.bolinhas[i]!, lugar = sel.indexOf(i);
            return (
              <li key={i}>
                <button type="button" data-nome={b.e.name} data-i={i} aria-pressed={lugar >= 0} className={'bol-item' + (lugar >= 0 ? ' on' : '') + (b.minha ? ' minha' : '')}
                  style={{ ['--c' as string]: frColor(b.e.fr) } as CSSProperties} onClick={() => tocar(i)}>
                  <Bola e={b.e} img={imgs[i] ?? ''} />
                  <span className="nm">{b.e.name}</span>
                  <small className="mute">{donosTxt(b, sozinho)}</small>
                  {lugar >= 0 && <span className="lugar">{LUGARES[lugar]}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
  );
}

function Correr({ v, g, isHost }: { v: RoomView; g: CorridaView; isHost: boolean }) {
  const { host, recebido, palpites } = useMesa();
  // uma vez por corrida: recalcular a cada visão faria a corrida pular conforme a demora da rede
  const [inicio] = useState(() => recebido() - g.decorrido);
  const bolinhas = useEstavel(g.bolinhas);
  const imgs = useImagens(bolinhas.map(b => b.e), true);
  const corredores = useMemo(() => bolinhas.map((b, i): Corredor => ({ id: idDe(b.e), nome: b.e.name, img: imgs[i] ?? '', cor: corReal(b.e.fr) })), [bolinhas, imgs]);
  // várias pessoas na mesma tela: o palpite de cada uma
  const [todos] = useState(palpites);
  const palpite = useEstavel(todos.length ? todos.flatMap(p => p.palpite) : g.meuPalpite);
  const destaques = useMemo(() => [...new Set([...bolinhas.flatMap((b, i) => (b.minha || palpite?.includes(i) ? [idDe(b.e)] : []))])], [bolinhas, palpite]);
  const pista = useEstavel(g.pista!);
  return (
    <>
      {outraVersao(g.versao) ? <AvisoVersao />
        : <CorridaAuto pista={pista} ceu={ceuDa(corSettings(v.cfg.corrida).ceu, pista.semente)} semente={g.semente!} corredores={corredores} inicio={inicio} destaques={destaques} />}
      <div className="bol-rodape">
        <span className="mute">Corrida {g.corrida} de {g.corridas}</span>
        <span id="onCorMeu" className="bol-meu">
          {todos.length ? todos.map(p => <span key={p.nome}><b>{p.nome}:</b> {p.palpite.map(i => g.bolinhas[i]!.e.name).join(', ')}</span>)
            : g.meuPalpite ? g.meuPalpite.map((i, l) => <span key={l}><b>{LUGARES[l]}</b> {g.bolinhas[i]!.e.name}</span>) : <span className="mute">Você não deu palpite nesta corrida.</span>}
        </span>
        {isHost && <button type="button" className="btn mini" id="onCorPularResultado" onClick={host.skip}>Pular pro resultado</button>}
      </div>
    </>
  );
}

function Resultado({ v, g, isHost }: { v: RoomView; g: CorridaView; isHost: boolean }) {
  const { host, local, sozinho } = useMesa();
  const r = g.resultado!;
  const imgs = useImagens(g.bolinhas.map(b => b.e));
  const hostNome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  const meu = g.palpites!.find(p => p.id === v.me);
  const podio = r.ordem.slice(0, 3);
  const acerto = (i: number, l: number) => (podio[l] === i ? 'exato' : podio.includes(i) ? 'podio' : 'fora');
  return (
    <div className="stack" id="onCorResultado">
      <div className="panel stack">
        <Podio id="onCorPodio" itens={podio.map(i => ({ e: g.bolinhas[i]!.e, img: imgs[i] ?? '', nome: g.bolinhas[i]!.e.name, sub: <>{tempoTxt(r.tempos[i]!)} · {donosTxt(g.bolinhas[i]!, sozinho)}</> }))} />
        {(!local || sozinho) && <p className="bol-vencedor" id="onCorMeusPontos">{meu ? <>Seu palpite valeu <b>{pontosTxt(meu.pontos)}</b>.</> : 'Você não deu palpite nesta corrida.'}</p>}
        {isHost
          ? <div className="bar host-ctl" style={{ margin: 0 }}><button type="button" className="btn main big" id="onCorSeguir" onClick={host.next}>{g.corrida < g.corridas ? 'Próxima corrida' : 'Ver o placar final'}</button></div>
          : <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
      </div>
      <div className="bol-colunas">
        <div className="panel stack">
          <h3 style={{ margin: 0 }}>Palpites</h3>
          {g.palpites!.length ? (
            <ul className="bol-palpites" id="onCorPalpites">
              {g.palpites!.map(p => (
                <li key={p.id} data-nome={p.nome} data-pontos={p.pontos}>
                  <span className="quem"><b>{p.nome}</b><b>{pontosTxt(p.pontos)}</b></span>
                  <span className="itens">{p.palpite.map((i, l) => <span key={l} data-acerto={acerto(i, l)}><b>{LUGARES[l]}</b> {g.bolinhas[i]!.e.name}{acerto(i, l) === 'exato' ? ' ✓' : ''}</span>)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mute" style={{ margin: 0 }}>Ninguém deu palpite.</p>}
        </div>
        <div className="panel stack">
          <h3 style={{ margin: 0 }}>Ordem de chegada</h3>
          <ol className="bol-chegada" id="onCorOrdem">
            {r.ordem.map((i, l) => {
              const b = g.bolinhas[i]!;
              return <li key={i} className={b.minha ? 'meu' : undefined}><span className="pos">{l + 1}º</span><Bola e={b.e} img={imgs[i] ?? ''} /><span className="nm">{b.e.name} <small className="mute">{donosTxt(b, sozinho)}</small></span><span className="tempo">{tempoTxt(r.tempos[i]!)}</span></li>;
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

function Fim({ v, g, isHost }: { v: RoomView; g: CorridaView; isHost: boolean }) {
  return (
    <div className="stack" id="onCorFim">
      <FimBolinhas placar={g.placar} me={v.me} isHost={isHost} />
      <div className="panel stack">
        <h3 style={{ margin: 0 }}>Pódios</h3>
        <ul className="bol-palpites">
          {g.historico.map(h => (
            <li key={h.corrida}><span className="quem"><b>Corrida {h.corrida}</b></span><span className="itens">{h.podio.map((e, l) => <span key={l}><b>{LUGARES[l]}</b> {e.name}</span>)}</span></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
