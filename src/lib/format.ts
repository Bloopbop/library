import { today } from './notes';
import type { BookRef, Dismissal } from './types';
import { unslug } from './slug';

export function refOf(book: { title: string; author: string; slug?: string }): BookRef {
  return { title: book.title, author: book.author, slug: book.slug };
}

/** Whole days from an ISO date to today, or null. */
export function daysSince(date: string, now = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [y, m, d] = date.split('-').map(Number);
  const [ty, tm, td] = today(now).split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86_400_000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-24" as "Nov 24" this year, "Nov 24, 2025" otherwise. A bare year ("2017") stays as it is. */
export function shortDate(date: string, now = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(date)) return date;
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}${y === now.getFullYear() ? '' : `, ${y}`}`;
}

/** "2026-08" as "August", for grouping by month. */
export function monthName(date: string, now = new Date()): string {
  const m = /^(\d{4})-(\d{2})/.exec(date);
  if (!m) return 'Undated';
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const name = names[Number(m[2]) - 1] ?? 'Undated';
  return Number(m[1]) === now.getFullYear() ? name : `${name} ${m[1]}`;
}

/** A rating as the app writes it: 8.5 as "8½", 8 as "8". */
export function half(rating: number | null | undefined): string {
  if (rating == null) return '';
  const whole = Math.floor(rating);
  return rating - whole >= 0.5 ? `${whole}½` : String(whole);
}

/** "3 min ago", "2 h ago", or a date. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!t) return 'never';
  const minutes = Math.round((now - t) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return shortDate(new Date(t).toISOString().slice(0, 10));
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

/**
 * A passed book's slug, for when the vault names it nowhere else: "the-great-gatsby-f-scott-fitzgerald"
 * as "The Great Gatsby F Scott Fitzgerald". The slug can't say where the title ends and the author begins.
 */
export function dismissalTitle(d: Dismissal): string {
  return unslug(d.slug)
    .split(' ')
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The first letter as a capital, for free text from a page: "experimental" → "Experimental". */
export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A file's size: "2.1 MB", or "1.4 GB". */
export function megabytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  return `${Math.max(0.1, bytes / 1_000_000).toFixed(1)} MB`;
}

/** A time in a recording: "2:10:05", or "4:09". */
export function clock(seconds: number): string {
  const all = Math.max(0, Math.floor(seconds));
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60].map((n) => String(n).padStart(2, '0'));
  return (Number(h) ? `${h}:${m}:${s}` : `${m}:${s}`).replace(/^0/, '');
}

/** How long something lasts: "9 h 40 min", "25 min", or "40 s". */
export function lasting(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  return [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
}
