// Aba Paleta: a imagem de um personagem aparece por alguns segundos; depois a figura fica sem cor, dividida nas partes
// das cores principais, e a pessoa pinta cada parte de memória (a figura muda junto). Cada parte ganha de 0 a 10 pelo
// quanto chegou perto da cor real. Lógica em src/paleta/.
import { useEffect, useState, type CSSProperties } from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';
import './paleta.css';
import { app, frColor, label, useApp } from '../../state/app';
import { FranchiseToggle, Segmented } from '../../components/Controls';
import { CORES, OLHAR, RODADAS, media, rodadaAtual, temProxima, total, type Rodada } from '../../paleta/partida';
import { dica, fmtNota } from '../../paleta/nota';
import { chaveRecorde, type Recorde } from '../../paleta/placar';
import { motivoFora, recolorivel } from '../../paleta/fonte';
import {
  comecar, confirmar, escolherCasa, esconder, franquiasProntas, marcarFranquia, mudarConfig, mudarCor, sair, salvoAtual, seguir,
  usePaleta, type EstadoPaleta,
} from '../../paleta/jogo';
import { Recolorida } from './Recolorida';


const pct = (w: number) => `${Math.max(1, Math.round(w * 100))}%`;
const dataBR = (d: string) => d.split('-').reverse().join('/');
const corTxt = (n: number) => `${n} ${n === 1 ? 'cor' : 'cores'}`;

/** Uma frase pra nota da rodada. */
function frase(n: number): string {
  if (n >= 9) return 'Memória de pintor!';
  if (n >= 7.5) return 'Muito perto.';
  if (n >= 5) return 'Chegou perto.';
  if (n >= 2.5) return 'Lembrou de parte.';
  return 'Passou longe.';
}

export function Paleta() {
  return <section id="paleta" hidden={app.mode !== 'paleta'}>{app.mode === 'paleta' && <Conteudo />}</section>;
}

function Conteudo() {
  useApp();
  const e = usePaleta();
  if (!e.partida) return <Configuracao e={e} />;
  if (e.partida.fim) return <Final e={e} />;
  return <Jogo e={e} />;
}

/** "JoJo, Yu-Gi-Oh! (motivo); LoL (outro motivo)": as franquias de fora juntas pelo motivo. */
function porMotivo(fora: readonly string[]): string {
  const grupos = new Map<string, string[]>();
  for (const k of fora) grupos.set(motivoFora(k), [...(grupos.get(motivoFora(k)) ?? []), label(k)]);
  return [...grupos].map(([motivo, nomes]) => `${nomes.join(', ')} (${motivo})`).join('; ');
}

function Configuracao({ e }: { e: EstadoPaleta }) {
  const c = e.cfg;
  const carregando = app.avail.filter(k => c.frs.includes(k) && recolorivel(k) && app.st[k] === 'carregando');
  const prontas = franquiasProntas(c);
  const fora = app.avail.filter(k => !recolorivel(k));
  return (
    <div className="panel stack pal-config" id="palConfig">
      <div>
        <h2>Paleta</h2>
        <p className="mute pal-txt">
          A imagem de um personagem aparece por alguns segundos. Depois, a figura fica sem cor, dividida nas partes das cores
          principais, e você pinta cada parte de memória. Cada parte ganha de 0 a 10 pelo quanto chegou perto da cor real; a nota
          da rodada é a média.
        </p>
      </div>
      <div className="fr-toggles" id="palFr" aria-label="Franquias do sorteio">
        {app.avail.map(k => recolorivel(k)
          ? <FranchiseToggle key={k} k={k} id={'pal_' + k} checked={c.frs.includes(k)} onChange={on => marcarFranquia(k, on)} />
          : <FranchiseToggle key={k} k={k} id={'pal_' + k} checked={false} disabled title={motivoFora(k)} onChange={() => {}} />)}
      </div>
      {fora.length > 0 && <p className="mute pal-txt" id="palFora">Fora da Paleta: {porMotivo(fora)}.</p>}
      <div className="pal-opcoes">
        <div className="pal-op"><span>Rodadas</span><Segmented id="palRodadas" ariaLabel="Rodadas" value={c.rodadas} options={RODADAS.map(n => ({ value: n, label: n }))} onChange={rodadas => mudarConfig({ rodadas })} /></div>
        <div className="pal-op"><span>Cores</span><Segmented id="palCores" ariaLabel="Cores da paleta" value={c.cores} options={CORES.map(n => ({ value: n, label: n }))} onChange={cores => mudarConfig({ cores })} /></div>
        <div className="pal-op"><span>Tempo pra olhar</span><Segmented id="palOlhar" ariaLabel="Segundos pra olhar" value={c.olhar} options={OLHAR.map(n => ({ value: n, label: `${n} s` }))} onChange={olhar => mudarConfig({ olhar })} /></div>
      </div>
      {carregando.length > 0 && <p className="mute pal-txt" id="palCarregando">Ainda carregando: {carregando.map(label).join(', ')}.</p>}
      {e.erro && <p className="note bad" id="palErro" role="status">{e.erro}</p>}
      <div className="pal-acoes">
        <button className="btn main big" id="palComecar" disabled={e.preparando || !prontas.length} onClick={comecar}>
          {e.preparando ? 'Sorteando…' : 'Começar'}
        </button>
        {!prontas.length && !carregando.length && <span className="mute">Marque pelo menos uma franquia.</span>}
      </div>
      <Recordes cores={c.cores} olhar={c.olhar} />
    </div>
  );
}

