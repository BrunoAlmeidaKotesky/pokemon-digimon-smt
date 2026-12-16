import { useEffect, useRef, useState } from 'react';
import type { OnlineConfig, RoomView, TelefoneView } from '../../online/types';
import { host, online, player } from '../../online/runtime';
import { limparTexto, MAX_TEL_TEXTO, PARTIDA_TEL, TEL_TEMPOS_DESENHO, TEL_TEMPOS_TEXTO, telSettings, tipoDaEtapa } from '../../online/telefone';
import type { Dentro } from './AoVivo';
import { arte, useArtes } from '../../online/artes';
import { frColor, label } from '../../state/app';
import { resolveImg } from '../../customs/store';
import { FranchiseToggle, Segmented } from '../../components/Controls';
import { Quadro, type QuadroHandle } from '../../components/desenho/Quadro';
import { useAgora } from '../adivinha/relogio';
import { desSettings } from '../../online/desenho';
import { Mesa, Referencia } from './Referencia';
import { CampoNome } from './CampoNome';
import { AvisoEnvio, BotaoEnvio } from './Envio';
import { Troca } from './Troca';
import './vivos.css';

const tempoTxt = (n: number) => (n > 0 ? `${n} s` : 'Sem limite');

/** Lobby do Telefone sem fio: franquias e os tempos de desenhar e de escrever. */
export function TelefoneConfig({ c, isHost, set, frs, parte }: {
  c: OnlineConfig; isHost: boolean; set: (p: Partial<OnlineConfig>) => void; frs: string[]; parte: 'franquia' | 'regras';
}) {
  const t = telSettings(c.telefone);
  const mudar = (p: Partial<OnlineConfig['telefone']>) => set({ telefone: { ...t, ...p } });
  if (parte === 'franquia') {
    return (
      <div className="stack" id="onTelCfg">
        <div className="fr-toggles" id="onTelFr">
          {frs.map(k => (
            <FranchiseToggle key={k} k={k} id={'onTel_' + k} disabled={!isHost} checked={t.frs.includes(k)}
              onChange={on => mudar({ frs: on ? frs.filter(x => x === k || t.frs.includes(x)) : t.frs.filter(x => x !== k) })} />
          ))}
        </div>
        <p className="mute" style={{ margin: 0, fontSize: 13 }}>De onde saem os personagens que começam cada corrente.</p>
      </div>
    );
  }
  return (
    <div className="stack" id="onTelRegras">
      <div className="row-label"><span>Tempo pra desenhar</span>
        <Segmented id="onTelTempoDesenho" ariaLabel="Tempo pra desenhar" value={t.tempoDesenho} disabled={!isHost} options={TEL_TEMPOS_DESENHO.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoDesenho => mudar({ tempoDesenho })} />
      </div>
      <div className="row-label"><span>Tempo pra escrever</span>
        <Segmented id="onTelTempoTexto" ariaLabel="Tempo pra escrever" value={t.tempoTexto} disabled={!isHost} options={TEL_TEMPOS_TEXTO.map(n => ({ value: n, label: tempoTxt(n) }))} onChange={tempoTexto => mudar({ tempoTexto })} />
      </div>
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
        Cada um começa uma corrente desenhando um personagem sorteado. O desenho vai pro próximo, que escreve o que acha que é;
        o seguinte desenha esse texto; e assim vai, até passar por todo mundo. No fim, cada corrente aparece passo a passo. Melhor com 3 ou mais.
      </p>
    </div>
  );
}

export function resumoTelefone(c: OnlineConfig): string {
  const t = telSettings(c.telefone);
  const frs = t.frs.length ? t.frs.map(label).join(' + ') : 'marque uma franquia';
  return `Telefone sem fio · ${frs} · ${t.tempoDesenho > 0 ? `${t.tempoDesenho} s pra desenhar` : 'desenho sem limite'} · ${t.tempoTexto > 0 ? `${t.tempoTexto} s pra escrever` : 'texto sem limite'}`;
}

