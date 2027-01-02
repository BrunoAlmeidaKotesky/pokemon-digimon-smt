// Aba Bolinhas: a Corrida de bolinhas, o Pilote a bolinha e o Empurra-empurra sem sala, neste aparelho. As telas da partida são as da sala
// online (src/modes/online); aqui ficam a configuração e a barra de cima.
import { useMemo } from 'react';
import './aba.css';
import { app, useApp } from '../../state/app';
import { useCatalogos } from '../../filtros/catalogos';
import { NIVEIS_RIVAIS, type NivelRivais } from '../../bolinhas/rivais';
import { DEFAULT_CONFIG, MAX_NAME } from '../../online/room';
import type { OnlineConfig } from '../../online/types';
import { Segmented, Stepper } from '../../components/Controls';
import { CorridaConfig, CorridaPlay, resumoCorrida } from '../online/Corrida';
import { PilotosConfig, PilotosPlay, resumoPilotos } from '../online/Pilotos';
import { EmpurraConfig, EmpurraPlay, resumoEmpurra } from '../online/Empurra';
import { comecarLocal, local, mesaLocal, mudarLocal, PESSOAS, RIVAIS, sairLocal, useLocal, type ModoLocal } from './local';
import { MesaBolinhas, type Mesa } from './mesa';

const MODOS: { m: ModoLocal; t: string; d: string }[] = [
  { m: 'corrida', t: 'Corrida de bolinhas', d: 'seus personagens correm sozinhos; acerte o top 3' },
  { m: 'pilotos', t: 'Pilote a bolinha', d: 'você controla a sua, contra o computador' },
  { m: 'empurra', t: 'Empurra-empurra', d: 'derrube os outros da arena antes que o chão acabe' },
];
const NOME_NIVEL: Record<NivelRivais, string> = { calmo: 'Calmos', normal: 'Normais', veloz: 'Velozes' };

export function AbaBolinhas() {
  return <section id="bolinhas" hidden={app.mode !== 'bolinhas'}>{app.mode === 'bolinhas' && <Conteudo />}</section>;
}

function Conteudo() {
  useApp();
  useCatalogos();
  const { cfg, view } = useLocal();
  const sozinho = cfg.modo !== 'corrida' || cfg.pessoas === 1;
  const mesa = useMemo((): Mesa => ({ ...mesaLocal, sozinho }), [sozinho]);
  return <MesaBolinhas value={mesa}>{view ? <Partida /> : <Configuracao />}</MesaBolinhas>;
}

