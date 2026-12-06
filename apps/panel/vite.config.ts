import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const agent = 'http://127.0.0.1:17860';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: agent, changeOrigin: true },
      '/extensions': { target: agent, changeOrigin: true },
    },
  },
  build: { target: 'es2020', outDir: 'dist' },
});