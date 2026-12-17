import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/storage/**', '**/*.sqlite*', '**/*.part'] },
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.PORT ?? 3001}`, changeOrigin: true } },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
