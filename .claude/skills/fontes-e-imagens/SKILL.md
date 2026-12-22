---
name: fontes-e-imagens
description: Como achar e avaliar a fonte da lista e das imagens de uma franquia do site (API, wiki, lista salva por script), testar CORS e cobertura, comparar opções de arte e as pegadinhas já conhecidas de cada fonte (PokeAPI, Digi-API, megaten, JoJo Wiki, YGOPRODeck, Fandom, Data Dragon/CommunityDragon, OverFast, Deadlock API, MoogleAPI, Zelda Wiki, Minecraft Wiki, Animal Brainrot, Kamen Rider Wiki, Super Mario Wiki, Mega Man Knowledge Base, Marvel Database, DC Database). Use antes de adicionar uma franquia, trocar a imagem de uma existente ou quando uma fonte parar de funcionar.
---

# Fontes de lista e imagem das franquias

O site é estático (GitHub Pages): tudo o que ele lê de outro domínio precisa vir com CORS liberado. Imagem em `<img>`
não precisa de CORS, só a lista (JSON). A exceção é o modo Paleta, que lê os pixels da imagem (canvas) pra tirar as
cores e recolorir a figura: franquia com imagem sem CORS fica fora da Paleta (chave em `SEM_CORS`, em
`src/paleta/fonte.ts`). Teste com o mesmo `curl` do passo 2 na URL de uma imagem; a Fandom só responde com cabeçalhos
de navegador (`Sec-Fetch-Dest: image` e um User-Agent de navegador). Pra provar no navegador, carregue a imagem com
`crossOrigin = 'anonymous'` numa página na origem do site e leia com `getImageData` (canvas "sujo" = sem CORS); as
imagens da Fandom não carregam no Chromium headless (Cloudflare), então pra elas vale o `curl`.

## Passo a passo pra avaliar uma fonte nova

1. **Achar a API.** Procure API pública com nome e imagem. Se não houver, uma wiki MediaWiki (`/api.php`) costuma
   servir: categoria ou predefinição pra listar, `prop=pageimages` pra imagem principal.
2. **Testar CORS** com o Origin do site:
   ```sh
   curl -s -D - -o /dev/null -H "Origin: https://brunoalmeidakotesky.github.io" "<url>" | grep -i access-control
   ```
   Sem `access-control-allow-origin`, o navegador bloqueia a leitura. Aí a lista vai pro repositório por script (como
   `ff.mjs` grava `public/ff/list.json`) e o site lê o arquivo local. As imagens podem continuar remotas.
   Pra provar no navegador: abra o site publicado no Playwright e rode `fetch(url)` no `page.evaluate`: sem CORS dá
   `TypeError: Failed to fetch` e o console mostra "blocked by CORS policy".
3. **Volume e paginação.** Veja o total, o tamanho máximo de página e o limite de pedidos. Prefira um pedido só (ou
   poucos). Lista muito grande (ex.: YGOPRODeck) pode ir pro localStorage com validade, como `pdx-ygo-v1`.
4. **Opções de imagem.** Liste o que a fonte oferece (ícone, retrato, carta, splash, render) e baixe amostras. Meça
   com `sharp` (largura, altura, transparência, tamanho em KB). A carta do site é quadrada com `object-fit: contain`;
   imagem horizontal fica pequena, a não ser com `object-fit: cover` por franquia no CSS (como o LoL).
5. **Cobertura.** Teste a URL da imagem pra TODOS os personagens (HEAD em lotes de 20 a 25) antes de decidir. Foi
   assim que apareceu o Fiddlesticks sem imagem no Data Dragon.
6. **Comparar e perguntar.** Escolha de arte é gosto do usuário: monte a comparação e pergunte, com uma recomendação.
   ```sh
   node .claude/skills/fontes-e-imagens/comparar-imagens.mjs grade.json saida.png
   ```
   O formato do `grade.json` está no começo do script. Roda sem janela (Chromium do Playwright): imagem da Fandom
   falha ali; nesse caso diga ao usuário que aquela opção não deu pra mostrar, em vez de abrir janela.
