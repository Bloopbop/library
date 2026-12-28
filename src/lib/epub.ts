// Opens an EPUB with foliate-js. Loaded only with the reader, to keep the rest of the app small.
//
// A book is a small web site made by someone else, and its pages share this
// app's address, where the GitHub token is kept. So nothing in a book may run
// or reach the network. Three things see to that: the frame it is shown in
// can't run scripts (vite.config.ts takes foliate-js's permission away), the
// app's own content security policy covers it, and each page gets the
// stricter policy below.

import { EPUB, type EpubBook } from 'foliate-js/epub.js';
import { BlobReader, BlobWriter, configure, TextWriter, ZipReader } from 'foliate-js/vendor/zip.js';
import { isLocked } from './epubs';

const PAGE_POLICY = "default-src 'none'; img-src blob: data:; style-src blob: 'unsafe-inline'; font-src blob: data:";
const PAGE_TYPES = ['application/xhtml+xml', 'text/html'];

export async function openEpub(file: Blob): Promise<EpubBook> {
  configure({ useWebWorkers: false });
  const entries = new Map((await new ZipReader(new BlobReader(file)).getEntries()).map((e) => [e.filename, e]));
  const loadText = async (name: string) => (await entries.get(name)?.getData(new TextWriter())) ?? null;
  const loadBlob = async (name: string, type?: string) => (await entries.get(name)?.getData(new BlobWriter(type))) ?? null;

  if (isLocked((await loadText('META-INF/encryption.xml')) ?? '')) {
    throw new Error('This EPUB is locked by the shop or library it came from, so Library can\'t open it.');
  }
  const book = await new EPUB({ loadText, loadBlob, getSize: (name: string) => entries.get(name)?.uncompressedSize ?? 0 }).init();
  book.transformTarget?.addEventListener('data', (event) => {
    const { detail } = event as CustomEvent<{ data: unknown; type: string }>;
    if (PAGE_TYPES.includes(detail.type)) detail.data = Promise.resolve(detail.data).then((page) => (typeof page === 'string' ? confine(page, detail.type) : page));
  });
  // The narrator reads from a copy of each page, which must match the page shown for its places to fit.
  for (const section of book.sections) {
    const create = section.createDocument;
    section.createDocument = async () => {
      let doc = await create();
      // As foliate-js does for the page shown, when it isn't proper XHTML.
      if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString((await loadText(section.id)) ?? '', 'text/html');
      return takeOut(doc);
    };
  }
  return book;
}

/**
 * What could run or send the frame elsewhere, and what makes Chrome connect to
 * another site even though the policy then refuses to load it: frames, and
 * links that only announce a site.
 */
const TAKEN_OUT = 'script, base, meta[http-equiv], iframe, object, embed, link:not([rel~="stylesheet" i])';

function confine(page: string, type: string): string {
  return new XMLSerializer().serializeToString(takeOut(new DOMParser().parseFromString(page, type as DOMParserSupportedType)));
}

/** Takes those out of a page, and puts the page policy first in its head. */
function takeOut(doc: Document): Document {
  for (const el of doc.querySelectorAll(TAKEN_OUT)) el.remove();
  const make = (name: string) => doc.createElementNS('http://www.w3.org/1999/xhtml', name);
  let head = doc.querySelector('head');
  if (!head) {
    head = make('head') as HTMLHeadElement;
    doc.documentElement.prepend(head);
  }
  const policy = make('meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute('content', PAGE_POLICY);
  head.prepend(policy);
  return doc;
}
