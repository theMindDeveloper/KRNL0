// The health engine (Decision 77 phase C; krnl0-server S17), built into the web bundle as
// dist-web/engine/health.mjs: one self-contained ES module with no DOM and no
// Node imports. The KRNL0 server loads it from the web bundle it ships, so the
// server syncs Google with the app's own code. Runs after the website build (which
// empties dist-web).

import { resolve } from 'path'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: {
    alias: { '@shared': resolve(__dirname, 'src/shared') },
  },
  build: {
    outDir: resolve(__dirname, 'dist-web/engine'),
    emptyOutDir: false,
    target: 'node22',
    sourcemap: false,
    minify: true,
    lib: {
      entry: resolve(__dirname, 'src/shared/health/engine.server.ts'),
      formats: ['es'],
      fileName: () => 'health.mjs',
    },
    rollupOptions: { external: [] },
  },
})
