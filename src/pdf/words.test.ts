import { describe, expect, it } from 'vitest';
import { hasWords, readPdf, wordsOf, type Block, type Mark, type PdfPage, type Piece } from './words';

// Pages laid out by hand: each letter is half as wide as it is tall.
const at = (text: string, x: number, y: number, size = 10, look: Partial<Piece> = {}): Piece => ({ text, x, y, width: text.length * size * 0.5, size, ...look });
const page = (pieces: Piece[], more: Partial<PdfPage> = {}): PdfPage => ({ width: 400, height: 600, pieces, pictures: [], drawn: true, ...more });
/** Lines one under the other. Two spaces at the start indent one. */
const lines = (text: string[], x = 50, y = 100, step = 14) => text.map((line, i) => at(line.trimStart(), x + (line.startsWith('  ') ? 15 : 0), y + i * step));

const FULL = 'the lamp was lit early and the street stayed quiet so she'; // As wide as a column gets.
const blocks = (pages: PdfPage[], marks: Mark[] = []) => readPdf(pages, marks).parts!.flat();
const texts = (all: Block[], kind = 'text') => all.filter((b) => b.kind === kind).map(wordsOf);
const filler = (n: number) => lines([`  ${FULL.slice(0, 54)}`, FULL, FULL, `read on ${n}.`], 50, 300);

describe('whether a PDF has words', () => {
  it('tells words from pictures of pages', () => {
    expect(hasWords([page(filler(1)), page(filler(2))])).toBe(true);
    expect(hasWords([page([]), page([]), page([at('Scanned by a library', 50, 50)])])).toBe(false);
    expect(readPdf([page([])], []).parts).toBeNull();
  });

  it("doesn't take letters that say nothing for words", () => {
    const lost = [...FULL].map((c) => (c === ' ' ? ' ' : String.fromCodePoint(0xe000 + c.charCodeAt(0)))).join('');
    expect(hasWords([page(lines([lost, lost, lost]))])).toBe(false);
  });

  it('allows for pages of pictures among the words', () => {
    expect(hasWords([page([]), page(filler(1)), page([])])).toBe(true);
  });
});

describe('paragraphs', () => {
  it('joins lines, and starts a paragraph where one is indented', () => {
    const all = blocks([page(lines([FULL, 'read on.', '  Then she stopped and looked at the lamp in the wide', FULL, 'and left.']))]);
    expect(texts(all)).toEqual([`${FULL} read on.`, `Then she stopped and looked at the lamp in the wide ${FULL} and left.`]);
  });

  it('starts one after a line that ends early, or a wider gap', () => {
    const all = blocks([page([...lines([FULL, FULL, 'It ended here.', FULL, FULL]), ...lines([FULL, FULL], 50, 190)])]);
    expect(texts(all).map((t) => t.length)).toEqual([FULL.length * 2 + 16, FULL.length * 2 + 1, FULL.length * 2 + 1]);
  });

  it('mends words divided between lines, and leaves the hyphens that belong', () => {
    const said = ['She sat at the window with a well-known book and a lamp', 'and the light fell on the street beyond the narrow win-', 'dow, where he kept the pace of a man who had been well-', 'known there, and very much a part of the half-', 'light.'];
    expect(texts(blocks([page(lines(said))]))[0]).toContain('narrow window, where he kept the pace of a man who had been well-known there, and very much a part of the halflight.');
  });

  it('goes on over the page, and marks where the page turned', () => {
    const [first] = blocks([page(lines([FULL, FULL])), page(lines([FULL, 'read on.']))]);
    expect(wordsOf(first)).toBe(`${FULL} ${FULL} ${FULL} read on.`);
    expect(first.runs.filter((r) => 'page' in r)).toEqual([{ page: 1 }, { page: 2 }]);
  });

  it('reads one column, then the next', () => {
    const short = 'the lamp was lit early and';
    const all = blocks([page([...lines(['  First, she lit the lamp', short, short]), ...lines([short, 'was out.', '  Then he left the house', short], 220)])]);
    expect(texts(all)).toEqual([`First, she lit the lamp ${short} ${short} ${short} was out.`, `Then he left the house ${short}`]);
  });

  it('keeps each source in a list of them whole, though all but its first line are indented', () => {
    const source = (n: number) => [`Author${n}, A. (190${n}). ${FULL.slice(0, 40)}`, `  ${FULL.slice(0, 52)}`, '  Lamp Press.'];
    const all = blocks([page(lines([...source(1), ...source(2), ...source(3)]))]);
    expect(texts(all)).toHaveLength(3);
    expect(texts(all)[1]).toMatch(/^Author2.*Lamp Press\.$/);
  });

  it('keeps the lines of a table or a printed list of contents apart', () => {
    expect(texts(blocks([page([...lines(['The First Lamp . . . . . . . . . . . . 1', 'The Second Lamp . . . . . . . . . . . 9']), ...filler(1)])]))[0]).toBe('The First Lamp … 1');
  });

  it('puts a large first letter back on its word', () => {
    const all = blocks([page([at('T', 50, 114, 30), ...lines([FULL.slice(0, 50).replace(/^the/, 'he'), FULL.slice(0, 50)], 68, 100), ...lines([FULL, FULL, 'the end.'], 50, 128)])]);
    expect(texts(all)).toHaveLength(1);
    expect(texts(all)[0]).toMatch(/^The lamp was lit/);
  });

  it('keeps bold and italic words, and the space between pieces', () => {
    const [first] = blocks([page([at('She read', 50, 100), at('Middlemarch', 95, 100, 10, { italic: true }), at('twice, by the light of the lamp.', 155, 100), ...filler(1)])]);
    expect(first.runs).toEqual([{ page: 1 }, { text: 'She read' }, { text: ' Middlemarch', italic: true }, { text: ' twice, by the light of the lamp.' }]);
  });
});

