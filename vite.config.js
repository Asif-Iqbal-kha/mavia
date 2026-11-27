import { defineConfig } from 'vite'
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  build: {
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      output: {
        manualChunks: { framework: ['react', 'react-dom/client', 'react-router-dom'] },
      },
    },
  },
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '**/.git/**',
        '**/.local/**',
        '**/server/**',
        '**/scripts/**',
        '**/tests/**',
      ],
    },
  },
})