function Configuracao() {
  const { cfg, aviso } = useLocal();
  const c: OnlineConfig = { ...DEFAULT_CONFIG, mode: cfg.modo, corrida: cfg.corrida, pilotos: cfg.pilotos, empurra: cfg.empurra };
  const set = (p: Partial<OnlineConfig>) => mudarLocal({ ...(p.corrida ? { corrida: p.corrida } : {}), ...(p.pilotos ? { pilotos: p.pilotos } : {}), ...(p.empurra ? { empurra: p.empurra } : {}) });
  const corrida = cfg.modo === 'corrida', empurra = cfg.modo === 'empurra';
  const comum = { c, isHost: true, set, frs: app.avail };
  return (
    <div className="lobby stack" id="bolConfig">
      <section className="panel stack lobby-step">
        <h2 style={{ margin: 0 }}>Bolinhas</h2>
        <p className="mute" style={{ margin: 0 }}>Joga neste aparelho, sem criar sala. Pra cada um jogar no próprio celular, use a aba Online.</p>
        <div className="modes" role="radiogroup" aria-label="Modo">
          {MODOS.map(({ m, t, d }) => (
            <button key={m} type="button" role="radio" aria-checked={cfg.modo === m} data-modo={m} className={'mode-card' + (cfg.modo === m ? ' on' : '')} onClick={() => mudarLocal({ modo: m })}>
              <b>{t}</b><small>{d}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="panel stack lobby-step">
        <h3 className="step">{corrida ? 'Quem joga' : 'Adversários'}</h3>
        {corrida ? (
          <>
            <div className="row-label"><span>Pessoas nesta tela</span>
              <Stepper id="bolPessoas" ariaLabel="Pessoas nesta tela" value={cfg.pessoas} min={PESSOAS.min} max={PESSOAS.max} onChange={pessoas => mudarLocal({ pessoas })} />
            </div>
            {cfg.pessoas > 1 && (
              <div className="bol-nomes" id="bolNomes">
                {Array.from({ length: cfg.pessoas }, (_, i) => (
                  <input key={i} maxLength={MAX_NAME} autoComplete="off" placeholder={`Jogador ${i + 1}`} aria-label={`Nome do jogador ${i + 1}`} value={cfg.nomes[i] ?? ''}
                    onChange={e => mudarLocal({ nomes: Array.from({ length: Math.max(cfg.nomes.length, i + 1) }, (_, k) => (k === i ? e.target.value : cfg.nomes[k] ?? '')) })} />
                ))}
              </div>
            )}
          </>
        ) : empurra ? <EmpurraConfig {...comum} parte="rivais" /> : (
          <>
            <div className="row-label"><span>Quantos</span>
              <Stepper id="bolRivais" ariaLabel="Adversários do computador" value={cfg.rivais} min={RIVAIS.min} max={RIVAIS.max} onChange={rivais => mudarLocal({ rivais })} />
            </div>
            {cfg.rivais > 0 && (
              <div className="row-label"><span>Ritmo deles</span>
                <Segmented id="bolNivel" ariaLabel="Ritmo dos adversários" value={cfg.nivel} options={NIVEIS_RIVAIS.map(n => ({ value: n, label: NOME_NIVEL[n] }))} onChange={nivel => mudarLocal({ nivel })} />
              </div>
            )}
          </>
        )}
      </section>
      <section className="panel stack lobby-step">
        <h3 className="step">Franquias</h3>
        {corrida ? <CorridaConfig {...comum} jogadores={cfg.pessoas} parte="franquia" /> : empurra ? <EmpurraConfig {...comum} parte="franquia" /> : <PilotosConfig {...comum} parte="franquia" />}
      </section>
      <section className="panel stack lobby-step">
        <h3 className="step">Regras</h3>
        {corrida ? <CorridaConfig {...comum} jogadores={cfg.pessoas} parte="regras" /> : empurra ? <EmpurraConfig {...comum} parte="regras" /> : <PilotosConfig {...comum} parte="regras" />}
      </section>
      <div className="start-bar" id="bolBarra">
        <span className="resumo"><b>{corrida ? resumoCorrida(c) : empurra ? resumoEmpurra(c) : resumoPilotos(c)}</b>
          {aviso && <small className="bol-aviso-inicio" id="bolAviso" role="alert">{aviso}</small>}</span>
        <button type="button" className="btn main big" id="bolComecar" onClick={comecarLocal}>Começar</button>
      </div>
    </div>
  );
}

function Partida() {
  const v = local.view!, g = v.game!;
  const fim = (g.mode === 'corrida' || g.mode === 'pilotos' || g.mode === 'empurra') && g.passo === 'fim';
  return (
    <div className="stack" id="bolPartida">
      <div className="bar bol-topo">
        <b>{MODOS.find(x => x.m === g.mode)?.t}</b>
        {fim && <button type="button" className="btn main" id="bolDeNovo" onClick={comecarLocal}>Jogar de novo</button>}
        <button type="button" className={'btn' + (fim ? '' : ' mini')} id="bolSair" onClick={sairLocal}>{fim ? 'Mudar as opções' : 'Sair do jogo'}</button>
      </div>
      {g.mode === 'corrida' ? <CorridaPlay v={v} /> : g.mode === 'empurra' ? <EmpurraPlay v={v} /> : <PilotosPlay v={v} />}
    </div>
  );
}
