import { defineConfig } from '@playwright/test';

// ALVO=antigo serve o index.html original da raiz; o padrão é a versão nova (build + vite preview).
const antigo = process.env.ALVO === 'antigo';
const PORT = antigo ? 4174 : 4173;

// Na nuvem do Claude Code o download do Chromium do Playwright é bloqueado; usa o Chrome que já vem na máquina.
const chromeDaNuvem =
  process.env.CLAUDE_CODE_REMOTE === 'true' ? (process.env.CHROME_PATH ?? '/usr/bin/google-chrome') : undefined;

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts$/,
  testIgnore: ['**/real/**'],
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? 'line' : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: chromeDaNuvem },
  },
  projects: [
    { name: 'computador', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: antigo ? `node tests/serve.mjs . ${PORT}` : `node node_modules/vite/bin/vite.js preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
