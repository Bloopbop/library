import { bookSlug, compact, slugify } from './slug';
import type { EpubFile } from './types';

export function isEpub(path: string): boolean {
  return /^raw\/.+\.epub$/i.test(path);
}

/** The EPUBs that are folders of loose files, which is how Apple Books exports some: "Middlemarch.epub". */
export function loose(paths: string[]): string[] {
  return [...new Set(paths.flatMap((path) => /^raw\/(?:[^/]+\/)*?([^/]+\.epub)\//i.exec(path)?.[1] ?? []))];
}

/** "raw/Eliot/Middlemarch.epub" as "Middlemarch", for lists. */
export function epubName(path: string): string {
  return path.replace(/^.*\//, '').replace(/\.epub$/i, '');
}

/** Words joined by hyphens, with a possessive's "s" kept on its word: file names write "Handmaid_s" for "Handmaid's". */
function words(text: string): string {
  return slugify(text).replace(/-s(?=-|$)/g, 's');
}

/** Whole words only, so "Emma" isn't found in "Dilemma". */
function has(haystack: string, needle: string): boolean {
  return needle !== '' && `-${haystack}-`.includes(`-${needle}-`);
}

/**
 * The EPUB for a book: the one the reader chose, or else the one whose name fits.
 * Names vary ("Title - Author.epub", "author/title.epub", the book's slug), so
 * a name fits if it is the slug, or has the title and the author's last name, or is just the title.
 */
export function epubFor(book: { title: string; author: string; slug: string }, epubs: EpubFile[], chosen?: string): EpubFile | undefined {
  const picked = chosen && epubs.find((e) => e.path === chosen);
  if (picked) return picked;
  const title = words(book.title.split(/: | \(/)[0]).replace(/^(the|a|an)-/, '');
  const surname = words(book.author.split(/ & | and |;|,/)[0]).split('-').pop() ?? '';
  const slugs = [book.slug, bookSlug(book.title, book.author)].map(compact);
  const fit = ({ path }: EpubFile): number => {
    const name = words(epubName(path));
    const whole = words(path.replace(/^raw\//, '').replace(/\.epub$/i, ''));
    if (slugs.includes(compact(name))) return 3;
    if (has(whole, title) && has(whole, surname)) return 2;
    return title && name.replace(/^(the|a|an)-/, '') === title ? 1 : 0;
  };
  return epubs
    .map((epub) => ({ epub, fit: fit(epub) }))
    .filter((e) => e.fit > 0)
    .sort((a, b) => b.fit - a.fit || a.epub.path.localeCompare(b.epub.path))[0]?.epub;
}

/** Fonts may be scrambled in an open EPUB. Any other encryption is a lock. */
const FONT_SCRAMBLING = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

/** Whether META-INF/encryption.xml says the book itself is encrypted (DRM). */
export function isLocked(encryption: string): boolean {
  return [...encryption.matchAll(/EncryptionMethod[^>]*\bAlgorithm\s*=\s*["']([^"']+)["']/g)].some(([, algorithm]) => !FONT_SCRAMBLING.includes(algorithm));
}
