import { defineConfig } from 'vite';

/**
 * The game: a static page, no framework, the same Vite/TS shape as BRasas.
 *
 * `base` is the path the build is served under: '/' by default, BASE_PATH when
 * set (GitHub Pages: /3vias/; the GameStudio42 game server: /games/3vias/).
 * Every file the game fetches goes through it (src/env.ts).
 */
export default defineConfig({
  base: (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BASE_PATH || '/',
  server: { port: 5299, strictPort: false },
  build: { target: 'es2022' },
});
