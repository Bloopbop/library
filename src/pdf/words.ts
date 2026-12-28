// A PDF says where each group of letters goes on the paper, and nothing about
// lines, paragraphs or chapters. This works those out from the letters' sizes and
// places, as a reader's eye does, so that a book can be shown to fit any
// screen and be read aloud without a page number in the middle of a sentence.
//
// Places kept in a book count its paragraphs. Changing what comes out of here moves
// them, so raise LOOKED when it does: each PDF is then looked through again.

export const LOOKED = 1;

/** Letters as the PDF places them. Everything is in points from the top left of the page, and `y` is the line the letters stand on. */
export interface Piece {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  bold?: boolean;
  italic?: boolean;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the worker finds on a page. */
export interface PdfPage {
  width: number;
  height: number;
  pieces: Piece[];
  pictures: Box[];
  /** Whether anything is drawn on it at all. */
  drawn: boolean;
}

/** An entry of the PDF's own contents. */
export interface Mark {
  label: string;
  /** Counted from 1. */
  page: number;
  y?: number;
  under: Mark[];
}

export interface Words {
  text: string;
  bold?: boolean;
  italic?: boolean;
  /** Above the line: a note's number. */
  raised?: boolean;
}

/** Part of a paragraph: words, or where a new page of the PDF begins in it. */
export type Run = Words | { page: number };

/** `y` is where it starts on its page. Notes are those at the foot of a page. */
export type Block =
  | { kind: 'text' | 'note'; page: number; y: number; runs: Run[] }
  | { kind: 'heading'; page: number; y: number; level: 1 | 2 | 3; runs: Run[] }
  | { kind: 'picture'; page: number; y: number; box: Box; runs: Run[] };

export interface TocEntry {
  label: string;
  page: number;
  /** Where that is in the words: which part, and which block of it. */
  part: number;
  at: number;
  under: TocEntry[];
}

/** All the reader needs of a PDF, kept with its copy. */
export interface PdfText {
  looked: number;
  language: string;
  /** The size of each page, in points. */
  pages: { width: number; height: number }[];
  /** The book's words, a chapter or so in each part. None if its pages are only pictures. */
  parts: Block[][] | null;
  toc: TocEntry[];
}

interface Line {
  page: number;
  x0: number;
  x1: number;
  y: number;
  size: number;
  runs: Words[];
  text: string;
  bold: boolean;
  /** Has a wide gap or a row of dots in it, as a table and a list of contents do. */
  gapped: boolean;
}

/** The lines of a page, and the ends of the column that each is in. */
interface Column {
  lines: Line[];
  left: number;
  right: number;
  /** Paragraphs that start at the left and go on indented, as in a list of sources. */
  hanging: boolean;
}

const letters = (text: string) => (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
const most = (counts: Map<number, number>) => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
const half = (n: number) => Math.round(n * 2) / 2;
const count = <K>(counts: Map<K, number>, key: K, by = 1) => counts.set(key, (counts.get(key) ?? 0) + by);
const median = (numbers: number[]) => [...numbers].sort((a, b) => a - b)[numbers.length >> 1];

/** Whether a PDF holds words, rather than pictures of pages or letters that say nothing. */
export function hasWords(pages: PdfPage[]): boolean {
  const used = pages.filter((p) => p.drawn || p.pieces.length);
  const all = used.map((p) => p.pieces.map((piece) => piece.text).join(''));
  const worded = all.filter((text) => letters(text) >= 40);
  if (!worded.length || worded.length < used.length * 0.3) return false;
  // Some PDFs draw the right shapes without saying which letters they are.
  const text = worded.join('').replace(/\s/g, '');
  // eslint-disable-next-line no-control-regex
  const lost = (text.match(/[\p{Co}\p{Cn}\ufffd\u0000-\u001f\u007f-\u009f]/gu) ?? []).length;
  return lost / text.length < 0.05 && letters(text) / text.length > 0.6;
}

// --- Lines -------------------------------------------------------------------------

function linesOf(pieces: Piece[], page: number): Line[] {
  const lines: Line[] = [];
  let line: (Line & { sizes: Map<number, number> }) | undefined;
  for (const { text: raw, x, y, width, size, bold, italic } of pieces) {
    if (!raw) continue;
    const text = raw.normalize('NFKC').replace(/\s+/g, ' ');
    const blank = !text.trim();
    let raised = false;
    if (line) {
      const near = x >= line.x1 - 0.7 * Math.max(size, line.size);
      const up = line.y - y;
      const level = Math.abs(up) <= 0.2 * Math.max(size, line.size);
      const large = /^["“'‘]?\p{Lu}$/u.test(line.text) && line.size > 1.7 * size; // A chapter's first letter, two lines tall.
      raised = !blank && !large && size < 0.85 * line.size && up > 0.15 * line.size && up < 0.8 * line.size;
      const lowered = size < 0.85 * line.size && up < 0 && -up < 0.4 * line.size;
      // The line so far was a raised number, and the words it stands before start here.
      const after = !blank && line.size < 0.85 * size && -up > 0.1 * size && -up < 0.8 * size && line.text.trim().length <= 4;
      if (after && near) {
        for (const run of line.runs) run.raised = true;
        line.sizes.clear();
        line.y = y;
      } else if (!near || !(level || raised || lowered)) line = undefined;
    }
    if (!line) {
      if (blank) continue;
      line = { page, x0: x, x1: x, y, size, runs: [], text: '', bold: false, gapped: false, sizes: new Map() };
      lines.push(line);
    }
    const gap = x - line.x1;
    const apart = line.text !== '' && !/\s$/.test(line.text) && !/^\s/.test(text) && gap > 0.15 * line.size;
    if (gap > 2.5 * line.size) line.gapped = true;
    const added = apart ? ` ${text}` : text;
    const last = line.runs.at(-1);
    if (last && !!last.bold === !!bold && !!last.italic === !!italic && !!last.raised === raised) last.text += added;
    else line.runs.push({ text: added, ...(bold && { bold }), ...(italic && { italic }), ...(raised && { raised }) });
    line.text += added;
    if (blank) continue;
    line.x1 = Math.max(line.x1, x + width);
    if (!raised) count(line.sizes, half(size), text.trim().length);
    line.size = most(line.sizes) ?? size;
  }
  for (const l of lines) {
    l.text = l.text.trim();
    l.bold = l.runs.every((r) => r.bold || !r.text.trim());
    // The dots that lead to a page number say nothing.
    if (/(?:[.·…]\s*){4,}/.test(l.text)) {
      l.gapped = true;
      for (const run of l.runs) run.text = run.text.replace(/(?:\s*[.·…]){4,}\s*/g, ' … ');
    }
    delete (l as Partial<typeof l & { sizes: unknown }>).sizes;
  }
  return lines.filter((l) => l.text);
}

/** A large first letter, two or three lines tall, goes back on its word. */
function returnLargeLetters(lines: Line[], body: number, known: Set<string>): Line[] {
  return lines.filter((line, i) => {
    if (line.size < 1.7 * body || !/^["“'‘]?\p{Lu}$/u.test(line.text)) return true;
    const near = (l?: Line) => !!l && l.page === line.page && l.size < 0.7 * line.size && l.y <= line.y + 0.2 * body && l.y > line.y - 1.2 * line.size && l.x0 > line.x0;
    const next = [lines[i + 1], lines[i - 1]].find(near);
    if (!next) return true;
    const word = /^[\p{L}’']+/u.exec(next.text)?.[0] ?? '';
    const alone = /[AIO]$/.test(line.text) && !known.has((line.text + word).toLowerCase()) && known.has(word.toLowerCase());
    next.text = line.text + (alone ? ' ' : '') + next.text;
    next.runs[0].text = line.text + (alone ? ' ' : '') + next.runs[0].text.trimStart();
    return false;
  });
}

// --- What isn't part of the book: the title at the top of every page, and page numbers ---

const NUMBERS = /\d+|\b[ivxlc]+\b/gi;

/** "Chapter 1", "Chapter 2": at one height on many pages too, but each only once. */
function areChapters(group: Line[], body: number): boolean {
  const once = new Set(group.map((l) => l.text)).size === group.length;
  return once && group.every((l) => l.size > 1.3 * body || (/^\p{L}+\s/u.test(l.text) && NUMBER.test(l.text)));
}

function withoutRunningHeads(pages: PdfPage[], lines: Line[][], body: number): Line[][] {
  type Edge = { line: Line; page: number; at: 'top' | 'foot' };
  const edges: Edge[] = lines.flatMap((all, page) => {
    const { height } = pages[page];
    const sorted = [...all].sort((a, b) => a.y - b.y);
    const top = sorted.filter((l) => l.y < height * 0.16).slice(0, 3);
    const foot = sorted.filter((l) => l.y > height * 0.84).slice(-3);
    return [...top.map((line) => ({ line, page, at: 'top' as const })), ...foot.map((line) => ({ line, page, at: 'foot' as const }))];
  });
  const groups = Map.groupBy(edges, ({ line, at }) => `${at} ${line.text.toLowerCase().replace(NUMBERS, '#').replace(/[\s\p{P}]+/gu, '')}`);
  const dropped = new Set<Line>();
  const zones: { at: 'top' | 'foot'; y: number; size: number }[] = [];
  const same = (a: number, b: number, height: number) => Math.abs(a - b) < height * 0.012;
  for (const group of groups.values()) {
    const { height } = pages[group[0].page];
    const y = median(group.map((e) => e.line.y));
    const level = group.filter((e) => same(e.line.y, y, height));
    if (new Set(level.map((e) => e.page)).size < 3 || areChapters(level.map((e) => e.line), body)) continue;
    for (const { line } of level) dropped.add(line);
    if (level.length >= lines.length * 0.15) zones.push({ at: group[0].at, y, size: median(level.map((e) => e.line.size)) });
  }
  // The title of a short chapter is at the top of only a page or two, but at the same height as the others.
  for (const { line, page, at } of edges) {
    if (zones.some((z) => z.at === at && same(line.y, z.y, pages[page].height) && Math.abs(z.size - line.size) < 0.6)) dropped.add(line);
  }
  return lines.map((all) => all.filter((l) => !dropped.has(l)));
}

// --- Columns -----------------------------------------------------------------------

function columnsOf(lines: Line[], body: number): Column[] {
  const columns: Line[][] = [];
  for (const line of lines) {
    const column = columns.at(-1);
    const last = column?.at(-1);
    // Text that jumps back up the page has gone on to the next column.
    if (!column || !last || line.y < last.y - 1.5 * body) columns.push([line]);
    else column.push(line);
  }
  return columns.map((all) => {
    const main = all.filter((l) => Math.abs(l.size - body) < 0.1 * body && !l.gapped);
    const from = main.length >= 2 ? main : all;
    const starts = from.map((l) => l.x0).sort((a, b) => a - b);
    const left = starts.find((x, i) => starts[i + 1] - x < 0.3 * body) ?? starts[0];
    // Where lines usually end: a stray long one doesn't count.
    const right = from.map((l) => l.x1).sort((a, b) => b - a)[Math.floor(from.length / 10)];
    // Paragraphs that hang: a line at the left that is full, then lines indented under it.
    let full = 0;
    let short = 0;
    let under = 0;
    from.forEach((l, i) => {
      const next = from[i + 1];
      if (!next || next.x0 - left < 0.8 * body || next.x0 - left > 5 * body) return;
      if (l.x0 - left > 0.8 * body) under += roomFor(next, l, right) ? 0 : 1;
      else if (roomFor(next, l, right)) short += 1;
      else full += 1;
    });
    return { lines: all, left, right, hanging: full >= 2 && full > 3 * short && under > 0 };
  });
}

/** Whether a line's first word would have fitted at the end of the line before, so that it starts afresh by choice. */
function roomFor(line: Line, before: Line, right: number): boolean {
  const word = /^\S+/.exec(line.text)?.[0] ?? '';
  const wide = ((line.x1 - line.x0) * word.length) / line.text.length;
  return before.x1 + 0.6 * before.size + wide < right;
}

// --- Paragraphs ----------------------------------------------------------------------

const CHAPTER = /^(?:(?:chapter|part|book|section|act|volume|appendix|letter)\s+(?:[\divxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\p{L}+teen|twenty|thirty|the)\b.*|prologue|epilogue|introduction|preface|foreword|afterword|contents|notes|bibliography|index|acknowledge?ments|conclusion|interlude)\W*$/iu;
/** A chapter's number on a line of its own. */
const NUMBER = /^(?:(?:chapter|part|book)\s+)?(?:\d{1,3}|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\p{L}+teen|(?:twenty|thirty|forty)(?:[- ]\p{L}+)?)\W*$/iu;
const ENDED = /[.!?…:]["”'’)\]]*$/;
const LISTED = /^(?:[•●▪■◦‣–—*-]\s|\(?(?:\d{1,3}|[a-z])[.)]\s)/;
const NOTE = /^\s*[[(]?(?:\d{1,3}|[*†‡§]{1,3})[\]).]?(?=\s|\p{L}|["“'‘])/u;

interface Shape {
  body: number;
  /** From one line of a paragraph to the next. */
  step: number;
}

function headingLevel(line: Line, before: Line | undefined, after: Line | undefined, { body, step }: Shape): 0 | 1 | 2 | 3 {
  if (line.gapped || letters(line.text) < 1 || line.text.length > 160) return 0;
  if (line.size >= 1.5 * body) return 1;
  const above = before ? line.y - before.y : Infinity;
  const below = after ? after.y - line.y : Infinity;
  const apart = (above > 1.3 * step || above < 0) && (below > 1.15 * step || below < 0);
  if (apart && line.text.length < 60 && CHAPTER.test(line.text)) return 1;
  if (line.size >= 1.15 * body) return 2;
  if (line.size < 0.95 * body || line.text.length > 90 || !apart || !/\p{L}{2}/u.test(line.text) || /[.,;:]$/.test(line.text)) return 0;
  return line.bold || !/\p{Ll}/u.test(line.text) ? 3 : 0;
}

/** A paragraph being put together: its last line, that line's column, and whether it hangs: starts at the left and goes on indented. */
interface Open {
  block: Block;
  last: Line;
  column: Column;
  hangs: boolean;
}

/** How far a line is from the left of its column. */
const inset = (line: Line, column: Column) => line.x0 - column.left;

/** Whether a line starts a new paragraph, after the one before it. */
function starts({ last: a, column: from, hangs }: Open, b: Line, to: Column, { body, step }: Shape): boolean {
  if (a.gapped || b.gapped || Math.abs(a.size - b.size) > 0.08 * Math.max(a.size, b.size)) return true;
  if (/^[•●▪■◦‣]/.test(b.text)) return true;
  const same = from === to;
  if (same && b.y - a.y > 1.35 * step * Math.max(1, a.size / body)) return true;
  // Each line against its own column: the two may be on facing pages.
  const [ina, inb] = [inset(a, from), inset(b, to)];
  if (hangs && inb < 0.8 * body) return true;
  if (inb - ina > 0.8 * body) return !LISTED.test(a.text) && !(to.hanging && !roomFor(b, a, from.right));
  // Set in from both sides, as a long quotation is.
  const set = same && ina > 1.8 * body && Math.abs(ina - inb) < 0.3 * body;
  const right = set ? Math.max(...from.lines.filter((l) => Math.abs(l.x0 - a.x0) < 0.3 * body).map((l) => l.x1)) : from.right;
  if (!roomFor(b, a, right)) return false;
  // On a page of uneven lines, one can fall a little short without ending anything.
  return ENDED.test(a.text) || LISTED.test(b.text) || !/^\p{Ll}/u.test(b.text) || a.x1 < from.left + 0.6 * (from.right - from.left);
}

/** Adds a line to a paragraph, mending a word divided between two lines. */
function join(runs: Run[], line: Line, known: Set<string>): void {
  const added = line.runs.map((r) => ({ ...r }));
  added[0].text = added[0].text.trimStart();
  const last = runs.findLast((r): r is Words => 'text' in r);
  if (last) {
    last.text = last.text.trimEnd();
    const [, start] = /([\p{L}’']+)[-‐\u00ad]$/u.exec(last.text) ?? [];
    const [end] = /^[\p{L}’']+/u.exec(added[0].text) ?? [];
    if (start && end && /^\p{Ll}/u.test(end)) {
      const whole = `${start}${end}`.toLowerCase();
      const hyphened = `${start}-${end}`.toLowerCase();
      if (!known.has(hyphened) || known.has(whole)) last.text = last.text.slice(0, -1);
    } else if (!/[-‐—–]$/.test(last.text) && last.text) last.text += ' ';
  }
  runs.push(...added);
}

/** Every word written whole somewhere in the book, to tell "well-known" from "win-dow". */
function wordsKnown(lines: Line[][]): Set<string> {
  const known = new Set<string>();
  for (const line of lines.flat()) {
    const words = line.text.toLowerCase().replaceAll('‐', '-').match(/[\p{L}’']+(?:-[\p{L}’']+)*-?/gu) ?? [];
    words.forEach((word, i) => {
      if (word.endsWith('-') || (i === 0 && /^\p{Ll}/u.test(line.text))) return;
      known.add(word);
    });
  }
  return known;
}

/** The pictures worth showing: not a rule, a logo on every page or the paper behind the words. */
function picturesOf(pages: PdfPage[]): Box[][] {
  const key = (b: Box) => [b.x, b.y, b.width, b.height].map(Math.round).join();
  const seen = new Map<string, number>();
  for (const { pictures } of pages) for (const k of new Set(pictures.map(key))) count(seen, k);
  return pages.map(({ width, height, pictures, pieces, drawn }) => {
    if (letters(pieces.map((p) => p.text).join('')) < 3) return drawn ? [{ x: 0, y: 0, width, height }] : [];
    const boxes: Box[] = [];
    for (const box of pictures) {
      if (seen.get(key(box))! > Math.max(3, pages.length * 0.2)) continue;
      // Some PDFs cut a picture into strips.
      let whole = box;
      for (let i = boxes.length - 1; i >= 0; i -= 1) {
        const b = boxes[i];
        if (b.x > whole.x + whole.width + 2 || whole.x > b.x + b.width + 2 || b.y > whole.y + whole.height + 2 || whole.y > b.y + b.height + 2) continue;
        const [x, y] = [Math.min(b.x, whole.x), Math.min(b.y, whole.y)];
        whole = { x, y, width: Math.max(b.x + b.width, whole.x + whole.width) - x, height: Math.max(b.y + b.height, whole.y + whole.height) - y };
        boxes.splice(i, 1);
      }
      boxes.push(whole);
    }
    return boxes.filter((b) => Math.min(b.width, b.height) >= 24 && b.width * b.height >= 0.01 * width * height && b.width * b.height < 0.85 * width * height);
  });
}

function blocksOf(pages: PdfPage[]): { blocks: Block[]; body: number } {
  let lines = pages.map((p, i) => linesOf(p.pieces, i + 1));
  const sizes = new Map<number, number>();
  for (const l of lines.flat()) count(sizes, l.size, l.text.length);
  const body = most(sizes) ?? 10;
  lines = withoutRunningHeads(pages, lines, body);
  const known = wordsKnown(lines);
  lines = lines.map((all) => returnLargeLetters(all, body, known));
  const steps = new Map<number, number>();
  const main = (l?: Line) => !!l && Math.abs(l.size - body) < 0.1 * body;
  for (const all of lines) all.forEach((l, i) => main(l) && main(all[i + 1]) && all[i + 1].y - l.y > 0.8 * body && all[i + 1].y - l.y < 3 * body && count(steps, half(all[i + 1].y - l.y)));
  const shape: Shape = { body, step: most(steps) ?? 1.2 * body };
  const pictures = picturesOf(pages);

  const blocks: Block[] = [];
  let open: Open | undefined;
  /** What stands in the way of a paragraph waits until it ends: notes, pictures and the pages they start. */
  let waiting: Block[] = [];
  let turned = 0;
  const close = () => {
    if (open) blocks.push(open.block);
    open = undefined;
    blocks.push(...waiting);
    waiting = [];
  };
  const turns = (page: number): Run[] => {
    const runs: Run[] = [];
    while (turned < page) runs.push({ page: (turned += 1) });
    return runs;
  };

  pages.forEach((_, index) => {
    const page = index + 1;
    const all = lines[index];
    // Notes: smaller, at the foot of the page, the first with its number.
    const foot = all.findLastIndex((l) => l.size > 0.93 * body) + 1;
    const from = all.findIndex((l, i) => i >= foot && NOTE.test(l.text));
    const notes = from > 0 ? all.slice(from) : [];
    const columns = columnsOf(notes.length ? all.slice(0, from) : all, body);
    const images = [...pictures[index]].sort((a, b) => a.y - b.y);
    const show = (box: Box) => {
      const block: Block = { kind: 'picture', page, y: box.y, box, runs: [] };
      if (open) waiting.push(block);
      else blocks.push({ ...block, runs: turns(page) });
    };
    for (const column of columns) {
      column.lines.forEach((line, i) => {
        while (images.length && line.y > images[0].y + images[0].height / 2 && images[0].x < column.right && images[0].x + images[0].width > column.left) show(images.shift()!);
        const [before, after] = [column.lines[i - 1], column.lines[i + 1]];
        const level = headingLevel(line, before, after, shape);
        const goesOn =
          open &&
          (open.block.kind === 'heading'
            ? level > 0 && column === open.column && Math.abs(open.last.size - line.size) < 0.2 && line.y - open.last.y < 1.8 * line.size && !CHAPTER.test(line.text)
            : level === 0 && !starts(open, line, column, shape));
        if (!goesOn) {
          close();
          const start = { page, y: line.y - line.size, runs: [] as Run[] };
          const block: Block = level ? { kind: 'heading', level, ...start } : { kind: 'text', ...start };
          open = { block, last: line, column, hangs: false };
        }
        open!.block.runs.push(...turns(page));
        join(open!.block.runs, line, known);
        Object.assign(open!, { last: line, column, hangs: open!.hangs || inset(line, column) - inset(open!.last, open!.column) > 0.8 * body });
      });
    }
    images.forEach(show);
    for (const line of notes) {
      const last = waiting.at(-1);
      if (last?.kind === 'note' && last.page === page && !NOTE.test(line.text)) join(last.runs, line, known);
      else {
        const note: Block = { kind: 'note', page, y: line.y - line.size, runs: [] };
        join(note.runs, line, known);
        waiting.push(note);
      }
    }
    if (!open) close();
  });
  close();
  return { blocks: blocks.map(tidied), body };
}

/** One run for words that look alike, single spaces, and none at the ends. */
function tidied(block: Block): Block {
  const runs: Run[] = [];
  for (const run of block.runs) {
    const last = runs.at(-1);
    if ('page' in run) runs.push(run);
    else if (last && 'text' in last && !!last.bold === !!run.bold && !!last.italic === !!run.italic && !!last.raised === !!run.raised) last.text += run.text;
    else runs.push({ ...run });
  }
  const words = runs.filter((r): r is Words => 'text' in r);
  words.forEach((r, i) => {
    r.text = r.text.replace(/\s+/g, ' ');
    if (i === 0) r.text = r.text.trimStart();
    if (i === words.length - 1) r.text = r.text.trimEnd();
  });
  // A heading is bold as it is.
  if (block.kind === 'heading') for (const r of words) delete r.bold;
  return { ...block, runs: runs.filter((r) => 'page' in r || r.text) };
}

export function wordsOf(block: Block): string {
  return block.runs.map((r) => ('text' in r && !r.raised ? r.text : '')).join('').trim();
}

// --- Chapters --------------------------------------------------------------------------

interface Entry {
  label: string;
  page: number;
  /** Which block it starts at. */
  block: number;
  under: Entry[];
}

/** The PDF's own contents, if it has any worth the name. */
function fromMarks(marks: Mark[], blocks: Block[], body: number, depth = 0): Entry[] {
  return marks.flatMap(({ label, page, y = 0, under }) => {
    const block = blocks.findIndex((b) => b.page > page || (b.page === page && b.y + 1.5 * body >= y));
    const inside = depth < 2 ? fromMarks(under, blocks, body, depth + 1) : [];
    const name = label.replace(/\s+/g, ' ').trim();
    // Some are only the addresses the PDF was made from.
    const named = /\p{L}|\d/u.test(name) && !/^[a-z]+:\/\//i.test(name);
    return named && block >= 0 ? [{ label: name, page, block, under: inside }] : inside;
  });
}

function fromHeadings(blocks: Block[]): Entry[] {
  const headings: (Entry & { level: number })[] = [];
  blocks.forEach((b, i) => {
    if (b.kind !== 'heading' || b.level === 3) return;
    const label = wordsOf(b).slice(0, 120);
    const last = headings.at(-1);
    // "Chapter 1", and its name straight after.
    if (last && last.block === i - 1 && NUMBER.test(last.label)) last.label = `${last.label.replace(/\W+$/, '')}: ${label}`;
    else if (label) headings.push({ label, page: b.page, block: i, under: [], level: b.level });
  });
  const top = headings.filter((h) => h.level === 1).length > 2 ? 1 : 2;
  const entries: Entry[] = [];
  for (const { level, ...entry } of headings) {
    if (level <= top || !entries.length) entries.push(entry);
    else entries.at(-1)!.under.push(entry);
  }
  return entries;
}

const LONGEST = 120_000;

/** What a PDF holds, from what is on its pages and its own contents. */
export function readPdf(pages: PdfPage[], marks: Mark[], language = ''): PdfText {
  const sizes = pages.map(({ width, height }) => ({ width, height }));
  const pageToc = (all: Mark[], depth = 0): TocEntry[] => all.map(({ label, page, under }) => ({ label: label.trim(), page, part: 0, at: 0, under: depth < 2 ? pageToc(under, depth + 1) : [] }));
  if (!hasWords(pages)) return { looked: LOOKED, language, pages: sizes, parts: null, toc: pageToc(marks) };

  const { blocks, body } = blocksOf(pages);
  let entries = fromMarks(marks, blocks, body);
  if (new Set(entries.flatMap((e) => [e, ...e.under]).map((e) => e.page)).size < 2) entries = fromHeadings(blocks);

  // A part of its own for each chapter, and more for one that is very long.
  const cuts = new Set([0, ...entries.map((e) => e.block)]);
  let long = 0;
  blocks.forEach((b, i) => {
    if (cuts.has(i)) long = 0;
    if (long > LONGEST / 2 && b.kind === 'heading') cuts.add(i);
    else if (long > LONGEST && b.kind === 'text' && blocks[i - 1].kind !== 'heading') cuts.add(i);
    if (cuts.has(i)) long = 0;
    long += wordsOf(b).length;
  });
  const firsts = [...cuts].sort((a, b) => a - b);
  const parted = firsts.map((first, i) => blocks.slice(first, firsts[i + 1]));
  const placed = (all: Entry[]): TocEntry[] =>
    all.map(({ label, page, block, under }) => {
      const part = firsts.findLastIndex((first) => first <= block);
      return { label, page, part, at: block - firsts[part], under: placed(under) };
    });
  return { looked: LOOKED, language, pages: sizes, parts: parted, toc: placed(entries) };
}