/** Recorde da dificuldade escolhida e os das outras. */
function Recordes({ cores, olhar }: { cores: number; olhar: number }) {
  const s = salvoAtual();
  const atual = s.recordes[chaveRecorde(cores, olhar)];
  const outros = Object.entries(s.recordes).filter(([k]) => k !== chaveRecorde(cores, olhar)).sort(([a], [b]) => (a < b ? -1 : 1));
  return (
    <div className="pal-recordes" id="palRecordes">
      <p><b>Recorde com {corTxt(cores)} e {olhar} s:</b> {atual ? <RecordeTxt r={atual} /> : <span className="mute">nenhum ainda</span>}</p>
      {outros.length > 0 && (
        <p className="mute">
          Outros: {outros.map(([k, r], i) => {
            const [, c, t] = /^(\d)c-(\d)s$/.exec(k) ?? [];
            return <span key={k}>{i > 0 && ' · '}{c} cores, {t} s: {fmtNota(r.media)}</span>;
          })}
        </p>
      )}
      {s.partidas > 0 && <p className="mute">{s.partidas} {s.partidas === 1 ? 'partida jogada' : 'partidas jogadas'}</p>}
    </div>
  );
}
const RecordeTxt = ({ r }: { r: Recorde }) => <>{fmtNota(r.media)} por rodada <span className="mute">({r.rodadas} rodadas, {dataBR(r.data)})</span></>;

function Jogo({ e }: { e: EstadoPaleta }) {
  const p = e.partida!;
  const r = rodadaAtual(p);
  return (
    <div className="stack" id="palJogo" data-fase={p.fase}>
      <div className="pal-cab">
        <h2 id="palRodada">Rodada {p.rodadas.length} de {p.cfg.rodadas}</h2>
        <span className="mute" id="palPlacar">{fmtNota(total(p))} {total(p) === 1 ? 'ponto' : 'pontos'}</span>
        <span className="grow" />
        <button className="btn" id="palSair" onClick={sair}>Abandonar</button>
      </div>
      {p.fase === 'olhando' && <Olhando r={r} e={e} />}
      {p.fase === 'montando' && <Montando r={r} e={e} />}
      {p.fase === 'resultado' && <Resultado r={r} e={e} />}
    </div>
  );
}

function Nome({ r }: { r: Rodada }) {
  return (
    <p className="pal-nome" id="palNome">
      <b>{r.alvo.name}</b> <span className="fr" style={{ '--c': frColor(r.alvo.fr) } as CSSProperties}>{label(r.alvo.fr)}</span>
    </p>
  );
}

function Imagem({ r, cls }: { r: Rodada; cls?: string }) {
  return (
    <div className={'pal-img' + (cls ? ' ' + cls : '')} style={{ '--c': frColor(r.alvo.fr) } as CSSProperties} data-fr={r.alvo.fr}>
      <img src={r.img} alt={r.alvo.name} crossOrigin="anonymous" draggable={false} />
    </div>
  );
}

/** Segundos que faltam (atualiza a cada décimo). */
function useRestante(fim: number): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 100);
    return () => clearInterval(t);
  }, [fim]);
  return Math.max(0, fim - agora);
}

