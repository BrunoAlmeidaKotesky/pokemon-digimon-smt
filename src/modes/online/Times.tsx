// Time dos sonhos (online): cada um monta um time com um personagem por papel, escolhido numa grade com busca e filtros
// (a do Top da galera); depois os times se enfrentam no mata-mata (MataMata.tsx), votado por todos, e no fim aparecem o
// campeão, os donos de cada time, a chave e a galeria.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Entry } from '../../types';
import type { OnlineConfig, RoomView, TimesView } from '../../online/types';
import { host, online, player, useOnline } from '../../online/runtime';
import { MAX_NOME_TIME, TIM_PAPEIS, TIM_TEMPOS, limparNomeTime, timSettings } from '../../online/times';
import { CHAVE_PONTOS } from '../../online/chave';
import { gerarNomeTime } from '../../online/gerar-nome';
import { gradeVazia, type FiltroGrade } from '../../online/galera-grade';
import { frColor, label, useApp } from '../../state/app';
import { comFiltros } from '../../filtros/listas';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { FranchiseToggle, Segmented, Switch } from '../../components/Controls';
import { Card } from '../../components/Card';
import { useAgora } from '../adivinha/relogio';
import { useSpinAnim } from './useSpinAnim';
import { Grade } from './Grade';
import { EditorItens } from './EditorItens';
import { ChaveFichas, DueloFichas, FimFichas, PlacarFichas, ehFinal, type TextosFicha } from './MataMata';
import './times.css';

const cor = (fr: string) => ({ ['--c' as string]: frColor(fr) }) as CSSProperties;
const tempoTxt = (n: number) => (n <= 0 ? 'Sem limite' : n < 60 ? `${n} s` : `${n / 60} min`);
const TEXTOS: TextosFicha = {
  pedido: 'Vote no time mais irado',
  votar: 'Votar neste time',
  meu: 'seu time',
  wo: 'passou: quem montou o outro time saiu da sala.',
  campeao: 'Time campeão',
  galeria: 'Todos os times',
  escolhido: 'escolhido',
};

// ---------- configuração no lobby ----------

/** Resumo do lobby: "Time dos sonhos · 6 papéis · Pokémon, Digimon · 5 min pra montar". */
export function resumoTimes(c: OnlineConfig): string {
  const t = timSettings(c.times);
  if (!t.frs.length) return 'Time dos sonhos · marque uma franquia';
  return `Time dos sonhos · ${t.papeis.length} papéis · ${t.frs.map(label).join(', ')} · ${t.tempo > 0 ? `${tempoTxt(t.tempo)} pra montar` : 'sem limite de tempo'}${resumoDoFiltro(t.frs, t.filtros)}`;
}

export function TimesConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const t = timSettings(c.times);
  const mudar = (p: Partial<OnlineConfig['times']>) => set({ times: { ...t, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onTimCfg">
        <div className="fr-toggles" id="onTimFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onTim_' + k} disabled={!isHost} checked={t.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || t.frs.includes(x)) : t.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <FiltroFranquias id="onTimFiltro" frs={t.frs} filtros={t.filtros} disabled={!isHost} onMudar={f => set({ times: comFiltros(t, f) })} />
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>
          Cada um escolhe livremente quem quiser destas franquias, com busca e filtros. O mesmo personagem pode estar no time de duas pessoas.
        </p>
      </div>
    );
  }
  return (
    <div className="stack" id="onTimRegras">
      <div className="stack" style={{ gap: 6 }}>
        <span className="row-label"><span>Papéis do time</span></span>
        <EditorItens id="onTimPapeis" itens={t.papeis} limites={TIM_PAPEIS} disabled={!isHost} onMudar={papeis => mudar({ papeis })} rotulo="papel" rotuloPlural="papéis" />
      </div>
      <div className="row-label"><span>Tempo pra montar</span>
        <Segmented id="onTimTempo" ariaLabel="Tempo pra montar" value={t.tempo} disabled={!isHost} options={TIM_TEMPOS.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempo => mudar({ tempo })} />
      </div>
      <Switch id="onTimSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado de cada duelo mostra só a contagem, sem quem votou em quem.
      </Switch>
      <Switch id="onTimRoleta" title="Roleta nos duelos" checked={c.roulette} disabled={!isHost} onChange={on => set({ roulette: on })}>
        O host pode girar a roleta num duelo em vez de esperar os votos. Empate sempre vai pra roleta, ligado ou não.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Cada um monta, em segredo, um time com um personagem por papel (o mesmo não ocupa dois papéis) e dá um nome pro time.
        Quem não completar a tempo tem os papéis vazios completados num sorteio, marcados no time. Depois os times se enfrentam
        no mata-mata, sem dizer de quem é cada um: todo mundo vota em cada duelo, inclusive no próprio time. Cada duelo vencido
        vale {CHAVE_PONTOS.duelo} ponto e o campeão ganha mais {CHAVE_PONTOS.campea}. Os donos aparecem no fim.
      </p>
    </div>
  );
}

