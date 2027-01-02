import type { ReactNode } from 'react';
import type { OnlineConfig, OnlineMode, RoomView } from '../../online/types';
import { host, player } from '../../online/runtime';
import { app, label } from '../../state/app';
import { isCustomKey } from '../../customs/model';
import { DraftConfig } from './Draft';
import { AdivinhaConfig, resumoAdivinha } from './Adivinha';
import { BatizadoConfig, resumoBatizado } from './Batizado';
import { DesenhoConfig, resumoDesenho } from './Desenho';
import { AoVivoConfig, resumoAoVivo } from './AoVivo';
import { TelefoneConfig, resumoTelefone } from './Telefone';
import { PartesConfig, resumoPartes } from './Partes';
import { CamisetaConfig, resumoCamiseta } from './Camiseta';
import { GaleraConfig, resumoGalera } from './Galera';
import { TimesConfig, resumoTimes } from './Times';
import { FrankConfig, resumoFrank } from './Frank';
import { TunadoConfig, resumoTunado } from './Tunado';
import { CorridaConfig, resumoCorrida } from './Corrida';
import { PilotosConfig, resumoPilotos } from './Pilotos';
import { EmpurraConfig, resumoEmpurra } from './Empurra';
import { FutebolConfig, resumoFutebolSala } from './Futebol';
import { useCustoms, mineActions } from '../customs/Customs';
import { CustomEditor, type CustomActions } from '../customs/CustomEditor';
import { Segmented, Switch, FranchiseToggle, SideSelect, Stepper } from '../../components/Controls';
import { RANK_SIZE } from '../../core/rank';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { avisoCampeonato, avisoRanking, comFiltros } from '../../filtros/listas';
import { useCatalogos } from '../../filtros/catalogos';

