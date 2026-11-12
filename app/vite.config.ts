import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// This Mac only: loopback, and the named preview hosts (*.localhost) that the local proxy serves.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { host: '127.0.0.1', port: 4470, strictPort: true, allowedHosts: ['.localhost'] },
  preview: { host: '127.0.0.1', port: 4470, strictPort: true },
});
