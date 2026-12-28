import { device } from '../lib/device';
import { megabytes } from '../lib/format';
import { audiobooks } from '../lib/store';
import type { Found, Piece } from './look';
import type { Reply } from './look-worker';
import type { Audiobook, Track } from './types';

/** An audiobook being added. It goes on if the reader leaves the page. */
class Adding {
  slug = $state('');
  doing = $state<'looking' | 'keeping'>('looking');
  /** How much of the files has been looked through, from 0 to 1. */
  done = $state(0);
  failed = $state.raw({ slug: '', why: '' });

  /** Keeps these files as a book's audiobook, in place of any it had. The place and passages stay. */
  async add(slug: string, files: File[]): Promise<Audiobook | undefined> {
    if (this.slug || !files.length) return undefined;
    this.slug = slug;
    this.doing = 'looking';
    this.done = 0;
    this.failed = { slug: '', why: '' };
    try {
      const found = await look(files, (done) => (this.done = done));
      this.doing = 'keeping';
      return await keep(slug, found);
    } catch (error) {
      this.failed = { slug, why: error instanceof Error ? error.message : String(error) };
      return undefined;
    } finally {
      this.slug = '';
    }
  }
}

export const adding = new Adding();

async function look(files: File[], progress: (done: number) => void): Promise<Found> {
  const worker = new Worker(new URL('./look-worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Found>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ('done' in data) progress(data.done);
        else if ('found' in data) resolve(data.found);
        else reject(new Error(data.error));
      };
      worker.onerror = (event) => reject(new Error(event.message || "The files couldn't be read."));
      worker.postMessage(files);
    });
  } finally {
    worker.terminate();
  }
}

async function keep(slug: string, { name, chapters, pieces }: Found): Promise<Audiobook> {
  const kept = new Map<string, Blob>();
  const tracks: Track[] = [];
  for (const piece of pieces) {
    for (const { sound, seconds } of await playable(piece)) {
      const id = crypto.randomUUID();
      kept.set(id, sound);
      tracks.push({ id, seconds });
    }
  }
  const bytes = [...kept.values()].reduce((n, s) => n + s.size, 0);
  const seconds = tracks.reduce((n, t) => n + t.seconds, 0);
  const full = `There isn't room for it on this ${device}: it needs ${megabytes(bytes)}.`;
  // Without this, a browser short of room may clear the app's storage out.
  await navigator.storage?.persist?.().catch(() => false);
  const { quota = Infinity, usage = 0 } = (await navigator.storage?.estimate?.().catch(() => undefined)) ?? {};
  if (quota - usage < bytes) throw new Error(full);
  const before = await audiobooks.get(slug);
  const book: Audiobook = { slug, name, tracks, chapters, seconds, bytes, at: Math.min(before?.at ?? 0, seconds), speed: before?.speed, clips: before?.clips ?? [] };
  await audiobooks.add(book, kept).catch((error: unknown) => {
    throw new Error((error as Error)?.name === 'QuotaExceededError' ? full : `The files couldn't be kept on this ${device}. A private window can't keep any.`);
  });
  if (before) await audiobooks.change(slug, (b) => b, before.tracks.map((t) => t.id));
  return book;
}

/** The first way of keeping a sound that this browser plays. */
async function playable({ ways }: Piece): Promise<{ sound: Blob; seconds: number }[]> {
  for (const way of ways) {
    const [first] = way;
    // Safari can fail to open a file that it opens the next time, so it's believed only the third time.
    let length: number | null = null;
    for (let tries = 0; length === null && tries < 3; tries++) length = await lengthOf(first.sound);
    if (length === null) continue;
    if (!first.seconds && length) first.seconds = length;
    // A length far from the true one means that it was read wrongly.
    if (way !== ways.at(-1) && length && Math.abs(length - first.seconds) > 2 + first.seconds / 50) continue;
    return way;
  }
  throw new Error(`This ${device} can't play these files.`);
}

/** How long the browser says a sound lasts: null if it can't play it, 0 if it doesn't say in time. */
function lengthOf(sound: Blob): Promise<number | null> {
  const player = new Audio();
  const url = URL.createObjectURL(sound);
  return new Promise<number | null>((resolve) => {
    player.onloadedmetadata = () => resolve(Number.isFinite(player.duration) ? player.duration : 0);
    player.onerror = () => resolve(null);
    setTimeout(() => resolve(0), 8000);
    player.preload = 'metadata';
    player.src = url;
  }).finally(() => {
    player.onerror = null;
    player.removeAttribute('src');
    player.load();
    URL.revokeObjectURL(url);
  });
}
