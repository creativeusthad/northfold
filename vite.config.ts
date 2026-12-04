import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import contentPlugin from './tools/content-plugin.ts';

const contentFile = fileURLToPath(new URL('./content/en.json', import.meta.url));

export default defineConfig({
  plugins: [contentPlugin(contentFile)],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    target: 'es2022',
    // Frames live in /public and are fetched on demand; keep the JS bundle lean.
    assetsInlineLimit: 0,
    sourcemap: false,
  },
});
