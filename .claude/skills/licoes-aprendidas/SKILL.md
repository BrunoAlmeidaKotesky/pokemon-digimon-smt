---
name: licoes-aprendidas
description: Como anotar em uma linha uma armadilha já paga neste projeto (erro que custou tempo, diagnóstico errado, ferramenta ou fonte que fez algo inesperado) e onde cada tipo de lição mora. Abra ao FECHAR uma tarefa em que algo custou, e ANTES de mexer numa área que já deu problema.
---

# Lições aprendidas

Uma lição é uma armadilha em que já se caiu aqui, escrita para a próxima sessão não cair de novo.

## Formato

Uma linha: `sintoma → causa → o que fazer (AAAA-MM-DD)`. Sem narrativa.

Se a causa ou o remédio não foram apurados, escreva isso ("causa não apurada") em vez de completar com suposição:
lição com causa inventada vira regra falsa que ninguém mais questiona.

## Quando entra

**Entra**: um erro custou tempo ou uma rodada de teste do usuário; um diagnóstico estava errado; uma medição
contrariou a expectativa; uma ferramenta, biblioteca ou fonte fez algo que a documentação não deixava óbvio; o
usuário corrigiu ou confirmou um jeito de fazer.

**Não entra**: o que o código já mostra; histórico de tarefa concluída; opinião sem caso. Sem caso concreto não é
lição, é palpite.

## Onde mora cada tipo

| A lição é sobre... | Vai para |
|---|---|
| uma fonte ou API (CORS, cobertura de imagem, campo que engana) | skill `fontes-e-imagens` |
| o caminho de publicar (CI, merge, deploy, teste de fumaça) | skill `publicar` |
| coisa temporária que sobrou (processo, navegador, worktree, stash) | skill `sem-rastros` |
| esta máquina ou uma ferramenta dela (npm, git, shell) | `CLAUDE.md`, seção "Ambiente desta máquina" |
| regra que vale em toda sessão e cabe em uma linha | `CLAUDE.md`, seção "Regras" |
| número ou regra do Autobatalha | os docs em `docs/tft/` |
| preferência do usuário sobre como trabalhar | memória do Claude |
| o resto (código, teste, React, TypeScript, Vite, Playwright) | `licoes.md`, nesta pasta |

## Manutenção

Lição que deixou de valer se apaga, ou ganha "superado em AAAA-MM-DD: motivo". Antes de afirmar que algo "sempre"
acontece, confira que ainda reproduz. Lição que mente é pior que nenhuma.
