// Pedaços do futebol que a aba (sem sala) e a sala online dividem: regras, escolha do time, escalação e resumo do jogo.
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import './futebol.css';
import type { Atributos, Escalado, Time } from '../../futebol/tipos';
import { ATRIBUTOS, CORES_TIME, NOME_ATRIBUTO, NOME_TIME, POR_TIME } from '../../futebol/tipos';
import { geral } from '../../futebol/atributos';
import { campoPara } from '../../futebol/campo';
import { SORTEIO, type Base } from '../../futebol/elenco';
import { LIMITES_PLACAS } from '../../futebol/placas';
import { IMPEDIMENTO_DE, MINUTOS, type Elenco, type RegrasFut, type ResumoFut } from '../../futebol/jogo';
import { NIVEIS, type Nivel, type Partida } from '../../futebol/partida';
import { sorteDe } from '../../futebol/sorte';
import { TIMES_PRONTOS, timePronto } from '../../futebol/times';
import { sortearTorcida } from '../../futebol/torcida';
import { recolorivel } from '../../paleta/fonte';
import { app, frColor, label } from '../../state/app';
import type { Entry } from '../../types';
import { Segmented, Stepper, Switch } from '../../components/Controls';
import { Bola } from '../online/Bolinhas';
import { EditorItens } from '../online/EditorItens';

