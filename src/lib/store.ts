// Everything the app keeps on the phone, in one IndexedDB database of its own.
// Other apps on the same site keep theirs; "Forget this vault" deletes only this one.

import type { Audiobook } from '../audiobook/types';
import type { PdfText } from '../pdf/words';
import type { AppId, Library } from './borrow';
import type { Passage } from './passages';
import type { AppNote, BookFile } from './types';

export const DB_NAME = 'library-app';
const VERSION = 3;

export interface Settings {
  owner: string;
  repo: string;
  token: string;
  /** The vault's name in Obsidian, for Open in Obsidian links. Empty: no links. */
  obsidianVault?: string;
}

/** This phone's preferences, kept apart from the vault settings. */
export interface Prefs {
  theme: 'auto' | 'light' | 'dark';
  /** Slugs of read books the reader doesn't remember well enough to rate: left out of the rating run. */
  notRemembered?: string[];
  /** The file the reader chose for a book, by the book's slug: a path in the vault's raw/. */
  epubs?: Record<string, string>;
  /** Text size in the reader, in pixels. */
  textSize?: number;
  /** Who reads aloud, and how fast, unless a book has its own choice. */
  narrator?: string;
  speed?: number;
  /** Where the reader borrows and plays books. */
  libraries?: Library[];
  apps?: AppId[];
  /** When the newest highlight brought in from Libby was made, by the book's slug. */
  libby?: Record<string, number>;
}

/** A passed book's title and author, looked up once on Open Library from its slug. Empty title: no match. */
export interface TitleLookup {
  slug: string;
  title: string;
  author: string;
  at: string;
}

/** The files of the last sync: enough to rebuild the vault offline from cached blobs. */
export interface SyncState {
  branch: string;
  treeSha: string;
  syncedAt: string;
  files: { path: string; sha: string }[];
  /** The EPUBs and PDFs in raw/, listed but not fetched. Missing from syncs made before 0.4.0. */
  epubs?: BookFile[];
}

/** A book kept on this phone since it was first opened. */
export interface KeptBook {
  sha: string;
  path: string;
  file: Blob;
  /** What was found in a PDF, so that it's looked through only once. */
  pdf?: PdfText;
}

/** Where the reader is in a book, and the passages marked in it. Kept on this phone. */
export interface Reading {
  slug: string;
  /** An EPUB CFI: a standard address for a spot in the book. */
  cfi: string;
  chapter: string;
  fraction: number;
  passages: Passage[];
  /** Who reads this book aloud, and how fast, if chosen for it. */
  narrator?: string;
  speed?: number;
  /** The file it's a place in, as a book's file can be changed for another. */
  file?: string;
  /** A PDF with words in it, shown as its printed pages. `cfi` is then "#page-" and a number. */
  asPages?: boolean;
}

export interface OutboxItem {
  id: string;
  note: AppNote;
  /** Where the note will be (or was) written in the vault. */
  path: string;
  state: 'queued' | 'sent' | 'failed';
  /** Once sent: the note's blob sha, needed to take it back. */
  sha?: string;
  sentAt?: string;
  error?: string;
  createdAt: string;
}

export interface CoverLookup {
  key: string;
  url: string;
  at: string;
}

let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = (event) => {
      const d = request.result;
      if (event.oldVersion < 1) {
        d.createObjectStore('kv');
        d.createObjectStore('blobs');
        d.createObjectStore('outbox', { keyPath: 'id' });
        d.createObjectStore('covers', { keyPath: 'key' });
        d.createObjectStore('titles', { keyPath: 'slug' });
      }
      if (event.oldVersion < 2) {
        d.createObjectStore('epubs', { keyPath: 'sha' });
        d.createObjectStore('reading', { keyPath: 'slug' });
      }
      if (event.oldVersion < 3) {
        d.createObjectStore('audiobooks', { keyPath: 'slug' });
        d.createObjectStore('sounds');
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
  });
  return opening;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    // An error comes first, but only this says what went wrong.
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted'));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function read<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const tx = (await db()).transaction(store, 'readonly');
  return (await result(tx.objectStore(store).get(key))) as T | undefined;
}

async function readAll<T>(store: string): Promise<T[]> {
  const tx = (await db()).transaction(store, 'readonly');
  return (await result(tx.objectStore(store).getAll())) as T[];
}

async function write(store: string, value: unknown, key?: IDBValidKey): Promise<void> {
  const tx = (await db()).transaction(store, 'readwrite');
  tx.objectStore(store).put(value, key);
  await done(tx);
}

