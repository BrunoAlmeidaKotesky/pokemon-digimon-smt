// Os comandos do futebol por aparelho, com e sem a bola, e a troca dos botões do controle de videogame. O controle tem
// poucos botões que se combinam; o teclado e a tela têm um pra cada coisa.
import { useEffect, useState, type ReactNode } from 'react';
import './campo.css';
import { BOTOES, type Botao } from '../../futebol/tipos';
import { estadoDoControle, guardarMapa, NOME_TECLA, useControlesLigados, useMapa } from './controles';
import { botaoApertado, BOTAO_PAUSA, FUNCOES, MAPA_PADRAO, NOME_MARCA, remapear, rotuloBotao, type Funcao, type Marca } from './gamepad';

interface Nome { com: string; sem: string; /** no botão da tela */ curtoCom: string; curtoSem: string }
export const NOME_COMANDO: Record<Botao, Nome> = {
  passe: { com: 'Passe rasteiro (segure pra ir mais longe)', sem: 'Pressionar quem está com a bola (segure)', curtoCom: 'Passe', curtoSem: 'Pressão' },
  chute: { com: 'Chute (segure pra dar força)', sem: 'Carrinho; bola no alto: cabeceio, voleio ou bicicleta', curtoCom: 'Chute', curtoSem: 'Carrinho' },
  lancar: { com: 'Lançamento ou cruzamento pelo alto', sem: 'Bote em pé', curtoCom: 'Lançar', curtoSem: 'Bote' },
  enfiada: { com: 'Enfiada na frente do companheiro', sem: 'Goleiro sai do gol (segure)', curtoCom: 'Enfiada', curtoSem: 'Goleiro' },
  drible: { com: 'Drible: de lado, corte; pra frente, caneta; pra trás, giro', sem: '', curtoCom: 'Drible', curtoSem: 'Drible' },
  chapeu: { com: 'Chapéu', sem: '', curtoCom: 'Chapéu', curtoSem: 'Chapéu' },
  correr: { com: 'Correr (gasta fôlego)', sem: 'Correr (gasta fôlego)', curtoCom: 'Correr', curtoSem: 'Correr' },
  trocar: { com: 'Vale como efeito', sem: 'Trocar de jogador', curtoCom: 'Efeito', curtoSem: 'Trocar' },
  efeito: { com: 'Com chute: colocado, com curva. Com passe: tabela', sem: '', curtoCom: 'Efeito', curtoSem: 'Trocar' },
};
const ORDEM_TECLAS = Object.keys(BOTOES) as Botao[];
/** nome de cada botão na hora de trocar */
const NOME_FUNCAO: Record<Funcao, string> = {
  chutar: 'Chute', tocar: 'Passe', adiantar: 'Empurrar a bola e bote', alto: 'Pelo alto e trocar', postura: 'Proteger e cercar', correr: 'Correr',
  roubar: 'Carrinho', mergulhar: 'Enfiada e goleiro', trocar: 'Trocar de jogador',
};
type Combina = readonly [botoes: readonly Funcao[], texto: string];
const COM_BOLA: readonly Combina[] = [
  [['chutar'], 'Chute (segure pra dar força)'],
  [['postura', 'chutar'], 'Chute colocado, com curva'],
  [['tocar'], 'Passe rasteiro (segure pra ir mais longe)'],
  [['tocar', 'adiantar'], 'Toque curto, na hora'],
  [['alto', 'tocar'], 'Lançamento ou cruzamento'],
  [['postura', 'tocar'], 'Tabela: passa e corre pra receber'],
  [['mergulhar'], 'Enfiada; bola no alto: cabeceio ou voleio'],
  [['adiantar'], 'Empurrar a bola e correr atrás'],
  [['alto', 'adiantar'], 'Chapéu'],
  [['postura'], 'Proteger a bola (segure; anda devagar)'],
  [['postura', 'adiantar'], 'Drible: de lado, corte; pra frente, caneta; pra trás, giro'],
];
const SEM_BOLA: readonly Combina[] = [
  [['roubar'], 'Carrinho'],
  [['adiantar'], 'Bote em pé'],
  [['postura'], 'Cercar (segure; sem direção, acompanha sozinho)'],
  [['mergulhar'], 'Goleiro sai do gol (segure)'],
  [['alto'], 'Trocar de jogador'],
  [['trocar'], 'Trocar de jogador, mesmo com o passe a caminho'],
];
const MARCAS: Marca[] = ['xbox', 'playstation', 'nintendo', 'generico'];

