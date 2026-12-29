import { cutOut, linesIn, shrunk, sideways, turned, type Dots, type Input, type Line } from './lines';
import { asPage, likely, said } from './words';

/** The two halves of PP-OCR: how sure it is that each dot is print, and how sure of each character along a line. */
export interface Model {
  find(small: Input): Promise<Float32Array>;
  read(line: Input): Promise<{ answers: Float32Array; steps: number }>;
  /** Told how much of the page has been read, from 0 to 1. */
  progress?(done: number): void;
}

/** Below this, a page may be the wrong way up. Print that's the right way up is read at 0.9 or more, even out of focus. */
const DOUBTFUL = 0.85;

/** The words on a photographed page, whichever way up it was taken. Empty when there are none. */
export async function pageIn(photo: Dots, known: string[], model: Model): Promise<string> {
  const choose = likely(known);
  const find = async (dots: Dots) => {
    const small = shrunk(dots);
    return linesIn(await model.find(small), small, dots);
  };
  const read = async (dots: Dots, lines: Line[]) => {
    const found: { line: Line; text: string; sure: number }[] = [];
    for (const line of lines) {
      const { answers, steps } = await model.read(cutOut(dots, line));
      found.push({ line, ...said(answers, steps, known, choose) });
      model.progress?.(found.length / lines.length);
    }
    return { found, sure: found.reduce((sum, f) => sum + f.sure, 0) / found.length };
  };

  let lines = await find(photo);
  if (sideways(lines)) lines = await find((photo = turned(photo, 1)));
  if (!lines.length) return '';
  let best = await read(photo, lines);
  if (best.sure < DOUBTFUL) {
    photo = turned(photo, 2);
    const other = await read(photo, await find(photo));
    if (other.sure > best.sure) best = other;
  }
  // Smudges and pictures can look like print, but don't read like it.
  return asPage(best.found.filter((f) => f.sure > 0.5));
}
