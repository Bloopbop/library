/** A file the narrator needs, fixed to one version: anything else is refused. */
export interface VoiceFile {
  /** On another site, or a path within this one. */
  url: string;
  bytes: number;
  sha256: string;
}

/** Cache Storage is shared by every app on this web address, so the name says whose it is. */
const CACHE = 'library-narrator';

function addressOf({ url }: VoiceFile): string {
  return url.startsWith('https://') ? url : new URL(import.meta.env.BASE_URL + url, location.origin).href;
}

export async function sha256(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A file from this phone, or downloaded, checked and kept. `progress` gets the bytes so far. */
export async function getFile(file: VoiceFile, progress: (bytes: number) => void, stop: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const cache = await caches.open(CACHE);
  const address = addressOf(file);
  const kept = await cache.match(address);
  if (kept) {
    const bytes = new Uint8Array(await kept.arrayBuffer());
    if (bytes.length === file.bytes) {
      progress(file.bytes);
      return bytes;
    }
  }
  const response = await fetch(address, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop }).catch(() => null);
  if (!response) throw new Error("The narrator couldn't be downloaded. Check the connection and try again.");
  if (!response.ok || !response.body) throw new Error(`The narrator couldn't be downloaded (error ${response.status}).`);
  const refused = 'A narrator file is not the one expected, so it was refused.';
  const bytes = new Uint8Array(file.bytes);
  let got = 0;
  const reader = response.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    if (got + part.value.length > file.bytes) throw new Error(refused);
    bytes.set(part.value, got);
    got += part.value.length;
    progress(got);
  }
  if (got !== file.bytes) throw new Error('The download stopped early. Try again.');
  if ((await sha256(bytes)) !== file.sha256) throw new Error(refused);
  // A phone too full to keep it can still use it this time.
  await cache.put(address, new Response(bytes)).catch(() => {});
  return bytes;
}

export async function isKept(files: VoiceFile[]): Promise<boolean> {
  // Opening the cache would make an empty one.
  const found = await Promise.all(files.map((f) => caches.match(addressOf(f), { cacheName: CACHE })));
  return found.every(Boolean);
}

export async function removeFiles(): Promise<void> {
  await caches.delete(CACHE);
}

/**
 * Clears up after the voice test (0.4.1), a page that has gone: what it
 * downloaded for this narrator is kept, so nobody waits for it twice, and the
 * rest goes. Can come out once every phone has had 0.5.0.
 */
export async function clearVoiceTest(files: VoiceFile[]): Promise<void> {
  const old = 'library-voice-test';
  localStorage.removeItem(old);
  const page = new URL(`${import.meta.env.BASE_URL}voices/`, location.origin).href;
  for (const worker of (await navigator.serviceWorker?.getRegistrations()) ?? []) if (worker.scope === page) await worker.unregister();
  if (!(await caches.has(old))) return;
  for (const file of files) {
    const kept = await caches.match(addressOf(file), { cacheName: old });
    if (kept) await (await caches.open(CACHE)).put(addressOf(file), kept);
  }
  await caches.delete(old);
}
