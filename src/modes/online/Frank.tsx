// Frankenstein (online): cada um monta uma criatura tirando cada atributo de um personagem (entre opções sorteadas só
// pra ele), dá um nome e desenha a criatura no quadro, vendo do lado de onde veio cada atributo; depois as criaturas se
// enfrentam no mata-mata (MataMata.tsx), votado por todos, e no fim aparecem a campeã, os donos, a galeria e a chave.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Entry } from '../../types';
import type { FrankView, FrkFicha, OnlineConfig, RoomView } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import { FRK_ATRIBUTOS, FRK_TEMPOS, FRK_TEMPOS_DESENHO, FRK_X, MAX_NOME_CRIATURA, frkAvisoFiltro, frkSettings, limparNomeCriatura } from '../../online/frank';
import { CHAVE_PONTOS } from '../../online/chave';
import { arte, useArtes } from '../../online/artes';
import { frColor, label } from '../../state/app';
import { resolveImg } from '../../customs/store';
import { resolve } from '../../sources/resolve';
import { comFiltros } from '../../filtros/listas';
import { FiltroFranquias, resumoDoFiltro } from '../../components/FiltroFranquias';
import { FranchiseToggle, Segmented, Switch } from '../../components/Controls';
import { Card } from '../../components/Card';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { useAgora } from '../adivinha/relogio';
import { useSpinAnim } from './useSpinAnim';
import { EditorItens } from './EditorItens';
import { Mesa, Referencia } from './Referencia';
import { AvisoEnvio, BotaoEnvio } from './Envio';
import { ChaveFichas, DueloFichas, FimFichas, PlacarFichas, ehFinal, type TextosFicha } from './MataMata';
import './frank.css';

const cor = (fr: string) => ({ ['--c' as string]: frColor(fr) }) as CSSProperties;
const tempoTxt = (n: number) => (n <= 0 ? 'Sem limite' : n < 60 || n % 60 ? `${n} s` : `${n / 60} min`);
const TEXTOS: TextosFicha = {
  pedido: 'Vote na criatura que vence a briga',
  votar: 'Votar nesta criatura',
  meu: 'sua criatura',
  wo: 'passou: quem montou a outra criatura saiu da sala.',
  campeao: 'Criatura campeã',
  galeria: 'Todas as criaturas',
  escolhido: 'escolhida',
};
/** o quadro guarda os objetos do jogador com este prefixo (o desenho que volta entra como um deles) */
const AUTOR = 'frk';

// ---------- configuração no lobby ----------

/** Resumo do lobby: "Frankenstein · 6 atributos · 3 opções · Pokémon, Digimon · 2 min pra montar · 2 min pra desenhar". */
export function resumoFrank(c: OnlineConfig): string {
  const t = frkSettings(c.frank);
  if (!t.frs.length) return 'Frankenstein · marque uma franquia';
  const tempos = !t.tempo && !t.tempoDesenho ? 'sem limite de tempo'
    : `${t.tempo ? `${tempoTxt(t.tempo)} pra montar` : 'montar sem limite'} · ${t.tempoDesenho ? `${tempoTxt(t.tempoDesenho)} pra desenhar` : 'desenhar sem limite'}`;
  return `Frankenstein · ${t.atributos.length} atributos · ${t.x} opções · ${t.frs.map(label).join(', ')} · ${tempos}${resumoDoFiltro(t.frs, t.filtros)}`;
}

