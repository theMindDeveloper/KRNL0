import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'fs'

const APP_VERSION = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')).version as string

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    // Decision 64 P4 — the owner's Google OAuth client for "Sign in with Google"
    // (an installed app's client: not secret). Empty = Google sign-in not set up.
    define: {
      __KRNL0_GOOGLE_CLIENT__: JSON.stringify({ id: process.env.KRNL0_GOOGLE_CLIENT_ID ?? '', secret: process.env.KRNL0_GOOGLE_CLIENT_SECRET ?? '' }),
      // Decision 76: the shared Google Health client (its own Cloud project, apart from the calendar's).
      __KRNL0_HEALTH_CLIENT__: JSON.stringify({ id: process.env.KRNL0_HEALTH_CLIENT_ID ?? '', secret: process.env.KRNL0_HEALTH_CLIENT_SECRET ?? '' }),
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/preload.ts'),
          // live heart rate's hidden Bluetooth window (src/main/health/radioWindow.ts)
          radio: resolve(__dirname, 'src/main/radioPreload.ts'),
        }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    // The real app version (status bar), from package.json.
    define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
    resolve: {
      alias: {
        '@shared': resolve(__dirname, 'src/shared'),
        '@brain': resolve(__dirname, 'src/brain'),
        '@voice': resolve(__dirname, 'src/voice'),
      }
    },
    // Three pages: the app, the startup splash's own small window (launch-experience F1), and
    // live heart rate's hidden Bluetooth window (health-biometrics F63-F69, 0.21.1).
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          splash: resolve(__dirname, 'src/renderer/splash.html'),
          radio: resolve(__dirname, 'src/renderer/radio.html'),
        }
      }
    },
    server: {
      // Per-worktree isolated port set by scripts/dev.mjs. Falls back to the
      // Vite default (5173) when running outside the isolation wrapper.
      // strictPort: true ensures Vite errors instead of silently falling back
      // to another port — which would cause Electron main to load the wrong
      // renderer bundle when two worktrees run simultaneously.
      port: process.env.KRNL0_DEV_PORT ? Number(process.env.KRNL0_DEV_PORT) : 5173,
      strictPort: true,
    },
    plugins: [react()]
  }
})
