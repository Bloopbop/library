/** A book to listen to, from files the reader added on this phone. */
export interface Audiobook {
  slug: string;
  /** What its files call it. */
  name: string;
  /** Its sound, in order: one piece, unless its files couldn't be joined. None once it's been removed. */
  tracks: Track[];
  chapters: Chapter[];
  seconds: number;
  bytes: number;
  /** Where the reader is, in seconds. */
  at: number;
  speed?: number;
  clips: Clip[];
}

export interface Track {
  /** Its name among the sounds kept on the phone. */
  id: string;
  seconds: number;
}

export interface Chapter {
  title: string;
  /** Where it starts, in seconds from the start of the book. */
  at: number;
}

/** A moment kept from an audiobook: its sound, the words in it, and what the reader thought. */
export interface Clip {
  /** Also the name of its sound. */
  id: string;
  /** Where it is in the book, in seconds. */
  from: number;
  to: number;
  chapter: string;
  text: string;
  thought: string;
}

/** The chapter at this moment, if the book has any. */
export function chapterAt(chapters: Chapter[], seconds: number): Chapter | undefined {
  return chapters.findLast((c) => c.at <= seconds + 0.05) ?? chapters[0];
}
