import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { licenceTexts } from './licences.ts';
import { packFaults } from './pack.ts';
import { contentSecurityPolicy, securityHeaders } from './policy.ts';
import { basisFile, workerText } from './unpacker.ts';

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

/** Where the Studio stands, as a link from the site's first page. The one place it is written. */
const STUDIO = './studio/';

/** The first page names the Studio's address as `{{studio}}`: it is filled in here. */
function studioAddress(): Plugin {
  return { name: 'remulator:studio-address', transformIndexHtml: (html) => html.replaceAll('{{studio}}', STUDIO) };
}

/**
 * The first page asks for the one file of the typeface that its words need with the page, and
 * not once the stylesheet has been read: the words are then in their own face sooner. The file
 * has the name it has in the Studio's build, so whoever goes on to the Studio has it already.
 */
function typefaceAhead(): Plugin {
  return {
    name: 'remulator:typeface-ahead',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, path }) {
        if (path !== '/index.html') return html;
        const file = Object.keys(bundle ?? {}).find((name) => /inter-tight-latin-wght-normal-[^/]*\.woff2$/.test(name));
        if (!file) return html;
        return [
          { tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `./${file}`, crossorigin: true }, injectTo: 'head' }
        ];
      }
    }
  };
}

/**
 * The licences of what the site is made with, as a file of the site's own at `/licences.txt`:
 * written when the site is built, and served while developing. `licences.ts` says what it holds.
 */
function licences(): Plugin {
  const text = (): string => licenceTexts(here('..'));
  return {
    name: 'remulator:licences',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if ((request.url ?? '').split('?')[0] !== '/licences.txt') return next();
        response.setHeader('Content-Type', 'text/plain; charset=utf-8');
        response.end(text());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'licences.txt', source: text() });
    }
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
 * developing and previewing. A sleeper's files are served as the pack step has packed them, where
 * it has: those are what the site is sent. The files as they were built are at `/pack/built/`,
 * for whoever wants to set the one beside the other. And puts into the built site, for each
 * sleeper that is packed, the files the pack step has listed: a copy of the site on any static
 * host is then whole. A sleeper that is not packed is left out.
 */
function builtAssets(): Plugin {
  const root = here('../tools/assets/out');
  let into: string | null = null;
  const serve = (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
    const url = (request.url ?? '').split('?')[0]!;
    if (!url.startsWith('/pack/')) return next();
    const asked = decodeURIComponent(url.slice('/pack/'.length));
    // A sleeper's packed files stand in for the built ones, file for file, where there are any.
    const sent = asked.startsWith('sleepers/') ? normalize(join(root, 'packed', asked.slice('sleepers/'.length))) : null;
    const path =
      sent && sent.startsWith(join(root, 'packed') + sep) && existsSync(sent) ? sent : normalize(join(root, asked.replace(/^built\//, '')));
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
      const sleepers = join(root, 'packed');
      if (!into) return;
      // The site is not built without its sleepers, or from files that are not the ones the lock names.
      const faults = packFaults(sleepers, here('../tools/assets/pack.lock.json'));
      if (faults.length > 0) {
        const more = faults.length > 5 ? `; and ${faults.length - 5} more` : '';
        throw new Error(
          `The sleepers' files are not as tools/assets/pack.lock.json names them: ${faults.slice(0, 5).join('; ')}${more}. "npm run pack" writes them and the lock together.`
        );
      }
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

/**
 * What unpacks a sleeper's KTX2 pictures in the browser, as files of the site's own at `/ktx2/`:
 * the worker that the 3D library makes for it, and the transcoder that worker runs. The library
 * would put the worker together in the page, from text, and start it from there; the page's
 * policy allows no worker but one of the site's own files, so the text is written out here, when
 * the site is built, and served while developing. `unpacker.ts` says what the text is.
 */
function picturesWorker(mode: string): Plugin {
  let text: string | null = null;
  const worker = async (): Promise<string> => {
    const { KTX2Loader } = (await import('three/addons/loaders/KTX2Loader.js')) as unknown as {
      KTX2Loader: Parameters<typeof workerText>[0];
    };
    return (text ??= workerText(KTX2Loader));
  };
  let into: string | null = null;
  return {
    name: 'remulator:pictures-worker',
    configResolved(config) {
      into = config.command === 'build' ? join(config.root, config.build.outDir, 'ktx2') : null;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = (request.url ?? '').split('?')[0];
        if (url === '/ktx2/worker.js')
          void worker().then((made) => {
            response.setHeader('Content-Type', 'text/javascript');
            response.end(made);
          });
        else if (url === '/ktx2/basis_transcoder.wasm') {
          response.setHeader('Content-Type', 'application/wasm');
          createReadStream(basisFile('basis_transcoder.wasm')).pipe(response);
        } else next();
      });
    },
    async closeBundle() {
      // The site is sent them only where a sleeper's pictures are packed that way: the pack step's table says whether any is.
      const table = here('../tools/assets/packing.json');
      const any =
        existsSync(table) &&
        Object.values((JSON.parse(readFileSync(table, 'utf8')) as { pictures?: Record<string, string> }).pictures ?? {}).some(
          (how) => how !== 'png'
        );
      if (!into || (!any && mode !== 'bench')) return;
      mkdirSync(into, { recursive: true });
      writeFileSync(join(into, 'worker.js'), await worker());
      copyFileSync(basisFile('basis_transcoder.wasm'), join(into, 'basis_transcoder.wasm'));
    }
  };
}

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works at a domain root and in a sub-folder alike.
  base: './',
  // Pages, and not one application: an address with no page behind it is not found, as on a static host.
  appType: 'mpa',
  plugins: [react(), tailwindcss(), studioAddress(), pagePolicy(), typefaceAhead(), builtAssets(), picturesWorker(mode), licences()],
  resolve: {
    alias: { '@': here('./src') }
  },
  build: {
    target: 'es2022',
    manifest: true,
    // The 3D library is one large part that loads after the page; the warning about its size is not news.
    chunkSizeWarningLimit: 900,
    // A browser that runs these pages' scripts also knows how to load them ahead.
    modulePreload: { polyfill: false },
    // The site is three pages: the first, of words; the Studio; and Real or Remulator. `vite build
    // --mode bench` also builds the page that measures the glass, the kit on its own, and the page
    // on which built assets are looked at. None of those three is part of the site.
    rolldownOptions: {
      input: {
        main: here('./index.html'),
        studio: here('./studio/index.html'),
        real: here('./real/index.html'),
        ...(mode === 'bench' ? { bench: here('./bench.html'), look: here('./look.html'), kit: here('./src/bench/kit.ts') } : {})
      }
    }
  },
  server: { port: 5200, strictPort: true },
  // The local preview sends what the host will send.
  preview: { port: 5201, strictPort: true, headers: securityHeaders() }
}));
