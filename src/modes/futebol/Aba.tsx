// Aba Futebol: a partida sem sala, neste aparelho, com 1 a 4 pessoas na mesma tela contra o computador ou entre si.
import { useEffect, useMemo, useRef, useState } from 'react';
import { app, useApp } from '../../state/app';
import { useCatalogos } from '../../filtros/catalogos';
import { AREA_BANDEIRA, type Bandeiras } from '../../futebol/bandeira';
import { NOME_TIME, type Time } from '../../futebol/tipos';
import { MAX_NAME } from '../../online/room';
import { FranchiseToggle } from '../../components/Controls';
import { FiltroFranquias } from '../../components/FiltroFranquias';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { JanelaEscolha } from '../online/Escolha';
import { useEstavel, useImagens } from '../online/useImagens';
import { AjudaControles } from './AjudaControles';
import { CampoFutebol } from './Campo';
import { MAX_PESSOAS_APARELHO, useControlesLigados, type Fonte } from './controles';
import { comandar, escalar, FONTES, fut, guardarBandeira, jogar, lerQuadro, mudarFut, mudarLado, nomePessoa, pausar, porTime, sairFut, trocarVaga, useFut, type JogoFut, type PessoaLocal } from './local';
import { corTime, EscolherBase, Escalacao, RegrasConfig, ResumoJogo, resumoFutebol, todosDe, useEscalados, useTorcida } from './Partes';

export function AbaFutebol() {
  return <section id="futebol" hidden={app.mode !== 'futebol'}>{app.mode === 'futebol' && <Conteudo />}</section>;
}
function Conteudo() {
  useApp();
  useCatalogos();
  const { passo, jogo } = useFut();
  return passo === 'config' || !jogo ? <Configuracao /> : <Jogo key={jogo.semente} g={jogo} />;
}

// ---------- configuração ----------
function Configuracao() {
  const { cfg, aviso } = useFut();
  const [ajuda, setAjuda] = useState(false);
  const n = porTime(cfg);
  return (
    <div className="lobby stack" id="futConfig">
      <section className="panel stack lobby-step">
        <div className="fut-cab"><h2>Futebol</h2><button type="button" className="btn mini" id="futAjuda" aria-expanded={ajuda} onClick={() => setAjuda(!ajuda)}>{ajuda ? 'Esconder os comandos' : 'Ver os comandos'}</button></div>
        <p className="mute" style={{ margin: 0 }}>Joga neste aparelho, sem criar sala. Você controla um jogador por vez e troca quando quiser. Pra cada um jogar no próprio aparelho, use a aba Online.</p>
        {ajuda && <AjudaControles />}
      </section>
      <section className="panel stack lobby-step"><h3 className="step">Quem joga</h3><Pessoas /></section>
      <section className="panel stack lobby-step"><h3 className="step">Times</h3><Lados n={n} /></section>
      <section className="panel stack lobby-step"><h3 className="step">Regras</h3><RegrasConfig pre="fut" r={cfg} n={n} mudar={mudarFut} /></section>
      <section className="panel stack lobby-step">
        <h3 className="step">Franquias do sorteio</h3>
        <div className="fr-toggles" id="futFr">
          {app.avail.map(k => <FranchiseToggle key={k} k={k} id={`fut_${k}`} disabled={false} checked={cfg.frs.includes(k)} onChange={on => mudarFut({ frs: on ? app.avail.filter(x => x === k || cfg.frs.includes(x)) : cfg.frs.filter(x => x !== k) })} />)}
        </div>
        <FiltroFranquias id="futFiltro" frs={cfg.frs} filtros={cfg.filtros} onMudar={filtros => mudarFut({ filtros })} />
      </section>
      <div className="start-bar" id="futBarra">
        <span className="resumo"><b>{resumoFutebol(cfg, n)}</b>{aviso && <small className="fut-erro" id="futAviso" role="alert">{aviso}</small>}</span>
        <button type="button" className="btn main big" id="futEscalar" onClick={escalar}>Ver a escalação</button>
      </div>
    </div>
  );
}

