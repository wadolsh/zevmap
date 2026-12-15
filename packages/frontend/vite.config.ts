import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'compomint': path.resolve(__dirname, '../../../compomint/dist/compomint.esm.js'),
    },
  },
  server: {
    port: 5175,
    allowedHosts: true,
    cors: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_BASE_URL || 'http://localhost:3200',
        changeOrigin: true,
      },
      '/api-docs': {
        target: process.env.VITE_API_BASE_URL || 'http://localhost:3200',
        changeOrigin: true,
      },
      '/uploads': {
        target: process.env.VITE_API_BASE_URL || 'http://localhost:3200',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
  },
});
