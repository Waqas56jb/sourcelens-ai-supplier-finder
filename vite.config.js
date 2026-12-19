import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    cssTarget: ['safari15', 'chrome107'],
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: { index: 'index.html', app: 'app.html' } },
  },
})