/** Mini desenho de cada modo: cartas lado a lado, chave ou time. */
function ModeIcon({ m }: { m: OnlineMode }) {
  const card = (x: number, y: number, w = 9, h = 12) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx="1.5" />;
  const body: Record<OnlineMode, ReactNode> = {
    duel: [card(6, 6), card(21, 6)],
    trio: [card(2, 6, 8), card(14, 6, 8), card(26, 6, 8)],
    quartet: [card(8, 2, 9, 7), card(19, 2, 9, 7), card(8, 13, 9, 7), card(19, 13, 9, 7)],
    cup: <path d="M3 4h7v5H3zM3 15h7v5H3zM10 6.5h4v11h-4M14 12h5M19 9.5h7v5h-7" fill="none" strokeWidth="1.6" />,
    draft: [card(4, 9, 8, 11), card(11, 5, 8, 11), card(18, 2, 8, 11), <path key="c" d="M28 15l2.5 2.5L35 12" fill="none" strokeWidth="2" />],
    // pódio: 2º, 1º e 3º lugar
    rank: [card(4, 11, 9, 11), card(14.5, 4, 9, 18), card(25, 15, 9, 7)],
    // carta virada com um "?"
    adivinha: [card(13, 2, 13, 20), <path key="q" d="M16.5 8.5a3 3 0 1 1 4.2 2.7c-.9.5-1.2 1-1.2 2v.8M19.5 17v.5" fill="none" stroke="var(--panel)" strokeWidth="1.8" strokeLinecap="round" />],
    // carta com uma etiqueta de nome pendurada
    batizado: [card(4, 2, 13, 20), <path key="t" d="M20 8h10l5 4-5 4H20z" />, <circle key="f" cx="31.5" cy="12" r="1.3" fill="var(--panel)" />],
    // folha com um rabisco e um lápis
    desenho: [card(4, 2, 18, 20), <path key="r" d="M7.5 16c2-4 4-6 6-3s3 1 5-3" fill="none" stroke="var(--panel)" strokeWidth="1.6" strokeLinecap="round" />,
      <path key="l" d="M25 20l2-6 7-9 3 2.3-7 9z" />],
    // folha com um rabisco e um balão de chute
    aovivo: [card(3, 4, 17, 18), <path key="r" d="M6 17c2-5 4-7 6-4s3 0 5-4" fill="none" stroke="var(--panel)" strokeWidth="1.6" strokeLinecap="round" />,
      <path key="b" d="M23 3h12v8h-7l-3 3v-3h-2z" />],
    // três quadrinhos em fila, ligados
    telefone: [card(1, 7, 10, 10), card(14, 7, 10, 10), card(27, 7, 10, 10), <path key="s" d="M11 12h3M24 12h3" fill="none" strokeWidth="1.6" />],
    // folha dividida em três faixas
    partes: [<rect key="a" x="10" y="1" width="18" height="7" rx="1.5" />, <rect key="b" x="10" y="9" width="18" height="7" rx="1.5" />, <rect key="c" x="10" y="17" width="18" height="6" rx="1.5" />],
    // uma camiseta com um rabisco no peito
    camiseta: [<path key="c" d="M15 2.5c1.2 2.4 6.8 2.4 8 0l6.5 2.6 4 7-4.3 2.6-1.7-2.4V22H10.5V12.3l-1.7 2.4-4.3-2.6 4-7z" />,
      <path key="r" d="M15.5 15c1.4-3 2.6-3.6 3.6-1.6s2 1.4 3.4-1.4" fill="none" stroke="var(--panel)" strokeWidth="1.5" strokeLinecap="round" />],
    // três pessoas e uma coroa em cima da do meio
    galera: [<circle key="a" cx="8" cy="12" r="3" />, <circle key="b" cx="30" cy="12" r="3" />, <circle key="c" cx="19" cy="10.5" r="3.6" />,
      <path key="p" d="M2.5 22a5.5 5.5 0 0 1 9.3-4M26.2 18a5.5 5.5 0 0 1 9.3 4M12 22a7 7 0 0 1 14 0z" />,
      <path key="k" d="M15 5.5l-.8-4 2.7 1.7L19 .6l2.1 2.6 2.7-1.7-.8 4z" />],
    // escudo com uma estrela, entre dois do time
    times: [<path key="e" d="M19 1l12 3.5V11c0 6-5 10-12 12C12 21 7 17 7 11V4.5z" />,
      <path key="s" d="M19 6l1.2 3.4 3.6.1-2.9 2.1 1 3.4-2.9-2-2.9 2 1-3.4-2.9-2.1 3.6-.1z" fill="var(--panel)" stroke="none" />,
      <circle key="a" cx="2.8" cy="11" r="2.2" />, <path key="b" d="M0 21a2.8 3 0 0 1 5.6 0z" />,
      <circle key="c" cx="35.2" cy="11" r="2.2" />, <path key="d" d="M32.4 21a2.8 3 0 0 1 5.6 0z" />],
    // um boneco com asas e chifres rabiscados por cima
    tunado: [<circle key="c" cx="19" cy="8" r="4.5" />, <path key="b" d="M12 22c0-5 3-8 7-8s7 3 7 8z" />,
      <path key="a" d="M11.5 16C7 9 3 9 1.5 11c3 0 3 2 3 3.500c2 0 3 1 3.500 3zM26.500 16C31 9 35 9 36.500 11c-3 0-3 2-3 3.500c-2 0-3 1-3.500 3z" fill="none" strokeWidth="1.6" strokeLinejoin="round" />,
      <path key="h" d="M15.500 4L13.500 1M22.500 4l2-3" fill="none" strokeWidth="1.8" strokeLinecap="round" />],
    // três bolinhas descendo uma rampa
    corrida: [<path key="r" d="M1 8l24 12h12" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
      <circle key="a" cx="8" cy="6.500" r="3.500" />, <circle key="b" cx="18" cy="11.500" r="3.500" />, <circle key="c" cx="30" cy="15" r="3.500" />],
    // uma bolinha grande com setas dos lados
    pilotos: [<circle key="b" cx="19" cy="12" r="8" />, <path key="f" d="M11.500 10c4 3 11 3 15 0" fill="none" stroke="var(--panel)" strokeWidth="1.6" />,
      <path key="s" d="M7 7l-5 5 5 5M31 7l5 5-5 5" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />],
    // duas bolinhas se batendo em cima de um chão com um pedaço caindo
    empurra: [<circle key="a" cx="12" cy="9" r="6" />, <circle key="b" cx="26" cy="9" r="6" />,
      <path key="f" d="M19 1v3M14.500 1.500l1.500 2M23.500 1.500l-1.500 2" fill="none" strokeWidth="1.6" strokeLinecap="round" />,
      <path key="c" d="M3 17h22v3.500H3z" />, <path key="d" d="M28 19.500l7-1.500.8 3.300-7 1.600z" />],
    // gol com rede e a bola chegando
    futebol: [<path key="g" d="M3 21V4h26v17" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
      <path key="r" d="M9.500 5v12M16 5v9M22.500 5v12M4 10h24M4 16h24" fill="none" strokeWidth="0.9" opacity="0.7" />, <circle key="b" cx="30" cy="17.500" r="5" />],
    // cabeça costurada, com os parafusos do lado
    frank: [<rect key="h" x="11" y="2" width="16" height="20" rx="3" />,
      <rect key="e" x="6" y="12" width="5" height="4" rx="1" />, <rect key="d" x="27" y="12" width="5" height="4" rx="1" />,
      <path key="c" d="M13 7.5h12M15.5 5.5v4M19 5.5v4M22.5 5.5v4" fill="none" stroke="var(--panel)" strokeWidth="1.3" />,
      <path key="o" d="M15 13h2.5M20.5 13H23M16 18h6" fill="none" stroke="var(--panel)" strokeWidth="1.6" strokeLinecap="round" />],
  };
  return <svg className="mode-icon" viewBox="0 0 38 24" aria-hidden="true">{body[m]}</svg>;
}