export function FrankConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const t = frkSettings(c.frank);
  const mudar = (p: Partial<OnlineConfig['frank']>) => set({ frank: { ...t, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onFrkCfg">
        <div className="fr-toggles" id="onFrkFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onFrk_' + k} disabled={!isHost} checked={t.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || t.frs.includes(x)) : t.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <FiltroFranquias id="onFrkFiltro" frs={t.frs} filtros={t.filtros} disabled={!isHost} onMudar={f => set({ frank: comFiltros(t, f) })}
          aviso={n => frkAvisoFiltro(t.atributos.length, t.x, t.frs, n)} />
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>
          As opções de cada atributo saem destas franquias, misturadas. O mesmo personagem pode estar na criatura de duas pessoas, mas nunca em dois atributos da mesma.
        </p>
      </div>
    );
  }
  return (
    <div className="stack" id="onFrkRegras">
      <div className="stack" style={{ gap: 6 }}>
        <span className="row-label"><span>Atributos da criatura</span></span>
        <EditorItens id="onFrkAtributos" itens={t.atributos} limites={FRK_ATRIBUTOS} disabled={!isHost} onMudar={atributos => mudar({ atributos })} rotulo="atributo" rotuloPlural="atributos" />
      </div>
      <div className="row-label"><span>Opções por atributo</span>
        <Segmented id="onFrkX" ariaLabel="Opções por atributo" value={t.x} disabled={!isHost}
          options={Array.from({ length: FRK_X.max - FRK_X.min + 1 }, (_, i) => ({ value: FRK_X.min + i, label: FRK_X.min + i }))} onChange={x => mudar({ x })} />
      </div>
      <div className="row-label"><span>Tempo pra montar</span>
        <Segmented id="onFrkTempo" ariaLabel="Tempo pra montar" value={t.tempo} disabled={!isHost} options={FRK_TEMPOS.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempo => mudar({ tempo })} />
      </div>
      <div className="row-label"><span>Tempo pra desenhar</span>
        <Segmented id="onFrkTempoDesenho" ariaLabel="Tempo pra desenhar" value={t.tempoDesenho} disabled={!isHost} options={FRK_TEMPOS_DESENHO.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoDesenho => mudar({ tempoDesenho })} />
      </div>
      <Switch id="onFrkSecret" title="Voto secreto" checked={c.secret} disabled={!isHost} onChange={on => set({ secret: on })}>
        O resultado de cada duelo mostra só a contagem, sem quem votou em quem.
      </Switch>
      <Switch id="onFrkRoleta" title="Roleta nos duelos" checked={c.roulette} disabled={!isHost} onChange={on => set({ roulette: on })}>
        O host pode girar a roleta num duelo em vez de esperar os votos. Empate sempre vai pra roleta, ligado ou não.
      </Switch>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Em cada atributo, cada um escolhe de qual personagem a criatura tira aquilo, entre {t.x} opções sorteadas só pra ele, e dá um nome pra
        criatura. Atributo sem escolha quando o tempo acaba é sorteado entre as opções. Depois cada um desenha a própria criatura, vendo de onde
        veio cada atributo, e as criaturas se enfrentam no mata-mata, sem dizer de quem é cada uma: todo mundo vota em cada duelo, inclusive na
        própria. Cada duelo vencido vale {CHAVE_PONTOS.duelo} ponto e a campeã ganha mais {CHAVE_PONTOS.campea}. Os donos aparecem no fim.
      </p>
    </div>
  );
}

// ---------- partida ----------

export function FrankPlay({ v }: { v: RoomView }) {
  useArtes();
  const g = v.game as FrankView;
  // a roleta do duelo anima igual em todos os aparelhos; até ela parar, nem o duelo nem a chave dizem quem venceu
  const anim = useSpinAnim(g.duelo?.resultado?.giro ?? null, v.code);
  const girando = !!g.duelo?.resultado && !anim.done;
  const etapa = g.passo === 'montar' ? 'Monte a sua criatura' : g.passo === 'desenhar' ? 'Desenhe a sua criatura' : g.passo === 'duelo' ? (g.duelo?.titulo ?? 'Duelos') : 'Resultado';
  const extra = (f: FrkFicha) => <DesenhoDa f={f} jogo={g.jogo} />;
  const meu = g.meu;
  return (
    <div className="stack" id="onFrk" data-passo={g.passo}>
      <p className="draft-round" id="onFrkEtapa">{etapa}</p>
      {g.passo === 'montar' && <Montar key={g.jogo} v={v} g={g} />}
      {g.passo === 'desenhar' && <Desenhar key={g.jogo} v={v} g={g} />}
      {g.passo === 'duelo' && g.duelo && <DueloFichas v={v} d={g.duelo} rotulos={g.atributos} anim={anim} textos={TEXTOS} final={ehFinal(g.chave)} extra={extra} />}
      {g.passo === 'fim' && <FimFichas campeao={g.campeao} galeria={g.galeria ?? []} rotulos={g.atributos} textos={TEXTOS} extra={extra} />}
      {g.passo !== 'montar' && g.semCriatura.length > 0 && (
        <p className="mute" id="onFrkSemCriatura" style={{ margin: 0 }}>Fora da chave (não escolheram nenhum atributo): {g.semCriatura.join(', ')}.</p>
      )}
      {g.chave.length > 0 && <ChaveFichas chave={g.chave} atual={g.atual} girando={girando} titulo="Chave das criaturas" />}
      {g.passo === 'duelo' && meu && meu.escolhas.some(e => e !== null) && (
        <details className="panel" id="onFrkMinha">
          <summary><b>Sua criatura</b> <span className="mute">({meu.nome || meu.padrao})</span></summary>
          <ul className="frk-minha-lista">
            {g.atributos.map((a, i) => <li key={i}><b>{a}:</b> {itemDe(meu, i)?.name ?? '—'}</li>)}
          </ul>
        </details>
      )}
      {g.passo === 'fim' && <PlacarFichas placar={g.placar} me={v.me} nota={v.me === v.hostId ? 'Volte ao lobby pra jogar de novo.' : undefined} />}
    </div>
  );
}

