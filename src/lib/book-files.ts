import { bookSlug, compact, slugify } from './slug';
import type { BookFile } from './types';

export function isBookFile(path: string): boolean {
  return /^raw\/.+\.(epub|pdf)$/i.test(path);
}

export function isPdf(path: string): boolean {
  return /\.pdf$/i.test(path);
}

/** The EPUBs that are folders of loose files, which is how Apple Books exports some: "Middlemarch.epub". */
export function loose(paths: string[]): string[] {
  return [...new Set(paths.flatMap((path) => /^raw\/(?:[^/]+\/)*?([^/]+\.epub)\//i.exec(path)?.[1] ?? []))];
}

/** "raw/Eliot/Middlemarch.epub" as "Middlemarch". */
export function fileName(path: string): string {
  return path.replace(/^.*\//, '').replace(/\.(epub|pdf)$/i, '');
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
 * The file for a book: the one the reader chose, or else the one whose name fits.
 * Names vary ("Title - Author.epub", "author/title.epub", the book's slug), so
 * a name fits if it is the slug, or has the title and the author's last name, or is just the title.
 * Of an EPUB and a PDF whose names both have the author, the EPUB: its text was made to fit any screen.
 */
export function fileFor(book: { title: string; author: string; slug: string }, files: BookFile[], chosen?: string): BookFile | undefined {
  const picked = chosen && files.find((e) => e.path === chosen);
  if (picked) return picked;
  const title = words(book.title.split(/: | \(/)[0]).replace(/^(the|a|an)-/, '');
  const surname = words(book.author.split(/ & | and |;|,/)[0]).split('-').pop() ?? '';
  const slugs = [book.slug, bookSlug(book.title, book.author)].map(compact);
  const fit = ({ path }: BookFile): number => {
    const name = words(fileName(path));
    const whole = words(path.replace(/^raw\//, '').replace(/\.(epub|pdf)$/i, ''));
    if (slugs.includes(compact(name))) return 3;
    if (has(whole, title) && has(whole, surname)) return 2;
    return title && name.replace(/^(the|a|an)-/, '') === title ? 1 : 0;
  };
  return files
    .map((file) => ({ file, fit: fit(file) }))
    .filter((e) => e.fit > 0)
    .sort((a, b) => Number(b.fit > 1) - Number(a.fit > 1) || Number(isPdf(a.file.path)) - Number(isPdf(b.file.path)) || b.fit - a.fit || a.file.path.localeCompare(b.file.path))[0]?.file;
}

/** Fonts may be scrambled in an open EPUB. Any other encryption is a lock. */
const FONT_SCRAMBLING = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

/** Whether META-INF/encryption.xml says the book itself is encrypted (DRM). */
export function isLocked(encryption: string): boolean {
  return [...encryption.matchAll(/EncryptionMethod[^>]*\bAlgorithm\s*=\s*["']([^"']+)["']/g)].some(([, algorithm]) => !FONT_SCRAMBLING.includes(algorithm));
}
