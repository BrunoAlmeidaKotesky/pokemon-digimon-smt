import { useState } from 'react';
import type { RoomView } from '../../online/types';
import { host } from '../../online/runtime';
import { NOME_TIME } from '../../futebol/tipos';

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
  const cam = v.game?.mode === 'camiseta' ? v.game : null;
  const gal = v.game?.mode === 'galera' && v.game.passo === 'escolher' ? v.game : null;
  const marcou = (id: string) => gal?.contagem.find(c => c.id === id)?.n ?? 0;
  // Time dos sonhos: montando, só o progresso; os pontos só no fim (antes diriam de quem é cada time)
  const tim = v.game?.mode === 'times' ? v.game : null;
  const timMontar = tim?.passo === 'montar' ? tim : null;
  const timFim = tim?.passo === 'fim' ? tim : null;
  // Frankenstein: montando e desenhando, só o progresso; os pontos também só no fim
  const frk = v.game?.mode === 'frank' ? v.game : null;
  const frkFase = frk?.passo === 'montar' || frk?.passo === 'desenhar' ? frk : null;
  const frkFim = frk?.passo === 'fim' ? frk : null;
  // Tunado: em cada fase, quem já fez a sua parte; os pontos aparecem sempre (os créditos saem a cada resultado)
  const tun = v.game?.mode === 'tunado' ? v.game : null;
  const tunFase = tun && tun.passo !== 'tema' && tun.passo !== 'resultado' && tun.passo !== 'fim' ? tun : null;
  const tunFazendo = { texto: ['✓ escreveu', 'escrevendo…'], escolher: ['✓ escolheu', 'escolhendo…'], desenhar: ['✓ enviou', 'desenhando…'], votar: ['✓ votou', 'votando…'] } as const;
  // Bolinhas: quem terminou de escolher, quem já palpitou, quem chegou (pilotada) e quem está de pé (Empurra-empurra)
  const cor = v.game?.mode === 'corrida' ? v.game : null;
  const pil = v.game?.mode === 'pilotos' ? v.game : null;
  const emp = v.game?.mode === 'empurra' ? v.game : null;
  // Futebol: quem está pronto e em que time cada um joga; as vitórias ficam no lugar dos pontos
  const fut = v.game?.mode === 'futebol' ? v.game : null;
  const vitorias = (id: string) => fut?.placar.find(p => p.id === id)?.pontos ?? 0;
  const bolEstado = (id: string): [boolean, string] | null => {
    if (cor?.passo === 'escolher') return cor.prontos.includes(id) ? [true, '✓ pronto'] : [false, `escolhendo… ${cor.contagem.find(c => c.id === id)?.n ?? 0}`];
    if (cor?.passo === 'palpite') return cor.palpitaram.includes(id) ? [true, '✓ palpitou'] : [false, 'palpitando…'];
    if (pil?.passo === 'escolher') return pil.prontos.includes(id) ? [true, '✓ pronto'] : [false, 'escolhendo…'];
    if (pil?.passo === 'correr') {
      const p = pil.pilotos.find(x => x.id === id);
      return !p ? [false, 'assistindo'] : p.ms !== null ? [true, '✓ chegou'] : [false, 'correndo…'];
    }
    if (emp?.passo === 'escolher') return emp.prontos.includes(id) ? [true, '✓ pronto'] : [false, 'escolhendo…'];
    if (emp?.passo === 'jogar') {
      const p = emp.participantes.find(x => x.id === id);
      return !p ? [false, 'assistindo'] : p.ms === null ? [true, 'de pé'] : [false, 'caiu'];
    }
    if (fut?.passo === 'times') return fut.prontos.includes(id) ? [true, '✓ pronto'] : [false, 'montando…'];
    if (fut?.passo === 'jogar' && !fut.jogadores.some(p => p.id === id)) return [false, 'assistindo'];
    return null;
  };
  const pontos = (id: string) => (adv ?? bat ?? des ?? av ?? cam ?? timFim ?? frkFim ?? tun ?? cor ?? pil ?? emp)?.placar.find(p => p.id === id)?.pontos ?? 0;
  // Camiseta: nas fases de criar, quem já terminou (quem entrou no meio da rodada não tem marca)
  const camFase = cam && (cam.passo === 'desenhar' || cam.passo === 'perguntar' || cam.passo === 'responder' || cam.passo === 'montar') ? cam : null;
  const camFazendo = { desenhar: 'desenhando…', perguntar: 'perguntando…', responder: 'respondendo…', montar: 'montando…' } as const;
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
          {(adv || bat || des || av || cam || timFim || frkFim || tun || cor || pil || emp) && <span className="tag pts">{pontos(p.id)} {pontos(p.id) === 1 ? 'ponto' : 'pontos'}</span>}
          {fut && p.id in fut.lados && <span className="tag">{NOME_TIME[fut.lados[p.id]!]}</span>}
          {vitorias(p.id) > 0 && <span className="tag pts">{vitorias(p.id)} {vitorias(p.id) === 1 ? 'vitória' : 'vitórias'}</span>}
          {/* Batizado: só quem já mandou o nome (nos duelos, nada: diria quem são os autores) */}
          {av && av.passo === 'desenhar' && av.desenhista === p.id && <span className="tag vez">desenhando</span>}
          {av && av.passo === 'desenhar' && av.acertos.some(a => a.id === p.id) && <span className="tag dr pronto">✓ acertou</span>}
          {des?.narrador === p.id && des.passo !== 'fim' && <span className="tag vez">narrador</span>}
          {des?.passo === 'desenhar' && des.narrador !== p.id && <span className={'tag dr ' + (des.enviados.includes(p.id) ? 'pronto' : '')}>{des.enviados.includes(p.id) ? '✓ enviou' : 'desenhando…'}</span>}
          {camFase && camFase.jogam.includes(p.id) && (
            <span className={'tag dr ' + (camFase.prontos.includes(p.id) ? 'pronto' : '')}>
              {camFase.prontos.includes(p.id) ? (camFase.passo === 'montar' ? '✓ montou' : '✓ pronto') : camFazendo[camFase.passo as keyof typeof camFazendo]}
            </span>
          )}
          {bat?.passo === 'nomear' && <span className={'tag dr ' + (bat.quemMandou.includes(p.id) ? 'pronto' : '')}>{bat.quemMandou.includes(p.id) ? '✓ pronto' : 'escrevendo…'}</span>}
          {timMontar && (timMontar.jogam.includes(p.id)
            ? <span className={'tag dr ' + (timMontar.prontos.includes(p.id) ? 'pronto' : '')}>
                {timMontar.prontos.includes(p.id) ? '✓ pronto' : `montando… ${timMontar.contagem.find(c => c.id === p.id)?.n ?? 0}/${timMontar.papeis.length}`}
              </span>
            : <span className="tag">assistindo</span>)}
          {frkFase && (frkFase.jogam.includes(p.id)
            ? <span className={'tag dr ' + (frkFase.prontos.includes(p.id) ? 'pronto' : '')}>
                {frkFase.passo === 'montar'
                  ? (frkFase.prontos.includes(p.id) ? '✓ pronto' : `montando… ${frkFase.contagem.find(c => c.id === p.id)?.n ?? 0}/${frkFase.atributos.length}`)
                  : (frkFase.prontos.includes(p.id) ? '✓ enviou' : 'desenhando…')}
              </span>
            : <span className="tag">assistindo</span>)}
          {tun && !tun.final && tun.passo !== 'fim' && tun.dono.id === p.id && <span className="tag vez">{tun.passo === 'tema' ? 'criando o tema' : 'dono do tema'}</span>}
          {tunFase && (tunFase.jogam.includes(p.id)
            ? <span className={'tag dr ' + (tunFase.prontos.includes(p.id) ? 'pronto' : '')}>{tunFazendo[tunFase.passo as keyof typeof tunFazendo][tunFase.prontos.includes(p.id) ? 0 : 1]}</span>
            : p.online && <span className="tag">assistindo</span>)}
          {bolEstado(p.id) && <span className={'tag dr ' + (bolEstado(p.id)![0] ? 'pronto' : '')}>{bolEstado(p.id)![1]}</span>}
          {gal && <span className={'tag dr ' + (gal.prontos.includes(p.id) ? 'pronto' : '')}>{gal.prontos.includes(p.id) ? '✓ pronto' : `escolhendo… ${marcou(p.id)}`}</span>}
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
