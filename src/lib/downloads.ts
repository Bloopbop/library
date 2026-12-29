/** A file the app downloads once, fixed to one version: anything else is refused. */
export interface Download {
  /** On another site, or a path within this one. */
  url: string;
  bytes: number;
  sha256: string;
}

/** Files under one address, each fixed by its size and SHA-256. */
export const from =
  (base: string) =>
  (path: string, bytes: number, sha256: string): Download => ({ url: base + path, bytes, sha256 });

function addressOf({ url }: Download): string {
  return url.startsWith('https://') ? url : new URL(import.meta.env.BASE_URL + url, location.origin).href;
}

export async function sha256(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** What the app has downloaded for one purpose, kept on this phone. */
export class Downloads {
  /** Cache Storage is shared by every app on this web address, so `cache` says whose it is. `name` is for messages. */
  constructor(private cache: string, private name: string) {}

  /** A file from this phone, or downloaded, checked and kept. `progress` gets the bytes so far. */
  async get(file: Download, progress: (bytes: number) => void, stop: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
    const cache = await caches.open(this.cache);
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
    if (!response) throw new Error(`The ${this.name} couldn't be downloaded. Check the connection and try again.`);
    if (!response.ok || !response.body) throw new Error(`The ${this.name} couldn't be downloaded (error ${response.status}).`);
    const refused = `A ${this.name} file is not the one expected, so it was refused.`;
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

  /** Several files at once. `progress` gets how much of them all is here, from 0 to 1. */
  async all<Name extends string>(files: Record<Name, Download>, progress: (fraction: number) => void, stop: AbortSignal): Promise<Record<Name, Uint8Array<ArrayBuffer>>> {
    const parts = Object.entries(files) as [Name, Download][];
    const whole = parts.reduce((sum, [, file]) => sum + file.bytes, 0);
    const got = new Map<Name, number>();
    const get = async ([name, file]: [Name, Download]) => {
      const count = (bytes: number) => progress([...got.set(name, bytes).values()].reduce((a, b) => a + b, 0) / whole);
      return [name, await this.get(file, count, stop)] as const;
    };
    return Object.fromEntries(await Promise.all(parts.map(get))) as Record<Name, Uint8Array<ArrayBuffer>>;
  }

  async has(files: Download[]): Promise<boolean> {
    // Opening the cache would make an empty one.
    const found = await Promise.all(files.map((f) => caches.match(addressOf(f), { cacheName: this.cache })));
    return found.every(Boolean);
  }

  /** Keeps files that another cache has, so nobody waits for them twice. */
  async adopt(files: Download[], cacheName: string): Promise<void> {
    for (const address of files.map(addressOf)) {
      const kept = await caches.match(address, { cacheName });
      if (kept) await (await caches.open(this.cache)).put(address, kept);
    }
  }

  async remove(): Promise<void> {
    await caches.delete(this.cache);
  }
}
