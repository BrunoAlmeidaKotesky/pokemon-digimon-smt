import { useState } from 'react';
import type { RoomView } from '../../online/types';
import { host } from '../../online/runtime';

/** Lista de jogadores: quem está fora do ar, quem já votou e, pro host, o botão de remover (com confirmação). */
export function Players({ v }: { v: RoomView }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const isHost = v.me === v.hostId;
  const voting = !!v.vote && !v.vote.result;
  const draft = v.game?.mode === 'draft' && v.game.step === 'pick' ? v.game : null;
  const estado = (id: string) => draft?.progress.find(p => p.id === id)?.state;
  const adv = v.game?.mode === 'adivinha' ? v.game : null;
  const bat = v.game?.mode === 'batizado' ? v.game : null;
  const des = v.game?.mode === 'desenho' ? v.game : null;
  // Ao vivo sozinho ou como a partida da vez do Desenho
  const av = v.game?.mode === 'aovivo' ? v.game : v.game?.mode === 'desenho' && v.game.sub?.mode === 'aovivo' ? v.game.sub : null;
  const pontos = (id: string) => (adv ?? bat ?? des ?? av)?.placar.find(p => p.id === id)?.pontos ?? 0;
  return (
    <ul className="chips" id="onPlayers" aria-label="Jogadores">
      {v.players.map(p => (
        <li key={p.id} className={'chip' + (p.online ? '' : ' off') + (voting && p.voted ? ' voted' : '')} data-id={p.id} data-nome={p.name}>
          <span className="dot" aria-hidden="true" />
          <span className="nm">{p.name}</span>
          {p.host && <span className="tag">host</span>}
          {p.id === v.me && <span className="tag">você</span>}
          {!p.online && <span className="tag off">fora do ar</span>}
          {voting && <span className="tag vt">{p.voted ? '✓ votou' : 'votando…'}</span>}
          {draft && estado(p.id) && <span className={'tag dr ' + estado(p.id)}>{estado(p.id) === 'pronto' ? '✓ pronto' : estado(p.id) === 'pulado' ? 'fora da rodada' : 'escolhendo…'}</span>}
          {(adv || bat || des || av) && <span className="tag pts">{pontos(p.id)} {pontos(p.id) === 1 ? 'ponto' : 'pontos'}</span>}
          {/* Batizado: só quem já mandou o nome (nos duelos, nada: diria quem são os autores) */}
          {av && av.passo === 'desenhar' && av.desenhista === p.id && <span className="tag vez">desenhando</span>}
          {av && av.passo === 'desenhar' && av.acertos.some(a => a.id === p.id) && <span className="tag dr pronto">✓ acertou</span>}
          {des?.narrador === p.id && des.passo !== 'fim' && <span className="tag vez">narrador</span>}
          {des?.passo === 'desenhar' && des.narrador !== p.id && <span className={'tag dr ' + (des.enviados.includes(p.id) ? 'pronto' : '')}>{des.enviados.includes(p.id) ? '✓ enviou' : 'desenhando…'}</span>}
          {bat?.passo === 'nomear' && <span className={'tag dr ' + (bat.quemMandou.includes(p.id) ? 'pronto' : '')}>{bat.quemMandou.includes(p.id) ? '✓ pronto' : 'escrevendo…'}</span>}
          {adv?.passo === 'chute' && adv.vez === p.id && <span className="tag vez">na vez</span>}
          {isHost && !p.host && (
            <button className="x" title={`Remover ${p.name}`} aria-label={`Remover ${p.name}`}
              onClick={() => { if (confirm === p.id) { host.kick(p.id); setConfirm(null); } else { setConfirm(p.id); setTimeout(() => setConfirm(c => (c === p.id ? null : c)), 3000); } }}>
              {confirm === p.id ? 'remover?' : '×'}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
