---
name: sem-rastros
description: Checklist pra não deixar nada temporário pra trás no PC do usuário — navegador de teste (nunca com janela nem Edge, que enche o Alt+Tab), servidor de preview, processo node, worktree de agente (e o atalho de node_modules dela), branch e stash temporários, saída de teste dentro do repositório. Use antes de dizer que uma tarefa terminou sempre que ela rodou testes, navegador, servidor, subagentes em worktree, stash ou branch provisória, e ao mandar subagentes trabalharem.
---

# Sem rastros

O usuário reclama (com razão) quando sobra coisa temporária: em 16/12/2026 o Alt+Tab dele estava cheio de
"Quem Você Prefere" (janelas invisíveis do Edge headless dos testes) e havia 5 cópias do repositório de agentes, uma
branch provisória no GitHub e um stash antigo esquecidos. Tudo o que eu crio de temporário, eu apago ao terminar, e
confiro com os comandos abaixo antes de dizer "pronto". Só paro ou apago o que EU criei; o resto, pergunto.

## Navegador

- Playwright sempre headless e com o **Chromium do Playwright** (`chromium-headless-shell`, em
  `%LOCALAPPDATA%\ms-playwright`). Nada de `channel: 'msedge'`: o Edge headless cria uma janela invisível por página
  ("Quem Você Prefere - Perfil 1 - Microsoft Edge") que aparece no Alt+Tab. Se o Chromium sumir:
  `node node_modules/@playwright/test/cli.js install chromium-headless-shell`.
- Nunca com janela (headed), nem pra ver imagem da Fandom: diga que não deu pra conferir.
- Não use o navegador do usuário (Claude in Chrome) sem ele pedir.
- Conferir que não há janela do site aberta (deve dar 0 quando nenhum teste roda):
  ```powershell
  Add-Type @'
  using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
  public class J { public delegate bool CB(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(CB f, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static List<string> L() { var r = new List<string>(); EnumWindows((h,l)=>{ var sb=new StringBuilder(256);
    GetWindowText(h,sb,256); if (sb.ToString().Contains("Prefere")) r.Add(sb.ToString()); return true; }, IntPtr.Zero); return r; } }
  '@; [J]::L()
  ```

## Processos e portas

Teste que caiu no meio (timeout, Claude Code fechando) pode deixar navegador ou `vite preview` vivo:
```powershell
Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'chrome|headless|msedge|node' -and $_.Name -ne 'msedgewebview2.exe' } |
  Select-Object ProcessId, Name, CreationDate, CommandLine
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 4173,4174,4183,4193,4203,4213,5173,5299 }
```
Pare só o que é seu (linha de comando com `ms-playwright`, `vite preview`/`vite.js` da pasta do projeto, config do
scratchpad), pelo PID. O Edge/Brave do usuário e o `node tools/mcp/...` não são seus.

## Worktrees de subagentes

Subagente com `isolation: worktree` cria `.claude/worktrees/agent-*` (com uma branch `worktree-agent-*`), e eu ponho
nela uma **junção** pro `node_modules` do projeto. Depois de juntar o trabalho na `react`:
1. Confirme que está tudo lá: `git cherry react <branch>` ("-" = já está; "+" pode ser commit em que resolvi conflito:
   confira o conteúdo).
2. Tire a junção SEM apagar o destino (PowerShell). **Nunca** `rm -rf`, `Remove-Item -Recurse` ou
   `git worktree remove` com a junção ainda lá: apagaria o `node_modules` verdadeiro.
   ```powershell
   $nm = 'D:\ProjetosPessoais\pokemon-digimon-smt\.claude\worktrees\<agente>\node_modules'
   if ((Get-Item $nm -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { [IO.Directory]::Delete($nm, $false) }
   ```
   Conte `(Get-ChildItem node_modules -Directory).Count` antes e depois: tem que ser igual.
3. `git worktree unlock <pasta>`, `git worktree remove --force <pasta>`, `git branch -D worktree-<agente>`,
   `git worktree prune`; apague `.claude/worktrees` se ficou vazia.

## Git

- `git worktree list`, `git branch`, `git ls-remote --heads origin`, `git stash list`.
- Branch provisória que criei (ex.: guardar trabalho antes de desfazer): apagar aqui e no GitHub quando o conteúdo já
  estiver na `main` (`git merge-base --is-ancestor <branch> main`).
- Stash que criei pra comitar só o meu (`git stash push ... -- <arquivos>`): devolver logo (`git stash pop`) e, se o pop
  der conflito e deixar a entrada, apagar depois de conferir que o conteúdo está na pasta ou num commit. Stash com
  trabalho parado do usuário não é lixo: pergunte.

## Arquivos

- `git status --short --ignored`: nada meu dentro do repositório além do que vai pro commit. Script, teste avulso,
  screenshot e config de Playwright vão no scratchpad da sessão, nunca no repositório.
- Saída de teste no repositório (`test-results/`, `playwright-report/`) é lixo: apague. `dist/` é do build, fica.
- Não mexa em `.env.local`, `PROMPT-claude-code.md`, `relatorio/`, `sujimon/_orig/`: são do usuário.

## Ao mandar subagentes

Escreva no pedido: só Chromium do Playwright headless (sem Edge, sem janela), porta própria pro preview, nada de
arquivo temporário no repositório, e que ele pare o que subiu antes de terminar. Quando ele terminar, faça a limpeza da
worktree acima.
