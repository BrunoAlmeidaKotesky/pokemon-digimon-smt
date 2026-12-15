// Mandar o desenho (Desenho e Telefone sem fio): deixa claro se foi e qual versão vale.
import './envio.css';

/**
 * Antes do primeiro envio, o botão diz `rotulos[0]`. Depois fica "✓ Enviado", parado, até mexer no desenho; aí
 * vira `rotulos[1]` ("Mandar a versão nova"). `enviado` é o que o host confirmou; `mexeu`, se mudou desde o último envio.
 */
export function BotaoEnvio({ id, enviado, mexeu, disabled, onClick, rotulos }: {
  id: string; enviado: boolean; mexeu: boolean; disabled: boolean; onClick: () => void; rotulos: [string, string];
}) {
  const parado = enviado && !mexeu;
  return (
    <button className={'btn big' + (parado ? ' envio-ok' : ' main')} id={id} disabled={disabled || parado} onClick={onClick}>
      {!enviado ? rotulos[0] : parado ? '✓ Enviado' : rotulos[1]}
    </button>
  );
}

/** O aviso do lado do botão: pisca a cada envio e diz a versão (a partir da 2ª); se mexeu depois, lembra de mandar. */
export function AvisoEnvio({ id, enviado, versao, mexeu }: { id: string; enviado: boolean; versao: number; mexeu: boolean }) {
  if (!enviado) return null;
  return (
    <span className="envio-aviso" id={id} key={versao} role="status">
      ✓ {versao > 1 ? `Versão ${versao} enviada` : 'Enviado'}
      <span className="mute">{mexeu ? ' · você mexeu depois: mande de novo pra valer' : ' · dá pra mexer e mandar de novo'}</span>
    </span>
  );
}