/** O personagem escolhido num atributo da minha criatura (null = ainda não escolhi). */
function itemDe(meu: NonNullable<FrankView['meu']>, i: number): Entry | null {
  const e = meu.escolhas[i];
  return e === null || e === undefined ? null : (meu.ofertas[i]?.[e] ?? null);
}

/** O desenho de uma criatura nos duelos e no fim (chega à parte; amplia no clique). */
function DesenhoDa({ f, jogo }: { f: FrkFicha; jogo: number }) {
  const src = f.desenho ? arte(jogo, f.desenho) : '';
  if (!f.desenho) return <div className="frk-desenho vazio" data-desenho="nenhum">sem desenho</div>;
  if (!src) return <div className="frk-desenho vazio" data-desenho="carregando">carregando o desenho…</div>;
  return (
    <Referencia legenda={f.nome} className="frk-desenho-ref">
      <img className="frk-desenho" src={src} alt={`Desenho de ${f.nome}`} draggable={false} />
    </Referencia>
  );
}

/** Quanto falta (ms) no relógio da fase, a partir da última visão que chegou do host; null = sem relógio. */
function useResta(g: FrankView): number | null {
  const agora = useAgora();
  return g.relogio ? Math.max(0, g.restante - Math.max(0, agora - online.recebido)) : null;
}

