#!/usr/bin/env bash
# Gancho SessionStart: só age na nuvem do Claude Code (claude.ai/code); no PC sai na hora.
# Instala as dependências com o Node 24 e deixa o Node 24 como padrão dos comandos da sessão.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
if [ -d /opt/node24/bin ]; then
  export PATH="/opt/node24/bin:$PATH"
  [ -n "${CLAUDE_ENV_FILE:-}" ] && echo 'export PATH="/opt/node24/bin:$PATH"' >> "$CLAUDE_ENV_FILE"
fi
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  npm ci --no-audit --no-fund > /tmp/npm-ci.log 2>&1 || { echo "npm ci falhou: ver /tmp/npm-ci.log"; exit 0; }
fi
echo "Nuvem: dependências prontas (node $(node --version))."
