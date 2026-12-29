import { device } from '../lib/device';
import { oneJob } from '../lib/one-job';
import type { Dots } from './lines';
import { PRINT, printFiles } from './model';
import type { Request } from './read-worker';

/** Enough for small print, and no more memory than an iPad gives. */
const LONGEST = 3000;

/** The words on a photographed page, read on this phone. `progress` gets what's being done, and how much of it is, from 0 to 1. */
export async function readPhoto(photo: Blob, progress: (doing: 'getting' | 'reading', done: number) => void, stop: AbortSignal): Promise<string> {
  const dots = await dotsOf(photo);
  const model = await printFiles.all(PRINT, (done) => progress('getting', done), stop);
  stop.throwIfAborted();
  progress('reading', 0);
  const start = () => new Worker(new URL('./read-worker.ts', import.meta.url), { type: 'module' });
  const request: Request = { ...model, photo: dots };
  return oneJob(start, request, [model.find.buffer, model.read.buffer, dots.data.buffer], stop, `This ${device} couldn't start reading the photo.`, (done) => progress('reading', done));
}

/** The photo, the right way up if the camera knew which way that was. */
async function dotsOf(photo: Blob): Promise<Dots & { data: Uint8ClampedArray<ArrayBuffer> }> {
  const picture = await createImageBitmap(photo).catch(() => {
    throw new Error("That picture couldn't be opened. A JPEG or a PNG will do.");
  });
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const [width, height] = [picture.width, picture.height].map((n) => Math.max(1, Math.round(n * scale)));
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error(`This ${device} couldn't open the photo.`);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, width, height);
  picture.close();
  return { data: pen.getImageData(0, 0, width, height).data as Uint8ClampedArray<ArrayBuffer>, width, height };
}