const nomeFonte = (f: Fonte, ligados: ReturnType<typeof useControlesLigados>) => {
  if (f === 'teclado') return 'Teclado';
  if (f === 'toque') return 'Toque na tela';
  const i = Number(f.split(':')[1]);
  return ligados.find(c => c.indice === i)?.nome ?? `Controle ${i + 1} (desligado)`;
};
function Pessoas() {
  const { cfg } = useFut();
  const ligados = useControlesLigados(), ps = cfg.pessoas, uma = ps.length === 1;
  const mudar = (i: number, p: Partial<PessoaLocal>) => mudarFut({
    pessoas: ps.map((x, k) => (k === i ? { ...x, ...p } : p.fonte && x.fonte === p.fonte ? { ...x, fonte: ps[i]!.fonte } : x)),
  });
  // quem entra pega um controle ligado, se tiver; senão o teclado, e por fim um controle por ligar
  const sobram = FONTES.filter(f => !ps.some(p => p.fonte === f));
  const livre = sobram.find(f => ligados.some(c => `controle:${c.indice}` === f)) ?? sobram.find(f => f === 'teclado') ?? sobram.find(f => f !== 'toque');
  const semControle = ps.filter(p => !uma && p.fonte.startsWith('controle') && !ligados.some(c => `controle:${c.indice}` === p.fonte)).length;
  return (
    <>
      <ul className="fut-pessoas" id="futPessoas">
        {ps.map((p, i) => (
          <li key={i} style={corTime(p.time)}>
            <input maxLength={MAX_NAME} autoComplete="off" placeholder={uma ? 'Você' : `Jogador ${i + 1}`} aria-label={`Nome do jogador ${i + 1}`} value={p.nome} onChange={e => mudar(i, { nome: e.target.value })} />
            <div className="seg" role="radiogroup" aria-label={`Time de ${nomePessoa(cfg, i)}`}>
              {([0, 1] as const).map(t => <button key={t} type="button" role="radio" aria-checked={p.time === t} className={p.time === t ? 'on' : ''} onClick={() => mudar(i, { time: t })}>{NOME_TIME[t]}</button>)}
            </div>
            {!uma && <select aria-label={`Com o que ${nomePessoa(cfg, i)} joga`} value={p.fonte} onChange={e => mudar(i, { fonte: e.target.value as Fonte })}>{FONTES.map(f => <option key={f} value={f}>{nomeFonte(f, ligados)}</option>)}</select>}
            {!uma && <button type="button" className="btn mini" aria-label={`Tirar ${nomePessoa(cfg, i)}`} onClick={() => mudarFut({ pessoas: ps.filter((_, k) => k !== i) })}>✕</button>}
          </li>
        ))}
      </ul>
      <div className="bar" style={{ margin: 0 }}>
        {ps.length < MAX_PESSOAS_APARELHO && livre && <button type="button" className="btn" id="futMais" onClick={() => mudarFut({ pessoas: [...ps, { nome: '', time: ps.filter(p => p.time === 0).length > ps.filter(p => p.time === 1).length ? 1 : 0, fonte: livre }] })}>Mais uma pessoa nesta tela</button>}
      </div>
      <p className="mute fut-nota" id="futFontes">
        {uma ? 'Vale teclado, toque ou controle de videogame, o que você pegar primeiro. ' : ''}
        {ligados.length ? `Controles ligados: ${ligados.map(c => c.nome).join(', ')}.` : 'Pra usar controle de videogame, conecte e aperte qualquer botão nele.'}
        {semControle > 0 && <b> {semControle === 1 ? 'Falta ligar um controle.' : `Falta ligar ${semControle} controles.`}</b>}
      </p>
    </>
  );
}

