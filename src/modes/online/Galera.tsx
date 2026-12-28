// Top da galera (online): cada um escolhe seus personagens numa janela com uma aba por franquia (grade, busca e
// filtros); as escolhas de todos viram um ranking às cegas por franquia e os 3 primeiros de cada uma fazem a final.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import './galera.css';
import type { GaleraView, OnlineConfig, RoomView } from '../../online/types';
import { host, player, useOnline } from '../../online/runtime';
import { GAL_FINALISTAS, GAL_X, galFinalistas } from '../../online/galera';
import { gradeVazia, type FiltroGrade } from '../../online/galera-grade';
import { frColor, label, useApp } from '../../state/app';
import { comFiltros } from '../../filtros/listas';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { FranchiseToggle, Stepper } from '../../components/Controls';
import { Card } from '../../components/Card';
import { RankBoard, topTitle } from '../../components/RankBoard';
import { nomeLista } from './Play';
import { RankVote } from './Rank';
import { Grade } from './Grade';

const cor = (fr: string) => ({ ['--c' as string]: frColor(fr) }) as CSSProperties;
/** Acima disso, cada ranking fica bem demorado (uma votação por personagem). */
const TOP_LONGO = 20;

// ---------- configuração no lobby ----------
export function resumoGalera(c: OnlineConfig): string {
  const g = c.galera;
  if (!g.frs.length) return 'Top da galera · marque uma franquia';
  return `Top da galera · ${g.x} de cada franquia por pessoa · ${g.frs.map(label).join(', ')}${resumoDoFiltro(g.frs, g.filtros)}`;
}

export function GaleraConfig({ c, isHost, set, frs, jogadores }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; jogadores: number;
}) {
  const g = c.galera;
  const mudar = (p: Partial<OnlineConfig['galera']>) => set({ galera: { ...g, ...p } });
  const maior = g.x * jogadores;
  return (
    <div className="stack" id="onGalCfg">
      <div className="row-label"><span>Personagens por pessoa, em cada franquia</span>
        <Stepper id="onGalX" ariaLabel="Personagens por pessoa em cada franquia" value={g.x} min={GAL_X.min} max={GAL_X.max} disabled={!isHost} onChange={x => mudar({ x })} />
      </div>
      <div className="fr-toggles" id="onGalFr">
        {frs.map(k => (
          <FranchiseToggle key={k} k={k} id={'onGal_' + k} disabled={!isHost} checked={g.frs.includes(k)}
            onChange={on => mudar({ frs: on ? frs.filter(x => x === k || g.frs.includes(x)) : g.frs.filter(x => x !== k) })} />
        ))}
      </div>
      <FiltroFranquias id="onGalFiltro" frs={g.frs} filtros={g.filtros} disabled={!isHost} onMudar={f => set({ galera: comFiltros(g, f) })} />
      <p className="mute gal-nota">
        Cada um escolhe seus personagens em segredo. As escolhas de todos viram um ranking por franquia (repetido entra uma vez só),
        votado às cegas, e os {GAL_FINALISTAS} primeiros de cada franquia disputam o ranking final.
      </p>
      {maior > TOP_LONGO && (
        <p className="note" id="onGalLongo">Com {jogadores} jogadores, cada ranking pode chegar a {maior} personagens, com uma votação pra cada. Pra ir mais rápido, diminua as escolhas por pessoa.</p>
      )}
    </div>
  );
}

// ---------- partida ----------
export function GaleraPlay({ v }: { v: RoomView }) {
  const g = v.game as GaleraView;
  if (g.passo === 'escolher') return <Escolher key={g.jogo} v={v} g={g} />;
  if (g.passo === 'previa') return <Previa v={v} g={g} />;
  if (g.passo === 'fim') return <Fim v={v} g={g} />;
  const naFinal = g.passo === 'final';
  const t = naFinal ? g.final! : g.tops[g.cur]!;
  const postos = t.slots.filter(Boolean).length;
  const prontos = naFinal ? g.tops : g.tops.slice(0, g.cur);
  return (
    <div className="stack" id="onGal" data-passo={g.passo}>
      <p className="draft-round" id="onGalHead">
        <b id="onGalTitle">{naFinal ? `Final: top ${t.slots.length}` : topTitle(t.fr, t.slots.length)}</b>{' · '}
        <span id="onGalCount">{Math.min(postos + 1, t.slots.length)} de {t.slots.length}</span>
        {!naFinal && g.tops.length > 1 && <span className="mute"> · franquia {g.cur + 1} de {g.tops.length}</span>}
      </p>
      {v.vote && <RankVote v={v} vote={v.vote} slots={t.slots}
        nota={g.autores.length > 0 && <span className="mute" id="onGalAutores">Escolha de {nomeLista(g.autores)}.</span>} />}
      {prontos.length > 0 && (
        <details className="panel" id="onGalProntos">
          <summary><b>{prontos.length === 1 ? 'Ranking pronto' : 'Rankings prontos'}</b></summary>
          <Tops tops={prontos} />
        </details>
      )}
    </div>
  );
}

