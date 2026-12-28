// The parts of foliate-js 1.0.1 the reader uses. It ships no types.

declare module 'foliate-js/epub.js' {
  export interface TocItem {
    label?: string;
    href?: string;
    subitems?: TocItem[] | null;
  }
  /** A page file of the book. Those not `linear` are looked up, not read through. */
  export interface Section {
    id: string;
    linear?: string | null;
    createDocument(): Promise<Document>;
    /** A link in this page file, as an address in the book. */
    resolveHref?(href: string): string | null;
  }
  export interface EpubBook {
    toc?: TocItem[] | null;
    sections: Section[];
    transformTarget?: EventTarget;
    isExternal?(href: string): boolean;
    /** Where an address in the book leads. */
    resolveHref?(href: string): { index: number; anchor(doc: Document): Element | null } | null;
    /** The same, for the contents: the section's id, and the id of an element in it. */
    splitTOCHref?(href: string): string[];
    getTOCFragment?(doc: Document, id: string): Element | null;
    destroy(): void;
  }
  export class EPUB {
    constructor(loader: {
      loadText(name: string): Promise<string | null>;
      loadBlob(name: string, type?: string): Promise<Blob | null>;
      getSize(name: string): number;
    });
    init(): Promise<EpubBook>;
  }
}

declare module 'foliate-js/vendor/zip.js' {
  export interface Entry {
    filename: string;
    uncompressedSize: number;
    getData<T>(writer: Writer<T>): Promise<T>;
  }
  interface Writer<T> {
    getData(): Promise<T>;
  }
  export function configure(options: { useWebWorkers: boolean }): void;
  export class BlobReader {
    constructor(blob: Blob);
  }
  export class ZipReader {
    constructor(reader: BlobReader);
    getEntries(): Promise<Entry[]>;
  }
  export class TextWriter implements Writer<string> {
    getData(): Promise<string>;
  }
  export class BlobWriter implements Writer<Blob> {
    constructor(type?: string);
    getData(): Promise<Blob>;
  }
}

declare module 'foliate-js/overlayer.js' {
  export class Overlayer {
    static highlight: unknown;
    static underline: unknown;
    add(key: string, range: Range, draw: unknown, options: { color: string }): void;
    remove(key: string): void;
    /** The mark at a point in the page, if there is one: its key and its words. */
    hitTest(point: { x: number; y: number }): [string, Range] | [];
  }
}

declare module 'foliate-js/view.js' {
  import type { EpubBook, TocItem } from 'foliate-js/epub.js';
  import type { Overlayer } from 'foliate-js/overlayer.js';
  export interface Location {
    cfi: string;
    fraction: number;
    tocItem?: TocItem | null;
    range?: Range;
  }
  export interface View extends HTMLElement {
    book: EpubBook;
    isFixedLayout: boolean;
    lastLocation?: Location | null;
    renderer: HTMLElement & {
      setStyles?(styles: [string, string]): void;
      getContents(): { index: number; doc: Document; overlayer?: Overlayer }[];
      goTo(target: { index: number; anchor?: (doc: Document) => Range }): Promise<void>;
      scrollToAnchor(anchor: Range): Promise<void>;
      /** Moves the pages under a finger, and settles on one when it lifts, by its speed in pixels a millisecond. Not in fixed layouts. */
      scrollBy?(dx: number, dy: number): void;
      snap?(vx: number, vy: number): void;
    };
    open(book: EpubBook): Promise<void>;
    close(): void;
    init(options: { lastLocation?: string | { fraction: number } }): Promise<void>;
    goTo(target: string): Promise<unknown>;
    goToFraction(fraction: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    getCFI(index: number, range: Range): string;
    resolveCFI(cfi: string): { index: number; anchor: (doc: Document) => Range };
    /** How far into the book each section starts, from 0 to 1, and the end. */
    getSectionFractions(): number[];
    getProgressOf(index: number, range: Range): { tocItem?: TocItem | null };
    addAnnotation(annotation: { value: string }): Promise<unknown>;
    deleteAnnotation(annotation: { value: string }): Promise<unknown>;
    deselect(): void;
  }
}