const MODES: { m: OnlineMode; t: string; d: string }[] = [
  { m: 'duel', t: 'Duelo', d: '2 cartas, quem vence fica' },
  { m: 'trio', t: 'Trio', d: '3 cartas, quem vence fica' },
  { m: 'quartet', t: 'Quarteto', d: '4 cartas, quem vence fica' },
  { m: 'cup', t: 'Campeonato', d: 'mata-mata de 8 a 128' },
  { m: 'draft', t: 'Draft', d: 'cada um monta um time em segredo' },
  { m: 'rank', t: 'Ranking', d: 'monte um top às cegas, um por vez' },
  { m: 'galera', t: 'Top da galera', d: 'cada um escolhe os seus e a sala faz o ranking' },
  { m: 'times', t: 'Time dos sonhos', d: 'cada um monta um time com papéis; a sala vota no mais irado' },
  { m: 'frank', t: 'Frankenstein', d: 'monte uma criatura com pedaços de personagens e desenhe; a sala vota' },
  { m: 'tunado', t: 'Tunado', d: 'um tema, um texto, um personagem: desenhe por cima dele; a sala vota' },
  { m: 'corrida', t: 'Corrida de bolinhas', d: 'seus personagens correm sozinhos; acerte o top 3' },
  { m: 'pilotos', t: 'Pilote a bolinha', d: 'cada um controla a sua numa pista cheia de armadilhas' },
  { m: 'empurra', t: 'Empurra-empurra', d: 'derrube os outros da arena antes que o chão acabe' },
  { m: 'futebol', t: 'Futebol', d: 'dois times de personagens, até 11 de cada lado; cada um controla os seus' },
  { m: 'adivinha', t: 'Adivinha', d: 'descubra o personagem, um chute por vez' },
  { m: 'batizado', t: 'Batizado', d: 'dê nome ao bicho; a sala vota no melhor' },
  { m: 'desenho', t: 'Desenho', d: 'desenhe e vote, adivinhe ao vivo, telefone sem fio, monstro em partes' },
  { m: 'camiseta', t: 'Camiseta', d: 'desenhos e respostas de todos viram camisetas que duelam' },
];
const SIZES = [8, 16, 32, 64, 128];
/** Modos que já funcionam online. */
// Ao vivo, Telefone e Monstro viraram tipos do Desenho (sem carta própria)
export const READY_MODES: OnlineMode[] = ['duel', 'trio', 'quartet', 'cup', 'draft', 'rank', 'galera', 'times', 'frank', 'tunado', 'corrida', 'pilotos', 'empurra', 'futebol', 'adivinha', 'batizado', 'desenho', 'camiseta'];
const SIDE_IDS = { duel: ['onDuelA', 'onDuelB'], trio: ['onTrio0', 'onTrio1', 'onTrio2'], quartet: ['onQuartet0', 'onQuartet1', 'onQuartet2', 'onQuartet3'] } as const;

