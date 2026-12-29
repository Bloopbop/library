/** Words marked in a book, with where they are and what the reader thought. */
export interface Passage extends Place {
  text: string;
  thought: string;
}

export interface Place {
  /** An EPUB CFI: a standard address for a spot in the book. */
  cfi: string;
  chapter: string;
  /** How far into the book, from 0 to 1. */
  fraction: number;
}

export function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** "In Fashion, 12% in". */
export function whereIn({ chapter, fraction }: Pick<Place, 'chapter' | 'fraction'>): string {
  return `${chapter ? `${chapter}, ` : ''}${percent(fraction)} in`;
}

/** A selection's words: one blank line between paragraphs, without the page's line breaks or soft hyphens. */
export function tidy(selected: string): string {
  return selected
    .replace(/\u00ad/g, '')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

function quote(text: string): string {
  if (!text) return '';
  return text
    .split('\n')
    .map((line) => `> ${line}`.trimEnd())
    .join('\n');
}

/** The body of the note Claude files: the words as a quotation, then the reader's thought. */
export function passageNote({ text, thought }: Pick<Passage, 'text' | 'thought'>): string {
  return [quote(text), thought.trim()].filter(Boolean).join('\n\n');
}

/** What "Copy for Claude" puts on the clipboard. Someone still reading asks not to be told what comes next. */
export function forClaude(passage: Pick<Passage, 'text' | 'thought'> & { where: string }, book: { title: string; author: string; finished: boolean }): string {
  const by = book.author ? ` by ${book.author}` : '';
  return [
    `From ${book.title}${by}${passage.where ? ` (${passage.where})` : ''}:`,
    quote(passage.text),
    passage.thought.trim(),
    book.finished ? '' : "I'm still reading it. Please don't give away anything beyond this point.",
  ]
    .filter(Boolean)
    .join('\n\n');
}