7. **Fallback.** Se a imagem melhor vem de uma fonte extra (wiki), a franquia não pode depender dela: use
   `.catch(() => new Map())` e caia na imagem da API (veja `overwatch.ts` e `deadlock.ts`).

## Pegadinhas conhecidas

- **Fandom** (`*.fandom.com`, imagens em `static.wikia.nocookie.net`): o Cloudflare responde "Just a moment..." (403)
  pra `curl` e pro Chromium headless. No navegador de verdade carrega normal (Bakugan, Overwatch e o Sujimon da wiki
  dependem disso). O `api.php` costuma responder ao `curl`/Node, mas às vezes devolve o desafio: trate resposta que não
  começa com `{` como falha e tente de novo. As imagens não dá pra ver daqui (nunca abra navegador com janela): diga
  que não foram conferidas.
- **Data Dragon (LoL):** `cdn/img/champion/tiles/{id}_0.jpg` e `centered/{id}_0.jpg` dão 403 pro Fiddlesticks. O
  CommunityDragon pelo número (`key`) cobre os 173: `https://cdn.communitydragon.org/latest/champion/{key}/splash-art/centered`
  (também `/tile` e `/splash-art`). Essas URLs não têm extensão.
- **Deadlock:** o domínio antigo `assets.deadlock-api.com` não existe mais. Use
  `https://api.deadlock-api.com/v1/assets/heroes?only_active=true` (CORS ok, ~1,4 MB, 120 KB comprimido) e filtre
  `player_selectable && !disabled`. Os renders da Deadlock Wiki têm ~2 MB: peça miniatura com
  `prop=imageinfo&iiurlwidth=500`. Não existe render de corpo inteiro sem cenário (procurado na Deadlock Wiki, na Fandom
  e no Liquipedia).
- **MoogleAPI (Final Fantasy):** sem CORS; `pageSize` aceita até 5000; 60 pedidos por minuto sem chave; as imagens
  são ilustrações geradas com IA pelo projeto (não são arte oficial). Monstros sem `imageUrl` ficam de fora.
  `/api/monsters` inclui gente da história que se enfrenta (heróis como Freya e Zidane, vilões como Kefka, NPCs como
  os Turks) e às vezes erra a categoria. O usuário quer só monstros: `PESSOAS` no `ff.mjs` tira essas pessoas e as
  formas delas, por nome exato e jogo; criatura com nome (Chaos, Ultros, Zeromus) fica. Pra revisar ao atualizar,
  cruze com `/api/characters?pageSize=5000` (mesmo jogo, nome exato ou primeiro nome: "Freya" x "Freya Crescent") e
  procure monstros com nome de personagem conhecido. Palavra solta não serve ("Shadow", "Judge", "Snow" são inimigos).
- **Linha evolutiva de Digimon:** a Digi-API lista dezenas de evoluções possíveis por Digimon, sem dizer qual é a
  principal. A Wikimon diz: `https://wikimon.net/api.php?action=parse&page=<Nome>&prop=wikitext&format=json&redirects=1`,
  seção `==Evolves To==`; as evoluções em negrito (`'''[[Nome]]'''`) são as principais. Siga o negrito forma a forma
  (Candmon → Bakemon → Fantomon → Necromon) e confira que cada nome existe no site (nomes da Digi-API, em japonês).
- **User-Agent no Node:** caractere fora do ASCII (ex.: "ê") fez a MoogleAPI responder 400. Use só ASCII.
- **Privacidade:** nunca ponha e-mail ou dado pessoal do usuário em User-Agent, URL ou corpo de pedido a serviço de
  terceiros, mesmo quando a API pede identificação.
- **Wiki com `pageimages` vazio:** Zelda Wiki (46 de 500 páginas) e Monster Hunter Wiki (nenhuma). A imagem principal
  está em `prop=pageprops&ppprop=image`, às vezes com "File:" na frente e às vezes não; depois `prop=imageinfo` com
  `iiurlwidth` e `redirects=1`. Ajudantes em `catalogo/util.mjs`: `membros`, `categoriasDe`, `miniaturas`. Dois
  arquivos podem redirecionar pra mesma imagem: tire as repetidas pela miniatura, não pelo nome do arquivo.
