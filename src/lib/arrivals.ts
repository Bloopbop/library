import { parseLibby, type LibbyExport } from './libby';
import { tidy } from './passages';

// Things that come from other apps: shared with Library, on Android, or pasted into it.
// All of it is only ever shown and put in a form: the reader sends it, or nobody does.

/** Words from a book, or what they can be got from. */
export interface Arrival {
  words?: string;
  where?: string;
  /** A photo of a page. */
  photo?: Blob;
  libby?: LibbyExport;
}

/** Where Libby puts an export. A browser that shows one there shares its address, not what's in it. */
const LIBBYS_LINK = 'https://share.libbyapp.com/data/';

/** Text from another app, without what that app adds around the words. */
export function fromText(text: string): Arrival {
  const libby = parseLibby(text);
  if (libby) return { libby };
  // Apple Books puts the words in quotation marks, and "Excerpt From", the book and a notice after them.
  let words = text.replace(/\r\n?/g, '\n').replace(/\n\s*Excerpt From\b[\s\S]*$/, '').trim();
  let added = words !== text.trim();
  // A browser adds the page's address. On its own, an address is where the words are.
  const where = /(?:^|\s)(https?:\/\/\S+)$/.exec(words)?.[1];
  if (where?.startsWith(LIBBYS_LINK)) throw new Error("That's a link to Libby's file, not the file. Open the link, then save the file, or select all of it and copy it.");
  if (where) [words, added] = [words.slice(0, -where.length).trim(), true];
  if (added) words = words.replace(/^["“]([^"“”]*)["”]$/, '$1');
  return { ...(words ? { words: tidy(words) } : {}), ...(where ? { where } : {}) };
}

export async function fromFile(file: File | Blob): Promise<Arrival> {
  if (file.type.startsWith('image/')) return { photo: file };
  const libby = parseLibby(await file.text());
  if (libby) return { libby };
  throw new Error("That isn't Libby's JSON file. In Libby, choose Export Reading Data, then JSON.");
}

/** Where src/sw.js leaves what Android shared, until the app has opened. */
const SHARED = { cache: 'library-shared', address: 'shared' };

/** What was shared with the app, once: null if there's nothing, or it has been collected. */
export async function collectShared(): Promise<Arrival | null> {
  const address = new URL(import.meta.env.BASE_URL + SHARED.address, location.origin).href;
  const kept = await caches.match(address, { cacheName: SHARED.cache });
  if (!kept) return null;
  const form = await kept.formData();
  await caches.delete(SHARED.cache);
  const file = form.getAll('files').find((f): f is File => f instanceof File && f.size > 0);
  if (file) return fromFile(file);
  const said = (name: string) => String(form.get(name) ?? '').trim();
  const [text, url] = [said('text'), said('url')];
  const arrival = fromText([text || said('title'), text.includes(url) ? '' : url].filter(Boolean).join('\n'));
  return Object.keys(arrival).length ? arrival : null;
}
