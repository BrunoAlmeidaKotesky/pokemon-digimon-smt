# Lições deste projeto

Formato e critério: `SKILL.md` desta pasta. Uma linha por lição: `sintoma → causa → o que fazer (AAAA-MM-DD)`.
Só entra o que não tem lugar próprio na tabela "Onde mora cada tipo".

- Script que trocava um trecho de `src/online/types.ts` apagou umas 300 linhas → o trecho (comentário + `duelo: {`)
  aparecia antes, no `BatizadoView`, e a troca pegou a primeira ocorrência → em edição por script, exigir que o trecho
  apareça exatamente uma vez antes de trocar (as visões dos modos repetem comentários e campos) (2026-12-28)
- Teste do Playwright não acha `#onLeave` (ou outro botão da sala) clicável no Top da galera e no Time dos sonhos → a
  janela de escolha é um `<dialog>` modal, que abre sozinho ao começar e ao voltar pra sala, e tapa o resto da página
  → fechar a janela (`#onGalFechar`, `#onTimFechar`) antes de clicar fora dela (2026-12-28)
