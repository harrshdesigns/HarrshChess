import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig(({ mode }) => ({
  root: 'client',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react()],
  // "web" is the static website build (Vercel): no LAN server behind it, and installable as an app.
  build: { outDir: mode === 'web' ? '../dist/web' : '../dist/client', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  server: { host: true, proxy: { '/api': 'http://127.0.0.1:3000', '/ws': { target: 'ws://127.0.0.1:3000', ws: true } } },
}));