async function remove(store: string, key: IDBValidKey): Promise<void> {
  const tx = (await db()).transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}

export const settings = {
  get: () => read<Settings>('kv', 'settings'),
  set: (value: Settings) => write('kv', value, 'settings'),
};

export const syncState = {
  get: () => read<SyncState>('kv', 'sync'),
  set: (value: SyncState) => write('kv', value, 'sync'),
};

export const blobs = {
  get: (sha: string) => read<string>('blobs', sha),
  async getMany(shas: string[]): Promise<Map<string, string>> {
    const tx = (await db()).transaction('blobs', 'readonly');
    const store = tx.objectStore('blobs');
    const found = new Map<string, string>();
    await Promise.all(
      shas.map(async (sha) => {
        const text = (await result(store.get(sha))) as string | undefined;
        if (text != null) found.set(sha, text);
      }),
    );
    return found;
  },
  async keys(): Promise<string[]> {
    const tx = (await db()).transaction('blobs', 'readonly');
    return (await result(tx.objectStore('blobs').getAllKeys())) as string[];
  },
  put: (sha: string, text: string) => write('blobs', text, sha),
  /** Drops cached files that are no longer in the vault. */
  async keepOnly(shas: Set<string>): Promise<void> {
    const stale = (await blobs.keys()).filter((sha) => !shas.has(sha));
    if (!stale.length) return;
    const tx = (await db()).transaction('blobs', 'readwrite');
    for (const sha of stale) tx.objectStore('blobs').delete(sha);
    await done(tx);
  },
};

export const outbox = {
  async all(): Promise<OutboxItem[]> {
    return (await readAll<OutboxItem>('outbox')).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  },
  put: (item: OutboxItem) => write('outbox', item),
  delete: (id: string) => remove('outbox', id),
};

export const prefs = {
  get: () => read<Prefs>('kv', 'prefs'),
  set: (value: Prefs) => write('kv', value, 'prefs'),
};

export const titles = {
  get: (slug: string) => read<TitleLookup>('titles', slug),
  put: (value: TitleLookup) => write('titles', value),
};

export const covers = {
  get: (key: string) => read<CoverLookup>('covers', key),
  put: (value: CoverLookup) => write('covers', value),
};

/** This phone's copies of books. Their store was named when all of them were EPUBs. */
export const copies = {
  get: (sha: string) => read<KeptBook>('epubs', sha),
  all: () => readAll<KeptBook>('epubs'),
  put: (value: KeptBook) => write('epubs', value),
  delete: (sha: string) => remove('epubs', sha),
};

export const reading = {
  get: (slug: string) => read<Reading>('reading', slug),
  put: (value: Reading) => write('reading', value),
};

/** Audiobooks added on this phone. Their sound, and that of saved clips, is kept apart: it's large. */
export const audiobooks = {
  get: (slug: string) => read<Audiobook>('audiobooks', slug),
  all: () => readAll<Audiobook>('audiobooks'),
  /** Keeps a new audiobook and its sound together, or neither if there isn't room. */
  async add(book: Audiobook, sounds: Map<string, Blob>): Promise<void> {
    const tx = (await db()).transaction(['audiobooks', 'sounds'], 'readwrite');
    tx.objectStore('audiobooks').put(book);
    for (const [id, sound] of sounds) tx.objectStore('sounds').put(sound, id);
    await done(tx);
  },
  /** Changes an audiobook as it is now, whoever else is changing it, and deletes the sounds no longer wanted. */
  async change(slug: string, how: (book: Audiobook) => Audiobook, unwanted: string[] = []): Promise<Audiobook | undefined> {
    const tx = (await db()).transaction(['audiobooks', 'sounds'], 'readwrite');
    const store = tx.objectStore('audiobooks');
    const book = (await result(store.get(slug))) as Audiobook | undefined;
    const next = book && how(book);
    if (next) store.put(next);
    for (const id of unwanted) tx.objectStore('sounds').delete(id);
    await done(tx);
    return next;
  },
};

export const sounds = {
  get: (id: string) => read<Blob>('sounds', id),
  put: (id: string, sound: Blob) => write('sounds', sound, id),
};

/** Deletes this app's database: settings, token, cached vault, unsent notes, lookups, books, audiobooks and places. */
export async function forgetAll(): Promise<void> {
  if (opening) (await opening).close();
  opening = null;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}
