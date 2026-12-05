import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = 3123;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Uses the Edge that ships with Windows, so no browser download is needed.
    channel: process.env.PW_CHANNEL ?? 'msedge',
    viewport: { width: 1360, height: 900 },
  },
  webServer: {
    command: 'node dist/server.mjs',
    url: `http://localhost:${PORT}/api/info`,
    env: { PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), 'lanchess-e2e-')) },
    reuseExistingServer: false,
  },
});
