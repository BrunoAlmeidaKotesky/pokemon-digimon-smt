// Empurra-empurra (sala online e aba Bolinhas): cada um é uma bolinha numa arena que cai aos pedaços, e o último de pé vence
// a rodada. A física roda no host (src/online/empurra-mesa.ts) e a cena 3D fica em src/modes/bolinhas.
import { useMemo, useState } from 'react';
import type { EmpurraView, OnlineConfig, RoomView } from '../../online/types';
import { EMP_CPUS, EMP_RODADAS, EMP_VITORIA, empSettings } from '../../online/empurra';
import { RITMOS, TAMANHOS_ARENA, VERSAO_EMPURRA, type RitmoArena, type TamanhoArena } from '../../bolinhas/arena';
import { NIVEIS_BRIGA, type NivelBriga } from '../../bolinhas/brigoes';
import { ceuDa, type Corredor } from '../../bolinhas/tipos';
import { label } from '../../state/app';
import { comFiltros } from '../../filtros/listas';
import { resumoDoFiltro } from '../../components/FiltroFranquias';
import { Segmented, Stepper } from '../../components/Controls';
import { ArenaEmpurra } from '../bolinhas/ArenaEmpurra';
import { useMesa } from '../bolinhas/mesa';
import { AvisoVersao, Bola, CeuBolinhas, FimBolinhas, FranquiasBolinhas, Podio, Quem, pontosTxt, tempoTxt } from './Bolinhas';
import { EscolherFase, JanelaEscolha } from './Escolha';
import { useEstavel, useImagens } from './useImagens';

export const NOME_ARENA: Record<TamanhoArena, string> = { pequena: 'Pequena', media: 'Média', grande: 'Grande' };
export const NOME_RITMO: Record<RitmoArena, string> = { calmo: 'Devagar', normal: 'Normal', rapido: 'Rápido' };
export const NOME_BRIGA: Record<NivelBriga, string> = { calmo: 'Calmos', normal: 'Normais', bravo: 'Bravos' };
const rodadasTxt = (n: number) => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;

// ---------- configuração ----------

/** "Empurra-empurra · 5 rodadas · arena média · 3 do computador · Pokémon, Digimon" */
export function resumoEmpurra(c: OnlineConfig): string {
  const k = empSettings(c.empurra);
  if (!k.frs.length) return 'Empurra-empurra · marque uma franquia';
  return `Empurra-empurra · ${rodadasTxt(k.rodadas)} · arena ${NOME_ARENA[k.tamanho].toLowerCase()}${k.cpus ? ` · ${k.cpus} do computador` : ''} · ${k.frs.map(label).join(', ')}${resumoDoFiltro(k.frs, k.filtros)}`;
}

