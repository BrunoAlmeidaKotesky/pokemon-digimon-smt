// Campo de texto livre com os nomes da franquia como sugestão (o mesmo autocompletar do chute do Adivinha), pro
// chute do Ao vivo e pro "o que é isso?" do Telefone sem fio. Sem sugestão que sirva, o texto vai como foi escrito.
import { useMemo, useState } from 'react';
import type { Entry } from '../../types';
import { app, frStyle, label, useApp } from '../../state/app';
import { sugerir } from '../../adivinha/pool';
import { Miniatura } from '../adivinha/comum';

const NENHUM: ReadonlySet<string> = new Set();
const SEM_POOL: Entry[] = [];
const pools = new Map<string, { listas: unknown[]; pool: Entry[] }>();

/** Os personagens das franquias (cada nome uma vez). Fica guardado enquanto as listas forem as mesmas. */
function poolDe(frs: readonly string[]): Entry[] {
  const listas = frs.map(fr => app.lists[fr]);
  const chave = frs.join('|');
  const c = pools.get(chave);
  if (c && c.listas.every((x, i) => x === listas[i])) return c.pool;
  const vistos = new Set<string>();
  const pool: Entry[] = [];
  frs.forEach((fr, i) => {
    for (const it of listas[i] ?? []) {
      if (vistos.has(it.name)) continue;
      vistos.add(it.name);
      pool.push({ ...it, fr });
    }
  });
  pools.set(chave, { listas, pool });
  return pool;
}

/**
 * Setas escolhem a sugestão; Enter (ou clique) usa a marcada (a primeira, se nenhuma foi marcada); Esc fecha a lista,
 * e aí o Enter manda o texto como está. Sem sugestão, o Enter segue pro formulário (manda o texto).
 * `escolher` recebe o nome da sugestão: o Ao vivo chuta direto, o Telefone põe no campo.
 */
export function CampoNome({ id, frs, valor, mudar, escolher, ligado = true, acima, placeholder, rotulo, max, disabled, autoFocus }: {
  id: string;
  /** de onde vêm as sugestões */
  frs: readonly string[];
  valor: string;
  mudar: (v: string) => void;
  escolher: (nome: string) => void;
  /** false = campo comum, sem sugestão (ex.: quem já acertou só conversa) */
  ligado?: boolean;
  /** a lista abre pra cima (campo no pé de um painel) */
  acima?: boolean;
  placeholder: string;
  rotulo: string;
  max: number;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  useApp(); // as listas chegando
  const [sel, setSel] = useState(0);
  const [aberto, setAberto] = useState(false);
  const pool = ligado ? poolDe(frs) : SEM_POOL;
  const sugs = useMemo(() => (ligado ? sugerir(pool, valor, NENHUM, 6) : []), [ligado, pool, valor]);
  const marcada = Math.min(sel, Math.max(0, sugs.length - 1));
  const mostra = ligado && aberto && !disabled && valor.trim() !== '' && sugs.length > 0;
  const varias = frs.length > 1;
  const usar = (nome: string) => { setAberto(false); setSel(0); escolher(nome); };
  return (
    <div className="nm-campo">
      <input id={id} type="text" role={ligado ? 'combobox' : undefined} aria-label={rotulo} aria-autocomplete={ligado ? 'list' : undefined}
        aria-controls={ligado ? id + 'Lista' : undefined} aria-expanded={ligado ? mostra : undefined}
        aria-activedescendant={mostra ? `${id}Op${marcada}` : undefined}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} maxLength={max} autoFocus={autoFocus}
        value={valor} disabled={disabled} placeholder={placeholder}
        onChange={e => { mudar(e.target.value); setSel(0); setAberto(true); }}
        onFocus={() => setAberto(true)} onBlur={() => setAberto(false)}
        onKeyDown={e => {
          if (!mostra) {
            if (e.key === 'ArrowDown' && ligado) setAberto(true);
            return;
          }
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(marcada + 1, sugs.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(marcada - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); usar(sugs[marcada]!.name); }
          else if (e.key === 'Escape') { e.preventDefault(); setAberto(false); }
        }} />
      {mostra && (
        <ul className={'adv-sug nm-sug' + (acima ? ' acima' : '')} id={id + 'Lista'} role="listbox" aria-label="Sugestões">
          {sugs.map((it, i) => (
            <li key={it.fr + ':' + it.name} id={`${id}Op${i}`} role="option" aria-selected={i === marcada} className={i === marcada ? 'on' : undefined} data-nome={it.name}
              onMouseDown={e => { e.preventDefault(); usar(it.name); }} onMouseEnter={() => setSel(i)}>
              <Miniatura it={it} /><span className="nm">{it.name}</span>{varias && <span className="fr" style={frStyle(it.fr)} data-fr={it.fr}>{label(it.fr)}</span>}
            </li>
          ))}
          <li className="nm-dica" aria-hidden="true" onMouseDown={e => e.preventDefault()}>Enter usa a marcada · Esc manda o que você escreveu</li>
        </ul>
      )}
    </div>
  );
}
