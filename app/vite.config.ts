import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { contentSecurityPolicy, securityHeaders } from './policy.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Writes the policy into every built page, so a copy on any static host carries it. */
function pagePolicy(): Plugin {
  return {
    name: 'remulator:page-policy',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<!-- content-security-policy -->',
        `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy('page')}" />`
      )
  };
}

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works at a domain root and in a sub-folder alike.
  base: './',
  plugins: [react(), tailwindcss(), pagePolicy()],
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
  // The local preview sends what the host will send.
  preview: { port: 5201, strictPort: true, headers: securityHeaders() }
}));