export function TelefonePlay({ v, dentro }: { v: RoomView; dentro?: Dentro }) {
  useArtes();
  const g = v.game as TelefoneView;
  const isHost = v.me === v.hostId;
  if (g.passo !== 'jogando') return <Mostrar g={g} isHost={isHost} dentro={dentro} />;
  return (
    <div className="stack" id="onTel" data-passo={g.passo} data-etapa={g.etapa}>
      {/* o tipo é o da etapa (quem entrou depois não tem tarefa, mas a etapa pode ser de texto) */}
      <p className="draft-round" id="onTelEtapa">Etapa {g.etapa + 1} de {g.etapas} · <span className="mute">{tipoDaEtapa(g.etapa) === 'texto' ? 'escreva o que é' : 'desenhe'}</span></p>
      {/* trocou o personagem da corrente (etapa 0): quadro novo, limpo */}
      {g.tarefa ? <Tarefa key={`${g.etapa}.${g.tarefa.trocas ?? 0}`} g={g} frs={v.cfg.mode === 'desenho' ? desSettings(v.cfg.desenho).frs : telSettings(v.cfg.telefone).frs} />
        : <p className="note">Você entrou depois de começar: espere a apresentação no fim.</p>}
      {/* de quem faz esta etapa e está no ar (quem caiu ou saiu não conta) */}
      <p className="mute" style={{ margin: 0 }} id="onTelStatus">Mandaram {g.enviados} de {g.autores ?? g.jogadores}.</p>
      {isHost && (
        <div className="bar host-ctl">
          <button className="btn" id="onTelEncerrar" disabled={g.encerrando} title="Todo mundo tem 3 segundos pra mandar o que fez" onClick={host.skip}>
            {g.encerrando ? 'Encerrando…' : 'Encerrar etapa'}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Quanto falta (ms), contado a partir da última visão que chegou do host; null = sem limite. Na folga depois do prazo
 * (o host ainda aceita os envios do último segundo), a visão vem com `restante` 0: o relógio fica em 0 s e o quadro
 * travado. Host antigo não manda `relogio`: aí só dá pra saber pelo `restante`.
 */
function useResta(g: TelefoneView): number | null {
  const agora = useAgora();
  const tem = g.relogio ?? (g.restante > 0 || g.encerrando);
  return tem ? Math.max(0, g.restante - Math.max(0, agora - online.recebido)) : null;
}

function Tarefa({ g, frs }: { g: TelefoneView; frs: readonly string[] }) {
  const t = g.tarefa!;
  const resta = useResta(g);
  const seg = resta === null ? null : Math.ceil(resta / 1000);
  const alvo = t.base.de === 'alvo' ? t.base.alvo : null;
  return (
    <div className="stack">
      <div className="panel vv-faixa">
        <Base base={t.base} lote={g.lote ?? PARTIDA_TEL} />
        {/* etapa 0, antes de mandar: trocar o personagem da minha corrente */}
        {g.troca && <Troca t={g.troca} id="onTelTroca" />}
        <span className="grow" />
        {g.encerrando && <span className="vv-aviso">O host encerrou: mande o que fez!</span>}
        {seg !== null && <span className={'vv-seg' + (seg <= 10 ? ' pouco' : '')} id="onTelTempoResta">{seg} s</span>}
      </div>
      {t.tipo === 'desenho'
        // o personagem do começo da corrente fica do lado do quadro (o clique amplia)
        ? <Mesa lado={alvo ? <Referencia legenda={alvo.name}><img className="ref-img" id="onTelRef" src={resolveImg(alvo.img)} alt="" draggable={false} /></Referencia> : undefined}>
            <Desenhar g={g} resta={resta} />
          </Mesa>
        : <Escrever g={g} resta={resta} frs={frs} />}
    </div>
  );
}

/** O que eu recebi pra fazer o meu passo. */
function Base({ base, lote }: { base: NonNullable<TelefoneView['tarefa']>['base']; lote: number }) {
  if (base.de === 'alvo') {
    return <p className="vv-pedido" id="onTelBase">Desenhe: <b>{base.alvo.name}</b> <span className="vv-fr" style={{ ['--c' as string]: frColor(base.alvo.fr) }}>{label(base.alvo.fr)}</span></p>;
  }
  if (base.de === 'texto') return <p className="vv-pedido" id="onTelBase">Desenhe isto: <b>“{base.texto}”</b></p>;
  if (!base.chave) return <p className="vv-pedido" id="onTelBase">Quem estava antes não desenhou nada. Invente o que quiser!</p>;
  const src = arte(lote, base.chave);
  return (
    <div className="vv-base grande" id="onTelBase">
      {src ? <Referencia><img src={src} alt="" draggable={false} /></Referencia> : <span className="vv-carregando">carregando o desenho…</span>}
      <p className="vv-pedido">O que é isso? Escreva embaixo.</p>
    </div>
  );
}

function Desenhar({ g, resta }: { g: TelefoneView; resta: number | null }) {
  const quadro = useRef<QuadroHandle>(null);
  const [vazio, setVazio] = useState(true);
  const sujo = useRef(true);
  // mexeu depois do último envio (pro botão) e quantas vezes mandou (pro aviso)
  const [mexeu, setMexeu] = useState(true);
  const [envios, setEnvios] = useState(0);
  const auto = useRef(false);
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
    player.telefone(g.etapa, { data }, g.tarefa?.trocas ?? 0);
  };
  // o tempo acabando: manda o que tiver
  useEffect(() => {
    if (resta === null || resta > 900 || auto.current) return;
    auto.current = true;
    if (sujo.current || !g.tarefa?.enviado) enviar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resta]);
  return (
    <>
      <Quadro id="onTelQuadro" ref={quadro} disabled={acabou} onMudou={() => { sujo.current = true; setMexeu(true); setVazio(!!quadro.current?.vazio()); }} />
      <div className="bar">
        <BotaoEnvio id="onTelEnviar" enviado={!!g.tarefa?.enviado} mexeu={mexeu} disabled={vazio || acabou} onClick={enviar}
          rotulos={['Enviar desenho', 'Mandar a versão nova']} />
        <AvisoEnvio id="onTelEnviado" enviado={!!g.tarefa?.enviado} versao={envios} mexeu={mexeu} />
      </div>
    </>
  );
}

function Escrever({ g, resta, frs }: { g: TelefoneView; resta: number | null; frs: readonly string[] }) {
  const [txt, setTxt] = useState('');
  // o texto que vale agora é o que o host confirmou (vem na visão); mandar o mesmo de novo não faz nada
  const valendo = g.tarefa?.texto ?? '';
  const acabou = resta !== null && resta <= 0;
  // o campo limpo como o host guarda (espaço repetido vira um, sem invisíveis): é isso que se compara com o que vale
  const limpo = limparTexto(txt);
  const enviar = (t: string) => {
    const x = limparTexto(t);
    if (!x || x === valendo) return;
    player.telefone(g.etapa, { texto: x });
  };
  // o tempo acabando: manda o que estiver escrito
  const acabando = resta !== null && resta <= 900;
  useEffect(() => {
    if (acabando) enviar(txt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acabando]);
  return (
    <div className="stack">
      <form className="vv-texto" onSubmit={e => { e.preventDefault(); enviar(txt); }}>
        {/* os nomes das franquias como sugestão: a escolhida vai pro campo (dá pra completar antes de mandar) */}
        <CampoNome id="onTelTexto" frs={frs} valor={txt} mudar={setTxt} escolher={setTxt} max={MAX_TEL_TEXTO} autoFocus disabled={acabou}
          placeholder="O que você acha que é?" rotulo="O que é o desenho" />
        <button type="submit" className="btn main" id="onTelEnviar" disabled={!limpo || acabou || limpo === valendo}>
          {!valendo ? 'Enviar' : limpo === valendo ? '✓ Enviado' : 'Trocar'}
        </button>
      </form>
      {valendo
        ? <p className="envio-aviso" id="onTelEnviado" key={valendo} role="status" style={{ margin: 0 }}>✓ Valendo: <b>“{valendo}”</b>
            {limpo !== valendo && limpo && <span className="mute"> · aperte Trocar pra valer o texto novo</span>}</p>
        : <p className="mute" style={{ margin: 0 }}>Ninguém vê o que você escreveu até a apresentação no fim.</p>}
    </div>
  );
}

/** Apresentação: as correntes até onde o host já mostrou; no fim, todas. */
function Mostrar({ g, isHost, dentro }: { g: TelefoneView; isHost: boolean; dentro?: Dentro }) {
  const lote = g.lote ?? PARTIDA_TEL;
  const atual = g.cadeias[g.cadeias.length - 1];
  const ultimoItem = atual ? atual.itens.length - 1 : -1;
  const fimDaCorrente = !!atual && g.passo === 'mostrar' && ultimoItem + 1 >= g.etapas;
  const ultimaCorrente = g.mostra.cadeia + 1 >= g.jogadores;
  return (
    <div className="stack" id="onTel" data-passo={g.passo}>
      <p className="draft-round">{g.passo === 'fim' ? 'As correntes' : `Corrente ${g.mostra.cadeia + 1} de ${g.jogadores}`}</p>
      {(g.passo === 'fim' ? g.cadeias : atual ? [atual] : []).map((c, ci) => (
        <div key={ci} className="panel stack vv-corrente" data-corrente={ci}>
          <div className="vv-inicio">
            <img src={resolveImg(c.alvo.img)} alt="" draggable={false} />
            <p style={{ margin: 0 }}>Corrente de <b>{c.dono}</b>: começou com <b>{c.alvo.name}</b> <span className="mute">({label(c.alvo.fr)})</span></p>
          </div>
          <ol className="vv-passos">
            {c.itens.map((it, k) => (
              <li key={k} className={it.tipo}>
                {it.tipo === 'desenho'
                  ? (it.chave && arte(lote, it.chave)
                      ? <Referencia legenda={`Desenho de ${it.autor}`}><img src={arte(lote, it.chave)} alt="" draggable={false} /></Referencia>
                      : <span className="vv-carregando">{it.chave ? 'carregando…' : '(não desenhou)'}</span>)
                  : <p className="vv-fala">“{it.texto || '(não escreveu nada)'}”</p>}
                <span className="mute">{it.tipo === 'desenho' ? 'desenho' : 'texto'} de {it.autor}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {g.passo === 'mostrar' && (isHost
        ? <div className="bar host-ctl"><button className="btn main big" id="onTelProximo" onClick={host.next}>
            {!fimDaCorrente ? 'Mostrar o próximo' : ultimaCorrente ? 'Ver todas' : 'Próxima corrente'}
          </button></div>
        : <p className="mute" style={{ margin: 0 }}>O host vai mostrando cada passo…</p>)}
      {g.passo === 'fim' && isHost && !dentro && <p className="mute" style={{ margin: 0, fontSize: 13 }}>Volte ao lobby pra jogar de novo.</p>}
      {g.passo === 'fim' && <>
        {dentro && (isHost
          ? <div className="bar host-ctl"><button className="btn main big" id="onTelProxima" onClick={host.next}>{dentro.ultima ? 'Ver o placar final' : 'Próxima partida'}</button></div>
          : <p className="mute" style={{ margin: 0 }}>Esperando o host seguir pra próxima partida…</p>)}</>}
    </div>
  );
}
