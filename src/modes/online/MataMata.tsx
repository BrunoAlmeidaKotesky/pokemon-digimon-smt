// Telas do mata-mata de fichas (chave.ts): a ficha com um personagem por item (papel, atributo), o duelo de duas
// fichas lado a lado (no celular, uma em cima da outra) com o voto, a chave, o campeão com a galeria e o placar. Usadas
// pelo Time dos sonhos; recebem os rótulos dos itens e os textos do modo, então servem pra outro modo de fichas.
import { Fragment, type ReactNode } from 'react';
import type { ChaveVista, DueloVisto, FichaVista, RoomView } from '../../online/types';
import { host, player } from '../../online/runtime';
import { Card } from '../../components/Card';
import { SpinButton } from '../../components/SpinButton';
import type { useSpinAnim } from './useSpinAnim';
import './matamata.css';

const votosTxt = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`;
const vitoriasTxt = (n: number) => `${n} ${n === 1 ? 'vitória' : 'vitórias'}`;
const pontosTxt = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

/** Os textos de cada modo ("time", "criatura"...). */
export interface TextosFicha {
  /** "Vote no time mais irado" (a tela completa com o atalho do teclado) */
  pedido: string;
  /** botão de voto de cada lado: "Votar neste time" */
  votar: string;
  /** marca da ficha do próprio jogador: "seu time" */
  meu: string;
  /** depois do nome de quem passou por W.O.: "passou: quem montou o outro time saiu da sala." */
  wo: string;
  /** título do campeão: "Time campeão" */
  campeao: string;
  /** título da galeria: "Todos os times" */
  galeria: string;
  /** concordância do vencedor da roleta do host: "escolhido" (time) ou "escolhida" (criatura) */
  escolhido: string;
}

/** A última fase da chave tem um duelo só (e ninguém de folga): o próximo passo do host é ver o campeão. */
export const ehFinal = (chave: readonly ChaveVista[]) => {
  const e = chave[chave.length - 1];
  return !!e && e.duelos.length === 1 && !e.folga;
};

/** Uma ficha: cada item com o rótulo em cima e a carta do personagem (o sorteado pelo site vem marcado). */
export function FichaCartas({ rotulos, f, compacta, id }: { rotulos: readonly string[]; f: Pick<FichaVista, 'itens' | 'sorteados'>; compacta?: boolean; id?: string }) {
  return (
    // rótulo comprido ("Gostosinha da equipe") quebra em duas linhas; aí todos guardam o lugar de duas, e as cartas alinham
    <ol className={'fx-itens' + (compacta ? ' compacta' : '') + (rotulos.length > 6 ? ' muitos' : '') + (rotulos.some(r => r.length > 13) ? ' longos' : '')} id={id}>
      {rotulos.map((r, i) => {
        const e = f.itens[i] ?? null;
        return (
          <li key={i} className="fx-item" data-item={r}>
            <span className="fx-rotulo">{r}</span>
            {e
              ? <Card it={e} index={i} isStatic hideKey extra={f.sorteados.includes(i) ? <span className="fx-sorteado" title="O site completou este item com um sorteio">🎲 sorteado</span> : undefined} />
              : <span className="fx-vazio">vazio</span>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * O duelo da vez: as duas fichas com o botão de voto de cada uma, a contagem, o resultado (depois da roleta, quando é
 * ela que decide) e os controles do host. `extra` põe algo a mais em cada ficha (embaixo do nome).
 */
export function DueloFichas<F extends FichaVista>({ v, d, rotulos, anim, textos, final, extra }: {
  v: RoomView; d: DueloVisto<F>; rotulos: readonly string[]; anim: ReturnType<typeof useSpinAnim>; textos: TextosFicha;
  /** é o último duelo da chave */
  final: boolean;
  extra?: (f: F, lado: 0 | 1) => ReactNode;
}) {
  const r = d.resultado;
  // com roleta (empate, ninguém pra votar ou a do host), o resultado só aparece quando ela para
  const show = !!r && anim.done;
  const isHost = v.me === v.hostId;
  const hostNome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  return (
    <div className="stack" id="onFxDuelo" data-seq={d.seq}>
      <div className="fx-arena">
        {d.fichas.map((f, i) => {
          const lado = i as 0 | 1;
          const cls = ['fx-ficha', d.mine === lado && 'mine', anim.lit === lado && 'lit', anim.picked === lado && 'picked', show && (r!.w === lado ? 'win' : 'lose')].filter(Boolean).join(' ');
          return (
            <Fragment key={lado}>
              {i > 0 && <span className="vs fx-vs">VS</span>}
              <section className={cls} data-lado={lado} aria-label={f.nome}>
                <header className="fx-cab">
                  <h3 className="fx-nome">{f.nome}</h3>
                  {f.meu && <span className="tag fx-meu">{textos.meu}</span>}
                  {d.mine === lado && !r && <span className="tag fx-voto">seu voto</span>}
                  {show && <span className="fx-info"><b>{votosTxt(r!.votos[lado])}</b>{r!.quem && r!.quem[lado].length > 0 && <span className="who"> · {r!.quem[lado].join(', ')}</span>}</span>}
                </header>
                {extra?.(f, lado)}
                <FichaCartas rotulos={rotulos} f={f} />
                <button type="button" className={'btn big fx-votar' + (d.mine === lado ? ' main' : '')} data-lado={lado} disabled={!!r || !d.possoVotar}
                  onClick={() => player.vote(d.seq, lado)}>
                  {d.mine === lado ? '✓ ' : ''}{textos.votar} <kbd>{lado + 1}</kbd>
                </button>
              </section>
            </Fragment>
          );
        })}
      </div>
      <div className="vote-info" id="onFxVoto" role="status">
        {!r && <p style={{ margin: 0 }}>
          {!d.possoVotar ? 'Você está fora do ar: vota no próximo.' : d.mine === null ? `${textos.pedido} (1 ou 2 no teclado).` : 'Voto registrado (dá pra trocar até todos votarem).'}{' '}
          <span className="mute">Votaram {d.votaram} de {d.podem}.</span>
        </p>}
        {r && !show && <p style={{ margin: 0 }} id="onFxGirando"><b>
          {r.como === 'roleta' ? 'O host girou a roleta…' : r.como === 'empate' ? 'Empate! A roleta decide…' : 'Ninguém pode votar neste duelo: a roleta decide…'}
        </b></p>}
        {show && <p style={{ margin: 0 }} id="onFxResultado">
          <b>{d.fichas[r!.w].nome}</b>{' '}
          {r!.como === 'votos' && `venceu com ${votosTxt(r!.votos[r!.w])}.`}
          {r!.como === 'empate' && 'venceu na roleta, depois de um empate.'}
          {r!.como === 'sorteio' && 'venceu na roleta (ninguém podia votar neste duelo).'}
          {r!.como === 'roleta' && `foi ${textos.escolhido} pela roleta do host.`}
          {r!.como === 'wo' && textos.wo}
          {v.cfg.secret && r!.como !== 'wo' && <span className="mute"> Voto secreto: só a contagem aparece.</span>}
        </p>}
      </div>
      {isHost
        ? <div className="bar host-ctl">
            {!r && d.podem > 0 && <button className="btn" id="onFxFechar" title="Fecha a votação com os votos que já tem" onClick={host.close}>Encerrar votação</button>}
            {!r && v.cfg.roulette && <SpinButton onSpin={host.spin} disabled={false} />}
            {r && !show && <span className="mute">girando…</span>}
            {show && <button className="btn main" id="onFxProximo" onClick={host.next}>{final ? 'Ver o campeão' : 'Próximo duelo'}</button>}
          </div>
        : show && <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
    </div>
  );
}

/** A chave: as fases, com o vencedor de cada duelo em destaque (e, enquanto a roleta gira, sem entregar quem venceu). */
export function ChaveFichas({ chave, atual, girando, titulo }: { chave: readonly ChaveVista[]; atual: number; girando: boolean; titulo: string }) {
  const ultima = chave.length - 1;
  return (
    <details className="panel" id="onFxChave" open>
      <summary><b>{titulo}</b></summary>
      <div className="fx-chave">
        {chave.map((e, i) => (
          <div key={i} className="fx-fase">
            <h4>{e.titulo}</h4>
            <ul>
              {e.duelos.map((y, j) => {
                const x = girando && i === ultima && j === atual ? { ...y, w: null } : y;
                return (
                  <li key={j}>
                    <span className={x.w === 0 ? 'w' : x.w === 1 ? 'l' : ''}>{x.a}</span>
                    <span className="mute"> × </span>
                    <span className={x.w === 1 ? 'w' : x.w === 0 ? 'l' : ''}>{x.b}</span>
                    {x.wo && x.w !== null && <span className="mute"> (W.O.)</span>}
                  </li>
                );
              })}
              {e.folga && <li className="mute">{e.folga} passou direto</li>}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

/** O fim: a campeã (com o dono) e a galeria de todas as fichas da chave. */
export function FimFichas<F extends FichaVista>({ campeao, galeria, rotulos, textos, extra }: {
  campeao: F | null; galeria: readonly F[]; rotulos: readonly string[]; textos: TextosFicha; extra?: (f: F) => ReactNode;
}) {
  return (
    <div className="stack">
      {campeao
        ? <div className="panel stack fx-campeao" id="onFxCampeao">
            <h3 style={{ margin: 0 }}><span className="crown">♛</span> {textos.campeao}</h3>
            <p className="fx-campeao-nome"><b id="onFxCampeaoNome">{campeao.nome}</b> <span className="mute">de <span id="onFxCampeaoDono">{campeao.dono}</span> · {vitoriasTxt(campeao.vitorias)}</span></p>
            {extra?.(campeao)}
            <FichaCartas rotulos={rotulos} f={campeao} />
          </div>
        : <div className="panel" id="onFxCampeao"><p style={{ margin: 0 }}>Sem campeão: ninguém montou nada.</p></div>}
      {galeria.length > 0 && (
        <details className="panel" id="onFxGaleria" open>
          <summary><b>{textos.galeria}</b></summary>
          <div className="fx-galeria">
            {galeria.map((f, i) => (
              <section key={i} className={'fx-ficha compacta' + (campeao && i === 0 ? ' win' : '')} aria-label={f.nome}>
                <header className="fx-cab">
                  <h4 className="fx-nome">{campeao && i === 0 && <span className="crown">♛ </span>}{f.nome}</h4>
                  <span className="mute fx-dono">de {f.dono}{f.meu ? ' (você)' : ''} · {vitoriasTxt(f.vitorias)}</span>
                </header>
                {extra?.(f)}
                <FichaCartas rotulos={rotulos} f={f} compacta />
              </section>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** O placar da partida (mais pontos primeiro). */
export function PlacarFichas({ placar, me, nota }: { placar: readonly { id: string; nome: string; pontos: number }[]; me: string; nota?: ReactNode }) {
  const max = Math.max(0, ...placar.map(p => p.pontos));
  return (
    <div className="panel stack" id="onFxPlacar">
      <h3 style={{ margin: 0 }}>Placar</h3>
      <ol className="fx-placar">
        {placar.map((p, i) => (
          <li key={p.id} data-nome={p.nome} className={max > 0 && p.pontos === max ? 'lider' : undefined}>
            <span className="pos">{i + 1}º</span><span className="nm">{p.nome}{p.id === me && <span className="mute"> (você)</span>}</span><b>{pontosTxt(p.pontos)}</b>
          </li>
        ))}
      </ol>
      {nota && <p className="mute" style={{ margin: 0, fontSize: 13 }}>{nota}</p>}
    </div>
  );
}
