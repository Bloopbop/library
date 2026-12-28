/** Where a book with a page in the vault sits. */
export type Shelf = 'reading' | 'to-read' | 'read';

export interface LogEntry {
  date: string;
  marker: string;
}

/** A page in wiki/currently-reading/, wiki/to-be-read/ or wiki/shelved/. */
export interface Book {
  slug: string;
  path: string;
  shelf: Shelf;
  title: string;
  author: string;
  year: string;
  pages: number | null;
  rating: number | null;
  dnf: boolean;
  dateAdded: string;
  dateStarted: string;
  dateRead: string;
  coverUrl: string;
  spineColor: string;
  tags: string[];
  /** To-be-read and reading pages: a free-text genre, such as "Literary SF". */
  genre: string;
  logline: string;
  recommendedBy: string;
  matchReason: string;
  /** Shelved pages: the reader's own words, from "**Response.**". */
  response: string;
  /** Shelved pages: who should read it and when, one line. */
  recommendation: string;
  /** Shelved pages: neighbours on the shelf, from similar_books ("[[slug]] (why)"). */
  similar: { slug: string; why: string }[];
  /** Reading pages: the latest Discussion Log heading. */
  lastLog: LogEntry | null;
  logCount: number;
}

/** A candidate in feed/latest.md. */
export interface FeedEntry {
  title: string;
  author: string;
  year: string;
  slug: string;
  source: string;
  pitch: string;
  tags: string[];
  status: string;
  /** A marker after the heading's year, such as "contrarian" from "*(contrarian)*". */
  marker: string;
  /** Lines beyond the standard fields, such as a contrarian pick's reason. */
  extra: string[];
}

/** A row of dismissed.csv. */
export interface Dismissal {
  slug: string;
  date: string;
  reason: string;
}

export const ACTIONS = ['watch', 'pass', 'hold', 'start', 'note', 'finish', 'abandon', 'add', 'read', 'rate'] as const;
export type Action = (typeof ACTIONS)[number];

/** One action taken in the app, written to the vault's inbox/ as a note for Claude. */
export interface AppNote {
  action: Action;
  title: string;
  author: string;
  slug: string;
  isbn?: string;
  rating?: number;
  reason?: string;
  outcome?: 'dnf' | 'delete';
  progress?: string;
  sent: string;
  body: string;
}

/** A note in the vault's inbox/, not yet filed by Claude. */
export interface InboxFile {
  path: string;
  sha: string;
  note: AppNote | null;
}

export interface Vault {
  branch: string;
  treeSha: string;
  syncedAt: string;
  books: Book[];
  feed: FeedEntry[];
  dismissed: Dismissal[];
  inbox: InboxFile[];
  bookFiles: BookFile[];
  /** Files that couldn't be read, with the reason. */
  problems: string[];
}

/** An EPUB or a PDF in the vault's raw/ folder. Listed at each sync, fetched only when the reader opens it. */
export interface BookFile {
  path: string;
  sha: string;
  size: number;
}

/** Title and author, and the slug when known: enough to find a book in the vault. */
export interface BookRef {
  title: string;
  author: string;
  slug?: string;
  isbn?: string;
}
