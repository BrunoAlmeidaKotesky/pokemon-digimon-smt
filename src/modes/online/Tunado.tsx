// Tunado (online): o dono da vez dá o tema; todos escrevem um texto; cada um escolhe um personagem pro texto de outra
// pessoa (na grade com busca e filtros do Top da galera); cada um desenha por cima do personagem com o texto de outros;
// e a sala vota. O desenho guarda só os traços: a imagem do personagem fica embaixo (TunArte), então dá pra ver o antes
// e o depois, e funciona até com as imagens que o site não pode ler.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import './galera.css';
import type { Entry } from '../../types';
import type { OnlineConfig, RoomView, TunFicha, TunTema, TunadoView } from '../../online/types';
import { host, online, player, useOnline } from '../../online/runtime';
import {
  MAX_PEDIDO, MAX_TEMA, MAX_TEXTO, TUN_PONTOS, TUN_TEMAS, TUN_TEMPOS_DESENHO, TUN_TEMPOS_ESCOLHER, TUN_TEMPOS_TEMA, TUN_TEMPOS_TEXTO, TUN_VOLTAS, tunSettings,
} from '../../online/tunado';
import { limparLivre } from '../../online/texto';
import { arte, useArtes } from '../../online/artes';
import { gradeVazia, type FiltroGrade } from '../../online/galera-grade';
import { frColor, label, useApp } from '../../state/app';
import { comFiltros } from '../../filtros/listas';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { FranchiseToggle, Segmented, Stepper, Switch } from '../../components/Controls';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { FUNDO_ESCALA } from '../../components/desenho/tipos';
import { useAgora } from '../adivinha/relogio';
import { useSpinAnim } from './useSpinAnim';
import { useImagem } from './useImagem';
import { Grade } from './Grade';
import { Mesa, Referencia } from './Referencia';
import { AvisoEnvio, BotaoEnvio } from './Envio';
import { PlacarFichas } from './MataMata';
import './tunado.css';

