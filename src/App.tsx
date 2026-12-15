import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp, setMode, statusItens, label, type Mode } from './state/app';
import { Duel } from './modes/duel/Duel';
import { Trio } from './modes/trio/Trio';
import { Quartet } from './modes/quartet/Quartet';
import { Cup } from './modes/cup/Cup';
import { Rank } from './modes/rank/Rank';
import { Stats } from './modes/stats/Stats';
import { Online } from './modes/online/Online';
import { Customs } from './modes/customs/Customs';
import { Catalog } from './modes/catalog/Catalog';
import { Autobatalha } from './modes/autobatalha/Autobatalha';
import { Adivinha } from './modes/adivinha/Adivinha';

const TABS: [Mode, string][] = [['duel', 'Duelo'], ['trio', 'Trio'], ['quartet', 'Quarteto'], ['cup', 'Campeonato'], ['rank', 'Ranking'], ['stats', 'Placar'], ['customs', 'Personalizar'], ['catalog', 'Catálogo'], ['autobatalha', 'Autobatalha'], ['adivinha', 'Adivinha'], ['online', 'Online']];

export function App() {
  const app = useApp();
  return (
    <div className="wrap">
      <header>
        <h1>Quem Você Prefere</h1>
        <Franquias />
      </header>
      <Abas mode={app.mode} />
      <Duel />
      <Trio />
      <Quartet />
      <Cup />
      <Rank />
      <Stats />
      <Customs />
      <Catalog />
      <Autobatalha />
      <Adivinha />
      <Online />
    </div>
  );
}

/**
 * Faixa das franquias: o nome de cada uma na cor dela e quantos personagens carregou ("carregando", "falhou").
 * O texto do #status continua "Pokémon: 1270 · Digimon: 1488 · …". No celular fica numa linha só, que rola de lado;
 * o botão abre a lista inteira. O Sujimon (#h1suji, nome de quando ficava no título) some se a lista dele não vier.
 */
function Franquias() {
  const [aberta, setAberta] = useState(false);
  const itens = statusItens();
  return (
    <div className={'frs' + (aberta ? ' aberta' : '')}>
      <div id="status">
        {itens.map(([k, v], i) => (
          <Fragment key={k}>
            {i > 0 && <span className="sep"> · </span>}
            <span className="st-fr" data-fr={k} id={k === 'sujimon' ? 'h1suji' : undefined} style={{ ['--c' as string]: `var(--${k})` }}>
              <b>{label(k)}</b>: <span className={typeof v === 'number' ? 'n' : 'n ' + v}>{v}</span>
            </span>
          </Fragment>
        ))}
      </div>
      <button type="button" className="frs-mais" aria-expanded={aberta} aria-controls="status"
        aria-label={aberta ? 'Recolher a lista de franquias' : 'Ver todas as franquias'} onClick={() => setAberta(!aberta)}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  );
}

/**
 * Abas dos modos numa linha só. Onde não cabem (celular), a faixa rola de lado: a aba aberta fica sempre à vista e
 * as bordas esmaecem do lado em que ainda tem aba escondida.
 */
function Abas({ mode }: { mode: Mode }) {
  const ref = useRef<HTMLElement>(null);
  // direto no DOM (sem estado): rolar a faixa não precisa redesenhar o site
  const medir = useCallback(() => {
    const n = ref.current;
    if (!n) return;
    n.classList.toggle('mais-esq', n.scrollLeft > 4);
    n.classList.toggle('mais-dir', n.scrollLeft + n.clientWidth < n.scrollWidth - 4);
  }, []);
  // traz a aba aberta pro meio da faixa (só a faixa rola; a página fica onde está)
  const centrar = useCallback(() => {
    const n = ref.current, b = n?.querySelector<HTMLElement>('button.on');
    if (n && b) n.scrollLeft = b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2;
    medir();
  }, [medir]);
  useLayoutEffect(centrar, [mode, centrar]);
  useEffect(() => {
    window.addEventListener('resize', centrar);
    // a fonte do título chega depois e muda a largura das abas
    document.fonts?.ready.then(centrar, () => {});
    return () => window.removeEventListener('resize', centrar);
  }, [centrar]);
  return (
    <nav ref={ref} aria-label="Modos" onScroll={medir}>
      {TABS.map(([m, t]) => <button key={m} data-mode={m} className={mode === m ? 'on' : undefined} aria-current={mode === m ? 'page' : undefined} onClick={() => setMode(m)}>{t}</button>)}
    </nav>
  );
}
