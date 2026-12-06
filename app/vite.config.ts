import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works at a domain root and in a sub-folder alike.
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': here('./src') }
  },
  build: {
    target: 'es2022',
    manifest: true,
    // The 3D library is one large part that loads after the page; the warning about its size is not news.
    chunkSizeWarningLimit: 900,
    // `vite build --mode bench` also builds the page that measures the glass, and the kit on its own.
    rolldownOptions:
      mode === 'bench' ? { input: { main: here('./index.html'), bench: here('./bench.html'), kit: here('./src/bench/kit.ts') } } : undefined
  },
  server: { port: 5200, strictPort: true },
  preview: { port: 5201, strictPort: true }
}));
