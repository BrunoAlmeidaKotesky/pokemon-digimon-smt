// Escolher personagens nos modos de bolinhas: até X no total, de qualquer franquia marcada. A janela é a do Top da galera
// (uma aba por franquia, busca, filtros e grade; o estilo é o de galera.css), com o limite somando todas as abas.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import './galera.css';
import type { RoomView } from '../../online/types';
import { gradeVazia, type FiltroGrade } from '../../online/galera-grade';
import type { Filtros } from '../../filtros/facetas';
import { frColor, label, useApp } from '../../state/app';
import { useMesa } from '../bolinhas/mesa';
import { Grade } from './Grade';

const cor = (fr: string) => ({ ['--c' as string]: frColor(fr) }) as CSSProperties;
export interface Escolhido { fr: string; nome: string }

export interface EscolhaProps {
  /** prefixo dos ids (onCor, onPil) */
  pre: string;
  titulo: string;
  frs: string[];
  /** quantos no total; com 1, clicar em outro troca */
  x: number;
  minhas: Escolhido[];
  recusa: Escolhido | null;
  filtros: Filtros | undefined;
  onEscolher: (fr: string, nome: string, on: boolean) => void;
}

export function JanelaEscolha({ pre, titulo, frs, x, minhas, recusa, filtros, onEscolher, rotulo, onConfirmar, onFechar }: EscolhaProps & {
  rotulo: string; onConfirmar: () => void; onFechar: () => void;
}) {
  useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [fr, setFr] = useState(() => (frs.includes(minhas[0]?.fr ?? '') ? minhas[0]!.fr : frs[0]!));
  // busca e filtros de cada aba: trocar de franquia e voltar não perde
  const [grades, setGrades] = useState<Record<string, FiltroGrade>>({});
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    // no computador já dá pra digitar; no celular o teclado taparia a grade
    if (matchMedia('(hover:hover)').matches) d.querySelector<HTMLElement>(`#${pre}Busca`)?.focus();
  }, [pre]);
  const n = (k: string) => minhas.filter(m => m.fr === k).length;
  const cheia = minhas.length >= x;
  const marcados = useMemo(() => new Set(minhas.filter(m => m.fr === fr).map(m => m.nome)), [minhas, fr]);
  const agora = useRef({ minhas, onEscolher });
  useEffect(() => { agora.current = { minhas, onEscolher }; });
  const escolher = useMemo(() => (nome: string, on: boolean) => {
    const a = agora.current;
    if (on && a.minhas.length >= x) {
      if (x > 1) {
        setAviso(`Você já escolheu ${x}. Tire um pra trocar.`);
        return;
      }
      for (const m of a.minhas) a.onEscolher(m.fr, m.nome, false);
    }
    setAviso('');
    a.onEscolher(fr, nome, on);
  }, [x, fr]);
  const irPara = (k: string) => {
    setFr(k);
    setAviso('');
    ref.current?.querySelector<HTMLElement>(`[data-aba="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  return (
    <dialog ref={ref} className="gal-janela" id={pre + 'Janela'} aria-labelledby={pre + 'JanelaT'} style={cor(fr)} onClose={onFechar}>
      <header className="gal-topo">
        <h2 id={pre + 'JanelaT'}>{titulo}</h2>
        <button type="button" className="btn mini" id={pre + 'Fechar'} aria-label="Fechar" onClick={onFechar}>✕</button>
      </header>
      {frs.length > 1 && (
        <div className="gal-abas" role="tablist" aria-label="Franquia">
          {frs.map(k => (
            <button key={k} type="button" role="tab" data-aba={k} aria-selected={k === fr} className={'gal-aba' + (k === fr ? ' on' : '')} style={cor(k)} onClick={() => irPara(k)}>
              <span className="dot" aria-hidden="true" />{label(k)}{n(k) > 0 && <span className="n">{x > 1 ? n(k) : '✓'}</span>}
            </button>
          ))}
        </div>
      )}
      <Grade key={fr} pre={pre} fr={fr} f={grades[fr] ?? gradeVazia()} onFiltro={f => setGrades(g => ({ ...g, [fr]: f }))} filtrosDaSala={filtros}
        marcados={marcados} cheia={cheia && x > 1} onEscolher={escolher} soMeusTexto={x > 1 ? 'Só os escolhidos' : 'Só o marcado'}
        aviso={recusa ? `${recusa.nome} não está na lista do host. Escolha outro.` : aviso} />
      <footer className="gal-pe">
        <div className="gal-marcados" id={pre + 'Marcados'} aria-label="Escolhidos">
          {minhas.length
            ? minhas.map(m => (
              <button key={m.fr + m.nome} type="button" className="gal-tag" style={cor(m.fr)} title={`Tirar ${m.nome}`} aria-label={`Tirar ${m.nome}`} onClick={() => { setAviso(''); onEscolher(m.fr, m.nome, false); }}>
                {m.nome} <span aria-hidden="true">✕</span>
              </button>
            ))
            : <span className="mute">Ninguém ainda.</span>}
        </div>
        <div className="gal-acoes">
          <button type="button" className="btn main" id={pre + 'Pronto'} disabled={!minhas.length} onClick={onConfirmar}>{rotulo}</button>
        </div>
      </footer>
    </dialog>
  );
}

/** A fase de escolher inteira: a janela abre sozinha; fora dela, o que já marquei, quem falta e o botão do host. */
export function EscolherFase({ v, prontos, onPronto, chamada, nota, seguir, dica, ...p }: EscolhaProps & {
  v: RoomView; prontos: string[]; onPronto: (pronto: boolean) => void; chamada: string; nota: ReactNode; seguir: string; dica: string;
}) {
  const { host, sozinho } = useMesa();
  const pronto = prontos.includes(v.me);
  // quem volta (recarregou a página) já pronto cai direto na espera
  const [aberta, setAberta] = useState(!pronto);
  const faltam = v.players.filter(j => !prontos.includes(j.id));
  return (
    <div className="stack" id={p.pre + 'Espera'}>
      <div className="panel stack">
        <h2 style={{ margin: 0 }}>{pronto ? 'Escolha feita!' : chamada}</h2>
        <p style={{ margin: 0 }}>{nota}</p>
        {!sozinho && (
          <p className="mute" style={{ margin: 0 }} role="status" id={p.pre + 'Faltam'}>
            {prontos.length} de {v.players.length} prontos.{faltam.length > 0 && ` Falta: ${faltam.map(j => j.name + (j.online ? '' : ' (fora do ar)')).join(', ')}.`}
          </p>
        )}
        {p.minhas.length > 0 && (
          <ul className="gal-meus" id={p.pre + 'Minhas'}>
            {p.minhas.map(m => <li key={m.fr + m.nome} style={cor(m.fr)}><b>{m.nome}</b> <span className="mute">{label(m.fr)}</span></li>)}
          </ul>
        )}
        <div className="bar" style={{ margin: 0 }}>
          <button type="button" className={'btn' + (pronto ? '' : ' main')} id={p.pre + 'Abrir'} onClick={() => { if (pronto) onPronto(false); setAberta(true); }}>
            {pronto ? 'Mudar minha escolha' : p.minhas.length ? 'Continuar escolhendo' : 'Abrir os personagens'}
          </button>
          {v.me === v.hostId && <button type="button" className="btn" id={p.pre + 'Seguir'} title={dica} onClick={host.skip}>{seguir}</button>}
        </div>
      </div>
      {aberta && <JanelaEscolha {...p} rotulo={p.x > 1 ? `Pronto (${p.minhas.length} de ${p.x})` : 'Pronto'} onConfirmar={() => { onPronto(true); setAberta(false); }} onFechar={() => setAberta(false)} />}
    </div>
  );
}