const cor = (fr: string) => ({ ['--c' as string]: frColor(fr) }) as CSSProperties;
const tempoTxt = (n: number) => (n <= 0 ? 'Sem limite' : n < 60 || n % 60 ? `${n} s` : `${n / 60} min`);
const votosTxt = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`;
/** o quadro guarda os objetos do jogador com este prefixo (o desenho que volta entra como um deles) */
const AUTOR = 'tun';
type Minha = TunadoView['minhas'][number];

// ---------- configuração no lobby ----------

/** Resumo do lobby: "Tunado · cada um dá 1 tema · Pokémon, Digimon · 2 min pra desenhar". */
export function resumoTunado(c: OnlineConfig): string {
  const t = tunSettings(c.tunado);
  if (!t.frs.length) return 'Tunado · marque uma franquia';
  return `Tunado · cada um dá ${t.voltas} ${t.voltas === 1 ? 'tema' : 'temas'} · ${t.frs.map(label).join(', ')} · ${t.tempoDesenho ? `${tempoTxt(t.tempoDesenho)} pra desenhar` : 'desenhar sem limite'}${resumoDoFiltro(t.frs, t.filtros)}`;
}

export function TunadoConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const t = tunSettings(c.tunado);
  const mudar = (p: Partial<OnlineConfig['tunado']>) => set({ tunado: { ...t, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onTunCfg">
        <div className="fr-toggles" id="onTunFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onTun_' + k} disabled={!isHost} checked={t.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || t.frs.includes(x)) : t.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <FiltroFranquias id="onTunFiltro" frs={t.frs} filtros={t.filtros} disabled={!isHost} onMudar={f => set({ tunado: comFiltros(t, f) })} />
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>
          Em cada rodada, o dono do tema decide se os personagens saem de uma destas franquias ou de qualquer uma delas.
        </p>
      </div>
    );
  }
  const tempo = (id: string, rotulo: string, k: 'tempoTema' | 'tempoTexto' | 'tempoEscolher' | 'tempoDesenho', lista: readonly number[]) => (
    <div className="row-label"><span>{rotulo}</span>
      <Segmented id={id} ariaLabel={rotulo} value={t[k]} disabled={!isHost} options={lista.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={n => mudar({ [k]: n })} />
    </div>
  );
  return (
    <div className="stack" id="onTunRegras">
      <div className="row-label"><span>Temas por jogador</span>
        <Stepper id="onTunVoltas" ariaLabel="Temas por jogador" value={t.voltas} min={TUN_VOLTAS.min} max={TUN_VOLTAS.max} disabled={!isHost} onChange={voltas => mudar({ voltas })} />
      </div>
      {tempo('onTunTempoTema', 'Tempo pra criar o tema', 'tempoTema', TUN_TEMPOS_TEMA)}
      {tempo('onTunTempoTexto', 'Tempo pra escrever', 'tempoTexto', TUN_TEMPOS_TEXTO)}
      {tempo('onTunTempoEscolher', 'Tempo pra escolher o personagem', 'tempoEscolher', TUN_TEMPOS_ESCOLHER)}
      {tempo('onTunTempoDesenho', 'Tempo pra desenhar', 'tempoDesenho', TUN_TEMPOS_DESENHO)}
      <Switch id="onTunSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado mostra só quantos votos cada um teve, sem quem votou em quem.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Cada rodada tem um dono, que dá o tema. Todo mundo escreve um texto; os textos são embaralhados e cada um escolhe um personagem pro texto
        de outra pessoa; embaralha de novo, e cada um desenha por cima do personagem pra ele ficar como o texto diz. Aí todos votam, sem saber de
        quem é cada um (vale votar no seu). Cada voto vale {TUN_PONTOS.voto} ponto pra quem desenhou; o vencedor da rodada dá mais {TUN_PONTOS.desenho} pra
        quem desenhou, {TUN_PONTOS.texto} pra quem escreveu e {TUN_PONTOS.personagem} pra quem escolheu o personagem. No fim, os vencedores das rodadas disputam a
        final, que vale mais {TUN_PONTOS.final}. O melhor é com 3 jogadores ou mais.
      </p>
    </div>
  );
}

// ---------- peças da tela ----------

/** O personagem com o desenho por cima (só o personagem, sem `traços`). Do mesmo jeito que no quadro. */
function TunArte({ e, tracos, alt }: { e: Entry; tracos?: string; alt: string }) {
  const src = useImagem(e);
  const [falhou, setFalhou] = useState('');
  return (
    <span className="tun-arte" role="img" aria-label={alt} style={{ ['--fundo' as string]: `${FUNDO_ESCALA * 100}%` } as CSSProperties}>
      {src && falhou !== src
        ? <img className="tun-base" src={src} alt="" draggable={false} onError={() => setFalhou(src)} />
        : <span className="tun-base sem">{e.name}</span>}
      {tracos && <img className="tun-tracos" src={tracos} alt="" draggable={false} />}
    </span>
  );
}

/** O desenho de um trabalho (chega à parte); clicar amplia. */
function Trabalho({ f, jogo, antes = false }: { f: TunFicha; jogo: number; antes?: boolean }) {
  const tracos = f.desenho && !antes ? arte(jogo, f.desenho) : '';
  const estado = antes ? 'antes' : !f.desenho ? 'nenhum' : tracos ? 'pronto' : 'carregando';
  return (
    <div className="tun-trabalho" data-desenho={estado}>
      <Referencia legenda={antes ? f.personagem.name : f.texto}>
        <TunArte e={f.personagem} tracos={tracos} alt={antes ? f.personagem.name : `${f.personagem.name} tunado: ${f.texto}`} />
      </Referencia>
      {estado === 'nenhum' && <span className="tun-selo">sem desenho</span>}
      {estado === 'carregando' && <span className="tun-selo">carregando…</span>}
      {antes && <span className="tun-selo">antes</span>}
    </div>
  );
}

const Frase = ({ children, id }: { children: ReactNode; id?: string }) => <p className="tun-frase" id={id}>“{children}”</p>;

function Creditos({ f }: { f: TunFicha }) {
  const c = f.creditos;
  if (!c) return null;
  return (
    <ul className="tun-creditos">
      <li><span className="mute">desenho</span> <b>{c.desenho ?? '—'}</b></li>
      <li><span className="mute">texto</span> <b>{c.texto}</b></li>
      <li><span className="mute">personagem</span> <b>{c.personagem ?? '🎲 sorteado'}</b></li>
    </ul>
  );
}

/** Quanto falta (ms) no relógio da fase, a partir da última visão que chegou do host; null = sem relógio. */
function useResta(g: TunadoView): number | null {
  const agora = useAgora();
  return g.relogio ? Math.max(0, g.restante - Math.max(0, agora - online.recebido)) : null;
}
function Relogio({ ms }: { ms: number }) {
  const seg = Math.ceil(ms / 1000);
  return <span className={'tun-seg' + (seg <= 15 ? ' pouco' : '')} id="onTunTempo">{Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</span>;
}
/** O tempo está acabando: faz uma vez (manda o que a pessoa tinha, sem ela ter apertado o botão). */
function useNoFim(resta: number | null, fn: () => void) {
  const fez = useRef(false);
  useEffect(() => {
    if (resta === null || resta > 900 || fez.current) return;
    fez.current = true;
    fn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta]);
}

/** O andamento da fase: quem já fez, quem falta, o relógio e o botão do host. */
function Andamento({ v, g, resta, verbo, encerrar, dica }: { v: RoomView; g: TunadoView; resta: number | null; verbo: string; encerrar: string; dica: string }) {
  const faltam = v.players.filter(p => g.jogam.includes(p.id) && !g.prontos.includes(p.id));
  const acabou = g.passo === 'desenhar' && resta !== null && resta <= 0;
  return (
    <div className="tun-andamento">
      <p className="mute" role="status" id="onTunFaltam">
        {verbo && `${verbo} ${g.prontos.length} de ${g.jogam.length}.`}{verbo && faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}
      </p>
      {g.encerrando && <span className="tun-aviso">O host encerrou: mande o que fez!</span>}
      {resta !== null && <Relogio ms={resta} />}
      {v.me === v.hostId && <button type="button" className="btn" id="onTunEncerrar" title={dica} disabled={g.encerrando || acabou} onClick={host.skip}>{g.encerrando ? 'Encerrando…' : encerrar}</button>}
    </div>
  );
}

/** O tema da rodada, em destaque. */
function Tema({ t, dono }: { t: TunTema; dono: string }) {
  return (
    <div className="tun-tema" id="onTunTema" style={t.fr ? cor(t.fr) : undefined}>
      <span className="tun-tema-de">{t.sorteado ? '🎲 Tema sorteado' : `Tema de ${dono}`}</span>
      <b className="tun-tema-t">{t.titulo}</b>
      <span className="tun-tema-fr">{t.fr ? `Só ${label(t.fr)}` : 'Qualquer franquia'}</span>
    </div>
  );
}

// ---------- partida ----------

const ETAPAS = [['tema', 'Tema'], ['texto', 'Texto'], ['escolher', 'Personagem'], ['desenhar', 'Desenho'], ['votar', 'Votação']] as const;

export function TunadoPlay({ v }: { v: RoomView }) {
  useArtes();
  const g = v.game as TunadoView;
  const anim = useSpinAnim(g.votacao?.resultado?.giro ?? null, v.code);
  const passo = g.passo === 'resultado' ? 'votar' : g.passo;
  const k = `${g.jogo}:${g.rodada}`;
  return (
    <div className="stack" id="onTun" data-passo={g.passo} data-rodada={g.rodada} data-final={g.final || undefined}>
      <div className="tun-topo">
        <p className="draft-round" id="onTunEtapa">{g.passo === 'fim' ? 'Resultado' : g.final ? 'Final: os vencedores das rodadas' : `Rodada ${g.rodada} de ${g.total}`}</p>
        {!g.final && g.passo !== 'fim' && (
          <ol className="tun-etapas" aria-label="Fases da rodada">
            {ETAPAS.map(([id, t]) => <li key={id} className={id === passo ? 'on' : undefined} aria-current={id === passo ? 'step' : undefined}>{t}</li>)}
          </ol>
        )}
      </div>
      {g.tema && !g.final && g.passo !== 'fim' && <Tema t={g.tema} dono={g.dono.nome} />}
      {g.passo === 'tema' && <CriarTema key={k + g.dono.id} v={v} g={g} />}
      {g.passo === 'texto' && <Escrever key={k} v={v} g={g} />}
      {g.passo === 'escolher' && <Escolher key={k} v={v} g={g} />}
      {g.passo === 'desenhar' && <Desenhar key={k} v={v} g={g} />}
      {g.passo === 'votar' && <Votar v={v} g={g} />}
      {g.passo === 'resultado' && <Resultado v={v} g={g} anim={anim} />}
      {g.passo === 'fim' && <Fim v={v} g={g} />}
    </div>
  );
}

// ---------- tema ----------

function CriarTema({ v, g }: { v: RoomView; g: TunadoView }) {
  const resta = useResta(g);
  const [titulo, setTitulo] = useState('');
  const [pedido, setPedido] = useState('');
  const [fr, setFr] = useState<string | null>(null);
  const meu = g.dono.id === v.me;
  const ok = !!limparLivre(titulo, MAX_TEMA);
  const mandar = () => { if (ok) player.tunTema(g.jogo, titulo, pedido, fr); };
  useNoFim(resta, () => { if (meu) mandar(); });
  const andamento = <Andamento v={v} g={g} resta={resta} verbo="" encerrar="Sortear um tema" dica="Segue com um tema pronto, sem esperar o dono da vez" />;
  if (!meu) {
    return (
      <div className="panel stack" id="onTunEspera">
        <h2 style={{ margin: 0 }}>{g.dono.nome} está criando o tema…</h2>
        <p style={{ margin: 0 }}>Depois todo mundo escreve um texto pra ele.</p>
        {andamento}
      </div>
    );
  }
  const sugerir = () => {
    const outros = TUN_TEMAS.filter(t => t.tema !== titulo);
    const t = outros[Math.floor(Math.random() * outros.length)]!;
    setTitulo(t.tema);
    setPedido(t.pedido);
  };
  return (
    <form className="panel stack" id="onTunCriar" onSubmit={e => { e.preventDefault(); mandar(); }}>
      <h2 style={{ margin: 0 }}>É a sua vez: crie o tema</h2>
      <div className="tun-campo">
        <label htmlFor="onTunTitulo">Tema</label>
        <input type="text" id="onTunTitulo" value={titulo} maxLength={MAX_TEMA} autoComplete="off" autoFocus placeholder="Eu casaria com..." onChange={e => setTitulo(e.target.value)} />
      </div>
      <div className="tun-campo">
        <label htmlFor="onTunPedido">O que o pessoal deve escrever? <span className="mute">(opcional)</span></label>
        <input type="text" id="onTunPedido" value={pedido} maxLength={MAX_PEDIDO} autoComplete="off" placeholder="Descreva o par perfeito" onChange={e => setPedido(e.target.value)} />
      </div>
      {g.frs.length > 1 && (
        <div className="tun-campo">
          <span className="tun-rotulo">Os personagens saem de</span>
          <div className="fr-toggles" role="radiogroup" aria-label="Franquia dos personagens" id="onTunTemaFr">
            {[null, ...g.frs].map(k => (
              <button key={k ?? ''} type="button" role="radio" aria-checked={fr === k} data-fr={k ?? 'livre'} className={'gal-aba' + (fr === k ? ' on' : '')} style={k ? cor(k) : ({ ['--c' as string]: 'var(--fg)' } as CSSProperties)} onClick={() => setFr(k)}>
                {k && <span className="dot" aria-hidden="true" />}{k ? `Só ${label(k)}` : 'Qualquer uma'}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="bar" style={{ margin: 0 }}>
        <button type="submit" className="btn main big" id="onTunTemaOk" disabled={!ok}>Valer este tema</button>
        <button type="button" className="btn" id="onTunSugerir" onClick={sugerir}>🎲 Sugerir um tema</button>
      </div>
      {andamento}
    </form>
  );
}

// ---------- texto ----------

function Escrever({ v, g }: { v: RoomView; g: TunadoView }) {
  const resta = useResta(g);
  const [txt, setTxt] = useState(g.meuTexto ?? '');
  const limpo = limparLivre(txt, MAX_TEXTO);
  const mudou = limpo !== (g.meuTexto ?? '');
  const mandar = () => { if (limpo && mudou) player.tunTexto(g.jogo, g.rodada, txt); };
  useNoFim(resta, mandar);
  return (
    <form className="panel stack" id="onTunEscrever" onSubmit={e => { e.preventDefault(); mandar(); }}>
      <div className="tun-campo">
        <label htmlFor="onTunTexto" className="tun-pedido">{g.tema?.pedido || 'Escreva um texto que combine com o tema'}</label>
        <input type="text" id="onTunTexto" value={txt} maxLength={MAX_TEXTO} autoComplete="off" autoFocus placeholder="Verde e com asas" onChange={e => setTxt(e.target.value)} />
        <small className="mute">Outra pessoa vai escolher um personagem pra este texto, e outra vai desenhar.</small>
      </div>
      <div className="bar" style={{ margin: 0 }}>
        <button type="submit" className={'btn big' + (g.meuTexto && !mudou ? ' envio-ok' : ' main')} id="onTunTextoOk" disabled={!limpo || !mudou}>{!g.meuTexto ? 'Mandar o texto' : mudou ? 'Trocar o texto' : '✓ Enviado'}</button>
        {g.meuTexto && <span className="mute" id="onTunValendo">Valendo: “{g.meuTexto}”. Dá pra trocar até todos mandarem.</span>}
      </div>
      <Andamento v={v} g={g} resta={resta} verbo="Escreveram" encerrar="Seguir com os textos que chegaram" dica="Quem não escreveu continua no jogo: os textos que chegaram vão pra mais de uma pessoa" />
    </form>
  );
}

// ---------- personagem ----------

const Assistindo = ({ children }: { children: ReactNode }) => <p className="note" id="onTunPlateia">{children}</p>;

function Escolher({ v, g }: { v: RoomView; g: TunadoView }) {
  const resta = useResta(g);
  // a janela abre sozinha no primeiro texto sem personagem; confirmou um, vai pro próximo
  const [aberta, setAberta] = useState<string | null>(() => g.minhas.find(m => !m.personagem)?.chave ?? null);
  const da = g.minhas.find(m => m.chave === aberta);
  const fechar = useCallback(() => setAberta(null), []);
  const andamento = <Andamento v={v} g={g} resta={resta} verbo="Escolheram" encerrar="Seguir com o que já foi escolhido" dica="Quem não escolheu ganha um personagem sorteado" />;
  if (!g.minhas.length) {
    return (
      <div className="panel stack" id="onTunEscolher">
        <Assistindo>Você entrou no meio desta fase. No desenho, você já joga.</Assistindo>
        {andamento}
      </div>
    );
  }
  return (
    <div className="stack" id="onTunEscolher">
      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Qual personagem combina com este texto?</h2>
        <ul className="tun-escolhas">
          {g.minhas.map(m => (
            <li key={m.chave} data-chave={m.chave}>
              <Frase>{m.texto}</Frase>
              {m.personagem
                ? <div className="tun-escolhido" style={cor(m.personagem.fr)}><TunArte e={m.personagem} alt={m.personagem.name} /><span><b>{m.personagem.name}</b><br /><span className="mute">{label(m.personagem.fr)}</span></span></div>
                : <p className="mute" style={{ margin: 0 }}>Ninguém ainda.</p>}
              <button type="button" className={'btn' + (m.personagem ? '' : ' main big')} data-abrir={m.chave} onClick={() => setAberta(m.chave)}>{m.personagem ? 'Trocar o personagem' : 'Escolher o personagem'}</button>
            </li>
          ))}
        </ul>
        {g.recusa && <p className="tun-aviso" role="alert" id="onTunRecusa">{g.recusa.nome} não está na lista do host. Escolha outro.</p>}
        {andamento}
      </div>
      {da && <JanelaTunado key={da.chave} g={g} m={da} resta={resta} onFechar={fechar}
        onConfirmar={() => setAberta(g.minhas.find(m => !m.personagem && m.chave !== da.chave)?.chave ?? null)} />}
    </div>
  );
}

/** A janela de escolha: o texto no título, uma aba por franquia (ou só a do tema), a grade e, embaixo, confirmar. */
function JanelaTunado({ g, m, resta, onFechar, onConfirmar }: { g: TunadoView; m: Minha; resta: number | null; onFechar: () => void; onConfirmar: () => void }) {
  useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const frs = g.tema?.fr ? [g.tema.fr] : g.frs;
  const [sel, setSel] = useState<{ fr: string; nome: string } | null>(m.personagem ? { fr: m.personagem.fr, nome: m.personagem.name } : null);
  const [fr, setFr] = useState(() => (m.personagem && frs.includes(m.personagem.fr) ? m.personagem.fr : frs[0]!));
  // busca e filtros de cada aba: trocar de franquia e voltar não perde
  const [filtros, setFiltros] = useState<Record<string, FiltroGrade>>({});
  const filtrosDaSala = useOnline().view?.cfg.tunado?.filtros;
  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    // no computador já dá pra digitar; no celular o teclado taparia a grade
    if (matchMedia('(hover:hover)').matches) d.querySelector<HTMLElement>('#onTunBusca')?.focus();
  }, []);
  const marcados = useMemo(() => new Set(sel?.fr === fr ? [sel.nome] : []), [sel, fr]);
  const escolher = useCallback((nome: string, on: boolean) => setSel(on ? { fr, nome } : null), [fr]);
  const mudou = !!sel && !(m.personagem?.fr === sel.fr && m.personagem.name === sel.nome);
  const confirmar = () => {
    if (!sel) return;
    if (mudou) player.tunEscolher(g.jogo, m.chave, sel.fr, sel.nome);
    onConfirmar();
  };
  // o tempo está acabando: vale quem estava marcado
  useNoFim(resta, () => { if (sel && mudou) player.tunEscolher(g.jogo, m.chave, sel.fr, sel.nome); });
  const irPara = (k: string) => {
    setFr(k);
    ref.current?.querySelector<HTMLElement>(`[data-aba="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  return (
    <dialog ref={ref} className="gal-janela" id="onTunJanela" aria-labelledby="onTunJanelaT" style={cor(fr)} onClose={onFechar}>
      <header className="gal-topo">
        <h2 id="onTunJanelaT" className="tun-janela-t"><span className="mute">Quem combina com</span> “{m.texto}”</h2>
        {resta !== null && <Relogio ms={resta} />}
        <button type="button" className="btn mini" id="onTunFechar" aria-label="Fechar" onClick={onFechar}>✕</button>
      </header>
      {frs.length > 1 && (
        <div className="gal-abas" role="tablist" aria-label="Franquia">
          {frs.map(k => (
            <button key={k} type="button" role="tab" data-aba={k} aria-selected={k === fr} className={'gal-aba' + (k === fr ? ' on' : '')} style={cor(k)} onClick={() => irPara(k)}>
              <span className="dot" aria-hidden="true" />{label(k)}
            </button>
          ))}
        </div>
      )}
      <Grade key={fr} pre="onTun" fr={fr} f={filtros[fr] ?? gradeVazia()} onFiltro={f => setFiltros(x => ({ ...x, [fr]: f }))} filtrosDaSala={filtrosDaSala} marcados={marcados} onEscolher={escolher} soMeusTexto="Só o marcado" />
      <footer className="gal-pe">
        <div className="gal-marcados" id="onTunMarcado">{sel ? <span><b>{sel.nome}</b> <span className="mute">{label(sel.fr)}</span></span> : <span className="mute">Clique num personagem.</span>}</div>
        <div className="gal-acoes"><button type="button" className="btn main" id="onTunConfirmar" disabled={!sel} onClick={confirmar}>Confirmar</button></div>
      </footer>
    </dialog>
  );
}