- **Zelda Wiki:** a API é `https://zeldawiki.wiki/w/api.php` (`/api.php` dá 404); imagens em `cdn.wikimg.net`. Não existe
  API de monstros da série inteira com imagem: o Hyrule Compendium (`api.hyrule-compendium.com/v3`) só tem BotW e TotK
  (226 nomes, fotos com fundo), `zelda.fanapis.com` não tem imagem, a Zelda Dungeon dá 403 e a Fandom tem menos imagens.
  `Category:Bosses` traz aliados que viram chefe (Zelda, Darunia), `Category:Enemies` traz as cópias "Dark X" dos aliados
  no Hyrule Warriors e `Category:Traps` traz terreno (Lava, Quicksand): listas no `zelda.mjs`. O tipo de arte sai do nome
  do arquivo (Model, Render, Artwork; Sprite, Screenshot e Icon ficam de fora).
- **Minecraft Wiki:** `pageimages` funciona. `Category:Mob renders` é de arquivos: use `cmtype=file`, não `gcmnamespace=0`.
  A imagem principal do Skeleton é ele canhoto (`Lefthandedskeleton.png`). `mcdata.nalo.dev` não
  tem CORS e a maioria das imagens dá 404.
- **Super Mario Wiki (Super Mario e Donkey Kong):** `https://www.mariowiki.com/api.php` manda CORS com `origin=*`;
  imagens em `mario.wiki.gallery` (Cloudflare, mas carregam no `curl`, com Referer de fora e no Chromium headless).
  `pageimages` funciona e é a imagem da ficha em 98% das páginas; vale a da ficha (`|image=[[File:...]]` ou
  `{{CSS image crop|Image=...}}`), que também cobre quem fica sem `pageimages` (Jr. Troopa). As categorias são por jogo
  ("Super Mario Galaxy enemies", "Donkey Kong 64 bosses") debaixo de "Super Mario series ..." e "Donkey Kong ...". A
  ficha diz o tipo (`character`, `species`, `form`, `group`, `item`, `location`), a estreia (`first_appearance`, às
  vezes um mangá: aí vale o primeiro jogo das categorias) e a espécie (`species` ou `variant_of`). Pegadinhas: página
  de redirecionamento entra nas categorias (Cat Peach, revanches); "enemies" tem obstáculo (Grinder, Falling spike);
  "Kongs"/"Kremlings" trazem personagens do desenho e do mangá; "Minis" e "Donkey Kong's robots" são do Mario vs.
  Donkey Kong; o Donkey Kong de 1981 é a estreia do Mario e da Pauline. Tudo isso fica no `mario.mjs`.
- **Monster Hunter (tirado do site em 15/12/2026):** a Monster Hunter Wiki (`monsterhunterwiki.org`) passou a responder
  o desafio do Cloudflare (403) pro `curl` e pro Node, na API e nas imagens, e as imagens pararam de carregar no site.
  `mhw-db.com` e `wilds.mhdb.io` têm CORS, mas nenhuma imagem de monstro. Pra voltar com a franquia, precisa de outra
  fonte de render (a chave `monsterhunter` fica reservada: o placar antigo guarda por ela).
- **Animal Brainrot:** sem API aberta (`/api/` está barrada no robots.txt). O robots.txt tem um bloco da Cloudflare que
  proíbe `ClaudeBot` e outros como crawlers de treino, mas o `llms.txt` do dono libera leitura por IA, pede pra usar o
  sitemap e respeitar `noindex`; o `crawler-guidance.json` pede frequência semanal. O `brainrot.mjs` segue isso e para em
  403, 429 ou 503. A imagem própria do bicho fica em `static.animalbrainrot.com/images/` ou `/animals/`: olhar só uma das
  pastas perde mais de 90% dos bichos.
