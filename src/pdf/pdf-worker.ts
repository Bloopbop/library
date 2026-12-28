import '../lib/no-storage';
import './hush';
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import './unhush';
import { AnnotationMode, getDocument, OPS, Util, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PageViewport, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { readPdf, type Box, type Mark, type PdfPage, type PdfText, type Piece } from './words';

// Reads a PDF with Mozilla's pdf.js, the one in Firefox. A PDF is a stranger's file in a
// complicated format, so everything that touches it runs in here: no storage, no page,
// no network but this site (src/sw.js), no code from the PDF. Only plain words and
// finished pictures come out.

export type Request = { open: Blob } | { read: true } | { draw: number; box?: Box; width: number };
export type Reply = { done: true } | { read: PdfText } | { picture: Blob } | { progress: number } | { error: string };

/** Fonts a PDF may count on without bringing them, and the decoders for the pictures in scans. */
const EXTRAS = Object.fromEntries(
  Object.entries({
    ...import.meta.glob<string>('/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', { query: '?url', import: 'default', eager: true }),
    ...import.meta.glob<string>('/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm', { query: '?url', import: 'default', eager: true }),
  }).map(([path, url]) => [path.split('/').at(-1)!, url]),
);

class Extras {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = EXTRAS[filename];
    if (!url) throw new Error(`Not included: ${filename}`);
    const response = await fetch(new URL(url, location.href));
    if (!response.ok) throw new Error(`${filename} is out of reach.`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

type Drawing = { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D };

class Canvases {
  create(width: number, height: number): Drawing {
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext('2d')! };
  }
  reset({ canvas }: Drawing, width: number, height: number) {
    Object.assign(canvas, { width, height });
  }
  destroy({ canvas }: Drawing) {
    Object.assign(canvas, { width: 0, height: 0 });
  }
  getNoAlphaContext(canvas: OffscreenCanvas) {
    return canvas.getContext('2d', { alpha: false });
  }
}

/** Effects pdf.js makes with a page's SVG filters. There is no page here, so it does without. */
class Filters {
  addFilter = () => 'none';
  addHCMFilter = () => 'none';
  addAlphaFilter = () => 'none';
  addLuminosityFilter = () => 'none';
  addKnockoutFilter = () => 'none';
  addHighlightHCMFilter = () => 'none';
  addSelectionHCMFilter = () => 'none';
  addSelectionFilter = () => 'none';
  createSelectionStyle = () => null;
  destroy() {}
}

/** The most dots in a picture: iPads refuse much more, and a page needs no more to be sharp. */
const MOST = 9_000_000;

let pdf: PDFDocumentProxy;

async function open(file: Blob): Promise<void> {
  try {
    pdf = await getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      verbosity: VerbosityLevel.ERRORS,
      CanvasFactory: Canvases,
      FilterFactory: Filters,
      BinaryDataFactory: Extras,
      useWorkerFetch: false,
      // Letters are drawn as shapes: there is no page here to load a font into.
      disableFontFace: true,
      useSystemFonts: false,
      disableWorkerRendering: true,
      isImageDecoderSupported: false,
    }).promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'PasswordException') throw new Error("This PDF is locked with a password, so Library can't open it.");
    if (name === 'InvalidPDFException') throw new Error("This PDF is damaged, so Library can't open it.");
    throw error;
  }
}

// --- What is on a page ------------------------------------------------------------------

async function lookAt(number: number, pictures: boolean): Promise<PdfPage> {
  const page = await pdf.getPage(number);
  try {
    const whole = page.getViewport({ scale: 1 });
    const { width, height, transform } = whole;
    // The pictures first: the fonts' names come with them.
    const seen = pictures ? await picturesOn(page, whole) : { pictures: [], drawn: true };
    const { items } = await page.getTextContent();
    const pieces: Piece[] = [];
    for (const item of items) {
      if (!('str' in item) || !item.str) continue;
      const [a, b, c, d, x, y] = Util.transform(transform, item.transform) as number[];
      // Words up the side of a page aren't part of its text.
      if (Math.abs(b) > 0.2 * Math.abs(a) || a < 0) continue;
      const font = page.commonObjs.has(item.fontName) ? (page.commonObjs.get(item.fontName) as { bold?: boolean; italic?: boolean } | null) : null;
      pieces.push({ text: item.str, x, y, width: item.width, size: Math.hypot(c, d), ...(font?.bold && { bold: true }), ...(font?.italic && { italic: true }) });
    }
    return { width, height, pieces, ...seen };
  } finally {
    page.cleanup();
  }
}

const PICTURES = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
const MARKS = new Set([OPS.stroke, OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke, OPS.shadingFill, OPS.constructPath, OPS.rawFillPath, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectRepeat, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObjectGroup, OPS.paintSolidColorImageMask]);