// ---------- desenho ----------

function Desenhar({ v, g }: { v: RoomView; g: TunadoView }) {
  const resta = useResta(g);
  // quase sempre um só; quando alguém cai, alguém fica com dois (o tempo é maior)
  const [chave, setChave] = useState(() => (g.minhas.find(m => !m.desenho) ?? g.minhas[0])?.chave ?? '');
  const i = Math.max(0, g.minhas.findIndex(m => m.chave === chave));
  const m = g.minhas[i];
  // trocar de desenho manda antes o que mudou no que estava aberto
  const mandarAntesRef = useRef<() => void>(() => {});
  const ir = (k: string) => { mandarAntesRef.current(); setChave(k); };
  const andamento = <Andamento v={v} g={g} resta={resta} verbo="Mandaram" encerrar="Encerrar desenho" dica="Todo mundo tem 3 segundos pra mandar o que fez" />;
  if (!m?.personagem) {
    return (
      <div className="panel stack" id="onTunDesenhar">
        <Assistindo>Você entrou no meio desta fase. Na votação, você já vota.</Assistindo>
        {andamento}
      </div>
    );
  }
  return (
    <div className="stack" id="onTunDesenhar">
      <div className="panel stack tun-cab">
        <p className="tun-ordem" id="onTunOrdem">Desenhe por cima de <b>{m.personagem.name}</b> pra ficar assim: <b>“{m.texto}”</b></p>
        {andamento}
      </div>
      {g.minhas.length > 1 && (
        <div className="bar" style={{ margin: 0 }} role="tablist" aria-label="Seus desenhos" id="onTunFila">
          {g.minhas.map((x, j) => (
            <button key={x.chave} type="button" role="tab" aria-selected={j === i} className={'gal-aba' + (j === i ? ' on' : '')} onClick={() => { if (j !== i) ir(x.chave); }}>{x.desenho ? '✓ ' : ''}Desenho {j + 1}: {x.personagem?.name}</button>
          ))}
        </div>
      )}
      <DesenharUm key={m.chave} g={g} m={m} personagem={m.personagem} resta={resta} mandarAntesRef={mandarAntesRef} proximo={g.minhas.find(x => !x.desenho && x.chave !== m.chave)?.chave ?? null} ir={ir} />
    </div>
  );
}