/** Resumo de uma linha da configuração (barra do "Começar"), com o filtro por franquia no fim. */
function resumo(c: OnlineConfig): string {
  const filtro = c.mode === 'cup' || c.mode === 'draft' || c.mode === 'rank' ? resumoDoFiltro(c[c.mode].frs, c[c.mode].filtros) : '';
  return resumoSemFiltro(c) + filtro;
}
function resumoSemFiltro(c: OnlineConfig): string {
  const vs = (ks: readonly string[]) => ks.map(label).join(' × ');
  switch (c.mode) {
    case 'duel': return `Duelo · ${vs(c.duel)}`;
    case 'trio': return `Trio · ${vs(c.trio)}`;
    case 'quartet': return `Quarteto · ${vs(c.quartet)}`;
    case 'cup': return `Campeonato de ${c.cup.size} · ${c.cup.frs.length} ${c.cup.frs.length === 1 ? 'franquia' : 'franquias'}`;
    case 'draft': return `Draft · ${c.draft.rounds} ${c.draft.rounds === 1 ? 'rodada' : 'rodadas'} · ${c.draft.frs.map(label).join(', ')}`;
    case 'rank': {
      const r = c.rank, n = r.frs.length;
      if (!n) return 'Ranking · marque uma franquia';
      return `Ranking · ${r.mix || n === 1 ? 'top' : n + ' tops'} de ${r.size}${r.mix && n > 1 ? ' misturado' : ''} · ${r.frs.map(label).join(', ')}`;
    }
    case 'adivinha': return resumoAdivinha(c);
    case 'batizado': return resumoBatizado(c);
    case 'desenho': return resumoDesenho(c);
    case 'aovivo': return resumoAoVivo(c);
    case 'telefone': return resumoTelefone(c);
    case 'partes': return resumoPartes(c);
    case 'camiseta': return resumoCamiseta(c);
    case 'galera': return resumoGalera(c);
    case 'times': return resumoTimes(c);
    case 'frank': return resumoFrank(c);
    case 'tunado': return resumoTunado(c);
    case 'corrida': return resumoCorrida(c);
    case 'pilotos': return resumoPilotos(c);
    case 'empurra': return resumoEmpurra(c);
    case 'futebol': return resumoFutebolSala(c);
  }
}

