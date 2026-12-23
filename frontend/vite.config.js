import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Docker Compose sets these. The defaults are for running Vite directly.
const collaborationTarget = process.env.COLLABORATION_TARGET || 'http://localhost:8000'
const executionTarget = process.env.EXECUTION_TARGET || 'http://localhost:8001'

// Django only accepts requests addressed to localhost, so tunnel and Docker
// hostnames are replaced before they reach it.
const headers = { host: 'localhost' }

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // y-monaco imports a path that monaco-editor no longer exports. This also
      // makes the binding and the editor share one copy of Monaco.
      'monaco-editor/esm/vs/editor/editor.api.js': 'monaco-editor'
    }
  },
  optimizeDeps: {
    include: ['monaco-editor', 'y-monaco', 'yjs', '@monaco-editor/react']
  },
  server: {
    host: true,
    port: 5173,
    // One port serves everything, so a single tunnel is enough. The share
    // version uses these same proxy settings.
    proxy: {
      '/api/rooms/': { target: collaborationTarget, headers },
      '/ws/room/': { target: collaborationTarget, headers, ws: true },
      '/api/execution/': {
        target: executionTarget,
        headers,
        rewrite: (path) => path.replace(/^\/api\/execution/, '')
      }
    },
    watch: {
      usePolling: true
    }
  },
  // The built app, started by `npm run share`. Only this one accepts tunnel
  // addresses, because the development server is not safe to share.
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
    allowedHosts: [
      '.pinggy.link', '.pinggy-free.link', '.pinggy.online', '.pinggy.io',
      ...(process.env.TUNNEL_HOST ? [process.env.TUNNEL_HOST] : [])
    ]
  }
})