function DesenharUm({ g, m, personagem, resta, mandarAntesRef, proximo, ir }: {
  g: TunadoView; m: Minha; personagem: Entry; resta: number | null; mandarAntesRef: { current: () => void }; proximo: string | null; ir: (k: string) => void;
}) {
  const acabou = resta !== null && resta <= 0;
  const quadro = useRef<QuadroHandle>(null);
  const img = useImagem(personagem);
  const [semImagem, setSemImagem] = useState(false);
  const [vazio, setVazio] = useState(true);
  // mudou depois do último envio: no fim do tempo, manda de novo sozinho
  const sujo = useRef(false);
  // o mesmo pra tela: o botão fica "✓ Enviado" até mexer de novo; quantas vezes mandou (pro aviso)
  const [mexeu, setMexeu] = useState(false);
  const [envios, setEnvios] = useState(0);
  // voltou pra este desenho (recarregou a página, ou veio do outro) com ele já mandado: os traços voltam pro quadro
  const tocou = useRef(false);
  const volta = m.desenho ? arte(g.jogo, m.desenho) : '';
  useEffect(() => {
    const q = quadro.current;
    if (!volta || tocou.current || !q) return;
    tocou.current = true;
    // a imagem exportada (512) cobre a folha inteira (768), embaixo do que for desenhado depois
    q.aplicar([{ t: 'add', id: `${AUTOR}:volta`, obj: { type: 'Image', src: volta, left: 0, top: 0, originX: 'left', originY: 'top', scaleX: 1.5, scaleY: 1.5, ordem: -1 } }]);
    sujo.current = false;
    setMexeu(false);
    setVazio(false);
  }, [volta]);
  const enviar = () => {
    const q = quadro.current;
    if (!q || q.vazio()) return;
    // exportar fecha o que estiver em andamento (o texto sendo digitado) e isso avisa onMudou: vem antes de marcar
    // "enviado", senão o botão volta na hora pra "Mandar a versão nova"
    const data = q.exportar();
    sujo.current = false;
    setMexeu(false);
    setEnvios(n => n + 1);
    player.tunDesenho(g.jogo, m.chave, data);
  };
  useEffect(() => { mandarAntesRef.current = () => { if (sujo.current) enviar(); }; });
  // o tempo está acabando: manda o que tiver (quem não apertou "Enviar" não perde o desenho)
  useNoFim(resta, () => { if (sujo.current) enviar(); });
  const lado = (
    <div className="tun-lado" id="onTunLado" style={cor(personagem.fr)}>
      <Frase id="onTunFrase">{m.texto}</Frase>
      <Referencia legenda={personagem.name}><TunArte e={personagem} alt={personagem.name} /></Referencia>
      <p style={{ margin: 0 }}><b>{personagem.name}</b> <span className="mute">{label(personagem.fr)}</span></p>
    </div>
  );
  return (
    <>
      {semImagem && <p className="note" id="onTunSemImagem">A imagem de {personagem.name} não carregou aqui: desenhe do zero, que vale igual.</p>}
      <Mesa lado={lado}>
        <Quadro id="onTunQuadro" ref={quadro} autor={AUTOR} disabled={acabou} fundo={img || null} aoFalharFundo={() => setSemImagem(true)}
          onMudou={() => { tocou.current = true; sujo.current = true; setMexeu(true); setVazio(!!quadro.current?.vazio()); }} />
        <div className="bar tun-enviar">
          <BotaoEnvio id="onTunEnviar" enviado={!!m.desenho} mexeu={mexeu} disabled={vazio || acabou} onClick={enviar} rotulos={['Enviar desenho', 'Mandar a versão nova']} />
          <AvisoEnvio id="onTunEnviado" enviado={!!m.desenho} versao={envios} mexeu={mexeu} />
          {proximo && !!m.desenho && <button type="button" className="btn main" id="onTunProximo" onClick={() => ir(proximo)}>Ir pro outro desenho</button>}
        </div>
      </Mesa>
    </>
  );
}