function Relogio({ ms }: { ms: number }) {
  const seg = Math.ceil(ms / 1000);
  return <span className={'frk-seg' + (seg <= 15 ? ' pouco' : '')} id="onFrkTempoResta">{Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</span>;
}

/** A fase de montar: em cada atributo, as minhas opções; o nome; confirmar. Quem entrou no meio só acompanha. */
function Montar({ v, g }: { v: RoomView; g: FrankView }) {
  const isHost = v.me === v.hostId;
  const pronto = g.prontos.includes(v.me);
  const resta = useResta(g);
  const faltam = v.players.filter(p => g.jogam.includes(p.id) && !g.prontos.includes(p.id));
  const status = (
    <p className="mute" style={{ margin: 0 }} role="status" id="onFrkFaltam">
      {g.prontos.length} de {g.jogam.length} prontos.{faltam.length > 0 && ` Falta: ${faltam.map(p => p.name + (p.online ? '' : ' (fora do ar)')).join(', ')}.`}
      {resta !== null && <> <Relogio ms={resta} /></>}
    </p>
  );
  const encerrar = isHost && (
    <button type="button" className="btn" id="onFrkEncerrar" title="Vai pro desenho; quem não terminou ganha os atributos que faltam num sorteio entre as opções" onClick={host.skip}>
      Encerrar e ir pro desenho
    </button>
  );
  if (!g.meu) {
    return (
      <div className="panel stack" id="onFrkMontar">
        <h2 style={{ margin: 0 }}>As criaturas estão sendo montadas</h2>
        <p style={{ margin: 0 }} id="onFrkPlateia">Você entrou no meio: não monta criatura nesta partida, mas vota nos duelos.</p>
        {status}
        {encerrar && <div className="bar host-ctl">{encerrar}</div>}
      </div>
    );
  }
  const meu = g.meu;
  const comOpcao = meu.ofertas.filter(o => o.length).length;
  const n = meu.escolhas.filter(e => e !== null).length;
  const completo = meu.escolhas.every((e, i) => e !== null || !meu.ofertas[i]?.length);
  return (
    <div className="stack" id="onFrkMontar">
      <div className="panel stack">
        <h2 style={{ margin: 0 }}>{pronto ? 'Criatura confirmada!' : 'Escolha as partes da sua criatura'}</h2>
        <p style={{ margin: 0 }}>Em cada atributo, escolha de qual personagem a criatura tira aquilo. As opções são só suas.</p>
        {status}
        {encerrar && <div className="bar host-ctl" style={{ margin: 0 }}>{encerrar}</div>}
        <NomeCriatura meu={meu} jogo={g.jogo} pronto={pronto} />
      </div>
      <ol className="frk-atributos" id="onFrkAtributos">
        {g.atributos.map((a, i) => {
          const ofs = meu.ofertas[i] ?? [];
          const esc = meu.escolhas[i] ?? null;
          const e = esc === null ? null : ofs[esc];
          return (
            <li key={i} className="panel frk-atributo" data-atributo={i}>
              <p className="frk-atr-cab"><b className="frk-rotulo">{a}</b> <span className="mute">{e ? <>de <b className="frk-escolhido">{e.name}</b></> : `escolha 1 de ${ofs.length}`}</span></p>
              {ofs.length
                ? <ul className="frk-opcoes" style={{ ['--n' as string]: ofs.length } as CSSProperties}>
                    {ofs.map((o, j) => (
                      <li key={j} data-opcao={j} className={esc === j ? 'on' : undefined}>
                        <Card it={o} index={j} hideKey isStatic={pronto} cls={esc === j ? 'mine' : undefined}
                          extra={esc === j ? <span className="frk-check">✓ escolhido</span> : undefined}
                          onClick={pronto ? undefined : () => player.frkEscolher(g.jogo, i, j)} />
                      </li>
                    ))}
                  </ul>
                : <p className="mute" style={{ margin: 0 }}>Sem opções: o filtro deixou poucos personagens.</p>}
            </li>
          );
        })}
      </ol>
      <div className="panel bar frk-barra" id="onFrkBarra">
        <span id="onFrkConta"><b>{n} de {comOpcao}</b> <span className="mute">atributos</span></span>
        {pronto
          ? <button type="button" className="btn big" id="onFrkMudar" onClick={() => player.frkPronto(g.jogo, false)}>Mudar minha criatura</button>
          : <button type="button" className={'btn big' + (completo ? ' main' : '')} id="onFrkConfirmar" disabled={!completo} onClick={() => player.frkPronto(g.jogo, true)}>Confirmar criatura</button>}
      </div>
    </div>
  );
}

/** O nome da criatura: vale ao sair do campo, com Enter ou no botão; vazio volta pro padrão (sorteado, sem o dono). */
function NomeCriatura({ meu, jogo, pronto }: { meu: NonNullable<FrankView['meu']>; jogo: number; pronto: boolean }) {
  const [txt, setTxt] = useState(meu.nome);
  const limpo = limparNomeCriatura(txt);
  const mudou = limpo !== meu.nome;
  const salvar = () => { if (mudou) player.frkNome(jogo, txt); };
  return (
    <form className="frk-nome" onSubmit={e => { e.preventDefault(); salvar(); }}>
      <label htmlFor="onFrkNome">Nome da criatura</label>
      <div className="frk-nome-campo">
        <input type="text" id="onFrkNome" value={txt} maxLength={MAX_NOME_CRIATURA} autoComplete="off" placeholder={meu.padrao} disabled={pronto}
          onChange={e => setTxt(e.target.value)} onBlur={salvar} />
        <button type="submit" className="btn" id="onFrkNomeOk" disabled={pronto || !mudou}>{limpo ? 'Usar este nome' : 'Usar o padrão'}</button>
      </div>
      <small className="mute">Valendo: <b id="onFrkNomeValendo">{meu.nome || meu.padrao}</b>. Nos duelos ninguém sabe de quem é cada criatura: os donos aparecem no fim.</small>
    </form>
  );
}

/** A imagem do personagem (Digimon vem sem imagem na lista: busca o detalhe). */
function useImagem(e: Entry): string {
  const [achou, setAchou] = useState('');
  const { name, img, href } = e;
  // cada visão chega como objeto novo: depende do conteúdo, senão buscaria de novo a cada ação da sala
  useEffect(() => {
    if (img || !href) return;
    let vivo = true;
    void resolve({ name, img, href }).then(x => { if (vivo) setAchou(x.img); });
    return () => { vivo = false; };
  }, [name, img, href]);
  const src = img || achou;
  return src ? resolveImg(src) : '';
}

/** Uma parte da criatura do lado do quadro: o atributo, a carta pequena do personagem (amplia no clique) e o nome. */
function Parte({ rotulo, e, sorteado }: { rotulo: string; e: Entry; sorteado: boolean }) {
  const src = useImagem(e);
  return (
    <li className="frk-parte" style={cor(e.fr)}>
      <span className="frk-rotulo">{rotulo}</span>
      <Referencia legenda={`${rotulo}: ${e.name} (${label(e.fr)})`}>
        {src ? <img className="ref-img frk-parte-img" src={src} alt="" draggable={false} /> : <span className="ref-img frk-parte-img sem">{e.name.slice(0, 1)}</span>}
      </Referencia>
      <span className="frk-parte-nome">{e.name}</span>
      <span className="frk-parte-fr">{label(e.fr)}{sorteado && ' · 🎲 sorteado'}</span>
    </li>
  );
}

/** A fase de desenhar: o quadro, com a criatura do lado (de onde veio cada atributo); quem não desenha acompanha. */
function Desenhar({ v, g }: { v: RoomView; g: FrankView }) {
  const isHost = v.me === v.hostId;
  const resta = useResta(g);
  const acabou = resta !== null && resta <= 0;
  const meu = g.meu;
  const quadro = useRef<QuadroHandle>(null);
  const [vazio, setVazio] = useState(true);
  // mudou depois do último envio: no fim do tempo, manda de novo sozinho
  const sujo = useRef(true);
  // o mesmo pra tela: o botão fica "✓ Enviado" até mexer de novo; quantas vezes mandou (pro aviso)
  const [mexeu, setMexeu] = useState(true);
  const [envios, setEnvios] = useState(0);
  const auto = useRef(false);
  // voltou pra sala (recarregou a página) com o desenho já mandado: o host manda a imagem e ela volta pro quadro
  const [voltou] = useState(() => !!meu?.desenho);
  const restaurou = useRef(false);
  const volta = voltou && meu?.desenho ? arte(g.jogo, meu.desenho) : '';
  useEffect(() => {
    const q = quadro.current;
    if (!volta || restaurou.current || !q) return;
    restaurou.current = true;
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
    player.frkDesenho(g.jogo, data);
  };
  // o tempo está acabando: manda o que tiver (quem não apertou "Enviar" não perde o desenho)
  useEffect(() => {
    if (resta === null || resta > 900 || auto.current || !meu?.desenha) return;
    auto.current = true;
    if (sujo.current || !meu.desenho) enviar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta]);
  const status = <span className="mute" id="onFrkStatus">Mandaram {g.prontos.length} de {g.jogam.length}.</span>;
  const encerrar = isHost && (
    <div className="bar host-ctl">
      <button className="btn" id="onFrkEncerrar" disabled={g.encerrando || acabou} title="Todo mundo tem 3 segundos pra mandar o que fez" onClick={host.skip}>
        {g.encerrando ? 'Encerrando…' : 'Encerrar desenho'}
      </button>
    </div>
  );
  if (!meu?.desenha) {
    return (
      <div className="stack" id="onFrkDesenhar">
        <div className="panel frk-faixa">
          <p className="frk-pedido">Todo mundo está desenhando a própria criatura.</p>
          <span className="grow" />
          {status}
          {resta !== null && <Relogio ms={resta} />}
        </div>
        <p className="note" id="onFrkPlateia">
          {meu ? 'Você não escolheu nenhum atributo, então ficou sem criatura nesta partida. Nos duelos, você vota.' : 'Você entrou no meio: não monta criatura nesta partida, mas vota nos duelos.'}
        </p>
        {encerrar}
      </div>
    );
  }
  const nome = meu.nome || meu.padrao;
  const lado = (
    <div className="frk-partes" id="onFrkPartes">
      <p className="frk-partes-tit"><b>{nome}</b> <span className="mute">é feita de:</span></p>
      <ul className="frk-partes-lista">
        {g.atributos.map((a, i) => {
          const e = itemDe(meu, i);
          return e ? <Parte key={i} rotulo={a} e={e} sorteado={meu.sorteados.includes(i)} /> : <li key={i} className="frk-parte"><span className="frk-rotulo">{a}</span><span className="frk-vazio">—</span></li>;
        })}
      </ul>
    </div>
  );
  return (
    <div className="stack" id="onFrkDesenhar">
      <div className="panel frk-faixa">
        <p className="frk-pedido">Desenhe <b id="onFrkNomeDesenho">{nome}</b>, misturando o que ela pegou de cada um.</p>
        <span className="grow" />
        {g.encerrando && <span className="frk-aviso">O host encerrou: mande o que fez!</span>}
        {status}
        {resta !== null && <Relogio ms={resta} />}
      </div>
      {encerrar}
      <Mesa lado={lado}>
        <Quadro id="onFrkQuadro" ref={quadro} autor={AUTOR} disabled={acabou} onMudou={() => { sujo.current = true; setMexeu(true); setVazio(!!quadro.current?.vazio()); }} />
        <div className="bar frk-enviar">
          <BotaoEnvio id="onFrkEnviar" enviado={!!meu.desenho} mexeu={mexeu} disabled={vazio || acabou} onClick={enviar} rotulos={['Enviar desenho', 'Mandar a versão nova']} />
          <AvisoEnvio id="onFrkEnviado" enviado={!!meu.desenho} versao={envios} mexeu={mexeu} />
        </div>
      </Mesa>
    </div>
  );
}
