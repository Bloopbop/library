/// <reference types="vitest/config" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
// book lookups, and Hugging Face for the narrator, which passes large files on
// to a server near the phone (*.hf.co). Covers are plain images, from Open Library
// and wherever the vault's cover_url points. blob: is for the pages, styles and
// fonts of an open EPUB, and for the narrator's sound. Never add it to
// script-src: a book's scripts could read the token. The narrator's own code
// runs in a worker, whose stricter policy comes from src/sw.js.
const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' blob:",
  "font-src 'self' blob: data:",
  "frame-src blob:",
  "img-src 'self' data: blob: https:",
  "media-src blob:",
  "connect-src 'self' https://api.github.com https://openlibrary.org https://huggingface.co https://*.hf.co",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

// Production builds only: the dev server needs inline scripts for hot reload.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'library-content-security-policy',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<!-- content-security-policy -->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

/**
 * foliate-js shows a book's pages in a frame allowed to run scripts, to work
 * around a Safari bug that keeps the app from hearing taps in it. The permission is
 * taken away here: nothing in a book can run, and in Safari the app listens over the
 * page instead (src/components/PageTouch.svelte). Fails if the line moves.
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

/**
 * foliate-js measures a page again whenever its size changes, even while the page is
 * still loading or just after it's gone, and throws. There is nothing to measure then:
 * a page is measured once it has loaded.
 *
 * A page turn takes 0.3 seconds, and it too goes on when the book is closed meanwhile: it
 * measures the page, and at the end of a chapter loads the next. `#view` is null once a
 * book is closed (before its first page it's undefined), and the turn stops there.
 * Fails if the lines change.
 */
function measureOnlyWhatIsThere(): Plugin {
  const changes = [
    ['if (!this.#view) return\n        this.#view.render(', 'if (!this.#view?.document?.body) return\n        this.#view.render('],
    ['const { documentElement } = this.document\n', 'if (!this.document?.body) return\n        const { documentElement } = this.document\n'],
    ['requestAnimationFrame(() => {\n            this.#replaceBackground(', 'requestAnimationFrame(() => {\n            if (this.#view) this.#replaceBackground('],
    ['then(() => this.#view.expand())', 'then(() => this.#view?.expand())'],
    ['return this.#view.element.getBoundingClientRect()[this.sideProp]', 'return this.#view?.element.getBoundingClientRect()[this.sideProp] ?? 0'],
    ['async #scrollTo(offset, reason, smooth) {\n', 'async #scrollTo(offset, reason, smooth) {\n        if (!this.#view) return\n'],
    [').then(() => {\n            this.#scrollBounds = ', ').then(() => {\n            if (!this.#view) return\n            this.#scrollBounds = '],
    ['async #goTo({ index, anchor, select }) {\n', 'async #goTo({ index, anchor, select }) {\n        if (this.#view === null) return\n'],
    ['const { index, src, anchor, onLoad, select } = await promise\n', 'const { index, src, anchor, onLoad, select } = await promise\n        if (this.#view === null) return\n'],
  ];
  return {
    name: 'library-measure-only-what-is-there',
    transform(code, id) {
      if (!/foliate-js\/paginator\.js/.test(id)) return;
      for (const [from, to] of changes) {
        if (code.split(from).length !== 2) this.error(`${id} no longer has "${from}": check how it measures a page.`);
        code = code.replace(from, () => to);
      }
      return { code, map: null };
    },
  };
}

/**
 * Writes licences.txt beside the app: the terms of the code it's built on, and of the
 * fonts and picture decoders that come with pdf.js, which ask to travel with them. That
 * includes what our dependencies are built on in turn.
 */
function licences(): Plugin {
  return {
    name: 'library-licences',
    apply: 'build',
    generateBundle() {
      const needs = (folder: string) => Object.keys((JSON.parse(readFileSync(`${folder}package.json`, 'utf8')) as { dependencies?: object }).dependencies ?? {});
      const names = new Set(needs(''));
      for (const name of names) for (const next of needs(`node_modules/${name}/`)) names.add(next); // Goes on to those added on the way.
      const texts = [...names].flatMap((name) => {
        const from = `node_modules/${name}`;
        const { license, homepage = '' } = JSON.parse(readFileSync(`${from}/package.json`, 'utf8')) as { license: string; homepage?: string };
        const files = [from, `${from}/standard_fonts`, `${from}/wasm`].filter(existsSync).flatMap((folder) =>
          readdirSync(folder).filter((file) => /^licen[cs]e/i.test(file)).map((file) => `${folder}/${file}`));
        return [`${name}: ${license} ${homepage}`, ...files.map((file) => `${file.slice('node_modules/'.length)}\n\n${readFileSync(file, 'utf8').trim()}`)];
      });
      this.emitFile({ type: 'asset', fileName: 'licences.txt', source: texts.join(`\n\n${'-'.repeat(72)}\n\n`) });
    },
  };
}

export default defineConfig({
  base,
  // Served as it is in development too, so the change above always applies.
  optimizeDeps: { exclude: ['foliate-js'] },
  // As src/sw.js does on the phone.
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' } },
  // GitHub Pages can't, so the built app is tried without them: preview would copy the line above.
  preview: { headers: {} },
  // ONNX Runtime, which runs the narrator's model, comes as files of its own:
  // each processor core loads them again.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  worker: {
    format: 'es',
    rolldownOptions: { output: { entryFileNames: 'workers/[name]-[hash].js', chunkFileNames: 'workers/[name]-[hash].js', assetFileNames: 'workers/[name]-[hash][extname]' } },
  },
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    svelte(),
    contentSecurityPolicy(),
    noScriptsInBooks(),
    measureOnlyWhatIsThere(),
    licences(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'Library',
        short_name: 'Library',
        description: 'Your reading vault on your phone or iPad: shelves, ratings, books read and read aloud, the scout and a barcode scanner.',
        lang: 'en',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        theme_color: '#f2e1e3',
        background_color: '#f2e1e3',
        // Android puts Library in its Share list: words, a photo of a page, or what Libby exports. src/sw.js takes them in.
        share_target: {
          action: `${base}share`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['image/*', 'application/json', '.json'] }] },
        },
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        // With the code of the narrator and of the PDF reader, so both work offline too. The
        // narrator's model is downloaded when it's first wanted: src/narrator/files.ts.
        globPatterns: ['**/*.{js,mjs,wasm,npy,css,html,svg,png,woff2,pfb,ttf}'],
        maximumFileSizeToCacheInBytes: 20_000_000,
        // Parts of foliate-js for formats and features the app doesn't use.
        globIgnores: ['**/{mobi,fb2,comic-book,fflate,search,tts}-*.js'],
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
