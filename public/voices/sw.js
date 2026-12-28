// For the voice test page only (/voices/). GitHub Pages can't send these headers,
// so this adds them on the phone. It keeps no files.
//
// The first two let the page use several processor cores at once. The policy is
// for the worker, where the voices' own code runs: it can load its parts from
// this site and connect to nothing else.
const WORKER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'";

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (!response.status) return response; // A redirect, for the browser to follow.
      const headers = new Headers(response.headers);
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
      if (request.destination === 'worker') headers.set('Content-Security-Policy', WORKER_POLICY);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }),
  );
});
