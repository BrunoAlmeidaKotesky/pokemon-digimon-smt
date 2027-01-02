# Quem Você Prefere

Site pessoal (em português) pra escolher entre personagens de franquias diferentes. Publicado no GitHub Pages:
https://brunoalmeidakotesky.github.io/pokemon-digimon-smt/

**Modos:** Duelo (rei do morro), Trio, Quarteto, Campeonato com chaveamento, Ranking (top às cegas: um personagem por vez
vai pra uma posição do top e fica travado lá), Placar, franquias personalizadas (grupos
de imagens próprias), Autobatalha (jogo de montar time com sinergias e luta automática, contra 7 bots ou online com
amigos; design em [docs/tft/autobatalha.md](docs/tft/autobatalha.md)), Adivinha (descobrir o personagem pelas pistas,
sozinho ou online; detalhes logo abaixo), Paleta (pintar de memória a figura de um personagem visto por alguns segundos;
detalhes logo abaixo), Bolinhas (em 3D, com personagens dentro: corridas pra palpitar ou pilotar e o Empurra-empurra;
[detalhes](#aba-bolinhas-sem-sala)), Futebol (dois times de personagens, de 2 a 11 de cada lado; [detalhes](#futebol)) e Online (salas com votação em cada celular: Duelo, Trio, Quarteto,
Campeonato, Draft, Ranking, Top da galera, Time dos sonhos, Frankenstein, Tunado, Corrida de bolinhas, Pilote a bolinha, Empurra-empurra, Futebol, Adivinha, Batizado, Desenho e Camiseta, via PeerJS). O passo a passo pra jogar as salas da aba Online com amigos está em
[RELATORIO.md](RELATORIO.md#como-testar-com-amigos); o da Autobatalha, logo abaixo.

### Batizado (só online)

- Aba Online, modo Batizado. O host marca as franquias (uma ou várias; misturadas, cada rodada sorteia de qual vem o
  bicho), as rodadas, o tempo pra escrever (ou sem limite), o voto secreto e a roleta nos duelos. Precisa de pelo menos
  2 jogadores.
- Todo mundo vê a mesma imagem, sem o nome de verdade, e escreve o nome que daria pro bicho (até 40 caracteres; dá pra
  trocar até a fase fechar). A fase fecha quando todos no ar mandam, quando o tempo acaba ou quando o host encerra.
- Os nomes entram num mata-mata sorteado (número ímpar: um passa direto). Cada duelo aparece sem os autores; todo mundo
  vota, inclusive no próprio nome. Empate, ou duelo sem ninguém no ar pra votar, vai pra roleta, a mesma dos outros modos; com a roleta nos duelos ligada, o host pode girar
  em vez de esperar. Cada voto vale 1 ponto e o nome campeão da rodada ganha mais 2. No fim da rodada aparecem os
  autores e quem era o bicho.
- Depois da última rodada, os campeões de cada rodada (bicho + nome) se enfrentam na final dos campeões, no mesmo
  mata-mata, com todo mundo votando. O campeão dos campeões
  ganha mais 3. No fim: o campeão dos campeões, o placar e os campeões de cada rodada.
- Código: `src/online/batizado.ts` (regras, puro) e `src/modes/online/Batizado.tsx` (tela). Os nomes dos outros não
  saem do host antes dos duelos.

### Desenho (só online)

- Aba Online, modo Desenho. O host marca as franquias, os tipos (um ou vários; cada rodada passa por todos, na ordem),
  as rodadas (até 99), o tempo pra desenhar (ou sem limite) e, na Memória, quantos segundos a imagem fica na tela.
  Tipos: Tema, Narração e Memória (abaixo) e Ao vivo, Telefone sem fio e Monstro em partes (seção seguinte), que correm
  como uma partida com as regras deles dentro do Desenho; as opções deles (dicas, tempo de escrever, ver os outros) ficam
  nas regras do Desenho quando o tipo está marcado. O filtro por franquia (gerações do Pokémon, partes do JoJo...;
  seção [Filtro por franquia](#filtro-por-franquia-desenho-camiseta-campeonato-draft-ranking-top-da-galera-time-dos-sonhos-frankenstein-tunado-corrida-de-bolinhas-pilote-a-bolinha-e-empurra-empurra)) vale pra todos os tipos.
  - Tema: o site sorteia um personagem e mostra só o nome; todo mundo desenha de cabeça. Na votação a imagem aparece
    pra comparar.
  - Narração: um jogador por vez (o narrador) vê o personagem e descreve no chat; os outros desenham. O nome que o
    narrador escrever some do chat.
  - Memória: a imagem aparece por uns segundos e some; depois todo mundo desenha o que lembrar.
- Quadro de desenho em `src/components/desenho/`: editor em cima do Fabric.js (carregado só quando um modo de desenho
  abre, num pedaço separado do site), com a borracha do @erase2d/fabric e cores com react-colorful. Tem 9 pincéis
  (caneta com pressão, lápis, marcador, marca-texto, caligrafia, spray, giz, pontilhado, neon), borracha, balde,
  conta-gotas, formas (linha, seta, retângulo, elipse, triângulo), texto, seleção (mover, girar, redimensionar,
  recortar/copiar/colar/duplicar só dentro do quadro, espelhar, ordem), zoom e mão, cor 1 e 2, opacidade, desfazer e
  refazer, e atalhos de teclado (a lista abre com "?"). Funciona no dedo (pinça pra zoom, com qualquer ferramenta, até
  a Mão). O texto ainda sendo digitado já conta como desenho (liga o "Enviar" e vai no fim do tempo); o campo escondido
  onde o teclado digita fica no cursor, dentro da folha, pra ela não sair do lugar. Pros modos ao vivo, cada ação vira
  uma operação (`OpQuadro`) que o quadro dos outros aplica.
- Quem não apertou "Enviar" não perde o desenho: ele vai sozinho quando o tempo acaba (ou quando o host encerra, com 3
  segundos de aviso). Depois todo mundo vota no melhor desenho (anônimo; vale votar no seu); empate vai pra roleta.
  Cada voto vale 1 ponto e o vencedor ganha mais 2. Tem chat o tempo todo.
- Trocar o personagem (pra quando parece impossível de desenhar), em todos os tipos: no máximo 2 trocas por partida
  (por vez, no Ao vivo; por corrente, no Telefone). O novo sai do mesmo sorteio da partida (mesmas franquias e o mesmo
  filtro), nunca é o atual e evita os já usados no jogo (o saco da sala e o histórico).
  - Alvo de uma pessoa só: ela troca na hora, no botão "Trocar personagem". Na Narração, o narrador (os quadros dos
    outros limpam e o tempo recomeça). No Ao vivo, quem desenha, enquanto ninguém acertou (quadro novo pra todos, e a
    dica e o tempo da vez do começo). No Telefone, cada um troca o da própria corrente na etapa 1, antes de mandar o
    desenho (o quadro dele limpa; o tempo da etapa, que é de todos, continua).
  - Alvo da sala toda (Tema, Memória, Monstro em partes): cada um aperta "Pedir outro personagem" (e pode desistir) e
    troca quando mais da metade dos jogadores no ar pede; aparece "1 de 3 pediu outro · troca com 2", e pedido de quem
    caiu não conta. Trocou: todos os quadros limpam, os pedidos zeram e o tempo recomeça. Na Memória vale olhando ou
    desenhando, e a troca volta pra fase de olhar, com a imagem nova. No Monstro, o quadro compartilhado é outro e as
    áreas são repartidas de novo entre quem está no ar (o recorte de cada um muda); só pede quem tem área.
  - Depois da 2ª troca o botão fica desabilitado: "Sem trocas nesta partida" ("nesta vez", no Ao vivo). O chat do
    Desenho e o do Ao vivo avisam a troca.
  - Por dentro: ação `trocar` (`vez` = nº da partida, turno, etapa ou rodada; `troca` = quantas trocas a tela viu, pra
    clique repetido não trocar duas vezes), regras em `src/online/trocas.ts` e em cada modo, botão em
    `src/modes/online/Troca.tsx`. No Ao vivo e no Monstro, a troca abre outro canal de quadro (`d1-t1-av:1`, sempre
    terminando em `av:<turno>` ou `pt:<rodada>`), então traço atrasado do quadro antigo não entra; o host esquece os
    traços do canal antigo. O desenho mandado leva a conta das trocas: o feito antes da troca não vale.
- Tela da partida: a página usa a largura da janela e o quadro cresce até caber na altura. A imagem de referência (o
  personagem de quem desenha no Ao vivo e no Telefone, o recorte do Monstro em partes, o personagem do narrador e da
  Memória, o original na votação) fica à esquerda do quadro e amplia no clique (`src/modes/online/Referencia.tsx`).
  Depois de mandar o desenho, o botão fica "✓ Enviado" até mexer de novo, e o aviso diz qual versão vale; no texto do
  Telefone e no nome do Batizado aparece o que está valendo. Nos chutes (Ao vivo e o "o que é isso?" do Telefone), os
  nomes da franquia aparecem como sugestão, como no Adivinha (`src/modes/online/CampoNome.tsx`).
- As imagens não vão no estado da sala (que é mandado a cada ação): o host guarda à parte e manda uma vez por partida,
  quando a votação abre (mensagem `desenhos`; só webp, png ou jpeg em base64). Código: `src/online/desenho.ts` (regras,
  puro), `src/online/artes.ts` (imagens em cada aparelho) e `src/modes/online/Desenho.tsx` (tela).

### Ao vivo, Telefone sem fio e Monstro em partes (tipos do Desenho)

- Cada um corre como a partida da vez do Desenho (`sub` em `src/online/desenho.ts`), com as regras do próprio modo
  rodando uma vez: no Ao vivo, cada um desenha uma vez, e os pontos entram no placar do Desenho. No fim da partida, o host
  segue pra próxima. Os canais dos quadros e as imagens do Telefone levam o nº da partida, pra não misturar partidas
  (e o canal muda quando o personagem é trocado; ver a troca na seção do Desenho).

- **Ao vivo** (`src/online/aovivo.ts`, `src/modes/online/AoVivo.tsx`): na vez de cada um (cada rodada, todo mundo
  desenha uma vez), o host sorteia um personagem; quem desenha vê o nome e a imagem, os outros veem os traços chegando
  ao vivo e chutam o nome. Acerto vale 10, 8, 6... até 4 (quanto antes, mais) e o desenhista ganha 2 por acerto. Chute
  errado aparece pra todos, o certo aparece sem o nome, e frase com o nome inteiro conta como acerto. "Quase" só quem
  chutou vê: 1 ou 2 letras de diferença (no chute ou numa palavra dele) ou o nome dentro do chute ("pikachuuu",
  "megacharizard"), pra não entregar a resposta. Outro personagem da franquia não conta como acerto ("Porygon-Z" pro
  Porygon, "Mime Jr." pro Mime; a conferência usa a lista inteira, sem o filtro). Quem já sabe conversa só com quem
  também sabe. Dicas: letras aparecem com o tempo (opcional; o host manda o estado de novo quando uma letra abre).
  Acaba a vez quando todos acertam ou o tempo acaba; mostra quem era por 5 s e segue sozinho.
- **Telefone sem fio** (`src/online/telefone.ts`, `src/modes/online/Telefone.tsx`): cada jogador começa uma corrente
  desenhando um personagem sorteado; o desenho vai pro próximo, que escreve o que acha que é; o seguinte desenha esse
  texto; e assim até a corrente passar por todo mundo. No fim, o host mostra cada corrente passo a passo. Cada desenho
  vai só pra quem vai descrevê-lo (e pra todos na apresentação, em lotes de até 30 imagens por mensagem); quando o
  Desenho segue pra próxima partida, as imagens daquele Telefone saem do host e dos aparelhos. Com o Desenho sem limite
  de tempo, escrever também fica sem limite. Depois do prazo da etapa, o relógio fica em 0 s (e o quadro travado) nos 3 s
  de folga pros envios do último segundo. "Mandaram X de N" conta só quem faz a etapa e está no ar. O texto vale como o
  host guarda (espaço repetido vira um, caractere invisível some; texto só de invisível não vale), igual no chat.
- **Monstro em partes** (`src/online/partes.ts`, `src/modes/online/Partes.tsx`): a imagem do sorteado é dividida em
  tantas áreas quanto jogadores no ar, sem sobrar pedaço (2: metades; 3: faixas; 4: 2×2; 5: 2 + 3...); cada um vê só o
  recorte dele e desenha na sua área de um quadro compartilhado (fora da área não pinta). Com "ao vivo", os traços dos
  outros aparecem na hora; sem, só na revelação. Quando todos terminam (ou o tempo acaba), o monstro montado aparece ao
  lado do original; no fim, a galeria de todas as rodadas. Com tempo, no zero o relógio fica em "0 s" e o quadro trava
  (o traço no meio termina e vai) durante a folga de 2 s antes da revelação (a visão diz se a rodada tem relógio:
  `relogio`). A imagem do monstro montado sai do quadro do host na
  revelação e vai pra todos (mensagem `montado`), inclusive quem entra depois ou recarrega a página.
- Os traços ao vivo (Ao vivo e Monstro) viajam como operações do quadro (`src/online/ops.ts`): o host confere (só
  objetos de desenho conhecidos, imagem só embutida, nada de padrão nem filtro; no Monstro, só os objetos do próprio
  jogador, com o recorte da área dele, e nada de limpar o quadro de todos) e repassa, sem guardar no estado da sala;
  cada aparelho junta as do canal em `src/online/tracos.ts` e o quadro aplica (`src/modes/online/quadroVivo.ts`).
  - O host guarda cada quadro só com o último estado de cada objeto (`QuadroGuardado`) e manda listas grandes em lotes
    que cabem numa mensagem (`emLotes`: até 200 operações e 600 mil caracteres; 'del' com muitos ids em pedaços).
  - Quem entra no meio recebe o quadro da vez inteiro; no Monstro sem "ao vivo", quem recarrega recebe só a própria
    parte. Quem cai e volta manda o próprio quadro de novo (o que fez ou apagou com a conexão fora), e o host repassa a
    diferença. O traço que estava no meio na hora da revelação ainda vale por uns segundos.
  - Do 2º jogo da sala em diante, o canal leva o nº do jogo (`j2-d1-pt:1`): quem estava fora quando o host voltou ao
    lobby não mistura o quadro do jogo anterior. Ao (re)entrar, o aparelho esquece traços e imagens e o host manda de
    novo o que vale.

### Camiseta (só online)

- Aba Online, modo Camiseta (carta própria no lobby). Inspirado na mecânica de um jogo de festa de estampar camisetas,
  com nome, textos, cores e a silhueta da camiseta nossos. O host marca as franquias das ideias (com o
  [filtro por franquia](#filtro-por-franquia-desenho-camiseta-campeonato-draft-ranking-top-da-galera-time-dos-sonhos-frankenstein-tunado-corrida-de-bolinhas-pilote-a-bolinha-e-empurra-empurra)), as rodadas (1 a 3), o tempo
  de cada fase (desenhar, perguntar, responder, montar; ou sem limite), o voto secreto e a roleta nos duelos. Precisa
  de 3 jogadores. Configuração salva de antes das perguntas (com um tempo só pra "escrever", `tempoFrase`) continua
  valendo: esse tempo vira o de perguntar, e o de responder fica no padrão (`camSettings`).
- Cada rodada tem cinco fases:
  - **Desenhar**: cada um desenha quantos quiser (até 6) no quadro do Desenho, apertando "Guardar e desenhar outro". Do
    lado aparece uma ideia com um personagem sorteado ("Pikachu de férias na praia", com a imagem), e dá pra passar pra
    outra; o desenho é livre. Cada desenho guarda o personagem da ideia que estava na tela (o **original**: a mensagem
    `camDesenho` leva o índice da ideia, e o host confere que é uma ideia de quem desenhou); guardar passa pra ideia
    seguinte. Desenho sem ideia fica sem original. Termina quando todos apertam "Terminei", o tempo acaba (o que estiver
    no quadro é guardado sozinho) ou o host encerra.
  - **Perguntar**: cada um escreve de 1 a 3 perguntas livres (até 80 letras) pros outros responderem; do lado, um
    personagem sorteado de inspiração (opcional). O texto é limpo como o texto livre do Telefone
    (`src/online/texto.ts`); pergunta repetida (sem diferença de maiúsculas) não entra, e "Terminei" só vale com pelo
    menos uma. Se ninguém perguntou nada, a rodada pula a fase de responder.
  - **Responder**: cada um recebe até 4 perguntas sorteadas dos outros, nunca as próprias, e responde quantas
    conseguir (até 60 letras); as respostas são as frases das camisetas. O sorteio (`sortearPerguntas`): primeiro cada
    pergunta ganha uma pessoa (toda pergunta tem quem responda quando dá), depois cada um completa até 4 com as que têm
    menos gente, e no fim troca de uma mais cheia pra uma mais vazia até a diferença ser de no máximo 1; ninguém recebe a
    mesma pergunta duas vezes, e a lista de cada um começa pelas que têm menos gente. Quem responde todas termina
    sozinho. A visão de cada um só traz as perguntas que ele recebeu.
  - **Montar**: cada um recebe uma mistura de 3 desenhos e 3 respostas dos outros, pode pedir outra mistura (2 vezes
    por camiseta) e estampa: escolhe o desenho, a resposta, a cor (10) e se a frase vai em cima ou embaixo, vendo a
    prévia. Cada desenho aparece com o original do lado (miniatura com o nome e a franquia; o clique amplia), cada
    resposta com a pergunta que ela responde, pequena; na prévia, a pergunta em cima e "inspirado em: Pikachu" embaixo
    da camiseta. Com até 4 jogadores cada um monta 2 camisetas; com mais, 1. Na mistura, nesta ordem: o que é dos
    outros e não está na mistura de ninguém; o que é dos outros; os próprios, só quando não sobra nada dos outros.
    Desenho e resposta estampados saem das misturas de todos (quem perdeu um ganha outro); o que não for estampado volta
    nas misturas da rodada seguinte (a resposta com a pergunta dela). No fim do tempo, o que estiver escolhido é
    estampado sozinho.
  - **Desafio**: as camisetas da rodada, em ordem sorteada, cada uma com a pergunta em cima e o original embaixo. A
    primeira defende e a seguinte desafia; todo mundo no ar vota (inclusive em quem montou a sua, e quem entrou no meio
    da rodada, como plateia), e a que vence fica pra enfrentar a próxima. Anônimo: quem desenhou, respondeu, perguntou e
    montou só aparece no fim da rodada. Empate, ou duelo sem ninguém no ar pra votar, vai pra roleta (a mesma do
    Batizado); com a roleta nos duelos ligada, o host pode girar.
- Campeãs da rodada: a última de pé e a de mais vitórias seguidas (se for a mesma, uma só). Depois da última rodada, as
  campeãs de todas as rodadas fazem a final, no mesmo formato; a última de pé é a campeã, com a pergunta, o original e
  os créditos ("desenho de Ana · resposta de Beto (pergunta de Caio) · montada por Duda"). Com uma campeã só, não tem
  final.
- Pontos: cada duelo vencido dá 2 a quem montou a camiseta, 1 a quem desenhou e 1 a quem respondeu; cada campeã da
  rodada dá mais 2/1/1 e 1 a quem fez a pergunta; a campeã da final, mais 4/2/2 e 1 a quem perguntou. Quem pergunta só
  ganha nas campeãs: a graça da camiseta está na resposta, mas a boa pergunta aparece no placar. Placar e vencedor no
  fim, mais a galeria das campeãs de cada rodada e de todas as camisetas.
- Quem entra no meio da rodada assiste (e vota nos duelos) e joga a partir da próxima rodada (`participantes`): não
  pergunta nem recebe perguntas. Quem cai não segura a fase; o que fez fica (desenhos, perguntas, que continuam valendo
  e vão pros outros, e respostas). Quem cai respondendo volta com as mesmas perguntas e as respostas que já deu; quem
  estava fora quando as perguntas foram sorteadas recebe as dele ao voltar (as com menos respostas primeiro); na
  montagem, quem volta recebe a mistura dele. Sair no meio conta como cair; quem o host remove perde as perguntas que
  recebeu e a mistura.
- A camiseta (`src/modes/online/Estampa.tsx`) é um SVG nosso na cor escolhida, com a estampa no peito; o branco do papel
  do desenho vira transparente pra cor da camiseta aparecer. No celular, a frase também aparece embaixo de cada camiseta
  do duelo, em letra de ler.
- As imagens dos desenhos não vão no estado da sala: o host guarda à parte (pela chave `d1`, `d2`...) e manda a cada um
  só as que ele precisa ver agora (a mistura dele, as duas camisetas do duelo e a próxima desafiante, a galeria), em
  lotes de até 30 por mensagem `desenhos`; quem volta recebe de novo. O original vai na visão como o personagem (nome,
  endereço da imagem e franquia), sem imagem dentro. Código: `src/online/camiseta.ts` (regras, puro),
  `src/modes/online/Camiseta.tsx` (tela) e as mensagens `camDesenho`, `camPergunta`, `camResposta`, `camPronto`,
  `camMistura` e `camMontar` (`src/online/protocol.ts`).

### Top da galera (só online)

- Aba Online, modo Top da galera: um ranking às cegas em que os personagens são os que as pessoas escolheram, e não
  sorteados. O host marca as franquias e quantos personagens cada pessoa escolhe **em cada franquia** (1 a 10; padrão 3),
  e pode ligar o filtro por franquia, que limita o que aparece pra escolher.
- **Escolher:** cada um abre a janela de escolha, com uma aba por franquia e os personagens em grade (imagem e nome).
  Tem busca por nome (sem ligar pra acento), os filtros da franquia (geração, tipo, parte, jogo...) com a contagem de
  cada valor, "Só os escolhidos" e os marcados no rodapé. Dá pra escolher menos que o máximo. As escolhas são secretas:
  os outros veem só quantos a pessoa já marcou e se está pronta. Quando todos estão prontos começa; o host pode
  começar sem esperar.
- **Um ranking por franquia:** a união das escolhas daquela franquia, sem repetir (dois que escolheram o mesmo contam
  uma vez), em ordem embaralhada. Cada personagem aparece sozinho e a sala vota em que posição ele fica, como no
  Ranking; quem o escolheu só aparece depois da votação. Franquia em que ninguém escolheu fica de fora, e top de um
  personagem só não tem votação.
- **Ranking final:** os 3 primeiros de cada franquia disputam mais um ranking às cegas. Com uma franquia só, o ranking
  dela já é o resultado.
- Código: `src/online/galera.ts` (regras, puro), `src/online/galera-grade.ts` (busca e filtros da grade),
  `src/modes/online/Galera.tsx` (tela), `src/modes/online/Grade.tsx` (a grade, a mesma do Time dos sonhos) e as
  mensagens `galEscolher` e `galPronto` (`src/online/protocol.ts`).

### Time dos sonhos (só online)

- Aba Online, modo Time dos sonhos (carta própria no lobby): cada um monta um time dos sonhos e a sala decide, num
  mata-mata, qual é o mais irado. Precisa de 2 jogadores. O host marca as franquias (com o
  [filtro por franquia](#filtro-por-franquia-desenho-camiseta-campeonato-draft-ranking-top-da-galera-time-dos-sonhos-frankenstein-tunado-corrida-de-bolinhas-pilote-a-bolinha-e-empurra-empurra)),
  o tempo pra montar (2, 3, 5 ou 10 minutos, ou sem limite), o voto secreto, a roleta nos duelos e os **papéis** do
  time: os 6 de padrão (líder, braço direito, faz tudo, suporte, atirador e gostosinha da equipe) podem ser renomeados
  (vale ao sair do campo ou com Enter; Esc desfaz), tirados ou acrescentados, de 3 a 8, com até 24 letras e sem repetir
  (sem diferença de maiúscula nem de acento). Configuração salva de antes do modo fica com o padrão.
- **Montar:** a janela de escolha (a do Top da galera: uma aba por franquia, busca, os filtros do catálogo) abre no
  primeiro papel vazio, com o papel da vez no título e os papéis do time no rodapé (clicar troca o papel da vez).
  Escolher preenche o papel e pula pro próximo vazio. O mesmo personagem não ocupa dois papéis do time: na grade ele
  aparece com o nome do papel em que está e, escolhido em outro, troca de lugar com o daquele papel. Entre times pode
  repetir. Fora da janela, o time aparece com uma carta embaixo de cada papel (clicar na carta troca o personagem;
  "tirar" esvazia o papel), o nome do time e "Confirmar time", que só libera com todos os papéis preenchidos e pode ser
  desfeito ("Mudar meu time"). Com o time completo, o botão da janela é "Dar nome ao time →": fecha a janela e põe o
  cursor no nome, pra ninguém confirmar sem ver o nome. Os outros veem só o progresso ("montando… 3/6", "✓ pronto").
- **Nome do time:** opcional, até 30 letras, limpo como o texto livre do Telefone (`src/online/texto.ts`). Sem nome, o
  time fica com um nome padrão sorteado da lista (`TIM_NOMES`: "Tropa do Caos", "Liga dos Brabos"...), diferente pra
  cada um. Não é "Time da Ana" porque o nome com o dono entregaria de quem é o time nos duelos, que são anônimos. O
  botão "🎲 Gerar nome" (`src/online/gerar-nome.ts`) gera um nome novo a cada clique, que já vale: grupo + complemento
  ("Tropa do Caos") ou grupo + adjetivo na concordância ("Liga Suprema", "Esquadrão Supremo"), e às vezes com um
  personagem do time ("Bonde do Charmander", "Blastoise e os Brabos").
- **Fechar a fase:** quando todos no ar confirmam, quando o tempo acaba ou quando o host encerra. Quem não completou
  tem os papéis vazios completados num sorteio das franquias da sala (com o filtro, sem repetir personagem no time), e
  as cartas sorteadas aparecem com "🎲 sorteado" nos duelos e na galeria: o duelo continua sendo de times inteiros, e
  todo mundo vê o que foi escolha e o que foi sorte. Quem não escolheu ninguém fica fora da chave (aparece embaixo).
- **Mata-mata:** os times em ordem sorteada, de dois em dois; com número ímpar, um passa direto, e na fase seguinte ele
  entra primeiro (ninguém passa direto duas vezes seguidas). Cada duelo mostra os dois times lado a lado (no celular, um
  em cima do outro), com o nome, os papéis e as cartas. Todo mundo no ar vota (1 e 2 no teclado), inclusive no próprio
  time e quem entrou no meio; o dono vê "seu time" no dele. Empate, ou ninguém no ar pra votar, vai pra roleta; com a
  roleta nos duelos ligada, o host pode girar. O dono de cada time só aparece no fim: os times seguem na chave, e
  mostrar o dono depois de um duelo entregaria o vencedor nos seguintes. Pelo mesmo motivo os pontos também só aparecem
  no fim.
- **Fim:** o time campeão com o nome, o dono e o time inteiro; a chave completa; a galeria de todos os times (com o
  dono e as vitórias); e o placar. Pontos: 1 por duelo vencido e mais 2 pro campeão (passar direto e W.O. não contam).
- **Casos de sala:** quem entra no meio não monta time naquela partida, mas vota nos duelos. Quem cai não segura a
  fase e volta pro time que montou (a janela abre de novo no primeiro papel vazio). "Sair" no meio conta como cair.
  Quem o host remove leva o time (montando) ou perde por W.O. (nos duelos ainda abertos da fase; o outro passa).
- Código: `src/online/times.ts` (regras do modo, puro), `src/online/chave.ts` (o mata-mata de fichas: chave, folga,
  voto, roleta, W.O. e pontos), `src/online/itens.ts` (itens editáveis com limites), `src/modes/online/Times.tsx`
  (tela), `src/modes/online/MataMata.tsx` (o duelo de duas fichas lado a lado, a chave, o campeão, a galeria e o
  placar), `src/modes/online/EditorItens.tsx` (editor dos papéis no lobby) e as mensagens `timEscolher`, `timNome` e
  `timPronto` (`src/online/protocol.ts`). `chave.ts`, `itens.ts`, `MataMata.tsx` e `EditorItens.tsx` não sabem de
  times: recebem os rótulos dos itens, as fichas e os textos, e servem também ao Frankenstein (seção seguinte).

### Frankenstein (só online)

- Aba Online, modo Frankenstein (carta própria no lobby): cada um monta uma criatura com pedaços de personagens, dá um
  nome, desenha a criatura e a sala decide, num mata-mata, qual vence a briga. Precisa de 2 jogadores. O host marca as
  franquias (com o [filtro por franquia](#filtro-por-franquia-desenho-camiseta-campeonato-draft-ranking-top-da-galera-time-dos-sonhos-frankenstein-tunado-corrida-de-bolinhas-pilote-a-bolinha-e-empurra-empurra)),
  os **atributos** da criatura (os 6 de padrão, força, velocidade, poder, sorte, traje e arma, podem ser renomeados,
  tirados ou acrescentados, de 3 a 8, com até 24 letras e sem repetir: o editor dos papéis do Time dos sonhos), quantas
  opções cada um vê por atributo (2 a 6, padrão 3, como no Draft), o tempo pra montar (1, 2, 3 ou 5 minutos, ou sem
  limite), o tempo pra desenhar (1 min, 90 s, 2, 3 ou 5 minutos, ou sem limite), o voto secreto e a roleta nos duelos.
  Configuração salva de antes do modo fica com o padrão.
- **Montar:** em cada atributo aparecem X opções sorteadas só pra aquele jogador, de qualquer franquia marcada (com o
  filtro). A franquia de cada opção sai de um saco de franquias do jogador (as franquias se espalham pelas opções) e o
  personagem, do saco dele daquela franquia, que passa por todos antes de repetir, como as ofertas do Draft
  (`src/online/saco.ts`). Um personagem nunca aparece em dois atributos da mesma pessoa, então a criatura não repete
  ninguém (o host confere de novo na escolha); entre criaturas pode repetir. Com o filtro deixando poucos personagens,
  os últimos atributos ficam com menos opções, ou nenhuma (o lobby avisa). Clicar numa carta escolhe (dá pra trocar);
  "Confirmar criatura" só libera com todos os atributos escolhidos e pode ser desfeito ("Mudar minha criatura"). Os
  outros veem só o progresso ("montando… 3/6", "✓ pronto").
- **Nome:** opcional, até 30 letras, limpo como o texto livre (`src/online/texto.ts`). Sem nome, fica com um padrão
  sorteado da lista (`FRK_NOMES`: "Quimera do Brejo", "Abominação Fofa"...), diferente pra cada um, que não diz de quem
  é a criatura.
- **Fechar a montagem:** quando todos no ar confirmam, quando o tempo acaba ou quando o host encerra. Atributo sem
  escolha é sorteado entre as opções dele e aparece com "🎲 sorteado" (do lado do quadro, nos duelos e na galeria);
  quem não escolheu nenhum atributo fica fora da chave e não desenha.
- **Desenhar:** cada um desenha a própria criatura no quadro do Desenho, com as partes do lado: o atributo e a carta
  pequena do personagem de onde ele veio, com o nome e a franquia (o clique amplia; no celular, uma lista compacta em
  cima do quadro). O envio é o do Desenho: "Enviar desenho", "✓ Enviado" até mexer de novo, e o que estiver no quadro
  vai sozinho no fim do tempo (ou quando o host encerra, com 3 segundos de aviso). Quadro vazio não vai: a criatura
  entra na chave "sem desenho". A fase fecha quando todos no ar mandaram, quando o tempo acaba (com 3 segundos de folga
  pros envios do último segundo) ou quando o host encerra.
- **Mata-mata:** o do Time dos sonhos: criaturas em ordem sorteada, de duas em duas, folga sem repetir, voto de todos no
  ar (1 e 2 no teclado), empate ou ninguém pra votar na roleta, roleta do host. Cada lado mostra o desenho grande
  (amplia no clique), o nome e os atributos, cada um com a carta do personagem de origem. O dono só aparece no fim, e os
  pontos também (pelo mesmo motivo do Time dos sonhos).
- **Fim:** a criatura campeã com o desenho, o nome, o dono e as vitórias; a galeria de todas (com o dono, as vitórias e o
  desenho); a chave; e o placar. Pontos: 1 por duelo vencido e mais 2 pra campeã (passar direto e W.O. não contam).
- **Casos de sala:** quem entra no meio não monta nem desenha naquela partida, mas vota nos duelos. Quem cai não segura
  a fase e volta pra criatura: as escolhas, o nome e, se já tinha mandado, o desenho, que volta pro quadro (embaixo do
  que fizer depois) e continua valendo. "Sair" no meio conta como cair. Quem o host remove leva a criatura (montando ou
  desenhando) ou perde por W.O. (nos duelos).
- As imagens dos desenhos não vão no estado da sala: o host guarda à parte, pela chave anônima da criatura ("c1",
  "c2"..., sorteada no começo), e manda a cada um só o que ele precisa ver agora (desenhando, o próprio, pra quem volta;
  nos duelos e no fim, todas as da chave, as do duelo da vez primeiro), em lotes de até 30 por mensagem `desenhos`; uma
  versão nova do desenho vai de novo. Código: `src/online/frank.ts` (regras, puro), `src/modes/online/Frank.tsx`
  (tela), as peças do mata-mata do Time dos sonhos e as mensagens `frkEscolher`, `frkNome`, `frkPronto` e
  `frkDesenho` (`src/online/protocol.ts`).

### Tunado (só online)

- Aba Online, modo Tunado (carta própria no lobby): uma rodada por jogador (ou mais: "Temas por jogador", de 1 a 3), em
  ordem sorteada, a partir de 2 jogadores (o melhor é com 3 ou mais). Cada rodada tem um dono e cinco fases:
  1. **Tema:** o dono escreve o tema ("Eu casaria com..."), se quiser o que o pessoal deve escrever, e se os personagens
     saem de uma franquia só ou de qualquer uma das marcadas pelo host. "Sugerir um tema" preenche com um pronto.
  2. **Texto:** todos escrevem um texto pro tema, inclusive o dono.
  3. **Personagem:** os textos são embaralhados, e cada um escolhe um personagem pro texto de outra pessoa, na grade com
     busca e filtros do Top da galera.
  4. **Desenho:** embaralha de novo, e cada um recebe o texto e o personagem que outros fizeram, com a imagem já no
     quadro, pra desenhar por cima.
  5. **Votação:** todos os desenhos da rodada, sem dizer de quem é cada um (vale votar no próprio). Empate vai pra
     roleta. O resultado mostra quem desenhou, quem escreveu e quem escolheu.
- Pontos: 1 por voto pra quem desenhou; o vencedor da rodada dá mais 2 pra quem desenhou, 1 pra quem escreveu o texto e 1
  pra quem escolheu o personagem. Com duas rodadas ou mais, os vencedores disputam uma votação final, que vale mais 3 pra
  quem desenhou. No fim: o melhor da partida (antes e depois), o placar e tudo o que foi feito, por rodada.
- Nada fica de fora: tema que o dono não escreveu a tempo e personagem que ninguém escolheu são sorteados (e marcados);
  com menos textos que gente, um texto vai pra mais de uma pessoa; se alguém cai antes do desenho, o que era dele passa pra outro (que
  faz dois, com o tempo dobrado); trabalho sem desenho entra na votação do mesmo jeito. Cada fase é de quem está no ar
  quando ela abre: quem entra no meio pega a próxima. "Sair" no meio conta como cair.
- Cada fase tem o seu tempo no lobby (ou sem limite), e o host pode seguir sem esperar. O que a pessoa já tinha feito vai
  sozinho quando o tempo acaba.
- **Desenhar por cima:** o quadro (`src/components/desenho/`, propriedade `fundo`) mostra a imagem do personagem num
  canvas próprio, atrás dos traços, e exporta só os traços, transparentes; as telas põem um por cima do outro. Assim
  funciona também com as imagens que o site não pode ler (JoJo, Yu-Gi-Oh! e as outras de `SEM_CORS`). Nessas, o balde só
  pinta dentro de um contorno fechado e o conta-gotas só pega cor dos traços.
- Regras em `src/online/tunado.ts`, tela em `src/modes/online/Tunado.tsx`, testes em `src/online/tunado.test.ts` e
  `tests/online-tunado.spec.ts`.

### Corrida de bolinhas

- Aba Online, modo Corrida de bolinhas (sem sala: [aba Bolinhas](#aba-bolinhas-sem-sala)). O host marca as franquias (com o [filtro por franquia](#filtro-por-franquia-desenho-camiseta-campeonato-draft-ranking-top-da-galera-time-dos-sonhos-frankenstein-tunado-corrida-de-bolinhas-pilote-a-bolinha-e-empurra-empurra)),
  os personagens por pessoa (1 a 5; o padrão é 2, e a conta cai sozinha em sala cheia pra caber no limite de 40
  bolinhas), as corridas (1 a 5), o tamanho e a dificuldade da pista, o céu (um sorteado por corrida ou sempre o mesmo) e
  o tempo do palpite (30 a 90 s ou sem limite). Dá pra jogar sozinho.
- Cada um escolhe seus personagens em segredo, de qualquer franquia marcada. Repetido vira uma bolinha só, com todos os
  donos. Com menos de 6 bolinhas, entram convidados sorteados.
- Antes de cada corrida a pista aparece e cada um palpita quem chega em 1º, 2º e 3º. A fase fecha quando todos no ar
  palpitam, no fim do tempo ou com o "Largar agora" do host. Quem não palpitou só não pontua.
- As bolinhas correm sozinhas, com câmera geral. O host pode pular pro resultado.
- Pontos: personagem no lugar certo vale 3; no pódio, mas em outro lugar, 1; acertar os três dá mais 3. A corrida
  seguinte usa os mesmos personagens numa pista nova. No fim: o placar e os pódios.
- Na rede só viajam as sementes: o host calcula a corrida inteira na largada e cada aparelho repete a mesma conta. A
  semente da corrida só sai do host na largada, porque com ela dá pra saber quem ganha. Aparelho com outra versão da
  física (`VERSAO_BOLINHAS`) mostra um aviso no lugar da cena; o resultado continua valendo.
- Regras em `src/online/corrida.ts`, tela em `src/modes/online/Corrida.tsx`, testes em `src/online/corrida.test.ts` e
  `tests/online-corrida.spec.ts`. Pista e física em `src/bolinhas/`, cena 3D em `src/modes/bolinhas/`.

### Pilote a bolinha

- Aba Online, modo Pilote a bolinha (sem sala: [aba Bolinhas](#aba-bolinhas-sem-sala)). As mesmas opções de franquia, corridas, pista e céu da Corrida de bolinhas, mais
  "Bolinhas batem umas nas outras" (desligado, uma passa por dentro da outra). Dá pra treinar sozinho.
- Cada um escolhe um personagem (podem repetir) e controla a própria bolinha, com a câmera atrás dela. Quem não escolhe
  até a largada corre com um sorteado. Dá pra trocar de personagem entre uma corrida e outra. Quem entra no meio assiste
  e corre a próxima.
- Depois que o primeiro chega, os outros têm 30 segundos. Também há um limite geral (4 vezes o tempo do piloto
  automático na pista, no mínimo 90 s) e o host pode encerrar a corrida.
- Pontos por lugar: 10, 8, 6, 5, 4, 3, 2, 1 e, do 9º em diante, 1. Quem não chega não pontua e fica na classificação
  pela distância que andou.
- Cada aparelho simula a própria bolinha e manda a posição umas 15 vezes por segundo. As posições passam pelo host fora
  do estado da sala (`src/online/posicoes.ts`); no estado só entram as chegadas, com o tempo medido em cada aparelho e
  recusado pelo host quando não é possível.
- Regras em `src/online/pilotos.ts`, tela em `src/modes/online/Pilotos.tsx`, testes em `src/online/pilotos.test.ts` e
  `tests/online-pilotos.spec.ts`.

### Empurra-empurra

- Aba Online, modo Empurra-empurra (sem sala: [aba Bolinhas](#aba-bolinhas-sem-sala)). Cada um é uma bolinha com o
  personagem dentro, numa arena que flutua. O chão treme, pisca e cai aos pedaços; o último de pé vence a rodada. De 1 a 9
  rodadas, com arena nova a cada uma, três tamanhos e três ritmos de queda.
- O chão que sobra nunca se parte em dois, e no fim cai inteiro: toda rodada acaba. O chão dura
  85, 62 ou 42 segundos conforme o ritmo, com 15% a menos na arena pequena e a mais na grande.
- Impulso com recarga de 2,4 segundos: empurra forte quem estiver na frente. Espaço, botão na tela ou botão do controle.
- A câmera vai atrás da bolinha e vira pra onde a pessoa manda; levar um empurrão não vira a câmera (`rumo.ts`). Setas na
  borda da tela mostram quem está perto e fora da vista, e um mapinha mostra o chão que sobrou.
- Pontos: 1 por bolinha que caiu antes da sua, mais 2 pra quem vence. Quem cai com menos de 0,1 segundo de diferença
  divide o lugar e os pontos; se o host encerra a rodada, quem está de pé divide a vitória.
- Até 9 adversários do computador (16 bolinhas ao todo), em três jeitos. Eles só sabem o que aparece na tela: um ladrilho
  só é perigoso pra eles depois que começa a avisar. Pontuam como todo mundo.
- Na rede, o host simula todo mundo, e os jogadores só mandam o comando: um empurrão tem que ser o mesmo pros dois lados.
  O host manda uma foto umas 15 vezes por segundo, fora do estado da sala; cada aparelho anda com a mesma física da foto
  até agora (`previsao.ts`), pra própria bolinha responder na hora. No estado só entram as quedas. As quedas do chão saem da
  semente e não viajam. Com a aba do host escondida a rodada continua (`src/online/relogio.ts`, um Worker).
- Quem cai da sala continua na rodada pelo computador até voltar; quem o host remove sai da arena na hora; quem entra no
  meio assiste e joga a próxima.
- Mudou a física ou o gerador da arena: some 1 em `VERSAO_EMPURRA` (`src/bolinhas/arena.ts`).
- Motor em `src/bolinhas/` (`arena.ts`, `ringue.ts`, `brigoes.ts`, `rodada.ts`, `previsao.ts`), regras em
  `src/online/empurra.ts`, a ligação dos dois em `src/online/empurra-mesa.ts`, tela em `src/modes/online/Empurra.tsx` e a
  cena em `src/modes/bolinhas/` (`motor-empurra.ts`, `cena-arena.ts`, `radar.ts`). Testes ao lado de cada um e em
  `tests/online-empurra.spec.ts`.

### Aba Bolinhas (sem sala)

- Aba **Bolinhas** (link direto `?aba=bolinhas`): os três modos neste aparelho, sem sala e sem conexão com outros
  aparelhos. A internet só serve pra abrir o site, as listas e as imagens dos personagens. A configuração fica em
  `pdx-bolinhas`.
- Corrida de bolinhas: de 1 a 8 pessoas na mesma tela, uma de cada vez, tanto pra escolher os personagens quanto pra dar
  o palpite. Sem relógio. Durante a corrida aparece o palpite de cada uma.
- Pilote a bolinha: uma pessoa contra até 9 adversários do computador (0 = sozinho), em três ritmos. Eles usam o piloto
  automático e batem em quem joga, e quem joga bate neles (`src/bolinhas/rivais.ts`). Não vale o limite de 30 segundos
  depois do primeiro. Ao desistir, ou ao ver o resultado antes de todos chegarem, os adversários ficam com o tempo que
  fariam.
- Empurra-empurra: uma pessoa contra 1 a 9 do computador. Ao desistir, a sua bolinha cai e o resto da rodada termina na hora.
- As regras e as telas são as da sala: `src/modes/bolinhas/local.ts` roda `reduce` e `viewFor` no próprio aparelho, e as
  telas pegam as ações de `useMesa` (`mesa.ts`), que vem da sala ou do jogo local. Testes em `rivais.test.ts`,
  `local.test.ts` e `tests/bolinhas.spec.ts`.

### Pista, física e cena 3D das bolinhas

- `src/bolinhas/pista.ts` monta a pista a partir de uma semente: peças em fila (curva, espiral, ladeira, pinos, barra que
  gira, pêndulos, salto, plataforma que se mexe, turbo, ponte estreita...), sem um trecho atravessar outro. Antes de valer,
  seis bolinhas no piloto automático correm nela (`sortearPista`, em `corrida.ts`): se alguma não chega ou cai demais, sai
  outra. Quem cai volta pro começo do trecho; depois de quatro quedas no mesmo lugar, o trecho é pulado.
- A física (`fisica.ts`) é própria e determinística: 120 passos por segundo e só contas que saem iguais em todo navegador
  (nada de `Math.sin`, `Math.pow`...; um teste confere). Por isso a corrida automática viaja pela rede só como semente.
  Mudou a física ou o gerador: some 1 em `VERSAO_BOLINHAS` (`tipos.ts`).
- A cena (`src/modes/bolinhas/`) usa o Three.js, que só carrega quando um dos modos abre. Personagem cuja imagem não manda
  CORS aparece como `<img>` por cima da cena. Aparelho lento perde resolução e sombra sozinho.
- Efeitos (`efeitos.ts` faz as contas, `efeitos-cena.ts` desenha): a luz vem de onde o sol está pintado em cada céu, a
  neblina tem a cor do horizonte, a bolinha amassa na batida, a câmera treme com a força dela e abre com a velocidade, e uma
  fita de luz segue a sua bolinha e a da frente. Nada disso mexe na física. Com "reduzir movimento" ligado no aparelho, a
  câmera não treme nem abre.
- Céu: sete prontos, pintados na hora (`ceus.ts`). No botão "Céu" cada um troca o da própria tela, inclusive por uma
  imagem do aparelho (foto 360 ou comum), guardada só ali (`pdx-ceu`, `pdx-ceu-img`).

### Futebol

- Aba **Futebol** (link direto `?aba=futebol`): de 1 a 4 pessoas neste aparelho, sem sala. Aba Online, modo Futebol: cada
  pessoa no seu aparelho, até 10 de cada lado. Visão de cima com câmera inclinada, desenhada em 2D (canvas).
- **Times:** de 2 a 11 por lado, contando o goleiro, que é do computador. O campo, a câmera e o cenário crescem com o
  número de jogadores (quadra, arena, estádio; as medidas saem de `src/futebol/campo.ts`). Cada um entra num time, escolhe
  a sua parte dos personagens de qualquer franquia, e as vagas que sobram vêm de um dos 12 times prontos
  (`src/futebol/times.ts`, misturando franquias) ou de um sorteio nas franquias marcadas (o filtro por franquia vale só
  pra esse sorteio). Com 3 pessoas, uma joga sozinha.
- **Placas em volta do campo:** quem cria a sala (ou joga sem sala) escreve as mensagens, de 1 a 12, com até 28
  caracteres cada (`src/futebol/placas.ts`). No estádio, as faixas da torcida usam as mesmas mensagens.
- **Bandeira do time:** antes da partida, cada time desenha a sua, e quem é do mesmo time desenha junto, na mesma folha, ao
  mesmo tempo. Ela balança na torcida e entra na comemoração do gol; time que não desenhou fica com a bandeira lisa. Na sala
  é um passo entre os times e a escalação (o host pode desligar): os traços só vão pra quem é do time, e o host manda a
  todos a imagem pronta (`futPano`). Sem sala, fica em `pdx-futebol-bandeiras`.
- **Atributos** (velocidade, chute, passe, drible, defesa, força): sorteados a cada partida. A franquia só puxa a
  distribuição pra um lado (`TENDENCIAS`, em `atributos.ts`), sem dar pontos a mais.
- **Jogo:** cada pessoa controla um jogador por vez e troca quando quer; os outros são do computador (três níveis). Passe,
  enfiada, lançamento, tabela, chute com força e com efeito, cabeceio, voleio, bicicleta, corte, caneta, giro, chapéu, bote e
  carrinho.
- **Regras:** lateral, tiro de meta, escanteio, impedimento (a partir de 5 por time), falta com vantagem e barreira, cartões
  e expulsão, pênalti, acréscimos, intervalo com troca de lado e decisão por pênaltis. Faltas, impedimento e decisão por
  pênaltis podem ser desligados.
- **Comandos:** teclado, botões na tela e controle de videogame (API Gamepad), todos em "Ver os comandos". Teclado e tela têm
  um botão pra cada jogada (`BOTOES`, em `tipos.ts`); o controle tem poucos botões que se combinam (`PAD`; `pessoas.ts`
  resolve as combinações): chute no gatilho direito, passe no botão da esquerda, o gatilho esquerdo protege a bola ou
  cerca, o ombro direito leva o passe pelo alto, e o botão de baixo empurra a bola, dribla (com o gatilho esquerdo) ou dá
  chapéu (com o ombro). Os botões do controle são trocáveis e ficam em `pdx-futebol-controles`; a configuração sem sala,
  em `pdx-futebol`; o som ligado ou não, em `pdx-futebol-som`.
- **Som:** gravações de domínio público em `public/futebol/sons/` (`creditos.txt` diz a origem de cada uma), baixadas só quando
  a partida abre com o som ligado. `src/modes/futebol/som.ts` diz o que toca em cada lance (`receita`) e faz a torcida
  subir com a bola perto do gol. Som novo: arquivo na pasta, linha no `creditos.txt` e entrada no `BANCO` (um teste confere).
- **Visual:** canvas 2D. `luz.ts` tem a direção da luz de cada cenário, as sombras, a grama e o `Folego`, que tira os
  enfeites sozinho em aparelho lento; `festa.ts`, a festa da torcida (bandeiras, flashes, fumaça e a ola); `destaque.ts`, a faixa com
  quem fez o gol. A imagem para por alguns centésimos de segundo na pancada (`CONGELA`, em `cena.ts`), mas a partida não.
- **Arquibancada:** personagens sorteados das franquias que não estão em campo; se elas forem poucas, colegas de quem joga completam
  (`src/futebol/torcida.ts`). Só entra imagem que dá
  pra recortar (`espectador`, em `figuras.ts`), mais escura que os jogadores; cada fileira é pintada uma vez só. Enquanto eles
  não chegam, ou com a economia de dados ligada, fica a torcida comum.
- **Contorno dos jogadores:** branco por dentro e a cor do time por fora, refeito em cada tamanho (`contornar`, em `figuras.ts`).
- A bola é um Bakugan dentro de uma esfera transparente.
- **Na sala,** a partida roda no aparelho do host (60 passos por segundo), fora do estado da sala: os outros mandam os
  comandos e recebem de 20 a 30 quadros por segundo, mostrados com um pequeno atraso. Quem cai é substituído pelo
  computador até voltar; quem entra no meio assiste e joga a próxima. Mudou o que viaja nos quadros: some 1 em
  `VERSAO_FUTEBOL` (`jogo.ts`).
- Código: motor e regras em `src/futebol/` (puro), tela em `src/modes/futebol/`, sala em `src/online/futebol.ts` (regras da
  sala), `src/online/futebol-mesa.ts` (host e convidado) e `src/modes/online/Futebol.tsx`. Testes ao lado de cada um,
  `tests/futebol.spec.ts` e `tests/online-futebol.spec.ts`.

### Filtro por franquia (Desenho, Camiseta, Campeonato, Draft, Ranking, Top da galera, Time dos sonhos, Frankenstein, Tunado, Corrida de bolinhas, Pilote a bolinha e Empurra-empurra)

- Na configuração do Desenho, da Camiseta (nas ideias), do Campeonato, do Draft, do Ranking, do Top da galera, do Time dos sonhos, do Tunado, da Corrida de bolinhas, do Pilote a bolinha, do Empurra-empurra e do Frankenstein (nas ofertas; na sala online e, no
  Campeonato e no Ranking, sozinho) dá pra escolher quem entra no sorteio de cada franquia que tem filtro: gerações do
  Pokémon, partes do JoJo e o que mais estiver em `DEF_FACETAS` (`src/filtros/facetas.ts`), lido do catálogo da
  franquia (`public/catalogo/`, o mesmo da aba Catálogo, baixado só quando o filtro é aberto ou está ligado).
- Uma linha pequena, "Filtrar: Pokémon: geração I ▾", com um botão por franquia escolhida que tem filtro (com mais de
  4, as sem filtro ficam atrás de "escolher entre N franquias"). O botão abre um chip por valor, com quantos personagens
  têm cada um, "Todas" pra voltar ao padrão, pelo menos um ligado e quantos personagens entram. Com mais da metade
  ligada, o texto diz o que ficou de fora ("menos Parte 3"). Na sala, só o host muda; os outros veem.
- Quando o filtro deixa menos personagens que o modo pede, aparece um aviso na configuração: o campeonato fica com a
  chave que cabe (12 personagens num de 16 = 8), o top do Ranking fica do tamanho do que sobrou, no Draft cada um vê
  menos opções daquela franquia e no Frankenstein os últimos atributos ficam com menos opções. O resumo da barra de
  começar cita o filtro.
- Na sala, o filtro fica em `filtros` dentro da configuração de cada modo (`cup`, `draft`, `rank`, `galera`, `times`, `frank`, `tunado`,
  `corrida`, `pilotos`, `empurra`, `futebol` (só no sorteio das vagas), `desenho`, `camiseta`; sem o campo = sem filtro, como a configuração salva antiga em `pdx-online-cfg`). O host espera os
  catálogos das franquias filtradas antes de sortear e troca as listas pelas filtradas em todo sorteio do modo
  (`src/online/filtros.ts`), inclusive nas partidas de Ao vivo, Telefone e Monstro do Desenho. Não começa se o
  catálogo não carregou ou se ninguém passa no filtro. Quem recebe a configuração limpa o filtro com `limparFiltros`
  (`src/online/protocol.ts`).
- Sozinho, o filtro do Campeonato e do Ranking fica só na memória, como o resto da configuração deles. O Ranking com
  filtro sorteia com um saco só na memória, pra não mexer no saco salvo da franquia (`pdx-bags`).
- Código: `src/filtros/` (facetas, listas filtradas e avisos) e `src/components/FiltroFranquias.tsx` (tela).

### Adivinha

Aba **Adivinha** (link direto `?aba=adivinha`): adivinhar um personagem de LoL, Overwatch, Deadlock, Pokémon, JoJo,
SMT + Persona (as duas juntas), Super Mario, Donkey Kong, Mega Man, Marvel ou DC. Cada chute usa o autocompletar (nome e miniatura, sem diferenciar acento e maiúscula,
sem repetir) e Enter escolhe.

- **Clássico**: tabela com as informações do catálogo (`public/catalogo/<chave>.json`) de cada chute comparadas com as
  do secreto: verde = igual, amarelo = parte em comum, vermelho = nada em comum; em número (ano, nível,
  estágio, geração, altura, peso) uma seta grande atrás do valor aponta pra onde está o secreto; `?` = sem informação.
  A legenda fica embaixo da tabela. Colunas: LoL (classe, região, alcance, dano, recurso, ano de lançamento, gênero),
  Overwatch (função, subfunção, afiliação, país, espécie), Deadlock (tipo, arma, disparo, gênero), Pokémon (tipo 1,
  tipo 2 com "Nenhum", geração, estágio, cor, forma, habitat, altura em m, peso em kg), JoJo (parte, alcance, forma,
  mecânica), SMT + Persona (raça, com "Persona" pras Personas, arcana, mitologia, nível, fraqueza, resiste, atributo
  mais forte) e Super Mario e Donkey Kong (tipo: jogável, aliado, coadjuvante, inimigo ou chefe; espécie; série e jogo
  de estreia; ano de estreia), Mega Man (série, jogo de estreia, ano de lançamento, criador, fraqueza) e Marvel e DC
  (lado, equipe, gênero, espécie só na Marvel, identidade, olhos, cabelo, ano de estreia, número de aparições).
- **Imagem**: um recorte nítido da arte (1/5 da largura) num ponto sorteado, longe de onde o rosto costuma ficar; cada
  erro abre um pouco, e a imagem inteira aparece no 10º erro. **Blur**: zoom desfocado que afasta e clareia aos poucos,
  também até o 10º erro.
- **Emoji**: `public/adivinha/emoji/<chave>.json` (`{ "Nome": "🦊💋🌙✨" }`); começa com 1 emoji e revela mais 1 por
  erro. Só entra quem tem emoji; franquia sem arquivo fica com o Emoji desligado.
- **Desafio do dia**: percurso por franquia, Clássico → Imagem → Blur → Emoji, cada etapa com o personagem do dia dela
  (o mesmo pra todo mundo: data de Brasília + franquia + etapa, índice na lista ordenada por nome). A etapa seguinte só
  abre depois de resolver a anterior; dá pra desligar etapas (pelo menos uma fica; a escolha fica no navegador) e etapa
  sem dados sai sozinha. O dia conta quando as etapas ligadas terminam: sequência de dias e chutes por percurso em
  `pdx-adivinha-v1` (e a média de cada etapa). No fim, "Próxima franquia" pula as já feitas; com todas feitas, o resumo
  do dia.
- **Livre**: um submodo solto (um personagem atrás do outro, com "Desistir") ou **Todos**, o ciclo das etapas ligadas
  com um personagem por etapa; no fim do ciclo, "Recomeçar o ciclo" ou "Próxima franquia".
- **Recorte** (Pokémon: gerações I a IX; JoJo: Parte 3 a 9 e Kishibe Rohan, e o Stand entra se tiver uma das partes
  ligadas; Super Mario e Donkey Kong: série do jogo de estreia; Mega Man: série clássica ou X; Marvel e DC: herói, anti-herói ou vilão): no Livre e na sala online dá pra escolher quem entra, com a contagem na tela, "Todas" pra voltar ao padrão e
  pelo menos uma ligada. Vale pro sorteio, pro chute e pro autocompletar; trocar no meio começa um personagem novo. Fica
  em `pdx-adivinha-v1` (`recortes`; sem o campo = todas). O desafio do dia não usa: é o mesmo personagem pra todo
  mundo. É genérico: cada franquia pode ter um `recorte` (campo do catálogo e valores) em `src/adivinha/grupos.ts`.
- Entra quem está na lista do site e no catálogo. Só no Adivinha: Pokémon só com as espécies (sem Mega, Gigantamax nem
  formas, que têm `variante` no catálogo, nem Paradoxos e Unown) e SMT + Persona sem as Picaro.
- **Online** (aba Online, modo Adivinha, "vez de cada um"): o host marca uma ou mais franquias (cada uma com o
  recorte, se tiver), um ou mais modos (Clássico, Imagem, Blur, Emoji), as rodadas e o tempo por vez, que pode ser sem
  limite. Com várias franquias, cada partida sorteia uma; com vários modos, cada rodada passa por todos eles, na ordem (4 modos e 1
  rodada = 4 partidas). O secreto fica só no navegador do host (os outros recebem as pistas; no Imagem
  e no Blur a imagem precisa ir, e o endereço dela pode entregar o nome pra quem fuçar a rede). Um chute por vez, na
  ordem da sala; tempo esgotado passa a vez, quem cai é pulado; quem acerta ganha a rodada. Placar no fim.
- O formato de `pdx-adivinha-v1` ganhou `v: 2`: o salvo antigo é migrado na leitura (o "imagem" de antes, que era o
  desfoque, vira "blur", e a sequência do percurso começa com a da etapa jogada por último).

### Paleta

Aba **Paleta** (link direto `?aba=paleta`): a imagem de um personagem aparece por alguns segundos; depois a figura
fica sem cor, dividida nas partes das cores principais (tipo livro de colorir), e a pessoa pinta cada parte de memória,
vendo a figura mudar junto. Só sozinho por enquanto.

- **Configuração** (fica em `pdx-paleta-v1`): as franquias do sorteio (as do site e as personalizadas; cada rodada
  sorteia uma das marcadas e depois o personagem, com um saco só na memória, sem repetir na partida), as rodadas (3, 5
  ou 10), as cores (3, 4 ou 5) e o tempo pra olhar (3, 5 ou 8 s). As franquias cujas imagens não deixam recolorir
  aparecem desabilitadas, com o aviso "a imagem dessa franquia não deixa recolorir" (veja "De onde vêm os pixels").
- **Rodada**: a imagem (já carregada antes de o tempo começar) fica na tela com a barra do tempo ("Já decorei" esconde
  antes). Depois, no lugar dela, a figura recolorida (canvas): cada parte da figura é uma casa, da que ocupa mais área
  pra que ocupa menos. Parte ainda sem cor fica cinza neutro, claro e listrado (como as casas vazias), com a luz e a
  sombra do original em pouco contraste: a forma aparece sem entregar a cor. Toque numa casa ou direto na parte, na
  figura (um toque um pouco fora de uma parte fina ainda acerta), e escolha a cor no seletor (react-colorful, com o
  campo hexadecimal); a parte escolhida ganha um contorno que pulsa (parado com movimento reduzido) e a figura muda
  enquanto o seletor é arrastado. As casas começam sem cor (pra não dar ponto de graça); "Confirmar paleta" só libera
  com todas pintadas. Enquanto a pessoa vê o resultado, a próxima rodada já é sorteada e carregada.
- **Nota**: cada casa é uma parte, então a cor da casa `i` é comparada com a cor real da parte `i` (a cor certa na parte
  errada não vale) e ganha `10·e^-(ΔE/0,16)^1,6`, com ΔE a distância no OKLab (0,02 ≈ 9,6; 0,08 ≈ 7,2; 0,15 ≈ 4,1;
  0,25 ≈ 1,3). A rodada vale a média das partes (0 a 10) e a partida soma as rodadas. O resultado mostra o original ao
  lado da figura com as cores da pessoa e, parte a parte, a cor real (com a fração da figura) ao lado da montada, a
  nota e o que mais as separa ("mais escura", "mais apagada", "outro tom (a real puxa pro azul)"). No fim, as rodadas
  com as duas paletas e a soma.
- **Recorde**: a melhor média por rodada numa partida, separado por dificuldade (cores e segundos), em `pdx-paleta-v1`
  (junto com a configuração e quantas partidas foram jogadas).
- **Paleta real** (`src/paleta/extrair.ts`, sem navegador): a imagem reduzida (lado maior de 96 px) perde o fundo
  (transparente; sem transparência, a cor lisa da borda, apagada por inundação a partir dela; arte com cenário, como a
  splash do LoL, fica inteira, com mais peso no meio), as cores viram um resumo de até 12 (k-means no OKLab, com
  semente fixa) e o resumo é juntado até as N cores: sai mancha de menos de 1% da área, e juntam primeiro as mais
  parecidas, com luz e sombra da mesma cor antes de cores diferentes e área pequena antes de área grande. Cores a menos
  de 0,04 uma da outra viram uma, então personagem de poucas cores tem menos casas do que o pedido (nunca menos de 2).
  `paletaComGrupos` diz em qual das N cores foi parar cada cor do resumo.
- **Partes e recoloração** (`src/paleta/regioes.ts`, sem navegador): a mesma imagem, reduzida a 300 px no lado maior,
  vira um mapa uma vez por rodada: cada pixel fica com a cor do resumo mais perto dele (e daí com a cor real em que
  ela foi parar), a claridade e a opacidade dele; o fundo é o mesmo da paleta (o serrilhado do recorte entra, com a
  opacidade dele) e um filtro de maioria limpa os pixels soltos. Pra pintar, no OKLab, a claridade de cada pixel é a
  da cor escolhida mais a diferença entre a dele e a da cor real da parte (a luz e a sombra do original ficam), e o
  croma é o da cor escolhida, apagando na direção do branco ou do preto quando a claridade sobe ou desce. Pintada com
  as cores reais, a figura volta quase ao original. Cada troca de cor refaz uma tabela de 256 tons por parte e o
  canvas é repintado no máximo uma vez por quadro: cerca de 1 ms por pintura num mapa de 300×300.
- **De onde vêm os pixels** (`src/paleta/fonte.ts`): ler a imagem no canvas só funciona se o servidor dela manda CORS,
  e sem os pixels não dá pra recolorir. Medido em 17/12/2026 num Chromium headless na origem do site publicado (seis
  imagens de cada franquia): deixam Pokémon, Digimon, LoL, Zelda, Minecraft, Super Mario e Donkey Kong; SMT, Persona,
  Sujimon e as personalizadas são do próprio site. As da Fandom (Bakugan, Kamen Rider, Overwatch e Mega Man) não
  carregam no navegador headless (Cloudflare), mas respondem com `access-control-allow-origin: *` a um pedido com
  cabeçalhos de navegador; Marvel e DC medidas em 22/12/2026, também assim. Não deixam (carregam, mas não com `crossOrigin`): JoJo, Yu-Gi-Oh!, Final Fantasy, Brainrot e
  os renders da Deadlock Wiki; essas ficam fora da Paleta (`SEM_CORS`). O LoL também fica de fora (`COM_CENARIO`): a splash é uma cena com fundo e vira manchas grandes, sem partes do personagem. Se a imagem de um personagem não deixar ler
  mesmo assim (o servidor mudou), o jogo sorteia outro (até 12 tentativas por rodada; depois avisa). Franquia nova com
  imagem que deixa ler funciona sem nada; sem CORS, ponha a chave em `SEM_CORS`.
- **Online**: não tem ainda. Faltaria um modo na sala (`OnlineMode`, configuração, jogo e visão em `src/online/`,
  regras no `room.ts`, validação no `protocol.ts`, relógio no `runtime.ts`, tela e lobby em `src/modes/online/`): o
  host sorteia e lê a paleta (só o aparelho dele precisa ler a imagem pra paleta; as partes, cada aparelho tira da
  imagem ou recebe do host), manda a imagem a todos na hora de olhar, guarda a paleta real até todo mundo responder (pra
  ninguém achar a resposta no estado da sala) e soma as notas.
- Código: `src/paleta/` (cores, extração, partes e recoloração, nota, partida, recorde, sorteio) e `src/modes/paleta/`
  (`Paleta.tsx`, a tela; `Recolorida.tsx`, o canvas da figura).

### Autobatalha com amigos

1. Na aba **Autobatalha**, toque em **Criar sala online** (bloco "Jogar com amigos", no lobby). Aparecem o código de 4
   letras e o link (`…/?autobatalha=ABCD`): **Copiar link** e mande pros amigos (até 8 pessoas; o resto vira bot).
2. Quem abre o link cai direto na sala. Cada um escolhe o nome, o ícone e o tabuleiro (todo mundo vê). Só quem criou a
   sala (o anfitrião, com a coroa) muda as regras (relógio, segundos, dificuldade dos bots), tira alguém e toca em
   **Começar partida**.
3. Na partida cada um joga no próprio navegador: compra, posiciona e vota **Pronto** (com todos prontos, a luta começa
   na hora). Cada um vê a própria luta; a rodada segue quando todos terminam de ver (ou pulam).
4. **Quem criou a sala precisa deixar a página aberta até o fim** (de preferência visível), mesmo eliminado: é ela que
   roda a partida de todos. Se ela fechar, a sala acaba e todo mundo vê o aviso.
5. Quem cai continua na partida (um bot joga por ele) e volta abrindo o link de novo no mesmo navegador (ou, de outro,
   com o mesmo nome). Se não conectar, valem as dicas de rede e TURN do [RELATORIO.md](RELATORIO.md#como-testar-com-amigos).
6. Todo mundo precisa estar na mesma versão do site: se aparecer "versão diferente", recarreguem a página.

## Franquias

Cada franquia é um arquivo em `src/sources/`, na ordem de `SOURCES` (`src/sources/index.ts`).

| Chave | Rótulo | Lista | Imagem |
|---|---|---|---|
| `pokemon` | Pokémon | PokeAPI (`pokemon-species`) e, no fim, as Megas, Primais, formas regionais e outras formas que mudam de verdade, como Giratina (Origin) (`pokemon`) | arte oficial do repositório de sprites da PokeAPI |
| `digimon` | Digimon | Digi-API, todas as páginas | da própria API (detalhe sob demanda) |
| `smt` | SMT | `src/sources/smt.json` (pacote npm `megaten`), 297 demônios | `public/smt/*.webp` |
| `persona` | Persona | `src/sources/persona.json` (mesmo pacote), 95 personas dos personagens | `public/smt/*.webp` |
| `jojo` | JoJo | JoJo Wiki, categorias de Stands | imagem principal da página |
| `ygo` | Yu-Gi-Oh! | YGOPRODeck, os 3000 monstros mais vistos (cache de 7 dias) | arte recortada da YGOPRODeck |
| `bakugan` | Bakugan | Bakugan Wiki (Fandom) | imagem principal da página |
| `lol` | LoL | Data Dragon da Riot (versão mais nova) | splash centralizada do CommunityDragon, recortada pra preencher a carta |
| `overwatch` | Overwatch | OverFast API | render da Overwatch Wiki; sem ele, o retrato da API |
| `deadlock` | Deadlock | Deadlock API (`api.deadlock-api.com`), só heróis jogáveis | render da Deadlock Wiki (500px); sem ele, a carta da API |
| `ff` | Final Fantasy | `public/ff/list.json`, gerado pelo `ff.mjs` a partir da MoogleAPI (só monstros, sem personagens) | `images.moogleapi.com` |
| `zelda` | Zelda | `public/zelda/list.json`, gerado pelo `zelda.mjs` a partir da Zelda Wiki (inimigos e chefes da série inteira, sem aliados nem armadilhas) | modelo, render ou arte da wiki (`cdn.wikimg.net`) |
| `brainrot` | Brainrot | `public/brainrot/list.json`, gerado pelo `brainrot.mjs` a partir do sitemap do Animal Brainrot | `static.animalbrainrot.com` |
| `minecraft` | Minecraft | `public/minecraft/list.json`, gerado pelo `minecraft.mjs` a partir da Minecraft Wiki (mobs, sem variantes de cor) | imagem da página da wiki |
| `kamenrider` | Kamen Rider | `public/kamenrider/list.json`, gerado pelo `kamenrider.mjs` a partir da lista oficial de Riders da Kamen Rider Wiki | render do traje, da wiki |
| `mario` | Super Mario | `public/mario/list.json`, gerado pelo `mario.mjs` a partir da Super Mario Wiki (série principal, pilotos do Mario Kart, chefes e parceiros dos RPGs) | imagem da ficha da wiki (`mario.wiki.gallery`) |
| `dk` | Donkey Kong | `public/dk/list.json`, gerado pelo mesmo `mario.mjs` (série Donkey Kong: Kongs, Kremlings, bichos, inimigos e chefes) | imagem da ficha da wiki (`mario.wiki.gallery`) |
| `megaman` | Mega Man | `public/megaman/list.json`, gerado pelo `megaman.mjs` a partir da Mega Man Knowledge Base (Robot Masters da série clássica, Mavericks da X e os principais) | arte da caixa de informações da wiki |
| `marvel` | Marvel | `public/marvel/list.json`, gerado pelo `marvel-dc.mjs` a partir da Marvel Database (350 heróis, vilões e anti-heróis, escolhidos em `marvel-dc-escolhas.mjs`) | imagem da caixa de informações da wiki |
| `dc` | DC | `public/dc/list.json`, gerado pelo mesmo `marvel-dc.mjs` a partir da DC Database (337 personagens) | imagem da caixa de informações da wiki |
| `sujimon` | Sujimon | `public/sujimon/list.json` (gerado pelo `sujimon.mjs`); sem ele, a Yakuza Wiki | `public/sujimon/*.webp` ou a wiki |

- O nome de cada personagem precisa ser único dentro da franquia: o saco de sorteio e o placar guardam pelo nome. Por
  isso o Final Fantasy põe o jogo no nome ("Bomb (FF VII)"), e na Marvel e na DC o codinome sem parênteses é de quem é
  mais ligado a ele ("Flash" é o Barry Allen; os outros são "Flash (Wally West)" e "Flash (Jay Garrick)").
- Super Mario e Donkey Kong vêm da mesma wiki e não repetem ninguém: quem aparece nas duas fica na franquia em que
  estreou (o Donkey Kong no Mario Kart é do Donkey Kong; o Mario e a Pauline, que estrearam no Donkey Kong de 1981, são
  do Super Mario).
- Sujimon é opcional: se as duas fontes falharem, some de tudo. As outras mostram "falhou" no status.
- Se a wiki dos renders (Overwatch, Deadlock) falhar, a franquia carrega igual com a imagem da API.

## Desenvolvimento

React 19 + TypeScript (estrito) + Vite.

```sh
npm ci
npm run dev        # servidor local
npm run build      # gera dist/
npm run check      # typecheck + lint + Vitest + build + Playwright
```

Se o `npm` da máquina estiver quebrado, os mesmos comandos funcionam chamando o Node direto:

```sh
node node_modules/typescript/bin/tsc -b --noEmit
node node_modules/eslint/bin/eslint.js .
node node_modules/vitest/vitest.mjs run
node node_modules/vite/bin/vite.js build
node node_modules/@playwright/test/cli.js test
```

**Estrutura**

- `src/sources/`: uma franquia por arquivo, com o teste Vitest ao lado. `mediawiki.ts` tem a consulta paginada e a
  busca de imagens em lote (50 títulos por pedido) usada pelas wikis.
- `src/core/`: lógica pura sem React (saco de sorteio, campeonato, placar, roleta, localStorage).
- `src/state/`: estado do site e ações dos modos.
- `src/modes/`: um modo por pasta. `src/components/`: Carta, Arena, Roleta, Chaveamento, posições do Ranking, seletores.
- `src/online/`: modo online (redutor puro da sala, protocolo, transporte PeerJS).
- `src/autobatalha/`: a Autobatalha (set, motor de combate, conteúdo, partida, controle) e `online/`, a sala com amigos
  (anfitrião, convidado, protocolo, visão de cada um); a tela fica em `src/modes/autobatalha/`.
- `src/adivinha/`: o Adivinha (franquias e colunas, pistas, desafio do dia, pool, emojis, zoom da imagem, estatísticas,
  carga do catálogo e dos emojis); a tela fica em `src/modes/adivinha/` e a sala online em `src/online/adivinha.ts`.
- `src/paleta/`: a Paleta (cores no OKLab, paleta real da imagem, partes e recoloração, nota, partida,
  recordes); a tela fica em `src/modes/paleta/`.
- `src/customs/`: franquias personalizadas.
- `public/`: imagens e listas locais (`smt/`, `sujimon/`, `ff/`, `zelda/`, `brainrot/`, `minecraft/`, `kamenrider/`, `mario/`, `dk/`, `megaman/`, `marvel/`, `dc/`) e os sons do futebol (`futebol/sons/`).

## Testes

- **Vitest** (`*.test.ts` ao lado do código): fontes, lógica pura e sala online. O `fetch` é falso
  (`src/sources/test-utils.ts`) e responde com `tests/fixtures/`.
- **Playwright** (`tests/*.spec.ts`): o site buildado, sem internet. `tests/helpers.ts` intercepta todas as APIs com as
  fixtures e troca toda imagem externa por um PNG cinza. Roda no tamanho de computador (1280px); o layout de celular
  tem só o essencial em `tests/celular.spec.ts` (390×844 com toque: cabeçalho, abas, rolagem lateral, rodada na tela).
- **Fumaça no site publicado** (`tests/real/`): APIs de verdade, roda à parte com
  `node node_modules/@playwright/test/cli.js test -c playwright.real.config.ts`.

As fixtures são respostas reais reduzidas. `tests/sujidex-mock.ts` e `tests/wiki-renders-mock.ts` montam as respostas
das wikis a partir delas; servem tanto pro Vitest quanto pro Playwright.

## Listas salvas no repositório

Algumas fontes não podem ser lidas pelo navegador (sem CORS) ou dão trabalho demais na hora; um script gera a lista:

- `node ff.mjs`: baixa o bestiário da MoogleAPI pra `public/ff/list.json` (só monstros com imagem). A API não manda
  cabeçalho CORS, então o site lê a lista salva. Ela também lista como monstro os personagens que se enfrenta (Freya,
  Kefka, Sephiroth...): a lista `PESSOAS` do script tira esses, por nome exato e jogo. Rode de novo pra pegar monstros
  novos e confira os avisos.
- `node zelda.mjs`: junta as categorias Enemies e Bosses da Zelda Wiki em `public/zelda/list.json`. A API manda CORS, mas
  seriam ~25 pedidos a cada visita. Sai quem só tem sprite, print ou ícone, os aliados que aparecem como chefe
  (`PERSONAGENS`) e as armadilhas; confira os avisos.
- `node brainrot.mjs`: abre a página de cada bicho do Animal Brainrot pelo sitemap, com pausa, e grava
  `public/brainrot/list.json` (leva meia hora; o site pede frequência semanal, no máximo). O site não tem API aberta.
  Respeita o `noindex` e para em 403, 429 ou 503.
- `node minecraft.mjs`: junta os mobs hostis, neutros e passivos da Minecraft Wiki em `public/minecraft/list.json`. Tira
  jockeys, mobs de 1º de abril e os do Education.
- `node kamenrider.mjs`: lê a tabela "Confirmed List" da Kamen Rider Wiki e grava `public/kamenrider/list.json`, com o
  render do traje de cada Rider. A tabela para no Gotchard: `RECENTES` acrescenta os novos à mão. `IMAGEM` corrige os
  casos em que o texto da página não aponta pro render certo; confira os avisos.
- `node mario.mjs`: lê a Super Mario Wiki e grava `public/mario/list.json` e `public/dk/list.json` (uns 3 minutos). A API
  manda CORS, mas são dezenas de categorias (uma por jogo) e a ficha de cada página. Super Mario: personagens, inimigos e
  chefes da série principal, as espécies dela, os pilotos do Mario Kart, os chefes do Paper Mario, do Mario & Luigi e do
  Super Mario RPG e os parceiros do Paper Mario (`RAIZES` e `EXTRAS`). Donkey Kong: personagens, inimigos, chefes e
  espécies da série, sem o Mario vs. Donkey Kong (Minis e robôs) nem o desenho. Quem está nas duas fica na franquia do
  jogo de estreia. Saem transformações dos heróis (Fire Mario, Cat Peach), personagens de outras séries (Link, PAC-MAN),
  as revanches "X" dos Mario & Luigi, obstáculos (`NAO_PERSONAGEM`) e grupos cujos membros já estão na lista; `IMAGEM`
  troca a imagem de quem tem ficha ruim. O catálogo das duas (`catalogo/mario.mjs` e `catalogo/dk.mjs`) usa a mesma
  coleta: rode `node catalogo.mjs mario dk` depois.
- `node megaman.mjs`: junta os chefes de cada jogo da série clássica (Mega Man de 1987 ao 11, Mega Man & Bass, os de
  Game Boy e o Powered Up) e da X (X ao X8, os dois Xtreme e o Command Mission) da Mega Man Knowledge Base e grava
  `public/megaman/list.json`, com série, jogo de estreia, número de série, criador, arma e fraqueza (da caixa de
  informações) pro catálogo. Entra Robot Master e Maverick; máquina do castelo, forma e página dos quadrinhos, não.
  `FORMAS`, `MAQUINAS` e `IMAGEM` cobrem os casos que as categorias da wiki não resolvem; confira a lista de quem ficou
  de fora. Leva uns 15 s.
- `node marvel-dc.mjs [marvel|dc]`: lê as páginas dos personagens escolhidos em `marvel-dc-escolhas.mjs` na Marvel Database
  e na DC Database e grava `public/marvel/list.json` e `public/dc/list.json` (uns 30 s cada), com lado, equipes, ano de
  estreia, nome verdadeiro, gênero, espécie (só Marvel), identidade, olhos, cabelo, criadores e número de aparições. A
  escolha é à mão (só herói, vilão e anti-herói, os mais conhecidos); quem ficou de fora está em `FORA`, com o motivo, e
  o script avisa de quem aparece muito e não está em nenhuma das duas listas. A equipe é das grandes (`EQUIPES`): vale quem
  já foi membro algum dia. Rode `node catalogo.mjs marvel dc` depois.
- `node skins-lol.mjs`: lista as skins de cada campeão do LoL (Data Dragon) em `public/adivinha/skins/lol.json`, pro modo
  Imagem da aba Adivinha, que mostra o recorte da splash de uma skin sorteada. Confere cada splash com HEAD (as cromas
  não têm). Rode de novo quando saírem skins ou campeões novos.
- `node sujimon.mjs recortar`: recorta os screenshots do Sujidex de `sujimon/_orig/` pra `public/sujimon/`. Instruções
  no começo do arquivo.
- `node catalogo.mjs [chaves]`: gera `public/catalogo/<chave>.json` com o que a fonte informa de cada personagem (um
  coletor por franquia em `catalogo/`). A aba **Catálogo** lista cada franquia com essas informações, filtros e marcações
  do Set 1 do modo estilo TFT (salvas em `pdx-set1`), e exporta/importa um `set1.json`.
- Planejamento do Set 1 na mesma aba: grupo "Set 1 (base)", classes (com a ult padrão), linhas e rascunhos de
  habilidade vêm de `public/catalogo/set1-base.json` (gerado por `node docs/tft/base/gerar.mjs`); classes, habilidade,
  custo (1 a 5) e linha evolutiva de cada personagem (vista Linhas, subabas Classes e Custos, que conta quantos cabem em
  cada custo e avisa quem passou do limite) ficam em `pdx-set1-plano` e vão no `set1.json` (Importar restaura).
- `node autobatalha.mjs [exportação]`: transforma a exportação do Catálogo (padrão `docs/tft/set1-escolhas-v5.json`)
  no set do modo Autobatalha, `public/autobatalha/set1.json` (campeões, formas, ult de transformação, imagens dos
  Bakugan e monstros do Final Fantasy). Regras em `docs/tft/autobatalha.md`; confira os avisos no fim.

## Publicação

O trabalho acontece na branch `react`. O workflow `.github/workflows/pages.yml` roda typecheck, lint, Vitest e build em
todo push; na `react` (e em PRs) roda também o Playwright. Só a `main` publica no GitHub Pages:

1. Commit e push na `react`; esperar o CI ficar verde.
2. `git merge --no-ff react` na `main` (mensagem "Merge da branch react: ...") e push.
3. Esperar o deploy e rodar o teste de fumaça contra o site publicado.

## Dados dos jogadores

Ficam no localStorage com as chaves `pdx-stats` (placar e histórico), `pdx-bags` (saco de sorteio por franquia) e
`pdx-ygo-v1` (cache da lista de Yu-Gi-Oh!). O nome e o formato dessas chaves não mudam, pra ninguém perder o placar.
A Autobatalha usa chaves próprias: `pdx-autobatalha-v1` (partida em andamento), `pdx-autobatalha-config`,
`pdx-autobatalha-planos` (planejador de time) e `pdx-autobatalha-aparelho` (senha aleatória deste navegador pra
voltar pro mesmo lugar numa sala online). O Adivinha guarda o desafio do dia e as estatísticas em `pdx-adivinha-v1`, e
a Paleta, a configuração e os recordes em `pdx-paleta-v1`.

## Histórico

[RELATORIO.md](RELATORIO.md) conta a migração pro React, o Sujimon e o modo online (outubro de 2026).
