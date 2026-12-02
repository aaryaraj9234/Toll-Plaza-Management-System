import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => {
  const staticMode =
    process.env.VITE_STATIC_MODE ?? (command === 'build' ? 'true' : 'false');

  return {
    base:
      command === 'build'
        ? process.env.VITE_BASE_PATH || '/Toll-Plaza-Management-System/'
        : '/',
    plugins: [react()],
    define: {
      'import.meta.env.VITE_STATIC_MODE': JSON.stringify(staticMode),
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
        '/ws': {
          target: 'ws://127.0.0.1:5000',
          ws: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