function Lados({ n }: { n: number }) {
  const { cfg } = useFut();
  const [aberta, setAberta] = useState<Time | null>(null);
  return (
    <div className="fut-lados">
      {([0, 1] as const).map(t => {
        const l = cfg.lados[t], gente = cfg.pessoas.flatMap((p, i) => (p.time === t ? [nomePessoa(cfg, i)] : []));
        return (
          <div key={t} className="fut-lado" style={corTime(t)} data-time={t}>
            <h4><i aria-hidden="true" />{NOME_TIME[t]} <small className="mute">{gente.length ? gente.join(', ') : 'computador'}</small></h4>
            <EscolherBase pre="fut" time={t} base={l.base} mudar={base => mudarLado(t, { base })} />
            <div className="bar" style={{ margin: 0 }}>
              <button type="button" className="btn" id={`futEscolher${t}`} onClick={() => setAberta(t)}>{l.escolhidos.length ? `Escolhidos: ${Math.min(n, l.escolhidos.length)} de ${n}` : 'Escolher um a um'}</button>
              {l.escolhidos.length > 0 && <button type="button" className="btn mini" onClick={() => mudarLado(t, { escolhidos: [] })}>Limpar</button>}
            </div>
            {l.escolhidos.length > 0 && <p className="fut-nota">{l.escolhidos.slice(0, n).map(e => e.nome).join(', ')}</p>}
          </div>
        );
      })}
      {aberta !== null && (
        <JanelaEscolha pre="futEsc" titulo={`Time ${NOME_TIME[aberta]}: até ${n}`} frs={app.avail} x={n} minhas={cfg.lados[aberta].escolhidos.slice(0, n)} recusa={null} filtros={undefined} rotulo="Pronto"
          onEscolher={(fr, nome, on) => { const e = fut.cfg.lados[aberta].escolhidos.slice(0, n).filter(x => x.fr !== fr || x.nome !== nome); mudarLado(aberta, { escolhidos: on ? [...e, { fr, nome }] : e }); }}
          onConfirmar={() => setAberta(null)} onFechar={() => setAberta(null)} />
      )}
    </div>
  );
}

// ---------- bandeira ----------
function EditorBandeira({ time, fechar }: { time: Time; fechar: () => void }) {
  const quadro = useRef<QuadroHandle>(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { quadro.current?.aplicar(fut.bandeiras[time].ops); }, [time]);
  const guardar = async () => {
    const q = quadro.current;
    if (!q) return;
    setGuardando(true);
    q.exportar(); // fecha o traço ou o texto que ainda estava aberto
    await guardarBandeira(time, q.serializar());
    fechar();
  };
  return (
    <section className="panel stack fut-desenhar" id="futBandeira" style={corTime(time)} aria-label={`Bandeira do ${NOME_TIME[time]}`}>
      <div className="fut-cab"><h3>Bandeira do {NOME_TIME[time]}</h3><button type="button" className="btn mini" id="futBandeiraDesistir" onClick={fechar}>Fechar sem guardar</button></div>
      <p className="mute fut-nota">A bandeira é a faixa do meio. Ela tremula na torcida e aparece quando o time faz gol. De longe ela fica pequena: capriche no balde e no traço grosso.</p>
      <Quadro key={time} id="futBandeiraQuadro" ref={quadro} autor="eu" area={AREA_BANDEIRA} disabled={guardando} />
      <div className="bar"><button type="button" className="btn main big" id="futBandeiraPronta" disabled={guardando} onClick={() => void guardar()}>Pronta</button></div>
    </section>
  );
}