export function EmpurraConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras' | 'rivais';
}) {
  const { local } = useMesa();
  const k = empSettings(c.empurra);
  const mudar = (p: Partial<OnlineConfig['empurra']>) => set({ empurra: { ...k, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onEmpCfg">
        <FranquiasBolinhas pre="onEmp" c={k} frs={frs} isHost={isHost} mudar={mudar} onFiltro={f => set({ empurra: comFiltros(k, f) })} />
      </div>
    );
  }
  const rivais = (
    <>
      <div className="row-label"><span>{local ? 'Quantos' : 'Adversários do computador'}</span>
        <Stepper id="onEmpCpus" ariaLabel="Adversários do computador" value={k.cpus} min={local ? 1 : EMP_CPUS.min} max={EMP_CPUS.max} disabled={!isHost} onChange={cpus => mudar({ cpus })} />
      </div>
      {k.cpus > 0 && (
        <div className="row-label"><span>{local ? 'Jeito deles' : 'Jeito dos adversários'}</span>
          <Segmented id="onEmpNivel" ariaLabel="Jeito dos adversários" value={k.nivel} disabled={!isHost} options={NIVEIS_BRIGA.map(n => ({ value: n, label: NOME_BRIGA[n] }))} onChange={nivel => mudar({ nivel })} />
        </div>
      )}
    </>
  );
  if (parte === 'rivais') return rivais;
  return (
    <div className="stack" id="onEmpRegras">
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onEmpRodadas" ariaLabel="Rodadas" value={k.rodadas} min={EMP_RODADAS.min} max={EMP_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      <div className="row-label"><span>Tamanho da arena</span>
        <Segmented id="onEmpTamanho" ariaLabel="Tamanho da arena" value={k.tamanho} disabled={!isHost} options={TAMANHOS_ARENA.map(t => ({ value: t, label: NOME_ARENA[t] }))} onChange={tamanho => mudar({ tamanho })} />
      </div>
      <div className="row-label"><span>O chão cai</span>
        <Segmented id="onEmpRitmo" ariaLabel="O chão cai" value={k.ritmo} disabled={!isHost} options={RITMOS.map(r => ({ value: r, label: NOME_RITMO[r] }))} onChange={ritmo => mudar({ ritmo })} />
      </div>
      <CeuBolinhas pre="onEmp" ceu={k.ceu} isHost={isHost} quando="Sorteado a cada rodada" onChange={ceu => mudar({ ceu })} />
      {!local && rivais}
      <p className="mute bol-nota">
        O chão treme, pisca e cai aos pedaços; o último de pé vence. A câmera vai atrás da sua bolinha e vira pra onde você manda: setas ou WASD,
        dedo na tela ou controle. O impulso (espaço, botão na tela ou botão do controle) empurra forte e leva uns segundos pra recarregar; sem direção, sai pra frente. Cada bolinha que cair antes da sua vale 1 ponto, e vencer a rodada vale mais {EMP_VITORIA}. Quem cai junto divide o lugar.
        {!local && ' Quem cai da sala no meio continua jogando pelo computador até voltar.'}
      </p>
    </div>
  );
}

// ---------- partida ----------

export function EmpurraPlay({ v }: { v: RoomView }) {
  const g = v.game as EmpurraView;
  const { player, local } = useMesa();
  const isHost = v.me === v.hostId;
  const jogando = g.passo === 'jogar';
  return (
    <div className={'stack' + (jogando ? ' bol-correndo' : '')} id="onEmp" data-passo={g.passo} data-rodada={g.rodada}>
      {g.passo === 'escolher' && (
        <EscolherFase key={g.jogo} v={v} pre="onEmp" frs={g.frs} x={1} minhas={g.meu ? [{ fr: g.meu.fr, nome: g.meu.name }] : []} recusa={g.recusa}
          filtros={v.cfg.empurra?.filtros} prontos={g.prontos} titulo="Escolha o seu personagem" chamada="Quem vai na sua bolinha?"
          nota="Dá pra trocar entre uma rodada e outra." seguir={local ? 'Jogar com um sorteado' : 'Começar com quem já escolheu'} dica="Quem não escolheu joga com um personagem sorteado"
          onEscolher={(fr, nome, on) => player.empEscolher(g.jogo, fr, on ? nome : '')} onPronto={p => player.empPronto(g.jogo, p)} />
      )}
      {jogando && <Rodada key={`${g.jogo}:${g.rodada}`} v={v} g={g} isHost={isHost} />}
      {g.passo === 'resultado' && <Resultado v={v} g={g} isHost={isHost} />}
      {g.passo === 'fim' && <Fim v={v} g={g} isHost={isHost} />}
    </div>
  );
}

function Rodada({ v, g, isHost }: { v: RoomView; g: EmpurraView; isHost: boolean }) {
  const { host, recebido, empurra, local } = useMesa();
  const [inicio] = useState(() => recebido() - g.decorrido);
  const quem = useEstavel(g.participantes.map(({ id, nome, e, cor, cpu }) => ({ id, nome, e, cor, cpu })));
  const imgs = useImagens(quem.map(p => p.e), true);
  const corredores = useMemo(() => quem.map((p, i): Corredor => ({ id: p.id, nome: p.nome, img: imgs[i] ?? '', cor: p.cor })), [quem, imgs]);
  const gente = useMemo(() => quem.filter(p => !p.cpu).map(p => p.id), [quem]);
  const arena = useEstavel(g.arena!);
  const eu = g.participantes.find(p => p.id === v.me);
  const nome = (id: string) => (id === v.me ? 'Você' : g.participantes.find(p => p.id === id)?.nome ?? '?');
  const quedas = g.participantes.filter(p => p.ms !== null).sort((a, b) => b.ms! - a.ms!).map(p => ({
    id: p.id, minha: p.por === v.me,
    texto: p.por ? `${nome(p.por)} derrubou ${p.id === v.me ? 'você' : p.nome}` : `${nome(p.id)} caiu`,
  }));
  const dePe = g.participantes.filter(p => p.ms === null);
  const gentePe = dePe.some(p => !p.cpu && v.players.some(x => x.id === p.id && x.online));
  const vencedor = dePe.length > 1 ? null : dePe[0] ? nome(dePe[0].id) : '';
  return (
    <>
      {g.versao !== VERSAO_EMPURRA ? <AvisoVersao />
        : <ArenaEmpurra arena={arena} ceu={ceuDa(empSettings(v.cfg.empurra).ceu, arena.semente)} corredores={corredores} eu={eu ? v.me : ''} gente={gente} jogo={g.jogo} rodada={g.rodada}
          inicio={inicio} fonte={empurra} quedas={quedas} vencedor={vencedor} />}
      <div className="bol-rodape">
        <span className="mute">Rodada {g.rodada} de {g.rodadas}</span>
        <span className="bol-meu" role="status">
          {!eu && <span id="onEmpPlateia">Você entrou no meio: joga a próxima.</span>}
          <span id="onEmpDePe">{dePe.length} de {g.participantes.length} de pé</span>
        </span>
        {isHost && dePe.length > 1 && (
          <button type="button" className="btn mini" id="onEmpEncerrar" title={gentePe && !local ? 'Quem ainda está de pé divide a vitória' : undefined} onClick={host.skip}>
            {!gentePe ? 'Pular pro resultado' : local ? 'Desistir da rodada' : 'Encerrar rodada'}
          </button>
        )}
      </div>
    </>
  );
}

function Resultado({ v, g, isHost }: { v: RoomView; g: EmpurraView; isHost: boolean }) {
  const { host, player } = useMesa();
  const r = g.resultado!;
  const imgs = useImagens(r.map(p => p.e));
  const [trocando, setTrocando] = useState(false);
  const hostNome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  const temMais = g.rodada < g.rodadas;
  const campeoes = r.filter(p => p.lugar === 1);
  return (
    <div className="stack" id="onEmpResultado">
      <p className="draft-round">Rodada {g.rodada} de {g.rodadas}</p>
      <div className="panel stack">
        {campeoes.length > 1 && <p className="bol-vencedor" id="onEmpEmpate">Caíram juntos no fim: {campeoes.length} dividem o 1º lugar.</p>}
        <Podio id="onEmpPodio" itens={r.slice(0, 3).map((p, i) => ({ e: p.e, img: imgs[i] ?? '', cor: p.cor, nome: p.nome, lugar: p.lugar, sub: <>{p.nome !== p.e.name && `${p.e.name} · `}{p.ms === null ? 'ficou de pé' : tempoTxt(p.ms)}</> }))} />
        {isHost
          ? <div className="bar host-ctl" style={{ margin: 0 }}><button type="button" className="btn main big" id="onEmpSeguir" onClick={host.next}>{temMais ? 'Próxima rodada' : 'Ver o placar final'}</button></div>
          : <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
        {temMais && (
          <div className="bar" style={{ margin: 0 }} id="onEmpProxima">
            <span>{g.meu ? <>Você joga a próxima com <Quem e={g.meu} />.</> : 'Escolha com quem você joga a próxima.'}</span>
            <button type="button" className="btn" id="onEmpTrocar" onClick={() => setTrocando(true)}>{g.meu ? 'Trocar de personagem' : 'Escolher personagem'}</button>
          </div>
        )}
      </div>
      <div className="bol-colunas">
        <div className="panel stack">
          <h3 style={{ margin: 0 }}>Classificação</h3>
          <ol className="bol-chegada" id="onEmpOrdem">
            {r.map((p, i) => (
              <li key={p.id} data-nome={p.nome} className={p.id === v.me ? 'meu' : undefined}>
                <span className="pos">{p.lugar}º</span><Bola e={p.e} img={imgs[i] ?? ''} cor={p.cor} />
                <span className="nm">{p.nome} {p.nome !== p.e.name && <small className="mute">{p.e.name}</small>}
                  {p.derrubou > 0 && <small className="emp-derrubou"> derrubou {p.derrubou}</small>}</span>
                <span className="tempo">{p.ms === null ? 'de pé' : tempoTxt(p.ms)}</span>
                <b>{pontosTxt(p.pontos)}</b>
              </li>
            ))}
          </ol>
        </div>
        <div className="panel stack">
          <h3 style={{ margin: 0 }}>Placar</h3>
          <ol className="bol-chegada" id="onEmpPlacar">
            {g.placar.map(p => (
              <li key={p.id} data-nome={p.nome} className={p.id === v.me ? 'meu' : undefined}>
                <span className="pos">{1 + g.placar.filter(o => o.pontos > p.pontos).length}º</span><span className="nm">{p.nome}</span><b>{pontosTxt(p.pontos)}</b>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {trocando && temMais && (
        <JanelaEscolha pre="onEmp" titulo="Escolha o seu personagem" frs={g.frs} x={1} minhas={g.meu ? [{ fr: g.meu.fr, nome: g.meu.name }] : []} recusa={g.recusa}
          filtros={v.cfg.empurra?.filtros} onEscolher={(fr, nome, on) => { if (on) player.empEscolher(g.jogo, fr, nome); }}
          rotulo="Jogar com este" onConfirmar={() => setTrocando(false)} onFechar={() => setTrocando(false)} />
      )}
    </div>
  );
}

function Fim({ v, g, isHost }: { v: RoomView; g: EmpurraView; isHost: boolean }) {
  return (
    <div className="stack" id="onEmpFim">
      <FimBolinhas placar={g.placar} me={v.me} isHost={isHost} />
      <div className="panel stack">
        <h3 style={{ margin: 0 }}>Quem venceu cada rodada</h3>
        <ul className="bol-palpites">
          {g.historico.map(h => (
            <li key={h.rodada}><span className="quem"><b>Rodada {h.rodada}</b></span>
              <span className="itens">{h.vencedores.map((p, i) => <span key={i}>{p.nome} {p.nome !== p.e.name && <span className="mute">({p.e.name})</span>}</span>)}</span></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
