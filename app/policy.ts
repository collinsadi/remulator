// What the built site is allowed to load and to talk to. One list, used three times: sent as
// response headers by the host, sent by the local preview, and written into each page so a copy on
// any static host carries it too.
//
// The header is the one that counts for a Worker, which takes its policy from the response that
// delivered its script and not from the page.
import styles from './policy.style-hashes.json' with { type: 'json' };

/**
 * Where the page may send requests. It grows only when a feature needs it, with a test. `blob:`
 * is no place at all: it is what the page itself holds. A sleeper's files are fetched from the
 * site, so that how much has come can be told, and are then read from where the page keeps them.
 * The Copilot reaches a model at one of its two providers, with the visitor's own key, or at a
 * server on the visitor's own computer, on any port. An address a visitor types in later cannot
 * be named here, so no other is: a server elsewhere needs a copy of the site built for it. The
 * live stream reaches the bridge, a program on the visitor's own computer, over a WebSocket on
 * 127.0.0.1, on any port: a source that names http does not let a WebSocket through.
 */
const CONNECT = [
  "'self'",
  'blob:',
  'https://api.anthropic.com',
  'https://openrouter.ai',
  'http://localhost:*',
  'http://127.0.0.1:*',
  'ws://127.0.0.1:*'
];

function directives(where: 'header' | 'page'): string[] {
  return [
    "default-src 'self'",
    // The page's own scripts, which may put together WebAssembly: what unpacks a sleeper's meshes and pictures is
    // that. Nothing else is opened by it: no text is run as script, and no script comes from anywhere else.
    "script-src 'self' 'wasm-unsafe-eval'",
    // The page's own stylesheets, and the glass kit's style blocks by their exact contents. Nothing else inline.
    `style-src 'self' ${styles.hashes.map((hash) => `'${hash}'`).join(' ')}`.trim(),
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "worker-src 'self'",
    `connect-src ${CONNECT.join(' ')}`,
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    // A policy written into the page cannot say who may frame it; only a header can.
    ...(where === 'header' ? ["frame-ancestors 'none'"] : [])
  ];
}

export const contentSecurityPolicy = (where: 'header' | 'page'): string => directives(where).join('; ');

/** The headers every response carries. */
export function securityHeaders(): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy('header'),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=()',
    'Strict-Transport-Security': 'max-age=63072000'
  };
}

/** The host's configuration: how to build the site, and the headers to send. */
export function hostConfiguration() {
  const header = ([key, value]: [string, string]) => ({ key, value });
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null,
    installCommand: 'npm ci',
    // Each build's log begins with the Node that built it: it is the line the project is pinned to, or the pin is not being read.
    buildCommand: 'node --version && npm run build',
    outputDirectory: 'app/dist',
    // The Studio stands in a folder of its own and asks for its files by addresses that begin there: an address without the folder's last stroke is sent on to the one with it.
    trailingSlash: true,
    headers: [
      { source: '/(.*)', headers: Object.entries(securityHeaders()).map(header) },
      // Files under /assets carry a hash of their contents in their names, so they never change.
      { source: '/assets/(.*)', headers: [header(['Cache-Control', 'public, max-age=31536000, immutable'])] }
    ]
  };
}
