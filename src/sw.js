// The app's service worker: keeps the app on the phone, so it opens offline, and
// adds headers GitHub Pages can't send. The vault, the covers and the
// narrator's voice aren't handled here: they go straight to the network.
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';

// Let the app use several processor cores at once, which the narrator needs.
// "credentialless" still allows covers from other sites, fetched without cookies.
// Only Chrome's family, which has userAgentData, surely knows it. "require-corp" does
// the same in Safari, but shows only covers whose site allows it: BookCover asks.
const ISOLATED = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': self.navigator.userAgentData ? 'credentialless' : 'require-corp' };

// For the worker that makes the speech, which is other people's code: it can load
// its parts from this site and connect to nothing else.
const WORKER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'";

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const page = request.mode === 'navigate';
  if (page && request.method === 'POST' && request.url === SHARE) {
    event.stopImmediatePropagation();
    return event.respondWith(keepShared(request));
  }
  if (!page && request.destination !== 'worker') return; // Left to the precache, below.
  if (new URL(request.url).origin !== self.location.origin) return;
  event.stopImmediatePropagation();
  // Every address in the app is the same page: what it shows comes after the #.
  event.respondWith(answer(request, page ? 'index.html' : request.url, page ? ISOLATED : { ...ISOLATED, 'Content-Security-Policy': WORKER_POLICY }));
});

// Android's Share sends words, a photo or a file here as a form (share_target, in the
// manifest). It's kept as it is for the app to show, src/lib/arrivals.ts, and goes no further.
const SHARE = new URL('share', self.registration.scope).href;
async function keepShared(request) {
  const form = new Response(await request.arrayBuffer(), { headers: { 'Content-Type': request.headers.get('Content-Type') ?? '' } });
  await (await caches.open('library-shared')).put(new URL('shared', self.registration.scope).href, form);
  return Response.redirect(`${self.registration.scope}#/shared`, 303);
}

async function answer(request, file, extra) {
  const response = (await matchPrecache(file)) ?? (await fetch(request));
  if (!response.status) return response; // A redirect, for the browser to follow.
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

precacheAndRoute(self.__WB_MANIFEST);
