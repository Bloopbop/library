// The parts of foliate-js 1.0.1 the reader uses. It ships no types.

declare module 'foliate-js/epub.js' {
  export interface TocItem {
    label?: string;
    href?: string;
    subitems?: TocItem[] | null;
  }
  export interface EpubBook {
    toc?: TocItem[] | null;
    sections: unknown[];
    transformTarget?: EventTarget;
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
  export const Overlayer: { highlight: unknown };
}

declare module 'foliate-js/view.js' {
  import type { EpubBook, TocItem } from 'foliate-js/epub.js';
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
    renderer: HTMLElement & { setStyles?(styles: [string, string]): void };
    open(book: EpubBook): Promise<void>;
    close(): void;
    init(options: { lastLocation?: string }): Promise<void>;
    goTo(target: string): Promise<unknown>;
    goToFraction(fraction: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    getCFI(index: number, range: Range): string;
    getProgressOf(index: number, range: Range): { tocItem?: TocItem | null };
    addAnnotation(annotation: { value: string }): Promise<unknown>;
    deleteAnnotation(annotation: { value: string }): Promise<unknown>;
    deselect(): void;
  }
}
