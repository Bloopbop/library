/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { env } from 'node:process';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app under /<repository-name>/. The deploy workflow
// sets BASE_PATH; local development uses the root.
const base = env.BASE_PATH ?? '/';

// Shown in Settings, so the phone's installed version can be checked.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const appVersion = `${version} (${env.GITHUB_SHA?.slice(0, 7) ?? 'local'})`;

// The only hosts the app talks to: GitHub for the vault, Open Library for
// book lookups. Covers are plain images, from Open Library and wherever the
// vault's cover_url points. blob: is for the pages, styles and fonts of an open
// EPUB. Never add it to script-src: a book's scripts could read the token.
const app = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' blob:",
  "font-src 'self' blob: data:",
  "frame-src blob:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://api.github.com https://openlibrary.org",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
];

// The voice test page (voices/index.html) downloads voices from Hugging Face,
// which passes large files on to a server near the phone, and plays what they say. The voices' own code runs in a worker, whose stricter
// policy comes from public/voices/sw.js.
const voices = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src blob:",
  "connect-src 'self' https://huggingface.co https://*.hf.co",
  "worker-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
];

// Production builds only: the dev server needs inline scripts for hot reload.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'library-content-security-policy',
    apply: 'build',
    transformIndexHtml(html, { path }) {
      const policy = (path.startsWith('/voices/') ? voices : app).join('; ');
      return html.replace('<!-- content-security-policy -->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

/**
 * foliate-js shows a book's pages in a frame allowed to run scripts, to work
 * around a Safari bug. This app runs in Chrome, which doesn't need that, so the
 * permission is taken away: nothing in a book can run. Fails if the line moves.
 */
function noScriptsInBooks(): Plugin {
  const allowed = 'allow-same-origin allow-scripts';
  return {
    name: 'library-no-scripts-in-books',
    transform(code, id) {
      if (!/foliate-js\/(paginator|fixed-layout)\.js/.test(id)) return;
      if (!code.includes(allowed)) this.error(`${id} no longer sets "${allowed}": check how it frames a book's pages.`);
      return { code: code.replace(allowed, 'allow-same-origin'), map: null };
    },
  };
}

export default defineConfig({
  base,
  // Served as it is in development too, so the change above always applies.
  optimizeDeps: { exclude: ['foliate-js'] },
  build: { rolldownOptions: { input: { main: 'index.html', voices: 'voices/index.html' } } },
  // The voice worker and what it loads sit under voices/, where the test page's
  // service worker is in charge of them. ONNX Runtime comes as files of its own:
  // each processor core loads them again.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  worker: {
    format: 'es',
    rolldownOptions: { output: { entryFileNames: 'voices/[name]-[hash].js', chunkFileNames: 'voices/[name]-[hash].js', assetFileNames: 'voices/[name]-[hash][extname]' } },
  },
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    svelte(),
    contentSecurityPolicy(),
    noScriptsInBooks(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'Library',
        short_name: 'Library',
        description: 'Your reading vault on your phone: shelves, ratings, the scout and a barcode scanner.',
        lang: 'en',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        theme_color: '#f2e1e3',
        background_color: '#f2e1e3',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Parts of foliate-js for formats and features the app doesn't use.
        globIgnores: ['**/{mobi,fb2,comic-book,fflate,search,tts}-*.js', 'voices/**', 'assets/voices-*'],
        cleanupOutdatedCaches: true,
        // Vault reads and writes always go to the network. Covers are left to
        // the browser's own cache: opaque images would count as megabytes each.
        navigateFallbackDenylist: [/^\/api\//, /\/voices\//],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // `npm run coverage` writes coverage/lcov.info; CI sends it to Repowise.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,svelte}'],
      exclude: ['src/**/*.test.ts', 'src/lib/testing/**'],
      reporter: ['text-summary', 'lcov'],
    },
  },
});
