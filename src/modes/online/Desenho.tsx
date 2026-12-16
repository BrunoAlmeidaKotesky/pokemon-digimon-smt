import { useEffect, useRef, useState } from 'react';
import type { DesenhoView, OnlineConfig, RoomView, TipoDesenho } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import { DES_BONUS, DES_MIN_JOGADORES, DES_OLHAR, DES_RODADAS, DES_TEMPOS, DES_TIPOS, MAX_CHAT, desPartidas, desSettings, limparChat, rotuloTipo } from '../../online/desenho';
import { arte, esquecerArtes, useArtes } from '../../online/artes';
import { frColor, label } from '../../state/app';
import { resolveImg } from '../../customs/store';
import { FranchiseToggle, Segmented, Stepper, Switch } from '../../components/Controls';
import { Card } from '../../components/Card';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { useAgora } from '../adivinha/relogio';
import { useSpinAnim } from './useSpinAnim';
import { AoVivoPlay } from './AoVivo';
import { TelefonePlay } from './Telefone';
import { PartesPlay } from './Partes';
import { Referencia } from './Referencia';
import { AvisoEnvio, BotaoEnvio } from './Envio';
import { Troca } from './Troca';
import { TROCAS_MAX } from '../../online/trocas';
import { ehChaveTel, PARTIDA_TEL, TEL_TEMPOS_TEXTO, telSettings } from '../../online/telefone';
import { avSettings } from '../../online/aovivo';
import { ptSettings } from '../../online/partes';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { comFiltros } from '../../filtros/listas';
import './desenho.css';

