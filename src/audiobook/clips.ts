import { clock } from '../lib/format';
import { passageNote } from '../lib/passages';
import { audiobooks, sounds } from '../lib/store';
import { readMp3 } from './mp3';
import { readMp4 } from './mp4';
import { asOneFile, part } from './sound';
import { chapterAt, type Audiobook, type Clip } from './types';

/** Seconds kept of what was just heard. */
export const LAST = 30;

/** What Claude is told of words nobody typed. */
export const HEARD = '(Written down from the audiobook by the app, so a name or a word may be wrong.)';

/** "Fashion, 2:10:05 into the audiobook". */
export function whereHeard({ chapter, from }: Pick<Clip, 'chapter' | 'from'>): string {
  return `${chapter ? `${chapter}, ` : ''}${clock(from)} into the audiobook`;
}

/** The last 30 seconds before a moment, still without words. A clip is cut from one sound: the one with more of them. */
export function clipAt(book: Audiobook, at: number): Clip {
  let start = 0;
  let [from, to] = [0, 0];
  for (const { seconds } of book.tracks) {
    const [first, last] = [Math.max(start, at - LAST), Math.min(start + seconds, at)];
    if (last - first >= to - from) [from, to] = [first, last];
    start += seconds;
  }
  return { id: crypto.randomUUID(), from, to, chapter: chapterAt(book.chapters, from)?.title ?? '', text: '', thought: '' };
}

/** A clip's sound, cut out of the book's as it is. */
export async function cut(book: Audiobook, { from, to }: Clip): Promise<Blob> {
  let start = 0;
  let track = 0;
  while (track < book.tracks.length - 1 && from >= start + book.tracks[track].seconds) start += book.tracks[track++].seconds;
  const file = await sounds.get(book.tracks[track]?.id ?? '');
  const sound = file && (file.type === 'audio/mpeg' ? await readMp3(file) : await readMp4(file));
  if (!sound || sound === 'locked') throw new Error("The sound couldn't be taken out of this file.");
  const piece = part(sound, from - start, to - start);
  if (!piece.mp3) return asOneFile([piece]);
  // MP3 needs no index around it, and every browser plays it so.
  let done = 0;
  const frames = piece.runs.map(({ at, count }) => file.slice(at, at + piece.sizes.subarray(done, (done += count)).reduce((n, size) => n + size, 0)));
  return new Blob(frames, { type: 'audio/mpeg' });
}

/** The body of the note Claude files. */
export function clipNote({ text, thought }: Pick<Clip, 'text' | 'thought'>): string {
  return passageNote({ text, thought: [text && HEARD, thought.trim()].filter(Boolean).join('\n\n') });
}

export async function saveClip(slug: string, clip: Clip, sound: Blob | undefined): Promise<Audiobook | undefined> {
  if (sound) await sounds.put(clip.id, sound);
  return audiobooks.change(slug, (book) => ({ ...book, clips: [...book.clips.filter((c) => c.id !== clip.id), clip] }));
}

export function removeClip(slug: string, id: string): Promise<Audiobook | undefined> {
  return audiobooks.change(slug, (book) => ({ ...book, clips: book.clips.filter((c) => c.id !== id) }), [id]);
}

/** Removes an audiobook's sound from this phone. The place and the passages, with their own sound, stay. */
export async function removeSound(slug: string): Promise<Audiobook | undefined> {
  const book = await audiobooks.get(slug);
  return audiobooks.change(slug, (kept) => ({ ...kept, tracks: [], bytes: 0 }), book?.tracks.map((t) => t.id));
}