// ---------- votação ----------

function Votar({ v, g }: { v: RoomView; g: TunadoView }) {
  const vt = g.votacao!;
  return (
    <div className="stack" id="onTunVotar">
      <div className="panel stack">
        <h2 style={{ margin: 0 }}>{g.final ? 'Qual é o melhor de todos?' : 'Vote no melhor'}</h2>
        <p style={{ margin: 0 }} role="status" id="onTunStatus">
          {vt.mine === null ? 'Vale votar no seu.' : 'Voto registrado (dá pra trocar até todos votarem).'} <span className="mute">Votaram {vt.votaram} de {vt.podem}.</span>
        </p>
      </div>
      <ul className="tun-grade" id="onTunCartas">
        {vt.itens.map((f, i) => (
          <li key={f.chave} data-chave={f.chave} className={'tun-carta' + (vt.mine === i ? ' mine' : '')}>
            {f.meu && <span className="tun-meu">seu desenho</span>}
            <Trabalho f={f} jogo={g.jogo} />
            <Frase>{f.texto}</Frase>
            <button type="button" className={'btn' + (vt.mine === i ? ' envio-ok' : ' main')} aria-pressed={vt.mine === i} onClick={() => player.vote(vt.seq, i)}>{vt.mine === i ? '✓ Seu voto' : 'Votar neste'}</button>
          </li>
        ))}
      </ul>
      {v.me === v.hostId && <div className="bar host-ctl"><button className="btn" id="onTunFecharVoto" title="Fecha a votação com os votos que já tem" onClick={host.close}>Encerrar votação</button></div>}
    </div>
  );
}

