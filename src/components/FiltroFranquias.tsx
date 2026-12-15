// Filtro por franquia (gerações do Pokémon, partes do JoJo...) na configuração dos modos que sorteiam personagens:
// Desenho, Campeonato, Draft e Ranking (sala online e sozinho). Uma linha pequena com um botão por franquia que tem
// filtro ("Pokémon: gerações I e III ▾"); o botão abre as opções daquela franquia, uma faceta por linha, como o recorte
// do Adivinha. O catálogo da franquia (o mesmo da aba Catálogo) é pedido quando o filtro está ligado ou é aberto.
import { useEffect, useState, type CSSProperties } from 'react';
import './filtroFranquias.css';
import { app, frColor, label, useApp } from '../state/app';
import { catalogo } from '../catalog/store';
import { alternarValor, comFaceta, facetasDe, ligadoNoFiltro, temFacetas, textoFiltros, type Faceta, type Filtros } from '../filtros/facetas';
import { comFiltro, contagemComFiltro } from '../filtros/listas';
import { catalogosProntos, pedirCatalogos, useCatalogos } from '../filtros/catalogos';

const pers = (n: number) => `${n} ${n === 1 ? 'personagem entra' : 'personagens entram'}`;

/** As facetas da franquia com o catálogo que já chegou (carregando ou sem catálogo: nenhuma). */
function facetasAgora(fr: string): Faceta[] {
  const c = catalogo(fr);
  return c && c !== 'carregando' ? facetasDe(fr, c) : [];
}

/**
 * "gerações I e III"; com mais da metade ligada, o que ficou de fora, que é mais curto ("menos Parte 3"). Uma faceta
 * por vez, separadas por "; ". "carregando…" enquanto o catálogo não chega; '' = a franquia está sem filtro.
 */
function textoDaFranquia(fr: string, filtros: Filtros | null | undefined): string {
  const porFaceta = filtros?.[fr];
  if (!porFaceta) return '';
  const c = catalogo(fr);
  if (c === undefined || c === 'carregando') return 'carregando…';
  const partes = facetasDe(fr, c).flatMap(fa => {
    const ligados = (porFaceta[fa.id] ?? []).filter(v => fa.valores.some(x => x.id === v));
    if (!ligados.length || ligados.length >= fa.valores.length) return [];
    const fora = fa.valores.map(v => v.id).filter(v => !ligados.includes(v));
    const so = (l: string[]) => textoFiltros(fr, { [fr]: { [fa.id]: l } }, [fa]);
    return [ligados.length > fora.length ? `menos ${so(fora)}` : so(ligados)];
  });
  return partes.join('; ') || 'com filtro';
}
/** Até quantas franquias com filtro aparecem direto; com mais, as sem filtro ficam atrás de um botão. */
const SEMPRE = 4;
/** "Todas" (Gerações, Partes) ou "Todos" (Jogos, Tipos). */
const todas = (rotulo: string) => (/os$/i.test(rotulo) ? 'Todos' : 'Todas');

/**
 * Pro resumo da barra de começar: " · Pokémon: geração I · JoJo: Parte 4" (só as franquias de `frs` com filtro);
 * '' = sem filtro. Quem chama se redesenha com useCatalogos, pro texto aparecer quando o catálogo chegar.
 */
export function resumoDoFiltro(frs: readonly string[], filtros: Filtros | null | undefined): string {
  return comFiltro(frs, filtros).map(fr => ` · ${label(fr)}: ${textoDaFranquia(fr, filtros)}`).join('');
}

/**
 * `frs`: as franquias escolhidas no modo (só as que têm facetas ganham filtro). `aviso`: texto do modo quando o filtro
 * deixa poucos personagens (recebe quantos entram de cada franquia de `frs` e quais estão filtradas); só é chamado com
 * algum filtro ligado. Sem franquia com filtro: nada.
 */
