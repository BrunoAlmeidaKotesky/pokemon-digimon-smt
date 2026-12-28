// Grade de escolher personagens de uma franquia, com busca, os filtros do catálogo (geração, tipo, parte...) e "Só os
// escolhidos": a do Top da galera e a do Time dos sonhos. Quem usa diz quem está marcado, quem já está ocupado (com o
// motivo, que aparece na carta) e o que fazer no clique. O estilo é o da janela do Top da galera (galera.css).
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import './galera.css';
import { filtrarGrade, gradeVazia, opcoesGrade, temFiltroGrade, type FiltroGrade } from '../../online/galera-grade';
import { app, label } from '../../state/app';
import { resolve } from '../../sources/resolve';
import { resolveImg } from '../../customs/store';
import { isCustomKey } from '../../customs/model';
import { catalogo, pedirCatalogo } from '../../catalog/store';
import { montarLinhas, type Linha } from '../../catalog/model';
import { facetasDe, type Filtros } from '../../filtros/facetas';
import { listaComFiltro } from '../../filtros/listas';
import { useCatalogos } from '../../filtros/catalogos';

const pers = (n: number) => `${n} ${n === 1 ? 'personagem' : 'personagens'}`;
/** Quantos aparecem de cada vez (o resto entra ao rolar). */
const PAGINA = 60;
/** "Todas as gerações", "Todos os jogos". */
const todos = (rotulo: string) => (/(os|res|ntes)$/i.test(rotulo) ? 'Todos os ' : 'Todas as ') + rotulo.toLowerCase();

export interface GradeProps {
  fr: string;
  /** busca e filtros desta franquia (quem usa guarda, pra trocar de aba e voltar sem perder) */
  f: FiltroGrade;
  onFiltro: (f: FiltroGrade) => void;
  /** filtro por franquia da configuração do modo: só quem o host deixou entrar aparece */
  filtrosDaSala: Filtros | undefined;
  /** nomes marcados (a carta fica apertada) */
  marcados: ReadonlySet<string>;
  /** nomes já usados em outro lugar, com o motivo curto que aparece na carta ("Líder") */
  ocupados?: ReadonlyMap<string, string>;
  /** cheia: as cartas não marcadas ficam apagadas */
  cheia?: boolean;
  /** precisa ser estável (as cartas não redesenham à toa) */
  onEscolher: (nome: string, on: boolean) => void;
  /** aviso no lugar da contagem */
  aviso?: string;
  /** prefixo dos ids (onGal, onTim) */
  pre: string;
  /** texto do botão "Só os escolhidos" */
  soMeusTexto?: string;
}

