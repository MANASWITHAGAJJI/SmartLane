import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Loads its own .wasm files, which pre-bundling would break
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
})
