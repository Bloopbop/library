// A PDF as a book for foliate-js, in either of two ways: its words, made to fit the
// screen like an EPUB's, or its pages as they were printed. No part of the PDF itself
// reaches these pages. They are written here, from the plain words and the pictures
// that the worker finds in it.

import type { EpubBook, Section, TocItem } from 'foliate-js/epub.js';
import { PAGE_POLICY } from '../lib/page-policy';
import type { Reply, Request } from './pdf-worker';
import { LOOKED, type Block, type Box, type PdfText, type TocEntry } from './words';

/** The worker, started when it's first needed and stopped when it hasn't been for a while: a PDF whose words are known and that has no pictures never needs it. */
class Pdf {
  private worker?: Worker;
  private answer?: { resolve(reply: Reply): void; reject(error: Error): void };
  private queue: Promise<unknown> = Promise.resolve();
  private idle = 0;
  private closed = false;

  constructor(private file: Blob) {}

  async read(progress: (part: number) => boolean): Promise<PdfText> {
    const reply = await this.ask({ read: true }, (part) => progress(part) || this.close());
    if (!('read' in reply)) throw new Error("The PDF couldn't be read.");
    return reply.read;
  }

  async draw(page: number, box: Box | undefined, width: number): Promise<Blob> {
    const reply = await this.ask({ draw: page, box, width });
    if (!('picture' in reply)) throw new Error("The page couldn't be drawn.");
    return reply.picture;
  }

  close(): void {
    this.closed = true;
    this.stop('Closed.');
  }

  private stop(why: string): void {
    clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker = undefined;
    this.answer?.reject(new Error(why));
  }

  /** One thing at a time, in the order asked. */
  private ask(request: Request, progress?: (part: number) => void): Promise<Reply> {
    const turn = this.queue.then(async () => {
      if (this.closed) throw new Error('Closed.');
      clearTimeout(this.idle);
      if (!this.worker) {
        this.worker = new Worker(new URL('./pdf-worker.ts', import.meta.url), { type: 'module' });
        try {
          await this.post({ open: this.file });
        } catch (error) {
          this.stop('Not opened.');
          throw error;
        }
      }
      try {
        return await this.post(request, progress);
      } finally {
        this.idle = window.setTimeout(() => this.stop('Idle.'), 30_000);
      }
    });
    this.queue = turn.catch(() => {});
    return turn;
  }

  private post(request: Request, progress?: (part: number) => void): Promise<Reply> {
    const worker = this.worker!;
    return new Promise((resolve, reject) => {
      this.answer = { resolve, reject };
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ('progress' in data) progress?.(data.progress);
        else if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = (event) => this.stop(event.message || "The PDF couldn't be opened. It may need more memory than is free.");
      worker.postMessage(request);
    });
  }
}

export interface PdfBook extends EpubBook {
  text: PdfText;
  /** Shown as its printed pages, not as words. */
  asPages: boolean;
  /** The pages of the PDF that a stretch of a page file starts and ends on, counted from 1. */
  pagesIn(range: Range): [first: number, last: number];
  /** Puts in the pictures at and near a page of the PDF, and lets go of those far from it. */
  showNear(doc: Document, page: number): Promise<void>;
}

interface Opening {
  /** What was found in it before, if it was: see KeptBook. */
  known?: PdfText;
  asPages?: boolean;
  /** Told how far the first look through it has come. Answers whether to go on. */
  progress(part: number): boolean;
}

export async function openPdf(file: Blob, { known, asPages, progress }: Opening): Promise<PdfBook> {
  const pdf = new Pdf(file);
  try {
    const text = known?.looked === LOOKED ? known : await pdf.read(progress);
    return makeBook(pdf, text, asPages || !text.parts);
  } catch (error) {
    pdf.close();
    throw error;
  }
}

/** Pages to a page file, when the pages are shown as printed. */
const TOGETHER = 20;
/** How many pages away a picture is drawn ahead, and let go. */
const NEAR = 2;
const FAR = 8;