const rodadasTxt = (n: number) => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;
const pontosTxt = (n: number) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;
const votosTxt = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`;
const tempoTxt = (n: number) => (n > 0 ? `${n} s` : 'Sem limite');
const tiposTxt = (ts: readonly TipoDesenho[]) => ts.map(rotuloTipo).join(' + ');

/** Liga ou desliga um tipo, na ordem da tela; o último ligado não sai. */
function alternarTipo(lista: readonly TipoDesenho[], t: TipoDesenho): TipoDesenho[] {
  const novo = lista.includes(t) ? lista.filter(x => x !== t) : [...lista, t];
  return novo.length ? DES_TIPOS.map(x => x.id).filter(id => novo.includes(id)) : [...lista];
}

/** Lobby do Desenho: franquias, tipos (dá pra marcar vários), rodadas, tempo, tempo de olhar (Memória) e voto secreto. */
export function DesenhoConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const d = desSettings(c.desenho);
  const mudar = (p: Partial<OnlineConfig['desenho']>) => set({ desenho: { ...d, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onDesCfg">
        <div className="fr-toggles" id="onDesFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onDes_' + k} disabled={!isHost} checked={d.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || d.frs.includes(x)) : d.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <FiltroFranquias id="onDesFiltro" frs={d.frs} filtros={d.filtros} disabled={!isHost} onMudar={f => set({ desenho: comFiltros(d, f) })} />
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>De onde sai o personagem a desenhar. Com várias, cada partida sorteia uma. O filtro vale pra todos os tipos.</p>
      </div>
    );
  }
  return (
    <div className="stack" id="onDesRegras">
      <div className="des-tipos" id="onDesTipos" role="group" aria-label="Tipos">
        {DES_TIPOS.map(x => {
          const on = d.tipos.includes(x.id);
          const ultimo = on && d.tipos.length === 1;
          return (
            <button key={x.id} type="button" role="checkbox" aria-checked={on} data-tipo={x.id} className={'des-tipo' + (on ? ' on' : '')}
              disabled={!isHost || ultimo} title={isHost && ultimo ? 'Pelo menos um tipo fica ligado' : undefined}
              onClick={() => mudar({ tipos: alternarTipo(d.tipos, x.id) })}>
              <span className="ck" aria-hidden="true">{on ? '✓' : ''}</span>
              <b>{x.rotulo}</b>
              <small>{x.desc}</small>
            </button>
          );
        })}
      </div>
      <div className="row-label"><span>Rodadas</span>
        <Stepper id="onDesRodadas" ariaLabel="Rodadas" value={d.rodadas} min={DES_RODADAS.min} max={DES_RODADAS.max} disabled={!isHost} onChange={rodadas => mudar({ rodadas })} />
      </div>
      <div className="row-label"><span>Tempo pra desenhar</span>
        <Segmented id="onDesTempo" ariaLabel="Tempo pra desenhar" value={d.tempo} disabled={!isHost} options={DES_TEMPOS.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempo => mudar({ tempo })} />
      </div>
      {d.tipos.includes('aovivo') && (
        <Switch id="onAvDicas" title="Ao vivo: dicas" checked={avSettings(c.aovivo).dicas} disabled={!isHost} onChange={on => set({ aovivo: { ...avSettings(c.aovivo), dicas: on } })}>
          Com o tempo passando, algumas letras do nome aparecem pra quem chuta.
        </Switch>
      )}
      {d.tipos.includes('telefone') && (
        <div className="row-label"><span>Telefone: tempo pra escrever</span>
          {/* com o Desenho sem limite, o Telefone também fica sem limite pra escrever */}
          <Segmented id="onTelTempoTexto" ariaLabel="Tempo pra escrever" value={d.tempo > 0 ? telSettings(c.telefone).tempoTexto : 0} disabled={!isHost || d.tempo === 0}
            options={TEL_TEMPOS_TEXTO.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoTexto => set({ telefone: { ...telSettings(c.telefone), tempoTexto } })} />
          {d.tempo === 0 && <span className="mute" style={{ fontSize: 13 }} id="onTelTempoTextoNota">Sem limite, como o tempo de desenhar.</span>}
        </div>
      )}
      {d.tipos.includes('partes') && (
        <Switch id="onPtAoVivo" title="Monstro: ver os outros desenhando" checked={ptSettings(c.partes).aoVivo} disabled={!isHost} onChange={on => set({ partes: { ...ptSettings(c.partes), aoVivo: on } })}>
          Ligado, cada um vê as partes dos outros aparecendo ao vivo. Desligado, o monstro só aparece inteiro no fim.
        </Switch>
      )}
      {d.tipos.includes('memoria') && (
        <div className="row-label"><span>Memória: a imagem fica</span>
          <Segmented id="onDesOlhar" ariaLabel="Segundos que a imagem fica na tela" value={d.olhar} disabled={!isHost} options={DES_OLHAR.map(n => ({ value: n, label: `${n} s` }))} onChange={olhar => mudar({ olhar })} />
        </div>
      )}
      <Switch id="onDesSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado mostra só quantos votos cada desenho teve, sem quem votou em quem.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Todo mundo desenha o mesmo personagem; depois todos votam no melhor desenho, sem saber de quem é cada um (vale votar no seu).
        Empate vai pra roleta. Cada voto vale 1 ponto e o desenho vencedor ganha mais {DES_BONUS}. Com vários tipos, cada rodada passa por todos eles.
        Ao vivo, Telefone sem fio e Monstro em partes, quando marcados, são partidas com as regras deles (no Ao vivo, cada um desenha uma vez e
        os acertos valem pontos no mesmo placar). Personagem impossível de desenhar? Dá pra trocar até {TROCAS_MAX} vezes por partida: quem vê sozinho
        (o narrador, quem desenha no Ao vivo, cada um no começo do Telefone) troca na hora; no resto, troca quando mais da metade pede.
        Tem chat o tempo todo. Precisa de pelo menos {DES_MIN_JOGADORES} jogadores.
      </p>
    </div>
  );
}

/** Resumo do lobby: "Desenho · Tema + Memória · Pokémon · 2 rodadas (4 partidas) · 90 s pra desenhar · Pokémon: geração I". */
export function resumoDesenho(c: OnlineConfig): string {
  const d = desSettings(c.desenho);
  const frs = d.frs.length ? d.frs.map(label).join(' + ') : 'marque uma franquia';
  const partidas = d.tipos.length > 1 ? ` (${desPartidas(d)} partidas)` : '';
  return `Desenho · ${tiposTxt(d.tipos)} · ${frs} · ${rodadasTxt(d.rodadas)}${partidas} · ${d.tempo > 0 ? `${d.tempo} s pra desenhar` : 'sem limite de tempo'}${resumoDoFiltro(d.frs, d.filtros)}`;
}

/** Quanto falta (ms) no relógio do passo, contado a partir da última visão que chegou do host; null = sem relógio. */
function useResta(g: DesenhoView): number | null {
  const agora = useAgora();
  const tem = g.passo === 'olhar' || (g.passo === 'desenhar' && (g.tempo > 0 || g.encerrando));
  return tem ? Math.max(0, g.restante - Math.max(0, agora - online.recebido)) : null;
}

function Relogio({ ms, id }: { ms: number; id: string }) {
  const seg = Math.ceil(ms / 1000);
  return <span className={'des-seg' + (seg <= 10 ? ' pouco' : '')} id={id}>{seg} s</span>;
}

/** Partida: o que desenhar, o quadro, a votação, o resultado, o chat e o placar. */
export function DesenhoPlay({ v }: { v: RoomView }) {
  useArtes();
  const g = v.game as DesenhoView;
  const isHost = v.me === v.hostId;
  // empate: a roleta anima igual em todos os aparelhos; o vencedor só aparece quando ela para
  const anim = useSpinAnim(g.resultado?.giro ?? null, v.code);
  // Telefone: as imagens de uma partida dele só servem enquanto ela está na tela (a galeria do Desenho não tem desenho
  // dele); quando o Desenho segue, as dela saem deste aparelho
  const loteTel = g.passo === 'sub' && g.sub?.mode === 'telefone' ? (g.sub.lote ?? PARTIDA_TEL) : null;
  useEffect(() => {
    esquecerArtes((partida, chave) => !ehChaveTel(chave) || partida === loteTel);
  }, [loteTel]);
  const nome = (id: string | null) => (id ? v.players.find(p => p.id === id)?.name ?? '?' : '');
  // Ao vivo: a tela dele inteira (com o chat de chutes e o placar, que é o do Desenho)
  if (g.passo === 'sub' && g.sub?.mode === 'aovivo') {
    return (
      <div className="stack" id="onDes" data-passo={g.passo} data-partida={g.partida} data-tipo={g.tipo}>
        <p className="draft-round" id="onDesPartida">Partida {g.partida} de {g.partidas} · <span className="mute" id="onDesTipo">{rotuloTipo(g.tipo)}</span></p>
        <AoVivoPlay v={{ ...v, game: g.sub }} dentro={{ ultima: g.partida >= g.partidas }} />
      </div>
    );
  }
  return (
    <div className="stack" id="onDes" data-passo={g.passo} data-partida={g.partida} data-tipo={g.tipo}>
      <p className="draft-round" id="onDesPartida">
        {g.passo === 'fim' ? 'Placar final' : <>Partida {g.partida} de {g.partidas} · <span className="mute" id="onDesTipo">{rotuloTipo(g.tipo)}</span></>}
      </p>
      <div className="des-grade">
        <div className="stack des-principal">
          {g.passo === 'sub' && g.sub?.mode === 'telefone' && <TelefonePlay v={{ ...v, game: g.sub }} dentro={{ ultima: g.partida >= g.partidas }} />}
          {g.passo === 'sub' && g.sub?.mode === 'partes' && <PartesPlay v={{ ...v, game: g.sub }} dentro={{ ultima: g.partida >= g.partidas }} />}
          {g.passo === 'olhar' && <Olhar g={g} isHost={isHost} />}
          {/* trocou o personagem: quadro novo (limpo) */}
          {g.passo === 'desenhar' && <Desenhar key={`${g.partida}.${g.trocas ?? 0}`} g={g} isHost={isHost} narrador={g.narradorNome} />}
          {g.passo === 'votar' && <Votar g={g} isHost={isHost} />}
          {g.passo === 'resultado' && <Resultado g={g} anim={anim} isHost={isHost} host={nome(v.hostId)} />}
          {g.passo === 'fim' && <Fim g={g} isHost={isHost} />}
        </div>
        <Chat g={g} me={v.me} />
      </div>
      <Placar g={g} me={v.me} />
    </div>
  );
}

/** Tipos que correm como partida própria (Ao vivo, Telefone, Monstro): não têm desenho vencedor na galeria. */
const SUB_TIPOS: readonly TipoDesenho[] = ['aovivo', 'telefone', 'partes'];

/** Memória: a imagem por uns segundos (dá pra pedir outra, se parecer impossível de desenhar). */
function Olhar({ g, isHost }: { g: DesenhoView; isHost: boolean }) {
  const resta = useResta(g);
  return (
    <div className="panel stack des-olhar" id="onDesOlhar">
      <div className="des-pedido-box">
        <p className="des-pedido"><b>Memorize!</b> A imagem some em {resta !== null && <Relogio ms={resta} id="onDesTempoResta" />}</p>
        {g.troca && <Troca t={g.troca} id="onDesTroca" />}
      </div>
      {g.alvo && <Referencia><img className="des-alvo-grande" src={resolveImg(g.alvo.img)} alt="" draggable={false} /></Referencia>}
      {isHost && <div className="bar host-ctl"><button className="btn" id="onDesPular" onClick={host.skip}>Esconder agora</button></div>}
    </div>
  );
}

function Desenhar({ g, isHost, narrador }: { g: DesenhoView; isHost: boolean; narrador: string }) {
  const quadro = useRef<QuadroHandle>(null);
  const [vazio, setVazio] = useState(true);
  // mudou depois do último envio: no fim do tempo, manda de novo sozinho
  const sujo = useRef(true);
  // o mesmo pra tela: o botão fica "✓ Enviado" até mexer de novo; quantas vezes mandou (pro aviso)
  const [mexeu, setMexeu] = useState(true);
  const [envios, setEnvios] = useState(0);
  const auto = useRef(false);
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  const enviar = () => {
    const q = quadro.current;
    if (!q || q.vazio()) return;
    // exportar fecha o que estiver em andamento (o texto sendo digitado) e isso avisa onMudou: vem antes de marcar
    // "enviado", senão o botão volta na hora pra "Mandar a versão nova"
    const data = q.exportar();
    sujo.current = false;
    setMexeu(false);
    setEnvios(n => n + 1);
    // com a conta das trocas: desenho de um personagem que já foi trocado não vale
    player.desenho(g.partida, data, g.trocas);
  };
  // o tempo está acabando: manda o que tiver (quem não apertou "Enviar" não perde o desenho)
  useEffect(() => {
    if (resta === null || resta > 900 || auto.current || !g.desenho) return;
    auto.current = true;
    if (sujo.current || !g.enviei) enviar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta]);
  return (
    <div className="stack" id="onDesDesenhar">
      <div className="panel des-pedido-box">
        <Pedido g={g} narrador={narrador} />
        {g.troca && <Troca t={g.troca} id="onDesTroca" />}
        <span className="grow" />
        {g.encerrando && <span className="des-aviso">O host encerrou: mande o que fez!</span>}
        {resta !== null && <Relogio ms={resta} id="onDesTempoResta" />}
      </div>
      {g.desenho
        ? <>
            <Quadro id="onDesQuadro" ref={quadro} disabled={acabou} onMudou={() => { sujo.current = true; setMexeu(true); setVazio(!!quadro.current?.vazio()); }} />
            <div className="bar des-enviar">
              <BotaoEnvio id="onDesEnviar" enviado={g.enviei} mexeu={mexeu} disabled={vazio || acabou} onClick={enviar} rotulos={['Enviar desenho', 'Mandar a versão nova']} />
              <AvisoEnvio id="onDesEnviado" enviado={g.enviei} versao={envios} mexeu={mexeu} />
              <span className="mute" id="onDesStatus">Mandaram {g.enviados.length} de {g.desenhistas}.</span>
            </div>
          </>
        : <>
            {/* o narrador não desenha: o personagem fica grande no lugar do quadro, pra ele descrever bem */}
            {g.souNarrador && g.alvo && <Referencia legenda={g.alvo.name}><img className="des-alvo-grande" id="onDesNarrado" src={resolveImg(g.alvo.img)} alt="" draggable={false} /></Referencia>}
            {!g.souNarrador && <p className="note" id="onDesAssiste">Você entrou no meio desta partida: assista e jogue a partir da próxima.</p>}
            <p className="mute" id="onDesStatus" style={{ margin: 0 }}>Mandaram {g.enviados.length} de {g.desenhistas}.</p>
          </>}
      {isHost && (
        <div className="bar host-ctl">
          <button className="btn" id="onDesEncerrar" disabled={g.encerrando || (resta !== null && resta <= 0)} title="Todo mundo tem 3 segundos pra mandar o que fez" onClick={host.skip}>
            {g.encerrando ? 'Encerrando…' : 'Encerrar desenho'}
          </button>
        </div>
      )}
    </div>
  );
}

/** O que desenhar, por tipo (e o personagem pro narrador). */
function Pedido({ g, narrador }: { g: DesenhoView; narrador: string }) {
  if (g.tipo === 'tema' && g.tema) {
    return <p className="des-pedido" id="onDesPedido">Desenhe: <b>{g.tema.name}</b> <span className="des-fr" style={{ ['--c' as string]: frColor(g.tema.fr) }}>{label(g.tema.fr)}</span></p>;
  }
  if (g.tipo === 'narracao') {
    if (g.souNarrador && g.alvo) {
      return (
        <div className="des-narrador" id="onDesPedido">
          <p className="des-pedido">Você narra: <b>{g.alvo.name}</b> <span className="des-fr" style={{ ['--c' as string]: frColor(g.alvo.fr) }}>{label(g.alvo.fr)}</span><br />
            <span className="mute">Descreva no chat pros outros desenharem, sem dizer o nome (se escrever, ele some).</span></p>
        </div>
      );
    }
    return <p className="des-pedido" id="onDesPedido">Desenhe o que <b>{narrador || 'o narrador'}</b> descrever no chat.</p>;
  }
  return <p className="des-pedido" id="onDesPedido">Desenhe o que você viu!</p>;
}

/** Imagem de um desenho (chega à parte); enquanto não chega, um quadro vazio. */
function Arte({ partida, chave }: { partida: number; chave: string }) {
  const src = arte(partida, chave);
  return src ? <img src={src} alt="" draggable={false} /> : <span className="des-carregando">carregando…</span>;
}

function Votar({ g, isHost }: { g: DesenhoView; isHost: boolean }) {
  return (
    <div className="stack" id="onDesVotar">
      <div className="panel des-pedido-box">
        <p className="des-pedido">
          {g.tipo === 'tema' && g.tema ? <>Tema: <b>{g.tema.name}</b>. Vote em quem chegou mais perto.</> : g.tipo === 'memoria' ? 'Vote em quem chegou mais perto.' : 'Vote no desenho que mais parece com o que foi narrado.'}
        </p>
      </div>
      <div className="des-quadros" id="onDesQuadros">
        {/* o personagem, do mesmo tamanho dos desenhos, pra comparar */}
        {g.alvo && <div className="des-tile original" id="onDesOriginal">
          <Referencia legenda={g.tipo === 'tema' ? g.alvo.name : undefined}><img src={resolveImg(g.alvo.img)} alt="" /></Referencia><span className="autor">o original</span>
        </div>}
        {g.quadros.map(q => (
          <button key={q.chave} type="button" data-chave={q.chave} disabled={!g.possoVotar}
            className={'des-tile' + (g.meuVoto === q.chave ? ' mine' : '') + (q.meu ? ' meu' : '')} onClick={() => player.votoDesenho(g.partida, q.chave)}>
            <Arte partida={g.partida} chave={q.chave} />
            {q.meu && <span className="tag">seu desenho</span>}
            {g.meuVoto === q.chave && <span className="tag voto">seu voto</span>}
          </button>
        ))}
      </div>
      <p className="vote-info" id="onDesVoto" role="status" style={{ margin: 0 }}>
        {!g.possoVotar ? 'Você entrou no meio da votação: vota na próxima.' : g.meuVoto ? 'Voto registrado (dá pra trocar até todos votarem).' : 'Clique no desenho que você escolhe.'}{' '}
        <span className="mute">Votaram {g.votaram} de {g.podem}.</span>
      </p>
      {isHost && <div className="bar host-ctl"><button className="btn" id="onDesFechar" title="Fecha a votação com os votos que já tem" onClick={host.close}>Encerrar votação</button></div>}
    </div>
  );
}

function Resultado({ g, anim, isHost, host: hostNome }: { g: DesenhoView; anim: ReturnType<typeof useSpinAnim>; isHost: boolean; host: string }) {
  const r = g.resultado;
  const show = !!r && anim.done;
  const venc = g.quadros.find(q => q.chave === r?.vencedor);
  const ultima = g.partida >= g.partidas;
  return (
    <div className="stack" id="onDesResultado">
      <div className="panel stack">
        {!show && <p className="des-pedido" id="onDesGirando"><b>Empate! A roleta decide…</b></p>}
        {show && r && <p className="des-pedido" id="onDesVencedor">
          {r.como === 'nenhum' && 'Ninguém desenhou nesta partida.'}
          {r.como === 'unico' && <>Só <b>{venc?.autor}</b> desenhou: venceu direto (+{DES_BONUS}).</>}
          {r.como === 'votos' && <>O desenho de <b>{venc?.autor}</b> venceu com {votosTxt(venc?.votos ?? 0)} (+{DES_BONUS}).</>}
          {r.como === 'empate' && <>O desenho de <b>{venc?.autor}</b> venceu na roleta, depois de um empate (+{DES_BONUS}).</>}
        </p>}
        {g.alvo && <p className="mute" style={{ margin: 0 }} id="onDesEra">Era <b>{g.alvo.name}</b> ({label(g.alvo.fr)}).</p>}
      </div>
      <div className="des-quadros com-original" id="onDesQuadros">
        {g.alvo && <div className="des-tile original"><Referencia legenda={g.alvo.name}><img src={resolveImg(g.alvo.img)} alt="" /></Referencia><span className="autor">o original</span></div>}
        {g.quadros.map((q, i) => (
          <div key={q.chave} data-chave={q.chave}
            className={'des-tile' + (anim.lit === i ? ' lit' : '') + (anim.picked === i ? ' picked' : '') + (show ? (q.chave === r?.vencedor ? ' win' : ' lose') : '')}>
            <Arte partida={g.partida} chave={q.chave} />
            {show && <span className="autor">{q.chave === r?.vencedor && '♛ '}{q.autor}{q.meu ? ' (você)' : ''}</span>}
            {show && q.votos !== null && <span className="info"><b>{votosTxt(q.votos)}</b>{q.quem && q.quem.length > 0 && <span className="who">{q.quem.join(', ')}</span>}</span>}
          </div>
        ))}
      </div>
      {isHost
        ? show && <div className="bar host-ctl"><button className="btn main big" id="onDesProxima" onClick={host.next}>{ultima ? 'Ver o placar final' : 'Próxima partida'}</button></div>
        : show && <p className="mute" style={{ margin: 0 }}>Esperando {hostNome} (host) continuar…</p>}
    </div>
  );
}

function Fim({ g, isHost }: { g: DesenhoView; isHost: boolean }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  const lideres = g.placar.filter(p => p.pontos === max && max > 0).map(p => p.nome);
  return (
    <div className="stack">
      <div className="panel stack" id="onDesFinal">
        <h3 style={{ margin: 0 }}>
          {lideres.length === 0 ? 'Ninguém fez ponto.' : lideres.length === 1 ? `${lideres[0]} venceu com ${pontosTxt(max)}!` : `Empate entre ${lideres.join(' e ')}, com ${pontosTxt(max)}!`}
        </h3>
        {isHost && <p className="mute" style={{ margin: 0, fontSize: 13 }}>Volte ao lobby pra jogar de novo.</p>}
      </div>
      {g.historico.some(h => h.chave !== null || !SUB_TIPOS.includes(h.tipo)) && (
        <div className="panel stack" id="onDesGaleria">
          <h3 style={{ margin: 0 }}>Os vencedores de cada partida</h3>
          <div className="des-galeria">
            {g.historico.filter(h => !SUB_TIPOS.includes(h.tipo)).map(h => (
              <figure key={h.partida} className="des-par">
                <div className="des-tile win">{h.chave
                  ? <Referencia legenda={h.autor ? `Desenho de ${h.autor}` : undefined}><Arte partida={h.partida} chave={h.chave} /></Referencia>
                  : <span className="des-carregando">ninguém desenhou</span>}</div>
                <Card it={h.alvo} index={0} isStatic hideKey />
                <figcaption>{rotuloTipo(h.tipo)} · {h.autor ? <>de <b>{h.autor}</b></> : 'sem vencedor'}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Chat da sala (o tempo todo). Na Narração, as mensagens do narrador aparecem em destaque. */
function Chat({ g, me }: { g: DesenhoView; me: string }) {
  const [txt, setTxt] = useState('');
  const lista = useRef<HTMLOListElement>(null);
  const ultimo = g.chat[g.chat.length - 1]?.n ?? 0;
  useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ultimo]);
  // limpa como o host (sem invisíveis): mensagem só de caractere invisível não vai
  const mandar = () => {
    const t = limparChat(txt);
    if (!t) return;
    player.chat(t);
    setTxt('');
  };
  return (
    <aside className="panel des-chat" id="onDesChat" aria-label="Chat">
      <h3 style={{ margin: 0 }}>Chat {g.tipo === 'narracao' && g.passo === 'desenhar' && <small className="mute">· o narrador descreve aqui</small>}</h3>
      <ol ref={lista} className="des-msgs" aria-live="polite">
        {g.chat.length === 0 && <li className="mute">Ninguém falou nada ainda.</li>}
        {g.chat.map(m => (m.de
          ? <li key={m.n} className={(m.narrador ? 'narrador' : '') + (m.de === me ? ' eu' : '')}>
              <b>{m.nome}{m.narrador && <span className="tag">narrador</span>}</b> <span>{m.texto}</span>
            </li>
          // aviso da sala (o personagem foi trocado)
          : <li key={m.n} className="sistema">{m.texto}</li>))}
      </ol>
      <form className="des-chat-campo" onSubmit={e => { e.preventDefault(); mandar(); }}>
        <input type="text" id="onDesChatCampo" value={txt} maxLength={MAX_CHAT} autoComplete="off"
          placeholder={g.souNarrador && g.passo === 'desenhar' ? 'Descreva o personagem…' : 'Mensagem'} aria-label="Mensagem" onChange={e => setTxt(e.target.value)} />
        <button type="submit" className="btn" id="onDesChatEnviar" disabled={!limparChat(txt)}>Enviar</button>
      </form>
    </aside>
  );
}

function Placar({ g, me }: { g: DesenhoView; me: string }) {
  const max = Math.max(0, ...g.placar.map(p => p.pontos));
  return (
    <div className="panel stack" id="onDesPlacar">
      <h3 style={{ margin: 0 }}>Placar</h3>
      <ol className="des-placar">
        {g.placar.map((p, i) => (
          <li key={p.id} data-nome={p.nome} className={max > 0 && p.pontos === max ? 'lider' : undefined}>
            <span className="pos">{i + 1}º</span><span className="nm">{p.nome}{p.id === me && <span className="mute"> (você)</span>}</span><b>{p.pontos}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}
