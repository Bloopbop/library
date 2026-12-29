import type { Book } from './types';

// Where a book can be borrowed or played: links that open a search for it in another app,
// or on its website. The app never signs in to any of them.

/** A library the reader borrows from. Kept on this phone only. */
export interface Library {
  kind: 'libby' | 'cloudlibrary';
  /** Its name in that service's addresses. */
  key: string;
  name: string;
}

export const APPS = {
  hoopla: { name: 'hoopla', search: (words: string) => `https://www.hoopladigital.com/search?q=${words}` },
  spotify: { name: 'Spotify', search: (words: string) => `https://open.spotify.com/search/${words}` },
  youtube: { name: 'YouTube', search: (words: string) => `https://www.youtube.com/results?search_query=${words}%20audiobook` },
};
export type AppId = keyof typeof APPS;

/** Shown until the reader chooses: these need no library card. */
export const USUAL: AppId[] = ['spotify', 'youtube'];

const SEARCH: Record<Library['kind'], (key: string, words: string) => string> = {
  libby: (key, words) => `https://libbyapp.com/search/${key}/search/query-${words}/page-1`,
  cloudlibrary: (key, words) => `https://ebook.yourcloudlibrary.com/library/${key}/search?query=${words}`,
};

/** The library a web address belongs to: one in Libby, on an OverDrive site, or in cloudLibrary. */
export function libraryAt(address: string, name = ''): Library | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`);
  } catch {
    return null;
  }
  const found = (kind: Library['kind'], key = ''): Library | null =>
    /^[\w-]+$/.test(key) ? { kind, key, name: name.trim() || key.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) } : null;
  const [first, second] = url.pathname.split('/').filter(Boolean);
  if (/(^|\.)libbyapp\.com$/.test(url.hostname)) return found('libby', first === 'library' || first === 'search' ? second : '');
  if (url.hostname === 'ebook.yourcloudlibrary.com') return found('cloudlibrary', first === 'library' ? second : '');
  const site = /^([\w-]+)\.overdrive\.com$/.exec(url.hostname)?.[1] ?? '';
  return found('libby', ['www', 'help', 'company', 'marketplace'].includes(site) ? '' : site);
}

/** Every place to look for a book, the reader's libraries first. */
export function placesFor(book: Pick<Book, 'title' | 'author'>, libraries: Library[], apps: AppId[]): { name: string; url: string }[] {
  // Without the subtitle, which is often written another way.
  const words = encodeURIComponent([book.title.split(/: | \(/)[0], book.author].filter(Boolean).join(' '));
  return [
    ...libraries.map(({ kind, key, name }) => ({ name, url: SEARCH[kind](key, words) })),
    ...(Object.keys(APPS) as AppId[]).filter((id) => apps.includes(id)).map((id) => ({ name: APPS[id].name, url: APPS[id].search(words) })),
  ];
}
