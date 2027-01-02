import { Fragment, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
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
import { Paleta } from './modes/paleta/Paleta';
import { AbaBolinhas } from './modes/bolinhas/Aba';
import { AbaFutebol } from './modes/futebol/Aba';

const TABS: [Mode, string][] = [['duel', 'Duelo'], ['trio', 'Trio'], ['quartet', 'Quarteto'], ['cup', 'Campeonato'], ['rank', 'Ranking'], ['stats', 'Placar'], ['customs', 'Personalizar'], ['catalog', 'Catálogo'], ['autobatalha', 'Autobatalha'], ['adivinha', 'Adivinha'], ['paleta', 'Paleta'], ['bolinhas', 'Bolinhas'], ['futebol', 'Futebol'], ['online', 'Online']];

export function App() {
  const app = useApp();
  return (
    <div className="wrap">
      <header>
        <h1>Quem Você Prefere</h1>
        <AvisoCarga />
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
      <Paleta />
      <AbaBolinhas />
      <AbaFutebol />
      <Online />
    </div>
  );
}

/**
 * O cabeçalho é só o título. A lista das franquias ("Pokémon: 1270 · Digimon: 1488 · …") fica no #status, fora da
 * tela (leitor de tela e testes leem); na tela aparece um aviso só quando alguma franquia está carregando ou não
 * carregou. O Sujimon (#h1suji) some da lista se a dele não vier.
 */
function AvisoCarga() {
  const itens = statusItens();
  const carregando = itens.filter(([, v]) => v === 'carregando').map(([k]) => label(k));
  const falhou = itens.filter(([, v]) => v === 'falhou').map(([k]) => label(k));
  return (
    <>
      <div id="status" className="so-leitor">
        {itens.map(([k, v], i) => (
          <Fragment key={k}>
            {i > 0 && ' · '}
            <span className="st-fr" data-fr={k} id={k === 'sujimon' ? 'h1suji' : undefined}>{label(k)}: {v}</span>
          </Fragment>
        ))}
      </div>
      {(carregando.length > 0 || falhou.length > 0) && (
        <p className="aviso-carga" id="avisoCarga" role="status">
          {carregando.length > 0 && <span>Carregando {lista(carregando)}…</span>}
          {falhou.length > 0 && <span className="falhou">Não deu pra carregar {lista(falhou)}: recarregue a página pra tentar de novo.</span>}
        </p>
      )}
    </>
  );
}
const lista = (ns: string[]) => (ns.length <= 1 ? ns.join('') : ns.slice(0, -1).join(', ') + ' e ' + ns.at(-1));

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
    // a faixa muda de tamanho com a janela, e some durante a corrida de bolinhas: na volta, a rolagem recomeça do zero
    const ro = new ResizeObserver(centrar);
    if (ref.current) ro.observe(ref.current);
    // a fonte do título chega depois e muda a largura das abas
    document.fonts?.ready.then(centrar, () => {});
    return () => ro.disconnect();
  }, [centrar]);
  return (
    <nav ref={ref} aria-label="Modos" onScroll={medir}>
      {TABS.map(([m, t]) => <button key={m} data-mode={m} className={mode === m ? 'on' : undefined} aria-current={mode === m ? 'page' : undefined} onClick={() => setMode(m)}>{t}</button>)}
    </nav>
  );
}
