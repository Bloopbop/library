import { passageNote, percent, tidy, whereIn } from './passages';

// What Libby exports of a loan: Reading Journey, Actions, Export Reading Data, JSON.

export interface LibbyMark {
  /** When it was made, in milliseconds. */
  at: number;
  chapter: string;
  fraction: number;
  text: string;
  thought: string;
}

export interface LibbyExport {
  title: string;
  author: string;
  isbn?: string;
  /** How far the reader got, from 0 to 1, if Libby says. */
  fraction?: number;
  /** In the order of the book. An audiobook's have a place and a thought, but no words. */
  marks: LibbyMark[];
}

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields => (value && typeof value === 'object' ? (value as Fields) : {});
const list = (value: unknown): Fields[] => (Array.isArray(value) ? value.map(fields) : []);
const words = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const amount = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** Reads an export, or gives null for anything else. */
export function parseLibby(source: string): LibbyExport | null {
  let data: Fields;
  try {
    data = fields(JSON.parse(source.replace(/^\ufeff/, '')));
  } catch {
    return null;
  }
  const journey = fields(data.readingJourney);
  const title = words(fields(journey.title).text);
  if (!title) return null;
  const mark = (m: Fields): LibbyMark => ({
    at: amount(m.timestamp) ?? 0,
    chapter: words(m.chapter),
    fraction: Math.min(1, Math.max(0, amount(m.percent) ?? 0)),
    text: typeof m.quote === 'string' ? tidy(m.quote) : '',
    thought: typeof m.note === 'string' ? m.note.trim() : '',
  });
  // A bookmark with nothing written only says where a page was left.
  const marks = [...list(data.highlights).map(mark), ...list(data.bookmarks).map(mark).filter((m) => m.thought)];
  return {
    title,
    author: words(journey.author),
    ...(words(journey.isbn) ? { isbn: words(journey.isbn) } : {}),
    ...(amount(journey.percent) != null ? { fraction: amount(journey.percent) } : {}),
    marks: marks.sort((a, b) => a.fraction - b.fraction || a.at - b.at),
  };
}

/** The marks made since the last ones sent. */
export function newSince(marks: LibbyMark[], sent = 0): LibbyMark[] {
  return marks.filter((m) => m.at > sent);
}

/** The marks as one text: where each is, its words as a quotation, then the thought. */
export function marksText(marks: LibbyMark[]): string {
  return marks.map((m) => [`${whereIn(m)}:`, passageNote(m)].filter(Boolean).join('\n\n')).join('\n\n');
}

/** One note for them all, so that Claude has one thing to file. */
export function libbyNote({ fraction }: LibbyExport, marks: LibbyMark[]): { body: string; progress?: string } {
  return { body: `(Highlights from Libby, ${marks.length} in all.)\n\n${marksText(marks)}`, ...(fraction ? { progress: `${percent(fraction)} in` } : {}) };
}
