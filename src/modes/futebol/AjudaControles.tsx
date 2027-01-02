// A tabela de comandos do futebol por aparelho, com e sem a bola, e a troca dos botões do controle de videogame.
import { useEffect, useState } from 'react';
import './campo.css';
import type { Botao } from '../../futebol/tipos';
import { estadoDoControle, guardarMapa, NOME_TECLA, useControlesLigados, useMapa } from './controles';
import { botaoApertado, BOTAO_PAUSA, MAPA_PADRAO, NOME_MARCA, ORDEM_BOTOES, remapear, rotuloBotao, type Marca } from './gamepad';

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
const MARCAS: Marca[] = ['xbox', 'playstation', 'nintendo', 'generico'];

export function AjudaControles() {
  const ligados = useControlesLigados(), mapa = useMapa();
  const [escolhida, setEscolhida] = useState<Marca | null>(null);
  const marca = escolhida ?? ligados[0]?.marca ?? 'xbox';
  const [trocando, setTrocando] = useState<Botao | null>(null);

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

  const padrao = ORDEM_BOTOES.every(b => mapa[b] === MAPA_PADRAO[b]);
  return (
    <div className="stack fut-comandos">
      <div className="fut-marcas" role="group" aria-label="Controle">
        {MARCAS.map(m => <button key={m} type="button" className={'btn mini' + (m === marca ? ' main' : '')} aria-pressed={m === marca} onClick={() => setEscolhida(m)}>{m === 'generico' ? 'Outro controle' : NOME_MARCA[m]}</button>)}
      </div>
      <p className="mute" role="status">
        {ligados.length ? `Ligado agora: ${ligados.map(c => c.nome).join(', ')}.` : 'Nenhum controle ligado. Conecte e aperte qualquer botão nele pra aparecer aqui.'}
      </p>
      <div className="fut-rola">
        <table>
          <thead><tr><th scope="col">Com a bola</th><th scope="col">Sem a bola</th><th scope="col">Teclado</th><th scope="col">{marca === 'generico' ? 'Controle' : NOME_MARCA[marca]}</th></tr></thead>
          <tbody>
            <tr><td colSpan={2}>Mover</td><td><kbd>WASD</kbd> ou <kbd>setas</kbd></td><td>Analógico esquerdo ou direcional</td></tr>
            {ORDEM_BOTOES.map(b => (
              <tr key={b}>
                <td>{NOME_COMANDO[b].com || '–'}</td><td>{NOME_COMANDO[b].sem || '–'}</td>
                <td><kbd>{NOME_TECLA[b]}</kbd></td>
                <td>{ligados.length
                  ? <button type="button" className="btn mini" aria-pressed={trocando === b} onClick={() => setTrocando(trocando === b ? null : b)} title="Trocar este botão">{trocando === b ? 'Aperte um botão…' : rotuloBotao(marca, mapa[b])}</button>
                  : <kbd>{rotuloBotao(marca, mapa[b])}</kbd>}</td>
              </tr>
            ))}
            <tr><td>Drible na direção do empurrão</td><td>–</td><td>–</td><td>Analógico direito</td></tr>
            <tr><td colSpan={2}>Pausar</td><td><kbd>P</kbd></td><td><kbd>{rotuloBotao(marca, BOTAO_PAUSA)}</kbd></td></tr>
          </tbody>
        </table>
      </div>
      {!padrao && <button type="button" className="btn mini" onClick={() => guardarMapa(MAPA_PADRAO)}>Voltar aos botões de fábrica</button>}
      <p className="mute">No celular, encoste o dedo na metade esquerda da tela pra mover e puxe além da borda pra correr. Os botões da direita mudam conforme você está com a bola ou não.</p>
    </div>
  );
}