function Resultado({ v, g, anim }: { v: RoomView; g: TunadoView; anim: ReturnType<typeof useSpinAnim> }) {
  const vt = g.votacao!;
  const r = vt.resultado!;
  const show = anim.done;
  const venc = r.w === null ? null : vt.itens[r.w]!;
  const hostNome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  const autor = venc?.creditos?.desenho;
  const seguir = g.final ? 'Ver o resultado final' : g.rodada < g.total ? 'Próxima rodada' : 'Seguir';
  return (
    <div className="stack" id="onTunResultado">
      <div className="panel">
        <p className="tun-ordem" id="onTunVencedor">
          {!show ? <b>Empate! A roleta decide…</b>
            : !venc ? 'Ninguém escreveu nada nesta rodada.'
              : <>{autor ? <>O desenho de <b>{autor}</b></> : <>“{venc.texto}”</>} {r.como === 'unico' ? 'venceu direto: era o único.' : r.como === 'empate' ? 'venceu na roleta, depois de um empate.' : <>venceu com {votosTxt(r.votos[r.w!] ?? 0)}.</>}</>}
        </p>
      </div>
      {vt.itens.length > 0 && (
        <ul className="tun-grade" id="onTunCartas">
          {vt.itens.map((f, i) => (
            <li key={f.chave} data-chave={f.chave} className={'tun-carta' + (anim.lit === i ? ' lit' : '') + (anim.picked === i ? ' picked' : '') + (show ? (i === r.w ? ' win' : ' lose') : '')}>
              {show && i === r.w && <span className="tun-meu crown">♛ venceu</span>}
              <Trabalho f={f} jogo={g.jogo} />
              <Frase>{f.texto}</Frase>
              {show && <Creditos f={f} />}
              {show && r.como !== 'unico' && <p className="tun-votos"><b>{votosTxt(r.votos[i] ?? 0)}</b>{r.quem && r.quem[i]!.length > 0 && <span className="mute"> · {r.quem[i]!.join(', ')}</span>}</p>}
            </li>
          ))}
        </ul>
      )}
      {show && (v.me === v.hostId
        ? <div className="bar host-ctl"><button className="btn main big" id="onTunSeguir" onClick={host.next}>{seguir}</button></div>
        : <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>)}
    </div>
  );
}

