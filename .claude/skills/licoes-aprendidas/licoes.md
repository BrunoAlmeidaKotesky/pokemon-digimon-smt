# Lições deste projeto

Formato e critério: `SKILL.md` desta pasta. Uma linha por lição: `sintoma → causa → o que fazer (AAAA-MM-DD)`.
Só entra o que não tem lugar próprio na tabela "Onde mora cada tipo".

- Script que trocava um trecho de `src/online/types.ts` apagou umas 300 linhas → o trecho (comentário + `duelo: {`)
  aparecia antes, no `BatizadoView`, e a troca pegou a primeira ocorrência → em edição por script, exigir que o trecho
  apareça exatamente uma vez antes de trocar (as visões dos modos repetem comentários e campos) (2026-12-28)
- Teste do Playwright não acha `#onLeave` (ou outro botão da sala) clicável no Top da galera e no Time dos sonhos → a
  janela de escolha é um `<dialog>` modal, que abre sozinho ao começar e ao voltar pra sala, e tapa o resto da página
  → fechar a janela (`#onGalFechar`, `#onTimFechar`) antes de clicar fora dela (2026-12-28)
- Teste do Playwright espera a marca "✓ enviou" de quem manda o desenho por último (Frankenstein) e não acha, parecendo
  que o envio automático falhou → o último envio fecha a fase na mesma ação, e a marca só existe durante a fase →
  conferir a fase seguinte (`data-passo`) e o desenho que chegou, não o chip (2026-12-28)
- Spec de prints fora do repositório que importa `tests/helpers.ts` falha com "Cannot use 'import.meta' outside a
  module" → a pasta do spec temporário não tem `package.json` com `"type": "module"` → pôr `{ "type": "module" }` na
  pasta do config/spec temporário, e importar o `@playwright/test` pelo caminho absoluto do `index.mjs` do repositório
  (em ESM o import puro não acha o pacote de fora do repositório, nem com NODE_PATH) (2026-12-28)
- Playwright reclama que a porta do `webServer` já está em uso logo depois de um "No tests found" → quando o spec nem
  carrega, o `vite preview` que o Playwright subiu fica vivo → depois de erro de carregamento, conferir a porta e
  fechar só esse processo (`Get-NetTCPConnection -LocalPort <porta>`) (2026-12-28)
- Clique num botão com ícone que fica por cima da cena 3D não faz nada, só quando pega no desenho do ícone → `<svg>` e
  `<path>` não são `HTMLElement`, e o filtro "é botão?" dos controles (`instanceof HTMLElement`) deixava a cena capturar
  o ponteiro → em filtro de alvo de evento, usar `instanceof Element` com `closest` (2026-12-30)
- Cena 3D (Three.js) lentíssima no Chromium headless, parecendo problema de desempenho do jogo → sem argumento ele
  desenha no processador (SwiftShader) → pra olhar ou medir, abrir com `--enable-gpu --use-angle=d3d11
  --ignore-gpu-blocklist`; o teste do repositório roda sem placa de vídeo, em janela pequena (2026-12-30)
- Cor `var(--x)` some ou vira preto no canvas e no Three.js → `frColor` devolve a variável do CSS, que só o CSS entende
  → resolver com `getComputedStyle` antes de usar (2026-12-30)
- Script de Playwright que faz `import('/src/...')` no Vite dev lê estado vazio, parecendo que a sala não existe → depois
  de uma edição o Vite serve o módulo com `?t=...`, e o import puro cria uma segunda cópia dele → reiniciar o Vite antes
  de medir assim (2027-01-02)
- Simulação em TypeScript fora do Vitest sem ferramenta pra empacotar (não há esbuild aqui) → o Vite 8 usa o rolldown →
  empacotar por `node_modules/rolldown/dist/index.mjs` com `resolve.alias` pra `src/` e rodar com `node` (2027-01-02)
- Campo do futebol mudou de tamanho e testes de jogada falharam sem a regra ter mudado → dependiam de posição fixa (um
  rival alinhado, um passe que chegava sozinho) → em teste de simulação, conferir o primeiro acontecimento (quem pegou a
  bola), não o estado depois de um tempo fixo (2027-01-02)
- Bola sumia da tela no canto de perto e nenhuma foto mostrou → a câmera limitava a borda pela largura no meio do campo,
  e perto dela cabe menos → câmera tem teste que varre cantos, tamanhos e telas (`camera.test.ts`) (2027-01-02)
- Achar efeito sonoro livre: BigSoundBank, Freesound, OpenGameArt, Kenney e Mixkit pedem pra robô de IA não baixar (aviso
  no site, robots.txt ou Cloudflare) → servem os acervos da USC no Internet Archive (SSE, Red e Gold Library, CC0) e o
  Wikimedia Commons → escolher pela forma de onda e pelo espectro, e avisar que ninguém ouviu (2027-01-02)
- Laço de torcida em MP3 dá um soluço a cada volta → o MP3 põe silêncio nas pontas → gravar 0,25 s a mais de cada lado,
  repetindo o próprio laço, e usar `loopStart`/`loopEnd` no Web Audio (2027-01-02)
- Medir canvas 2D com `getImageData` a cada quadro deu 10 a 80 ms → o Chromium passa o canvas pro processador → medir com
  várias chamadas de desenho por `requestAnimationFrame`, sem ler pixels: o mesmo quadro custa de 1 a 4 ms (2027-01-02).
- Torcida do futebol serrilhada e cheia de repetidos → figura de 104 px encolhida direto no `drawImage` e sorteio só nas
  franquias fora de campo, que com times prontos são poucas → usar `metades`/`nivelPara` e conferir na aba de verdade, não só
  no script de foto com um elenco montado à mão (2027-01-02).
