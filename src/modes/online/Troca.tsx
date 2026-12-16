// Trocar o personagem nos modos de desenho da sala ("reciclar" a imagem, pra quando parece impossível de desenhar):
// quem troca sozinho (narrador, quem desenha no Ao vivo, o dono da corrente no Telefone) aperta e troca na hora; na
// votação (Tema, Memória, Monstro em partes), cada um pede e troca quando mais da metade dos que estão no ar pede.
// Acabaram as trocas: o botão fica desabilitado. As regras ficam em src/online/trocas.ts.
import type { TrocaView } from '../../online/types';
import { player } from '../../online/runtime';
import './troca.css';

const precisa = (podem: number) => Math.floor(podem / 2) + 1;

/** `id` vai no botão (e `id` + "Status" no texto do lado); `acabou` é o texto do botão sem trocas. */
export function Troca({ t, id, acabou = 'Sem trocas nesta partida' }: { t: TrocaView; id: string; acabou?: string }) {
  const sobram = t.max - t.feitas;
  if (sobram <= 0) {
    return (
      <span className="troca">
        <button type="button" className="btn mini" id={id} disabled title={`Já trocaram o personagem ${t.max} vezes`}>{acabou}</button>
      </span>
    );
  }
  if (t.como === 'sozinho') {
    return (
      <span className="troca">
        <button type="button" className="btn mini" id={id} onClick={() => player.trocar(t.vez, t.feitas)}
          title={`Achou impossível de desenhar? Sorteia outro personagem (${sobram === 1 ? 'sobra 1 troca' : `sobram ${sobram} trocas`}).`}>
          <span aria-hidden="true">↻ </span>Trocar personagem
        </button>
        {t.feitas > 0 && <span className="mute" id={id + 'Status'}>{sobram === 1 ? 'sobra 1 troca' : `sobram ${sobram} trocas`}</span>}
      </span>
    );
  }
  return (
    <span className="troca">
      <button type="button" className={'btn mini' + (t.pedi ? ' pedi' : '')} id={id} aria-pressed={t.pedi} onClick={() => player.trocar(t.vez, t.feitas, !t.pedi)}
        title={`Achou impossível de desenhar? Troca quando mais da metade pedir (${precisa(t.podem)} de ${t.podem}).`}>
        <span aria-hidden="true">↻ </span>{t.pedi ? 'Desistir do pedido' : 'Pedir outro personagem'}
      </button>
      {t.pedidos > 0 && <span className="mute" id={id + 'Status'} role="status">{t.pedidos} de {t.podem} {t.pedidos === 1 ? 'pediu' : 'pediram'} outro · troca com {precisa(t.podem)}</span>}
    </span>
  );
}
