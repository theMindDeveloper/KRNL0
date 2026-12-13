import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@brain': resolve(__dirname, 'src/brain'),
      '@voice': resolve(__dirname, 'src/voice'),
      // Stub browser-only xterm packages so Node-environment tests can import
      // components that depend on them (e.g. TerminalNode via nodeRegistry).
      '@xterm/xterm': resolve(__dirname, 'tests/__mocks__/@xterm/xterm.ts'),
      '@xterm/addon-fit': resolve(__dirname, 'tests/__mocks__/@xterm/addon-fit.ts'),
      '@xterm/xterm/css/xterm.css': resolve(__dirname, 'tests/__mocks__/@xterm/xterm.css.ts'),
      // Stub @xyflow/react for all test environments (ESM-only RF can't run
      // in Node/jsdom). The .tsx mock is the more complete one. The stylesheet
      // comes first: aliases match by prefix, in this order.
      '@xyflow/react/dist/style.css': resolve(__dirname, 'tests/__mocks__/@xterm/xterm.css.ts'),
      '@xyflow/react': resolve(__dirname, 'tests/__mocks__/@xyflow/react.tsx'),
    },
  },
  test: {
    include: [
      'tests/**/*.test.{ts,tsx}',
      'src/**/__tests__/*.test.{ts,tsx}',
    ],
    environment: 'node',
    // Tests that change the time zone run in their own process: a worker thread ignores a change to TZ.
    // The glob is anchored to this folder: `**` alone skips dot folders (a worktree under .claude/).
    poolMatchGlobs: [[`${__dirname.split('\\').join('/')}/tests/**/*.tz.test.ts`, 'forks']],
    // Some render tests cold-import large component trees (the whole station);
    // under a full parallel run on Windows, with the dev app running, that
    // alone took 15–18 s. They are slow to load, not hanging.
    testTimeout: 30_000,
  },
});