// ---------- partida ----------

export function TimesPlay({ v }: { v: RoomView }) {
  const g = v.game as TimesView;
  // a roleta do duelo anima igual em todos os aparelhos; até ela parar, nem o duelo nem a chave dizem quem venceu
  const anim = useSpinAnim(g.duelo?.resultado?.giro ?? null, v.code);
  const girando = !!g.duelo?.resultado && !anim.done;
  const etapa = g.passo === 'montar' ? 'Monte o seu time' : g.passo === 'duelo' ? (g.duelo?.titulo ?? 'Duelos') : 'Resultado';
  return (
    <div className="stack" id="onTim" data-passo={g.passo}>
      <p className="draft-round" id="onTimEtapa">{etapa}</p>
      {g.passo === 'montar' && <Montar key={g.jogo} v={v} g={g} />}
      {g.passo === 'duelo' && g.duelo && <DueloFichas v={v} d={g.duelo} rotulos={g.papeis} anim={anim} textos={TEXTOS} final={ehFinal(g.chave)} />}
      {g.passo === 'fim' && <FimFichas campeao={g.campeao} galeria={g.galeria ?? []} rotulos={g.papeis} textos={TEXTOS} />}
      {g.passo !== 'montar' && g.semTime.length > 0 && (
        <p className="mute" id="onTimSemTime" style={{ margin: 0 }}>Fora da chave (não escolheram ninguém): {g.semTime.join(', ')}.</p>
      )}
      {g.passo !== 'montar' && g.chave.length > 0 && <ChaveFichas chave={g.chave} atual={g.atual} girando={girando} titulo="Chave dos times" />}
      {g.passo === 'duelo' && g.meu && (
        <details className="panel" id="onTimMeuDuelo">
          <summary><b>Seu time</b> <span className="mute">({g.meu.nome || g.meu.padrao})</span></summary>
          <ul className="tim-meu-lista">
            {g.papeis.map((p, i) => <li key={i}><b>{p}:</b> {g.meu!.slots[i]?.name ?? '—'}</li>)}
          </ul>
        </details>
      )}
      {g.passo === 'fim' && <PlacarFichas placar={g.placar} me={v.me} nota={v.me === v.hostId ? 'Volte ao lobby pra jogar de novo.' : undefined} />}
    </div>
  );
}