/** Follows what the page draws, without drawing it, to find where its pictures go. */
async function picturesOn(page: PDFPageProxy, whole: PageViewport): Promise<{ pictures: Box[]; drawn: boolean }> {
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
  const pictures: Box[] = [];
  const saved: number[][] = [];
  let at = whole.transform as number[];
  let drawn = false;
  fnArray.forEach((op, i) => {
    const args = argsArray[i] as unknown[] | null;
    if (op === OPS.save) saved.push(at);
    else if (op === OPS.restore || op === OPS.paintFormXObjectEnd || op === OPS.endGroup) at = saved.pop() ?? (whole.transform as number[]);
    else if (op === OPS.transform) at = Util.transform(at, args as number[]);
    else if (op === OPS.paintFormXObjectBegin) {
      saved.push(at);
      if (args?.[0]) at = Util.transform(at, args[0] as number[]);
    } else if (op === OPS.beginGroup) saved.push(at);
    else if (PICTURES.has(op)) {
      drawn = true;
      const [a, b, c, d, e, f] = at;
      const [xs, ys] = [[e, e + a, e + c, e + a + c], [f, f + b, f + d, f + b + d]];
      const x = Math.max(0, Math.min(...xs));
      const y = Math.max(0, Math.min(...ys));
      const width = Math.min(whole.width, Math.max(...xs)) - x;
      const height = Math.min(whole.height, Math.max(...ys)) - y;
      if (width > 1 && height > 1) pictures.push({ x, y, width, height });
    } else if (MARKS.has(op) && args?.[0] !== OPS.endPath) drawn = true;
  });
  return { pictures, drawn };
}

/** Whether each page is a scan with its words laid over it. Its pictures are then the pages themselves, and slow to unpack. */
async function isScanned(): Promise<boolean> {
  const from = Math.min(pdf.numPages, 5);
  const tries = [...new Set([0.1, 0.3, 0.5, 0.7, 0.9].map((part) => Math.max(1, Math.round(from + part * (pdf.numPages - from)))))];
  let scans = 0;
  for (const number of tries) {
    const { pictures, width, height } = await lookAt(number, true);
    if (pictures.some((p) => p.width * p.height > 0.85 * width * height)) scans += 1;
  }
  return scans > tries.length / 2;
}

// --- The PDF's own contents ----------------------------------------------------------------

type Outline = NonNullable<Awaited<ReturnType<PDFDocumentProxy['getOutline']>>>;

async function marksIn(outline: Outline): Promise<Mark[]> {
  const marks: Mark[] = [];
  for (const { title, dest, items } of outline) {
    const under = await marksIn(items as Outline);
    const place = await placeOf(dest).catch(() => null);
    if (place) marks.push({ label: title, ...place, under });
    else marks.push(...under);
  }
  return marks;
}

async function placeOf(dest: string | unknown[] | null): Promise<{ page: number; y?: number } | null> {
  const found = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
  if (!Array.isArray(found)) return null;
  const [ref, kind, ...numbers] = found as [number | { num: number; gen: number }, { name: string } | undefined, ...(number | null)[]];
  const page = (typeof ref === 'number' ? ref : await pdf.getPageIndex(ref)) + 1;
  if (!(page >= 1 && page <= pdf.numPages)) return null;
  const top = kind?.name === 'XYZ' ? numbers[1] : kind?.name === 'FitH' || kind?.name === 'FitBH' ? numbers[0] : null;
  if (typeof top !== 'number') return { page };
  const [, y] = (await pdf.getPage(page)).getViewport({ scale: 1 }).convertToViewportPoint(0, top) as number[];
  return { page, y };
}

async function read(progress: (part: number) => void): Promise<PdfText> {
  const scanned = await isScanned();
  const pages: PdfPage[] = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    pages.push(await lookAt(n, !scanned));
    if (n % 10 === 0) progress(n / pdf.numPages);
  }
  const marks = await marksIn((await pdf.getOutline()) ?? []);
  const { info } = await pdf.getMetadata().catch(() => ({ info: {} }));
  const language = /^[a-z]{2,3}(-[a-z0-9]+)*$/i.exec(String((info as { Language?: unknown }).Language ?? ''))?.[0] ?? '';
  return readPdf(pages, marks, language);
}

// --- Pictures ---------------------------------------------------------------------------------

/** A page, or part of it, as a picture this many dots wide. */
async function draw(number: number, box: Box | undefined, wide: number): Promise<Blob> {
  const page = await pdf.getPage(number);
  try {
    const whole = page.getViewport({ scale: 1 });
    const { x, y, width, height } = box ?? { x: 0, y: 0, width: whole.width, height: whole.height };
    const scale = Math.min(wide / width, Math.sqrt(MOST / (width * height)));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const viewport = page.getViewport({ scale, offsetX: -x * scale, offsetY: -y * scale });
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport, background: '#ffffff', annotationMode: AnnotationMode.DISABLE }).promise;
    const picture = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    canvas.width = canvas.height = 0;
    return picture;
  } finally {
    page.cleanup();
  }
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const reply = (message: Reply) => self.postMessage(message);
  try {
    if ('open' in data) {
      await open(data.open);
      reply({ done: true });
    } else if ('read' in data) reply({ read: await read((progress) => reply({ progress })) });
    else reply({ picture: await draw(data.draw, data.box, data.width) });
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) });
  }
};
