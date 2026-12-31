import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the built site under the repository name
  base: command === 'build' || isPreview ? '/SmartLane/' : '/',
  plugins: [react()],
  // Loads its own .wasm files, which pre-bundling would break
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
}))