export function Grade({ fr, f, onFiltro, filtrosDaSala, marcados, ocupados, cheia = false, onEscolher, aviso = '', pre, soMeusTexto = 'Só os escolhidos' }: GradeProps) {
  useCatalogos();
  const fixa = !isCustomKey(fr);
  useEffect(() => { if (fixa) void pedirCatalogo(fr); }, [fr, fixa]);
  const c = fixa ? catalogo(fr) : null;
  const cat = c && c !== 'carregando' ? c : null;
  const carregou = c !== undefined && c !== 'carregando';
  const crua = app.lists[fr];
  // só quem o host deixou entrar (filtro por franquia da configuração)
  const lista = crua ? listaComFiltro(fr, crua, filtrosDaSala, cat) : null;
  const linhas = useMemo(() => montarLinhas(lista ?? [], cat), [lista, cat]);
  const facetas = useMemo(() => facetasDe(fr, cat), [fr, cat]);
  const opcoes = useMemo(() => opcoesGrade(fr, linhas, facetas, { q: '', facetas: f.facetas }, cat), [fr, linhas, facetas, f.facetas, cat]);
  const [soMeus, setSoMeus] = useState(false);
  const [mostrar, setMostrar] = useState(PAGINA);
  const q = useDeferredValue(f.q);
  const achados = useMemo(() => filtrarGrade(fr, linhas, { q, facetas: f.facetas }, cat), [fr, linhas, q, f.facetas, cat]);
  const vistos = soMeus ? achados.filter(l => marcados.has(l.nome) || !!ocupados?.has(l.nome)) : achados;

  // filtro novo: volta pro começo da grade
  const rolo = useRef<HTMLDivElement>(null);
  const mudar = (p: Partial<FiltroGrade>) => {
    onFiltro({ ...f, ...p });
    setMostrar(PAGINA);
    rolo.current?.scrollTo({ top: 0 });
  };
  // o fim da grade apareceu: mais uma página
  const fim = useRef<HTMLDivElement>(null);
  const temMais = vistos.length > mostrar;
  useEffect(() => {
    const el = fim.current;
    if (!el || !temMais) return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setMostrar(n => n + PAGINA); }, { root: rolo.current, rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [temMais, mostrar]);

  return (
    <>
      <div className="gal-filtros">
        <input type="search" id={pre + 'Busca'} placeholder={`Buscar em ${label(fr)}`} aria-label={`Buscar em ${label(fr)}`}
          value={f.q} onChange={e => mudar({ q: e.target.value })} />
        {opcoes.map(fa => (
          <select key={fa.id} data-faceta={fa.id} aria-label={fa.rotulo} className={f.facetas[fa.id] ? 'on' : ''} value={f.facetas[fa.id] ?? ''}
            onChange={e => mudar({ facetas: { ...f.facetas, [fa.id]: e.target.value } })}>
            <option value="">{todos(fa.rotulo)}</option>
            {fa.valores.map(o => <option key={o.id} value={o.id}>{o.rotulo} ({o.n})</option>)}
          </select>
        ))}
        <button type="button" className={'btn mini gal-so' + (soMeus ? ' on' : '')} id={pre + 'SoMeus'} aria-pressed={soMeus} onClick={() => setSoMeus(!soMeus)}>{soMeusTexto}</button>
        {(temFiltroGrade(f) || soMeus) && <button type="button" className="btn mini" id={pre + 'Limpar'} onClick={() => { mudar(gradeVazia()); setSoMeus(false); }}>Limpar</button>}
      </div>
      <p className="gal-conta" role="status" id={pre + 'Conta'}>
        {aviso ? <b className="gal-aviso">{aviso}</b> : lista ? (vistos.length === linhas.length ? pers(linhas.length) : `${vistos.length} de ${pers(linhas.length)}`) : ''}
      </p>
      <div className="gal-rolo" ref={rolo} role="tabpanel" aria-label={label(fr)}>
        {!lista ? (
          <p className="mute gal-vazio">{app.st[fr] === 'falhou' ? `A lista de ${label(fr)} não carregou neste aparelho. Recarregue a página pra tentar de novo: você volta pra sala com o que já marcou.` : `Carregando ${label(fr)}…`}</p>
        ) : !vistos.length ? (
          <p className="mute gal-vazio" id={pre + 'Nada'}>{soMeus && !marcados.size && !ocupados?.size ? `Você ainda não escolheu ninguém de ${label(fr)}.` : 'Ninguém com essa busca e esses filtros.'}</p>
        ) : (
          <ul className={'gal-grade' + (cheia ? ' cheia' : '')} id={pre + 'Grade'} data-fr={fr}>
            {vistos.slice(0, mostrar).map(l => <Personagem key={l.nome} l={l} on={marcados.has(l.nome)} tag={ocupados?.get(l.nome) ?? ''} buscar={carregou} onEscolher={onEscolher} />)}
          </ul>
        )}
        <div ref={fim} />
      </div>
    </>
  );
}

const Personagem = memo(function Personagem({ l, on, tag, buscar, onEscolher }: { l: Linha; on: boolean; tag: string; buscar: boolean; onEscolher: (nome: string, on: boolean) => void }) {
  const it = l.item;
  const [achou, setAchou] = useState('');
  const [falhou, setFalhou] = useState<string[]>([]);
  // Digimon vem sem imagem na lista: a do catálogo, ou o detalhe da API (só depois de o catálogo chegar)
  const semImagem = !it.img && !l.imgFonte && !!it.href;
  useEffect(() => {
    if (!buscar || !semImagem) return;
    let vivo = true;
    void resolve(it).then(x => { if (vivo) setAchou(x.img); });
    return () => { vivo = false; };
  }, [buscar, semImagem, it]);
  const src = [it.img, l.imgFonte, achou].map(s => (s ? resolveImg(s) : '')).find(s => s && !falhou.includes(s));
  return (
    <li>
      <button type="button" className={'gal-p' + (on ? ' on' : '') + (tag ? ' ocupado' : '')} aria-pressed={on} data-nome={l.nome} data-tag={tag || undefined} onClick={() => onEscolher(l.nome, !on)}>
        <span className="im">{src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFalhou(x => [...x, src])} /> : <span className="mute">{l.nome.slice(0, 1)}</span>}</span>
        <span className="nm">{l.nome}</span>
        {tag && <span className="gal-ocupado">{tag}</span>}
        {on && <span className="ck" aria-hidden="true">✓</span>}
      </button>
    </li>
  );
});
