// De onde as telas dos modos de bolinhas tiram as ações e o relógio: da sala online (o padrão) ou do jogo sem sala, neste
// aparelho (local.ts). As telas são as mesmas nos dois.
import { createContext, useContext } from 'react';
import { empurraDaSala, host, online, player } from '../../online/runtime';
import type { FonteEmpurra } from '../../online/empurra-mesa';
import { lerPosicoes } from '../../online/posicoes';

export interface Mesa {
  /** sem sala: todo mundo joga neste aparelho */
  local: boolean;
  /** sem sala e com uma pessoa só */
  sozinho: boolean;
  /** Date.now() de quando a visão atual chegou */
  recebido: () => number;
  host: Pick<typeof host, 'skip' | 'next'>;
  player: Pick<typeof player, 'corEscolher' | 'corPronto' | 'corPalpite' | 'pilEscolher' | 'pilPronto' | 'pilPos' | 'pilChegou' | 'empEscolher' | 'empPronto'>;
  lerOutros: typeof lerPosicoes;
  /** Empurra-empurra: onde está cada bolinha agora, e o comando da minha */
  empurra: FonteEmpurra;
  /** várias pessoas na mesma tela: o palpite de cada uma, durante a corrida (na sala, só o próprio, que vem na visão) */
  palpites: () => { nome: string; palpite: readonly number[] }[];
}

const DA_SALA: Mesa = { local: false, sozinho: false, recebido: () => online.recebido, host, player, lerOutros: lerPosicoes, empurra: empurraDaSala, palpites: () => [] };

export const MesaBolinhas = createContext<Mesa>(DA_SALA);
export const useMesa = () => useContext(MesaBolinhas);
