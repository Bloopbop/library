import { ago, refOf } from './format';
import { unslug } from './slug';
import { app, type Waiting } from './state.svelte';
import type { Action, Book, FeedEntry } from './types';
import type { Standing } from './vault';

/** Where a feed candidate stands beyond the feed: reading, read, on the list or passed. */
export function settled(entry: FeedEntry): Standing | undefined {
  return app.index?.find(entry).find((s) => s.kind !== 'feed' && s.kind !== 'on-hand');
}

/** Candidates not yet screened: no verdict waiting, not held, not on a shelf. */
export function freshFeed(): FeedEntry[] {
  return (app.vault?.feed ?? []).filter((e) => e.status !== 'hold' && !settled(e) && app.waitingFor(e).length === 0);
}

export interface ReadyView {
  slug: string;
  title: string;
  author: string;
  note: string;
  standing?: Standing;
}

/** The library page's "Ready now" picks, with titles from their pages or catalog rows. */
export function readyNow(): ReadyView[] {
  return (app.vault?.library.ready ?? [])
    .map((item) => {
      const standing = app.index?.resolve(item.slug);
      const named = standing?.kind === 'on-hand' ? standing.row : standing && 'book' in standing ? standing.book : null;
      return {
        slug: item.slug,
        title: named?.title ?? capitalise(unslug(item.slug)),
        author: named?.author ?? '',
        note: item.note,
        standing,
      };
    })
    .filter((r) => r.standing?.kind !== 'read' && r.standing?.kind !== 'reading');
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const STANDING_LABELS: Record<Standing['kind'], string> = {
  reading: 'Reading now',
  read: 'Read',
  'to-read': 'On your list',
  dismissed: 'Passed',
  feed: 'In the feed',
  'on-hand': 'On hand',
};

/** A finish or stop is on its way: the book is leaving the desk. */
export function closing(notes: Waiting[]): boolean {
  return notes.some((w) => w.note.action === 'finish' || w.note.action === 'abandon');
}

/** The to-read shelf, newest first. */
export function newestToRead(): Book[] {
  return (app.vault?.books ?? []).filter((b) => b.shelf === 'to-read').sort((a, b) => b.dateAdded.localeCompare(a.dateAdded) || a.title.localeCompare(b.title));
}

/** The read shelf, most recently read first; reads with no date (or only a year) after dated ones. */
export function newestRead(): Book[] {
  const key = (b: Book) => (/^\d{4}-\d{2}/.test(b.dateRead) ? b.dateRead : /^\d{4}$/.test(b.dateRead) ? `${b.dateRead}-00` : '');
  return (app.vault?.books ?? []).filter((b) => b.shelf === 'read').sort((a, b) => key(b).localeCompare(key(a)) || a.title.localeCompare(b.title));
}

/** Notes for books not yet on a shelf, such as a scanned book wanted or read before: shown as ghosts until Claude files them. */
export function ghosts(actions: Action[], shelves: Standing['kind'][]): Waiting[] {
  return app.waiting.filter((w) => actions.includes(w.note.action) && !(app.index?.find(w.note).some((s) => shelves.includes(s.kind)) ?? false));
}

/** The line under the screen title: sync state and notes waiting. */
export function syncLine(now = Date.now()): string {
  const waiting = app.waiting.length;
  const notes = waiting ? ` · ${waiting} ${waiting === 1 ? 'note' : 'notes'} waiting` : '';
  if (app.syncing) return `Syncing…${notes}`;
  if (!app.online) return `Offline, showing what was saved${notes}`;
  return `${app.vault?.syncedAt ? `Synced ${ago(app.vault.syncedAt, now)}` : 'Not synced yet'}${notes}`;
}

/** The rating a waiting rate note gives a book, until Claude files it. */
export function pendingRating(book: Book): number | null {
  const notes = app.waitingFor(refOf(book)).filter((w) => w.note.action === 'rate' && w.note.rating != null);
  return notes.length ? notes[notes.length - 1].note.rating! : null;
}

/** Read books with no rating yet (not unfinished ones, nor any with a rating on its way), most recently read first. */
export function unrated(): Book[] {
  return newestRead().filter((b) => !b.dnf && b.rating == null && pendingRating(b) == null);
}
