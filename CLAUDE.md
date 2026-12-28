# Quem Você Prefere

Site pessoal em português (React + TypeScript estrito + Vite) publicado no GitHub Pages. Visão geral, franquias,
testes e publicação: [README.md](README.md).

## Regras

- Tudo que o usuário vê, comentários, commits e mensagens de merge: em português.
- Trabalhe na branch `react`. A `main` só recebe `merge --no-ff` da `react` com CI verde, e só quando o usuário pedir
  pra publicar. Nada de `push --force`.
- Não mude o nome nem o formato das chaves do localStorage (`pdx-stats`, `pdx-bags`, `pdx-ygo-v1`, `pdx-adivinha-v1`)
  nem a chave de uma franquia existente: é o placar de quem já usa o site.
- `PROMPT-claude-code.md` na raiz é do usuário: não comite nem apague.
- Não acesse gamerguides.com (bloqueia agentes de IA).
- Nunca mande o e-mail ou outro dado pessoal do usuário pra serviço de terceiros (User-Agent, URL, corpo).
- Escolha de arte/imagem é gosto do usuário: mostre a comparação e pergunte, com uma recomendação.

## Skills do projeto (`.claude/skills/`)

- `nova-franquia`: checklist de todos os arquivos ao adicionar, separar ou renomear uma franquia.
- `fontes-e-imagens`: como avaliar uma fonte (CORS, cobertura de imagem), comparar artes e as pegadinhas de cada API.
- `publicar`: checagens, `react` → CI → `main` → deploy → teste de fumaça no site no ar.
- `sem-rastros`: não deixar nada temporário (navegador de teste, servidor, worktree de agente, branch ou stash
  provisório, saída de teste no repositório). Rode antes de dizer que terminou.
- `licoes-aprendidas`: como anotar em uma linha uma armadilha já paga e onde cada tipo de lição mora. Abra ao fechar
  tarefa em que algo custou tempo.

Agente do projeto (`.claude/agents/`): `cetico` tenta refutar um diagnóstico antes de se implementar em cima dele.
É pra correção cara ou causa incerta, não pra toda mudança. O arquivo dele é local: o `.gitignore` só versiona
`.claude/skills/`, então numa worktree ou num clone novo o agente não existe.

## Autobatalha (modo estilo TFT)

- Implementado na aba Autobatalha (nome escolhido pelo usuário; nada de "TFT" nem marca da Riot na tela). Design com
  todos os números: [docs/tft/autobatalha.md](docs/tft/autobatalha.md); decisões e pendências pra revisar com o
  usuário: [docs/tft/roadmap.md](docs/tft/roadmap.md). Código: `src/autobatalha/` (contrato em `tipos.ts`;
  `combate/`, `conteudo/`, `partida/`, `controle.ts`) e `src/modes/autobatalha/`. O set sai de `node autobatalha.mjs`
  (exportação do Catálogo → `public/autobatalha/set1.json`); exportação nova = `docs/tft/set1-escolhas-vN.json`, rodar
  o script e `node docs/tft/matematica/analise.mjs`.
- Decisões, discutidas com o usuário: doc compartilhado "Modo estilo TFT: planejamento"
  (https://claude.ai/artifact/YZWHvKZY5tyVaJSqgz8Hx7). Já decidido: set fixo e curado, origem = franquia, classes
  gerais que cruzam franquias.
- Detalhes técnicos de cada fonte (campos, cobertura, custo): [docs/tft/notas-tecnicas.md](docs/tft/notas-tecnicas.md).
- Contas do jogo (equilíbrio dos traços, loja, economia), sobre o nosso set e não copiadas do TFT da Riot (o usuário
  não quer o LoL como régua): [docs/tft/matematica/](docs/tft/matematica/README.md). Conta nova vai pra lá (função em
  `lib.mjs` com teste, saída em `resultado.md`), não em chute.
- `node catalogo.mjs` gera `public/catalogo/<chave>.json` (informações de cada personagem) pra aba Catálogo, onde o
  usuário marca e exporta os personagens do Set 1.

## Ambiente desta máquina

- `npm`/`npx` globais podem estar quebrados: chame as ferramentas por `node node_modules/<pacote>/...` (comandos no
  README e na skill `publicar`).
- `core.autocrlf=true`: arquivos novos com LF viram CRLF no checkout; o aviso do git é esperado.
- No Git Bash daqui, heredoc às vezes come barras invertidas: script com regex vai melhor escrito com a ferramenta de
  arquivo do que com `cat <<EOF`.
- Navegador de teste: sempre headless e com o Chromium do Playwright (`chromium-headless-shell`), nunca com janela e
  nunca `channel: 'msedge'` (o Edge headless aparece no Alt+Tab do usuário). Imagens da Fandom não carregam headless
  (Cloudflare): diga que não deu pra conferir.

## Na nuvem (claude.ai/code, Linux; `CLAUDE_CODE_REMOTE=true`)

- "Ambiente desta máquina" não vale lá. O gancho `.claude/nuvem.sh` já instalou as dependências; `npm` funciona normal.
- O Playwright usa o Chrome da máquina (`playwright.config.ts`); não rodar `playwright install` (download bloqueado).
- Imagens e APIs externas podem estar fora da rede liberada: print sai com imagem faltando. Dizer isso, não "consertar".
- Print pedido pelo celular: `npm run build`, subir `npm run preview` e fotografar com um script Playwright temporário
  fora do repositório, em 390×844 e em 1280×800; olhar e mandar na conversa com a ferramenta `SendUserFile`.
- Trabalho sai em branch `claude/...`; juntar na `react` e publicar na `main` continua sendo só quando o usuário pedir.
