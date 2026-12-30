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