function makeBook(pdf: Pdf, text: PdfText, asPages: boolean): PdfBook {
  const files = asPages
    ? Array.from({ length: Math.ceil(text.pages.length / TOGETHER) }, (_, i) => ({
        size: Math.min(TOGETHER, text.pages.length - i * TOGETHER),
        from: i * TOGETHER + 1,
        body: () => text.pages.slice(i * TOGETHER, (i + 1) * TOGETHER).map((_, n) => pageMarkup(text, i * TOGETHER + n + 1)).join('\n'),
      }))
    : text.parts!.map((blocks, i) => ({
        size: blocks.reduce((sum, b) => sum + b.runs.reduce((n, r) => n + ('text' in r ? r.text.length : 0), b.kind === 'picture' ? 300 : 0), 0) || 1,
        from: blocks[0].page,
        body: () => blocks.map((block, n) => markup(block, `b${i + 1}-${n + 1}`)).join('\n'),
      }));
  const write = (i: number) => WRAP(files[i].body(), files[i].from, text.language || 'en', asPages);

  const urls = new Map<number, string>();
  const drawn = new Set<string>();
  const sections = files.map(({ size }, i): Section & { size: number; load(): Promise<string>; unload(): void } => ({
    id: String(i + 1),
    size,
    linear: 'yes',
    async load() {
      const url = urls.get(i) ?? URL.createObjectURL(new Blob([write(i)], { type: 'application/xhtml+xml' }));
      urls.set(i, url);
      return url;
    },
    unload() {
      URL.revokeObjectURL(urls.get(i) ?? '');
      urls.delete(i);
    },
    async createDocument() {
      return new DOMParser().parseFromString(write(i), 'application/xhtml+xml');
    },
  }));

  const hrefOf = ({ page, part, at }: TocEntry) => (asPages ? `#page-${page}` : `#b${part + 1}-${at + 1}`);
  const items = (toc: TocEntry[]): TocItem[] => toc.map((entry) => ({ label: entry.label, href: hrefOf(entry), subitems: entry.under.length ? items(entry.under) : null }));

  /** Which page file an address is in, and the id of it there. */
  const find = (href: string): { index: number; id: string } | null => {
    const id = href.replace(/^#/, '');
    const [, block] = /^b(\d+)-\d+$/.exec(id) ?? [];
    if (block) return { index: Number(block) - 1, id };
    const page = Number(/^page-(\d+)$/.exec(id)?.[1]);
    if (!page) return null;
    if (asPages) return { index: Math.floor((page - 1) / TOGETHER), id };
    const index = text.parts!.findIndex((blocks) => blocks.some((b) => b.runs.some((r) => 'page' in r && r.page === page)));
    return index < 0 ? null : { index, id };
  };

  return {
    text,
    asPages,
    sections,
    toc: items(text.toc),
    resolveHref(href: string) {
      const found = find(href);
      return found && { index: found.index, anchor: (doc: Document) => doc.getElementById(found.id) };
    },
    splitTOCHref(href: string) {
      const found = find(href);
      return found ? [String(found.index + 1), found.id] : [];
    },
    getTOCFragment: (doc: Document, id: string) => doc.getElementById(id),
    pagesIn({ startContainer, startOffset, endContainer, endOffset }: Range) {
      const pageAt = (node: Node, offset: number) => {
        const at = (node.nodeType === Node.ELEMENT_NODE && node.childNodes[offset]) || node;
        // A chapter can start part-way down a page.
        let page = Number(node.ownerDocument!.body.dataset.from);
        for (const mark of node.ownerDocument!.querySelectorAll('[data-page]')) {
          // Up to the last page that begins before this place.
          if (mark !== at && !mark.contains(at) && !(mark.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
          page = Number(mark.getAttribute('data-page'));
        }
        return page;
      };
      return [pageAt(startContainer, startOffset), pageAt(endContainer, endOffset)];
    },
    async showNear(doc: Document, page: number) {
      const far = (img: Element) => Math.abs(Number(img.getAttribute('data-of')) - page);
      const all = [...doc.querySelectorAll<HTMLImageElement>('img[data-of]')].sort((a, b) => far(a) - far(b));
      for (const img of all) {
        const { src } = img;
        if (far(img) > FAR && drawn.delete(src)) {
          img.src = blank(img);
          URL.revokeObjectURL(src);
        }
        if (far(img) > NEAR || img.dataset.drawing || drawn.has(src)) continue;
        img.dataset.drawing = 'yes';
        const box = img.dataset.box?.split(' ').map(Number);
        // Sharp enough to look closer, on a page shown whole.
        const width = (img.getBoundingClientRect().width || 400) * devicePixelRatio * (asPages ? 1.5 : 1.2);
        void pdf
          .draw(Number(img.dataset.of), box && { x: box[0], y: box[1], width: box[2], height: box[3] }, Math.min(2400, width))
          .then((picture) => {
            if (!img.isConnected || !doc.defaultView) return;
            img.src = URL.createObjectURL(picture);
            drawn.add(img.src);
          })
          .catch(() => {}) // The page stays blank; the words around it don't.
          .finally(() => delete img.dataset.drawing);
      }
    },
    destroy() {
      pdf.close();
      for (const url of [...urls.values(), ...drawn]) URL.revokeObjectURL(url);
    },
  };
}

// --- Writing the page files ---------------------------------------------------------------

// Nothing here comes from the PDF but words and numbers. The words are escaped and the numbers
// made sure of, so that even a PDF that got the better of the worker couldn't write a page.
const escaped = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .toWellFormed()
    .replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function markup(block: Block, id: string): string {
  const page = Number(block.page);
  const inside = block.runs
    .map((run) => {
      if ('page' in run) return `<span id="page-${Number(run.page)}" data-page="${Number(run.page)}" role="doc-pagebreak"></span>`;
      let words = escaped(run.text);
      if (run.italic) words = `<i>${words}</i>`;
      if (run.bold) words = `<b>${words}</b>`;
      return run.raised ? `<sup>${words}</sup>` : words;
    })
    .join('');
  if (block.kind === 'picture') {
    const { x, y, width, height } = block.box;
    return `<figure id="${id}">${inside}${image(page, `Picture on page ${page}`, width, height, [x, y, width, height].map(Number).join(' '))}</figure>`;
  }
  const level = Number('level' in block && block.level);
  if (level) return `<h${level} id="${id}">${inside}</h${level}>`;
  return block.kind === 'note' ? `<aside id="${id}" role="doc-footnote">${inside}</aside>` : `<p id="${id}">${inside}</p>`;
}

function pageMarkup(text: PdfText, page: number): string {
  const { width, height } = text.pages[page - 1];
  // The hairline is for foliate-js to measure: it finds its place again by it when the iPad is turned.
  return `<section id="page-${page}" data-page="${page}"><i></i>${image(page, `Page ${page}`, width, height)}</section>`;
}

/** Holds a picture's place, at its size on paper, until it's drawn. */
function image(page: number, alt: string, width: number, height: number, box = ''): string {
  const [w, h] = [width, height].map((points) => Math.max(1, Math.round((points * 4) / 3)));
  return `<img data-of="${page}"${box && ` data-box="${box}"`} alt="${alt}" width="${w}" height="${h}" src="${empty(w, h)}"/>`;
}

/** Blank paper. */
const empty = (w: number, h: number) => `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'%3E%3Cpath fill='white' d='M0 0h${w}v${h}H0z'/%3E%3C/svg%3E`;
const blank = (img: HTMLImageElement) => empty(Number(img.getAttribute('width')), Number(img.getAttribute('height')));

const WORDS_STYLE = `
p { margin: 0; text-indent: 1.3em; }
h1 + p, h2 + p, h3 + p, figure + p { text-indent: 0; }
h1, h2, h3 { margin: 1.6em 0 0.8em; line-height: 1.25; text-align: center; break-after: avoid; }
h1 { font-size: 1.5em; } h2 { font-size: 1.25em; } h3 { font-size: 1em; }
sup { line-height: 0; }
aside { margin: 1em 0; padding-inline-start: 1em; border-inline-start: 1px solid; font-size: 0.85em; line-height: 1.45; }
figure { margin: 1em 0; text-align: center; }
img { height: auto; }`;
/** Nothing on a printed page can be selected, and a held finger shouldn't offer to save the picture. */
const PAGES_STYLE = `
section { break-inside: avoid; height: 100vh; }
i { display: block; height: 1px; margin-bottom: -1px; }
img { display: block; width: 100%; height: 100%; object-fit: contain; background: none; pointer-events: none; -webkit-user-select: none; user-select: none; }`;

const WRAP = (body: string, from: number, language: string, asPages: boolean) => `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="${escaped(language)}"><head><meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}"/><title></title><style>${asPages ? PAGES_STYLE : WORDS_STYLE}</style></head><body data-from="${Number(from)}">
${body}
</body></html>`;