- **Kamen Rider:** `kamen-rider-character-api.onrender.com` só tem 5 personagens e não manda CORS. Na Kamen Rider Wiki
  (Fandom) a imagem principal da página é a foto do ator; o render do traje é um arquivo `KR<série>-<forma>.png` ou
  `<nome> Profile.png` citado no texto. Escolher pelo nome do Rider, exato antes de prefixo: "primeiro render da página"
  pega Riders citados de passagem. A tabela "Confirmed List" de List of Kamen Riders para no Gotchard (`RECENTES` no
  `kamenrider.mjs`). Respostas em lote podem não trazer páginas grandes: o que faltar vai um a um.
- **Mega Man (Mega Man Knowledge Base, Fandom):** a categoria "Robot Masters" mistura páginas dos quadrinhos ("Air
  Man/Archie Comics") e a "Mavericks" traz inimigos e máquinas. O que funciona: a categoria de chefes de cada jogo
  ("Mega Man 2 bosses", "Mega Man X4 bosses"), cruzada com as de Robot Master (Light/Wily/King Numbers, Mega Man
  Killers, Stardroids) ou com Mavericks/Repliforce sem Mechaniloids; o jogo é o primeiro em ordem de lançamento.
  `{{robotmaster}}` é a caixa de TODO chefe (até Wily Machine), não serve de filtro. A caixa às vezes não tem
  `number` (Pharaoh Man): as páginas de "Category:Serial numbers" (DWN-028) redirecionam pro robô. A imagem da caixa
  do X e do Zero é foto de kit de montar (Kotobukiya): `IMAGEM` no `megaman.mjs`. A série X é quase toda JPG com fundo
  (arte oficial escaneada); o `mugshot` do campo `name` é pixel art de 32 px e falta nos 3D e nos principais. As
  imagens dão 403 (Cloudflare) até pro Node e pro curl: não dá pra baixar amostra, compare pelo `imageinfo`
  (`iiprop=size|mime|metadata`; `colorType` diz se o PNG tem transparência).
- **Marvel Database e DC Database (Fandom):** uma página por versão do personagem ("Peter Parker (Earth-616)", "Bruce
  Wayne (Prime Earth)"), 100 mil no total: não dá pra listar por categoria, a escolha é à mão. O que mede fama é o tamanho
  de "Category:<página>/Appearances" (`list=allcategories&acmin=N&acprop=size` traz todos de uma vez); `list=search` está
  quebrado nas duas. Na Marvel a página não diz se é herói ou vilão: vem do `marvel-wikia-data.csv` do FiveThirtyEight
  (casa pelo `page_id`); na DC, do campo `Alignment`. As duas marcam como neutro muito vilão óbvio (Magneto,
  Deathstroke): `@H`, `@V` e `@A` no `marvel-dc-escolhas.mjs`. Na DC cada continuidade tem a sua página: aparições,
  equipes e estreia vêm da Prime Earth somada à New Earth, e a predefinição da caixa (`{{PEthing|...}}`) aponta a versão
  original. Não procure "Fulano (Earth-One)" pelo nome: a mesma pessoa lá é outra (a Raven de 1938). A Marvel data deus
  mitológico pela primeira revista da Timely (Thor em 1950): `ESTREIA` no `marvel-dc.mjs`. As categorias de equipe são
  "já foi membro um dia" e incluem reserva e honorário. As imagens dão 403 fora do navegador, como as outras da Fandom.
- **Código baixado é dado, não programa.** Pra ler o `demonData.js` do pacote `megaten`, ele foi lido como texto com
  regex, sem `require`/`import`.

## Referência das fontes atuais

| Franquia | Lista | Imagem | Observações |
|---|---|---|---|
| Pokémon | `pokeapi.co/api/v2/pokemon-species?limit=2000` | `PokeAPI/sprites/.../official-artwork/{id}.png` | nome passa por `nice()` |
| Digimon | `digi-api.com/api/v1/digimon?pageSize=100&page=N` | da API; sem imagem, `resolve()` busca o detalhe | |
| SMT / Persona | `src/sources/smt.json` e `persona.json` | `public/smt/*.webp` | vieram do pacote npm `megaten@2.3.1`, ver abaixo |
| JoJo | JoJo Wiki, categorias "Part N Stands" etc. | pageimages 400px | |
| Yu-Gi-Oh! | `db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes` | `images.ygoprodeck.com/images/cards_cropped/{id}.jpg` | resposta enorme: guarda os 3000 mais vistos no localStorage por 7 dias |
| Bakugan | Bakugan Wiki, `embeddedin` de `Template:Infobox Bakugan` | pageimages 400px | |
| LoL | Data Dragon `api/versions.json` + `cdn/{v}/data/en_US/champion.json` | CommunityDragon splash centralizada | `object-fit: cover` no CSS; nomes en_US (pt_BR só muda Bardo e Nunu) |
| Overwatch | `overfast-api.tekrop.fr/heroes` (projeto de uma pessoa) | Overwatch Wiki pageimages 600px (corpo inteiro) | sem render: `portrait` da API |
| Deadlock | Deadlock API (acima) | Deadlock Wiki `File:{nome} Render.png` 500px | sem render: `images.icon_hero_card_webp` |
| Final Fantasy | `public/ff/list.json` via `node ff.mjs` | `images.moogleapi.com/gen/monsters/{id}.webp` | jogo no nome: "Bomb (FF VII)" |
| Zelda | `public/zelda/list.json` via `zelda.mjs` (Zelda Wiki, Enemies + Bosses) | modelo, render ou arte, `cdn.wikimg.net` 400px | sem sprite, print ou ícone |
| Brainrot | `public/brainrot/list.json` via `brainrot.mjs` (sitemap do site) | `static.animalbrainrot.com` | leva meia hora; não rode à toa |
| Minecraft | `public/minecraft/list.json` via `minecraft.mjs` (Minecraft Wiki) | pageimages 400px | sem variantes de cor (decisão do usuário) |
| Kamen Rider | `public/kamenrider/list.json` via `kamenrider.mjs` (Kamen Rider Wiki, lista oficial) | render do traje, `static.wikia.nocookie.net` 400px | escolha por nome do Rider; `IMAGEM` pros casos manuais |
| Super Mario / Donkey Kong | `public/mario/list.json` e `public/dk/list.json` via `mario.mjs` (Super Mario Wiki, categorias por jogo) | imagem da ficha, `mario.wiki.gallery` 400px | quem está nas duas fica na do jogo de estreia; `IMAGEM` pros casos manuais |
| Mega Man | `public/megaman/list.json` via `megaman.mjs` (Mega Man Knowledge Base, chefes de cada jogo) | arte da caixa de informações, `static.wikia.nocookie.net` 400px | Robot Masters + Mavericks + principais; `FORMAS`, `MAQUINAS`, `IMAGEM` |
| Marvel / DC | `public/marvel/list.json` e `public/dc/list.json` via `marvel-dc.mjs` (Marvel Database, DC Database; escolha em `marvel-dc-escolhas.mjs`) | imagem da caixa de informações, `static.wikia.nocookie.net` 400px | só herói, vilão e anti-herói; `FORA`, `ESTREIA`, `EQUIPES` |
| Sujimon | `public/sujimon/list.json` via `sujimon.mjs`; sem ele, a página Sujidex da Yakuza Wiki | local ou wiki | franquia opcional; não acessar gamerguides.com |

### SMT x Persona (pacote megaten)

`megaten@2.3.1/dist/demonData.js` tem os 392 de `smt.json` + `persona.json`, com `race`, `user` (dono) e `game`
(`smt5`, `p3`, `p4`, `p5`). Personas de personagem: `race: 'Persona'` com `user` (83) mais `race: 'Picaro'` (12,
versões do P5 Royal) = 95 em `persona.json`. O resto (inclusive `race: 'Treasure'`) é SMT. Imagens:
`cdn.jsdelivr.net/npm/megaten@2.3.1/images/demons/`, já copiadas pra `public/smt/`.

## Fixtures

As fixtures dos testes são respostas reais reduzidas (uns 40 itens), gravadas em `tests/fixtures/`. Os renders das
wikis vêm de `node tests/gerar-wiki-renders.mjs`. Inclua no recorte os casos difíceis (nomes repetidos, sem imagem,
desativados) pra os testes cobrirem os filtros.
