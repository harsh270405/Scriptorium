import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Forces y-monaco to resolve monaco-editor correctly without breaking
      'monaco-editor/esm/vs/editor/editor.api.js': path.resolve(import.meta.dirname, 'node_modules/monaco-editor/esm/vs/editor/editor.api.js')
    }
  },
  optimizeDeps: {
    exclude: ['y-monaco']
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      usePolling: true
    }
  }
})
