// O que os modos de bolinhas (Corrida de bolinhas, Pilote a bolinha e Empurra-empurra) têm em comum na tela: a configuração da
// pista, a bolinha com o personagem dentro, o pódio, os tempos e o placar final.
import type { CSSProperties, ReactNode } from 'react';
import './bolinhas.css';
import type { Entry } from '../../types';
import type { OnlineConfig } from '../../online/types';
import { BOL_CEUS, BOL_CORRIDAS, BOL_DIFICULDADES, BOL_TAMANHOS } from '../../online/corrida';
import { NOME_CEU, VERSAO_BOLINHAS, type CeuCfg, type Dificuldade, type Tamanho } from '../../bolinhas/tipos';
import { frColor, label } from '../../state/app';
import type { Filtros } from '../../filtros/facetas';
import { FiltroFranquias } from '../../components/FiltroFranquias';
import { FranchiseToggle, Segmented, Stepper } from '../../components/Controls';
import { useMesa } from '../bolinhas/mesa';
import { nomeLista } from './Play';
import { PlacarFichas } from './MataMata';

export const NOME_TAMANHO: Record<Tamanho, string> = { curta: 'Curta', media: 'Média', longa: 'Longa' };
export const NOME_DIFICULDADE: Record<Dificuldade, string> = { facil: 'Fácil', media: 'Média', dificil: 'Difícil' };
export const corridasTxt = (n: number) => `${n} ${n === 1 ? 'corrida' : 'corridas'}`;
export const pontosTxt = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;
/** "0:32,45" */
export function tempoTxt(ms: number): string {
  const c = Math.round(ms / 10);
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')},${String(c % 100).padStart(2, '0')}`;
}
/** A cor da franquia como cor de verdade (a cena 3D não entende `var(--x)`). */
export function corReal(fr: string): string {
  const c = frColor(fr), nome = /^var\((--[^,)]+)/.exec(c)?.[1];
  return nome ? getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || '#888888' : c;
}

// ---------- configuração no lobby ----------

type Cfg = OnlineConfig['corrida'] | OnlineConfig['pilotos'];
type Franquias = Pick<Cfg, 'frs' | 'filtros'>;
type Mudar = (p: { frs?: string[]; corridas?: number; tamanho?: Tamanho; dificuldade?: Dificuldade; ceu?: Cfg['ceu'] }) => void;

export function FranquiasBolinhas({ pre, c, frs, isHost, mudar, onFiltro }: {
  pre: string; c: Franquias; frs: string[]; isHost: boolean; mudar: (p: { frs: string[] }) => void; onFiltro: (f: Filtros) => void;
}) {
  return (
    <>
      <div className="fr-toggles" id={pre + 'Fr'}>
        {frs.map(k => (
          <FranchiseToggle key={k} k={k} id={`${pre}_${k}`} disabled={!isHost} checked={c.frs.includes(k)}
            onChange={on => mudar({ frs: on ? frs.filter(x => x === k || c.frs.includes(x)) : c.frs.filter(x => x !== k) })} />
        ))}
      </div>
      <FiltroFranquias id={pre + 'Filtro'} frs={c.frs} filtros={c.filtros} disabled={!isHost} onMudar={onFiltro} />
    </>
  );
}

export function PistaBolinhas({ pre, c, isHost, mudar }: { pre: string; c: Cfg; isHost: boolean; mudar: Mudar }) {
  return (
    <>
      <div className="row-label"><span>Corridas</span>
        <Stepper id={pre + 'Corridas'} ariaLabel="Corridas" value={c.corridas} min={BOL_CORRIDAS.min} max={BOL_CORRIDAS.max} disabled={!isHost} onChange={corridas => mudar({ corridas })} />
      </div>
      <div className="row-label"><span>Tamanho da pista</span>
        <Segmented id={pre + 'Tamanho'} ariaLabel="Tamanho da pista" value={c.tamanho} disabled={!isHost} options={BOL_TAMANHOS.map(t => ({ value: t, label: NOME_TAMANHO[t] }))} onChange={tamanho => mudar({ tamanho })} />
      </div>
      <div className="row-label"><span>Dificuldade</span>
        <Segmented id={pre + 'Dificuldade'} ariaLabel="Dificuldade" value={c.dificuldade} disabled={!isHost} options={BOL_DIFICULDADES.map(d => ({ value: d, label: NOME_DIFICULDADE[d] }))} onChange={dificuldade => mudar({ dificuldade })} />
      </div>
      <CeuBolinhas pre={pre} ceu={c.ceu} isHost={isHost} quando="Sorteado a cada corrida" onChange={ceu => mudar({ ceu })} />
    </>
  );
}
export function CeuBolinhas({ pre, ceu, isHost, quando, onChange }: { pre: string; ceu: CeuCfg; isHost: boolean; quando: string; onChange: (c: CeuCfg) => void }) {
  return (
    <label className="row-label"><span>Céu</span>
      <select id={pre + 'Ceu'} value={ceu} disabled={!isHost} onChange={e => onChange(e.target.value as CeuCfg)}>
        {BOL_CEUS.map(k => <option key={k} value={k}>{k === 'sorteado' ? quando : NOME_CEU[k]}</option>)}
      </select>
    </label>
  );
}