export const corTime = (t: Time) => ({ ['--t' as string]: CORES_TIME[t] }) as CSSProperties;
const NOME_NIVEL: Record<Nivel, string> = { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' };
const NOME_CENARIO = { quadra: 'quadra de bairro', arena: 'arena', estadio: 'estádio lotado' } as const;

/** "Futebol · 5 contra 5 · 2 tempos de 2 min" */
export const resumoFutebol = (r: RegrasFut, n = r.n) => `Futebol · ${n} contra ${n} · 2 tempos de ${r.minutos} min${r.faltas ? '' : ' · sem faltas'}${r.penaltis ? ' · empate vai pros pênaltis' : ''}`;

export function RegrasConfig({ pre, r, n = r.n, mudar, desligado = false }: { pre: string; r: RegrasFut; n?: number; mudar: (p: Partial<RegrasFut>) => void; desligado?: boolean }) {
  return (
    <>
      <div className="row-label"><span>Jogadores por time</span>
        <Stepper id={pre + 'N'} ariaLabel="Jogadores por time" value={r.n} min={POR_TIME.min} max={POR_TIME.max} disabled={desligado} onChange={v => mudar({ n: v })} />
      </div>
      <p className="note fut-nota" id={pre + 'Cenario'}>
        {n > r.n && `Com essa gente toda, o time sobe pra ${n}. `}Contando o goleiro, que é do computador. Com {n} de cada lado, o jogo é em {campoPara(n).cenario === 'estadio' ? 'um' : 'uma'} {NOME_CENARIO[campoPara(n).cenario]}.
      </p>
      <div className="row-label"><span>Minutos por tempo</span>
        <Segmented id={pre + 'Minutos'} ariaLabel="Minutos por tempo" value={r.minutos} disabled={desligado} options={MINUTOS.map(v => ({ value: v as number, label: `${v} min` }))} onChange={minutos => mudar({ minutos })} />
      </div>
      <div className="row-label"><span>Nível do computador</span>
        <Segmented id={pre + 'Nivel'} ariaLabel="Nível do computador" value={r.nivel} disabled={desligado} options={NIVEIS.map(v => ({ value: v, label: NOME_NIVEL[v] }))} onChange={nivel => mudar({ nivel })} />
      </div>
      <Switch id={pre + 'Faltas'} checked={r.faltas} disabled={desligado} onChange={faltas => mudar({ faltas })} title="Faltas e cartões">Carrinho por trás derruba, dá cartão, e na área é pênalti.</Switch>
      <Switch id={pre + 'Impedimento'} checked={r.impedimento} disabled={desligado} onChange={impedimento => mudar({ impedimento })} title="Impedimento">Vale a partir de {IMPEDIMENTO_DE} por time.</Switch>
      <Switch id={pre + 'Penaltis'} checked={r.penaltis} disabled={desligado} onChange={penaltis => mudar({ penaltis })} title="Empate vai pros pênaltis">Cinco cobranças de cada lado e depois morte súbita.</Switch>
      <div className="stack fut-placas">
        <h4>Placas em volta do campo</h4>
        {!desligado && <p className="mute fut-nota">Escreva o que aparece nas propagandas do fundo. Cada mensagem vira uma placa e todo mundo vê.</p>}
        <EditorItens id={pre + 'Placas'} itens={r.placas} limites={LIMITES_PLACAS} disabled={desligado} onMudar={placas => mudar({ placas })} rotulo="placa" rotuloPlural="placas" />
      </div>
    </>
  );
}

/** De onde vêm as vagas que ninguém escolheu: sorteio ou um time pronto. */
export function EscolherBase({ pre, time, base, mudar, desligado = false }: { pre: string; time: Time; base: Base; mudar: (b: Base) => void; desligado?: boolean }) {
  const t = timePronto(base);
  return (
    <div className="fut-base">
      <label className="row-label"><span>Time</span>
        <select id={`${pre}Base${time}`} aria-label={`Time ${NOME_TIME[time]}`} value={t ? base : SORTEIO} disabled={desligado} onChange={e => mudar(e.target.value)}>
          <option value={SORTEIO}>Sorteado</option>
          {TIMES_PRONTOS.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
      </label>
      <p className="mute fut-nota">{t ? <>{t.lema}: {t.gente.slice(0, 5).map(g => g[1].replace(/ \(.*/, '')).join(', ')}…</> : 'Cada vaga sai de uma franquia marcada, misturando todas.'}</p>
    </div>
  );
}

const corNota = (v: number) => (v >= 80 ? 'alto' : v < 50 ? 'baixo' : undefined);
export function Notas({ at }: { at: Atributos }) {
  return <dl className="fut-notas">{ATRIBUTOS.map(a => <div key={a} title={NOME_ATRIBUTO[a]}><dt>{a.toUpperCase()}</dt><dd data-nota={corNota(at[a])}>{at[a]}</dd></div>)}</dl>;
}

/** A escalação de um time: tocar em dois troca os dois de lugar (o primeiro é o goleiro). */
export function Escalacao({ time, elenco, imgs, bandeira = '', aoTrocar, children }: { time: Time; elenco: readonly Elenco[]; imgs: readonly string[]; bandeira?: string; aoTrocar?: (a: number, b: number) => void; children?: ReactNode }) {
  const [sel, setSel] = useState<number | null>(null);
  const media = Math.round(elenco.reduce((s, x) => s + geral(x.at), 0) / (elenco.length || 1));
  const tocar = (i: number) => { if (sel === null) setSel(i); else { if (sel !== i) aoTrocar?.(sel, i); setSel(null); } };
  return (
    <section className="panel stack fut-time" style={corTime(time)} data-time={time} aria-label={`Time ${NOME_TIME[time]}`}>
      <h3>{bandeira ? <img className="fut-bandeira" src={bandeira} alt={`Bandeira do ${NOME_TIME[time]}`} /> : <i aria-hidden="true" />}{NOME_TIME[time]} <small className="mute">média {media}</small></h3>
      {children}
      <ol className="fut-escala">
        {elenco.map((x, i) => {
          const dentro = <>
            <span className="vaga">{i ? i + 1 : 'GOL'}</span>
            <Bola e={x.e} img={imgs[i] ?? ''} />
            <span className="nm"><b>{x.e.name}</b><small style={{ color: frColor(x.e.fr) }}>{label(x.e.fr)}</small></span>
            <span className="geral" title="Nota geral">{geral(x.at)}</span>
            <Notas at={x.at} />
          </>;
          return <li key={x.e.fr + x.e.name}>{aoTrocar ? <button type="button" aria-pressed={sel === i} className={sel === i ? 'on' : ''} onClick={() => tocar(i)}>{dentro}</button> : <div>{dentro}</div>}</li>;
        })}
      </ol>
    </section>
  );
}

/** Os times como a cena quer (imagem já resolvida). */
export function useEscalados(times: readonly [readonly Elenco[], readonly Elenco[]], imgs: readonly string[]): [Escalado[], Escalado[]] {
  return useMemo(() => {
    const um = (l: readonly Elenco[], de: number) => l.map((x, i): Escalado => ({ nome: x.e.name.replace(/ \((FF|Generation) [^)]*\)$/, ''), fr: x.e.fr, img: imgs[de + i] ?? '', at: x.at }));
    return [um(times[0], 0), um(times[1], times[0].length)];
  }, [times, imgs]);
}
/**
 * Imagens pra arquibancada: mais do que cabe, que parte delas não serve (foto, cena). Franquia que não dá pra recortar
 * fica de fora. Com economia de dados ligada, ninguém.
 */
export function useTorcida(todos: readonly Entry[], semente: number): string[] {
  return useMemo(() => ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? [] : sortearTorcida(Object.fromEntries(Object.entries(app.lists).filter(([fr]) => recolorivel(fr))), todos, 60, sorteDe(semente))), [todos, semente]);
}
export const todosDe = (times: readonly [readonly Elenco[], readonly Elenco[]], bola: Entry | null): Entry[] => [...times[0], ...times[1]].map(x => x.e).concat(bola ? [bola] : []);

const LINHAS: [string, (n: Partida['numeros'], t: Time) => string | number][] = [
  ['Posse de bola', (n, t) => `${Math.round((n.posse[t] / (n.posse[0] + n.posse[1] || 1)) * 100)}%`],
  ['Chutes', (n, t) => n.chutes[t]], ['No gol', (n, t) => n.noGol[t]],
  ['Passes certos', (n, t) => `${n.certos[t]} de ${n.passes[t]}`], ['Desarmes', (n, t) => n.desarmes[t]], ['Defesas do goleiro', (n, t) => n.defesas[t]],
  ['Escanteios', (n, t) => n.escanteios[t]], ['Impedimentos', (n, t) => n.impedimentos[t]], ['Faltas', (n, t) => n.faltas[t]],
  ['Cartões amarelos', (n, t) => n.amarelos[t]], ['Cartões vermelhos', (n, t) => n.vermelhos[t]],
];
export function ResumoJogo({ f, nomes }: { f: ResumoFut; nomes: readonly string[] }) {
  const fez = (t: Time) => f.disputa?.[t].filter(Boolean).length ?? 0;
  return (
    <div className="panel stack fut-fim" id="futResumo">
      <p className="fut-vence" role="status">{f.vence === null ? 'Empate!' : <><b style={{ color: CORES_TIME[f.vence] }}>{NOME_TIME[f.vence]}</b> venceu{f.disputa ? ' nos pênaltis' : ''}!</>}</p>
      <p className="fut-placar" id="futPlacar" aria-label={`Vermelho ${f.placar[0]}, Azul ${f.placar[1]}`}>
        <span style={corTime(0)}>{f.placar[0]}</span>{f.disputa && <small>({fez(0)})</small>}<i aria-hidden="true">×</i>{f.disputa && <small>({fez(1)})</small>}<span style={corTime(1)}>{f.placar[1]}</span>
      </p>
      {f.gols.length > 0 && (
        <ul className="fut-gols" id="futGols">
          {f.gols.map((g, i) => <li key={i} data-time={g.time} style={corTime(g.time)}><b>{Math.max(1, Math.ceil(g.minuto))}'</b> {nomes[g.j]}{g.contra && ' (contra)'}{g.passe >= 0 && <small className="mute"> passe de {nomes[g.passe]}</small>}</li>)}
        </ul>
      )}
      <table className="fut-numeros"><thead><tr><th scope="col">Vermelho</th><th /><th scope="col">Azul</th></tr></thead>
        <tbody>{LINHAS.map(([t, v]) => <tr key={t}><td>{v(f.numeros, 0)}</td><th scope="row">{t}</th><td>{v(f.numeros, 1)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
