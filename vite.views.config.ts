// The views module (Decision 69), built into the web bundle as
// dist-web/engine/views.mjs: one self-contained ES module with no DOM and no
// Node imports. The KRNL0 server loads it from the web bundle it ships, so the
// Views API says what the app says. Runs after the website build (which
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
      entry: resolve(__dirname, 'src/shared/views/engine.ts'),
      formats: ['es'],
      fileName: () => 'views.mjs',
    },
    rollupOptions: { external: [] },
  },
})
