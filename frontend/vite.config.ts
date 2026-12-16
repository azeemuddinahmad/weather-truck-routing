/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Django's runserver address, started next to Vite by `make dev`.
const DJANGO_DEV_URL = 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  build: {
    // MapLibre alone is ~1.1 MB; it loads lazily, after the form.
    chunkSizeWarningLimit: 1200,
  },
  server: {
    proxy: {
      '/api': DJANGO_DEV_URL,
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'], // e2e/ belongs to Playwright
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // Local times in tests are UTC, whatever the machine's zone.
    env: { TZ: 'UTC' },
  },
})
