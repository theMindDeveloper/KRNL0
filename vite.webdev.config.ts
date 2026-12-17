// `npm run dev:web`: the web app (phone, iPad, desktop by width) on a sample
// board, with live reload, open to this network so a phone can load it too.
// src/web/dev/main.tsx says what it does; production builds never include it.

import { resolve } from 'path'
import { networkInterfaces } from 'os'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { portFor } from './scripts/dev-port.mjs'
import web from './vite.web.config'

// Its own port per worktree, beside the desktop dev app's (5174–5273).
const port = Number(process.env.KRNL0_WEB_DEV_PORT) || portFor(__dirname) + 200

const isPrivate = (address: string): boolean => /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.replace(/^::ffff:/, ''))

const printPhoneUrl = (): Plugin => ({
  name: 'krnl-phone-url',
  configureServer(server) {
    // This computer and the home network only: not a VPN or any public address.
    server.httpServer?.on('connection', (s) => { if (!isPrivate(s.localAddress ?? '')) s.destroy() })
    server.httpServer?.once('listening', () => {
      const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal && isPrivate(i.address)).map((i) => i!.address)
      setTimeout(() => { console.log(`\n  this computer  http://localhost:${port}/dev/`); for (const ip of ips) console.log(`  your phone     http://${ip}:${port}/dev/`) }, 50)
    })
  },
})

export default defineConfig({
  root: resolve(__dirname, 'src/web'),
  publicDir: web.publicDir,
  define: web.define,
  resolve: { ...web.resolve, dedupe: ['react', 'react-dom'] },
  plugins: [react(), printPhoneUrl()],
  // Found up front: a package found later reloads the page mid-boot.
  optimizeDeps: { entries: ['dev/index.html', '../renderer/App.tsx'] },
  server: { host: true, port, strictPort: true, fs: { allow: [__dirname, resolve(__dirname, '../../../node_modules')] } },
})