export function AjudaControles() {
  const ligados = useControlesLigados(), mapa = useMapa();
  const [escolhida, setEscolhida] = useState<Marca | null>(null);
  const marca = escolhida ?? ligados[0]?.marca ?? 'xbox';
  const [trocando, setTrocando] = useState<Funcao | null>(null);

  useEffect(() => {
    if (!trocando) return;
    let id = 0, solto = false;
    const ler = () => {
      const n = ligados.map(c => estadoDoControle(c.indice)).reduce((a, g) => (a >= 0 || !g ? a : botaoApertado(g)), -1);
      // espera soltar o que já estava apertado
      if (n < 0) solto = true;
      else if (solto) { guardarMapa(remapear(mapa, trocando, n)); setTrocando(null); return; }
      id = requestAnimationFrame(ler);
    };
    id = requestAnimationFrame(ler);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setTrocando(null); } };
    addEventListener('keydown', esc, true);
    return () => { cancelAnimationFrame(id); removeEventListener('keydown', esc, true); };
  }, [trocando, ligados, mapa]);

  const padrao = FUNCOES.every(f => mapa[f] === MAPA_PADRAO[f]);
  const tecla = (f: Funcao) => <kbd>{rotuloBotao(marca, mapa[f])}</kbd>;
  const lista = (titulo: string, linhas: readonly Combina[], mais?: ReactNode) => (
    <table>
      <caption>{titulo}</caption>
      <tbody>
        {linhas.map(([bs, texto]) => (
          <tr key={texto}><th scope="row">{bs.map((f, i) => <span key={f}>{i > 0 && ' + '}{tecla(f)}</span>)}</th><td>{texto}</td></tr>
        ))}
        {mais}
      </tbody>
    </table>
  );
  const doControle = (
    <section key="controle" className="stack" aria-label="No controle de videogame">
      <h3>Controle de videogame</h3>
      <div className="fut-marcas" role="group" aria-label="Controle">
        {MARCAS.map(m => <button key={m} type="button" className={'btn mini' + (m === marca ? ' main' : '')} aria-pressed={m === marca} onClick={() => setEscolhida(m)}>{m === 'generico' ? 'Outro controle' : NOME_MARCA[m]}</button>)}
      </div>
      <p className="mute" role="status">
        {ligados.length ? `Ligado agora: ${ligados.map(c => c.nome).join(', ')}.` : 'Nenhum controle ligado. Conecte e aperte qualquer botão nele pra aparecer aqui.'}
      </p>
      <div className="fut-listas">
        {lista('Com a bola', COM_BOLA, <tr><th scope="row">Analógico direito</th><td>Drible na direção do empurrão</td></tr>)}
        {lista('Sem a bola', SEM_BOLA)}
        {lista('Sempre', [[['correr'], 'Correr (gasta fôlego)']], <>
          <tr><th scope="row">{tecla('correr')} duas vezes</th><td>Arranque: explosão curta, gasta mais fôlego</td></tr>
          <tr><th scope="row">Analógico esquerdo ou direcional</th><td>Mover</td></tr>
          <tr><th scope="row"><kbd>{rotuloBotao(marca, BOTAO_PAUSA)}</kbd></th><td>Pausar</td></tr>
        </>)}
      </div>
      {ligados.length > 0 && (
        <div className="fut-marcas fut-troca" role="group" aria-label="Trocar os botões do controle">
          <span className="mute">Trocar um botão:</span>
          {FUNCOES.map(f => (
            <button key={f} type="button" className="btn mini" data-funcao={f} aria-pressed={trocando === f} onClick={() => setTrocando(trocando === f ? null : f)} title="Trocar este botão">
              {NOME_FUNCAO[f]}: {trocando === f ? 'aperte um botão…' : rotuloBotao(marca, mapa[f])}
            </button>
          ))}
        </div>
      )}
      {!padrao && <button type="button" className="btn mini" onClick={() => guardarMapa(MAPA_PADRAO)}>Voltar aos botões de fábrica</button>}
    </section>
  );
  const doTeclado = (
    <section key="teclado" className="stack" aria-label="No teclado">
      <h3>Teclado</h3>
      <div className="fut-rola">
        <table>
          <thead><tr><th scope="col">Tecla</th><th scope="col">Com a bola</th><th scope="col">Sem a bola</th></tr></thead>
          <tbody>
            <tr><td><kbd>WASD</kbd> ou <kbd>setas</kbd></td><td colSpan={2}>Mover</td></tr>
            {ORDEM_TECLAS.map(b => (
              <tr key={b}><td><kbd>{NOME_TECLA[b]}</kbd></td><td>{NOME_COMANDO[b].com || '–'}</td><td>{NOME_COMANDO[b].sem || '–'}</td></tr>
            ))}
            <tr><td><kbd>P</kbd></td><td colSpan={2}>Pausar</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
  return (
    <div className="stack fut-comandos">
      {ligados.length ? [doControle, doTeclado] : [doTeclado, doControle]}
      <p className="mute">No celular, encoste o dedo na metade esquerda da tela pra mover e puxe além da borda pra correr. Os botões da direita mudam conforme você está com a bola ou não.</p>
    </div>
  );
}