// ---------- escalação, partida e fim ----------
function Jogo({ g }: { g: JogoFut }) {
  const { passo, cfg, pausado, fim, bandeiras } = useFut();
  const [desenhando, setDesenhando] = useState<Time | null>(null);
  const todos = useMemo(() => todosDe(g.times, g.bola), [g]);
  // na partida as imagens não podem mudar (recomeçaria a cena): valem as que chegaram na escalação
  const chegaram = useImagens(todos), torcida = useTorcida(todos, g.semente);
  const [presas, setPresas] = useState<string[] | null>(null);
  const imgs = presas ?? chegaram;
  const times = useEscalados(g.times, imgs);
  const nomes = useMemo(() => [...times[0], ...times[1]].map(x => x.nome), [times]);
  const pessoas = useEstavel(cfg.pessoas.map((_, i) => nomePessoa(cfg, i)));
  const meu = useEstavel(cfg.pessoas.map((_, i) => i));
  const fontes = useEstavel<Fonte[]>(cfg.pessoas.length === 1 ? ['tudo'] : cfg.pessoas.map(p => p.fonte));
  const bola = useMemo(() => ({ nome: g.bola?.name ?? 'Bola', img: g.bola ? imgs.at(-1) ?? '' : '' }), [g, imgs]);
  const panos = useEstavel<Bandeiras>([bandeiras[0].img, bandeiras[1].img]);
  const [ajuda, setAjuda] = useState(false);
  const comecar = () => { setPresas(chegaram); jogar(); };
  if (passo === 'escala') {
    return (
      <div className="stack" id="futEscala">
        <div className="bar fut-topo"><b>Escalação</b><button type="button" className="btn" id="futSortear" onClick={escalar}>Montar de novo</button><button type="button" className="btn mini" id="futVoltar" onClick={sairFut}>Mudar as opções</button></div>
        <p className="mute fut-nota">Os atributos são sorteados a cada partida; a franquia só puxa pra um lado. Toque em dois jogadores do mesmo time pra trocar de posição.</p>
        {desenhando !== null && <EditorBandeira key={desenhando} time={desenhando} fechar={() => setDesenhando(null)} />}
        <div className="fut-dois">
          {([0, 1] as const).map(t => (
            <Escalacao key={t} time={t} elenco={g.times[t]} imgs={t ? imgs.slice(g.times[0].length) : imgs} bandeira={bandeiras[t].img} aoTrocar={(a, b) => trocarVaga(t, a, b)}>
              <div className="bar" style={{ margin: 0 }}>
                <button type="button" className="btn" id={`futDesenhar${t}`} disabled={desenhando !== null} onClick={() => setDesenhando(t)}>{bandeiras[t].img ? 'Mudar a bandeira' : 'Desenhar a bandeira'}</button>
                {bandeiras[t].img && <button type="button" className="btn mini" id={`futLisa${t}`} disabled={desenhando !== null} onClick={() => void guardarBandeira(t, [])}>Tirar</button>}
              </div>
            </Escalacao>
          ))}
        </div>
        <div className="start-bar"><span className="resumo"><b>{resumoFutebol(cfg, g.n)}</b></span><button type="button" className="btn main big" id="futJogar" disabled={desenhando !== null} onClick={comecar}>Entrar em campo</button></div>
      </div>
    );
  }
  if (passo === 'fim' && fim) {
    return (
      <div className="stack" id="futFim">
        <div className="bar fut-topo"><b>Fim de jogo</b>
          <button type="button" className="btn main" id="futRevanche" onClick={comecar}>Revanche</button>
          <button type="button" className="btn" id="futNovos" onClick={escalar}>Montar outros times</button>
          <button type="button" className="btn" id="futOpcoes" onClick={sairFut}>Mudar as opções</button>
        </div>
        <ResumoJogo f={fim} nomes={nomes} />
      </div>
    );
  }
  return (
    <div className="fut-jogando" id="futJogo">
      <CampoFutebol campo={g.campo} times={times} bola={bola} semente={g.semente} placas={fut.cfg.placas} bandeiras={panos} torcida={torcida} fontes={fontes} meu={meu} nomes={pessoas} lerQuadro={lerQuadro} aoComandar={comandar} aoPausar={() => pausar()}>
        {pausado && (
          <div className="fut-pausa" id="futPausa" role="dialog" aria-label="Jogo pausado">
            <h2>Pausado</h2>
            <div className="bar">
              <button type="button" className="btn main big" id="futContinuar" autoFocus onClick={() => pausar(false)}>Continuar</button>
              <button type="button" className="btn" onClick={() => setAjuda(!ajuda)}>{ajuda ? 'Esconder os comandos' : 'Comandos'}</button>
              <button type="button" className="btn" id="futSair" onClick={sairFut}>Sair do jogo</button>
            </div>
            {ajuda && <AjudaControles />}
          </div>
        )}
      </CampoFutebol>
    </div>
  );
}
