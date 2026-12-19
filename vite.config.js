import { defineConfig } from 'vite'
import devApi from './scripts/dev-api.js'

export default defineConfig({
  base: './',
  plugins: [devApi()],
  build: {
    target: 'es2022',
    cssTarget: ['safari15', 'chrome107'],
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: { index: 'index.html', app: 'app.html' } },
  },
})
