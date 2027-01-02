// A arena do Empurra-empurra: a cena 3D e, por cima, quantos estão de pé, quem derrubou quem, o botão do impulso, o mapinha e os avisos.
import type { ArenaCfg } from '../../bolinhas/arena';
import type { Ceu, Corredor } from '../../bolinhas/tipos';
import type { FonteEmpurra } from '../../online/empurra-mesa';
import type { MotorTela } from './motor-tela';
import { Manche, Palco } from './Palco';

export interface QuedaNaTela { id: string; texto: string; minha: boolean }

export function ArenaEmpurra({ arena, ceu, corredores, eu, gente, jogo, rodada, inicio, fonte, quedas, vencedor }: {
  arena: ArenaCfg;
  /** céu da sala (cada um pode trocar na própria tela, dentro da cena) */
  ceu: Ceu;
  /** na ordem das bolinhas */
  corredores: Corredor[];
  /** id de quem joga neste aparelho (fora da lista: só assiste) */
  eu: string;
  /** ids das pessoas (o resto é do computador) */
  gente: readonly string[];
  jogo: number;
  rodada: number;
  inicio: number;
  fonte: FonteEmpurra;
  /** quem caiu, do mais recente pro mais antigo */
  quedas: readonly QuedaNaTela[];
  /** sobrou um: o nome dele ('' = ninguém) */
  vencedor: string | null;
}) {
  return (
    <Palco pista={arena} ceu={ceu} corredores={corredores} inicio={inicio} rotulo="Arena do Empurra-empurra"
      extra={{ tipo: 'empurra', empurra: { eu, gente, jogo, rodada, fonte } }}>
      {(p, motor) => {
        const e = p?.empurra;
        if (!motor || !e || !p) return null;
        const aviso = e.acabou ? (e.venci ? 'Você venceu!' : vencedor ? `${vencedor} venceu!` : vencedor === '' ? 'Ninguém ficou de pé!' : '') : e.caiAgora ? 'Você caiu!' : '';
        return (
          <>
            <div className="bol-placar emp-placar">
              <span className="lugar"><b data-de-pe={e.vivos}>{e.vivos}</b> de pé</span>
              <ul className="emp-quedas" aria-label="Quem caiu">
                {quedas.slice(0, 4).map(q => <li key={q.id} className={q.minha ? 'minha' : undefined}>{q.texto}</li>)}
              </ul>
            </div>
            {aviso ? <p className="bol-aviso" role="status">{aviso}</p>
              : e.parado ? <p className="bol-aviso emp-parado" role="status">Sem notícia do host…</p>
                : e.perigo && p.t > 0 && <p className="emp-perigo" role="status">Saia daí!</p>}
            {!e.jogo && !e.caiAgora && !e.acabou && <p className="bol-assiste emp-assiste">Assistindo</p>}
            {motor.controles && p.t < 5000 && (
              <p className="bol-ajuda emp-ajuda"><span className="tecla">↑ ou W anda pra frente · os lados viram a câmera · espaço dá o impulso</span><span className="dedo">Arraste pra andar e virar · toque em Impulso</span></p>
            )}
            {motor.controles && <Manche motor={motor} />}
            {motor.controles && <Impulso motor={motor} carga={e.carga} />}
          </>
        );
      }}
    </Palco>
  );
}

function Impulso({ motor, carga }: { motor: MotorTela; carga: number }) {
  const pronto = carga >= 1;
  return (
    <button type="button" className={'emp-impulso' + (pronto ? ' pronto' : '')} data-acao="impulso" aria-label={pronto ? 'Impulso pronto' : 'Impulso recarregando'}
      style={{ ['--carga' as string]: `${Math.round(carga * 100)}%` }}
      // no toque, e não no clique: o outro dedo está no manche
      onPointerDown={ev => { ev.preventDefault(); motor.controles?.impulsar(); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l7 7-7 7M12 5l7 7-7 7" /></svg>
      <span>Impulso</span>
    </button>
  );
}