/** Contagem do tempo pra montar (a partir da última visão que chegou do host). */
function Relogio({ g }: { g: TimesView }) {
  const agora = useAgora();
  const resta = Math.max(0, g.restante - Math.max(0, agora - online.recebido));
  const seg = Math.ceil(resta / 1000);
  return <span className={'tim-seg' + (seg <= 15 ? ' pouco' : '')} id="onTimTempoResta">{Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</span>;
}

/** A fase de montar: o meu time (papéis com as cartas), o nome, confirmar; quem entrou no meio só acompanha. */
function Montar({ v, g }: { v: RoomView; g: TimesView }) {
  const isHost = v.me === v.hostId;
  const pronto = g.prontos.includes(v.me);
  // a janela abre sozinha no primeiro papel vazio; quem volta (recarregou a página) já confirmado cai direto na espera
  const [aberta, setAberta] = useState<number | null>(() => (g.meu && !pronto ? Math.max(0, g.meu.slots.findIndex(e => !e)) : null));
  const fechar = useCallback(() => setAberta(null), []);
  // "Dar nome ao time" na janela: fecha a janela e leva o cursor pro nome (o Confirmar fica logo abaixo)
  const nomeRef = useRef<HTMLInputElement>(null);
  const [nomear, setNomear] = useState(0);
  const irProNome = useCallback(() => { setAberta(null); setNomear(x => x + 1); }, []);
  useEffect(() => {
    const el = nomeRef.current;
    if (!nomear || !el) return;
    el.scrollIntoView({ block: 'center' });
    el.focus();
    el.select();
  }, [nomear]);
  const faltam = v.players.filter(p => g.jogam.includes(p.id) && !g.prontos.includes(p.id));
  const status = (
    <p className="mute" style={{ margin: 0 }} role="status" id="onTimFaltam">
      {g.prontos.length} de {g.jogam.length} prontos.{faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}
      {g.tempo > 0 && <> <Relogio g={g} /></>}
    </p>
  );
  const encerrar = isHost && (
    <button type="button" className="btn" id="onTimEncerrar" title="Os duelos começam; quem não completou o time ganha os papéis vazios num sorteio" onClick={host.skip}>
      Encerrar e ir pros duelos
    </button>
  );
  if (!g.meu) {
    return (
      <div className="panel stack" id="onTimMontar">
        <h2 style={{ margin: 0 }}>Os times estão sendo montados</h2>
        <p style={{ margin: 0 }} id="onTimPlateia">Você entrou no meio: não monta time nesta partida, mas vota nos duelos.</p>
        {status}
        {encerrar && <div className="bar host-ctl">{encerrar}</div>}
      </div>
    );
  }
  const meu = g.meu;
  const n = meu.slots.filter(Boolean).length;
  const completo = n === g.papeis.length;
  const primeiroVazio = Math.max(0, meu.slots.findIndex(e => !e));
  return (
    <div className="stack" id="onTimMontar">
      <div className="panel stack">
        <h2 style={{ margin: 0 }} id="onTimTitulo">{pronto ? 'Time confirmado!' : completo ? 'Time completo! Dê um nome e confirme' : 'Monte seu time dos sonhos'}</h2>
        {status}
        <NomeTime g={g} pronto={pronto} inputRef={nomeRef} />
        <ol className={'fx-itens tim-meu' + (g.papeis.some(p => p.length > 13) ? ' longos' : '')} id="onTimMeu">
          {g.papeis.map((p, i) => {
            const e = meu.slots[i] ?? null;
            return (
              <li key={i} className="fx-item" data-papel={i}>
                <span className="fx-rotulo">{p}</span>
                {e
                  ? <Card it={e} index={i} isStatic={pronto} hideKey onClick={pronto ? undefined : () => setAberta(i)} />
                  : <button type="button" className="fx-vazio tim-vazio" disabled={pronto} onClick={() => setAberta(i)}>+ Escolher</button>}
                {e && !pronto && (
                  <button type="button" className="btn mini tim-tirar" aria-label={`Tirar ${e.name} de ${p}`} onClick={() => player.timEscolher(g.jogo, i, '', '')}>✕ tirar</button>
                )}
              </li>
            );
          })}
        </ol>
        <div className="bar" style={{ margin: 0 }}>
          {pronto
            ? <button type="button" className="btn" id="onTimMudar" onClick={() => player.timPronto(g.jogo, false)}>Mudar meu time</button>
            : <>
                <button type="button" className={'btn' + (completo ? '' : ' main')} id="onTimAbrir" onClick={() => setAberta(primeiroVazio)}>{n ? 'Continuar escolhendo' : 'Escolher os personagens'}</button>
                <button type="button" className={'btn' + (completo ? ' main' : '')} id="onTimConfirmar" disabled={!completo} onClick={() => player.timPronto(g.jogo, true)}>
                  Confirmar time ({n} de {g.papeis.length})
                </button>
              </>}
          {encerrar}
        </div>
      </div>
      {aberta !== null && <JanelaTime g={g} pronto={pronto} papelInicial={aberta} onFechar={fechar} onNomear={irProNome} />}
    </div>
  );
}

/**
 * O nome do time: vale ao sair do campo, com Enter ou no botão; vazio volta pro padrão (sorteado, sem o dono). O dado
 * gera um nome novo a cada clique (às vezes com um personagem do time) e já vale.
 */
function NomeTime({ g, pronto, inputRef }: { g: TimesView; pronto: boolean; inputRef: RefObject<HTMLInputElement | null> }) {
  const meu = g.meu!;
  const [txt, setTxt] = useState(meu.nome);
  const limpo = limparNomeTime(txt);
  const mudou = limpo !== meu.nome;
  const salvar = () => { if (mudou) player.timNome(g.jogo, txt); };
  const gerar = () => {
    const personagens = meu.slots.filter((x): x is Entry => !!x).map(x => x.name);
    const n = gerarNomeTime(personagens, Math.random, { max: MAX_NOME_TIME, evitar: limpo || meu.nome || meu.padrao });
    setTxt(n);
    player.timNome(g.jogo, n);
  };
  return (
    <form className="tim-nome" onSubmit={e => { e.preventDefault(); salvar(); }}>
      <label htmlFor="onTimNome">Nome do time</label>
      <div className="tim-nome-campo">
        <input ref={inputRef} type="text" id="onTimNome" value={txt} maxLength={MAX_NOME_TIME} autoComplete="off" placeholder={meu.padrao} disabled={pronto}
          onChange={e => setTxt(e.target.value)} onBlur={salvar} />
        <button type="button" className="btn" id="onTimGerar" disabled={pronto} title="Gera um nome novo (às vezes com um personagem do time)" onClick={gerar}>🎲 Gerar nome</button>
        <button type="submit" className="btn" id="onTimNomeOk" disabled={pronto || !mudou}>{limpo ? 'Usar este nome' : 'Usar o padrão'}</button>
      </div>
      <small className="mute">Valendo: <b id="onTimNomeValendo">{meu.nome || meu.padrao}</b>. Nos duelos ninguém sabe de quem é cada time: os donos aparecem no fim.</small>
    </form>
  );
}

/**
 * A janela de escolha: o papel da vez no título, uma aba por franquia, a grade com busca e filtros, e embaixo os papéis
 * (clicar troca o papel da vez). Escolher preenche o papel e pula pro próximo vazio; o personagem que já está em outro
 * papel aparece marcado com o papel e, escolhido aqui, troca de lugar com o daqui.
 */
function JanelaTime({ g, pronto, papelInicial, onFechar, onNomear }: {
  g: TimesView; pronto: boolean; papelInicial: number; onFechar: () => void;
  /** time completo: fecha a janela e vai pro nome (confirmar é lá, pra ninguém pular o nome) */
  onNomear: () => void;
}) {
  useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const meu = g.meu!;
  const [papel, setPapel] = useState(papelInicial);
  // começa na franquia do personagem do papel (se tiver)
  const [fr, setFr] = useState(() => meu.slots[papelInicial]?.fr && g.frs.includes(meu.slots[papelInicial]!.fr) ? meu.slots[papelInicial]!.fr : g.frs[0]!);
  const [filtros, setFiltros] = useState<Record<string, FiltroGrade>>({});
  const filtrosDaSala = useOnline().view?.cfg.times?.filtros;
  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    // no computador já dá pra digitar; no celular o teclado taparia a grade
    if (matchMedia('(hover:hover)').matches) d.querySelector<HTMLElement>('#onTimBusca')?.focus();
  }, []);
  // o host aceitou o "Confirmar": fecha
  const eraPronto = useRef(pronto);
  useEffect(() => {
    if (pronto && !eraPronto.current) onFechar();
    eraPronto.current = pronto;
  }, [pronto, onFechar]);

  const slots = meu.slots;
  const atual = slots[papel] ?? null;
  const marcados = useMemo(() => new Set(atual && atual.fr === fr ? [atual.name] : []), [atual, fr]);
  const ocupados = useMemo(() => new Map(slots.flatMap((e, i) => (e && e.fr === fr && i !== papel ? [[e.name, g.papeis[i] ?? '']] as [string, string][] : []))), [slots, fr, papel, g.papeis]);
  // o clique usa o papel e o time de agora sem recriar a função (as cartas da grade não redesenham à toa)
  const agora = useRef({ papel, slots });
  useEffect(() => { agora.current = { papel, slots }; }, [papel, slots]);
  const { jogo } = g;
  const escolher = useCallback((nome: string, on: boolean) => {
    const { papel: i, slots: s } = agora.current;
    if (!on) {
      player.timEscolher(jogo, i, '', '');
      return;
    }
    player.timEscolher(jogo, i, fr, nome);
    // como fica o time: quem já estava em outro papel troca de lugar com o daqui
    const novo = [...s];
    const j = novo.findIndex(e => !!e && e.fr === fr && e.name === nome);
    if (j >= 0) novo[j] = novo[i] ?? null;
    novo[i] = { name: nome, img: '', fr } satisfies Entry;
    const prox = novo.map((_, k) => (i + 1 + k) % novo.length).find(k => !novo[k]);
    if (prox !== undefined) setPapel(prox);
  }, [jogo, fr]);

  const n = slots.filter(Boolean).length;
  const completo = n === g.papeis.length;
  const naFr = (k: string) => slots.filter(e => e?.fr === k).length;
  const recusa = g.recusa?.fr === fr ? `${g.recusa.nome} não está na lista do host. Escolha outro.` : '';
  const irPara = (k: string) => {
    setFr(k);
    ref.current?.querySelector<HTMLElement>(`[data-aba="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  return (
    <dialog ref={ref} className="gal-janela tim-janela" id="onTimJanela" aria-labelledby="onTimJanelaT" style={cor(fr)} onClose={onFechar}>
      <header className="gal-topo">
        <h2 id="onTimJanelaT">Escolha: <span className="tim-papel-vez" id="onTimPapelVez">{g.papeis[papel]}</span></h2>
        <button type="button" className="btn mini" id="onTimFechar" aria-label="Fechar" onClick={onFechar}>✕</button>
      </header>
      <div className="gal-abas" role="tablist" aria-label="Franquia">
        {g.frs.map(k => (
          <button key={k} type="button" role="tab" data-aba={k} aria-selected={k === fr} className={'gal-aba' + (k === fr ? ' on' : '')} style={cor(k)} onClick={() => irPara(k)}>
            <span className="dot" aria-hidden="true" />{label(k)}{naFr(k) > 0 && <span className="n">{naFr(k)} no time</span>}
          </button>
        ))}
      </div>
      <Grade key={fr} pre="onTim" fr={fr} f={filtros[fr] ?? gradeVazia()} onFiltro={f => setFiltros(x => ({ ...x, [fr]: f }))}
        filtrosDaSala={filtrosDaSala} marcados={marcados} ocupados={ocupados} onEscolher={escolher} aviso={recusa} soMeusTexto="Só os do meu time" />
      <footer className="gal-pe tim-pe">
        <div className="tim-papeis" role="tablist" aria-label="Papéis do time" id="onTimChips">
          {g.papeis.map((p, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === papel} data-papel={i}
              className={'tim-chip' + (i === papel ? ' on' : '') + (slots[i] ? ' cheio' : '')} style={slots[i] ? cor(slots[i]!.fr) : undefined} onClick={() => setPapel(i)}>
              <span className="r">{p}</span><span className="nm">{slots[i]?.name ?? '—'}</span>
            </button>
          ))}
        </div>
        <div className="gal-acoes">
          <button type="button" className="btn" id="onTimVer" onClick={onFechar}>Ver meu time</button>
          <button type="button" className={'btn' + (completo ? ' main' : '')} id="onTimJanelaNome" disabled={!completo} onClick={onNomear}>
            {completo ? 'Dar nome ao time →' : `Dar nome ao time (${n} de ${g.papeis.length})`}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
