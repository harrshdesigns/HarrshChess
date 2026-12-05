// Tests of the website build and online play. These need internet: online play uses the public matchmaking service.
//   npm run build:web && npm run test:web
// Set WEB_URL to test a deployed site instead of a local preview.
import { defineConfig } from '@playwright/test';

const url = process.env.WEB_URL ?? 'http://localhost:4174';

export default defineConfig({
  testDir: 'tests/web',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: 'list',
  use: { baseURL: url, channel: process.env.PW_CHANNEL ?? 'msedge', viewport: { width: 1360, height: 900 } },
  webServer: process.env.WEB_URL ? undefined : { command: 'npx vite preview --mode web --port 4174 --strictPort', url, reuseExistingServer: false },
});