/** Lobby: o host configura a partida em 3 passos (modo, franquias, regras); os outros veem a mesma coisa sem mudar. */
export function Lobby({ v }: { v: RoomView }) {
  const isHost = v.me === v.hostId;
  const c = v.cfg;
  const set = (patch: Partial<OnlineConfig>) => { if (isHost) host.config(patch); };
  const cs = useCustoms();
  // o resumo cita o filtro por franquia pelo catálogo, que pode chegar depois
  useCatalogos();
  // franquias que dá pra escolher: as fixas e as customizadas do host (o host usa as dele; o jogador recebe as do host)
  const frs = isHost ? app.avail : [...app.avail.filter(k => !isCustomKey(k)), ...(cs.getRoom() ?? []).map(f => f.key)];
  const sides = c.mode === 'duel' || c.mode === 'trio' || c.mode === 'quartet' ? c[c.mode] : null;
  const setSide = (i: number, k: string) => {
    if (c.mode === 'duel') set({ duel: c.duel.map((x, j) => (j === i ? k : x)) as OnlineConfig['duel'] });
    if (c.mode === 'trio') set({ trio: c.trio.map((x, j) => (j === i ? k : x)) as OnlineConfig['trio'] });
    if (c.mode === 'quartet') set({ quartet: c.quartet.map((x, j) => (j === i ? k : x)) as OnlineConfig['quartet'] });
  };
  return (
    <div className="lobby stack" id="onLobby">
      {!isHost && <p className="note" id="onWaiting" style={{ margin: 0 }}>Esperando o host começar a partida… A configuração aparece aqui conforme ele escolhe.</p>}

      <section className="panel stack lobby-step">
        <h3 className="step"><span>1</span>Modo</h3>
        <div className="modes" role="radiogroup" aria-label="Modo">
          {MODES.map(({ m, t, d }) => (
            <button key={m} type="button" role="radio" aria-checked={c.mode === m} data-modo={m} className={'mode-card' + (c.mode === m ? ' on' : '')}
              disabled={!isHost || !READY_MODES.includes(m)} onClick={() => set({ mode: m })}>
              <ModeIcon m={m} />
              <b>{t}</b>
              <small>{d}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="panel stack lobby-step">
        <h3 className="step"><span>2</span>Franquias</h3>
        {sides && (
          <div className={'sides n' + sides.length}>
            {sides.map((k, i) => <SideSelect key={i} id={SIDE_IDS[c.mode as keyof typeof SIDE_IDS][i]!} n={i + 1} value={k} frs={frs} disabled={!isHost} onChange={x => setSide(i, x)} />)}
          </div>
        )}
        {c.mode === 'cup' && (
          <div className="stack">
            <div className="row-label"><span>Participantes</span>
              <Segmented id="onCupSize" ariaLabel="Participantes" value={c.cup.size} disabled={!isHost}
                options={SIZES.map(n => ({ value: n, label: n }))} onChange={n => set({ cup: { ...c.cup, size: n } })} />
            </div>
            <div className="fr-toggles" id="onCupFr">
              {frs.map(k => (
                <FranchiseToggle key={k} k={k} id={'onCup_' + k} disabled={!isHost} checked={c.cup.frs.includes(k)}
                  onChange={on => set({ cup: { ...c.cup, frs: on ? frs.filter(x => x === k || c.cup.frs.includes(x)) : c.cup.frs.filter(x => x !== k) } })} />
              ))}
            </div>
            <FiltroFranquias id="onCupFiltro" frs={c.cup.frs} filtros={c.cup.filtros} disabled={!isHost} onMudar={f => set({ cup: comFiltros(c.cup, f) })}
              aviso={n => avisoCampeonato(c.cup.size, c.cup.frs, n)} />
            <Switch id="onCupEven" title="Dividir as vagas igualmente" checked={c.cup.even} disabled={!isHost} onChange={on => set({ cup: { ...c.cup, even: on } })}>
              Cada franquia marcada recebe o mesmo número de participantes.
            </Switch>
            <Switch id="onCupMix" title="Evitar confronto da mesma franquia" checked={c.cup.mix} disabled={!isHost} onChange={on => set({ cup: { ...c.cup, mix: on } })}>
              Os pares são refeitos a cada rodada.
            </Switch>
          </div>
        )}
        {c.mode === 'draft' && <DraftConfig c={c} isHost={isHost} set={set} frs={frs} />}
        {c.mode === 'adivinha' && <AdivinhaConfig c={c} isHost={isHost} set={set} parte="franquia" />}
        {c.mode === 'batizado' && <BatizadoConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'desenho' && <DesenhoConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'aovivo' && <AoVivoConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'telefone' && <TelefoneConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'partes' && <PartesConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'camiseta' && <CamisetaConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'galera' && <GaleraConfig c={c} isHost={isHost} set={set} frs={frs} jogadores={v.players.length} />}
        {c.mode === 'times' && <TimesConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'frank' && <FrankConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'tunado' && <TunadoConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'corrida' && <CorridaConfig c={c} isHost={isHost} set={set} frs={frs} jogadores={v.players.length} parte="franquia" />}
        {c.mode === 'pilotos' && <PilotosConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'empurra' && <EmpurraConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'futebol' && <FutebolConfig c={c} isHost={isHost} set={set} frs={frs} parte="franquia" />}
        {c.mode === 'rank' && (
          <div className="stack" id="onRankCfg">
            <div className="row-label"><span>Tamanho do top</span>
              <Stepper id="onRankSize" ariaLabel="Tamanho do top" value={c.rank.size} min={RANK_SIZE.min} max={RANK_SIZE.max} disabled={!isHost}
                onChange={n => set({ rank: { ...c.rank, size: n } })} />
            </div>
            <div className="fr-toggles" id="onRankFr">
              {frs.map(k => (
                <FranchiseToggle key={k} k={k} id={'onRank_' + k} disabled={!isHost} checked={c.rank.frs.includes(k)}
                  onChange={on => set({ rank: { ...c.rank, frs: on ? frs.filter(x => x === k || c.rank.frs.includes(x)) : c.rank.frs.filter(x => x !== k) } })} />
              ))}
            </div>
            <FiltroFranquias id="onRankFiltro" frs={c.rank.frs} filtros={c.rank.filtros} disabled={!isHost} onMudar={f => set({ rank: comFiltros(c.rank, f) })}
              aviso={(n, fs) => avisoRanking(c.rank.size, c.rank.mix, c.rank.frs, n, fs, label)} />
            <Switch id="onRankMix" title="Misturar as franquias" checked={c.rank.mix} disabled={!isHost} onChange={on => set({ rank: { ...c.rank, mix: on } })}>
              Um top só, com as vagas divididas igualmente. Desligado, cada franquia tem o próprio top, um depois do outro.
            </Switch>
            <p className="mute" style={{ margin: 0, fontSize: 13 }}>Aparece um personagem por vez e todos votam na posição dele, sem saber quem vem depois. A posição mais votada fica com ele, travada.</p>
          </div>
        )}
      </section>

      <section className="panel stack lobby-step">
        <h3 className="step"><span>3</span>Regras</h3>
        {c.mode === 'adivinha' ? <AdivinhaConfig c={c} isHost={isHost} set={set} parte="regras" /> : c.mode === 'batizado' ? <BatizadoConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" /> : c.mode === 'desenho' ? <DesenhoConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'aovivo' ? <AoVivoConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'telefone' ? <TelefoneConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'partes' ? <PartesConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'camiseta' ? <CamisetaConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'times' ? <TimesConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'frank' ? <FrankConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'corrida' ? <CorridaConfig c={c} isHost={isHost} set={set} frs={frs} jogadores={v.players.length} parte="regras" />
          : c.mode === 'pilotos' ? <PilotosConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'empurra' ? <EmpurraConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'futebol' ? <FutebolConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" />
          : c.mode === 'tunado' ? <TunadoConfig c={c} isHost={isHost} set={set} frs={frs} parte="regras" /> : <>
          <Switch id="onSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
            O resultado mostra só a contagem, sem quem votou em quem. Vale pra todas as votações, inclusive as do Draft.
          </Switch>
          <Switch id="onRoulette" title="Roleta nas rodadas" checked={c.roulette} disabled={!isHost} onChange={on => set({ roulette: on })}>
            O host pode girar a roleta em vez de esperar a votação. Empate sempre vai pra roleta, ligado ou não.
          </Switch>
        </>}
      </section>

      <CustomsPanel v={v} />

      <div className="start-bar" id="onStartBar">
        <span className="resumo"><b>{resumo(c)}</b><small className="mute">{v.players.length} {v.players.length === 1 ? 'jogador' : 'jogadores'}{v.players.length < 2 && isHost ? ' · mande o link pros amigos entrarem' : ''}</small></span>
        {isHost && <button className="btn main big" id="onStart" onClick={host.start}>Começar</button>}
      </div>
    </div>
  );
}

/** Pedidos do jogador ao host (adicionar imagens e mudar rótulos), quando o host deixa. */
const guestActions: CustomActions = {
  manage: null,
  edit: {
    addItems: (key, items) => player.custom({ op: 'add', key, items }),
    renameItem: (key, id, name) => player.custom({ op: 'label', key, id, name }),
  },
};

/** Franquias customizadas da sala: o host cria e edita (as mesmas da aba Personalizar); os jogadores veem e,
 * se o host deixar, adicionam imagens e mudam rótulos. Tudo só durante a sessão. */
function CustomsPanel({ v }: { v: RoomView }) {
  const isHost = v.me === v.hostId;
  const cs = useCustoms();
  const list = isHost ? cs.getMine() : cs.getRoom() ?? [];
  if (!isHost && !list.length) return null;
  return (
    <details className="panel lobby-step" id="onCustoms" open={isHost || list.length > 0}>
      <summary><h3 className="step"><span>4</span>Franquias personalizadas <small className="mute">({list.length})</small></h3></summary>
      <div className="stack" style={{ marginTop: 8 }}>
        {isHost
          ? <>
            <p className="mute" style={{ margin: 0 }}>Grupos de imagens que viram franquias nesta sala (são os mesmos da aba Personalizar). Ficam só enquanto a sala existir.</p>
            <Switch id="onCustomEdit" title="Jogadores podem adicionar imagens e mudar rótulos" checked={v.cfg.customEdit} onChange={on => host.config({ customEdit: on })}>
              Criar e apagar grupos continua só com você.
            </Switch>
          </>
          : <p className="mute" style={{ margin: 0 }}>{v.cfg.customEdit ? 'O host deixou você adicionar imagens e mudar os rótulos.' : 'Só o host muda estas franquias.'}</p>}
        <CustomEditor list={list} actions={isHost ? mineActions : v.cfg.customEdit ? guestActions : { manage: null, edit: null }} idPrefix="onCst" />
      </div>
    </details>
  );
}