function Olhando({ r, e }: { r: Rodada; e: EstadoPaleta }) {
  const seg = e.partida!.cfg.olhar;
  const resta = useRestante(e.fimOlhar);
  return (
    <div className="panel pal-olhar" id="palOlhando">
      <Nome r={r} />
      <Imagem r={r} />
      <div className="pal-tempo" role="timer" aria-label={`${Math.ceil(resta / 1000)} segundos`}>
        <div className="pal-barra"><span key={e.fimOlhar} style={{ animationDuration: `${seg}s` }} /></div>
        <b id="palSegundos">{Math.ceil(resta / 1000)} s</b>
      </div>
      <p className="mute pal-txt">Guarde as {corTxt(r.real.length)} principais: a figura vai ficar sem cor pra você pintar.</p>
      <div className="pal-acoes"><button className="btn" id="palDecorei" onClick={esconder}>Já decorei</button></div>
    </div>
  );
}

function Montando({ r, e }: { r: Rodada; e: EstadoPaleta }) {
  const cor = e.chute[e.sel] ?? e.ultima;
  const faltam = e.chute.flatMap((c, i) => (c === null ? [i + 1] : []));
  return (
    <div className="panel pal-montar" id="palMontar">
      <Nome r={r} />
      <p className="mute pal-txt">
        Pinte as {corTxt(r.real.length)} principais: cada casa é uma parte da figura. Toque numa casa (ou na parte, na figura) e
        escolha a cor; a figura muda junto.
      </p>
      <div className="pal-montar-corpo">
        <div className="pal-img pal-figura" style={{ '--c': frColor(r.alvo.fr) } as CSSProperties} data-fr={r.alvo.fr}>
          <Recolorida id="palRecolorida" mapa={r.mapa} cores={e.chute} sel={e.sel} onEscolher={escolherCasa}
            rotulo={`${r.alvo.name} com as suas cores; toque numa parte pra escolher a casa dela`} />
        </div>
        <div className="pal-pintura">
          <div className="pal-casas" id="palCasas" role="group" aria-label="Suas cores, uma por parte da figura">
            {e.chute.map((c, i) => (
              <button key={i} type="button" aria-pressed={e.sel === i} aria-label={`Parte ${i + 1}: ${c ?? 'sem cor'}`} data-cor={c ?? ''}
                className={'pal-casa' + (e.sel === i ? ' on' : '') + (c ? '' : ' vazia')} style={c ? ({ '--a': c } as CSSProperties) : undefined}
                onClick={() => escolherCasa(i)}>
                <span className="n" aria-hidden="true">{i + 1}</span>
              </button>
            ))}
          </div>
          <div className="pal-seletor">
            <HexColorPicker color={cor} onChange={c => mudarCor(c)} />
            <div className="pal-hex">
              <span className="pal-hex-amostra" style={{ background: cor }} aria-hidden="true" />
              <span className="mute">Parte {e.sel + 1}</span>
              <HexColorInput id="palHex" color={cor} onChange={c => mudarCor(c)} prefixed aria-label={`Cor da parte ${e.sel + 1} em hexadecimal`} />
            </div>
          </div>
          <div className="pal-acoes">
            <button className="btn main big" id="palConfirmar" disabled={faltam.length > 0} onClick={confirmar}>Confirmar paleta</button>
            {faltam.length > 0 && <span className="mute" id="palFaltam">Falta pintar {faltam.length === 1 ? 'a casa' : 'as casas'} {lista(faltam)}.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
/** "1", "1 e 2", "1, 2 e 3" */
const lista = (ns: number[]) => (ns.length < 2 ? String(ns[0] ?? '') : `${ns.slice(0, -1).join(', ')} e ${ns[ns.length - 1]}`);

function Resultado({ r, e }: { r: Rodada; e: EstadoPaleta }) {
  const p = e.partida!;
  const nota = r.nota ?? 0;
  const ultima = !temProxima(p);
  return (
    <div className="panel stack pal-resultado" id="palResultado">
      <div className="pal-res-topo">
        <div className="pal-res-imgs" id="palVersoes">
          <figure className="pal-fig" id="palOriginal">
            <Imagem r={r} cls="media" />
            <figcaption className="mute">Original</figcaption>
          </figure>
          <figure className="pal-fig" id="palSua">
            <div className="pal-img media" style={{ '--c': frColor(r.alvo.fr) } as CSSProperties} data-fr={r.alvo.fr}>
              <Recolorida id="palSuaVersao" mapa={r.mapa} cores={r.chute ?? []} rotulo={`${r.alvo.name} com as suas cores`} />
            </div>
            <figcaption className="mute">Com as suas cores</figcaption>
          </figure>
        </div>
        <div className="pal-res-nota">
          <Nome r={r} />
          <p className="pal-nota" id="palNota"><b>{fmtNota(nota)}</b><small> de 10</small></p>
          <p className="mute" id="palFrase">{frase(nota)}</p>
        </div>
      </div>
      <ol className="pal-pares" id="palPares" aria-label="Cor real e a sua, parte a parte">
        {(r.pares ?? []).map((par, i) => {
          const real = r.real[i]!, sua = r.chute?.[i] ?? '#000000';
          return (
            <li key={i} data-real={real.hex} data-sua={sua} data-nota={fmtNota(par.nota)}>
              <div className="pal-par" aria-hidden="true">
                <span style={{ background: real.hex }} />
                <span style={{ background: sua }} />
              </div>
              <div className="pal-par-txt">
                <span><b>Parte {i + 1}</b> <span className="mute">· {pct(real.w)} da figura</span></span>
                <span><b>Real</b> <code>{real.hex}</code> · <b>Sua</b> <code>{sua}</code></span>
                <span className="mute pal-dica">{dica(real.hex, sua)}</span>
              </div>
              <b className="pal-par-nota">{fmtNota(par.nota)}</b>
            </li>
          );
        })}
      </ol>
      {e.erro && <p className="note bad" id="palErro" role="status">{e.erro}</p>}
      <div className="pal-acoes">
        <button className="btn main big" id="palSeguir" autoFocus disabled={e.preparando} onClick={seguir}>
          {e.preparando ? 'Sorteando…' : ultima ? 'Ver o resultado' : 'Próxima rodada'}
        </button>
      </div>
    </div>
  );
}

/** Mini paleta (cores lado a lado, largura pela área). */
function Mini({ cores, titulo }: { cores: { hex: string; w?: number }[]; titulo: string }) {
  return (
    <span className="pal-mini" title={titulo} role="img" aria-label={`${titulo}: ${cores.map(c => c.hex).join(', ')}`}>
      {cores.map((c, i) => <span key={i} style={{ background: c.hex, flexGrow: c.w ?? 1 }} />)}
    </span>
  );
}

function Final({ e }: { e: EstadoPaleta }) {
  const p = e.partida!;
  const rec = salvoAtual().recordes[chaveRecorde(p.cfg.cores, p.cfg.olhar)];
  return (
    <div className="panel stack pal-final" id="palFinal">
      <h2>Fim da partida</h2>
      <p className="pal-total" id="palTotal">
        <b>{fmtNota(total(p))}</b> de {p.rodadas.length * 10} <span className="mute">· média de {fmtNota(media(p))} por rodada</span>
      </p>
      {e.fim?.recorde
        ? <p className="pal-recorde" id="palRecorde">Novo recorde com {corTxt(p.cfg.cores)} e {p.cfg.olhar} s!{e.fim.anterior && <span className="mute"> O anterior era {fmtNota(e.fim.anterior.media)}.</span>}</p>
        : rec && <p id="palRecorde">Recorde com {corTxt(p.cfg.cores)} e {p.cfg.olhar} s: <RecordeTxt r={rec} /></p>}
      <p className="mute pal-txt">Em cada rodada, a paleta real em cima e a sua embaixo, parte com parte.</p>
      <ol className="pal-lista" id="palLista">
        {p.rodadas.map((r, i) => (
          <li key={i} data-nome={r.alvo.name}>
            <span className="pal-th" style={{ '--c': frColor(r.alvo.fr) } as CSSProperties}>
              <img src={r.img} alt="" crossOrigin="anonymous" loading="lazy" />
            </span>
            <span className="pal-lista-nome"><b>{r.alvo.name}</b><small className="mute">{label(r.alvo.fr)}</small></span>
            <span className="pal-lista-cores">
              <Mini cores={r.real} titulo="Paleta real" />
              <Mini cores={r.real.map((c, j) => ({ hex: r.chute?.[j] ?? '#000000', w: c.w }))} titulo="A sua" />
            </span>
            <b className="pal-lista-nota">{fmtNota(r.nota ?? 0)}</b>
          </li>
        ))}
      </ol>
      {e.erro && <p className="note bad" id="palErro" role="status">{e.erro}</p>}
      <div className="pal-acoes">
        <button className="btn main big" id="palDeNovo" autoFocus disabled={e.preparando} onClick={comecar}>{e.preparando ? 'Sorteando…' : 'Jogar de novo'}</button>
        <button className="btn big" id="palMudar" onClick={sair}>Mudar configuração</button>
      </div>
    </div>
  );
}