// ---------- fim ----------

function Fim({ v, g }: { v: RoomView; g: TunadoView }) {
  const c = g.campea;
  return (
    <div className="stack" id="onTunFim">
      {c && (
        <div className="panel tun-campeao" id="onTunCampea">
          <h2><span className="crown">♛</span> O melhor da partida</h2>
          <div className="tun-par"><Trabalho f={c} jogo={g.jogo} antes /><Trabalho f={c} jogo={g.jogo} /></div>
          <Frase>{c.texto}</Frase>
          <Creditos f={c} />
        </div>
      )}
      <PlacarFichas placar={g.placar} me={v.me} nota={v.me === v.hostId ? 'Volte ao lobby pra jogar de novo.' : undefined} />
      {g.galeria?.filter(r => r.pecas.length).map((r, i) => (
        <details className="panel" key={i} open data-galeria={i + 1}>
          <summary><b>{r.tema?.titulo ?? 'Sem tema'}</b> <span className="mute">{r.tema?.sorteado ? '· tema sorteado' : `· tema de ${r.dono}`}</span></summary>
          <ul className="tun-grade">
            {r.pecas.map(f => (
              <li key={f.chave} className={'tun-carta' + (f.chave === r.vencedor ? ' win' : '')}>
                {f.chave === r.vencedor && <span className="tun-meu crown">♛ venceu</span>}
                <Trabalho f={f} jogo={g.jogo} />
                <Frase>{f.texto}</Frase>
                <Creditos f={f} />
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
