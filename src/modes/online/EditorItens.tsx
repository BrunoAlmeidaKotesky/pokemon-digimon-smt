// Editor dos itens de uma ficha no lobby (os papéis do Time dos sonhos; serve pra qualquer lista de itens com os limites
// de itens.ts): o host renomeia (vale ao sair do campo ou com Enter; Esc desfaz), tira, põe e volta ao padrão; os outros
// veem a lista.
import { useState } from 'react';
import { novoItem, renomearItem, tirarItem, type LimitesItens } from '../../online/itens';
import './matamata.css';

export function EditorItens({ id, itens, limites, disabled, onMudar, rotulo, rotuloPlural }: {
  id: string;
  itens: readonly string[];
  limites: LimitesItens;
  disabled: boolean;
  onMudar: (itens: string[]) => void;
  /** "papel" (no "+ Papel" e nos rótulos dos campos) */
  rotulo: string;
  /** "papéis" (na contagem) */
  rotuloPlural: string;
}) {
  const [aviso, setAviso] = useState('');
  const padrao = itens.length === limites.padrao.length && itens.every((x, i) => x === limites.padrao[i]);
  const Rotulo = rotulo.slice(0, 1).toUpperCase() + rotulo.slice(1);
  const mudar = (novos: string[]) => { setAviso(''); onMudar(novos); };
  const salvar = (i: number, el: HTMLInputElement) => {
    const r = renomearItem(itens, i, el.value, limites);
    if ('erro' in r) {
      setAviso(r.erro);
      el.value = itens[i] ?? '';
      return;
    }
    setAviso('');
    if (r.itens[i] !== itens[i]) onMudar(r.itens);
    else el.value = r.itens[i] ?? '';
  };
  if (disabled) {
    return (
      <ol className="fx-lista" id={id} aria-label={rotuloPlural}>
        {itens.map((x, i) => <li key={i}>{x}</li>)}
      </ol>
    );
  }
  return (
    <div className="stack fx-editor" id={id}>
      <ol className="fx-lista editavel">
        {itens.map((x, i) => (
          // a chave muda com o nome: quando a lista muda (outro item tirado, padrão), o campo volta com o nome novo
          <li key={i + ':' + x}>
            <input type="text" defaultValue={x} maxLength={limites.maxTexto} aria-label={`${Rotulo} ${i + 1}`} data-i={i} autoComplete="off"
              onBlur={e => salvar(i, e.currentTarget)}
              onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') { e.currentTarget.value = x; setAviso(''); }
              }} />
            <button type="button" className="btn mini" aria-label={`Tirar ${x}`} title={`Tirar ${x}`} disabled={itens.length <= limites.min}
              onClick={() => mudar(tirarItem(itens, i, limites))}>✕</button>
          </li>
        ))}
      </ol>
      <div className="bar fx-editor-bar">
        <button type="button" className="btn mini" id={id + 'Mais'} disabled={itens.length >= limites.max} onClick={() => mudar(novoItem(itens, limites))}>+ {Rotulo}</button>
        <button type="button" className="btn mini" id={id + 'Padrao'} disabled={padrao} onClick={() => mudar([...limites.padrao])}>Voltar ao padrão</button>
        <span className="mute">{itens.length} {rotuloPlural} (de {limites.min} a {limites.max})</span>
      </div>
      {aviso && <p className="note fx-aviso" role="alert" id={id + 'Aviso'}>{aviso}</p>}
    </div>
  );
}
