import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const proxy = { '/api': { target: 'http://127.0.0.1:8080', changeOrigin: false } }
const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'X-Frame-Options': 'DENY',
}

const policy = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy,
    headers: {
      ...headers,
      // React's development preamble and Vite's styles are injected inline.
      'Content-Security-Policy': `${policy}; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://localhost:* ws://127.0.0.1:*`,
    },
  },
  preview: {
    proxy,
    headers: { ...headers, 'Content-Security-Policy': policy },
  },
})
