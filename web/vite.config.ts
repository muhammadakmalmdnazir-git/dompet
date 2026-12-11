/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The API this dev server forwards to. Override with: API_URL=http://localhost:4000 npm run dev
const apiUrl = process.env.API_URL ?? 'http://localhost:3000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The browser calls /api/... on the SAME origin as the page (localhost:5173),
    // and Vite forwards it to the API with /api removed: /api/auth/login -> :3000/auth/login.
    // One origin = no CORS setup needed.
    proxy: {
      '/api': {
        target: apiUrl,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  // Vitest (unit + component tests): `npm test`
  test: {
    environment: 'jsdom', // a simulated browser (document, window, sessionStorage) inside Node
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})