/** Os tops das franquias, com quem foi (ou vai) pra final destacado. */
function Tops({ tops, id }: { tops: GaleraView['tops']; id?: string }) {
  return (
    <div className={'rank-tops' + (tops.length > 1 ? ' many' : '')} id={id}>
      {tops.map(t => (
        <section key={t.fr} className="rank-top gal-top" data-fr={t.fr ?? 'mix'}>
          <h3>{topTitle(t.fr, t.slots.length)}</h3>
          <RankBoard slots={t.slots} mark={pos => (tops.length > 1 && pos < GAL_FINALISTAS ? { tag: <span className="gal-passa">final</span> } : undefined)} />
        </section>
      ))}
    </div>
  );
}

function Previa({ v, g }: { v: RoomView; g: GaleraView }) {
  const n = galFinalistas(g.tops).length;
  const nome = v.players.find(p => p.id === v.hostId)?.name ?? '?';
  return (
    <div className="panel stack" id="onGalPrevia">
      <div>
        <h2 style={{ margin: 0 }}>{n} finalistas</h2>
        <p className="mute" style={{ margin: 0 }}>Os {GAL_FINALISTAS} primeiros de cada franquia disputam o ranking final, também às cegas.</p>
      </div>
      <Tops id="onGalTops" tops={g.tops} />
      {v.me === v.hostId
        ? <div><button type="button" className="btn main big" id="onGalFinal" onClick={host.next}>Começar a final</button></div>
        : <p className="mute" style={{ margin: 0 }}>Esperando {nome} (host) começar a final…</p>}
    </div>
  );
}

function Fim({ v, g }: { v: RoomView; g: GaleraView }) {
  const topo = g.final ?? g.tops[0];
  const campeao = topo?.slots[0];
  if (!topo || !campeao) return null;
  return (
    <div className="stack" id="onGalFim">
      <div className="panel gal-fim">
        <div className="gal-campeao">
          <Card it={campeao} index={0} isStatic hideKey extra={<span className="crown">♛ favorito da galera</span>} />
          {g.autores.length > 0 && <p className="mute" id="onGalAutores">Escolha de {nomeLista(g.autores)}.</p>}
        </div>
        <section className="rank-top" id="onGalTopFinal">
          <h2>{g.final ? 'Ranking final' : topTitle(topo.fr, topo.slots.length)}</h2>
          <RankBoard slots={topo.slots} />
        </section>
      </div>
      {g.final && (
        <details className="panel" open>
          <summary><b>Rankings por franquia</b></summary>
          <Tops id="onGalTops" tops={g.tops} />
        </details>
      )}
      {v.me === v.hostId && <p className="mute" style={{ margin: 0 }}>Pra jogar de novo, volte ao lobby e comece outra partida.</p>}
    </div>
  );
}

// ---------- fase de escolher ----------
function Escolher({ v, g }: { v: RoomView; g: GaleraView }) {
  const pronto = g.prontos.includes(v.me);
  // a janela abre sozinha; quem volta (recarregou a página) já pronto cai direto na espera
  const [aberta, setAberta] = useState(!pronto);
  const isHost = v.me === v.hostId;
  const meus = g.frs.reduce((n, fr) => n + (g.minhas[fr]?.length ?? 0), 0);
  const faltam = v.players.filter(p => !g.prontos.includes(p.id));
  return (
    <div className="stack" id="onGalEspera">
      <div className="panel stack">
        <h2 style={{ margin: 0 }}>{pronto ? 'Escolhas feitas!' : 'Escolha seus personagens'}</h2>
        <p className="mute" style={{ margin: 0 }} role="status" id="onGalFaltam">
          {g.prontos.length} de {v.players.length} prontos.{faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}
        </p>
        <MinhasEscolhas g={g} />
        <div className="bar" style={{ margin: 0 }}>
          <button type="button" className={'btn' + (pronto ? '' : ' main')} id="onGalAbrir" onClick={() => { if (pronto) player.galPronto(g.jogo, false); setAberta(true); }}>
            {pronto ? 'Mudar minhas escolhas' : meus ? 'Continuar escolhendo' : 'Abrir os personagens'}
          </button>
          {isHost && <button type="button" className="btn" id="onGalSeguir" title="Começa os rankings com o que cada um já marcou" onClick={host.skip}>Começar com o que já foi escolhido</button>}
        </div>
      </div>
      {aberta && <Janela g={g} pronto={pronto} onFechar={() => setAberta(false)} />}
    </div>
  );
}

/** O que eu já marquei, por franquia (fora da janela). */
function MinhasEscolhas({ g }: { g: GaleraView }) {
  const com = g.frs.filter(fr => g.minhas[fr]?.length);
  if (!com.length) return null;
  return (
    <ul className="gal-meus" id="onGalMinhas">
      {com.map(fr => <li key={fr} data-fr={fr} style={cor(fr)}><b>{label(fr)}</b> {g.minhas[fr]!.join(', ')}</li>)}
    </ul>
  );
}

