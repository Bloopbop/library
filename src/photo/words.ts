import { spot, type Line } from './lines';

// From lines of print, as PP-OCR reads them, to a page's words in the order they're read.

/** Every character the model knows, in its order, from the list that comes with it. */
export function characters(yml: string): string[] {
  const list = yml.slice(yml.indexOf('character_dict:')).split('\n').slice(1);
  return [...list.filter((line) => /^\s*- /.test(line)).map((line) => unquoted(line.replace(/^\s*- /, '').replace(/\r$/, ''))), ' '];
}

/** A YAML string as it's meant: '''' is an apostrophe, and "\U0001F6B2" a bicycle. */
function unquoted(said: string): string {
  if (/^'.+'$/.test(said)) return said.slice(1, -1).replace(/''/g, "'");
  if (/^".+"$/.test(said)) return said.slice(1, -1).replace(/\\(?:U(.{8})|u(.{4})|x(.{2})|(.))/g, (_, a, b, c, other) => other ?? String.fromCodePoint(parseInt(a ?? b ?? c, 16)));
  return said;
}

/** It knows dozens of languages. These books are in English with the odd foreign word, so the rest would only be mistakes. */
const LIKELY = /^[\p{Script=Latin}0-9 !-/:-@[-`{-~‘’“”«»–—…£€°§½¼¾•·©]$/u;

/** The numbers of the characters to choose from. Nought means nothing: it comes first in the answers and isn't in the list. */
export function likely(known: string[]): number[] {
  return [0, ...known.flatMap((c, i) => (LIKELY.test(c.normalize('NFC')) ? [i + 1] : []))];
}

/** A line of print, read. */
export interface Read {
  text: string;
  /** How sure the model was of its characters, from 0 to 1. */
  sure: number;
}

/** What a line says, from how sure the model is of each character at each step along it. */
export function said(answers: Float32Array, steps: number, known: string[], choose: number[]): Read {
  const size = answers.length / steps;
  let text = '';
  let last = 0;
  let total = 0;
  let count = 0;
  for (let step = 0; step < steps; step++) {
    const at = step * size;
    let best = 0;
    for (const c of choose) if (answers[at + c] > answers[at + best]) best = c;
    // The same character over and over is one, unless there was nothing between.
    if (best && best !== last) {
      text += known[best - 1];
      total += answers[at + best];
      count++;
    }
    last = best;
  }
  return { text: text.replace(/\s+/g, ' ').trim(), sure: count ? total / count : 0 };
}

interface Row {
  text: string;
  line: Line;
  /** Its height at the middle of its column: pages lean, so where a line starts won't do. */
  y: number;
  left: number;
  right: number;
}

const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / all.length;
const middle = (all: number[]) => all.slice().sort((a, b) => a - b)[all.length >> 1] ?? 0;

/** The page's words in the order they're read, a blank line between paragraphs. Two facing pages follow one another. */
export function asPage(found: { line: Line; text: string }[]): string {
  const rows = found.filter((f) => f.text).map(({ line, text }): Row => ({ line, text, y: 0, left: spot(line, line.from)[0], right: spot(line, line.to)[0] }));
  return columnsOf(rows)
    .flatMap(paragraphsOf)
    .map((lines) => lines.reduce(join))
    .join('\n\n');
}

/** Two lines as one, with a word divided between them put together. */
function join(before: string, next: string): string {
  return /\p{L}[-‐]$/u.test(before) && /^\p{Ll}/u.test(next) ? before.slice(0, -1) + next : `${before} ${next}`;
}

/** Lines that lie over one another make a column, or a page of an open book. Short ones go to the nearest. */
function columnsOf(rows: Row[]): Row[][] {
  const wide = Math.max(0, ...rows.map((r) => r.right - r.left));
  const isLong = (r: Row) => r.right - r.left > wide / 2;
  const columns: { left: number; right: number; rows: Row[] }[] = [];
  for (const row of rows.filter(isLong)) {
    const over = columns.find((c) => Math.min(c.right, row.right) - Math.max(c.left, row.left) > (row.right - row.left) / 3);
    if (over) Object.assign(over, { left: Math.min(over.left, row.left), right: Math.max(over.right, row.right), rows: [...over.rows, row] });
    else columns.push({ left: row.left, right: row.right, rows: [row] });
  }
  for (const row of rows.filter((r) => !isLong(r))) {
    const centre = (row.left + row.right) / 2;
    const away = (c: (typeof columns)[number]) => Math.max(c.left - centre, centre - c.right);
    columns.reduce((best, c) => (away(c) < away(best) ? c : best)).rows.push(row);
  }
  return columns.sort((a, b) => a.left - b.left).map((c) => c.rows);
}

/** A column's paragraphs, each as its lines. */
function paragraphsOf(column: Row[]): string[][] {
  const centre = (Math.min(...column.map((r) => r.left)) + Math.max(...column.map((r) => r.right))) / 2;
  const tall = middle(column.map((r) => r.line.tall));
  for (const row of column) row.y = heightAt(row.line, centre);
  const lines: Row[][] = [];
  for (const row of column.sort((a, b) => a.y - b.y)) {
    const last = lines.at(-1);
    const beside = last?.every((r) => r.right <= row.left + tall / 2 || r.left >= row.right - tall / 2);
    if (last && beside && row.y - mean(last.map((r) => r.y)) < tall * 0.4) last.push(row);
    else lines.push([row]);
  }
  const y = lines.map((line) => mean(line.map((r) => r.y)));
  const starts = lines.map((line) => Math.min(...line.map((r) => r.left)));
  const ends = lines.map((line) => Math.max(...line.map((r) => r.right)));
  const text = lines.map((line) => line.sort((a, b) => a.left - b.left).map((r) => r.text).join(' '));
  const left = edge(starts, y, tall, 1);
  const right = edge(ends, y, tall, -1);
  const gap = middle(y.slice(1).map((at, i) => at - y[i]));
  const apart = (i: number) => y[i] - y[i - 1] > gap * 1.45;

  const paragraphs: string[][] = [];
  const last = lines.length - 1;
  lines.forEach((_, i) => {
    // A page's number, and the heading at the top of every page, aren't part of what it says.
    if ((i === 0 || i === last) && /^\W*(\d{1,4}|[ivxlc]{1,7})\W*$/.test(text[i])) return;
    if (i === 0 && last > 1 && apart(1) && /^\d+ \D+$|^\D+ \d+$/.test(text[i])) return;
    const indented = starts[i] - left(y[i]) > tall * 0.55;
    const ended = i > 0 && right(y[i - 1]) - ends[i - 1] > tall * 3 && /[.!?:”’"')\]]$/.test(text[i - 1]);
    if (!paragraphs.length || indented || ended || apart(i)) paragraphs.push([text[i]]);
    else paragraphs.at(-1)!.push(text[i]);
  });
  return paragraphs;
}

/** How high a line is where it crosses the middle of its column, or would if it went on as it ends. */
function heightAt(line: Line, centre: number): number {
  const [start, end] = [spot(line, line.from), spot(line, line.to)];
  const share = (centre - start[0]) / (end[0] - start[0] || 1);
  if (share > 0 && share < 1) return spot(line, line.from + share * (line.to - line.from))[1];
  const [x, y] = share <= 0 ? start : end;
  return y + ((centre - x) * line.way[1]) / (line.way[0] || 1);
}

/** Where a column's edge is at each height: a straight line, leaning as the page does, past the lines that stop short of it. */
function edge(at: number[], y: number[], tall: number, inward: 1 | -1): (y: number) => number {
  let kept = at.map((_, i) => i);
  for (;;) {
    const [my, mx] = [mean(kept.map((i) => y[i])), mean(kept.map((i) => at[i]))];
    const spread = kept.reduce((sum, i) => sum + (y[i] - my) ** 2, 0);
    const slope = spread ? kept.reduce((sum, i) => sum + (y[i] - my) * (at[i] - mx), 0) / spread : 0;
    const line = (height: number) => mx + slope * (height - my);
    const next = kept.filter((i) => (at[i] - line(y[i])) * inward < tall * 0.35);
    if (next.length === kept.length || next.length < 3) return line;
    kept = next;
  }
}
