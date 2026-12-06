import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the build works at a domain root and in a sub-folder alike.
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  build: { target: 'es2022', manifest: true },
  server: { port: 5200, strictPort: true },
  preview: { port: 5201, strictPort: true }
});