export function FiltroFranquias({ id, frs, filtros, onMudar, disabled, aviso }: {
  id: string;
  frs: readonly string[];
  filtros: Filtros | null | undefined;
  onMudar: (f: Filtros) => void;
  disabled?: boolean;
  aviso?: (contagem: Record<string, number>, filtradas: string[]) => string;
}) {
  useApp();
  useCatalogos();
  const [aberta, setAberta] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const com = frs.filter(temFacetas);
  const filtradas = comFiltro(frs, filtros);
  const abertaOk = aberta && com.includes(aberta) ? aberta : null;
  // pede o catálogo de quem está filtrado (pro texto, a contagem e o host poder começar) e de quem foi aberto
  const pedir = [...new Set([...filtradas, ...(abertaOk ? [abertaOk] : [])])].join(',');
  useEffect(() => { if (pedir) void pedirCatalogos(pedir.split(',')); }, [pedir]);
  if (!com.length) return null;
  const f = filtros ?? {};
  const contagem = contagemComFiltro(frs, app.lists, f, catalogosProntos(frs));
  // aviso só com todos os catálogos filtrados já carregados (antes disso a contagem ainda é a lista inteira)
  const prontos = filtradas.every(fr => { const c = catalogo(fr); return c !== undefined && c !== 'carregando'; });
  const nota = filtradas.length && prontos && aviso ? aviso(contagem, filtradas) : '';
  // muitas franquias (Campeonato com todas marcadas): só as filtradas e a aberta, e um botão pras outras
  const recolhe = com.length > SEMPRE;
  const visiveis = recolhe && !todas ? com.filter(fr => filtradas.includes(fr) || fr === abertaOk) : com;
  const escondidas = com.length - visiveis.length;
  return (
    <div className="fr-filtro" id={id}>
      <div className="fr-filtro-linha" role="group" aria-label="Filtrar por franquia">
        <span className="mute">Filtrar:</span>
        {visiveis.map(fr => {
          const txt = textoDaFranquia(fr, f);
          return (
            <button key={fr} type="button" id={`${id}_${fr}`} data-fr={fr} className={'fr-filtro-pill' + (txt ? ' on' : '')}
              style={{ ['--c' as string]: frColor(fr) } as CSSProperties} aria-expanded={abertaOk === fr} aria-controls={abertaOk === fr ? id + 'Painel' : undefined}
              onClick={() => setAberta(abertaOk === fr ? null : fr)}>
              <span className="dot" aria-hidden="true" />{label(fr)}: <b>{txt || 'tudo'}</b><span className="seta" aria-hidden="true">▾</span>
            </button>
          );
        })}
        {recolhe && (escondidas > 0 || todas) && (
          <button type="button" className="fr-filtro-mais" id={id + 'Mais'} aria-expanded={todas} onClick={() => setTodas(!todas)}>
            {todas ? 'mostrar menos' : visiveis.length ? `+ ${escondidas} ${escondidas === 1 ? 'outra' : 'outras'}` : `escolher entre ${escondidas} franquias`}
          </button>
        )}
      </div>
      {abertaOk && <Painel id={id} fr={abertaOk} filtros={f} onMudar={onMudar} disabled={disabled} n={contagem[abertaOk] ?? 0} />}
      {nota && <p className="note" id={id + 'Aviso'}>{nota}</p>}
    </div>
  );
}

/** As opções de uma franquia: um chip por valor de cada faceta (com quantos personagens têm), "Todas" e quantos entram. */
function Painel({ id, fr, filtros, onMudar, disabled, n }: {
  id: string; fr: string; filtros: Filtros; onMudar: (f: Filtros) => void; disabled?: boolean; n: number;
}) {
  const c = catalogo(fr);
  const facetas = facetasAgora(fr);
  const estilo = { ['--c' as string]: frColor(fr) } as CSSProperties;
  if (c === undefined || c === 'carregando') {
    return <div className="fr-filtro-painel" id={id + 'Painel'} data-fr={fr} style={estilo}><p className="mute">Carregando as informações de {label(fr)}…</p></div>;
  }
  if (!facetas.length) {
    return (
      <div className="fr-filtro-painel" id={id + 'Painel'} data-fr={fr} style={estilo}>
        <p className="mute">Não consegui carregar as informações de {label(fr)} pra filtrar.</p>
        {filtros[fr] && <button type="button" className="btn mini" id={id + 'Tirar'} disabled={disabled}
          onClick={() => { const { [fr]: _, ...resto } = filtros; onMudar(resto); }}>Tirar o filtro</button>}
      </div>
    );
  }
  return (
    <div className="fr-filtro-painel" id={id + 'Painel'} data-fr={fr} style={estilo}>
      {facetas.map(fa => {
        const ligados = fa.valores.filter(v => ligadoNoFiltro(filtros, fr, fa.id, v.id)).length;
        return (
          <div key={fa.id} className="fr-filtro-faceta" role="group" aria-label={fa.rotulo} data-faceta={fa.id}>
            <span className="mute">{fa.rotulo}:</span>
            {fa.valores.map(v => {
              const on = ligadoNoFiltro(filtros, fr, fa.id, v.id);
              const ultimo = on && ligados === 1;
              return (
                <button key={v.id} type="button" data-valor={v.id} aria-pressed={on} className={'fr-filtro-tg' + (on ? ' on' : '')}
                  disabled={disabled || ultimo} title={ultimo ? 'Pelo menos uma fica ligada' : undefined}
                  onClick={() => onMudar(alternarValor(filtros, fr, fa, v.id))}>
                  <span className="ck" aria-hidden="true">{on ? '✓' : ''}</span><span className="rt">{v.rotulo}</span><small>{v.n}</small>
                </button>
              );
            })}
            <button type="button" className="btn mini" data-todas={fa.id} disabled={disabled || !filtros[fr]?.[fa.id]}
              onClick={() => onMudar(comFaceta(filtros, fr, fa.id, null))}>{todas(fa.rotulo)}</button>
          </div>
        );
      })}
      <span className="fr-filtro-n" id={id + 'N'}>{pers(n)}</span>
    </div>
  );
}
