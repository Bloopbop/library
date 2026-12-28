import type { EpubBook } from 'foliate-js/epub.js';
import { divide, said } from './text';

/** Something for the narrator to say, and where in the book it is written. */
export interface Line {
  text: string;
  /** Seconds of quiet after it. */
  pause: number;
  /** The part of the book it's in, and its place among that part's lines. */
  section: number;
  at: number;
  /** How far into its part it starts, from 0 to 1. */
  part: number;
  /** The words, in a copy of the page that is never shown. */
  range: Range;
}

/** Where lines come from: the whole book, or a sample. */
export interface Script {
  after(line: Line): Promise<Line | undefined>;
}

const PAUSE = { phrase: 0.15, sentence: 0.35, paragraph: 0.7, heading: 1 };
const BLOCKS = 'address,article,aside,blockquote,body,caption,dd,details,div,dl,dt,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,header,hr,li,main,ol,p,pre,section,summary,table,td,th,tr,ul';
/** Printed page numbers, the numbers of notes, notes themselves and lists of pages aren't part of what is read. */
const NOT_READ =
  'script, style, template, nav, svg, math, audio, video, rt, rp, [hidden], [aria-hidden="true"], [role="doc-pagebreak"], [role="doc-noteref"], [role="doc-footnote"], [role="doc-endnotes"], [role="doc-toc"], [role="doc-index"]';
const NOT_READ_TYPES = new Set(['pagebreak', 'noteref', 'footnote', 'footnotes', 'endnotes', 'rearnotes', 'toc', 'index', 'landmarks', 'page-list']);
const EPUB = 'http://www.idpf.org/2007/ops';

function isRead(el: Element): boolean {
  if (el.matches(NOT_READ)) return false;
  if (el.getAttributeNS(EPUB, 'type')?.split(/\s+/).some((type) => NOT_READ_TYPES.has(type))) return false;
  // A note's number, in a book that doesn't say so: 1, [12] or * raised, or as a link.
  return !(el.matches('sup, a[href]') && /^\s*[[(]?(?:\d{1,3}|[*†‡§]{1,3})[\])]?\s*$/.test(el.textContent ?? ''));
}

/** Every line on a page of the book, in order. */
export function linesOf(doc: Document, section: number): Line[] {
  const lines: Line[] = [];
  let nodes: { node: Text; from: number }[] = [];
  let text = '';
  let heading = false;

  const place = (offset: number, end: boolean): [Text, number] => {
    // A line that ends where a node does ends in that node, not at the start of the next.
    const { node, from } = nodes.findLast((n) => (end ? n.from < offset : n.from <= offset))!;
    return [node, offset - from];
  };
  const finish = () => {
    for (const { from, to, ends } of text.trim() ? divide(text) : []) {
      const range = doc.createRange();
      range.setStart(...place(from, false));
      range.setEnd(...place(to, true));
      lines.push({ text: said(text.slice(from, to)), pause: PAUSE[ends === 'paragraph' && heading ? 'heading' : ends], section, at: lines.length, part: 0, range });
    }
    nodes = [];
    text = '';
  };
  const walk = (el: Element) => {
    const block = el.matches(BLOCKS);
    if (block) finish();
    if (el.matches('h1,h2,h3,h4,h5,h6')) heading = true;
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) {
        nodes.push({ node: child as Text, from: text.length });
        text += (child as Text).data;
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if ((child as Element).localName === 'br') text += ' ';
        else if (isRead(child as Element)) walk(child as Element);
      }
    }
    if (block) {
      finish();
      heading = false;
    }
  };
  if (doc.body) walk(doc.body);

  const total = lines.reduce((sum, line) => sum + line.text.length, 0);
  let sofar = 0;
  for (const line of lines) {
    line.part = sofar / total;
    sofar += line.text.length;
  }
  return lines;
}

/** A book as the narrator reads it: a line at a time, one part of the book after another. */
export class BookScript implements Script {
  private kept = new Map<number, Promise<Line[]>>();

  constructor(private book: Pick<EpubBook, 'sections'>) {}

  /** The first line that isn't over by the start of `range`, which finds its place in a page. */
  async from(section: number, range?: (doc: Document) => Range | undefined): Promise<Line | undefined> {
    const lines = await this.lines(section);
    const start = lines.length ? range?.(lines[0].range.startContainer.ownerDocument!) : undefined;
    if (!start) return lines[0] ?? this.first(section + 1);
    // Less than two words left is a line that has been read.
    const next = lines.find((line) => line.range.compareBoundaryPoints(Range.START_TO_START, start) >= 0 || unread(line.range, start) > 12);
    return next ?? this.first(section + 1);
  }

  async after({ section, at }: Line): Promise<Line | undefined> {
    return (await this.lines(section))[at + 1] ?? this.first(section + 1);
  }

  /** The first line from this part of the book on. */
  private async first(section: number): Promise<Line | undefined> {
    for (let i = section; i < this.book.sections.length; i += 1) {
      if (this.book.sections[i].linear === 'no') continue;
      const [line] = await this.lines(i);
      if (line) return line;
    }
    return undefined;
  }

  private lines(section: number): Promise<Line[]> {
    let lines = this.kept.get(section);
    if (!lines) {
      lines = this.book.sections[section].createDocument().then((doc) => linesOf(doc, section));
      this.kept.set(section, lines);
      // The part being heard, the next, and one to go back to.
      for (const old of this.kept.keys()) if (Math.abs(old - section) > 2) this.kept.delete(old);
    }
    return lines;
  }
}

/** How many characters of a line come after the start of `from`. */
function unread(line: Range, from: Range): number {
  if (line.compareBoundaryPoints(Range.START_TO_END, from) <= 0) return 0; // The line ends first.
  const rest = line.cloneRange();
  rest.setStart(from.startContainer, from.startOffset);
  return rest.toString().trim().length;
}

/** The words from part way through a line: where the voice has about got to. */
export function pointIn(line: Range, fraction: number): Range {
  const point = line.cloneRange();
  let left = Math.floor(line.toString().length * Math.min(fraction, 0.99));
  const walker = line.startContainer.ownerDocument!.createTreeWalker(line.commonAncestorContainer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_CDATA_SECTION);
  for (let node: Node | null = walker.currentNode.nodeType === Node.ELEMENT_NODE ? walker.nextNode() : walker.currentNode; node; node = walker.nextNode()) {
    if (!line.intersectsNode(node)) continue;
    const from = node === line.startContainer ? line.startOffset : 0;
    const to = node === line.endContainer ? line.endOffset : (node as Text).length;
    if (left < to - from) {
      point.setStart(node, from + left);
      return point;
    }
    left -= to - from;
  }
  return point;
}

/** A few lines of its own, to hear a narrator before a book is open. */
export function sampleScript(texts: string[]): { first: Line; script: Script } {
  const lines = texts.map((text, at): Line => ({ text, at, pause: at < texts.length - 1 ? PAUSE.sentence : 0.1, section: 0, part: 0, range: undefined as never }));
  return { first: lines[0], script: { after: async ({ at }) => lines[at + 1] } };
}