/** A janela de escolha: uma aba por franquia, busca, filtros, a grade e embaixo o que já foi marcado. */
function Janela({ g, pronto, onFechar }: { g: GaleraView; pronto: boolean; onFechar: () => void }) {
  useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [fr, setFr] = useState(g.frs[0]!);
  // busca e filtros de cada aba: trocar de franquia e voltar não perde
  const [filtros, setFiltros] = useState<Record<string, FiltroGrade>>({});
  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    // no computador já dá pra digitar; no celular o teclado taparia a grade
    if (matchMedia('(hover:hover)').matches) d.querySelector<HTMLElement>('#onGalBusca')?.focus();
  }, []);
  // o host aceitou o "Pronto": fecha
  const eraPronto = useRef(pronto);
  useEffect(() => {
    if (pronto && !eraPronto.current) onFechar();
    eraPronto.current = pronto;
  }, [pronto, onFechar]);

  const n = (k: string) => g.minhas[k]?.length ?? 0;
  const total = g.frs.reduce((t, k) => t + n(k), 0);
  const minhas = g.minhas[fr] ?? [];
  // a próxima aba com vaga, a partir da atual
  const i = g.frs.indexOf(fr);
  const proxima = [...g.frs.slice(i + 1), ...g.frs.slice(0, i)].find(k => n(k) < g.x);
  const cheia = minhas.length >= g.x;
  const irPara = (k: string) => {
    setFr(k);
    ref.current?.querySelector<HTMLElement>(`[data-aba="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  return (
    <dialog ref={ref} className="gal-janela" id="onGalJanela" aria-labelledby="onGalJanelaT" style={cor(fr)} onClose={onFechar}>
      <header className="gal-topo">
        <h2 id="onGalJanelaT">Escolha até {g.x} de cada franquia</h2>
        <button type="button" className="btn mini" id="onGalFechar" aria-label="Fechar" onClick={onFechar}>✕</button>
      </header>
      <div className="gal-abas" role="tablist" aria-label="Franquia">
        {g.frs.map(k => (
          <button key={k} type="button" role="tab" data-aba={k} aria-selected={k === fr} className={'gal-aba' + (k === fr ? ' on' : '')} style={cor(k)} onClick={() => irPara(k)}>
            <span className="dot" aria-hidden="true" />{label(k)} <span className="n">{n(k) >= g.x ? '✓ ' : ''}{n(k)}/{g.x}</span>
          </button>
        ))}
      </div>
      <GradeGalera key={fr} g={g} fr={fr} f={filtros[fr] ?? gradeVazia()} onFiltro={f => setFiltros(x => ({ ...x, [fr]: f }))} />
      <footer className="gal-pe">
        <div className="gal-marcados" id="onGalMarcados" aria-label={`Escolhidos de ${label(fr)}`}>
          {minhas.length
            ? minhas.map(nome => (
              <button key={nome} type="button" className="gal-tag" title={`Tirar ${nome}`} aria-label={`Tirar ${nome}`} onClick={() => player.galEscolher(g.jogo, fr, nome, false)}>
                {nome} <span aria-hidden="true">✕</span>
              </button>
            ))
            : <span className="mute">Ninguém de {label(fr)} ainda.</span>}
        </div>
        <div className="gal-acoes">
          {proxima && <button type="button" className={'btn' + (cheia ? ' main' : '')} id="onGalProxima" onClick={() => irPara(proxima)}>Ir pra {label(proxima)}</button>}
          <button type="button" className={'btn' + (cheia && proxima ? '' : ' main')} id="onGalPronto" disabled={!total} onClick={() => player.galPronto(g.jogo, true)}>
            Pronto ({total} de {g.frs.length * g.x})
          </button>
        </div>
      </footer>
    </dialog>
  );
}

/** A grade de uma franquia (Grade.tsx) com as regras do Top da galera: até X marcados, e o aviso quando enche. */
function GradeGalera({ g, fr, f, onFiltro }: { g: GaleraView; fr: string; f: FiltroGrade; onFiltro: (f: FiltroGrade) => void }) {
  const filtrosDaSala = useOnline().view?.cfg.galera?.filtros;
  const [aviso, setAviso] = useState('');
  const minhas = useMemo(() => new Set(g.minhas[fr] ?? []), [g.minhas, fr]);
  const cheia = minhas.size >= g.x;
  const cheiaRef = useRef(cheia);
  useEffect(() => { cheiaRef.current = cheia; }, [cheia]);
  const { jogo, x } = g;
  const escolher = useMemo(() => (nome: string, on: boolean) => {
    if (on && cheiaRef.current) {
      setAviso(`Você já escolheu ${x} de ${label(fr)}. Tire um pra trocar.`);
      return;
    }
    setAviso('');
    player.galEscolher(jogo, fr, nome, on);
  }, [jogo, x, fr]);
  const recusa = g.recusa?.fr === fr ? `${g.recusa.nome} não está na lista do host. Escolha outro.` : '';
  return <Grade pre="onGal" fr={fr} f={f} onFiltro={onFiltro} filtrosDaSala={filtrosDaSala} marcados={minhas} cheia={cheia} onEscolher={escolher} aviso={recusa || aviso} />;
}
