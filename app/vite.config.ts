import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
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

const PACK_TYPES: Readonly<Record<string, string>> = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.bin': 'application/octet-stream'
};

/**
 * Serves what the asset build has made, from the folder it made it in, at `/pack/`, while
 * developing and previewing. And puts into the built site, for each sleeper, the files the pack
 * step has listed beside it: a copy of the site on any static host is then whole. A sleeper with
 * no list is left out.
 */
function builtAssets(): Plugin {
  const root = here('../tools/assets/out');
  let into: string | null = null;
  const serve = (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
    const url = (request.url ?? '').split('?')[0]!;
    if (!url.startsWith('/pack/')) return next();
    const path = normalize(join(root, decodeURIComponent(url.slice('/pack/'.length))));
    const type = PACK_TYPES[extname(path)];
    // Only files of the kinds the build writes, and only from inside its folder.
    if (!type || !path.startsWith(root + sep)) {
      response.statusCode = 404;
      response.end();
      return;
    }
    try {
      const { size } = statSync(path);
      response.setHeader('Content-Type', type);
      response.setHeader('Content-Length', size);
      createReadStream(path).pipe(response);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  };
  return {
    name: 'remulator:built-assets',
    configResolved(config) {
      into = config.command === 'build' ? join(config.root, config.build.outDir, 'pack') : null;
    },
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
    closeBundle() {
      const sleepers = join(root, 'sleepers');
      if (!into || !existsSync(sleepers)) return;
      for (const name of readdirSync(sleepers)) {
        const list = join(sleepers, name, 'contents.json');
        if (!existsSync(list)) continue;
        const { files } = JSON.parse(readFileSync(list, 'utf8')) as { files: { name: string }[] };
        mkdirSync(join(into, 'sleepers', name), { recursive: true });
        for (const file of ['contents.json', ...files.map((one) => one.name)])
          copyFileSync(join(sleepers, name, file), join(into, 'sleepers', name, file));
      }
    }
  };
}

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works at a domain root and in a sub-folder alike.
  base: './',
  plugins: [react(), tailwindcss(), pagePolicy(), builtAssets()],
  resolve: {
    alias: { '@': here('./src') }
  },
  build: {
    target: 'es2022',
    manifest: true,
    // The 3D library is one large part that loads after the page; the warning about its size is not news.
    chunkSizeWarningLimit: 900,
    // `vite build --mode bench` also builds the page that measures the glass, the kit on its own,
    // and the page on which built assets are looked at. None of the three is part of the site.
    rolldownOptions:
      mode === 'bench'
        ? { input: { main: here('./index.html'), bench: here('./bench.html'), look: here('./look.html'), kit: here('./src/bench/kit.ts') } }
        : undefined
  },
  server: { port: 5200, strictPort: true },
  // The local preview sends what the host will send.
  preview: { port: 5201, strictPort: true, headers: securityHeaders() }
}));