describe('what is on every page', () => {
  const book = (n: number) => [1, 2, 3, 4, 5, 6].map((i) => page([at(i % 2 ? 'THE LAMPS' : `Chapter ${n}`, 150, 40, 8), ...filler(i), at(String(i + 9), 195, 570, 8)]));

  it('leaves out running titles and page numbers', () => {
    const all = texts(blocks(book(1)));
    expect(all).toHaveLength(6);
    expect(all.join(' ')).not.toMatch(/LAMPS|Chapter|\b1\d\b/);
  });

  it('leaves out one seen only once, at the height of the others', () => {
    const pages = book(1);
    pages[2] = page([at('A VERY SHORT CHAPTER', 150, 40, 8), ...filler(3), at('xii', 195, 570, 8)]);
    expect(texts(blocks(pages)).join(' ')).not.toMatch(/SHORT|xii/);
  });

  it('keeps words that come back at different heights', () => {
    const pages = [1, 2, 3].map((i) => page([...filler(i), at('She laughed.', 50, 60 + i * 9)]));
    expect(texts(blocks(pages)).filter((t) => t === 'She laughed.')).toHaveLength(3);
  });
});

describe('notes', () => {
  it('sets a note at the foot apart, after the paragraph it interrupts', () => {
    const all = blocks([
      page([at('She lit the lamp', 50, 100), at('1', 130, 96, 6), at('and the street stayed quiet so she was', 135, 100), ...lines([FULL, FULL], 50, 114), at('1. A note at the foot of the', 50, 500, 8), at('page.', 50, 510, 8), at('2 And another.', 50, 520, 8)]),
      page(lines(['out for good.', '  Then.'])),
    ]);
    expect(all.map((b) => b.kind)).toEqual(['text', 'note', 'note', 'text']);
    expect(all[0].runs).toContainEqual({ text: '1', raised: true });
    expect(wordsOf(all[0])).toMatch(/^She lit the lamp and .* out for good\.$/);
    expect(texts(all, 'note')).toEqual(['1. A note at the foot of the page.', '2 And another.']);
  });
});

describe('chapters', () => {
  const chapter = (n: number, name: string) => page([at(`Chapter ${n}`, 150, 80), at(name, 120, 110, 18), ...filler(n)]);
  const pages = [chapter(1, 'The First Lamp'), chapter(2, 'The Second Lamp'), chapter(3, 'The Third Lamp')];

  it('finds them by their headings when the PDF has no contents', () => {
    const { toc, parts } = readPdf(pages, []);
    expect(toc.map((e) => [e.label, e.page])).toEqual([['Chapter 1: The First Lamp', 1], ['Chapter 2: The Second Lamp', 2], ['Chapter 3: The Third Lamp', 3]]);
    expect(parts).toHaveLength(3);
    expect(toc.every((e) => parts![e.part][e.at].kind === 'heading')).toBe(true);
  });

  it("uses the PDF's own contents, each at its own heading", () => {
    const marks: Mark[] = [{ label: 'One', page: 1, y: 70, under: [{ label: 'Inside', page: 2, y: 290, under: [] }] }, { label: 'Three', page: 3, under: [] }];
    const { toc, parts } = readPdf(pages, marks);
    expect(toc.map((e) => e.label)).toEqual(['One', 'Three']);
    const inside = toc[0].under[0];
    expect(parts![inside.part][inside.at].kind).toBe('text');
    expect(parts).toHaveLength(2);
  });

  it('but not one that only holds addresses', () => {
    expect(readPdf(pages, [1, 2, 3].map((n) => ({ label: `file:///C:/book-${n}.htm`, page: n, under: [] }))).toc[0].label).toBe('Chapter 1: The First Lamp');
  });
});

describe('pictures', () => {
  const pictures = (all: Block[]) => all.flatMap((b) => (b.kind === 'picture' ? [b.box] : []));

  it('shows a picture where it stands, its strips as one', () => {
    const strips = [0, 1, 2].map((i) => ({ x: 100, y: 130 + i * 40, width: 200, height: 40 }));
    const all = blocks([page([...lines(['It stood there.']), ...filler(1)], { pictures: strips })]);
    expect(all.map((b) => b.kind)).toEqual(['text', 'picture', 'text']);
    expect(pictures(all)).toEqual([{ x: 100, y: 130, width: 200, height: 120 }]);
  });

  it('leaves out rules, a logo on every page and the paper itself', () => {
    const logo = { x: 180, y: 540, width: 40, height: 40 };
    const pages = [1, 2, 3, 4, 5].map((i) => page(filler(i), { pictures: [logo, { x: 50, y: 60, width: 300, height: 1 }, { x: 0, y: 0, width: 400, height: 600 }] }));
    expect(pictures(blocks(pages))).toEqual([]);
  });

  it('shows a page without words whole, unless it is blank', () => {
    const all = blocks([page(filler(1)), page([], { drawn: false }), page([]), page(filler(2))]);
    expect(pictures(all)).toEqual([{ x: 0, y: 0, width: 400, height: 600 }]);
    expect(all.flatMap((b) => b.runs.flatMap((r) => ('page' in r ? [r.page] : [])))).toEqual([1, 2, 3, 4]);
  });
});