// ---------- partida ----------

/** Aparelho com outra versão do site veria outra pista: melhor avisar que mostrar uma corrida errada. */
export const outraVersao = (versao: number) => versao !== VERSAO_BOLINHAS;
export function AvisoVersao() {
  return (
    <div className="note bad stack" id="onBolVersao" role="alert">
      <p style={{ margin: 0 }}>O site foi atualizado, e este aparelho está com uma versão diferente da do host: a partida apareceria errada aqui. Recarregue a página pra voltar pra sala.</p>
      <div><button type="button" className="btn" onClick={() => location.reload()}>Recarregar</button></div>
    </div>
  );
}

/** A bolinha com o personagem dentro. */
export function Bola({ e, img, cor }: { e: Entry; img: string; cor?: string }) {
  return (
    <span className="bol-bola" style={{ ['--c' as string]: cor ?? frColor(e.fr) } as CSSProperties}>
      {img ? <img src={img} alt="" draggable={false} /> : <span aria-hidden="true">{e.name.slice(0, 1)}</span>}
    </span>
  );
}

export interface NoPodio { e: Entry; img: string; nome: string; sub?: ReactNode; cor?: string; /** quando há empate (sem isto, a ordem da lista) */ lugar?: number }
/** Os três primeiros (menos, se menos gente chegou). */
export function Podio({ id, itens }: { id: string; itens: NoPodio[] }) {
  return (
    <ol className="bol-podio" id={id}>
      {itens.slice(0, 3).map((p, i) => (
        <li key={i} data-lugar={i + 1}>
          <Bola e={p.e} img={p.img} cor={p.cor} />
          <b className="nm">{p.nome}</b>
          {p.sub && <small className="mute">{p.sub}</small>}
          <span className="degrau">{p.lugar ?? i + 1}º</span>
        </li>
      ))}
    </ol>
  );
}

/** Quem ganhou o jogo (empate divide a vitória) e o placar. */
export function FimBolinhas({ placar, me, isHost }: { placar: { id: string; nome: string; pontos: number }[]; me: string; isHost: boolean }) {
  const { local } = useMesa();
  const max = Math.max(0, ...placar.map(p => p.pontos));
  const quem = max > 0 ? placar.filter(p => p.pontos === max).map(p => p.nome) : [];
  return (
    <>
      <div className="panel"><p className="bol-vencedor" id="onBolVencedor">
        {local && placar.length === 1 ? <>Você fez <b>{pontosTxt(max)}</b>.</> : !quem.length ? 'Ninguém pontuou desta vez.' : quem.length === 1 ? <><span className="crown">♛</span> <b>{quem[0]}</b> venceu com {pontosTxt(max)}!</>
          : <><span className="crown">♛</span> <b>{nomeLista(quem)}</b> empataram e dividem a vitória, com {pontosTxt(max)} cada.</>}
      </p></div>
      <PlacarFichas placar={placar} me={me} nota={isHost && !local ? 'Volte ao lobby pra jogar de novo.' : undefined} />
    </>
  );
}

/** Quem é o personagem, em uma linha: "Pikachu (Pokémon)". */
export const Quem = ({ e }: { e: Entry }) => <><b>{e.name}</b> <span className="mute">({label(e.fr)})</span></>;
