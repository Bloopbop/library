// Finding words in a line of a book, for selecting them by touch.

const LETTER = /[\p{L}\p{M}\p{N}'’-]/u;
const OPENING = /[“"‘'(]+$/;
/** The end of a sentence, or a comma inside quotation marks, with the marks that close it. */
const CLOSING = /^(?:[.!?…]+|,(?=["”’]))["”’)]*/;

/** The word at a place in some text: where it starts and ends, which are the same if there's none. */
export function wordAt(text: string, at: number): [number, number] {
  let from = at;
  let to = at;
  while (from > 0 && LETTER.test(text[from - 1])) from--;
  while (to < text.length && LETTER.test(text[to])) to++;
  return [from, to];
}

/** How many marks belong with the words that start after `before`, and with those that end where `after` begins. */
export function marksAround(before: string, after: string): [number, number] {
  return [OPENING.exec(before)?.[0].length ?? 0, CLOSING.exec(after)?.[0].length ?? 0];
}
